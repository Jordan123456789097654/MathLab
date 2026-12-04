// Boot splash screen shown for 5 seconds on every load, then fades out.
// Skipped immediately in low perf mode or when prefers-reduced-motion is set.

import { useEffect, useRef, useState } from "react";
import { usePerfMode } from "../perf.js";
import "./boot.css";

const STEPS = ["Starting services", "Loading your apps", "Preparing the desktop"];
const BOOT_MS = 5000;
const FADE_AT_MS = 4550;

export default function Boot({ onDone }) {
	const [perfMode] = usePerfMode();
	const calledRef = useRef(false);
	const [step, setStep] = useState(0);
	const [leaving, setLeaving] = useState(false);

	useEffect(() => {
		if (calledRef.current) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (perfMode === "low" || reduced) {
			calledRef.current = true;
			onDone();
			return;
		}
		const stepTimer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1600);
		const fadeTimer = setTimeout(() => setLeaving(true), FADE_AT_MS);
		const doneTimer = setTimeout(() => {
			calledRef.current = true;
			onDone();
		}, BOOT_MS);
		return () => {
			clearInterval(stepTimer);
			clearTimeout(fadeTimer);
			clearTimeout(doneTimer);
		};
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [perfMode]); // onDone is expected to be stable

	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (perfMode === "low" || reduced) return null;

	return (
		<div className={"os-boot" + (leaving ? " is-leaving" : "")} aria-label="MathLabOS starting" role="status">
			<div className="os-boot-glow" aria-hidden="true" />
			<div className="os-boot-logo" aria-hidden="true">
				<span className="os-boot-math">Math</span>
				<span className="os-boot-lab">Lab</span>
				<span className="os-boot-os">OS</span>
			</div>
			<div className="os-boot-status">
				<span className="os-boot-dots" aria-hidden="true"><i /><i /><i /></span>
				<span key={step} className="os-boot-step">{STEPS[step]}</span>
			</div>
			<div className="os-boot-track" aria-hidden="true">
				<div className="os-boot-fill" />
			</div>
		</div>
	);
}
