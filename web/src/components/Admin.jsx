import { useEffect, useRef, useState } from "react";
import { api, timeAgo } from "../lib/api.js";

const TABS = ["overview", "pending", "contacts", "users", "extensions", "reports", "feedback", "settings", "errors", "audit"];

// Admin panel. The server checks admin rights on every request; this screen only shows what the server allows.
export default function Admin({ isAdmin }) {
	const [tab, setTab] = useState("overview");
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [reloads, setReloads] = useState(0);
	const prevTabRef = useRef(tab);
	const reload = () => setReloads((n) => n + 1);

	useEffect(() => {
		if (!isAdmin) return;
		let cancelled = false;
		if (prevTabRef.current !== tab) {
			prevTabRef.current = tab;
			setData(null);
		}
		setError("");
		const paths = {
			overview: "/api/admin/overview",
			users: "/api/admin/users",
			extensions: "/api/admin/extensions",
			reports: "/api/admin/reports",
			feedback: "/api/admin/feedback",
			settings: "/api/admin/config",
			audit: "/api/admin/audit",
			pending: "/api/admin/pending",
			contacts: "/api/admin/contacts",
			errors: "/api/admin/errors",
		};
		api("GET", paths[tab])
			.then((d) => { if (!cancelled) setData(d); })
			.catch((e) => { if (!cancelled) setError(e.message); });
		return () => { cancelled = true; };
	}, [tab, isAdmin, reloads]);

	if (!isAdmin) {
		return (
			<div className="internal-body">
				<p className="empty-note">Admins only.</p>
			</div>
		);
	}

	return (
		<div className="internal-body">
			<div className="admin-tabs">
				{TABS.map((name) => (
					<button key={name} className={"admin-tab" + (tab === name ? " active" : "")} onClick={() => setTab(name)}>
						{name[0].toUpperCase() + name.slice(1)}
					</button>
				))}
			</div>
			{error && <p className="empty-note error">{error}</p>}
			{!data && !error && <p className="empty-note">Loading…</p>}
			{data && tab === "overview" && <Overview s={data} />}
			{data && tab === "users" && <Users users={data.users} reload={reload} />}
			{data && tab === "extensions" && <Extensions list={data.extensions} reload={reload} />}
			{data && tab === "reports" && <Reports list={data.reports} reload={reload} />}
			{data && tab === "feedback" && <Feedback list={data.feedback} reload={reload} />}
			{data && tab === "settings" && <Settings config={data.config} reload={reload} />}
			{data && tab === "errors" && <Errors errors={data.errors} />}
			{data && tab === "pending" && <PendingAccounts list={data.pending} reload={reload} />}
			{data && tab === "contacts" && <AdminContacts list={data.contacts} reload={reload} />}
			{data && tab === "audit" && <Audit entries={data.entries} />}
		</div>
	);
}

function Overview({ s }) {
	const [health, setHealth] = useState(null);
	useEffect(() => {
		api("GET", "/api/admin/health").then(setHealth).catch(() => {});
	}, []);
	const stat = (label, value) => (
		<div className="stat" key={label}>
			<div className="stat-value">{String(value)}</div>
			<div className="stat-label">{label}</div>
		</div>
	);
	const week = s.signInsWeek ?? [0, 0, 0, 0, 0, 0, 0];
	const max = Math.max(1, ...week);
	const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	return (
		<div>
			<div className="stats">
				{stat("Users", s.users)}
				{stat("Suspended", s.suspended)}
				{stat("Extensions", s.extensions)}
				{stat("Open reports", s.openReports)}
				{stat("Active sessions", s.activeSessions)}
				{stat("Sign-ins (24h)", s.signInsToday)}
				{health && stat("Uptime (hours)", (health.uptimeSeconds / 3600).toFixed(1))}
				{health && stat("Memory (MB)", health.memoryMb)}
				{health && stat("Requests", health.requests)}
				{health && stat("Errors logged", health.errorCount)}
			</div>
			<section className="internal-section">
				<h2>Sign-ins, last 7 days</h2>
				<div className="bars">
					{week.map((count, i) => {
						const day = new Date(Date.now() - (6 - i) * 86400000).getDay();
						return (
							<div key={i} className="bar-col">
								<span className="bar-count">{count}</span>
								<div className="bar" style={{ height: Math.max(2, Math.round((count / max) * 100)) + "%" }} />
								<span className="bar-label">{names[day]}</span>
							</div>
						);
					})}
				</div>
			</section>
		</div>
	);
}

