// Boot splash screen shown for 5 seconds on every load, then fades out.
// Skipped immediately in low perf mode, when prefers-reduced-motion is set, or on click/keydown.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePerfMode } from "../perf.js";
import "./boot.css";

const BOOT_MS = 5000;
const FADE_AT_MS = 4600;

function readCustomTheme() {
	try {
		const raw = localStorage.getItem("mathlabos-shell-v1");
		const parsed = raw ? JSON.parse(raw) : null;
		return parsed?.customTheme || null;
	} catch {
		return null;
	}
}

export default function Boot({ onDone }) {
	const [perfMode] = usePerfMode();
	const calledRef = useRef(false);
	const timersRef = useRef({ fade: null, done: null });
	const [leaving, setLeaving] = useState(false);
	const customTheme = useMemo(() => readCustomTheme(), []);

	const finishNow = useCallback(() => {
		if (calledRef.current) return;
		calledRef.current = true;
		if (timersRef.current.fade) clearTimeout(timersRef.current.fade);
		if (timersRef.current.done) clearTimeout(timersRef.current.done);
		setLeaving(true);
		onDone();
	}, [onDone]);

	useEffect(() => {
		if (calledRef.current) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (perfMode === "low" || reduced) {
			calledRef.current = true;
			onDone();
			return;
		}
		timersRef.current.fade = setTimeout(() => setLeaving(true), FADE_AT_MS);
		timersRef.current.done = setTimeout(() => {
			if (calledRef.current) return;
			calledRef.current = true;
			onDone();
		}, BOOT_MS);

		function onKey() { finishNow(); }
		window.addEventListener("keydown", onKey);
		return () => {
			if (timersRef.current.fade) clearTimeout(timersRef.current.fade);
			if (timersRef.current.done) clearTimeout(timersRef.current.done);
			window.removeEventListener("keydown", onKey);
		};
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [perfMode, finishNow]); // onDone is expected to be stable

	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (perfMode === "low" || reduced) return null;

	const bootBgColor = customTheme?.bootBgColor || "";
	const bootAccentColor = customTheme?.bootAccentColor || "";
	const bootTagline = customTheme?.bootTagline || "";

	return (
		<div
			className={"os-boot" + (leaving ? " is-leaving" : "")}
			style={bootBgColor ? { background: bootBgColor } : undefined}
			aria-label="MathLabOS starting"
			role="status"
			onClick={finishNow}
		>
			<div
				className="os-boot-chrome-glow"
				style={bootAccentColor ? { background: `radial-gradient(circle, color-mix(in srgb, ${bootAccentColor} 20%, transparent) 0%, transparent 70%)` } : undefined}
				aria-hidden="true"
			/>
			<div className="os-boot-logo" aria-hidden="true">
				<span className="os-boot-math">Math</span>
				<span className="os-boot-lab" style={bootAccentColor ? { color: bootAccentColor } : undefined}>Lab</span>
				<span className="os-boot-os">OS</span>
			</div>
			<div className="os-boot-track" aria-hidden="true">
				<div className="os-boot-fill" style={bootAccentColor ? { background: bootAccentColor } : undefined} />
			</div>
			<div className="os-boot-hint">{bootTagline || "Click or press any key to skip"}</div>
		</div>
	);
}
