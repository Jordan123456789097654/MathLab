import { useCallback, useEffect, useState } from "react";
import { api, timeAgo } from "../../lib/api.js";

const TABS = ["users", "reports", "contacts", "flags", "feedback"];

export default function ModeratorApp() {
	const [tab, setTab] = useState("users");
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [q, setQ] = useState("");
	const [replyMap, setReplyMap] = useState({});

	const load = useCallback(async () => {
		setError("");
		try {
			const d = await api("GET", "/api/mod/overview");
			setData(d);
		} catch (e) {
			setError(e.message || "Moderators and admins only.");
		}
	}, []);

	useEffect(() => { load(); }, [load]);

	async function userAction(username, action, extra = {}) {
		setError("");
		setNotice("");
		try {
			await api("POST", `/api/mod/users/${encodeURIComponent(username)}/action`, { action, ...extra });
			setNotice(`Done: ${action} on ${username}.`);
			load();
		} catch (e) {
			setError(e.message);
		}
	}

	async function resolveReport(id, action) {
		try {
			await api("POST", `/api/mod/reports/${id}/resolve`, { action });
			setNotice(`Report ${action}.`);
			load();
		} catch (e) {
			setError(e.message);
		}
	}

	async function sendReply(id) {
		const text = (replyMap[id] || "").trim();
		if (!text) return;
		try {
			await api("POST", `/api/mod/contacts/${id}/reply`, { text });
			setReplyMap((p) => ({ ...p, [id]: "" }));
			setNotice("Reply sent.");
			load();
		} catch (e) {
			setError(e.message);
		}
	}

	const users = (data?.users || []).filter((u) => !q.trim() || u.username.toLowerCase().includes(q.trim().toLowerCase()));

	return (
		<div style={{ height: "100%", display: "flex", flexDirection: "column", background: "var(--os-bg, #181a1f)", color: "var(--os-text, #e8eaed)", padding: 14, overflow: "hidden" }}>
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
				<div>
					<h2 style={{ margin: 0, fontSize: 18 }}>Moderator Control Panel</h2>
					<div style={{ fontSize: 12, opacity: 0.7 }}>Site-wide moderation: users, reports, support threads, AI safety flags &amp; feedback</div>
				</div>
				<button className="os-btn" onClick={load} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.06)", color: "inherit", cursor: "pointer" }}>
					Refresh
				</button>
			</div>

			<div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
				{TABS.map((t) => (
					<button
						key={t}
						onClick={() => setTab(t)}
						style={{
							padding: "6px 14px",
							borderRadius: 999,
							border: "1px solid rgba(255,255,255,0.14)",
							background: tab === t ? "#8ab4f8" : "rgba(255,255,255,0.05)",
							color: tab === t ? "#111" : "inherit",
							fontWeight: 600,
							fontSize: 12.5,
							cursor: "pointer",
							textTransform: "capitalize",
						}}
					>
						{t}
					</button>
				))}
			</div>

			{error && <div style={{ padding: "8px 12px", borderRadius: 8, background: "rgba(242,139,130,0.15)", color: "#f28b82", marginBottom: 10, fontSize: 13 }}>{error}</div>}
			{notice && <div style={{ padding: "8px 12px", borderRadius: 8, background: "rgba(129,201,149,0.15)", color: "#81c995", marginBottom: 10, fontSize: 13 }}>{notice}</div>}

			<div style={{ flex: 1, overflowY: "auto", paddingRight: 4 }}>
				{!data && !error && <p style={{ opacity: 0.7 }}>Loading moderator data…</p>}

				{data && tab === "users" && (
					<div>
						<input
							placeholder="Search users…"
							value={q}
							onChange={(e) => setQ(e.target.value)}
							style={{ width: "100%", maxWidth: 320, padding: "8px 12px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(0,0,0,0.25)", color: "inherit", marginBottom: 10 }}
						/>
						<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
							{users.map((u) => {
								const muted = u.mutedUntil && u.mutedUntil > Date.now();
								return (
									<div key={u.username} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
										<div>
											<strong>{u.username}</strong>{" "}
											<span style={{ fontSize: 11, padding: "2px 6px", borderRadius: 6, background: "rgba(138,180,248,0.18)", color: "#8ab4f8" }}>{u.role}</span>
											{u.suspended && <span style={{ marginLeft: 6, fontSize: 11, color: "#f28b82" }}>Suspended</span>}
											{u.locked && <span style={{ marginLeft: 6, fontSize: 11, color: "#fdd663" }}>Locked</span>}
											{muted && <span style={{ marginLeft: 6, fontSize: 11, color: "#faa61a" }}>Muted</span>}
										</div>
										{u.role !== "admin" && (
											<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
												<button className="os-btn" onClick={() => userAction(u.username, "warn", { reason: "Moderator warning: follow community rules." })} style={btnStyle}>Warn</button>
												{muted
													? <button onClick={() => userAction(u.username, "unmute")} style={btnStyle}>Unmute</button>
													: <button onClick={() => userAction(u.username, "mute", { minutes: 15, reason: "Muted by moderator" })} style={btnStyle}>Mute 15m</button>
												}
												{u.locked && <button onClick={() => userAction(u.username, "unlock")} style={btnStyle}>Unlock</button>}
												<button onClick={() => userAction(u.username, "kick", { reason: "Disconnected by moderator" })} style={btnStyle}>Kick</button>
												{u.suspended
													? <button onClick={() => userAction(u.username, "unsuspend")} style={btnStyle}>Unsuspend</button>
													: <button onClick={() => userAction(u.username, "suspend", { reason: "Suspended by moderator" })} style={{ ...btnStyle, color: "#f28b82" }}>Suspend</button>
												}
											</div>
										)}
									</div>
								);
							})}
						</div>
					</div>
				)}

				{data && tab === "reports" && (
					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						{(data.reports || []).length === 0 && <p style={{ opacity: 0.7 }}>No reports.</p>}
						{(data.reports || []).map((r) => (
							<div key={r.id} style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
								<div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
									<strong>{r.target || r.extensionId || r.id}</strong>
									<span style={{ fontSize: 12, opacity: 0.7 }}>{r.status || "open"} • {timeAgo(r.at)}</span>
								</div>
								<p style={{ margin: "6px 0", fontSize: 13 }}>{r.reason}</p>
								{(!r.status || r.status === "open") && (
									<div style={{ display: "flex", gap: 8 }}>
										<button onClick={() => resolveReport(r.id, "dismiss")} style={btnStyle}>Dismiss</button>
										<button onClick={() => resolveReport(r.id, "remove")} style={{ ...btnStyle, color: "#f28b82" }}>Mark Removed</button>
									</div>
								)}
							</div>
						))}
					</div>
				)}

				{data && tab === "contacts" && (
					<div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
						{(data.contacts || []).length === 0 && <p style={{ opacity: 0.7 }}>No support threads.</p>}
						{(data.contacts || []).map((t) => (
							<div key={t.id} style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
								<div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
									<strong>{t.user} — {t.subject || "Support"}</strong>
									<span style={{ fontSize: 12, opacity: 0.7 }}>{timeAgo(t.updatedAt || t.createdAt)}</span>
								</div>
								{(t.messages || []).map((m, i) => (
									<div key={i} style={{ fontSize: 13, marginBottom: 4, opacity: m.from === "user" ? 0.95 : 0.8 }}>
										<strong>{m.author}:</strong> {m.text}
									</div>
								))}
								<div style={{ display: "flex", gap: 6, marginTop: 8 }}>
									<input
										placeholder="Reply as moderator…"
										value={replyMap[t.id] || ""}
										onChange={(e) => setReplyMap((p) => ({ ...p, [t.id]: e.target.value }))}
										style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.14)", background: "rgba(0,0,0,0.25)", color: "inherit" }}
									/>
									<button onClick={() => sendReply(t.id)} style={btnStyle}>Reply</button>
								</div>
							</div>
						))}
					</div>
				)}

				{data && tab === "flags" && (
					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						{(data.flags || []).length === 0 && <p style={{ opacity: 0.7 }}>No AI safety flags.</p>}
						{(data.flags || []).map((f, i) => (
							<div key={f.id || i} style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
								<strong>{f.user}</strong> — <span style={{ color: "#fdd663" }}>{f.category}</span> ({timeAgo(f.at)})
								{f.excerpt && <p style={{ margin: "6px 0 0", fontSize: 13, opacity: 0.85 }}>{f.excerpt}</p>}
							</div>
						))}
					</div>
				)}

				{data && tab === "feedback" && (
					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						{(data.feedback || []).length === 0 && <p style={{ opacity: 0.7 }}>No feedback yet.</p>}
						{(data.feedback || []).map((f, i) => (
							<div key={f.id || i} style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
								<strong>{f.user || "Anonymous"}</strong> <span style={{ fontSize: 12, opacity: 0.7 }}>{timeAgo(f.at)}</span>
								<p style={{ margin: "6px 0 0", fontSize: 13 }}>{f.text || f.message}</p>
							</div>
						))}
					</div>
				)}
			</div>
		</div>
	);
}

const btnStyle = {
	padding: "5px 10px",
	borderRadius: 8,
	border: "1px solid rgba(255,255,255,0.16)",
	background: "rgba(255,255,255,0.07)",
	color: "inherit",
	fontSize: 12,
	cursor: "pointer",
};
