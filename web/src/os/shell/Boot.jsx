// Boot splash screen shown for 5 seconds on every load.
// Skipped immediately in low perf mode or when prefers-reduced-motion is set.

import { useEffect, useRef } from "react";
import { usePerfMode } from "../perf.js";

export default function Boot({ onDone }) {
	const [perfMode] = usePerfMode();
	const calledRef = useRef(false);

	useEffect(() => {
		if (calledRef.current) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (perfMode === "low" || reduced) {
			calledRef.current = true;
			onDone();
			return;
		}
		const timer = setTimeout(() => {
			calledRef.current = true;
			onDone();
		}, 5000);
		return () => clearTimeout(timer);
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [perfMode]); // onDone is expected to be stable

	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (perfMode === "low" || reduced) return null;

	return (
		<div className="os-boot" aria-label="MathLabOS starting" role="status">
			<div className="os-boot-logo">
				<span className="os-boot-math">Math</span>
				<span className="os-boot-lab">Lab</span>
				<span className="os-boot-os">OS</span>
			</div>
			<div className="os-boot-track" role="progressbar" aria-valuemin={0} aria-valuemax={100}>
				<div className="os-boot-fill" />
			</div>
		</div>
	);
}
