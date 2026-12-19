import { useEffect, useRef, useState } from "react";
import { api, timeAgo } from "../lib/api.js";

const TABS = [
	{ id: "overview", label: "Overview" },
	{ id: "migration", label: "Migration & Security" },
	{ id: "users", label: "Users" },
	{ id: "broadcasts", label: "Broadcasts" },
	{ id: "pending", label: "Pending" },
	{ id: "contacts", label: "Contacts" },
	{ id: "extensions", label: "Extensions" },
	{ id: "reports", label: "Reports" },
	{ id: "feedback", label: "Feedback" },
	{ id: "settings", label: "Settings" },
	{ id: "errors", label: "Errors" },
	{ id: "audit", label: "Audit" },
];

function isUserLegacy(u) {
	return u?.needsMigration === true || u?.securityVersion === 1;
}

function isUserLocked(u) {
	return Boolean(u?.locked || (u?.lockedUntil && u.lockedUntil > Date.now()));
}

function isUserBanned(u) {
	return Boolean(u?.banned || u?.status === "banned");
}

function formatDevice(raw) {
	if (!raw) return "Unknown device";
	if (!/Mozilla\/|AppleWebKit|Gecko\//i.test(raw)) return raw;
	let browser = "Browser";
	if (/Edg\//i.test(raw)) browser = "Edge";
	else if (/OPR\/|Opera/i.test(raw)) browser = "Opera";
	else if (/Chrome\//i.test(raw) && !/Chromium/i.test(raw)) browser = "Chrome";
	else if (/Firefox\//i.test(raw)) browser = "Firefox";
	else if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) browser = "Safari";

	let os = "";
	if (/CrOS/i.test(raw)) os = "ChromeOS";
	else if (/Windows/i.test(raw)) os = "Windows";
	else if (/Android/i.test(raw)) os = "Android";
	else if (/iPhone|iPad|iPod/i.test(raw)) os = "iOS";
	else if (/Mac OS X|Macintosh/i.test(raw)) os = "macOS";
	else if (/Linux/i.test(raw)) os = "Linux";

	return os ? `${browser} on ${os}` : browser;
}

function formatEventLabel(action) {
	const map = {
		"sign-in": "Signed in",
		"login": "Signed in",
		"failed-login": "Failed sign-in attempt",
		"login-failed": "Failed sign-in attempt",
		"account-migrated": "Migrated to v2 security",
		"migrate": "Migrated to v2 security",
		"password-changed": "Password changed",
		"account-recovered": "Account recovered",
		"recover": "Account recovered",
		"recovery-codes-regenerated": "Recovery codes regenerated",
		"profile-updated": "Profile updated",
		"account-created": "Account created",
		"device-trusted": "Device trusted",
		"device-untrusted": "Device untrusted",
		"device-removed": "Device removed",
		"sessions-revoked": "Sessions revoked",
		"force-migrate": "Force re-migration flagged",
		"account-unlocked": "Account unlocked",
	};
	return map[action] || (action ? String(action).replace(/-/g, " ") : "Security event");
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

// Admin Control Center. The server checks admin rights on every request.
export default function Admin({ isAdmin }) {
	const [tab, setTab] = useState("overview");
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [reloads, setReloads] = useState(0);
	const [inspectEmail, setInspectEmail] = useState(null);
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

		if (tab === "broadcasts") {
			setData({ ready: true });
			return () => { cancelled = true; };
		}

		const paths = {
			overview: "/api/admin/overview",
			migration: "/api/admin/users",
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
			<div className="internal-body adm-shell">
				<div className="adm-card">
					<p className="empty-note">Admins only.</p>
				</div>
			</div>
		);
	}

	return (
		<div className="internal-body adm-shell">
			<header className="adm-header">
				<div>
					<h1 className="adm-title">MathLab Admin Control Center</h1>
					<p className="adm-subtitle">Security posture, user management, moderation &amp; system telemetry</p>
				</div>
				<button type="button" className="adm-btn" onClick={reload} title="Refresh current tab">
					Refresh
				</button>
			</header>

			<nav className="admin-tabs adm-tabs" aria-label="Admin sections">
				{TABS.map((t) => (
					<button
						key={t.id}
						type="button"
						className={"admin-tab" + (tab === t.id ? " active" : "")}
						onClick={() => setTab(t.id)}
					>
						{t.label}
					</button>
				))}
			</nav>

			{error && <div className="adm-banner is-error" role="alert">{error}</div>}
			{!data && !error && <p className="empty-note">Loading…</p>}

			{data && tab === "overview" && <Overview s={data} onNavigate={setTab} reload={reload} />}
			{data && tab === "migration" && <MigrationDashboard users={data.users || []} reload={reload} onInspect={setInspectEmail} />}
			{data && tab === "users" && <Users users={data.users || []} reload={reload} onInspect={setInspectEmail} />}
			{data && tab === "broadcasts" && <Broadcasts />}
			{data && tab === "extensions" && <Extensions list={data.extensions || []} reload={reload} />}
			{data && tab === "reports" && <Reports list={data.reports || []} reload={reload} />}
			{data && tab === "feedback" && <Feedback list={data.feedback || []} reload={reload} />}
			{data && tab === "settings" && <Settings config={data.config || {}} reload={reload} />}
			{data && tab === "errors" && <Errors errors={data.errors || []} />}
			{data && tab === "pending" && <PendingAccounts list={data.pending || []} reload={reload} />}
			{data && tab === "contacts" && <AdminContacts list={data.contacts || []} reload={reload} />}
			{data && tab === "audit" && <Audit entries={data.entries || []} />}

			{inspectEmail && (
				<SecurityInspectorModal
					email={inspectEmail}
					onClose={() => setInspectEmail(null)}
					onActionDone={reload}
				/>
			)}
		</div>
	);
}

function Overview({ s, onNavigate, reload }) {
	const [health, setHealth] = useState(null);
	const [config, setConfig] = useState(null);
	const [usersFallback, setUsersFallback] = useState(null);
	const [actionStatus, setActionStatus] = useState("");
	const [actionError, setActionError] = useState("");
	const [busyAction, setBusyAction] = useState("");
	const [confirmAction, setConfirmAction] = useState(null);

	const [telemetry, setTelemetry] = useState(null);
	const [maintMinutes, setMaintMinutes] = useState("15");
	const [maintDuration, setMaintDuration] = useState("30");
	const [maintMessage, setMaintMessage] = useState("");
	const [maintBusy, setMaintBusy] = useState(false);
	const [backupBusy, setBackupBusy] = useState(false);
	const [restoreFile, setRestoreFile] = useState(null);
	const [restoreBusy, setRestoreBusy] = useState(false);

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
		api("GET", "/api/admin/health").then((h) => { if (!cancelled) setHealth(h); }).catch(() => {});
		api("GET", "/api/admin/config").then((c) => { if (!cancelled) setConfig(c.config || c); }).catch(() => {});
		api("GET", "/api/admin/users").then((u) => { if (!cancelled) setUsersFallback(u.users || []); }).catch(() => {});
		return () => { cancelled = true; };
	}, [s]);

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

	async function loadBackups() {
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
	}

	async function fetchProxyStats() {
		try {
			const res = await api("GET", "/api/admin/proxy-stats");
			setProxyStats(normalizeProxyStats(res));
		} catch {
			// Ignore transient polling errors
		}
	}

	useEffect(() => {
		loadBackups();
	}, [s]);

	useEffect(() => {
		fetchProxyStats();
		const timer = setInterval(fetchProxyStats, 5000);
		return () => clearInterval(timer);
	}, []);

	async function createSnapshotNow() {
		setSnapshotBusy(true);
		setActionStatus("");
		setActionError("");
		try {
			await api("POST", "/api/admin/backups/now", {});
			setActionStatus("Database snapshot created.");
			await loadBackups();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setSnapshotBusy(false);
		}
	}

	async function inspectBackupDiff(id) {
		setDiffBusyId(id);
		setActionError("");
		try {
			const res = await api("GET", `/api/admin/backups/${encodeURIComponent(id)}/diff`);
			setDiffData({
				id,
				at: res?.at || res?.createdAt || null,
				rows: normalizeBackupDiff(res),
			});
		} catch (err) {
			setActionError(err.message);
		} finally {
			setDiffBusyId("");
		}
	}

	async function restoreSnapshot(id) {
		setRestoreSnapBusyId(id);
		setConfirmRestoreId(null);
		setActionStatus("");
		setActionError("");
		try {
			await api("POST", `/api/admin/backups/${encodeURIComponent(id)}/restore`, {});
			setActionStatus("Database restored from snapshot.");
			setDiffData(null);
			await loadBackups();
			reload();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setRestoreSnapBusyId("");
		}
	}

	async function toggleProxyThrottle(type, rawTarget, currentlyActive) {
		const target = String(rawTarget || "").trim();
		if (!target) return;
		const busyKey = `${type}:${target}`;
		setThrottleBusyKey(busyKey);
		setActionStatus("");
		setActionError("");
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
			setActionStatus(
				type === "user"
					? `${currentlyActive ? "Unthrottled" : "Throttled"} user ${target}.`
					: `${currentlyActive ? "Unblocked" : "Blocked"} domain ${target}.`
			);
			if (type === "user" && !currentlyActive) setThrottleUserInput("");
			if (type === "domain" && !currentlyActive) setBlockDomainInput("");
			await fetchProxyStats();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setThrottleBusyKey("");
		}
	}

	async function scheduleMaintenance(clear = false) {
		setMaintBusy(true);
		setActionStatus("");
		setActionError("");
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
			setActionStatus(clear ? "Scheduled maintenance cleared." : "Maintenance window scheduled.");
			if (clear) setMaintMessage("");
			reload();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setMaintBusy(false);
		}
	}

	async function downloadBackup() {
		setBackupBusy(true);
		setActionStatus("");
		setActionError("");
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
			setActionStatus("Database backup downloaded.");
		} catch (err) {
			setActionError(err.message);
		} finally {
			setBackupBusy(false);
		}
	}

	async function restoreBackup(e) {
		e.preventDefault();
		if (!restoreFile) {
			setActionError("Select a JSON backup file to restore.");
			return;
		}
		setRestoreBusy(true);
		setActionStatus("");
		setActionError("");
		try {
			const text = await restoreFile.text();
			const parsed = JSON.parse(text);
			await api("POST", "/api/admin/restore", parsed);
			setRestoreFile(null);
			setActionStatus("Database restored from backup.");
			reload();
		} catch (err) {
			setActionError(err.message || "Invalid JSON backup file.");
		} finally {
			setRestoreBusy(false);
		}
	}

	const totalUsers = s.users ?? usersFallback?.length ?? 0;
	const legacyCount = s.legacyUsers ?? s.legacyV1 ?? (usersFallback ? usersFallback.filter(isUserLegacy).length : 0);
	const v2Count = s.v2Users ?? s.migratedUsers ?? Math.max(0, totalUsers - legacyCount);
	const v2Pct = totalUsers > 0 ? Math.round((v2Count / totalUsers) * 100) : 100;
	const lockedCount = s.lockedAccounts ?? s.locked ?? (usersFallback ? usersFallback.filter(isUserLocked).length : 0);
	const chatMsgs = s.chatMessages ?? s.messages ?? 0;
	const dmMsgs = s.dmMessages ?? s.dms ?? 0;

	const week = s.signInsWeek ?? [0, 0, 0, 0, 0, 0, 0];
	const max = Math.max(1, ...week);
	const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

	async function toggleMaintenance() {
		if (!config || busyAction) return;
		setBusyAction("maintenance");
		setActionStatus("");
		setActionError("");
		try {
			const next = !config.maintenance;
			await api("PUT", "/api/admin/config", {
				signupMode: config.signupMode,
				maintenance: next,
				maintenanceUntil: config.maintenanceUntil || null,
				announcement: config.announcement || "",
				limits: config.limits || { loginPer15Min: 30 },
			});
			setConfig((prev) => ({ ...prev, maintenance: next }));
			setActionStatus(`Maintenance mode turned ${next ? "ON" : "OFF"}.`);
			reload();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setBusyAction("");
		}
	}

	async function forceMigrateAll() {
		if (busyAction) return;
		setBusyAction("force-migrate-all");
		setConfirmAction(null);
		setActionStatus("");
		setActionError("");
		try {
			const res = await api("POST", "/api/admin/users/force-migrate-all");
			const count = res?.count ?? res?.updated ?? res?.flagged ?? "all non-admin";
			setActionStatus(`Forced re-migration for ${count} user(s).`);
			reload();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setBusyAction("");
		}
	}

	async function purgeChat(scope, keepPinned) {
		if (busyAction) return;
		setBusyAction(`purge-${scope}`);
		setConfirmAction(null);
		setActionStatus("");
		setActionError("");
		try {
			const res = await api("POST", "/api/admin/purge-chat", { scope, keepPinned });
			const count = res?.purged ?? res?.deleted ?? res?.removed ?? res?.count ?? 0;
			setActionStatus(`Purged ${count} message(s) (${scope}).`);
			reload();
		} catch (err) {
			setActionError(err.message);
		} finally {
			setBusyAction("");
		}
	}

	return (
		<div className="adm-stack">
			<div className="adm-kpi-grid">
				<div className="adm-kpi">
					<div className="adm-kpi-label">Total Users</div>
					<div className="adm-kpi-value">{totalUsers}</div>
					<div className="adm-kpi-sub">{s.suspended ?? 0} suspended · {s.signInsToday ?? 0} sign-ins (24h)</div>
				</div>

				<div className="adm-kpi adm-kpi-wide">
					<div className="adm-kpi-top">
						<span className="adm-kpi-label">Security Migration (v1 vs v2)</span>
						<span className="adm-kpi-pct">{v2Pct}% v2</span>
					</div>
					<div className="adm-kpi-split">
						<span><strong className="adm-text-ok">{v2Count}</strong> Migrated v2</span>
						<span><strong className="adm-text-warn">{legacyCount}</strong> Legacy v1</span>
					</div>
					<div className="adm-progress-track" aria-label={`${v2Pct}% migrated to v2`}>
						<div className="adm-progress-fill" style={{ width: `${v2Pct}%` }} />
					</div>
				</div>

				<div className="adm-kpi">
					<div className="adm-kpi-label">Active Sessions</div>
					<div className="adm-kpi-value">{s.activeSessions ?? 0}</div>
					<div className="adm-kpi-sub">{s.extensions ?? 0} extensions published</div>
				</div>

				<div className={"adm-kpi" + (lockedCount > 0 ? " is-warn" : "")}>
					<div className="adm-kpi-label">Locked Accounts</div>
					<div className="adm-kpi-value">{lockedCount}</div>
					<div className="adm-kpi-sub">{lockedCount > 0 ? "Review in Migration & Security" : "No active lockouts"}</div>
				</div>

				<div className={"adm-kpi" + ((s.openReports ?? 0) > 0 ? " is-danger" : "")}>
					<div className="adm-kpi-label">Open Reports</div>
					<div className="adm-kpi-value">{s.openReports ?? 0}</div>
					<div className="adm-kpi-sub">Extension moderation queue</div>
				</div>

				<div className="adm-kpi">
					<div className="adm-kpi-label">Chat Messages / DMs</div>
					<div className="adm-kpi-value">{chatMsgs} <span className="adm-kpi-slash">/</span> {dmMsgs}</div>
					<div className="adm-kpi-sub">Channels / Direct messages</div>
				</div>

				<div className="adm-kpi">
					<div className="adm-kpi-label">Server Uptime</div>
					<div className="adm-kpi-value">{health ? `${(health.uptimeSeconds / 3600).toFixed(1)}h` : "—"}</div>
					<div className="adm-kpi-sub">{health ? `${health.memoryMb} MB RAM · ${health.requests} reqs` : "Loading health…"}</div>
				</div>

				<div className="adm-kpi">
					<div className="adm-kpi-label">Server Errors</div>
					<div className="adm-kpi-value">{health ? health.errorCount : "—"}</div>
					<div className="adm-kpi-sub">Since last restart</div>
				</div>
			</div>

			<div className="adm-overview-split">
				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Sign-ins, Last 7 Days</h2>
						<span className="adm-muted-sm">Daily authentication volume</span>
					</div>
					<div className="bars adm-bars">
						{week.map((count, i) => {
							const day = new Date(Date.now() - (6 - i) * 86400000).getDay();
							return (
								<div key={i} className="bar-col">
									<span className="bar-count">{count}</span>
									<div className="bar" style={{ height: Math.max(4, Math.round((count / max) * 100)) + "%" }} />
									<span className="bar-label">{names[day]}</span>
								</div>
							);
						})}
					</div>
				</section>

				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Quick Actions</h2>
						<span className="adm-muted-sm">Instant administrative controls</span>
					</div>

					{actionStatus && <div className="adm-banner is-ok">{actionStatus}</div>}
					{actionError && <div className="adm-banner is-error">{actionError}</div>}

					<div className="adm-quick-list">
						<div className="adm-quick-row">
							<div>
								<strong>Maintenance Mode</strong>
								<small>Restrict access to admins only</small>
							</div>
							<button
								type="button"
								role="switch"
								aria-checked={!!config?.maintenance}
								className={"toggle" + (config?.maintenance ? " on" : "")}
								disabled={!config || busyAction === "maintenance"}
								onClick={toggleMaintenance}
								title="Toggle Maintenance Mode"
							/>
						</div>

						<div className="adm-quick-row">
							<div>
								<strong>Force Re-Migrate All Non-Admins</strong>
								<small>Require all standard users to upgrade credentials</small>
							</div>
							{confirmAction === "force-migrate-all" ? (
								<span className="adm-inline-confirm">
									<button type="button" className="button danger" disabled={!!busyAction} onClick={forceMigrateAll}>
										Confirm
									</button>
									<button type="button" className="button" onClick={() => setConfirmAction(null)}>
										Cancel
									</button>
								</span>
							) : (
								<button
									type="button"
									className="button"
									disabled={!!busyAction}
									onClick={() => setConfirmAction("force-migrate-all")}
								>
									Force Re-Migrate All
								</button>
							)}
						</div>

						<div className="adm-quick-row">
							<div>
								<strong>Manual Chat Purge</strong>
								<small>Clear channels (keeps pinned), DMs, or all history</small>
							</div>
							<div className="adm-inline-confirm">
								<button type="button" className="button" disabled={!!busyAction} onClick={() => purgeChat("channels", true)}>
									Channels
								</button>
								<button type="button" className="button" disabled={!!busyAction} onClick={() => purgeChat("dms", false)}>
									DMs
								</button>
								{confirmAction === "purge-all" ? (
									<>
										<button type="button" className="button danger" disabled={!!busyAction} onClick={() => purgeChat("all", false)}>
											Confirm All
										</button>
										<button type="button" className="button" onClick={() => setConfirmAction(null)}>
											Cancel
										</button>
									</>
								) : (
									<button type="button" className="button danger" disabled={!!busyAction} onClick={() => setConfirmAction("purge-all")}>
										Purge All
									</button>
								)}
							</div>
						</div>

						<div className="adm-quick-row">
							<div>
								<strong>System Broadcast</strong>
								<small>Send an instant notice to all users or one account</small>
							</div>
							<button type="button" className="adm-btn primary" onClick={() => onNavigate("broadcasts")}>
								Open Broadcasts →
							</button>
						</div>
					</div>
				</section>
			</div>

			<section className="adm-card">
				<div className="adm-card-head">
					<h2>Live Telemetry</h2>
					<span className="adm-muted-sm">Auto-refreshes every 5s</span>
				</div>
				<div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Live Online Users</div>
						<div className="adm-kpi-value">{telemetry ? (telemetry.onlineUsers ?? telemetry.online ?? 0) : "—"}</div>
					</div>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Active Sessions</div>
						<div className="adm-kpi-value">{telemetry ? (telemetry.activeSessions ?? telemetry.sessions ?? 0) : "—"}</div>
					</div>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Active Voice Users</div>
						<div className="adm-kpi-value">{telemetry ? (telemetry.activeVoiceUsers ?? telemetry.voiceUsers ?? 0) : "—"}</div>
					</div>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Memory / CPU</div>
						<div className="adm-kpi-value" style={{ fontSize: 18 }}>
							{telemetry
								? `${telemetry.memoryMb ?? telemetry.memory?.rssMb ?? "—"} MB · ${telemetry.cpuPercent ?? telemetry.cpuLoad ?? "—"}%`
								: "—"}
						</div>
					</div>
				</div>
				<div>
					<strong style={{ display: "block", marginBottom: 6 }}>Recent Security Events</strong>
					{Array.isArray(telemetry?.securityEvents || telemetry?.recentSecurityEvents || telemetry?.events) &&
					(telemetry.securityEvents || telemetry.recentSecurityEvents || telemetry.events).length > 0 ? (
						<ul className="adm-list" style={{ margin: 0, paddingLeft: 18 }}>
							{(telemetry.securityEvents || telemetry.recentSecurityEvents || telemetry.events).slice(0, 8).map((ev, idx) => (
								<li key={ev.id || idx} style={{ marginBottom: 4 }}>
									<span>{formatEventLabel(ev.action || ev.type)}</span>
									{ev.email || ev.username ? <span> · <strong>{ev.email || ev.username}</strong></span> : null}
									{ev.at || ev.ts ? <span className="adm-muted-sm"> · {timeAgo(ev.at || ev.ts)}</span> : null}
								</li>
							))}
						</ul>
					) : (
						<p className="adm-muted-sm" style={{ margin: 0 }}>No recent security events.</p>
					)}
				</div>
			</section>

			<section className="adm-card">
				<div className="adm-card-head">
					<h2>Proxy Bandwidth &amp; Rate-Limits</h2>
					<span className="adm-muted-sm">Auto-refreshes every 5s</span>
				</div>
				<div className="adm-kpi-grid" style={{ marginBottom: 14 }}>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Total Proxy Bytes</div>
						<div className="adm-kpi-value">{proxyStats ? formatBytes(proxyStats.totalBytes) : "—"}</div>
					</div>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Active Wisp / Proxy Streams</div>
						<div className="adm-kpi-value">{proxyStats ? proxyStats.activeStreams : "—"}</div>
					</div>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Total Proxy Requests</div>
						<div className="adm-kpi-value">{proxyStats ? proxyStats.totalRequests : "—"}</div>
					</div>
					<div className="adm-kpi">
						<div className="adm-kpi-label">Throttled / Blocked</div>
						<div className="adm-kpi-value" style={{ fontSize: 18 }}>
							{proxyStats
								? `${proxyStats.throttledUsers.length} user(s) · ${proxyStats.blockedDomains.length} domain(s)`
								: "—"}
						</div>
					</div>
				</div>

				<div className="adm-overview-split" style={{ gap: 14 }}>
					<div>
						<strong style={{ display: "block", marginBottom: 6 }}>Top Users by Bandwidth / Requests</strong>
						{proxyStats?.topUsers?.length > 0 ? (
							<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
								{proxyStats.topUsers.slice(0, 8).map((u, idx) => {
									const userKey = u.email || u.username || u.user || u.id || `user-${idx}`;
									const isThrottled = Boolean(u.throttled) || proxyStats.throttledUsers.some((t) => (typeof t === "string" ? t : t.target || t.email || t.username || t.user) === userKey);
									const busy = throttleBusyKey === `user:${userKey}`;
									return (
										<div key={userKey} className="adm-quick-row" style={{ padding: "6px 10px" }}>
											<div>
												<strong>{userKey}</strong>
												<small>
													{formatBytes(u.bytes ?? u.totalBytes ?? 0)} · {u.requests ?? u.count ?? 0} req(s)
												</small>
											</div>
											<button
												type="button"
												className={isThrottled ? "button" : "button danger"}
												disabled={busy}
												onClick={() => toggleProxyThrottle("user", userKey, isThrottled)}
											>
												{busy ? "Updating…" : isThrottled ? "Unthrottle User" : "Throttle User"}
											</button>
										</div>
									);
								})}
							</div>
						) : (
							<p className="adm-muted-sm" style={{ margin: 0 }}>No proxy user traffic recorded yet.</p>
						)}
					</div>

					<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
						<div>
							<strong style={{ display: "block", marginBottom: 6 }}>Throttled Users</strong>
							<form
								onSubmit={(e) => { e.preventDefault(); toggleProxyThrottle("user", throttleUserInput, false); }}
								style={{ display: "flex", gap: 6, marginBottom: 8 }}
							>
								<input
									type="text"
									className="adm-input"
									placeholder="Username or email to throttle…"
									value={throttleUserInput}
									onChange={(e) => setThrottleUserInput(e.target.value)}
								/>
								<button type="submit" className="button danger" disabled={!throttleUserInput.trim() || !!throttleBusyKey}>
									Throttle
								</button>
							</form>
							{proxyStats?.throttledUsers?.length > 0 ? (
								<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
									{proxyStats.throttledUsers.map((item, idx) => {
										const target = typeof item === "string" ? item : (item.target || item.email || item.username || item.user || String(idx));
										const busy = throttleBusyKey === `user:${target}`;
										return (
											<div key={target} className="adm-quick-row" style={{ padding: "6px 10px" }}>
												<div>
													<strong>{target}</strong>
													{item?.at ? <small>Throttled {timeAgo(item.at)}</small> : null}
												</div>
												<button
													type="button"
													className="button"
													disabled={busy}
													onClick={() => toggleProxyThrottle("user", target, true)}
												>
													{busy ? "Updating…" : "Unthrottle User"}
												</button>
											</div>
										);
									})}
								</div>
							) : (
								<p className="adm-muted-sm" style={{ margin: 0 }}>No throttled users.</p>
							)}
						</div>

						<div>
							<strong style={{ display: "block", marginBottom: 6 }}>Blocked Domains</strong>
							<form
								onSubmit={(e) => { e.preventDefault(); toggleProxyThrottle("domain", blockDomainInput, false); }}
								style={{ display: "flex", gap: 6, marginBottom: 8 }}
							>
								<input
									type="text"
									className="adm-input"
									placeholder="Domain to block (e.g. example.com)…"
									value={blockDomainInput}
									onChange={(e) => setBlockDomainInput(e.target.value)}
								/>
								<button type="submit" className="button danger" disabled={!blockDomainInput.trim() || !!throttleBusyKey}>
									Block
								</button>
							</form>
							{proxyStats?.blockedDomains?.length > 0 ? (
								<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
									{proxyStats.blockedDomains.map((item, idx) => {
										const target = typeof item === "string" ? item : (item.target || item.domain || item.host || String(idx));
										const busy = throttleBusyKey === `domain:${target}`;
										return (
											<div key={target} className="adm-quick-row" style={{ padding: "6px 10px" }}>
												<div>
													<strong>{target}</strong>
													{item?.at ? <small>Blocked {timeAgo(item.at)}</small> : null}
												</div>
												<button
													type="button"
													className="button"
													disabled={busy}
													onClick={() => toggleProxyThrottle("domain", target, true)}
												>
													{busy ? "Updating…" : "Unblock Domain"}
												</button>
											</div>
										);
									})}
								</div>
							) : (
								<p className="adm-muted-sm" style={{ margin: 0 }}>No blocked domains.</p>
							)}
						</div>
					</div>
				</div>
			</section>

			<div className="adm-overview-split">
				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Scheduled Maintenance</h2>
						<span className="adm-muted-sm">Announce &amp; schedule downtime</span>
					</div>
					<form
						onSubmit={(e) => { e.preventDefault(); scheduleMaintenance(false); }}
						style={{ display: "flex", flexDirection: "column", gap: 10 }}
					>
						<div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
							<label style={{ flex: "1 1 120px" }}>
								<span className="adm-muted-sm" style={{ display: "block", marginBottom: 4 }}>Minutes from now</span>
								<input
									type="number"
									min={0}
									className="adm-input"
									value={maintMinutes}
									onChange={(e) => setMaintMinutes(e.target.value)}
									disabled={maintBusy}
								/>
							</label>
							<label style={{ flex: "1 1 120px" }}>
								<span className="adm-muted-sm" style={{ display: "block", marginBottom: 4 }}>Duration (minutes)</span>
								<input
									type="number"
									min={1}
									className="adm-input"
									value={maintDuration}
									onChange={(e) => setMaintDuration(e.target.value)}
									disabled={maintBusy}
								/>
							</label>
						</div>
						<label>
							<span className="adm-muted-sm" style={{ display: "block", marginBottom: 4 }}>Message</span>
							<input
								type="text"
								className="adm-input"
								maxLength={240}
								placeholder="Scheduled maintenance window…"
								value={maintMessage}
								onChange={(e) => setMaintMessage(e.target.value)}
								disabled={maintBusy}
							/>
						</label>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
							<button type="submit" className="adm-btn primary" disabled={maintBusy}>
								{maintBusy ? "Saving…" : "Schedule Maintenance"}
							</button>
							<button type="button" className="adm-btn" disabled={maintBusy} onClick={() => scheduleMaintenance(true)}>
								Clear
							</button>
						</div>
					</form>
				</section>

				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Database Backup &amp; Restore</h2>
						<span className="adm-muted-sm">Export or restore JSON snapshot</span>
					</div>
					<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
						<div>
							<button type="button" className="adm-btn primary" disabled={backupBusy} onClick={downloadBackup}>
								{backupBusy ? "Preparing backup…" : "Download Database Backup"}
							</button>
						</div>
						<form onSubmit={restoreBackup} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
							<input
								type="file"
								accept=".json,application/json"
								aria-label="Select JSON backup file"
								onChange={(e) => setRestoreFile(e.target.files?.[0] || null)}
								disabled={restoreBusy}
							/>
							<button type="submit" className="button danger" disabled={restoreBusy || !restoreFile}>
								{restoreBusy ? "Restoring…" : "Restore JSON"}
							</button>
						</form>
					</div>
				</section>
			</div>

			<section className="adm-card">
				<div className="adm-card-head">
					<div>
						<h2>Auto-Backup Schedule &amp; Snapshots</h2>
						<span className="adm-muted-sm">
							{backupsData.schedule ? `Schedule: ${backupsData.schedule}` : "Automatic & manual DB snapshots"}
							{backupsData.nextAt ? ` · Next: ${timeAgo(backupsData.nextAt)}` : ""}
						</span>
					</div>
					<div style={{ display: "flex", gap: 8 }}>
						<button type="button" className="adm-btn" disabled={backupsLoading} onClick={loadBackups}>
							{backupsLoading ? "Loading…" : "Refresh"}
						</button>
						<button type="button" className="adm-btn primary" disabled={snapshotBusy} onClick={createSnapshotNow}>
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
								<div key={id} className="adm-quick-row" style={{ flexWrap: "wrap", gap: 8 }}>
									<div>
										<strong>{at ? `${new Date(at).toLocaleString()} (${timeAgo(at)})` : id}</strong>
										<small>
											By: {by}{snap.type ? ` (${snap.type})` : ""} · {formatBackupSummary(snap.summary)}
										</small>
									</div>
									<div className="adm-inline-confirm">
										<button
											type="button"
											className="button"
											disabled={isDiffBusy || isRestoring}
											onClick={() => inspectBackupDiff(id)}
										>
											{isDiffBusy ? "Loading…" : "Inspect Diff"}
										</button>
										{isConfirming ? (
											<>
												<button
													type="button"
													className="button danger"
													disabled={isRestoring}
													onClick={() => restoreSnapshot(id)}
												>
													{isRestoring ? "Restoring…" : "Confirm Restore"}
												</button>
												<button type="button" className="button" onClick={() => setConfirmRestoreId(null)}>
													Cancel
												</button>
											</>
										) : (
											<button
												type="button"
												className="button danger"
												disabled={isRestoring}
												onClick={() => setConfirmRestoreId(id)}
											>
												Restore Snapshot
											</button>
										)}
									</div>
								</div>
							);
						})}
					</div>
				) : (
					<p className="adm-muted-sm" style={{ margin: 0 }}>
						{backupsLoading ? "Loading snapshots…" : "No snapshots recorded yet."}
					</p>
				)}

				{diffData && (
					<div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border, rgba(255,255,255,0.1))" }}>
						<div className="adm-card-head" style={{ marginBottom: 8 }}>
							<strong>
								Snapshot Diff ({diffData.at ? new Date(diffData.at).toLocaleString() : diffData.id})
							</strong>
							<button type="button" className="adm-btn" onClick={() => setDiffData(null)}>
								Close Diff
							</button>
						</div>
						{diffData.rows.length > 0 ? (
							<div style={{ overflowX: "auto" }}>
								<table className="adm-table" style={{ width: "100%", borderCollapse: "collapse" }}>
									<thead>
										<tr>
											<th style={{ textAlign: "left", padding: "6px 8px" }}>Collection</th>
											<th style={{ textAlign: "right", padding: "6px 8px" }}>Snapshot</th>
											<th style={{ textAlign: "right", padding: "6px 8px" }}>Live DB</th>
											<th style={{ textAlign: "right", padding: "6px 8px" }}>Delta</th>
										</tr>
									</thead>
									<tbody>
										{diffData.rows.map((r) => (
											<tr key={r.key}>
												<td style={{ padding: "6px 8px" }}><strong>{r.key}</strong></td>
												<td style={{ textAlign: "right", padding: "6px 8px" }}>{r.snapshot}</td>
												<td style={{ textAlign: "right", padding: "6px 8px" }}>{r.live}</td>
												<td style={{ textAlign: "right", padding: "6px 8px" }}>
													{r.delta > 0 ? `+${r.delta}` : r.delta}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						) : (
							<p className="adm-muted-sm" style={{ margin: 0 }}>No diff counts available for this snapshot.</p>
						)}
					</div>
				)}
			</section>
		</div>
	);
}

