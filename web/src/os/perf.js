// Performance mode detection and storage for MathLabOS.
// Key: mathlabos-perf-v1  Modes: "low" | "balanced" | "high"

import { useState, useEffect } from "react";

const STORAGE_KEY = "mathlabos-perf-v1";
const VALID = ["low", "balanced", "high"];

// Frame-rate probe: runs ~12 rAF ticks and writes to storage if nothing is set yet.
function probeFrameRate() {
	const deltas = [];
	let prev = performance.now();
	let n = 0;
	function tick(now) {
		deltas.push(now - prev);
		prev = now;
		if (++n < 12) {
			requestAnimationFrame(tick);
		} else {
			const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
			const fps = 1000 / avg;
			if (!localStorage.getItem(STORAGE_KEY)) {
				const mode = fps < 30 ? "low" : "balanced";
				localStorage.setItem(STORAGE_KEY, mode);
				window.dispatchEvent(new CustomEvent("mathlabos-perf", { detail: mode }));
			}
		}
	}
	requestAnimationFrame(tick);
}

/** Returns true when the device is probably low-end (synchronous). */
export function detectLowEnd() {
	if (typeof navigator.deviceMemory === "number") {
		return navigator.deviceMemory < 2;
	}
	return false; // async probe will update later
}

/** Read the current perf mode from storage, detecting on first visit. */
export function getPerfMode() {
	const stored = localStorage.getItem(STORAGE_KEY);
	if (VALID.includes(stored)) return stored;

	// First visit — sync detection via deviceMemory when available
	if (typeof navigator.deviceMemory === "number") {
		const mode = navigator.deviceMemory < 2 ? "low" : "balanced";
		localStorage.setItem(STORAGE_KEY, mode);
		return mode;
	}

	// Otherwise start the async frame probe and default to balanced for now
	probeFrameRate();
	return "balanced";
}

/** Persist a chosen perf mode and notify all usePerfMode hooks. */
export function setPerfMode(mode) {
	if (!VALID.includes(mode)) return;
	localStorage.setItem(STORAGE_KEY, mode);
	window.dispatchEvent(new CustomEvent("mathlabos-perf", { detail: mode }));
}

/** React hook — returns [mode, setPerfMode]. Re-renders when the mode changes. */
export function usePerfMode() {
	const [mode, setModeState] = useState(() => getPerfMode());

	useEffect(() => {
		function onPerf(e) { setModeState(e.detail); }
		window.addEventListener("mathlabos-perf", onPerf);
		return () => window.removeEventListener("mathlabos-perf", onPerf);
	}, []);

	return [mode, setPerfMode];
}