// Users: search and CSV export on top of the list.
function Users({ users, reload }) {
	const [q, setQ] = useState("");
	const shown = users.filter((u) => !q.trim() || (u.email || "").toLowerCase().includes(q.trim().toLowerCase()));

	function exportCsv() {
		const rows = [
			["username", "created", "last_sign_in", "suspended", "admin", "sessions", "extensions"],
			...users.map((u) => [
				u.email,
				new Date(u.createdAt).toISOString(),
				u.lastSignInAt ? new Date(u.lastSignInAt).toISOString() : "",
				u.suspended,
				u.isAdmin,
				u.sessions,
				u.extensions,
			]),
		];
		const csvCell = (v) => {
			let s = String(v ?? "");
			if (/^[=+\-@]/.test(s)) s = "'" + s;
			return '"' + s.replace(/"/g, '""') + '"';
		};
		const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
		const link = document.createElement("a");
		link.href = url;
		link.download = "mathlab-users-" + new Date().toISOString().slice(0, 10) + ".csv";
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	return (
		<div>
			<div className="row-tools">
				<input className="search-field" type="text" placeholder="Search users" value={q} onChange={(e) => setQ(e.target.value)} />
				<span className="spacer-flex" />
				<button className="button" onClick={exportCsv}>Export CSV</button>
			</div>
			<UsersList users={shown} reload={reload} />
		</div>
	);
}

function UsersList({ users, reload }) {
	const run = (fn) => fn().then(reload).catch((e) => alert(e.message));
	return (
		<section className="internal-section">
			<h2>Users ({users.length})</h2>
			{users.map((u) => {
				const email = encodeURIComponent(u.email);
				const status = [u.isAdmin ? "Admin" : null, u.status === "pending" ? "Pending approval" : null, u.suspended ? "Suspended" : null].filter(Boolean).join(" · ") || "Active";
				return (
					<div key={u.email} className="list-row admin-row">
						<span className="what">
							<span>{u.email}</span>
							<small>
								{status} · {u.sessions} sessions · {u.extensions} extensions · last sign-in {timeAgo(u.lastSignInAt)} · joined{" "}
								{new Date(u.createdAt).toLocaleDateString()}
							</small>
						</span>
						{!u.isAdmin && (
							<span className="row-actions">
								<button className="button" onClick={() => run(() => api("POST", `/api/admin/users/${email}/suspend`, { suspended: !u.suspended }))}>
									{u.suspended ? "Unsuspend" : "Suspend"}
								</button>
								<button
									className="button"
									onClick={() =>
										run(async () => {
											if (!confirm(`Reset the password for ${u.email}? They will be signed out everywhere.`)) return;
											const r = await api("POST", `/api/admin/users/${email}/reset-password`);
											alert(`Temporary password for ${u.email}: ${r.temporaryPassword}\n\nShare it privately. It is shown only once.`);
										})
									}
								>
									Reset password
								</button>
								<button className="button" onClick={() => run(() => api("POST", `/api/admin/users/${email}/sign-out`))}>
									Sign out everywhere
								</button>
								<button
									className="button danger"
									onClick={() => run(() => api("DELETE", `/api/admin/users/${email}`))}
								>
									Delete
								</button>
							</span>
						)}
					</div>
				);
			})}
		</section>
	);
}

function Extensions({ list, reload }) {
	return (
		<section className="internal-section">
			<h2>Extensions ({list.length})</h2>
			{list.length === 0 && <p className="empty-note">No extensions published yet.</p>}
			{list.map((ext) => (
				<div key={ext.id} className="list-row admin-row">
					<span className="what">
						<span>
							{ext.name} v{ext.version}
						</span>
						<small>
							by {ext.author} · runs on {ext.matches.join(", ")} · {ext.openReports} open reports
						</small>
					</span>
					<span className="row-actions">
						<button
							className="button danger"
							onClick={() => {
								if (!confirm(`Delete "${ext.name}" for everyone?`)) return;
								api("DELETE", `/api/extensions/${ext.id}`).then(reload).catch((e) => alert(e.message));
							}}
						>
							Delete
						</button>
					</span>
				</div>
			))}
		</section>
	);
}

function Reports({ list, reload }) {
	return (
		<section className="internal-section">
			<h2>Reports ({list.length})</h2>
			{list.length === 0 && <p className="empty-note">No reports.</p>}
			{list.map((r) => (
				<div key={r.id} className="list-row admin-row">
					<span className="what">
						<span>
							{r.extensionName} · {r.status}
						</span>
						<small>
							"{r.reason}" · reported by {r.reporter} · {timeAgo(r.createdAt)}
						</small>
					</span>
					{r.status === "open" && (
						<span className="row-actions">
							<button className="button" onClick={() => api("POST", `/api/admin/reports/${r.id}/dismiss`).then(reload).catch((e) => alert(e.message))}>
								Dismiss
							</button>
							<button
								className="button danger"
								onClick={() => {
									if (!confirm(`Remove "${r.extensionName}" for everyone?`)) return;
									api("POST", `/api/admin/reports/${r.id}/remove`).then(reload).catch((e) => alert(e.message));
								}}
							>
								Remove extension
							</button>
						</span>
					)}
				</div>
			))}
		</section>
	);
}

function Feedback({ list, reload }) {
	return (
		<section className="internal-section">
			<h2>Feedback ({list.length})</h2>
			{list.length === 0 && <p className="empty-note">No feedback yet.</p>}
			{list.map((item) => (
				<div key={item.id} className="list-row admin-row">
					<span className="what">
						<span>{item.message}</span>
						<small>
							{item.from} · {timeAgo(item.createdAt)}
						</small>
					</span>
					<span className="row-actions">
						<button className="button danger" onClick={() => api("DELETE", `/api/admin/feedback/${item.id}`).then(reload).catch((e) => alert(e.message))}>
							Delete
						</button>
					</span>
				</div>
			))}
		</section>
	);
}

// Timestamp to the value a datetime-local input expects (local time, no timezone).
function toLocalInput(ms) {
	const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
	return d.toISOString().slice(0, 16);
}

// Sign-up rules, invite codes, maintenance mode and the banner text.
function Settings({ config, reload }) {
	const [mode, setMode] = useState(config.signupMode);
	const [maintenance, setMaintenance] = useState(config.maintenance);
	// Expected return time, shown to people on the maintenance screen. Stored as a timestamp.
	const [until, setUntil] = useState(config.maintenanceUntil ? toLocalInput(config.maintenanceUntil) : "");
	const [announcement, setAnnouncement] = useState(config.announcement);
	const [loginLimit, setLoginLimit] = useState(config.limits?.loginPer15Min ?? 30);
	const [status, setStatus] = useState("");
	const invites = config.invites ?? [];

	async function save() {
		try {
			const maintenanceUntil = until ? new Date(until).getTime() : null;
			await api("PUT", "/api/admin/config", { signupMode: mode, maintenance, maintenanceUntil, announcement, limits: { loginPer15Min: Number(loginLimit) } });
			setStatus("Saved.");
			reload();
		} catch (err) {
			setStatus(err.message);
		}
	}

	async function createInvite() {
		try {
			const { code } = await api("POST", "/api/admin/invites");
			setStatus("New invite code: " + code);
			reload();
		} catch (err) {
			setStatus(err.message);
		}
	}

	async function deleteInvite(code) {
		try {
			await api("DELETE", "/api/admin/invites/" + encodeURIComponent(code));
			reload();
		} catch (err) {
			setStatus(err.message);
		}
	}

	async function purgeChat(body) {
		try {
			const res = await api("POST", "/api/admin/purge-chat", body);
			const count = res.purged ?? res.deleted ?? res.count ?? 0;
			setStatus(`Purged ${count} message(s).`);
		} catch (err) {
			setStatus(err.message);
		}
	}

	return (
		<div>
			<section className="internal-section">
				<h2>Sign-ups and access</h2>
				<div className="setting">
					<div className="label">Sign-up mode</div>
					<select value={mode} onChange={(e) => setMode(e.target.value)}>
						<option value="open">Open: anyone can create an account</option>
						<option value="invite">Invite only: people need an invite code</option>
					</select>
				</div>
				<div className="setting">
					<div className="label">Maintenance mode</div>
					<button type="button" role="switch" aria-checked={maintenance} className={"toggle" + (maintenance ? " on" : "")} onClick={() => setMaintenance(!maintenance)} />
				</div>
				<div className="setting">
					<div className="label">Expected back at (optional, shown on the maintenance screen)</div>
					<input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} />
				</div>
			</section>
			<section className="internal-section">
				<h2>Invite codes</h2>
				<div className="setting">
					<div className="label">Create a code</div>
					<button className="button" onClick={createInvite}>New invite code</button>
				</div>
				{invites.length === 0 && <p className="empty-note">No invite codes yet. In invite-only mode, people need a code to create an account.</p>}
				{invites.map((inv) => (
					<div key={inv.code} className="list-row admin-row">
						<span className="what">
							<span>{inv.code}</span>
							<small>{inv.usedBy ? "Used by " + inv.usedBy : "Unused"}</small>
						</span>
						<span className="row-actions">
							<button className="button danger" onClick={() => deleteInvite(inv.code)}>Delete</button>
						</span>
					</div>
				))}
			</section>
			<section className="internal-section">
				<h2>Limits</h2>
				<div className="setting">
					<div className="label">Sign-in attempts per network, every 15 minutes</div>
					<input type="number" min={5} max={1000} value={loginLimit} onChange={(e) => setLoginLimit(e.target.value)} />
				</div>
			</section>
			<section className="internal-section">
				<h2>Announcement</h2>
				<div className="setting">
					<div className="label">Banner message</div>
					<textarea rows={2} value={announcement} onChange={(e) => setAnnouncement(e.target.value)} placeholder="Leave empty to hide the banner" />
				</div>
			</section>
			<section className="internal-section">
				<h2>Chat Management / Manual Purge</h2>
				<div className="setting">
					<div className="label">Manually clear chat history</div>
					<span className="row-actions">
						<button type="button" className="button" onClick={() => purgeChat({ scope: "channels", keepPinned: true })}>
							Purge Channels (keep pinned)
						</button>
						<button type="button" className="button" onClick={() => purgeChat({ scope: "dms" })}>
							Purge All DMs
						</button>
						<button type="button" className="button danger" onClick={() => purgeChat({ scope: "all", keepPinned: false })}>
							Purge Everything
						</button>
					</span>
				</div>
			</section>
			<div className="row save-row">
				<span className="muted">{status}</span>
				<button className="primary" onClick={save}>Save settings</button>
			</div>
		</div>
	);
}

function Audit({ entries }) {
	return (
		<section className="internal-section">
			<h2>Recent activity</h2>
			{entries.length === 0 && <p className="empty-note">Nothing logged yet.</p>}
			{entries.map((e, i) => (
				<div key={i} className="list-row">
					<span className="when">{new Date(e.at).toLocaleString()}</span>
					<span className="what">
						<span>{e.action}</span>
						<small>
							{e.actor}
							{e.target ? " to " + e.target : ""}
						</small>
					</span>
				</div>
			))}
		</section>
	);
}

function Errors({ errors }) {
	return (
		<section className="internal-section">
			<h2>Server errors ({errors.length})</h2>
			{errors.length === 0 && <p className="empty-note">No errors logged since the server started.</p>}
			{errors.map((e, i) => (
				<div key={i} className="list-row">
					<span className="when">{new Date(e.at).toLocaleString()}</span>
					<span className="what">
						<span>{e.message}</span>
						<small>{e.where}</small>
					</span>
				</div>
			))}
		</section>
	);
}

// Accounts waiting for approval. Approve lets them in; reject removes the account.
function PendingAccounts({ list, reload }) {
	const decide = (email, verb) => {
		if (verb === "reject" && !confirm(`Reject and remove ${email}?`)) return;
		api("POST", `/api/admin/users/${encodeURIComponent(email)}/${verb}`).then(reload).catch((e) => alert(e.message));
	};
	return (
		<section className="internal-section">
			<h2>Waiting for approval ({list.length})</h2>
			{list.length === 0 && <p className="empty-note">Nobody is waiting.</p>}
			{list.map((p) => (
				<div key={p.email} className="list-row admin-row">
					<span className="what">
						<span>{p.email}</span>
						<small>Signed up {timeAgo(p.createdAt)}</small>
					</span>
					<span className="row-actions">
						<button className="button" onClick={() => decide(p.email, "approve")}>Approve</button>
						<button className="button danger" onClick={() => decide(p.email, "reject")}>Reject</button>
					</span>
				</div>
			))}
		</section>
	);
}

// Contact conversations. Admins can read, reply, and close. Opening one marks it as read.
function AdminContacts({ list, reload }) {
	const [openId, setOpenId] = useState(null);
	const [reply, setReply] = useState("");
	const [error, setError] = useState("");
	const current = list.find((t) => t.id === openId);

	function open(thread) {
		setOpenId(thread.id);
		setReply("");
		setError("");
		if (thread.unreadForAdmin) api("POST", `/api/admin/contacts/${thread.id}/read`).then(reload).catch(() => {});
	}

	async function send() {
		try {
			await api("POST", `/api/admin/contacts/${openId}/reply`, { text: reply });
			setReply("");
			reload();
		} catch (err) {
			setError(err.message);
		}
	}

	return (
		<div className="contact-admin">
			<section className="internal-section">
				<h2>Contact messages ({list.length})</h2>
				{list.length === 0 && <p className="empty-note">No messages yet.</p>}
				{list.map((t) => (
					<button key={t.id} className={"contact-row" + (t.unreadForAdmin ? " unread" : "") + (openId === t.id ? " active" : "")} onClick={() => open(t)}>
						<span className="what">
							<span>{t.subject || "Conversation"} · {t.user}</span>
							<small>
								{t.status === "closed" ? "Closed · " : ""}
								{t.unreadForAdmin ? "New message · " : ""}
								{t.messages.length} messages · {timeAgo(t.updatedAt)}
							</small>
						</span>
					</button>
				))}
			</section>

			{current && (
				<section className="internal-section">
					<h2>{current.subject || "Conversation"} with {current.user}</h2>
					<div className="contact-body">
						{current.messages.map((m, i) => (
							<div key={i} className={"bubble " + (m.from === "admin" ? "from-me" : "from-admin")}>
								<div className="bubble-meta">{m.from === "admin" ? "Admin (" + m.author + ")" : current.user} · {new Date(m.at).toLocaleString()}</div>
								<div className="bubble-text">{m.text}</div>
							</div>
						))}
						{error && <p className="error">{error}</p>}
						<div className="reply-row">
							<textarea rows={3} placeholder="Reply to this user" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} />
							<button className="button" disabled={!reply.trim()} onClick={send}>Send reply</button>
						</div>
						<div className="row-actions">
							{current.status !== "closed" && (
								<button className="button danger" onClick={() => api("POST", `/api/admin/contacts/${current.id}/close`).then(reload).catch((e) => setError(e.message))}>
									Close conversation
								</button>
							)}
						</div>
					</div>
				</section>
			)}
		</div>
	);
}