function MigrationDashboard({ users, reload, onInspect }) {
	const [filter, setFilter] = useState("all");
	const [q, setQ] = useState("");
	const [statusMsg, setStatusMsg] = useState("");
	const [errMsg, setErrMsg] = useState("");
	const [busyKey, setBusyKey] = useState("");

	const total = users.length;
	const legacyCount = users.filter(isUserLegacy).length;
	const v2Count = total - legacyCount;
	const lockedCount = users.filter(isUserLocked).length;
	const v2Pct = total > 0 ? Math.round((v2Count / total) * 100) : 100;

	const filtered = users.filter((u) => {
		if (q.trim() && !(u.email || "").toLowerCase().includes(q.trim().toLowerCase())) return false;
		if (filter === "legacy") return isUserLegacy(u);
		if (filter === "v2") return !isUserLegacy(u);
		if (filter === "locked") return isUserLocked(u);
		return true;
	});

	async function runUserAction(key, label, fn) {
		if (busyKey) return;
		setBusyKey(key);
		setStatusMsg("");
		setErrMsg("");
		try {
			await fn();
			setStatusMsg(label);
			reload();
		} catch (err) {
			setErrMsg(err.message);
		} finally {
			setBusyKey("");
		}
	}

	return (
		<div className="adm-stack">
			<section className="adm-card">
				<div className="adm-card-head">
					<div>
						<h2>Admin Migration Dashboard</h2>
						<span className="adm-muted-sm">Track v2 security adoption, account lockouts, devices &amp; backup codes</span>
					</div>
					<span className="adm-kpi-pct">{v2Pct}% Migrated</span>
				</div>

				<div className="adm-mig-summary">
					<div className="adm-mig-counts">
						<span className="adm-badge is-v2">{v2Count} Migrated v2</span>
						<span className="adm-badge is-legacy">{legacyCount} Legacy v1</span>
						<span className="adm-badge is-locked">{lockedCount} Locked</span>
						<span className="adm-badge">{total} Total</span>
					</div>
					<div className="adm-progress-track">
						<div className="adm-progress-fill" style={{ width: `${v2Pct}%` }} />
					</div>
				</div>
			</section>

			<div className="adm-toolbar">
				<div className="adm-filter-pills">
					{[
						["all", `All (${total})`],
						["legacy", `Legacy v1 (${legacyCount})`],
						["v2", `Migrated v2 (${v2Count})`],
						["locked", `Locked (${lockedCount})`],
					].map(([id, label]) => (
						<button
							key={id}
							type="button"
							className={"adm-pill-btn" + (filter === id ? " active" : "")}
							onClick={() => setFilter(id)}
						>
							{label}
						</button>
					))}
				</div>
				<input
					className="search-field adm-search"
					type="text"
					placeholder="Filter by username…"
					value={q}
					onChange={(e) => setQ(e.target.value)}
				/>
			</div>

			{statusMsg && <div className="adm-banner is-ok">{statusMsg}</div>}
			{errMsg && <div className="adm-banner is-error">{errMsg}</div>}

			<section className="adm-card">
				{filtered.length === 0 ? (
					<p className="empty-note">No users match this filter.</p>
				) : (
					<div className="adm-list">
						{filtered.map((u) => {
							const email = encodeURIComponent(u.email);
							const legacy = isUserLegacy(u);
							const locked = isUserLocked(u);
							const devCount = u.deviceCount ?? u.devicesCount ?? (Array.isArray(u.devices) ? u.devices.length : 0);
							const trustedCount = u.trustedDeviceCount ?? u.trustedDevices ?? 0;
							const codesRem = u.recoveryCodesRemaining ?? u.unusedRecoveryCodes ?? "—";

							return (
								<div key={u.email} className="list-row admin-row adm-user-row">
									<div className="what">
										<div className="adm-row-title">
											<strong>{u.email}</strong>
											<span className={"adm-badge " + (legacy ? "is-legacy" : "is-v2")}>
												{legacy ? "Legacy v1" : "v2 Secured"}
											</span>
											{locked && <span className="adm-badge is-locked">Locked</span>}
											{u.isAdmin && <span className="adm-badge is-admin">Admin</span>}
										</div>
										<small>
											{devCount} device{devCount === 1 ? "" : "s"} ({trustedCount} trusted) · {codesRem} recovery codes · {u.sessions ?? 0} sessions
										</small>
									</div>
									<div className="row-actions">
										{!u.isAdmin && (
											<button
												type="button"
												className="button"
												disabled={!!busyKey}
												onClick={() => runUserAction(`fm-${u.email}`, `Flagged ${u.email} for re-migration.`, () => api("POST", `/api/admin/users/${email}/force-migrate`))}
											>
												Force Re-Migrate
											</button>
										)}
										{locked && (
											<button
												type="button"
												className="button"
												disabled={!!busyKey}
												onClick={() => runUserAction(`ul-${u.email}`, `Unlocked ${u.email}.`, () => api("POST", `/api/admin/users/${email}/unlock`))}
											>
												Unlock
											</button>
										)}
										<button
											type="button"
											className="button"
											disabled={!!busyKey}
											onClick={() => runUserAction(`rv-${u.email}`, `Revoked all sessions for ${u.email}.`, () => api("POST", `/api/admin/users/${email}/revoke-sessions`))}
										>
											Revoke Sessions
										</button>
										<button type="button" className="adm-btn primary" onClick={() => onInspect(u.email)}>
											Inspect Security
										</button>
									</div>
								</div>
							);
						})}
					</div>
				)}
			</section>
		</div>
	);
}

