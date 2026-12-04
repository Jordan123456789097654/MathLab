// Admin: review store submissions. Approve an app to list it, or reject it with a reason.
// The server checks admin rights on every request. The code can be read before approving.
import { useEffect, useState } from "react";
import { api, timeAgo } from "../../lib/api.js";

function PackageView({ app, version }) {
	const [text, setText] = useState(null);
	const [err, setErr] = useState("");
	const [open, setOpen] = useState(false);

	async function load() {
		setOpen(true);
		try {
			const res = await fetch(`/api/store/apps/${encodeURIComponent(app.id)}/package/${encodeURIComponent(version)}`, { credentials: "same-origin" });
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not load the package.");
			setText(await res.text());
		} catch (e) {
			setErr(e.message);
		}
	}

	if (!open) {
		return <button className="os-adminOs-btn os-adminOs-btn-sm" onClick={load}>Read code v{version}</button>;
	}
	if (err) return <p className="os-adminOs-error">{err}</p>;
	if (text === null) return <p className="os-adminOs-loading">Loading code…</p>;
	// Shown as plain text only, never as HTML.
	let project = null;
		try {
			const parsed = JSON.parse(text);
			if (parsed && parsed.format === "mathlabos-app-2") project = parsed;
		} catch {}
		// Project packages are split into their files. Everything is shown as plain text, never as HTML.
		if (!project) return <pre className="os-adminStore-code">{text}</pre>;
		return (
			<div className="os-adminStore-files">
				{["html", "css", "js"].map((key) => (
					<div key={key}>
						<strong className="os-adminOs-muted">{key.toUpperCase()}</strong>
						<pre className="os-adminStore-code">{project[key] || "(empty)"}</pre>
					</div>
				))}
			</div>
		);
}

function SubmissionCard({ app, onChanged }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [rejecting, setRejecting] = useState(false);
	const [reason, setReason] = useState("");
	const latest = app.versions && app.versions.length ? app.versions[app.versions.length - 1] : null;
	const version = latest ? latest.version : app.version;
	const permissions = Object.entries(app.privacy || {}).filter(([, v]) => v).map(([k]) => k.replace(/^uses/, "").toLowerCase());

	async function approve() {
		setBusy(true);
		setError("");
		try {
			await api("POST", `/api/store/apps/${encodeURIComponent(app.id)}/approve`, {});
			onChanged();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	async function reject() {
		if (!reason.trim()) {
			setError("Give a reason so the developer knows what to fix.");
			return;
		}
		setBusy(true);
		setError("");
		try {
			await api("POST", `/api/store/apps/${encodeURIComponent(app.id)}/reject`, { reason: reason.trim() });
			onChanged();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<article className="os-adminStore-card">
			<header className="os-adminStore-head">
				<div>
					<h3>{app.name}</h3>
					<p className="os-adminOs-muted">by {app.developer} · {app.category} · version {version} · submitted {timeAgo(app.createdAt)}</p>
				</div>
				<span className="os-adminOs-badge os-adminOs-role-muted">pending review</span>
			</header>
			<p>{app.summary}</p>
			<p className="os-adminOs-muted">Asks for: {permissions.length ? permissions.join(", ") : "no special permissions"}</p>
			{latest && latest.changelog && <p className="os-adminOs-muted">Changelog: {latest.changelog}</p>}
			<PackageView app={app} version={version} />
			{error && <p className="os-adminOs-error">{error}</p>}
			{rejecting ? (
				<div className="os-adminOs-action">
					<textarea className="os-adminOs-textarea" rows={2} maxLength={500} placeholder="What must the developer fix?" value={reason} onChange={(e) => setReason(e.target.value)} />
					<div className="os-adminOs-row">
						<button className="os-adminOs-btn os-adminOs-btn-danger" disabled={busy} onClick={reject}>Reject app</button>
						<button className="os-adminOs-btn" onClick={() => setRejecting(false)}>Cancel</button>
					</div>
				</div>
			) : (
				<div className="os-adminOs-row">
					<button className="os-adminOs-btn" disabled={busy} onClick={approve}>Approve</button>
					<button className="os-adminOs-btn os-adminOs-btn-danger" disabled={busy} onClick={() => setRejecting(true)}>Reject…</button>
				</div>
			)}
		</article>
	);
}

export function StoreReviewTab() {
	const [apps, setApps] = useState(null);
	const [error, setError] = useState("");

	function load() {
		api("GET", "/api/store/submissions")
			.then((d) => setApps(d.apps || []))
			.catch((e) => setError(e.message));
	}

	useEffect(load, []);

	if (error) return <p className="os-adminOs-error">{error}</p>;
	if (!apps) return <p className="os-adminOs-loading">Loading submissions…</p>;
	if (!apps.length) return <p className="os-adminOs-empty">No apps are waiting for review.</p>;

	return (
		<div className="os-adminStore">
			<div className="os-adminOs-row">
				<strong>{apps.length} waiting for review</strong>
				<button className="os-adminOs-btn os-adminOs-btn-sm" onClick={load}>Refresh</button>
			</div>
			{apps.map((app) => (
				<SubmissionCard key={app.id} app={app} onChanged={load} />
			))}
		</div>
	);
}
