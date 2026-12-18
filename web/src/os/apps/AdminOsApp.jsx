import { StoreReviewTab } from "./AdminStore.jsx";
import { UsersTab } from "./AdminUsers.jsx";
import { SafetyTab } from "./AdminSafety.jsx";
// AdminOsApp — admin-only OS Control Center.
//
// Tabs: Migration & Security | Storage | Users | Apps | Store Review | Safety | Crashes | Access Log | Blocked sites | Built-in pages
//
// Security note (CLIENT side): the isAdmin flag controls display only.
// Every API call is enforced server-side regardless of this flag.
//
// All text from the server is rendered with text nodes, never innerHTML.

import { useState, useEffect, useCallback } from "react";
import { api, timeAgo } from "../../lib/api.js";
import "./adminOs.css";

const TABS = [
	"Migration & Security",
	"Storage",
	"Users",
	"Apps",
	"Store Review",
	"Safety",
	"Crashes",
	"Access Log",
	"Blocked sites",
	"Built-in pages",
];

function isUserV2(u) {
	return u?.schemaVersion === 2 || u?.version === 2 || u?.migrated === true || u?.isV2 === true || u?.authVersion === 2;
}

function isUserLocked(u) {
	return !!u?.locked || (!!u?.lockedUntil && u.lockedUntil > Date.now()) || u?.status === "locked";
}

// ── Migration & Security tab ─────────────────────────────────────────────────