const SITE_ROLES = ["member", "vip", "helper", "mod", "admin"];

function normalizeSiteRole(u) {
	const raw = u?.role ? String(u.role).toLowerCase() : (u?.isAdmin ? "admin" : "member");
	if (raw === "moderator") return "mod";
	return SITE_ROLES.includes(raw) ? raw : "member";
}

function Users({ users, reload, onInspect }) {
	const [q, setQ] = useState("");
	const [filter, setFilter] = useState("all");
	const [confirmDelete, setConfirmDelete] = useState(null);
	const [tempPassBanner, setTempPassBanner] = useState(null);
	const [statusMsg, setStatusMsg] = useState("");
	const [errMsg, setErrMsg] = useState("");
	const [roleBusy, setRoleBusy] = useState(null);
	const [roleFeedback, setRoleFeedback] = useState({});

	const shown = users.filter((u) => {
		if (q.trim() && !(u.email || "").toLowerCase().includes(q.trim().toLowerCase())) return false;
		if (filter === "legacy") return isUserLegacy(u);
		if (filter === "v2") return !isUserLegacy(u);
		if (filter === "locked") return isUserLocked(u);
		if (filter === "suspended") return !!u.suspended;
		if (filter === "banned") return isUserBanned(u);
		if (filter === "admins") return !!u.isAdmin;
		return true;
	});

	function exportCsv() {
		const rows = [
			["username", "created", "last_sign_in", "security", "locked", "suspended", "banned", "admin", "sessions", "extensions"],
			...users.map((u) => [
				u.email,
				new Date(u.createdAt).toISOString(),
				u.lastSignInAt ? new Date(u.lastSignInAt).toISOString() : "",
				isUserLegacy(u) ? "v1" : "v2",
				isUserLocked(u),
				!!u.suspended,
				isUserBanned(u),
				!!u.isAdmin,
				u.sessions ?? 0,
				u.extensions ?? 0,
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

	async function run(label, fn) {
		setStatusMsg("");
		setErrMsg("");
		try {
			await fn();
			if (label) setStatusMsg(label);
			reload();
		} catch (e) {
			setErrMsg(e.message);
		}
	}

	async function handleRoleChange(u, nextRole) {
		const emailKey = u.email;
		setRoleBusy(emailKey);
		setRoleFeedback((prev) => ({ ...prev, [emailKey]: null }));
		setErrMsg("");
		try {
			await api("POST", `/api/admin/users/${encodeURIComponent(emailKey)}/role`, { role: nextRole });
			setRoleFeedback((prev) => ({ ...prev, [emailKey]: { ok: true, text: `Role: ${nextRole}` } }));
			reload();
			setTimeout(() => {
				setRoleFeedback((prev) => (prev[emailKey]?.ok ? { ...prev, [emailKey]: null } : prev));
			}, 2500);
		} catch (e) {
			setRoleFeedback((prev) => ({ ...prev, [emailKey]: { ok: false, text: e.message } }));
		} finally {
			setRoleBusy(null);
		}
	}

	return (
		<div className="adm-stack">
			<div className="adm-toolbar">
				<input className="search-field adm-search" type="text" placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} />
				<button type="button" className="adm-btn" onClick={exportCsv}>Export CSV</button>
			</div>

			<div className="adm-filter-pills">
				{[
					["all", "All"],
					["legacy", "Legacy v1"],
					["v2", "Migrated v2"],
					["locked", "Locked"],
					["suspended", "Suspended"],
					["banned", "Banned"],
					["admins", "Admins"],
				].map(([id, label]) => (
					<button
						key={id}
						type="button"
						className={"adm-pill-btn" + (filter === id ? " active" : "")}
						onClick={() => setFilter(id)}
					>
						{label}
					</button>
				))}
			</div>

			{tempPassBanner && (
				<div className="adm-banner is-ok">
					<span>
						Temporary password for <strong>{tempPassBanner.email}</strong>:{" "}
						<code className="adm-code">{tempPassBanner.password}</code> (shown once)
					</span>
					<button type="button" className="button" onClick={() => setTempPassBanner(null)}>Dismiss</button>
				</div>
			)}
			{statusMsg && <div className="adm-banner is-ok">{statusMsg}</div>}
			{errMsg && <div className="adm-banner is-error">{errMsg}</div>}

			<section className="adm-card">
				<div className="adm-card-head">
					<h2>Users ({shown.length})</h2>
				</div>
				{shown.length === 0 ? (
					<p className="empty-note">No matching users.</p>
				) : (
					<div className="adm-list">
						{shown.map((u) => {
							const email = encodeURIComponent(u.email);
							const legacy = isUserLegacy(u);
							const locked = isUserLocked(u);
							const banned = isUserBanned(u);
							const role = normalizeSiteRole(u);
							const fb = roleFeedback[u.email];
							const roleBadgeClass =
								role === "admin" ? "is-admin" :
								role === "mod" ? "is-warn" :
								role === "vip" || role === "helper" ? "is-v2" : "";
							return (
								<div key={u.email} className="list-row admin-row adm-user-row">
									<span className="what">
										<span className="adm-row-title">
											<strong>{u.email}</strong>
											<span className={"adm-badge" + (roleBadgeClass ? " " + roleBadgeClass : "")}>
												{role}
											</span>
											<span className={"adm-badge " + (legacy ? "is-legacy" : "is-v2")}>
												{legacy ? "Legacy v1" : "v2 Secured"}
											</span>
											{locked && <span className="adm-badge is-locked">Locked</span>}
											{u.suspended && <span className="adm-badge is-warn">Suspended</span>}
											{banned && <span className="adm-badge is-locked">Banned</span>}
											{u.status === "pending" && <span className="adm-badge">Pending</span>}
										</span>
										<small>
											{u.sessions ?? 0} sessions · {u.extensions ?? 0} extensions · last sign-in {timeAgo(u.lastSignInAt)} · joined{" "}
											{new Date(u.createdAt).toLocaleDateString()}
										</small>
									</span>
									<span className="row-actions">
										<label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
											<span style={{ opacity: 0.75 }}>Role</span>
											<select
												className="adm-select"
												aria-label={`Role for ${u.email}`}
												value={role}
												disabled={roleBusy === u.email}
												onChange={(e) => handleRoleChange(u, e.target.value)}
												style={{ padding: "4px 8px", borderRadius: 6, fontSize: 12 }}
											>
												{SITE_ROLES.map((r) => (
													<option key={r} value={r}>{r}</option>
												))}
											</select>
										</label>
										{fb && (
											<span style={{ fontSize: 12, color: fb.ok ? "#23a55a" : "#ed4245" }}>
												{fb.text}
											</span>
										)}
										<button type="button" className="adm-btn" onClick={() => onInspect(u.email)}>
											Inspect Security
										</button>
										{!u.isAdmin && (
											<>
												<button
													type="button"
													className="button"
													onClick={() => run(
														`${u.suspended ? "Unsuspended" : "Suspended"} ${u.email}.`,
														() => api("POST", `/api/admin/users/${email}/suspend`, { suspended: !u.suspended })
													)}
												>
													{u.suspended ? "Unsuspend" : "Suspend"}
												</button>
												<button
													type="button"
													className="button"
													onClick={() =>
														run("", async () => {
															const r = await api("POST", `/api/admin/users/${email}/reset-password`);
															setTempPassBanner({ email: u.email, password: r.temporaryPassword });
														})
													}
												>
													Reset Password
												</button>
												<button
													type="button"
													className="button"
													onClick={() => run(
														`Flagged ${u.email} for re-migration.`,
														() => api("POST", `/api/admin/users/${email}/force-migrate`)
													)}
												>
													Force Re-Migrate
												</button>
												{confirmDelete === u.email ? (
													<span className="adm-inline-confirm">
														<button
															type="button"
															className="button danger"
															onClick={() => {
																setConfirmDelete(null);
																run(`Deleted ${u.email}.`, () => api("DELETE", `/api/admin/users/${email}`));
															}}
														>
															Confirm Delete
														</button>
														<button type="button" className="button" onClick={() => setConfirmDelete(null)}>
															Cancel
														</button>
													</span>
												) : (
													<button type="button" className="button danger" onClick={() => setConfirmDelete(u.email)}>
														Delete
													</button>
												)}
											</>
										)}
									</span>
								</div>
							);
						})}
					</div>
				)}
			</section>
		</div>
	);
}

function SecurityInspectorModal({ email, onClose, onActionDone }) {
	const [info, setInfo] = useState(null);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [busy, setBusy] = useState(false);

	const load = () => {
		setError("");
		api("GET", `/api/admin/users/${encodeURIComponent(email)}/security`)
			.then(setInfo)
			.catch((e) => setError(e.message));
	};

	useEffect(() => {
		load();
		const onKey = (e) => { if (e.key === "Escape") onClose(); };
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [email]);

	async function runInspectorAction(msg, fn) {
		if (busy) return;
		setBusy(true);
		setError("");
		setNotice("");
		try {
			await fn();
			setNotice(msg);
			load();
			onActionDone?.();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	const user = info?.user || info || {};
	const devices = Array.isArray(info?.devices) ? info.devices : [];
	const sessions = Array.isArray(info?.sessions) ? info.sessions : [];
	const securityLog = Array.isArray(info?.securityLog) ? info.securityLog : [];
	const legacy = isUserLegacy(user);
	const locked = isUserLocked(user);
	const encoded = encodeURIComponent(email);

	return (
		<div className="adm-modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div className="adm-modal" role="dialog" aria-modal="true" aria-label={`Security Inspector for ${email}`}>
				<div className="adm-modal-head">
					<div>
						<div className="adm-row-title">
							<h2>Security Inspector: {email}</h2>
							{info && (
								<>
									<span className={"adm-badge " + (legacy ? "is-legacy" : "is-v2")}>
										{legacy ? "Legacy v1" : "v2 Secured"}
									</span>
									{locked && <span className="adm-badge is-locked">Locked</span>}
								</>
							)}
						</div>
						<p className="adm-muted-sm">Devices, active sessions, and security event history</p>
					</div>
					<button type="button" className="adm-btn" onClick={onClose}>Close</button>
				</div>

				{error && <div className="adm-banner is-error">{error}</div>}
				{notice && <div className="adm-banner is-ok">{notice}</div>}
				{!info && !error && <p className="empty-note">Loading security profile…</p>}

				{info && (
					<div className="adm-modal-body">
						<div className="adm-inspector-stats">
							<div className="adm-inspector-stat">
								<small>Recovery Codes</small>
								<strong>{user.recoveryCodesRemaining ?? info.recoveryCodesRemaining ?? "—"}</strong>
							</div>
							<div className="adm-inspector-stat">
								<small>Devices (Trusted)</small>
								<strong>{devices.length} ({devices.filter((d) => d.trusted).length})</strong>
							</div>
							<div className="adm-inspector-stat">
								<small>Active Sessions</small>
								<strong>{sessions.length}</strong>
							</div>
							<div className="adm-inspector-stat">
								<small>Last Sign-In</small>
								<strong>{user.lastSignInAt ? timeAgo(user.lastSignInAt) : "Never"}</strong>
							</div>
						</div>

						<div className="adm-inspector-actions">
							{locked && (
								<button
									type="button"
									className="button"
									disabled={busy}
									onClick={() => runInspectorAction("Account unlocked.", () => api("POST", `/api/admin/users/${encoded}/unlock`))}
								>
									Unlock Account
								</button>
							)}
							<button
								type="button"
								className="button"
								disabled={busy}
								onClick={() => runInspectorAction("All sessions revoked.", () => api("POST", `/api/admin/users/${encoded}/revoke-sessions`))}
							>
								Revoke Sessions
							</button>
							{!user.isAdmin && (
								<button
									type="button"
									className="button"
									disabled={busy}
									onClick={() => runInspectorAction("Flagged for re-migration.", () => api("POST", `/api/admin/users/${encoded}/force-migrate`))}
								>
									Force Re-Migrate
								</button>
							)}
						</div>

						<div className="adm-inspector-section">
							<h3>Devices ({devices.length})</h3>
							{devices.length === 0 ? (
								<p className="empty-note">No devices recorded.</p>
							) : (
								<div className="adm-inspector-list">
									{devices.map((d, idx) => (
										<div key={d.id || idx} className="adm-inspector-row">
											<div>
												<strong>{d.label || formatDevice(d.ua || d.device || d.userAgent)}</strong>
												{d.label && <span className="adm-muted-sm"> · {formatDevice(d.ua || d.device || d.userAgent)}</span>}
												<div className="adm-muted-sm">
													{d.lastSeen ? `Last seen ${timeAgo(d.lastSeen)}` : "Seen recently"}
												</div>
											</div>
											<span className={"adm-badge " + (d.trusted ? "is-v2" : "is-legacy")}>
												{d.trusted ? "Trusted" : "Untrusted"}
											</span>
										</div>
									))}
								</div>
							)}
						</div>

						<div className="adm-inspector-section">
							<h3>Active Sessions ({sessions.length})</h3>
							{sessions.length === 0 ? (
								<p className="empty-note">No active sessions.</p>
							) : (
								<div className="adm-inspector-list">
									{sessions.map((s, idx) => (
										<div key={s.id || idx} className="adm-inspector-row">
											<div>
												<strong>{formatDevice(s.device || s.ua)}</strong>
												<div className="adm-muted-sm">
													Last active {timeAgo(s.lastSeen)} · Created {s.createdAt ? new Date(s.createdAt).toLocaleString() : "—"}
												</div>
											</div>
										</div>
									))}
								</div>
							)}
						</div>

						<div className="adm-inspector-section">
							<h3>Security Log ({securityLog.length})</h3>
							{securityLog.length === 0 ? (
								<p className="empty-note">No security events recorded.</p>
							) : (
								<div className="adm-inspector-list">
									{securityLog.map((ev, idx) => (
										<div key={ev.id || idx} className="adm-inspector-row">
											<div>
												<strong>{formatEventLabel(ev.action || ev.type || ev.event)}</strong>
												{ev.detail && <span className="adm-muted-sm"> · {ev.detail}</span>}
												{ev.ip && <span className="adm-muted-sm"> · IP {ev.ip}</span>}
											</div>
											<small className="adm-muted-sm">{timeAgo(ev.at || ev.timestamp)}</small>
										</div>
									))}
								</div>
							)}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}

function Broadcasts() {
	const [targetMode, setTargetMode] = useState("all");
	const [targetUser, setTargetUser] = useState("");
	const [title, setTitle] = useState("");
	const [type, setType] = useState("info");
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState("");
	const [error, setError] = useState("");
	const [sentLog, setSentLog] = useState([]);

	async function sendBroadcast(e) {
		e.preventDefault();
		if (busy || !message.trim()) return;
		if (targetMode === "user" && !targetUser.trim()) {
			return setError("Please enter a target username.");
		}
		setBusy(true);
		setStatus("");
		setError("");
		try {
			const payload = {
				target: targetMode === "all" ? "all" : targetUser.trim(),
				username: targetMode === "user" ? targetUser.trim() : undefined,
				title: title.trim() || undefined,
				type,
				message: message.trim(),
			};
			await api("POST", "/api/admin/broadcast", payload);
			setSentLog((prev) => [{
				id: Date.now(),
				target: targetMode === "all" ? "All users" : `@${targetUser.trim()}`,
				title: title.trim(),
				type,
				message: message.trim(),
				at: Date.now(),
			}, ...prev]);
			setMessage("");
			setTitle("");
			setStatus(`Broadcast sent to ${targetMode === "all" ? "all users" : targetUser.trim()}.`);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="adm-stack">
			<section className="adm-card">
				<div className="adm-card-head">
					<div>
						<h2>Send System Broadcast</h2>
						<span className="adm-muted-sm">Deliver an instant notice to all online users or a specific account</span>
					</div>
				</div>

				{status && <div className="adm-banner is-ok">{status}</div>}
				{error && <div className="adm-banner is-error">{error}</div>}

				<form className="adm-form" onSubmit={sendBroadcast}>
					<div className="adm-form-row">
						<div className="adm-field">
							<label>Audience</label>
							<div className="adm-filter-pills">
								<button
									type="button"
									className={"adm-pill-btn" + (targetMode === "all" ? " active" : "")}
									onClick={() => setTargetMode("all")}
								>
									All Users
								</button>
								<button
									type="button"
									className={"adm-pill-btn" + (targetMode === "user" ? " active" : "")}
									onClick={() => setTargetMode("user")}
								>
									Specific Username
								</button>
							</div>
						</div>

						<div className="adm-field">
							<label htmlFor="bc-type">Notice Level</label>
							<select id="bc-type" value={type} onChange={(e) => setType(e.target.value)}>
								<option value="info">Info / Announcement</option>
								<option value="warning">Warning</option>
								<option value="urgent">Urgent Alert</option>
							</select>
						</div>
					</div>

					{targetMode === "user" && (
						<div className="adm-field">
							<label htmlFor="bc-user">Target Username</label>
							<input
								id="bc-user"
								type="text"
								placeholder="e.g. alex123"
								value={targetUser}
								onChange={(e) => setTargetUser(e.target.value)}
								required
							/>
						</div>
					)}

					<div className="adm-field">
						<label htmlFor="bc-title">Title (optional)</label>
						<input
							id="bc-title"
							type="text"
							placeholder="System Notice"
							maxLength={100}
							value={title}
							onChange={(e) => setTitle(e.target.value)}
						/>
					</div>

					<div className="adm-field">
						<label htmlFor="bc-msg">Message</label>
						<textarea
							id="bc-msg"
							rows={3}
							placeholder="Write your announcement or notice…"
							maxLength={1000}
							value={message}
							onChange={(e) => setMessage(e.target.value)}
							required
						/>
					</div>

					<div className="row save-row" style={{ marginBottom: 0 }}>
						<span />
						<button type="submit" className="primary" disabled={busy || !message.trim()}>
							{busy ? "Sending…" : "Send Broadcast"}
						</button>
					</div>
				</form>
			</section>

			{sentLog.length > 0 && (
				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Sent This Session ({sentLog.length})</h2>
					</div>
					<div className="adm-list">
						{sentLog.map((item) => (
							<div key={item.id} className="list-row admin-row">
								<span className="what">
									<span className="adm-row-title">
										<strong>{item.title || "System Notice"}</strong>
										<span className="adm-badge">{item.target}</span>
										<span className="adm-badge">{item.type}</span>
									</span>
									<small>{item.message} · {timeAgo(item.at)}</small>
								</span>
							</div>
						))}
					</div>
				</section>
			)}
		</div>
	);
}

function Extensions({ list, reload }) {
	const [confirmId, setConfirmId] = useState(null);
	return (
		<section className="adm-card">
			<div className="adm-card-head">
				<h2>Extensions ({list.length})</h2>
			</div>
			{list.length === 0 && <p className="empty-note">No extensions published yet.</p>}
			<div className="adm-list">
				{list.map((ext) => (
					<div key={ext.id} className="list-row admin-row">
						<span className="what">
							<span>{ext.name} v{ext.version}</span>
							<small>
								by {ext.author} · runs on {(ext.matches || []).join(", ")} · {ext.openReports} open reports
							</small>
						</span>
						<span className="row-actions">
							{confirmId === ext.id ? (
								<span className="adm-inline-confirm">
									<button
										type="button"
										className="button danger"
										onClick={() => {
											setConfirmId(null);
											api("DELETE", `/api/extensions/${ext.id}`).then(reload).catch((e) => alert(e.message));
										}}
									>
										Confirm Delete
									</button>
									<button type="button" className="button" onClick={() => setConfirmId(null)}>Cancel</button>
								</span>
							) : (
								<button type="button" className="button danger" onClick={() => setConfirmId(ext.id)}>Delete</button>
							)}
						</span>
					</div>
				))}
			</div>
		</section>
	);
}

function Reports({ list, reload }) {
	return (
		<section className="adm-card">
			<div className="adm-card-head">
				<h2>Reports ({list.length})</h2>
			</div>
			{list.length === 0 && <p className="empty-note">No reports.</p>}
			<div className="adm-list">
				{list.map((r) => (
					<div key={r.id} className="list-row admin-row">
						<span className="what">
							<span className="adm-row-title">
								<strong>{r.extensionName}</strong>
								<span className={"adm-badge " + (r.status === "open" ? "is-locked" : "is-v2")}>{r.status}</span>
							</span>
							<small>
								"{r.reason}" · reported by {r.reporter} · {timeAgo(r.createdAt)}
							</small>
						</span>
						{r.status === "open" && (
							<span className="row-actions">
								<button type="button" className="button" onClick={() => api("POST", `/api/admin/reports/${r.id}/dismiss`).then(reload).catch((e) => alert(e.message))}>
									Dismiss
								</button>
								<button
									type="button"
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
			</div>
		</section>
	);
}

function Feedback({ list, reload }) {
	return (
		<section className="adm-card">
			<div className="adm-card-head">
				<h2>Feedback ({list.length})</h2>
			</div>
			{list.length === 0 && <p className="empty-note">No feedback yet.</p>}
			<div className="adm-list">
				{list.map((item) => (
					<div key={item.id} className="list-row admin-row">
						<span className="what">
							<span>{item.message}</span>
							<small>{item.from} · {timeAgo(item.createdAt)}</small>
						</span>
						<span className="row-actions">
							<button type="button" className="button danger" onClick={() => api("DELETE", `/api/admin/feedback/${item.id}`).then(reload).catch((e) => alert(e.message))}>
								Delete
							</button>
						</span>
					</div>
				))}
			</div>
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
	const [mode, setMode] = useState(config.signupMode || "open");
	const [maintenance, setMaintenance] = useState(!!config.maintenance);
	const [until, setUntil] = useState(config.maintenanceUntil ? toLocalInput(config.maintenanceUntil) : "");
	const [announcement, setAnnouncement] = useState(config.announcement || "");
	const [loginLimit, setLoginLimit] = useState(config.limits?.loginPer15Min ?? 30);
	const [bellEnabled, setBellEnabled] = useState(config.bellSchedule?.enabled ?? true);
	const [bellName, setBellName] = useState(config.bellSchedule?.name || "Standard Schedule");
	const [bellPeriods, setBellPeriods] = useState(Array.isArray(config.bellSchedule?.periods) ? config.bellSchedule.periods : []);
	const [status, setStatus] = useState("");
	const invites = config.invites ?? [];

	async function save() {
		try {
			const maintenanceUntil = until ? new Date(until).getTime() : null;
			await api("PUT", "/api/admin/config", { signupMode: mode, maintenance, maintenanceUntil, announcement, limits: { loginPer15Min: Number(loginLimit) } });
			await api("PUT", "/api/admin/bell-schedule", { enabled: bellEnabled, name: bellName, periods: bellPeriods });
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
		<div className="adm-stack">
			<section className="adm-card">
				<div className="adm-card-head"><h2>Sign-ups and access</h2></div>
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

			<section className="adm-card">
				<div className="adm-card-head">
					<h2>Invite codes</h2>
					<button type="button" className="button" onClick={createInvite}>New invite code</button>
				</div>
				{invites.length === 0 && <p className="empty-note">No invite codes yet. In invite-only mode, people need a code to create an account.</p>}
				<div className="adm-list">
					{invites.map((inv) => (
						<div key={inv.code} className="list-row admin-row">
							<span className="what">
								<span>{inv.code}</span>
								<small>{inv.usedBy ? "Used by " + inv.usedBy : "Unused"}</small>
							</span>
							<span className="row-actions">
								<button type="button" className="button danger" onClick={() => deleteInvite(inv.code)}>Delete</button>
							</span>
						</div>
					))}
				</div>
			</section>

			<section className="adm-card">
				<div className="adm-card-head"><h2>Limits &amp; Announcement</h2></div>
				<div className="setting">
					<div className="label">Sign-in attempts per network, every 15 minutes</div>
					<input type="number" min={5} max={1000} value={loginLimit} onChange={(e) => setLoginLimit(e.target.value)} />
				</div>
				<div className="setting">
					<div className="label">Banner message</div>
					<textarea rows={2} value={announcement} onChange={(e) => setAnnouncement(e.target.value)} placeholder="Leave empty to hide the banner" />
				</div>
			</section>

			<section className="adm-card">
				<div className="adm-card-head"><h2>Bell Schedule</h2></div>
				<div className="setting">
					<label className="row" style={{ gap: 8, alignItems: "center" }}>
						<input type="checkbox" checked={bellEnabled} onChange={(e) => setBellEnabled(e.target.checked)} />
						<span>Enable bell schedule</span>
					</label>
				</div>
				<div className="setting">
					<div className="label">Schedule name</div>
					<input type="text" value={bellName} onChange={(e) => setBellName(e.target.value)} maxLength={80} />
				</div>
				<div className="setting">
					<div className="label">Periods</div>
					{bellPeriods.map((p, idx) => (
						<div key={p.id || idx} className="row" style={{ gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
							<input
								type="text"
								value={p.label || ""}
								onChange={(e) => setBellPeriods(bellPeriods.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))}
								placeholder={`Period ${idx + 1}`}
								maxLength={60}
							/>
							<input
								type="time"
								value={p.start || ""}
								onChange={(e) => setBellPeriods(bellPeriods.map((x, i) => (i === idx ? { ...x, start: e.target.value } : x)))}
							/>
							<input
								type="time"
								value={p.end || ""}
								onChange={(e) => setBellPeriods(bellPeriods.map((x, i) => (i === idx ? { ...x, end: e.target.value } : x)))}
							/>
							<button type="button" className="button danger" onClick={() => setBellPeriods(bellPeriods.filter((_, i) => i !== idx))}>
								Remove
							</button>
						</div>
					))}
					<button
						type="button"
						className="button"
						onClick={() => setBellPeriods([...bellPeriods, { id: `p${Date.now().toString(36)}`, label: `Period ${bellPeriods.length + 1}`, start: "09:00", end: "09:50" }])}
					>
						+ Add Period
					</button>
				</div>
			</section>

			<section className="adm-card">
				<div className="adm-card-head"><h2>Chat Management / Manual Purge</h2></div>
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
				<button type="button" className="primary" onClick={save}>Save settings</button>
			</div>
		</div>
	);
}

function Audit({ entries }) {
	return (
		<section className="adm-card">
			<div className="adm-card-head">
				<h2>Recent activity ({entries.length})</h2>
			</div>
			{entries.length === 0 && <p className="empty-note">Nothing logged yet.</p>}
			<div className="adm-list">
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
			</div>
		</section>
	);
}

function Errors({ errors }) {
	return (
		<section className="adm-card">
			<div className="adm-card-head">
				<h2>Server errors ({errors.length})</h2>
			</div>
			{errors.length === 0 && <p className="empty-note">No errors logged since the server started.</p>}
			<div className="adm-list">
				{errors.map((e, i) => (
					<div key={i} className="list-row">
						<span className="when">{new Date(e.at).toLocaleString()}</span>
						<span className="what">
							<span>{e.message}</span>
							<small>{e.where}</small>
						</span>
					</div>
				))}
			</div>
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
		<section className="adm-card">
			<div className="adm-card-head">
				<h2>Waiting for approval ({list.length})</h2>
			</div>
			{list.length === 0 && <p className="empty-note">Nobody is waiting.</p>}
			<div className="adm-list">
				{list.map((p) => (
					<div key={p.email} className="list-row admin-row">
						<span className="what">
							<span>{p.email}</span>
							<small>Signed up {timeAgo(p.createdAt)}</small>
						</span>
						<span className="row-actions">
							<button type="button" className="button" onClick={() => decide(p.email, "approve")}>Approve</button>
							<button type="button" className="button danger" onClick={() => decide(p.email, "reject")}>Reject</button>
						</span>
					</div>
				))}
			</div>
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
			<section className="adm-card">
				<div className="adm-card-head">
					<h2>Contact messages ({list.length})</h2>
				</div>
				{list.length === 0 && <p className="empty-note">No messages yet.</p>}
				{list.map((t) => (
					<button key={t.id} type="button" className={"contact-row" + (t.unreadForAdmin ? " unread" : "") + (openId === t.id ? " active" : "")} onClick={() => open(t)}>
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
				<section className="adm-card">
					<div className="adm-card-head">
						<h2>{current.subject || "Conversation"} with {current.user}</h2>
					</div>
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
							<button type="button" className="button" disabled={!reply.trim()} onClick={send}>Send reply</button>
						</div>
						<div className="row-actions">
							{current.status !== "closed" && (
								<button type="button" className="button danger" onClick={() => api("POST", `/api/admin/contacts/${current.id}/close`).then(reload).catch((e) => setError(e.message))}>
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
