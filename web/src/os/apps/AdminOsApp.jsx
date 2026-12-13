import { StoreReviewTab } from "./AdminStore.jsx";
import { UsersTab } from "./AdminUsers.jsx";
import { SafetyTab } from "./AdminSafety.jsx";
// AdminOsApp — admin-only OS management panel.
//
// Tabs: Storage | Users | Apps | Crashes | Access Log
//
// Security note (CLIENT side): the isAdmin flag controls display only.
// Every API call is enforced server-side regardless of this flag.
//
// All text from the server is rendered with text nodes, never innerHTML.

import { useState, useEffect, useCallback } from "react";
import { api, timeAgo } from "../../lib/api.js";
import "./adminOs.css";

const TABS = ["Storage", "Users", "Apps", "Store Review", "Safety", "Crashes", "Access Log", "Blocked sites"];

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

// ── Users tab ────────────────────────────────────────────────────────────────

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

function BlockedSitesTab() {
	const [entries, setEntries] = useState(null);
	const [hasCode, setHasCode] = useState(false);
	const [newCode, setNewCode] = useState("");
	const [codeMsg, setCodeMsg] = useState("");
	const [host, setHost] = useState("");
	const [reason, setReason] = useState("");
	const [policyName, setPolicyName] = useState("");
	const [ruleType, setRuleType] = useState("");
	const [category, setCategory] = useState("");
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
			setRuleType("");
			setCategory("");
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

	return (
		<div>
			<form onSubmit={add} className="os-adminOs-row" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
				<input value={host} onChange={(e) => setHost(e.target.value)} placeholder="example.com" aria-label="Domain to block" required />
				<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason shown to users (optional)" aria-label="Reason" maxLength={120} style={{ flex: 1, minWidth: 200 }} />
				<input value={policyName} onChange={(e) => setPolicyName(e.target.value)} placeholder="Policy name (e.g. School filtering)" aria-label="Policy name" maxLength={80} />
				<input value={ruleType} onChange={(e) => setRuleType(e.target.value)} placeholder="Rule type (e.g. Standard filtering)" aria-label="Rule type" maxLength={80} />
				<input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category (e.g. Adult content)" aria-label="Category" maxLength={80} />
				<button type="submit">Block site</button>
			</form>
			{err && <p className="os-adminOs-error">{err}</p>}
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					setCodeMsg("");
					try {
						await api("POST", "/api/admin/blocklist/bypass-code", { code: newCode });
						setNewCode("");
						setCodeMsg("Bypass code saved. Anyone with it can unblock a blocked site for 30 minutes.");
						load();
					} catch (ex) {
						setCodeMsg(ex.message);
					}
				}}
				style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}
			>
				<strong>Bypass code</strong>
				<span>{hasCode ? "A code is set." : "No code set yet."}</span>
				<input type="password" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="New code (6+ characters)" aria-label="New bypass code" autoComplete="new-password" minLength={6} />
				<button type="submit" disabled={newCode.length < 6}>Save code</button>
				{codeMsg && <span role="status">{codeMsg}</span>}
			</form>
			{!entries ? <p className="os-adminOs-loading">Loading…</p> : entries.length === 0 ? (
				<p className="os-adminOs-empty">No sites added yet. The built-in list still applies.</p>
			) : (
				<table className="os-adminOs-table">
					<thead><tr><th>Domain</th><th>Policy</th><th>Rule</th><th>Category</th><th>Reason</th><th>Added by</th><th>When</th><th></th></tr></thead>
					<tbody>
						{entries.map((en) => (
							<tr key={en.host}>
								<td>{en.host}</td>
								<td>{en.policyName || "MathLab blocklist"}</td>
								<td>{en.ruleType || "Standard filtering"}</td>
								<td>{en.category || ""}</td>
								<td>{en.reason}</td>
								<td>{en.addedBy}</td>
								<td>{timeAgo(en.addedAt)}</td>
								<td><button type="button" onClick={() => remove(en.host)} aria-label={"Unblock " + en.host}>Unblock</button></td>
							</tr>
						))}
					</tbody>
				</table>
			)}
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
	const [tab, setTab] = useState("Storage");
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
				{tab === "Storage"    && <StorageTab />}
				{tab === "Users"      && <UsersTab />}
				{tab === "Apps"       && <AppsTab />}
				{tab === "Crashes"    && <CrashesTab />}
				{tab === "Store Review" && <StoreReviewTab />}
				{tab === "Safety" && <SafetyTab />}
				{tab === "Access Log" && <AccessLogTab />}
				{tab === "Blocked sites" && <BlockedSitesTab />}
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