function MigrationSecurityTab() {
	const [overview, setOverview] = useState(null);
	const [users, setUsers] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [notice, setNotice] = useState("");

	const [migratingAll, setMigratingAll] = useState(false);

	const [audience, setAudience] = useState("all");
	const [targetUser, setTargetUser] = useState("");
	const [broadcastMsg, setBroadcastMsg] = useState("");
	const [broadcastBusy, setBroadcastBusy] = useState(false);

	const [keepPinned, setKeepPinned] = useState(true);
	const [purgeBusy, setPurgeBusy] = useState("");

	const [telemetry, setTelemetry] = useState(null);
	const [maintMinutes, setMaintMinutes] = useState("15");
	const [maintDuration, setMaintDuration] = useState("30");
	const [maintMessage, setMaintMessage] = useState("");
	const [maintBusy, setMaintBusy] = useState(false);
	const [backupBusy, setBackupBusy] = useState(false);

	useEffect(() => {
		let cancelled = false;
		function fetchTelemetry() {
			api("GET", "/api/admin/telemetry")
				.then((t) => { if (!cancelled) setTelemetry(t); })
				.catch(() => {});
		}
		fetchTelemetry();
		const timer = setInterval(fetchTelemetry, 5000);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, []);

	async function handleScheduleMaintenance(clear = false) {
		setMaintBusy(true);
		setErr("");
		setNotice("");
		try {
			const payload = clear
				? { clear: true }
				: {
					minutesFromNow: Math.max(0, Number(maintMinutes || 0)),
					durationMinutes: Math.max(1, Number(maintDuration || 15)),
					duration: Math.max(1, Number(maintDuration || 15)),
					message: maintMessage.trim(),
				};
			await api("POST", "/api/admin/maintenance/schedule", payload);
			setNotice(clear ? "Scheduled maintenance cleared." : "Maintenance window scheduled.");
			if (clear) setMaintMessage("");
		} catch (e) {
			setErr(e.message);
		} finally {
			setMaintBusy(false);
		}
	}

	async function handleDownloadBackup() {
		setBackupBusy(true);
		setErr("");
		setNotice("");
		try {
			const res = await fetch("/api/admin/backup", { credentials: "same-origin" });
			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(errData.error || `Backup failed (${res.status})`);
			}
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = `mathlab-backup-${new Date().toISOString().slice(0, 10)}.json`;
			document.body.appendChild(a);
			a.click();
			a.remove();
			URL.revokeObjectURL(url);
			setNotice("Database backup downloaded.");
		} catch (e) {
			setErr(e.message);
		} finally {
			setBackupBusy(false);
		}
	}

	const load = useCallback(() => {
		setLoading(true);
		setErr("");
		Promise.all([
			api("GET", "/api/admin/overview"),
			api("GET", "/api/admin/users"),
		])
			.then(([ov, us]) => {
				setOverview(ov || {});
				setUsers(us?.users || []);
			})
			.catch((e) => setErr(e.message))
			.finally(() => setLoading(false));
	}, []);

	useEffect(() => { load(); }, [load]);

	const totalUsers = overview?.users ?? users.length;
	const v2Count = overview?.v2Users ?? overview?.migratedUsers ?? overview?.migratedCount ?? users.filter(isUserV2).length;
	const v1Count = overview?.v1Users ?? overview?.legacyUsers ?? overview?.legacyCount ?? Math.max(0, totalUsers - v2Count);
	const lockedCount = overview?.lockedUsers ?? overview?.locked ?? overview?.lockedCount ?? users.filter(isUserLocked).length;
	const pct = totalUsers > 0 ? Math.min(100, Math.round((v2Count / totalUsers) * 100)) : 0;

	async function handleForceMigrateAll() {
		setMigratingAll(true);
		setErr("");
		setNotice("");
		try {
			const res = await api("POST", "/api/admin/users/force-migrate-all", {});
			const count = res?.count ?? res?.migrated ?? res?.affected;
			setNotice(count !== undefined
				? `Forced re-migration queued for ${count} non-admin account(s).`
				: "Forced re-migration queued for all non-admin accounts.");
			load();
		} catch (e) {
			setErr(e.message);
		} finally {
			setMigratingAll(false);
		}
	}

	async function handleBroadcast(e) {
		e.preventDefault();
		const msg = broadcastMsg.trim();
		const target = audience === "user" ? targetUser.trim() : "";
		if (!msg) { setErr("Enter a broadcast message."); return; }
		if (audience === "user" && !target) { setErr("Enter a target username."); return; }

		setBroadcastBusy(true);
		setErr("");
		setNotice("");
		try {
			await api("POST", "/api/admin/broadcast", {
				message: msg,
				...(target ? { target, username: target } : {}),
			});
			setBroadcastMsg("");
			if (audience === "user") setTargetUser("");
			setNotice(target ? `Notice sent to ${target}.` : "Broadcast notice sent to all users.");
		} catch (ex) {
			setErr(ex.message);
		} finally {
			setBroadcastBusy(false);
		}
	}

	async function handlePurge(scope) {
		setPurgeBusy(scope);
		setErr("");
		setNotice("");
		try {
			const res = await api("POST", "/api/admin/purge-chat", { scope, keepPinned });
			const removed = res?.removed ?? 0;
			setNotice(`Chat purge (${scope}) complete: ${removed} message(s) removed.`);
		} catch (e) {
			setErr(e.message);
		} finally {
			setPurgeBusy("");
		}
	}

	if (loading && !overview) return <p className="os-adminOs-loading">Loading control center…</p>;

	return (
		<div className="os-adminOs-stack">
			{err && <p className="os-adminOs-error" role="alert">{err}</p>}
			{notice && <p className="os-adminOs-notice" role="status">{notice}</p>}

			<div className="os-adminOs-stat-grid">
				<div className="os-adminOs-stat-card">
					<span className="os-adminOs-stat-label">Total Accounts</span>
					<span className="os-adminOs-stat-value">{totalUsers}</span>
					<span className="os-adminOs-stat-sub">{overview?.activeSessions ?? 0} active sessions</span>
				</div>
				<div className="os-adminOs-stat-card">
					<span className="os-adminOs-stat-label">Migrated v2</span>
					<span className="os-adminOs-stat-value">{v2Count}</span>
					<span className="os-adminOs-stat-sub">{pct}% of accounts</span>
				</div>
				<div className="os-adminOs-stat-card">
					<span className="os-adminOs-stat-label">Legacy v1</span>
					<span className="os-adminOs-stat-value">{v1Count}</span>
					<span className="os-adminOs-stat-sub">Pending v2 upgrade</span>
				</div>
				<div className="os-adminOs-stat-card">
					<span className="os-adminOs-stat-label">Locked Accounts</span>
					<span className="os-adminOs-stat-value">{lockedCount}</span>
					<span className="os-adminOs-stat-sub">{overview?.suspended ?? 0} suspended</span>
				</div>
			</div>

			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Account Migration (v1 → v2)</h3>
						<p className="os-adminOs-card-desc">Track schema migration across accounts and force non-admins to re-migrate on next sign-in.</p>
					</div>
					<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
						<button type="button" className="os-adminOs-btn" onClick={load} disabled={loading}>
							Refresh
						</button>
						<button
							type="button"
							className="os-adminOs-btn os-adminOs-btn-primary"
							onClick={handleForceMigrateAll}
							disabled={migratingAll}
						>
							{migratingAll ? "Migrating…" : "Force Re-Migrate All Non-Admins"}
						</button>
					</div>
				</div>
				<div className="os-adminOs-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
					<div className="os-adminOs-progress-fill" style={{ width: `${pct}%` }} />
				</div>
				<div className="os-adminOs-progress-meta">
					<span>{v2Count} migrated (v2) · {v1Count} legacy (v1)</span>
					<strong>{pct}%</strong>
				</div>
			</section>

			<section className="os-adminOs-card">
				<h3 className="os-adminOs-card-title">Broadcast Notice</h3>
				<p className="os-adminOs-card-desc">Send a system notice to every online user or a specific username.</p>
				<form onSubmit={handleBroadcast} className="os-adminOs-form-grid">
					<label className="os-adminOs-field">
						<span>Audience</span>
						<select className="os-adminOs-input" value={audience} onChange={(e) => setAudience(e.target.value)}>
							<option value="all">All users</option>
							<option value="user">Specific username</option>
						</select>
					</label>
					{audience === "user" && (
						<label className="os-adminOs-field">
							<span>Target username</span>
							<input
								className="os-adminOs-input"
								type="text"
								placeholder="e.g. alex"
								value={targetUser}
								onChange={(e) => setTargetUser(e.target.value)}
								maxLength={80}
							/>
						</label>
					)}
					<label className="os-adminOs-field os-adminOs-field-wide">
						<span>Message</span>
						<textarea
							className="os-adminOs-textarea"
							rows={2}
							maxLength={500}
							placeholder="Announcement or security notice…"
							value={broadcastMsg}
							onChange={(e) => setBroadcastMsg(e.target.value)}
						/>
					</label>
					<div>
						<button type="submit" className="os-adminOs-btn os-adminOs-btn-primary" disabled={broadcastBusy}>
							{broadcastBusy ? "Sending…" : "Send Broadcast"}
						</button>
					</div>
				</form>
			</section>

			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Manual Chat Purge</h3>
						<p className="os-adminOs-card-desc">Immediately clear channel messages, direct messages, or all chat history.</p>
					</div>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={keepPinned} onChange={(e) => setKeepPinned(e.target.checked)} />
						<span>Keep pinned messages</span>
					</label>
				</div>
				<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
					<button
						type="button"
						className="os-adminOs-btn"
						disabled={!!purgeBusy}
						onClick={() => handlePurge("channels")}
					>
						{purgeBusy === "channels" ? "Purging…" : "Purge Channels"}
					</button>
					<button
						type="button"
						className="os-adminOs-btn"
						disabled={!!purgeBusy}
						onClick={() => handlePurge("dms")}
					>
						{purgeBusy === "dms" ? "Purging…" : "Purge DMs"}
					</button>
					<button
						type="button"
						className="os-adminOs-btn os-adminOs-btn-danger"
						disabled={!!purgeBusy}
						onClick={() => handlePurge("all")}
					>
						{purgeBusy === "all" ? "Purging…" : "Purge All Chat"}
					</button>
				</div>
			</section>

			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Live Telemetry</h3>
						<p className="os-adminOs-card-desc">Auto-refreshing every 5s: online presence, voice, memory/CPU, and security events.</p>
					</div>
				</div>
				<div className="os-adminOs-stat-grid">
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Online Users</span>
						<span className="os-adminOs-stat-value">{telemetry ? (telemetry.onlineUsers ?? telemetry.online ?? 0) : "—"}</span>
					</div>
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Active Sessions</span>
						<span className="os-adminOs-stat-value">{telemetry ? (telemetry.activeSessions ?? telemetry.sessions ?? 0) : "—"}</span>
					</div>
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Voice Users</span>
						<span className="os-adminOs-stat-value">{telemetry ? (telemetry.activeVoiceUsers ?? telemetry.voiceUsers ?? 0) : "—"}</span>
					</div>
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Memory / CPU</span>
						<span className="os-adminOs-stat-value" style={{ fontSize: 16 }}>
							{telemetry
								? `${telemetry.memoryMb ?? telemetry.memory?.rssMb ?? "—"} MB · ${telemetry.cpuPercent ?? telemetry.cpuLoad ?? "—"}%`
								: "—"}
						</span>
					</div>
				</div>
				{Array.isArray(telemetry?.securityEvents || telemetry?.recentSecurityEvents || telemetry?.events) &&
					(telemetry.securityEvents || telemetry.recentSecurityEvents || telemetry.events).length > 0 && (
					<ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 12 }}>
						{(telemetry.securityEvents || telemetry.recentSecurityEvents || telemetry.events).slice(0, 6).map((ev, idx) => (
							<li key={ev.id || idx} style={{ marginBottom: 4 }}>
								<span>{ev.action || ev.type || "Security event"}</span>
								{ev.email || ev.username ? <span> · <strong>{ev.email || ev.username}</strong></span> : null}
								{ev.at || ev.ts ? <span style={{ opacity: 0.7 }}> · {timeAgo(ev.at || ev.ts)}</span> : null}
							</li>
						))}
					</ul>
				)}
			</section>

			<section className="os-adminOs-card">
				<h3 className="os-adminOs-card-title">Scheduled Maintenance</h3>
				<p className="os-adminOs-card-desc">Schedule an upcoming maintenance window or clear the active schedule.</p>
				<form
					onSubmit={(e) => { e.preventDefault(); handleScheduleMaintenance(false); }}
					className="os-adminOs-form-grid"
				>
					<label className="os-adminOs-field">
						<span>Minutes from now</span>
						<input
							className="os-adminOs-input"
							type="number"
							min={0}
							value={maintMinutes}
							onChange={(e) => setMaintMinutes(e.target.value)}
							disabled={maintBusy}
						/>
					</label>
					<label className="os-adminOs-field">
						<span>Duration (minutes)</span>
						<input
							className="os-adminOs-input"
							type="number"
							min={1}
							value={maintDuration}
							onChange={(e) => setMaintDuration(e.target.value)}
							disabled={maintBusy}
						/>
					</label>
					<label className="os-adminOs-field os-adminOs-field-wide">
						<span>Message</span>
						<input
							className="os-adminOs-input"
							type="text"
							maxLength={240}
							placeholder="Scheduled maintenance window…"
							value={maintMessage}
							onChange={(e) => setMaintMessage(e.target.value)}
							disabled={maintBusy}
						/>
					</label>
					<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
						<button type="submit" className="os-adminOs-btn os-adminOs-btn-primary" disabled={maintBusy}>
							{maintBusy ? "Saving…" : "Schedule Maintenance"}
						</button>
						<button type="button" className="os-adminOs-btn" disabled={maintBusy} onClick={() => handleScheduleMaintenance(true)}>
							Clear
						</button>
					</div>
				</form>
			</section>

			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Database Backup</h3>
						<p className="os-adminOs-card-desc">Download a full JSON database backup snapshot.</p>
					</div>
					<button
						type="button"
						className="os-adminOs-btn os-adminOs-btn-primary"
						disabled={backupBusy}
						onClick={handleDownloadBackup}
					>
						{backupBusy ? "Preparing…" : "Download Backup"}
					</button>
				</div>
			</section>
		</div>
	);
}

