import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import "./adminDiagnostics.css";

function duration(seconds) {
	const n = Math.max(0, Number(seconds) || 0);
	return `${Math.floor(n / 86400)}d ${Math.floor(n % 86400 / 3600)}h ${Math.floor(n % 3600 / 60)}m`;
}

export function AdminDiagnostics() {
	const [data, setData] = useState(null);
	const [health, setHealth] = useState("Checking");
	const [error, setError] = useState("");
	const [checkedAt, setCheckedAt] = useState(null);
	const [auto, setAuto] = useState(true);
	const inFlight = useRef(false);
	const mounted = useRef(false);
	const refresh = useCallback(async () => {
		if (inFlight.current) return;
		inFlight.current = true;
		try {
			const [telemetry, ready] = await Promise.all([
				api("GET", "/api/admin/telemetry"),
				fetch("/health/ready", { cache: "no-store", credentials: "same-origin" }).then((r) => r.ok).catch(() => false),
			]);
			if (!mounted.current) return;
			setData(telemetry);
			setHealth(ready ? "Ready" : "Unavailable");
			setError("");
			setCheckedAt(Date.now());
		} catch (e) {
			if (mounted.current) { setError(e.message || "Unable to load diagnostics."); setHealth("Unknown"); }
		} finally { inFlight.current = false; }
	}, []);
	useEffect(() => {
		mounted.current = true;
		void refresh();
		const timer = auto ? setInterval(() => { if (!document.hidden) void refresh(); }, 15000) : null;
		return () => { mounted.current = false; if (timer) clearInterval(timer); };
	}, [auto, refresh]);
	const metrics = data ? [
		["Online users", data.onlineUsers], ["Active sessions", data.activeSessions],
		["Memory (RSS)", `${data.memoryMb} MB`], ["Uptime", duration(data.uptimeSeconds)],
		["Requests", data.requests], ["Logged errors", data.errorCount],
	] : [];
	return <section className="admin-diagnostics" aria-label="System diagnostics">
		<div className="admin-diagnostics-head">
			<div><h2>System diagnostics</h2><p>Live service and process information.</p></div>
			<div className="admin-diagnostics-actions">
				<label><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto refresh</label>
				<button type="button" className="os-adminOs-btn" onClick={() => void refresh()}>Refresh</button>
			</div>
		</div>
		<div className="admin-diagnostics-status" role="status" data-ready={health === "Ready"}>Storage readiness · {health}</div>
		{error && <p role="alert">{error}</p>}
		<div className="admin-diagnostics-grid">{metrics.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? "—"}</strong></div>)}</div>
		{checkedAt && <p>Last checked {new Date(checkedAt).toLocaleTimeString()}</p>}
		{data?.recentErrors?.length > 0 && <div className="admin-diagnostics-errors"><h3>Recent errors</h3>
			{data.recentErrors.map((entry, i) => <div key={i}><strong>{entry.context || entry.scope || "Server"}</strong><span>{entry.at ? new Date(entry.at).toLocaleString() : ""}</span></div>)}
		</div>}
	</section>;
}
