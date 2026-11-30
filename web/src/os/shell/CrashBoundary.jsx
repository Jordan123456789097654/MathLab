// CrashBoundary — class-based React error boundary that wraps each window's app.
//
// On uncaught render/lifecycle error it:
//   1. Shows CrashScreen for that window only (other windows keep running).
//   2. Reports the error to POST /api/crash (stack capped at 2000 chars).
//   3. Increments the crash counter in localStorage (mathlabos-crashes-v1),
//      which SafeMode.jsx reads to decide whether to boot into safe mode.
//
// Props:
//   appId     (string)   — id of the app being wrapped
//   onClose   (function) — called when the user clicks "Close" on the crash screen
//   children             — the app component tree

import React from "react";
import CrashScreen from "./CrashScreen.jsx";

const CRASH_KEY = "mathlabos-crashes-v1";
const STACK_MAX = 2000;

function makeCode(err) {
	// Derive a short hex code from the error message so the user can report it.
	const src = (err?.message || err?.toString() || "unknown").slice(0, 200);
	let h = 0x1F;
	for (let i = 0; i < src.length; i++) {
		h = ((h << 5) ^ src.charCodeAt(i)) & 0xFFFF;
	}
	return "MOS-0x" + h.toString(16).toUpperCase().padStart(2, "0");
}

function bumpCrashCounter() {
	try {
		const raw = localStorage.getItem(CRASH_KEY);
		const list = raw ? JSON.parse(raw) : [];
		list.push(Date.now());
		// Keep only the last 10 entries — SafeMode only needs 3 to trigger.
		if (list.length > 10) list.splice(0, list.length - 10);
		localStorage.setItem(CRASH_KEY, JSON.stringify(list));
	} catch {
		// localStorage may be unavailable; silently ignore.
	}
}

function reportCrash(appId, code, message, stack) {
	// Fire-and-forget: do not await, do not throw.
	try {
		fetch("/api/crash", {
			method: "POST",
			credentials: "same-origin",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				appId,
				code,
				message: message.slice(0, 500),
				stack: stack.slice(0, STACK_MAX),
			}),
		}).catch(() => {});
	} catch {
		// Networking may not be available.
	}
}

export default class CrashBoundary extends React.Component {
	constructor(props) {
		super(props);
		this.state = { crashed: false, code: "", key: 0 };
		this.handleRetry = this.handleRetry.bind(this);
	}

	static getDerivedStateFromError(err) {
		return { crashed: true, code: makeCode(err) };
	}

	componentDidCatch(err, info) {
		const appId = this.props.appId || "";
		const code = makeCode(err);
		const message = err?.message || String(err);
		const stack = (err?.stack || "") + "\n" + (info?.componentStack || "");
		bumpCrashCounter();
		reportCrash(appId, code, message, stack);
	}

	handleRetry() {
		// Remount the child tree by bumping the render key.
		this.setState((s) => ({ crashed: false, code: "", key: s.key + 1 }));
	}

	render() {
		const { crashed, code, key } = this.state;
		const { appId, onClose, children } = this.props;
		if (crashed) {
			return (
				<CrashScreen
					appId={appId || ""}
					code={code}
					onRetry={this.handleRetry}
					onClose={onClose || (() => {})}
				/>
			);
		}
		// The key forces a full remount on retry.
		return (
			<React.Fragment key={key}>
				{children}
			</React.Fragment>
		);
	}
}
