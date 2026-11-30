// Catches an error anywhere in the desktop, so the screen shows a message and a reload button
// instead of going blank. The error is reported to the server like a window crash.
import React from "react";

export default class OsErrorBoundary extends React.Component {
	constructor(props) {
		super(props);
		this.state = { error: null, code: "" };
	}

	static getDerivedStateFromError(error) {
		const code = "MOS-0x" + (Math.abs(hash(String(error && error.message))) % 0xffff).toString(16).toUpperCase().padStart(4, "0");
		return { error, code };
	}

	componentDidCatch(error, info) {
		try {
			fetch("/api/crash", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					appId: "desktop",
					code: this.state.code,
					message: String(error && error.message).slice(0, 500),
					stack: String(info && info.componentStack).slice(0, 2000),
				}),
			}).catch(() => {});
		} catch {}
	}

	render() {
		if (!this.state.error) return this.props.children;
		return (
			<div className="os-root os-desktop-error" data-theme="dark">
				<div className="os-desktop-error-card">
					<h2>MathLabOS ran into a problem</h2>
					<p>The desktop stopped. Your files and settings are safe.</p>
					<p className="os-desktop-error-code">Error code {this.state.code}</p>
					<button className="os-desktop-error-btn" onClick={() => window.location.reload()}>
						Reload MathLabOS
					</button>
				</div>
			</div>
		);
	}
}

function hash(text) {
	let h = 0;
	for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
	return h;
}
