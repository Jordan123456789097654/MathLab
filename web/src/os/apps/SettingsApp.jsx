import { useState, useEffect } from "react";
import { getPerfMode, setPerfMode } from "../perf.js";

const SECTIONS = [
	"Appearance",
	"Accounts",
	"Storage",
	"Privacy",
	"Accessibility",
	"Performance",
	"About",
];

const WALLPAPERS = [
	{ id: "default", label: "Default (gradient)" },
	{ id: "mesh", label: "Mesh gradient" },
	{ id: "none", label: "Solid colour" },
];

function getAccount() {
	try {
		const raw = localStorage.getItem("mathlabos-account-v1");
		return raw ? JSON.parse(raw) : null;
	} catch {
		return null;
	}
}

function getA11y() {
	try {
		const raw = localStorage.getItem("mathlabos-a11y-v1");
		return raw ? JSON.parse(raw) : {};
	} catch {
		return {};
	}
}

function setA11y(obj) {
	try {
		localStorage.setItem("mathlabos-a11y-v1", JSON.stringify(obj));
	} catch {}
}

export default function SettingsApp({ windowId, props }) {
	const [section, setSection] = useState("Appearance");
	const [theme, setTheme] = useState("system");
	const [wallpaper, setWallpaper] = useState("default");
	const [accent, setAccent] = useState("#6366f1");
	const [perfMode, setPerfModeState] = useState("balanced");
	const [reduceMotion, setReduceMotion] = useState(false);
	const [memStats, setMemStats] = useState(null);
	const account = getAccount();

	useEffect(() => {
		const a11y = getA11y();
		setReduceMotion(!!a11y.reduceMotion);
		setPerfModeState(getPerfMode());
		if (performance.memory) {
			setMemStats({
				used: (performance.memory.usedJSHeapSize / 1048576).toFixed(1),
				total: (performance.memory.totalJSHeapSize / 1048576).toFixed(1),
				limit: (performance.memory.jsHeapSizeLimit / 1048576).toFixed(1),
			});
		}
	}, []);

	function handlePerfMode(mode) {
		setPerfMode(mode);
		setPerfModeState(mode);
	}

	function handleReduceMotion(val) {
		setReduceMotion(val);
		const a11y = getA11y();
		a11y.reduceMotion = val;
		setA11y(a11y);
	}

	return (
		<div className="os-settings" style={{ display: "flex", height: "100%", width: "100%", overflow: "hidden" }}>
			<nav className="os-settings-sidebar" style={{ width: 180, flexShrink: 0, borderRight: "1px solid var(--os-border, #e2e8f0)", overflowY: "auto", padding: "8px 0" }}>
				{SECTIONS.map((s) => (
					<button
						key={s}
						onClick={() => setSection(s)}
						style={{
							display: "block",
							width: "100%",
							textAlign: "left",
							padding: "8px 16px",
							background: section === s ? "var(--os-accent-bg, rgba(99,102,241,0.12))" : "none",
							border: "none",
							cursor: "pointer",
							fontWeight: section === s ? 600 : 400,
							color: "inherit",
						}}
					>
						{s}
					</button>
				))}
			</nav>

			<div className="os-settings-content" style={{ flex: 1, overflowY: "auto", padding: "24px" }}>
				{section === "Appearance" && (
					<div>
						<h2 style={{ marginTop: 0 }}>Appearance</h2>
						<label style={{ display: "block", marginBottom: 16 }}>
							<span style={{ display: "block", marginBottom: 4, fontWeight: 500 }}>Theme</span>
							<select value={theme} onChange={(e) => setTheme(e.target.value)} style={{ padding: "4px 8px" }}>
								<option value="light">Light</option>
								<option value="dark">Dark</option>
								<option value="system">System default</option>
							</select>
						</label>
						<label style={{ display: "block", marginBottom: 16 }}>
							<span style={{ display: "block", marginBottom: 4, fontWeight: 500 }}>Wallpaper</span>
							<select value={wallpaper} onChange={(e) => setWallpaper(e.target.value)} style={{ padding: "4px 8px" }}>
								{WALLPAPERS.map((w) => (
									<option key={w.id} value={w.id}>{w.label}</option>
								))}
							</select>
						</label>
						<label style={{ display: "block", marginBottom: 16 }}>
							<span style={{ display: "block", marginBottom: 4, fontWeight: 500 }}>Accent colour</span>
							<input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
						</label>
					</div>
				)}

				{section === "Accounts" && (
					<div>
						<h2 style={{ marginTop: 0 }}>Accounts</h2>
						{account ? (
							<>
								<p>Signed in as <strong>{account.username ?? account.name ?? "unknown"}</strong></p>
								{account.isAdmin && <p style={{ marginTop: 0 }}>Administrator</p>}
								<p style={{ marginTop: 8, fontSize: "0.85em", opacity: 0.7 }}>Your sign-in is kept on this device when "Keep me signed in" was ticked.</p>
								<button
									onClick={() => window.dispatchEvent(new Event("mathlabos-signout"))}
									style={{ padding: "6px 16px", marginTop: 8, cursor: "pointer" }}
								>
									Sign out
								</button>
							</>
						) : (
							<p>No account signed in.</p>
						)}
					</div>
				)}

				{section === "Storage" && (
					<div>
						<h2 style={{ marginTop: 0 }}>Storage</h2>
						<p>Files storage is shared and will show in a later stage.</p>
					</div>
				)}

				{section === "Privacy" && (
					<div>
						<h2 style={{ marginTop: 0 }}>Privacy</h2>
						<p>MathLabOS stores the following data locally in your browser (localStorage):</p>
						<ul>
							<li><strong>Window positions and sizes</strong> — saved under the key <code>mathlabos-windows-v1</code> so your layout survives reloads.</li>
							<li><strong>Wallpaper choice</strong> — saved under <code>mathlabos-perf-v1</code> as part of appearance preferences.</li>
							<li><strong>Performance mode</strong> — saved under <code>mathlabos-perf-v1</code> (low, balanced, or high).</li>
							<li><strong>Accessibility preferences</strong> — saved under <code>mathlabos-a11y-v1</code> (e.g. reduce motion).</li>
						</ul>
						<p>No data is sent to any server unless you use a feature that requires it (chat, messages, etc.).</p>
					</div>
				)}

				{section === "Accessibility" && (
					<div>
						<h2 style={{ marginTop: 0 }}>Accessibility</h2>
						<label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
							<input
								type="checkbox"
								checked={reduceMotion}
								onChange={(e) => handleReduceMotion(e.target.checked)}
							/>
							<span>Reduce motion</span>
						</label>
						<p style={{ marginTop: 8, fontSize: "0.85em", opacity: 0.7 }}>
							When enabled, animations and transitions are minimised across MathLabOS.
						</p>
					</div>
				)}

				{section === "Performance" && (
					<div>
						<h2 style={{ marginTop: 0 }}>Performance</h2>
						<div style={{ marginBottom: 16 }}>
							<span style={{ display: "block", marginBottom: 8, fontWeight: 500 }}>Mode</span>
							{["low", "balanced", "high"].map((mode) => (
								<label key={mode} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginRight: 16, cursor: "pointer" }}>
									<input
										type="radio"
										name="perfMode"
										value={mode}
										checked={perfMode === mode}
										onChange={() => handlePerfMode(mode)}
									/>
									{mode.charAt(0).toUpperCase() + mode.slice(1)}
								</label>
							))}
							<p style={{ marginTop: 8, fontSize: "0.85em", opacity: 0.7 }}>
								Low: disables boot animation and live wallpapers, pauses inactive windows. Balanced: default. High: all effects enabled.
							</p>
						</div>
						<div>
							<span style={{ display: "block", marginBottom: 8, fontWeight: 500 }}>Memory</span>
							{memStats ? (
								<table style={{ borderCollapse: "collapse", fontSize: "0.9em" }}>
									<tbody>
										<tr><td style={{ padding: "2px 12px 2px 0" }}>Used JS heap</td><td>{memStats.used} MB</td></tr>
										<tr><td style={{ padding: "2px 12px 2px 0" }}>Total JS heap</td><td>{memStats.total} MB</td></tr>
										<tr><td style={{ padding: "2px 12px 2px 0" }}>Heap size limit</td><td>{memStats.limit} MB</td></tr>
									</tbody>
								</table>
							) : (
								<p style={{ opacity: 0.7 }}>Memory stats are not available in this browser.</p>
							)}
						</div>
					</div>
				)}

				{section === "About" && (
					<div>
						<h2 style={{ marginTop: 0 }}>About MathLabOS</h2>
						<p><strong>Version:</strong> 0.1</p>
						<p>MathLabOS is a browser-based desktop for fun. It is not a real operating system.</p>
					</div>
				)}
			</div>
		</div>
	);
}