// ── Reason prompt modal ──────────────────────────────────────────────────────
// Optional prop: extraField = { label, type, name, min, placeholder }
// When present, an extra input is shown above the reason textarea.
// onConfirm receives { reason, ...extraValues }.

function ReasonModal({ title, label, extraField, onConfirm, onCancel }) {
	const [reason, setReason] = useState("");
	const [extra, setExtra] = useState("");
	const [err, setErr] = useState("");

	function submit(e) {
		e.preventDefault();
		const trimmed = reason.trim();
		if (extraField) {
			if (extra.trim() === "") { setErr(`${extraField.label} is required.`); return; }
			if (extraField.type === "number") {
				const n = Number(extra);
				if (!Number.isFinite(n) || n < (extraField.min ?? 0)) {
					setErr(`${extraField.label} must be a number ≥ ${extraField.min ?? 0}.`);
					return;
				}
			}
		}
		if (!trimmed) { setErr("A reason is required."); return; }
		if (trimmed.length > 300) { setErr("Reason must be 300 characters or fewer."); return; }
		const result = { reason: trimmed };
		if (extraField) result[extraField.name] = extraField.type === "number" ? Number(extra) : extra;
		onConfirm(result);
	}

	return (
		<div className="os-adminOs-overlay" role="dialog" aria-modal="true" aria-label={title}>
			<div className="os-adminOs-modal">
				<h3 className="os-adminOs-modal-title">{title}</h3>
				<form onSubmit={submit}>
					{extraField && (
						<>
							<label className="os-adminOs-label" htmlFor="admin-extra">{extraField.label}</label>
							<input
								id="admin-extra"
								className="os-adminOs-input"
								style={{ width: "100%", boxSizing: "border-box", marginBottom: "10px" }}
								type={extraField.type || "text"}
								placeholder={extraField.placeholder || ""}
								value={extra}
								onChange={(e) => setExtra(e.target.value)}
								min={extraField.min}
								autoFocus={!!extraField}
							/>
						</>
					)}
					<label className="os-adminOs-label" htmlFor="admin-reason">{label}</label>
					<textarea
						id="admin-reason"
						className="os-adminOs-textarea"
						value={reason}
						onChange={(e) => setReason(e.target.value)}
						maxLength={300}
						rows={3}
						autoFocus={!extraField}
					/>
					{err ? <p className="os-adminOs-error">{err}</p> : null}
					<div className="os-adminOs-modal-actions">
						<button type="submit" className="os-adminOs-btn os-adminOs-btn-danger">Confirm</button>
						<button type="button" className="os-adminOs-btn" onClick={onCancel}>Cancel</button>
					</div>
				</form>
			</div>
		</div>
	);
}

