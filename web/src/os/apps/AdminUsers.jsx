// Admin: every account, with status, role, sessions and storage, and actions on one account at a time.
// Every action needs a reason. The server checks admin rights and writes each action to the access log.
import { useEffect, useMemo, useState } from "react";
import { api, timeAgo } from "../../lib/api.js";

const FILTERS = [
	["all", "All"],
	["admin", "Admins"],
	["moderator", "Moderators"],
	["suspended", "Suspended"],
	["banned", "Banned"],
	["muted", "Muted or banned"],
];

function formatBytes(n) {
	if (!n) return "0 B";
	const units = ["B", "KB", "MB", "GB", "TB"];
	let i = 0;
	let v = n;
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return (i === 0 ? v : v.toFixed(1)) + " " + units[i];
}

function dateText(ts) {
	return ts ? new Date(ts).toLocaleDateString() : "never";
}

function Avatar({ name }) {
	return <span className="os-adminOs-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>;
}

function RoleBadge({ role }) {
	return <span className={"os-adminOs-badge os-adminOs-role-" + role}>{role}</span>;
}

// One action with its own reason box. Used for every button in the detail panel.
function ActionForm({ label, danger, needsTypedName, name, onRun, busy }) {
	const [open, setOpen] = useState(false);
	const [reason, setReason] = useState("");
	const [typed, setTyped] = useState("");
	const ready = reason.trim().length > 0 && reason.length <= 300 && (!needsTypedName || typed === name);
	if (!open) {
		return (
			<button className={"os-adminOs-btn" + (danger ? " os-adminOs-btn-danger" : "")} onClick={() => setOpen(true)} disabled={busy}>
				{label}
			</button>
		);
	}
	return (
		<div className="os-adminOs-action">
			<strong>{label}</strong>
			<textarea
				className="os-adminOs-textarea"
				rows={2}
				maxLength={300}
				placeholder="Reason (required, shown in the access log and to the user)"
				value={reason}
				onChange={(e) => setReason(e.target.value)}
			/>
			{needsTypedName && (
				<input className="os-adminOs-input" placeholder={`Type ${name} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} />
			)}
			<div className="os-adminOs-row">
				<button
					className={"os-adminOs-btn" + (danger ? " os-adminOs-btn-danger" : "")}
					disabled={!ready || busy}
					onClick={() => onRun(reason.trim()).then(() => setOpen(false)).catch(() => {})}
				>
					Confirm
				</button>
				<button className="os-adminOs-btn" onClick={() => setOpen(false)}>Cancel</button>
			</div>
		</div>
	);
}

function Detail({ user, onChanged, onClose, setNotice }) {
	const [busy, setBusy] = useState(false);
	const [temp, setTemp] = useState("");
	const [error, setError] = useState("");
	const isAdmin = user.role === "admin";

	async function run(action, reason, extra = {}) {
		setBusy(true);
		setError("");
		try {
			const r = await api("POST", `/api/admin/os/users/${encodeURIComponent(user.username)}/action`, { action, reason, ...extra });
			if (r.temporaryPassword) setTemp(r.temporaryPassword);
			setNotice(`Done: ${action} for ${user.username}.`);
			if (action === "delete") onClose();
			else onChanged();
		} catch (e) {
			setError(e.message);
			throw e;
		} finally {
			setBusy(false);
		}
	}

	async function openAccount(reason) {
		setBusy(true);
		setError("");
		try {
			const r = await api("POST", `/api/admin/os/users/${encodeURIComponent(user.username)}/open`, { reason });
			setNotice(`Opened ${user.username}'s files: ${(r.files || []).length} listed. Contents are never shown.`);
		} catch (e) {
			setError(e.message);
			throw e;
		} finally {
			setBusy(false);
		}
	}

	async function setLimit(reason) {
		const gb = window.prompt(`Storage limit for ${user.username} in GB (empty to remove the limit):`, "");
		if (gb === null) throw new Error("cancelled");
		const bytes = gb.trim() === "" ? null : Math.round(Number(gb) * 1024 * 1024 * 1024);
		if (bytes !== null && (!Number.isFinite(bytes) || bytes <= 0)) {
			setError("Enter a positive number of GB.");
			throw new Error("bad limit");
		}
		setBusy(true);
		try {
			await api("PUT", `/api/admin/os/users/${encodeURIComponent(user.username)}/limit`, { bytes, reason });
			setNotice(`Storage limit updated for ${user.username}.`);
			onChanged();
		} finally {
			setBusy(false);
		}
	}

	return (
		<aside className="os-adminOs-detail">
			<div className="os-adminOs-row">
				<Avatar name={user.username} />
				<div>
					<h3>{user.username}</h3>
					<RoleBadge role={user.role} />
					{user.banned && <span className="os-adminOs-badge os-adminOs-role-suspended">banned</span>}
					{user.suspended && <span className="os-adminOs-badge os-adminOs-role-suspended">suspended</span>}
					{user.chatBanned && <span className="os-adminOs-badge os-adminOs-role-suspended">banned from chat</span>}
					{user.chatMuted && <span className="os-adminOs-badge os-adminOs-role-muted">muted</span>}
				</div>
				<button className="os-adminOs-btn os-adminOs-btn-sm" onClick={onClose}>Close</button>
			</div>

			<dl className="os-adminOs-facts">
				<dt>Joined</dt><dd>{dateText(user.createdAt)}</dd>
				<dt>Last sign-in</dt><dd>{user.lastSignInAt ? timeAgo(user.lastSignInAt) : "never"}</dd>
				<dt>Active sessions</dt><dd>{user.sessions}</dd>
				<dt>Storage used</dt><dd>{formatBytes(user.storageBytes)}</dd>
				<dt>Storage limit</dt><dd>{user.storageLimit ? formatBytes(user.storageLimit) : "shared pool"}</dd>
			</dl>

			{error && <p className="os-adminOs-error">{error}</p>}
			{temp && (
				<p className="os-adminOs-notice">
					Temporary password (shown once, give it to the user privately): <code>{temp}</code>
				</p>
			)}

			<div className="os-adminOs-actions">
				<ActionForm label="Open account (read-only)" name={user.username} busy={busy} onRun={openAccount} />
				<ActionForm label="Set storage limit" name={user.username} busy={busy} onRun={setLimit} />
				{!isAdmin && (
					<>
						<ActionForm label="Reset password" name={user.username} busy={busy} onRun={(reason) => run("reset-password", reason)} />
						<ActionForm label="Sign out everywhere" name={user.username} busy={busy} onRun={(reason) => run("sign-out", reason)} />
						{user.banned ? (
							<ActionForm label="Unban" name={user.username} busy={busy} onRun={(reason) => run("unban", reason)} />
						) : (
							<ActionForm label="Ban account" danger name={user.username} busy={busy} onRun={(reason) => run("ban", reason)} />
						)}
						{user.suspended ? (
							<ActionForm label="Unsuspend" name={user.username} busy={busy} onRun={(reason) => run("unsuspend", reason)} />
						) : (
							<ActionForm label="Suspend" danger name={user.username} busy={busy} onRun={(reason) => run("suspend", reason)} />
						)}
						{user.role === "moderator" ? (
							<ActionForm label="Remove moderator" name={user.username} busy={busy} onRun={(reason) => run("remove-mod", reason)} />
						) : (
							<ActionForm label="Make moderator" name={user.username} busy={busy} onRun={(reason) => run("make-mod", reason)} />
						)}
						<ActionForm label="Delete account" danger needsTypedName name={user.username} busy={busy} onRun={(reason) => run("delete", reason)} />
					</>
				)}
				{isAdmin && <p className="os-adminOs-muted">Administrator accounts cannot be changed from here.</p>}
			</div>
		</aside>
	);
}

export function UsersTab() {
	const [users, setUsers] = useState(null);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const [selected, setSelected] = useState(null);
	const [deleting, setDeleting] = useState(null);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");

	function load() {
		api("GET", "/api/admin/os/users")
			.then((d) => setUsers(d.users || []))
			.catch((e) => setError(e.message));
	}

	async function handleQuickDelete(e, username) {
		e.stopPropagation();
		setDeleting(username);
		setError("");
		try {
			await api("DELETE", `/api/admin/users/${encodeURIComponent(username)}`);
			if (selected === username) setSelected(null);
			setNotice(`Deleted ${username}.`);
			load();
		} catch (err) {
			setNotice("");
			setError(err.message);
		} finally {
			setDeleting(null);
		}
	}

	useEffect(load, []);

	const shown = useMemo(() => {
		if (!users) return [];
		const q = query.trim().toLowerCase();
		return users.filter((u) => {
			if (q && !u.username.includes(q)) return false;
			if (filter === "admin") return u.role === "admin";
			if (filter === "moderator") return u.role === "moderator";
			if (filter === "suspended") return u.suspended;
			if (filter === "banned") return u.banned;
			if (filter === "muted") return u.chatMuted || u.chatBanned;
			return true;
		});
	}, [users, query, filter]);

	const current = selected && users ? users.find((u) => u.username === selected) : null;

	if (error) return <p className="os-adminOs-error">{error}</p>;
	if (!users) return <p className="os-adminOs-loading">Loading accounts…</p>;

	return (
		<div className="os-adminOs-users">
			<div className="os-adminOs-toolbar">
				<input className="os-adminOs-input" placeholder="Search usernames" value={query} onChange={(e) => setQuery(e.target.value)} />
				<div className="os-adminOs-chips">
					{FILTERS.map(([key, label]) => (
						<button key={key} className={"os-adminOs-chip" + (filter === key ? " active" : "")} onClick={() => setFilter(key)}>
							{label}
						</button>
					))}
				</div>
				<span className="os-adminOs-muted">{shown.length} of {users.length} accounts</span>
				<button className="os-adminOs-btn os-adminOs-btn-sm" onClick={load}>Refresh</button>
			</div>

			{notice && <p className="os-adminOs-notice">{notice}</p>}

			<div className="os-adminOs-split">
				<div className="os-adminOs-list">
					{shown.length === 0 && <p className="os-adminOs-empty">No accounts match.</p>}
					{shown.length > 0 && (
						<table className="os-adminOs-table">
							<thead>
								<tr>
									<th>Username</th>
									<th>Role</th>
									<th>Status</th>
									<th>Joined</th>
									<th>Last sign-in</th>
									<th>Sessions</th>
									<th>Storage</th>
									<th></th>
								</tr>
							</thead>
							<tbody>
								{shown.map((u) => (
									<tr key={u.username} className={selected === u.username ? "selected" : ""} onClick={() => setSelected(u.username)}>
										<td><Avatar name={u.username} /> {u.username}</td>
										<td><RoleBadge role={u.role} /></td>
										<td>{u.banned ? "Banned" : u.suspended ? "Suspended" : "Active"}</td>
										<td>{dateText(u.createdAt)}</td>
										<td>{u.lastSignInAt ? timeAgo(u.lastSignInAt) : "never"}</td>
										<td>{u.sessions}</td>
										<td>{formatBytes(u.storageBytes)}{u.storageLimit ? " / " + formatBytes(u.storageLimit) : ""}</td>
										<td>
											{u.role !== "admin" && (
												<button
													type="button"
													className="os-adminOs-btn os-adminOs-btn-sm os-adminOs-btn-danger"
													disabled={deleting === u.username}
													onClick={(e) => handleQuickDelete(e, u.username)}
												>
													{deleting === u.username ? "Deleting…" : "Delete"}
												</button>
											)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
				</div>
				{current && (
					<Detail
						user={current}
						setNotice={setNotice}
						onChanged={() => {
							load();
						}}
						onClose={() => {
							setSelected(null);
							load();
						}}
					/>
				)}
			</div>
		</div>
	);
}
