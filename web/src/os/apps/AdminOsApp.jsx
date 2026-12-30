import { StoreReviewTab } from "./AdminStore.jsx";
import { UsersTab } from "./AdminUsers.jsx";
import { SafetyTab } from "./AdminSafety.jsx";
import { AdminAiTab } from "./AdminAiTab.jsx";
import { AdminDiagnostics } from "./AdminDiagnostics.jsx";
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
	"Diagnostics",
	"Migration & Security",
	"Storage",
	"Users",
	"Apps",
	"Store Review",
	"Safety",
	"AI & Groq",
	"Crashes",
	"Access Log",
	"Blocked sites",
	"Built-in pages",
	"Bell Schedule",
	"Game Reports",
];

function isUserV2(u) {
	return u?.schemaVersion === 2 || u?.version === 2 || u?.migrated === true || u?.isV2 === true || u?.authVersion === 2;
}

function isUserLocked(u) {
	return !!u?.locked || (!!u?.lockedUntil && u.lockedUntil > Date.now()) || u?.status === "locked";
}

function formatBytes(bytes) {
	const n = Number(bytes || 0);
	if (!Number.isFinite(n) || n <= 0) return "0 B";
	const units = ["B", "KB", "MB", "GB", "TB"];
	const idx = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
	const val = n / Math.pow(1024, idx);
	return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function formatBackupSummary(summary) {
	if (!summary) return "—";
	if (typeof summary === "string") return summary;
	if (typeof summary === "object") {
		const entries = Object.entries(summary).filter(([, v]) => typeof v === "number" || typeof v === "string");
		if (entries.length === 0) return "—";
		return entries.map(([k, v]) => `${k}: ${v}`).join(" · ");
	}
	return String(summary);
}

function normalizeBackupDiff(res) {
	if (!res) return [];
	if (res.snapshotSummary && res.currentSummary) {
		return Array.from(new Set([...Object.keys(res.snapshotSummary), ...Object.keys(res.currentSummary)])).map((key) => {
			const snapshot = Number(res.snapshotSummary[key] ?? 0);
			const live = Number(res.currentSummary[key] ?? 0);
			return { key, snapshot, live, delta: live - snapshot };
		});
	}
	if (Array.isArray(res.counts)) {
		return res.counts.map((c) => ({
			key: c.key || c.name || c.collection,
			snapshot: Number(c.snapshot ?? 0),
			live: Number(c.live ?? 0),
			delta: c.delta !== undefined ? Number(c.delta) : Number(c.live ?? 0) - Number(c.snapshot ?? 0),
		}));
	}
	const diffObj = res.diff || res.collections || res.tables;
	if (diffObj && typeof diffObj === "object" && !Array.isArray(diffObj)) {
		return Object.entries(diffObj).map(([key, val]) => {
			if (val && typeof val === "object") {
				const snap = Number(val.snapshot ?? val.backup ?? val.before ?? 0);
				const live = Number(val.live ?? val.current ?? val.after ?? 0);
				return {
					key,
					snapshot: snap,
					live,
					delta: val.delta !== undefined ? Number(val.delta) : live - snap,
				};
			}
			return { key, snapshot: 0, live: Number(val ?? 0), delta: Number(val ?? 0) };
		});
	}
	if (res.snapshot && res.live && typeof res.snapshot === "object" && typeof res.live === "object") {
		const keys = Array.from(new Set([...Object.keys(res.snapshot), ...Object.keys(res.live)]));
		return keys.map((key) => {
			const snap = Number(res.snapshot[key] ?? 0);
			const live = Number(res.live[key] ?? 0);
			return { key, snapshot: snap, live, delta: live - snap };
		});
	}
	return [];
}

function normalizeProxyStats(raw) {
	if (!raw) return null;
	const throttles = raw.proxyThrottles || raw.throttles || {};
	const throttledUsers = Array.isArray(raw.throttledUsers)
		? raw.throttledUsers
		: Array.isArray(throttles.users)
			? throttles.users
			: throttles.users && typeof throttles.users === "object"
				? Object.keys(throttles.users)
				: [];
	const blockedDomains = Array.isArray(raw.blockedDomains)
		? raw.blockedDomains
		: Array.isArray(throttles.domains)
			? throttles.domains
			: throttles.domains && typeof throttles.domains === "object"
				? Object.keys(throttles.domains)
				: [];
	const topUsers = Array.isArray(raw.topUsers)
		? raw.topUsers
		: Array.isArray(raw.users)
			? raw.users
			: [];
	return {
		totalBytes: Number(raw.totalBytes ?? raw.bytesTransferred ?? raw.bandwidthBytes ?? raw.stats?.totalBytes ?? 0),
		activeStreams: Number(raw.activeStreams ?? raw.wispStreams ?? raw.activeWispStreams ?? raw.streams ?? raw.stats?.activeStreams ?? 0),
		totalRequests: Number(raw.totalRequests ?? raw.requests ?? raw.stats?.totalRequests ?? 0),
		topUsers,
		throttledUsers,
		blockedDomains,
	};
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

	const [alertTargetUser, setAlertTargetUser] = useState("");
	const [alertTitle, setAlertTitle] = useState("");
	const [alertMessage, setAlertMessage] = useState("");
	const [alertMode, setAlertMode] = useState("toast");
	const [alertBusy, setAlertBusy] = useState(false);

	const [kickUser, setKickUser] = useState("");
	const [kickReason, setKickReason] = useState("");
	const [kickBusy, setKickBusy] = useState(false);

	const [keepPinned, setKeepPinned] = useState(true);
	const [purgeBusy, setPurgeBusy] = useState("");

	const [telemetry, setTelemetry] = useState(null);
	const [maintMinutes, setMaintMinutes] = useState("15");
	const [maintDuration, setMaintDuration] = useState("30");
	const [maintMessage, setMaintMessage] = useState("");
	const [maintBusy, setMaintBusy] = useState(false);
	const [backupBusy, setBackupBusy] = useState(false);

	const [backupsData, setBackupsData] = useState({ backups: [], schedule: null, nextAt: null });
	const [backupsLoading, setBackupsLoading] = useState(false);
	const [snapshotBusy, setSnapshotBusy] = useState(false);
	const [diffData, setDiffData] = useState(null);
	const [diffBusyId, setDiffBusyId] = useState("");
	const [confirmRestoreId, setConfirmRestoreId] = useState(null);
	const [restoreSnapBusyId, setRestoreSnapBusyId] = useState("");

	const [proxyStats, setProxyStats] = useState(null);
	const [throttleBusyKey, setThrottleBusyKey] = useState("");
	const [throttleUserInput, setThrottleUserInput] = useState("");
	const [blockDomainInput, setBlockDomainInput] = useState("");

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

	const loadBackups = useCallback(async () => {
		setBackupsLoading(true);
		try {
			const res = await api("GET", "/api/admin/backups");
			const list = Array.isArray(res) ? res : (res?.backups || res?.snapshots || []);
			setBackupsData({
				backups: list,
				schedule: res?.schedule ?? res?.interval ?? null,
				nextAt: res?.nextAt ?? res?.nextBackupAt ?? null,
			});
		} catch {
			// Ignore if endpoint is not yet available
		} finally {
			setBackupsLoading(false);
		}
	}, []);

	const fetchProxyStats = useCallback(async () => {
		try {
			const res = await api("GET", "/api/admin/proxy-stats");
			setProxyStats(normalizeProxyStats(res));
		} catch {
			// Ignore transient polling errors
		}
	}, []);

	useEffect(() => {
		loadBackups();
	}, [loadBackups]);

	useEffect(() => {
		fetchProxyStats();
		const timer = setInterval(fetchProxyStats, 5000);
		return () => clearInterval(timer);
	}, [fetchProxyStats]);

	async function handleCreateSnapshotNow() {
		setSnapshotBusy(true);
		setErr("");
		setNotice("");
		try {
			await api("POST", "/api/admin/backups/now", {});
			setNotice("Database snapshot created.");
			await loadBackups();
		} catch (e) {
			setErr(e.message);
		} finally {
			setSnapshotBusy(false);
		}
	}

	async function handleInspectDiff(id) {
		setDiffBusyId(id);
		setErr("");
		try {
			const res = await api("GET", `/api/admin/backups/${encodeURIComponent(id)}/diff`);
			setDiffData({
				id,
				at: res?.at || res?.createdAt || null,
				rows: normalizeBackupDiff(res),
			});
			return true;
		} catch (e) {
			setErr(e.message);
			return false;
		} finally {
			setDiffBusyId("");
		}
	}

	async function handleRestoreSnapshot(id) {
		setRestoreSnapBusyId(id);
		setConfirmRestoreId(null);
		setErr("");
		setNotice("");
		try {
			await api("POST", `/api/admin/backups/${encodeURIComponent(id)}/restore`, {});
			setNotice("Database restored from snapshot.");
			setDiffData(null);
			await loadBackups();
			load();
		} catch (e) {
			setErr(e.message);
		} finally {
			setRestoreSnapBusyId("");
		}
	}

	async function handleProxyThrottle(type, rawTarget, currentlyActive) {
		const target = String(rawTarget || "").trim();
		if (!target) return;
		const busyKey = `${type}:${target}`;
		setThrottleBusyKey(busyKey);
		setErr("");
		setNotice("");
		try {
			const action = type === "user"
				? (currentlyActive ? "unthrottle" : "throttle")
				: (currentlyActive ? "unblock" : "block");
			await api("POST", "/api/admin/proxy-throttle", {
				type,
				target,
				action,
				...(type === "user" ? { throttled: !currentlyActive } : { blocked: !currentlyActive }),
			});
			setNotice(
				type === "user"
					? `${currentlyActive ? "Unthrottled" : "Throttled"} user ${target}.`
					: `${currentlyActive ? "Unblocked" : "Blocked"} domain ${target}.`
			);
			if (type === "user" && !currentlyActive) setThrottleUserInput("");
			if (type === "domain" && !currentlyActive) setBlockDomainInput("");
			await fetchProxyStats();
		} catch (e) {
			setErr(e.message);
		} finally {
			setThrottleBusyKey("");
		}
	}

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

	async function handleLiveAlert(e) {
		e.preventDefault();
		const title = alertTitle.trim();
		const message = alertMessage.trim();
		if (!title || !message) { setErr("Enter both a title and message for the live alert."); return; }
		setErr(""); setNotice(""); setAlertBusy(true);
		try {
			const targetUserId = alertTargetUser.trim() || undefined;
			const res = await api("POST", "/api/admin/live-alert", { targetUserId, title, message, mode: alertMode });
			setAlertTitle("");
			setAlertMessage("");
			setNotice(`Live ${alertMode} alert sent (${res.delivered ?? 0} socket(s) notified).`);
		} catch (e) {
			setErr(e.message || "Failed to send live alert.");
		} finally {
			setAlertBusy(false);
		}
	}

	async function handleKickSession(e) {
		e.preventDefault();
		const userId = kickUser.trim();
		if (!userId) { setErr("Enter a username to kick."); return; }
		setErr(""); setNotice(""); setKickBusy(true);
		try {
			const res = await api("POST", "/api/admin/kick-session", { userId, reason: kickReason.trim() || undefined });
			setKickUser("");
			setKickReason("");
			setNotice(`Kicked ${userId} (${res.revokedCount ?? 0} session(s) revoked).`);
		} catch (e) {
			setErr(e.message || "Failed to kick session.");
		} finally {
			setKickBusy(false);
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
				<h3 className="os-adminOs-card-title">Live Alert Composer</h3>
				<p className="os-adminOs-card-desc">Push a real-time toast or fullscreen alert over WebSocket to one user or all connected users.</p>
				<form onSubmit={handleLiveAlert} className="os-adminOs-form-grid">
					<label className="os-adminOs-field">
						<span>Target username (blank = all)</span>
						<input
							className="os-adminOs-input"
							type="text"
							placeholder="All users"
							value={alertTargetUser}
							onChange={(e) => setAlertTargetUser(e.target.value)}
							maxLength={80}
						/>
					</label>
					<label className="os-adminOs-field">
						<span>Display Mode</span>
						<select className="os-adminOs-input" value={alertMode} onChange={(e) => setAlertMode(e.target.value)}>
							<option value="toast">Toast Notification</option>
							<option value="fullscreen">Fullscreen Overlay</option>
						</select>
					</label>
					<label className="os-adminOs-field os-adminOs-field-wide">
						<span>Alert Title</span>
						<input
							className="os-adminOs-input"
							type="text"
							placeholder="Important Notice"
							value={alertTitle}
							onChange={(e) => setAlertTitle(e.target.value)}
							maxLength={120}
						/>
					</label>
					<label className="os-adminOs-field os-adminOs-field-wide">
						<span>Alert Message</span>
						<textarea
							className="os-adminOs-textarea"
							rows={2}
							maxLength={1000}
							placeholder="Message shown to user(s)…"
							value={alertMessage}
							onChange={(e) => setAlertMessage(e.target.value)}
						/>
					</label>
					<div>
						<button type="submit" className="os-adminOs-btn os-adminOs-btn-primary" disabled={alertBusy}>
							{alertBusy ? "Sending…" : "Send Live Alert"}
						</button>
					</div>
				</form>
			</section>

			<section className="os-adminOs-card">
				<h3 className="os-adminOs-card-title">Kick Active Session</h3>
				<p className="os-adminOs-card-desc">Immediately revoke all active sessions for a user and disconnect their live sockets.</p>
				<form onSubmit={handleKickSession} className="os-adminOs-form-grid">
					<label className="os-adminOs-field">
						<span>Username</span>
						<input
							className="os-adminOs-input"
							type="text"
							placeholder="e.g. alex"
							value={kickUser}
							onChange={(e) => setKickUser(e.target.value)}
							maxLength={80}
						/>
					</label>
					<label className="os-adminOs-field">
						<span>Reason (optional)</span>
						<input
							className="os-adminOs-input"
							type="text"
							placeholder="Session ended by administrator"
							value={kickReason}
							onChange={(e) => setKickReason(e.target.value)}
							maxLength={300}
						/>
					</label>
					<div>
						<button type="submit" className="os-adminOs-btn os-adminOs-btn-danger" disabled={kickBusy}>
							{kickBusy ? "Kicking…" : "Kick Session"}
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
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Proxy Bandwidth &amp; Rate-Limits</h3>
						<p className="os-adminOs-card-desc">Auto-refreshing every 5s: total proxy bandwidth, active Wisp/proxy streams, top users, and throttles.</p>
					</div>
				</div>
				<div className="os-adminOs-stat-grid">
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Total Proxy Bytes</span>
						<span className="os-adminOs-stat-value">{proxyStats ? formatBytes(proxyStats.totalBytes) : "—"}</span>
					</div>
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Active Wisp Streams</span>
						<span className="os-adminOs-stat-value">{proxyStats ? proxyStats.activeStreams : "—"}</span>
					</div>
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Total Requests</span>
						<span className="os-adminOs-stat-value">{proxyStats ? proxyStats.totalRequests : "—"}</span>
					</div>
					<div className="os-adminOs-stat-card">
						<span className="os-adminOs-stat-label">Throttled / Blocked</span>
						<span className="os-adminOs-stat-value" style={{ fontSize: 15 }}>
							{proxyStats
								? `${proxyStats.throttledUsers.length} user(s) · ${proxyStats.blockedDomains.length} domain(s)`
								: "—"}
						</span>
					</div>
				</div>

				<div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
					<div>
						<strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>Top Users by Bandwidth / Requests</strong>
						{proxyStats?.topUsers?.length > 0 ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								{proxyStats.topUsers.slice(0, 8).map((u, idx) => {
									const userKey = u.email || u.username || u.user || u.id || `user-${idx}`;
									const isThrottled = Boolean(u.throttled) || proxyStats.throttledUsers.some((t) => (typeof t === "string" ? t : t.target || t.email || t.username || t.user) === userKey);
									const busy = throttleBusyKey === `user:${userKey}`;
									return (
										<div key={userKey} className="os-adminOs-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 0 }}>
											<div style={{ fontSize: 12 }}>
												<strong>{userKey}</strong>{" "}
												<span style={{ opacity: 0.75 }}>
													({formatBytes(u.bytes ?? u.totalBytes ?? 0)} · {u.requests ?? u.count ?? 0} req)
												</span>
											</div>
											<button
												type="button"
												className={"os-adminOs-btn" + (isThrottled ? "" : " os-adminOs-btn-danger")}
												disabled={busy}
												onClick={() => handleProxyThrottle("user", userKey, isThrottled)}
											>
												{busy ? "Updating…" : isThrottled ? "Unthrottle User" : "Throttle User"}
											</button>
										</div>
									);
								})}
							</div>
						) : (
							<p className="os-adminOs-card-desc" style={{ margin: 0 }}>No proxy user traffic recorded yet.</p>
						)}
					</div>

					<div>
						<strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>Throttled Users</strong>
						<form
							onSubmit={(e) => { e.preventDefault(); handleProxyThrottle("user", throttleUserInput, false); }}
							className="os-adminOs-row"
							style={{ marginBottom: 6 }}
						>
							<input
								type="text"
								className="os-adminOs-input"
								placeholder="Username or email to throttle…"
								value={throttleUserInput}
								onChange={(e) => setThrottleUserInput(e.target.value)}
							/>
							<button type="submit" className="os-adminOs-btn os-adminOs-btn-danger" disabled={!throttleUserInput.trim() || !!throttleBusyKey}>
								Throttle User
							</button>
						</form>
						{proxyStats?.throttledUsers?.length > 0 ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								{proxyStats.throttledUsers.map((item, idx) => {
									const target = typeof item === "string" ? item : (item.target || item.email || item.username || item.user || String(idx));
									const busy = throttleBusyKey === `user:${target}`;
									return (
										<div key={target} className="os-adminOs-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 0 }}>
											<span style={{ fontSize: 12 }}>
												<strong>{target}</strong>
												{item?.at ? <span style={{ opacity: 0.7 }}> · {timeAgo(item.at)}</span> : null}
											</span>
											<button
												type="button"
												className="os-adminOs-btn"
												disabled={busy}
												onClick={() => handleProxyThrottle("user", target, true)}
											>
												{busy ? "Updating…" : "Unthrottle User"}
											</button>
										</div>
									);
								})}
							</div>
						) : (
							<p className="os-adminOs-card-desc" style={{ margin: 0 }}>No throttled users.</p>
						)}
					</div>

					<div>
						<strong style={{ display: "block", fontSize: 12, marginBottom: 6 }}>Blocked Domains</strong>
						<form
							onSubmit={(e) => { e.preventDefault(); handleProxyThrottle("domain", blockDomainInput, false); }}
							className="os-adminOs-row"
							style={{ marginBottom: 6 }}
						>
							<input
								type="text"
								className="os-adminOs-input"
								placeholder="Domain to block (e.g. example.com)…"
								value={blockDomainInput}
								onChange={(e) => setBlockDomainInput(e.target.value)}
							/>
							<button type="submit" className="os-adminOs-btn os-adminOs-btn-danger" disabled={!blockDomainInput.trim() || !!throttleBusyKey}>
								Block Domain
							</button>
						</form>
						{proxyStats?.blockedDomains?.length > 0 ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								{proxyStats.blockedDomains.map((item, idx) => {
									const target = typeof item === "string" ? item : (item.target || item.domain || item.host || String(idx));
									const busy = throttleBusyKey === `domain:${target}`;
									return (
										<div key={target} className="os-adminOs-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 0 }}>
											<span style={{ fontSize: 12 }}>
												<strong>{target}</strong>
												{item?.at ? <span style={{ opacity: 0.7 }}> · {timeAgo(item.at)}</span> : null}
											</span>
											<button
												type="button"
												className="os-adminOs-btn"
												disabled={busy}
												onClick={() => handleProxyThrottle("domain", target, true)}
											>
												{busy ? "Updating…" : "Unblock Domain"}
											</button>
										</div>
									);
								})}
							</div>
						) : (
							<p className="os-adminOs-card-desc" style={{ margin: 0 }}>No blocked domains.</p>
						)}
					</div>
				</div>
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

			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Auto-Backup Schedule &amp; Snapshots</h3>
						<p className="os-adminOs-card-desc">
							{backupsData.schedule ? `Schedule: ${backupsData.schedule}` : "Automatic & manual DB snapshots"}
							{backupsData.nextAt ? ` · Next: ${timeAgo(backupsData.nextAt)}` : ""}
						</p>
					</div>
					<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
						<button type="button" className="os-adminOs-btn" disabled={backupsLoading} onClick={loadBackups}>
							{backupsLoading ? "Loading…" : "Refresh"}
						</button>
						<button
							type="button"
							className="os-adminOs-btn os-adminOs-btn-primary"
							disabled={snapshotBusy}
							onClick={handleCreateSnapshotNow}
						>
							{snapshotBusy ? "Creating…" : "Create Snapshot Now"}
						</button>
					</div>
				</div>

				{backupsData.backups.length > 0 ? (
					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						{backupsData.backups.map((snap, idx) => {
							const id = snap.id || snap.snapshotId || String(idx);
							const at = snap.at || snap.createdAt || snap.ts;
							const by = snap.by || snap.createdBy || snap.actor || (snap.type === "auto" ? "system" : "admin");
							const isConfirming = confirmRestoreId === id;
							const isRestoring = restoreSnapBusyId === id;
							const isDiffBusy = diffBusyId === id;
							return (
								<div
									key={id}
									className="os-adminOs-row"
									style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 0 }}
								>
									<div style={{ fontSize: 12 }}>
										<strong>{at ? `${new Date(at).toLocaleString()} (${timeAgo(at)})` : id}</strong>
										<div style={{ opacity: 0.78 }}>
											By: {by}{snap.type ? ` (${snap.type})` : ""} · {formatBackupSummary(snap.summary)}
										</div>
									</div>
									<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
										<button
											type="button"
											className="os-adminOs-btn"
											disabled={isDiffBusy || isRestoring}
											onClick={() => handleInspectDiff(id)}
										>
											{isDiffBusy ? "Loading…" : "Inspect Diff"}
										</button>
										{isConfirming ? (
											<>
												<button
													type="button"
													className="os-adminOs-btn os-adminOs-btn-danger"
													disabled={isRestoring}
													onClick={() => handleRestoreSnapshot(id)}
												>
													{isRestoring ? "Restoring…" : "Confirm Restore"}
												</button>
												<button type="button" className="os-adminOs-btn" onClick={() => setConfirmRestoreId(null)}>
													Cancel
												</button>
											</>
										) : (
											<button
												type="button"
												className="os-adminOs-btn os-adminOs-btn-danger"
												disabled={isRestoring || isDiffBusy}
												onClick={async () => { if (await handleInspectDiff(id)) setConfirmRestoreId(id); }}
											>
												Restore Snapshot
											</button>
										)}
									</div>
									{isConfirming && diffData?.id === id && <div role="alert" style={{ flexBasis: "100%", fontSize: 12, padding: "8px 0" }}>
										<strong>Restore preview</strong>
										<p>This replaces the current database with the snapshot. Counts below show current → restored.</p>
										{diffData.rows.map((row) => <span key={row.key} style={{ display: "inline-block", marginRight: 12 }}>{row.key}: {row.live} → {row.snapshot}</span>)}
									</div>}
								</div>
							);
						})}
					</div>
				) : (
					<p className="os-adminOs-card-desc" style={{ margin: 0 }}>
						{backupsLoading ? "Loading snapshots…" : "No snapshots recorded yet."}
					</p>
				)}

				{diffData && (
					<div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.12)" }}>
						<div className="os-adminOs-card-head" style={{ marginBottom: 8 }}>
							<strong style={{ fontSize: 13 }}>
								Snapshot Diff ({diffData.at ? new Date(diffData.at).toLocaleString() : diffData.id})
							</strong>
							<button type="button" className="os-adminOs-btn" onClick={() => setDiffData(null)}>
								Close Diff
							</button>
						</div>
						{diffData.rows.length > 0 ? (
							<div style={{ overflowX: "auto" }}>
								<table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
									<thead>
										<tr>
											<th style={{ textAlign: "left", padding: "5px 8px" }}>Collection</th>
											<th style={{ textAlign: "right", padding: "5px 8px" }}>Snapshot</th>
											<th style={{ textAlign: "right", padding: "5px 8px" }}>Live DB</th>
											<th style={{ textAlign: "right", padding: "5px 8px" }}>Delta</th>
										</tr>
									</thead>
									<tbody>
										{diffData.rows.map((r) => (
											<tr key={r.key}>
												<td style={{ padding: "5px 8px" }}><strong>{r.key}</strong></td>
												<td style={{ textAlign: "right", padding: "5px 8px" }}>{r.snapshot}</td>
												<td style={{ textAlign: "right", padding: "5px 8px" }}>{r.live}</td>
												<td style={{ textAlign: "right", padding: "5px 8px" }}>
													{r.delta > 0 ? `+${r.delta}` : r.delta}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						) : (
							<p className="os-adminOs-card-desc" style={{ margin: 0 }}>No diff counts available for this snapshot.</p>
						)}
					</div>
				)}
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

const BELL_PRESETS = [
	{
		name: "Standard 7-Period",
		periods: [
			{ id: "p1", label: "Period 1", start: "09:00", end: "09:54" },
			{ id: "p2", label: "Period 2", start: "09:55", end: "10:47" },
			{ id: "p3", label: "Period 3", start: "10:48", end: "12:45" },
			{ id: "p4", label: "Period 4", start: "12:46", end: "13:38" },
			{ id: "p5", label: "Period 5", start: "13:39", end: "14:31" },
			{ id: "p6", label: "Period 6", start: "14:32", end: "15:24" },
			{ id: "p7", label: "Period 7", start: "15:25", end: "16:15" },
		],
	},
	{
		name: "Early Release",
		periods: [
			{ id: "p1", label: "Period 1", start: "09:00", end: "09:35" },
			{ id: "p2", label: "Period 2", start: "09:38", end: "10:13" },
			{ id: "p3", label: "Period 3", start: "10:16", end: "10:51" },
			{ id: "p4", label: "Period 4", start: "10:54", end: "11:29" },
			{ id: "p5", label: "Period 5", start: "11:32", end: "12:07" },
			{ id: "p6", label: "Period 6", start: "12:10", end: "12:45" },
			{ id: "p7", label: "Period 7", start: "12:48", end: "13:25" },
		],
	},
	{
		name: "2-Hour Delay",
		periods: [
			{ id: "p1", label: "Period 1", start: "11:00", end: "11:40" },
			{ id: "p2", label: "Period 2", start: "11:43", end: "12:23" },
			{ id: "p3", label: "Period 3", start: "12:26", end: "13:26" },
			{ id: "p4", label: "Period 4", start: "13:29", end: "14:09" },
			{ id: "p5", label: "Period 5", start: "14:12", end: "14:52" },
			{ id: "p6", label: "Period 6", start: "14:55", end: "15:35" },
			{ id: "p7", label: "Period 7", start: "15:38", end: "16:15" },
		],
	},
	{
		name: "Block Schedule (4 Periods)",
		periods: [
			{ id: "b1", label: "Block 1", start: "09:00", end: "10:35" },
			{ id: "b2", label: "Block 2", start: "10:42", end: "12:17" },
			{ id: "b3", label: "Block 3 (Lunch)", start: "12:24", end: "14:30" },
			{ id: "b4", label: "Block 4", start: "14:37", end: "16:15" },
		],
	},
	{
		name: "Half Day",
		periods: [
			{ id: "p1", label: "Period 1", start: "09:00", end: "09:30" },
			{ id: "p2", label: "Period 2", start: "09:33", end: "10:03" },
			{ id: "p3", label: "Period 3", start: "10:06", end: "10:36" },
			{ id: "p4", label: "Period 4", start: "10:39", end: "11:09" },
			{ id: "p5", label: "Period 5", start: "11:12", end: "11:42" },
			{ id: "p6", label: "Period 6", start: "11:45", end: "12:15" },
		],
	},
];

function BellScheduleTab() {
	const [enabled, setEnabled] = useState(true);
	const [name, setName] = useState("Standard Schedule");
	const [periods, setPeriods] = useState([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [err, setErr] = useState("");
	const [notice, setNotice] = useState("");

	const load = useCallback(async () => {
		setLoading(true); setErr("");
		try {
			const res = await api("GET", "/api/config");
			const bs = res?.bellSchedule || { enabled: true, name: "Standard Schedule", periods: [] };
			setEnabled(Boolean(bs.enabled));
			setName(bs.name || "Standard Schedule");
			setPeriods(Array.isArray(bs.periods) ? bs.periods : []);
		} catch (e) {
			setErr(e.message || "Failed to load bell schedule.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { load(); }, [load]);

	function addPeriod() {
		const idx = periods.length + 1;
		setPeriods([...periods, { id: `p${Date.now().toString(36)}`, label: `Period ${idx}`, start: "09:00", end: "09:50" }]);
	}

	function removePeriod(idx) {
		setPeriods(periods.filter((_, i) => i !== idx));
	}

	function updatePeriod(idx, field, val) {
		setPeriods(periods.map((p, i) => (i === idx ? { ...p, [field]: val } : p)));
	}

	async function handleSave(e) {
		e.preventDefault();
		setErr(""); setNotice(""); setSaving(true);
		try {
			const res = await api("PUT", "/api/admin/bell-schedule", { enabled, name, periods });
			const bs = res?.bellSchedule;
			if (bs) {
				setEnabled(Boolean(bs.enabled));
				setName(bs.name || "Standard Schedule");
				setPeriods(Array.isArray(bs.periods) ? bs.periods : []);
			}
			setNotice("Bell schedule saved.");
			window.dispatchEvent(new Event("mathlabos-bell-updated"));
		} catch (e) {
			setErr(e.message || "Failed to save bell schedule.");
		} finally {
			setSaving(false);
		}
	}

	if (loading) return <div className="os-adminOs-loading">Loading bell schedule…</div>;

	return (
		<div className="os-adminOs-stack">
			{err && <div className="os-adminOs-alert os-adminOs-alert-err">{err}</div>}
			{notice && <div className="os-adminOs-alert os-adminOs-alert-ok">{notice}</div>}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Bell Schedule Configuration</h3>
						<p className="os-adminOs-card-desc">Configure school bell periods shown in the OS status bar and schedule widget.</p>
					</div>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
						<span>Enabled</span>
					</label>
				</div>
				<form onSubmit={handleSave} className="os-adminOs-stack">
					<div className="os-adminOs-row" style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}>
						<span style={{ fontSize: 12, color: "var(--os-muted)", fontWeight: 600 }}>Presets:</span>
						{BELL_PRESETS.map((preset) => (
							<button
								key={preset.name}
								type="button"
								className="os-adminOs-btn"
								style={{ fontSize: 12, padding: "4px 10px" }}
								onClick={() => {
									setName(preset.name);
									setPeriods(preset.periods.map((p) => ({ ...p })));
									setNotice(`Loaded "${preset.name}" preset — click Save Bell Schedule to apply.`);
								}}
							>
								{preset.name}
							</button>
						))}
					</div>
					<label className="os-adminOs-field">
						<span>Schedule Name</span>
						<input
							className="os-adminOs-input"
							type="text"
							value={name}
							onChange={(e) => setName(e.target.value)}
							maxLength={80}
							placeholder="Standard Schedule"
						/>
					</label>
					<div className="os-adminOs-stack">
						{periods.map((p, idx) => (
							<div key={p.id || idx} className="os-adminOs-row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
								<input
									className="os-adminOs-input"
									style={{ flex: "1 1 160px" }}
									type="text"
									value={p.label || ""}
									onChange={(e) => updatePeriod(idx, "label", e.target.value)}
									placeholder={`Period ${idx + 1}`}
									maxLength={60}
								/>
								<input
									className="os-adminOs-input"
									style={{ width: 120 }}
									type="time"
									value={p.start || ""}
									onChange={(e) => updatePeriod(idx, "start", e.target.value)}
								/>
								<span>–</span>
								<input
									className="os-adminOs-input"
									style={{ width: 120 }}
									type="time"
									value={p.end || ""}
									onChange={(e) => updatePeriod(idx, "end", e.target.value)}
								/>
								<button type="button" className="os-adminOs-btn os-adminOs-btn-danger" onClick={() => removePeriod(idx)}>
									Remove
								</button>
							</div>
						))}
					</div>
					<div className="os-adminOs-row" style={{ gap: 8 }}>
						<button type="button" className="os-adminOs-btn" onClick={addPeriod}>+ Add Period</button>
						<button type="submit" className="os-adminOs-btn os-adminOs-btn-primary" disabled={saving}>
							{saving ? "Saving…" : "Save Bell Schedule"}
						</button>
					</div>
				</form>
			</section>
		</div>
	);
}

// ── Game Reports tab ──────────────────────────────────────────────────────────

function GameReportsTab() {
	const [reports, setReports] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [notice, setNotice] = useState("");
	const [filter, setFilter] = useState("all"); // all | open | resolved | dismissed
	const [busyId, setBusyId] = useState(null);

	const loadReports = useCallback(async () => {
		setLoading(true);
		setErr("");
		try {
			const res = await api("GET", "/api/admin/game-reports");
			const list = Array.isArray(res) ? res : (res?.reports || res?.items || []);
			setReports(list);
		} catch (e) {
			setErr(e.message || "Failed to load game reports.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadReports();
	}, [loadReports]);

	async function handleAction(report, status) {
		if (!report?.id || busyId) return;
		setBusyId(report.id);
		setErr("");
		setNotice("");
		try {
			await api("POST", `/api/admin/game-reports/${encodeURIComponent(report.id)}`, {
				status,
				action: status === "resolved" ? "resolve" : "dismiss",
			});
			setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, status } : r)));
			setNotice(`Report marked as ${status}.`);
		} catch (e) {
			setErr(e.message || `Failed to mark report as ${status}.`);
		} finally {
			setBusyId(null);
		}
	}

	const filtered = reports.filter((r) => {
		const st = (r.status || "open").toLowerCase();
		if (filter === "open") return st === "open" || st === "pending";
		if (filter === "resolved") return st === "resolved";
		if (filter === "dismissed") return st === "dismissed";
		return true;
	});

	if (loading && reports.length === 0) {
		return <div className="os-adminOs-loading">Loading game reports…</div>;
	}

	return (
		<div className="os-adminOs-stack">
			{err && <div className="os-adminOs-alert os-adminOs-alert-err">{err}</div>}
			{notice && <div className="os-adminOs-alert os-adminOs-alert-ok">{notice}</div>}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Student Game Requests &amp; Broken-Game Reports</h3>
						<p className="os-adminOs-card-desc">Review game requests and broken-game reports submitted from MathLab Games.</p>
					</div>
					<div className="os-adminOs-row" style={{ gap: 8 }}>
						<select
							className="os-adminOs-input"
							style={{ width: "auto" }}
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						>
							<option value="all">All ({reports.length})</option>
							<option value="open">Open</option>
							<option value="resolved">Resolved</option>
							<option value="dismissed">Dismissed</option>
						</select>
						<button type="button" className="os-adminOs-btn" onClick={loadReports} disabled={loading}>
							{loading ? "Refreshing…" : "Refresh"}
						</button>
					</div>
				</div>

				{filtered.length === 0 ? (
					<p className="os-adminOs-muted">No game reports in this view.</p>
				) : (
					<table className="os-adminOs-table">
						<thead>
							<tr>
								<th>Type</th>
								<th>Game</th>
								<th>Details</th>
								<th>Reporter</th>
								<th>Status</th>
								<th>Submitted</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							{filtered.map((r) => {
								const st = (r.status || "open").toLowerCase();
								const isOpen = st === "open" || st === "pending";
								const isBroken = r.type === "broken";
								return (
									<tr key={r.id}>
										<td>
											<span style={{
												display: "inline-block",
												padding: "2px 8px",
												borderRadius: 999,
												fontSize: 11,
												fontWeight: 600,
												background: isBroken ? "rgba(242,139,130,0.18)" : "rgba(138,180,248,0.18)",
												color: isBroken ? "#f28b82" : "#8ab4f8",
											}}>
												{isBroken ? "Broken Game" : "Game Request"}
											</span>
										</td>
										<td>
											<strong>{r.title || r.gameTitle || "Untitled"}</strong>
											{r.gameId && (
												<div style={{ fontSize: 11, color: "var(--os-muted)" }}>ID: {r.gameId}</div>
											)}
										</td>
										<td style={{ maxWidth: 280, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
											{r.details || "—"}
										</td>
										<td>{r.username || r.reporter || r.userId || "Student"}</td>
										<td>
											<span style={{
												display: "inline-block",
												padding: "2px 8px",
												borderRadius: 999,
												fontSize: 11,
												fontWeight: 600,
												textTransform: "capitalize",
												background: st === "resolved"
													? "rgba(129,201,149,0.18)"
													: st === "dismissed"
													? "rgba(154,160,166,0.18)"
													: "rgba(253,214,99,0.18)",
												color: st === "resolved"
													? "#81c995"
													: st === "dismissed"
													? "#9aa0a6"
													: "#fdd663",
											}}>
												{st}
											</span>
										</td>
										<td>{r.createdAt ? timeAgo(r.createdAt) : "—"}</td>
										<td>
											<div className="os-adminOs-row" style={{ gap: 6 }}>
												<button
													type="button"
													className="os-adminOs-btn os-adminOs-btn-primary"
													style={{ fontSize: 11, padding: "4px 8px" }}
													disabled={!isOpen || busyId === r.id}
													onClick={() => handleAction(r, "resolved")}
												>
													Resolve
												</button>
												<button
													type="button"
													className="os-adminOs-btn"
													style={{ fontSize: 11, padding: "4px 8px" }}
													disabled={!isOpen || busyId === r.id}
													onClick={() => handleAction(r, "dismissed")}
												>
													Dismiss
												</button>
											</div>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				)}
			</section>
		</div>
	);
}

export default function AdminOsApp({ windowId, props }) {
	const [tab, setTab] = useState("Diagnostics");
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
				{tab === "Diagnostics" && <AdminDiagnostics />}
				{tab === "Migration & Security" && <MigrationSecurityTab />}
				{tab === "Storage"              && <StorageTab />}
				{tab === "Users"                && <UsersTab />}
				{tab === "Apps"                 && <AppsTab />}
				{tab === "Crashes"              && <CrashesTab />}
				{tab === "Store Review"         && <StoreReviewTab />}
				{tab === "Safety"               && <SafetyTab />}
				{tab === "AI & Groq"            && <AdminAiTab />}
				{tab === "Access Log"           && <AccessLogTab />}
				{tab === "Blocked sites"        && <BlockedSitesTab />}
				{tab === "Built-in pages"       && <PagesTab />}
				{tab === "Bell Schedule"        && <BellScheduleTab />}
				{tab === "Game Reports"         && <GameReportsTab />}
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
