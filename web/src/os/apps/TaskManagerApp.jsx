import { useState, useEffect } from "react";
// useWindows is imported from the contract-defined path.
// WindowManager.jsx does not exist yet; this import will be satisfied when the
// shell owner wires up WindowManagerProvider. The import path matches CONTRACT.md.
import { useWindows } from "../windows/WindowManager.jsx";

function readScramjetTabs() {
	try {
		const raw = localStorage.getItem("scramjet-state-v1");
		if (!raw) return [];
		const state = JSON.parse(raw);
		return Array.isArray(state.tabs) ? state.tabs : [];
	} catch {
		return [];
	}
}

function getMemoryInfo() {
	if (typeof performance !== "undefined" && performance.memory) {
		return {
			used: (performance.memory.usedJSHeapSize / 1048576).toFixed(1),
			total: (performance.memory.totalJSHeapSize / 1048576).toFixed(1),
		};
	}
	return null;
}

export default function TaskManagerApp({ windowId, props }) {
	const { windows, endTask, focusWindow, restoreWindow } = useWindows();
	const [browserTabs, setBrowserTabs] = useState([]);
	const [mem, setMem] = useState(getMemoryInfo());

	useEffect(() => {
		setBrowserTabs(readScramjetTabs());
		setMem(getMemoryInfo());
		const id = setInterval(() => {
			setBrowserTabs(readScramjetTabs());
			setMem(getMemoryInfo());
		}, 2000);
		return () => clearInterval(id);
	}, []);

	const sorted = [...(windows ?? [])].sort((a, b) => (b.z ?? 0) - (a.z ?? 0));
	const btnStyle = {
		padding: "3px 10px",
		cursor: "pointer",
		fontSize: "0.85em",
		background: "var(--os-btn-bg, rgba(255, 255, 255, 0.08))",
		color: "var(--os-text, inherit)",
		border: "1px solid var(--os-border, rgba(255, 255, 255, 0.16))",
		borderRadius: 6,
	};

	return (
		<div className="os-taskmanager" style={{ height: "100%", width: "100%", overflow: "auto", padding: 16, boxSizing: "border-box", fontFamily: "inherit" }}>
			<h2 style={{ marginTop: 0, marginBottom: 8 }}>Task Manager</h2>

			<p style={{ marginBottom: 12, opacity: 0.75, fontSize: "0.9em" }}>
				{sorted.length} window{sorted.length !== 1 ? "s" : ""} open
			</p>

			<section style={{ marginBottom: 24 }}>
				<h3 style={{ marginTop: 0, marginBottom: 8, fontSize: "0.95em", textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.6 }}>Windows</h3>
				{sorted.length === 0 ? (
					<p style={{ opacity: 0.6 }}>No windows open.</p>
				) : (
					<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9em" }}>
						<thead>
							<tr style={{ borderBottom: "1px solid var(--os-border, #e2e8f0)", textAlign: "left" }}>
								<th style={{ padding: "4px 8px 4px 0", fontWeight: 600 }}>Title</th>
								<th style={{ padding: "4px 8px", fontWeight: 600 }}>Status</th>
								<th style={{ padding: "4px 0 4px 8px", fontWeight: 600 }}>Action</th>
							</tr>
						</thead>
						<tbody>
							{sorted.map((w) => (
								<tr key={w.id} style={{ borderBottom: "1px solid var(--os-border, #e2e8f0)" }}>
									<td style={{ padding: "6px 8px 6px 0" }}>{w.title ?? w.appId ?? w.id}</td>
									<td style={{ padding: "6px 8px" }}>{w.minimized ? "Minimised" : "Running"}</td>
									<td style={{ padding: "6px 0 6px 8px", display: "flex", gap: 6 }}>
										<button
											onClick={() => (w.minimized ? restoreWindow(w.id) : focusWindow(w.id))}
											style={btnStyle}
										>
											{w.minimized ? "Restore" : "Focus"}
										</button>
										<button
											onClick={() => endTask(w.id)}
											style={btnStyle}
										>
											End task
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>

			{browserTabs.length > 0 && (
				<section style={{ marginBottom: 24 }}>
					<h3 style={{ marginTop: 0, marginBottom: 8, fontSize: "0.95em", textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.6 }}>Browser Tabs</h3>
					<table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9em" }}>
						<thead>
							<tr style={{ borderBottom: "1px solid var(--os-border, #e2e8f0)", textAlign: "left" }}>
								<th style={{ padding: "4px 8px 4px 0", fontWeight: 600 }}>URL</th>
							</tr>
						</thead>
						<tbody>
							{browserTabs.map((tab, i) => (
								<tr key={i} style={{ borderBottom: "1px solid var(--os-border, #e2e8f0)" }}>
									<td style={{ padding: "6px 8px 6px 0", wordBreak: "break-all" }}>
										{typeof tab === "string" ? tab : (tab.url ?? tab.title ?? JSON.stringify(tab))}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</section>
			)}

			<section>
				<h3 style={{ marginTop: 0, marginBottom: 8, fontSize: "0.95em", textTransform: "uppercase", letterSpacing: "0.05em", opacity: 0.6 }}>Memory</h3>
				{mem ? (
					<p style={{ margin: 0, fontSize: "0.9em" }}>
						Used: {mem.used} MB &nbsp;/&nbsp; Total: {mem.total} MB
					</p>
				) : (
					<p style={{ margin: 0, opacity: 0.65, fontSize: "0.9em" }}>
						Memory stats are not available in this browser.
					</p>
				)}
			</section>
		</div>
	);
}
