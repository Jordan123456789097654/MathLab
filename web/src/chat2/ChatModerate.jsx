import { useState, useEffect } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

function timeStr(ts) {
	if (!ts) return "";
	return new Date(ts).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
}

export default function ChatModerate({ myRole, onClose }) {
	const [tab, setTab] = useState("reports"); // reports | actions | audit
	const [reports, setReports] = useState([]);
	const [audit, setAudit] = useState([]);
	const [mutes, setMutes] = useState([]);
	const [bans, setBans] = useState([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [muteTarget, setMuteTarget] = useState("");
	const [muteMinutes, setMuteMinutes] = useState("30");
	const [banTarget, setBanTarget] = useState("");
	const [banMinutes, setBanMinutes] = useState("");

	const canBan = myRole === "owner" || myRole === "admin";
	const canMod = canBan || myRole === "moderator";

	const refresh = () => {
		if (!canMod) return;
		setLoading(true);
		setError("");
		Promise.all([
			api("GET", `${BASE}/mod/reports`).then((d) => setReports(d.reports || [])),
			api("GET", `${BASE}/mod/punishments`).then((d) => {
				setMutes(d.mutes || []);
				setBans(d.bans || []);
			}).catch(() => {}),
			canBan ? api("GET", `${BASE}/admin/audit`).then((d) => setAudit(d.entries || [])) : Promise.resolve(),
		]).catch((e) => setError(e.message)).finally(() => setLoading(false));
	};

	useEffect(() => {
		refresh();
	}, [canMod, canBan]);

	const resolveReport = async (report, action, minutes) => {
		try {
			await api("POST", `${BASE}/mod/reports/${report.id}/resolve`, {
				action,
				...(minutes !== undefined ? { minutes } : {}),
			});
			setReports((prev) => prev.filter((r) => r.id !== report.id));
		} catch (e) {
			setError(e.message);
		}
	};

	const muteUser = async () => {
		if (!muteTarget.trim()) return;
		const mins = parseInt(muteMinutes, 10);
		if (isNaN(mins) || mins <= 0) { setError("Enter a valid number of minutes."); return; }
		try {
			await api("POST", `${BASE}/mod/users/${encodeURIComponent(muteTarget.trim())}/mute`, { minutes: mins });
			setMuteTarget("");
			setMuteMinutes("30");
			setError("");
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const unmuteUser = async (userId) => {
		try {
			await api("DELETE", `${BASE}/mod/users/${encodeURIComponent(userId)}/mute`);
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const banUser = async () => {
		if (!banTarget.trim()) return;
		const mins = banMinutes.trim() ? parseInt(banMinutes, 10) : null;
		if (mins !== null && (isNaN(mins) || mins <= 0)) { setError("Enter minutes or leave blank for permanent."); return; }
		if (!window.confirm(`Ban ${banTarget.trim()}${mins ? ` for ${mins} minutes` : " permanently"}?`)) return;
		try {
			await api("POST", `${BASE}/mod/users/${encodeURIComponent(banTarget.trim())}/ban`, { minutes: mins });
			setBanTarget("");
			setBanMinutes("");
			setError("");
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const unbanUser = async (userId) => {
		try {
			await api("DELETE", `${BASE}/mod/users/${encodeURIComponent(userId)}/ban`);
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	if (!canMod) {
		return (
			<div className="c2-mod-panel">
				<div style={{ color: "#8e9297", fontSize: 14 }}>You do not have moderator permissions.</div>
			</div>
		);
	}

	return (
		<div className="c2-mod-panel">
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
				<h2 style={{ color: "#fff", margin: 0, fontSize: 18 }}>Moderation</h2>
				<button
					style={{ background: "none", border: "none", cursor: "pointer", color: "#8e9297", padding: 4 }}
					onClick={onClose}
				>
					<Icon name="close" size={20} />
				</button>
			</div>

			{error && <div className="c2-banner error">{error}</div>}

			<div className="c2-mod-tabs">
				<button className={`c2-mod-tab${tab === "reports" ? " active" : ""}`} onClick={() => setTab("reports")}>
					Reports {reports.length > 0 && `(${reports.length})`}
				</button>
				<button className={`c2-mod-tab${tab === "actions" ? " active" : ""}`} onClick={() => setTab("actions")}>
					Actions
				</button>
				{canBan && (
					<button className={`c2-mod-tab${tab === "audit" ? " active" : ""}`} onClick={() => setTab("audit")}>
						Audit Log
					</button>
				)}
			</div>

			{loading && <div style={{ color: "#8e9297", fontSize: 13 }}>Loading…</div>}

			{/* Reports tab */}
			{tab === "reports" && !loading && (
				<div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
					{reports.length === 0 && (
						<div style={{ color: "#8e9297", fontSize: 13 }}>No pending reports.</div>
					)}
					{reports.map((r) => (
						<div key={r.id} className="c2-mod-report">
							<div className="c2-mod-report-meta">
								Reported by <strong>{typeof r.reporter === "string" ? r.reporter : (r.reporter?.displayName || r.reporter?.name || r.reporterId || "Unknown")}</strong> · {timeStr(r.createdAt)}
							</div>
							{r.reason && (
								<div style={{ fontSize: 12, color: "#faa61a" }}>Reason: {r.reason}</div>
							)}
							{r.message && (
								<div className="c2-mod-report-text">
									<strong>{r.message.author?.displayName || r.message.author?.name}:</strong>{" "}
									{r.message.text?.slice(0, 200)}
								</div>
							)}
							<div className="c2-mod-report-actions">
								<button className="c2-mod-btn" onClick={() => resolveReport(r, "dismiss")}>
									Dismiss
								</button>
								<button className="c2-mod-btn danger" onClick={() => resolveReport(r, "delete")}>
									Delete message
								</button>
								<button className="c2-mod-btn" onClick={() => {
									const mins = parseInt(window.prompt("Mute for how many minutes?") || "", 10);
									if (mins > 0) resolveReport(r, "mute", mins);
								}}>
									Mute user
								</button>
							</div>
						</div>
					))}
				</div>
			)}

			{/* Actions tab */}
			{tab === "actions" && (
				<div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
					{/* Mute */}
					<div>
						<div className="c2-form-label">Mute user</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
							<input
								className="c2-form-input"
								style={{ flex: 2, minWidth: 120 }}
								placeholder="Username or ID"
								value={muteTarget}
								onChange={(e) => setMuteTarget(e.target.value)}
							/>
							<input
								className="c2-form-input"
								style={{ flex: 1, minWidth: 80 }}
								placeholder="Minutes"
								type="number"
								min={1}
								value={muteMinutes}
								onChange={(e) => setMuteMinutes(e.target.value)}
							/>
							<button className="c2-btn-primary" onClick={muteUser}>
								Mute
							</button>
						</div>
					</div>

					{/* Ban (admin+) */}
					{canBan && (
						<div>
							<div className="c2-form-label">Ban user</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
								<input
									className="c2-form-input"
									style={{ flex: 2, minWidth: 120 }}
									placeholder="Username or ID"
									value={banTarget}
									onChange={(e) => setBanTarget(e.target.value)}
								/>
								<input
									className="c2-form-input"
									style={{ flex: 1, minWidth: 80 }}
									placeholder="Minutes (blank = permanent)"
									type="number"
									min={1}
									value={banMinutes}
									onChange={(e) => setBanMinutes(e.target.value)}
								/>
								<button
									className="c2-btn-primary"
									style={{ background: "#ed4245" }}
									onClick={banUser}
								>
									Ban
								</button>
							</div>
						</div>
					)}

					{mutes.length > 0 && (
						<div>
							<div className="c2-form-label">Active mutes ({mutes.length})</div>
							{mutes.map((m) => (
								<div key={m.userId} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 }}>
									<span style={{ flex: 1, color: "#dcddde" }}>{m.user?.displayName || m.userId} (until {timeStr(m.until)})</span>
									<button className="c2-btn-secondary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => unmuteUser(m.userId)}>Unmute</button>
								</div>
							))}
						</div>
					)}

					{canBan && bans.length > 0 && (
						<div>
							<div className="c2-form-label">Active bans ({bans.length})</div>
							{bans.map((b) => (
								<div key={b.userId} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 }}>
									<span style={{ flex: 1, color: "#dcddde" }}>{b.user?.displayName || b.userId} ({b.until ? `until ${timeStr(b.until)}` : "permanent"})</span>
									<button className="c2-btn-secondary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => unbanUser(b.userId)}>Unban</button>
								</div>
							))}
						</div>
					)}

					{canBan && (
						<div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 14 }}>
							<div className="c2-form-label" style={{ color: "#ed4245" }}>Manual Chat Purge</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
								<button
									className="c2-btn-secondary"
									style={{ padding: "6px 12px", fontSize: 12 }}
									onClick={async () => {
										if (!window.confirm("Purge all channel messages (keeping pinned)?")) return;
										try {
											const r = await api("POST", `${BASE}/admin/purge`, { scope: "channels", keepPinned: true });
											setError(`Purged ${r.removed || 0} channel message(s).`);
										} catch (e) { setError(e.message); }
									}}
								>
									Purge Channels (keep pinned)
								</button>
								<button
									className="c2-btn-secondary"
									style={{ padding: "6px 12px", fontSize: 12 }}
									onClick={async () => {
										if (!window.confirm("Purge ALL DM conversations and messages?")) return;
										try {
											const r = await api("POST", `${BASE}/admin/purge`, { scope: "dms" });
											setError(`Purged ${r.removed || 0} DM message(s).`);
										} catch (e) { setError(e.message); }
									}}
								>
									Purge All DMs
								</button>
								<button
									className="c2-btn-primary"
									style={{ background: "#ed4245", padding: "6px 12px", fontSize: 12 }}
									onClick={async () => {
										if (!window.confirm("Purge EVERYTHING (all channel messages, DMs, attachments, and reports)?")) return;
										try {
											const r = await api("POST", `${BASE}/admin/purge`, { scope: "all", keepPinned: false });
											setError(`Purged ${r.removed || 0} total message(s).`);
											refresh();
										} catch (e) { setError(e.message); }
									}}
								>
									Purge Everything
								</button>
							</div>
						</div>
					)}
				</div>
			)}

			{/* Audit log tab (admin+) */}
			{tab === "audit" && canBan && !loading && (
				<div style={{ display: "flex", flexDirection: "column" }}>
					{audit.length === 0 && (
						<div style={{ color: "#8e9297", fontSize: 13 }}>No audit entries.</div>
					)}
					{audit.map((entry, i) => (
						<div key={i} className="c2-audit-entry">
							<span className="c2-audit-time">{timeStr(entry.at)}</span>
							<span className="c2-audit-action">
								<strong>{entry.by}</strong> {entry.action}{" "}
								{entry.target && <strong>{entry.target}</strong>}
								{entry.detail ? ` — ${entry.detail}` : ""}
							</span>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