// ── Storage tab ──────────────────────────────────────────────────────────────

function StorageTab() {
	const [rows, setRows] = useState(null);
	const [err, setErr] = useState("");

	useEffect(() => {
		api("GET", "/api/admin/os/storage")
			.then((d) => {
				const sorted = Object.entries(d.storage || {}).sort((a, b) => b[1] - a[1]);
				setRows(sorted);
			})
			.catch((e) => setErr(e.message));
	}, []);

	function fmt(bytes) {
		if (bytes >= 1_073_741_824) return (bytes / 1_073_741_824).toFixed(2) + " GB";
		if (bytes >= 1_048_576) return (bytes / 1_048_576).toFixed(1) + " MB";
		if (bytes >= 1024) return (bytes / 1024).toFixed(0) + " KB";
		return bytes + " B";
	}

	if (err) return <p className="os-adminOs-error">{err}</p>;
	if (!rows) return <p className="os-adminOs-loading">Loading…</p>;
	if (!rows.length) return <p className="os-adminOs-empty">No file usage recorded.</p>;

	return (
		<table className="os-adminOs-table">
			<thead>
				<tr>
					<th>User</th>
					<th>Files used</th>
				</tr>
			</thead>
			<tbody>
				{rows.map(([user, bytes]) => (
					<tr key={user}>
						<td>{user}</td>
						<td>{fmt(bytes)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

// ── Apps tab ─────────────────────────────────────────────────────────────────

function AppsTab() {
	const [killList, setKillList] = useState(null);
	const [err, setErr] = useState("");
	const [busy, setBusy] = useState(false);
	const [prompt, setPrompt] = useState(null);
	const [appIdInput, setAppIdInput] = useState("");

	const load = useCallback(() => {
		api("GET", "/api/admin/os/kill-list")
			.then((d) => setKillList(d.killList || []))
			.catch((e) => setErr(e.message));
	}, []);

	useEffect(() => { load(); }, [load]);

	function handleKill() {
		const appId = appIdInput.trim();
		if (!appId) { setErr("Enter an app ID."); return; }
		setErr("");
		setPrompt({
			title: `Kill app: ${appId}`,
			label: "Why are you force-closing this app? (required)",
			cb: async ({ reason }) => {
				setPrompt(null);
				setBusy(true);
				try {
					await api("POST", `/api/admin/os/apps/${encodeURIComponent(appId)}/kill`, { reason });
					setAppIdInput("");
					load();
				} catch (e) {
					setErr(e.message);
				} finally {
					setBusy(false);
				}
			},
		});
	}

	return (
		<div>
			{prompt ? (
				<ReasonModal
					title={prompt.title}
					label={prompt.label}
					onConfirm={prompt.cb}
					onCancel={() => setPrompt(null)}
				/>
			) : null}
			<div className="os-adminOs-row">
				<input
					className="os-adminOs-input"
					type="text"
					placeholder="App ID to kill"
					value={appIdInput}
					onChange={(e) => setAppIdInput(e.target.value)}
					maxLength={60}
				/>
				<button className="os-adminOs-btn os-adminOs-btn-danger" onClick={handleKill} disabled={busy}>
					Force-close for everyone
				</button>
			</div>
			{err ? <p className="os-adminOs-error">{err}</p> : null}
			{killList === null && <p className="os-adminOs-loading">Loading…</p>}
			{killList !== null && (
				killList.length === 0
					? <p className="os-adminOs-empty">No apps have been force-closed.</p>
					: (
						<table className="os-adminOs-table">
							<thead>
								<tr>
									<th>App ID</th>
									<th>Killed by</th>
									<th>Reason</th>
									<th>When</th>
								</tr>
							</thead>
							<tbody>
								{killList.map((e) => (
									<tr key={e.id}>
										<td>{e.appId}</td>
										<td>{e.killedBy}</td>
										<td>{e.reason}</td>
										<td>{timeAgo(e.at)}</td>
									</tr>
								))}
							</tbody>
						</table>
					)
			)}
		</div>
	);
}

// ── Crashes tab ───────────────────────────────────────────────────────────────

function CrashesTab() {
	const [crashes, setCrashes] = useState(null);
	const [err, setErr] = useState("");

	useEffect(() => {
		api("GET", "/api/admin/os/crashes")
			.then((d) => setCrashes(d.crashes || []))
			.catch((e) => setErr(e.message));
	}, []);

	if (err) return <p className="os-adminOs-error">{err}</p>;
	if (!crashes) return <p className="os-adminOs-loading">Loading…</p>;
	if (!crashes.length) return <p className="os-adminOs-empty">No crash reports (last 7 days).</p>;

	return (
		<table className="os-adminOs-table">
			<thead>
				<tr>
					<th>User</th>
					<th>App</th>
					<th>Code</th>
					<th>Message</th>
					<th>When</th>
				</tr>
			</thead>
			<tbody>
				{crashes.map((c) => (
					<tr key={c.id}>
						<td>{c.account}</td>
						<td>{c.appId || "—"}</td>
						<td>{c.code || "—"}</td>
						<td className="os-adminOs-cell-wrap">{c.message || "—"}</td>
						<td>{timeAgo(c.at)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

// ── Blocked sites tab ─────────────────────────────────────────────

const CATEGORIES = ["Adult content", "Gambling", "Gaming", "Social media", "Violence", "Malware", "Other"];

function BlockedSitesTab() {
	const [entries, setEntries] = useState(null);
	const [hasCode, setHasCode] = useState(false);
	const [newCode, setNewCode] = useState("");
	const [codeMsg, setCodeMsg] = useState("");
	const [host, setHost] = useState("");
	const [reason, setReason] = useState("");
	const [policyName, setPolicyName] = useState("");
	const [ruleType, setRuleType] = useState("Standard filtering");
	const [category, setCategory] = useState(CATEGORIES[0]);
	const [err, setErr] = useState("");

	function load() {
		api("GET", "/api/admin/blocklist")
			.then((d) => {
				setEntries(d.entries || []);
				setHasCode(!!d.hasCode);
			})
			.catch((e) => setErr(e.message));
	}

	useEffect(load, []);

	async function add(e) {
		e.preventDefault();
		setErr("");
		try {
			await api("POST", "/api/admin/blocklist", { host, reason, policyName, ruleType, category });
			setHost("");
			setReason("");
			setPolicyName("");
			load();
		} catch (ex) {
			setErr(ex.message);
		}
	}

	async function remove(h) {
		setErr("");
		try {
			await api("DELETE", "/api/admin/blocklist/" + encodeURIComponent(h));
			load();
		} catch (ex) {
			setErr(ex.message);
		}
	}

	async function saveCode(e) {
		e.preventDefault();
		setCodeMsg("");
		try {
			await api("POST", "/api/admin/blocklist/bypass-code", { code: newCode });
			setNewCode("");
			setCodeMsg("Saved. The code unblocks a site for everyone for 30 minutes.");
			load();
		} catch (ex) {
			setCodeMsg(ex.message);
		}
	}

	return (
		<div className="bs">
			<section className="bs-card">
				<h3 className="bs-title">Block a site</h3>
				<form onSubmit={add} className="bs-grid">
					<label className="bs-field">
						<span>Domain</span>
						<input value={host} onChange={(e) => setHost(e.target.value)} placeholder="example.com" required />
					</label>
					<label className="bs-field">
						<span>Category</span>
						<select value={category} onChange={(e) => setCategory(e.target.value)}>
							{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
						</select>
					</label>
					<label className="bs-field">
						<span>Policy name</span>
						<input value={policyName} onChange={(e) => setPolicyName(e.target.value)} placeholder="e.g. School filtering" maxLength={80} />
					</label>
					<label className="bs-field">
						<span>Rule type</span>
						<input value={ruleType} onChange={(e) => setRuleType(e.target.value)} placeholder="e.g. Standard filtering" maxLength={80} />
					</label>
					<label className="bs-field bs-wide">
						<span>Reason shown to users</span>
						<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional. Leave blank for the default." maxLength={120} />
					</label>
					<div className="bs-actions">
						<button type="submit" className="bs-btn primary">Block site</button>
					</div>
				</form>
				{err && <p className="bs-error" role="alert">{err}</p>}
			</section>

			<section className="bs-card">
				<h3 className="bs-title">Bypass code</h3>
				<p className="bs-sub">
					{hasCode ? "A code is set. Users can enter it on a blocked screen to open the site for 30 minutes." : "No code is set yet. Users cannot unblock a site until you set one."}
				</p>
				<form onSubmit={saveCode} className="bs-inline">
					<input type="password" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="New code (6+ characters)" aria-label="New bypass code" autoComplete="new-password" minLength={6} />
					<button type="submit" className="bs-btn" disabled={newCode.length < 6}>{hasCode ? "Change code" : "Save code"}</button>
				</form>
				{codeMsg && <p className="bs-sub" role="status">{codeMsg}</p>}
			</section>

			<section className="bs-card">
				<h3 className="bs-title">Blocked by admins {entries ? <span className="bs-count">{entries.length}</span> : null}</h3>
				{!entries ? <p className="bs-sub">Loading…</p> : entries.length === 0 ? (
					<p className="bs-sub">No sites added yet. The built-in list still applies.</p>
				) : (
					<table className="bs-table">
						<thead><tr><th>Domain</th><th>Category</th><th>Policy</th><th>Rule</th><th>Reason</th><th>Added by</th><th>When</th><th></th></tr></thead>
						<tbody>
							{entries.map((en) => (
								<tr key={en.host}>
									<td className="bs-host">{en.host}</td>
									<td>{en.category ? <span className="bs-pill">{en.category}</span> : <span className="bs-muted">None</span>}</td>
									<td>{en.policyName || "MathLab blocklist"}</td>
									<td>{en.ruleType || "Standard filtering"}</td>
									<td>{en.reason}</td>
									<td>{en.addedBy}</td>
									<td>{timeAgo(en.addedAt)}</td>
									<td><button type="button" className="bs-btn small" onClick={() => remove(en.host)} aria-label={"Unblock " + en.host}>Unblock</button></td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>
		</div>
	);
}

// ── Built-in pages tab ───────────────────────────────────────────

function PagesTab() {
	const [pages, setPages] = useState(null);
	const [slug, setSlug] = useState("");
	const [title, setTitle] = useState("");
	const [links, setLinks] = useState([{ title: "", url: "", embed: false }]);
	const [err, setErr] = useState("");
	const [ok, setOk] = useState("");

	function load() {
		fetch("/api/pages", { credentials: "same-origin" })
			.then((r) => r.json())
			.then((d) => setPages(d.pages || []))
			.catch((e) => setErr(e.message));
	}

	useEffect(load, []);

	function setLink(i, patch) {
		setLinks((list) => list.map((l, n) => (n === i ? { ...l, ...patch } : l)));
	}

	async function add(e) {
		e.preventDefault();
		setErr("");
		setOk("");
		try {
			const clean = links.filter((l) => l.url.trim()).map((l) => ({ title: l.title, url: l.url.trim(), embed: l.embed }));
			await api("POST", "/api/admin/pages", { slug, title, links: clean });
			setSlug("");
			setTitle("");
			setLinks([{ title: "", url: "", embed: false }]);
			setOk("Saved. Open mathlab://" + slug.trim().toLowerCase() + " in the browser.");
			load();
		} catch (ex) {
			setErr(ex.message);
		}
	}

	async function remove(s) {
		setErr("");
		try {
			await api("DELETE", "/api/admin/pages/" + encodeURIComponent(s));
			load();
		} catch (ex) {
			setErr(ex.message);
		}
	}

	return (
		<div className="bs">
			<section className="bs-card">
				<h3 className="bs-title">Add a built-in page</h3>
				<p className="bs-sub">A page is a list of links. It opens at mathlab://name in the browser.</p>
				<form onSubmit={add} className="bs-grid">
					<label className="bs-field">
						<span>Address name</span>
						<input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="games" required minLength={2} maxLength={24} />
					</label>
					<label className="bs-field">
						<span>Page title</span>
						<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Games" required maxLength={80} />
					</label>
					<div className="bs-wide bs-links">
						<span className="bs-links-head">Links</span>
						{links.map((l, i) => (
							<div className="bs-link-row" key={i}>
								<input value={l.title} onChange={(e) => setLink(i, { title: e.target.value })} placeholder="Title" aria-label={"Link " + (i + 1) + " title"} maxLength={80} />
								<input value={l.url} onChange={(e) => setLink(i, { url: e.target.value })} placeholder="https://example.com" aria-label={"Link " + (i + 1) + " address"} required={i === 0} />
								<select value={l.embed ? "embed" : "list"} onChange={(e) => setLink(i, { embed: e.target.value === "embed" })} aria-label={"Link " + (i + 1) + " style"}>
									<option value="list">List link</option>
									<option value="embed">Embedded page</option>
								</select>
								<button type="button" className="bs-btn small" onClick={() => setLinks((list) => list.filter((_, n) => n !== i))} disabled={links.length === 1} aria-label={"Remove link " + (i + 1)}>Remove</button>
							</div>
						))}
						<div>
							<button type="button" className="bs-btn small" onClick={() => setLinks((list) => [...list, { title: "", url: "", embed: false }])} disabled={links.length >= 50}>Add link</button>
						</div>
					</div>
					<div className="bs-actions">
						<button type="submit" className="bs-btn primary">Save page</button>
					</div>
				</form>
				{err && <p className="bs-error" role="alert">{err}</p>}
				{ok && <p className="bs-sub" role="status">{ok}</p>}
			</section>

			<section className="bs-card">
				<h3 className="bs-title">Built-in pages {pages ? <span className="bs-count">{pages.length}</span> : null}</h3>
				{!pages ? <p className="bs-sub">Loading…</p> : pages.length === 0 ? (
					<p className="bs-sub">No pages yet.</p>
				) : (
					<table className="bs-table">
						<thead><tr><th>Address</th><th>Title</th><th>Links</th><th>Added by</th><th></th></tr></thead>
						<tbody>
							{pages.map((p) => (
								<tr key={p.slug}>
									<td className="bs-host">mathlab://{p.slug}</td>
									<td>{p.title}</td>
									<td>{p.links.length}</td>
									<td>{p.addedBy}</td>
									<td><button type="button" className="bs-btn small" onClick={() => remove(p.slug)} aria-label={"Delete " + p.slug}>Delete</button></td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</section>
		</div>
	);
}

// ── Access Log tab ────────────────────────────────────────────────────────────

function AccessLogTab() {
	const [log, setLog] = useState(null);
	const [err, setErr] = useState("");

	useEffect(() => {
		api("GET", "/api/admin/os/access-log")
			.then((d) => setLog(d.log || []))
			.catch((e) => setErr(e.message));
	}, []);

	if (err) return <p className="os-adminOs-error">{err}</p>;
	if (!log) return <p className="os-adminOs-loading">Loading…</p>;
	if (!log.length) return <p className="os-adminOs-empty">No access log entries (last 90 days).</p>;

	return (
		<table className="os-adminOs-table">
			<thead>
				<tr>
					<th>Admin</th>
					<th>Target</th>
					<th>Action</th>
					<th>Reason</th>
					<th>When</th>
				</tr>
			</thead>
			<tbody>
				{log.map((e) => (
					<tr key={e.id}>
						<td>{e.admin}</td>
						<td>{e.target}</td>
						<td>{e.action}</td>
						<td className="os-adminOs-cell-wrap">{e.reason}</td>
						<td>{timeAgo(e.at)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

// ── Root component ────────────────────────────────────────────────────────────

export default function AdminOsApp({ windowId, props }) {
	const [tab, setTab] = useState("Migration & Security");
	// isAdmin is checked on the client for display; the server enforces it on every request.
	const isAdmin = props?.isAdmin === true || readAccountFlag();

	if (!isAdmin) {
		return (
			<div className="os-adminOs os-adminOs-denied">
				<p>Admin access required.</p>
			</div>
		);
	}

	return (
		<div className="os-adminOs">
			<header className="os-adminOs-header">
				<div className="os-adminOs-header-title">
					<h2>Admin Control Center</h2>
					<span className="os-adminOs-header-pill">System &amp; Security</span>
				</div>
				<span className="os-adminOs-header-sub">OS Management Console</span>
			</header>
			<nav className="os-adminOs-tabs" role="tablist">
				{TABS.map((t) => (
					<button
						key={t}
						role="tab"
						aria-selected={tab === t}
						className={"os-adminOs-tab" + (tab === t ? " os-adminOs-tab-active" : "")}
						onClick={() => setTab(t)}
					>
						{t}
					</button>
				))}
			</nav>
			<div className="os-adminOs-content" role="tabpanel">
				{tab === "Migration & Security" && <MigrationSecurityTab />}
				{tab === "Storage"              && <StorageTab />}
				{tab === "Users"                && <UsersTab />}
				{tab === "Apps"                 && <AppsTab />}
				{tab === "Crashes"              && <CrashesTab />}
				{tab === "Store Review"         && <StoreReviewTab />}
				{tab === "Safety"               && <SafetyTab />}
				{tab === "Access Log"           && <AccessLogTab />}
				{tab === "Blocked sites"        && <BlockedSitesTab />}
				{tab === "Built-in pages"       && <PagesTab />}
			</div>
		</div>
	);
}

// The admin flag saved by the desktop when you sign in. Display only: the server checks every request.
function readAccountFlag() {
	try {
		return JSON.parse(localStorage.getItem("mathlabos-account-v1") || "null")?.isAdmin === true;
	} catch {
		return false;
	}
}
