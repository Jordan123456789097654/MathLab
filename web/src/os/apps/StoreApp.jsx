// App Store: browse approved apps by category, search, see featured apps, read an app's details,
// and install, update, open or uninstall. Installs are saved in mathlabos-installed-v1 and show in the launcher.
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { useWindows } from "../windows/WindowManager.jsx";
import { Icon } from "../icons/OsIcon.jsx";
import "./storeApp.css";

const CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];
const INSTALLED_KEY = "mathlabos-installed-v1";
const ACCOUNT_KEY = "mathlabos-account-v1";

const PERMISSION_TEXT = {
	"files-pick": "Open files you choose",
	notifications: "Show notifications",
};

function readJson(key, fallback) {
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) : fallback;
	} catch {
		return fallback;
	}
}

function getInstalled() {
	return readJson(INSTALLED_KEY, {});
}

function setInstalled(map) {
	try {
		localStorage.setItem(INSTALLED_KEY, JSON.stringify(map));
	} catch {}
}

function viewerIsAdmin() {
	return readJson(ACCOUNT_KEY, {}).isAdmin === true;
}

function installApp(app) {
	const map = getInstalled();
	map[app.id] = { id: app.id, name: app.name, version: app.version, installedAt: Date.now() };
	setInstalled(map);
}

function uninstallApp(appId) {
	const map = getInstalled();
	delete map[appId];
	setInstalled(map);
	try {
		localStorage.removeItem("mathlabos-appdata-" + appId);
	} catch {}
}

// Status of an app for this device: not installed, installed, or an update is available.
function statusOf(app, installed) {
	const copy = installed[app.id];
	if (!copy) return "none";
	return copy.version === app.version ? "current" : "update";
}

function dateText(ts) {
	if (!ts) return "";
	return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function AppIcon({ icon, name, size = 56 }) {
	if (icon && (icon.startsWith("data:image/png;base64,") || icon.startsWith("data:image/jpeg;base64,"))) {
		return <img className="st-icon" src={icon} alt="" width={size} height={size} />;
	}
	return (
		<div className="st-icon st-icon--placeholder" style={{ width: size, height: size }} aria-hidden="true">
			{(name || "?").charAt(0).toUpperCase()}
		</div>
	);
}

// One app in a grid or row.
function AppCard({ app, installed, onOpen }) {
	const status = statusOf(app, installed);
	return (
		<button className="st-card" onClick={() => onOpen(app.id)} aria-label={"Details for " + app.name}>
			<AppIcon icon={app.icon} name={app.name} size={48} />
			<span className="st-card-body">
				<span className="st-card-name">{app.name}</span>
				<span className="st-card-dev">{app.developer}</span>
				<span className="st-card-summary">{app.summary}</span>
			</span>
			{status !== "none" && <span className="st-card-badge">{status === "update" ? "Update" : "Installed"}</span>}
		</button>
	);
}

function Row({ title, apps, installed, onOpen, onSeeAll }) {
	if (apps.length === 0) return null;
	return (
		<section className="st-section">
			<div className="st-section-head">
				<h2>{title}</h2>
				{onSeeAll && <button className="st-link" onClick={onSeeAll}>See all</button>}
			</div>
			<div className="st-row">
				{apps.map((app) => <AppCard key={app.id} app={app} installed={installed} onOpen={onOpen} />)}
			</div>
		</section>
	);
}

function Grid({ apps, installed, onOpen, empty }) {
	if (apps.length === 0) return <p className="st-empty">{empty}</p>;
	return (
		<div className="st-grid">
			{apps.map((app) => <AppCard key={app.id} app={app} installed={installed} onOpen={onOpen} />)}
		</div>
	);
}

// Full details for one app.
function Detail({ appId, installed, onChange, onBack, onOpenApp, onRemoveApp, onUpdateApp }) {
	const [app, setApp] = useState(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [confirmUninstall, setConfirmUninstall] = useState(false);
	const [removePromptOpen, setRemovePromptOpen] = useState(false);
	const [removeReason, setRemoveReason] = useState("");
	const isAdmin = viewerIsAdmin();

	useEffect(() => {
		let cancelled = false;
		setApp(null);
		setError("");
		setConfirmUninstall(false);
		setRemovePromptOpen(false);
		setRemoveReason("");
		api("GET", "/api/store/apps/" + encodeURIComponent(appId))
			.then((res) => !cancelled && setApp(res.app))
			.catch((err) => !cancelled && setError(err.message));
		return () => { cancelled = true; };
	}, [appId]);

	if (error) return <div className="st-page"><BackButton onBack={onBack} /><p className="st-error">{error}</p></div>;
	if (!app) return <div className="st-page"><BackButton onBack={onBack} /><p className="st-empty">Loading…</p></div>;

	const status = statusOf(app, installed);
	const latest = (app.versions || []).slice().reverse();
	const permissions = (app.privacy || {});
	const permList = [];
	if (permissions.usesFiles) permList.push(PERMISSION_TEXT["files-pick"]);
	if (permissions.usesNotifications) permList.push(PERMISSION_TEXT.notifications);

	async function adminAction(path, body) {
		setBusy(true);
		try {
			const res = await api("POST", "/api/store/apps/" + app.id + path, body);
			if (path === "/remove") {
				onRemoveApp?.(app.id);
				return;
			}
			setApp(res.app);
			if (res.app) onUpdateApp?.(res.app);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	function doInstall() {
		installApp(app);
		onChange();
	}

	function doUninstall() {
		uninstallApp(app.id);
		setConfirmUninstall(false);
		onChange();
	}

	return (
		<div className="st-page">
			<BackButton onBack={onBack} />
			<header className="st-hero">
				<AppIcon icon={app.icon} name={app.name} size={96} />
				<div className="st-hero-text">
					<h1>{app.name}</h1>
					<p className="st-dev">{app.developer} · {app.category}</p>
					<p className="st-summary">{app.summary}</p>
					<div className="st-actions">
						{status === "none" && <button className="st-btn st-btn--primary" onClick={doInstall}>Install</button>}
						{status === "update" && <button className="st-btn st-btn--primary" onClick={doInstall}>Update to {app.version}</button>}
						{status !== "none" && <button className="st-btn st-btn--primary" onClick={() => onOpenApp(app.id)}>Open</button>}
						{status !== "none" && !confirmUninstall && (
							<button className="st-btn" onClick={() => setConfirmUninstall(true)}>Uninstall</button>
						)}
						{status !== "none" && confirmUninstall && (
							<span className="st-confirm" style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
								<span className="st-muted">Uninstall {app.name} and delete its saved data?</span>
								<button className="st-btn st-btn--danger" onClick={doUninstall}>Confirm uninstall</button>
								<button className="st-btn" onClick={() => setConfirmUninstall(false)}>Cancel</button>
							</span>
						)}
					</div>
					{isAdmin && (
						<div className="st-actions st-admin">
							<button className="st-btn" disabled={busy} onClick={() => adminAction("/feature", { featured: !app.featured })}>
								{app.featured ? "Remove from featured" : "Feature this app"}
							</button>
							{!removePromptOpen ? (
								<button className="st-btn st-btn--danger" disabled={busy} onClick={() => { setRemoveReason(""); setRemovePromptOpen(true); }}>
									Remove from store
								</button>
							) : (
								<form
									className="st-confirm"
									style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
									onSubmit={(e) => {
										e.preventDefault();
										adminAction("/remove", { reason: removeReason.trim() });
									}}
								>
									<input
										type="text"
										value={removeReason}
										onChange={(e) => setRemoveReason(e.target.value)}
										placeholder="Reason for removal"
										aria-label={"Reason for removing " + app.name + " from the store"}
										autoFocus
										disabled={busy}
									/>
									<button type="submit" className="st-btn st-btn--danger" disabled={busy}>
										{busy ? "Removing…" : "Confirm remove"}
									</button>
									<button type="button" className="st-btn" disabled={busy} onClick={() => setRemovePromptOpen(false)}>
										Cancel
									</button>
								</form>
							)}
						</div>
					)}
				</div>
			</header>

			{app.screenshots && app.screenshots.length > 0 && (
				<div className="st-shots">
					{app.screenshots.map((src, i) => (
						<img key={i} src={src} alt={app.name + " screenshot " + (i + 1)} />
					))}
				</div>
			)}

			<section className="st-block">
				<h2>About this app</h2>
				<p className="st-description">{app.description}</p>
			</section>

			<section className="st-block">
				<h2>Permissions</h2>
				{permList.length === 0 ? (
					<p className="st-muted">This app asks for no special permissions.</p>
				) : (
					<ul className="st-list">{permList.map((p) => <li key={p}>{p}</li>)}</ul>
				)}
			</section>

			<section className="st-block">
				<h2>Versions</h2>
				<ul className="st-versions">
					{latest.map((v) => (
						<li key={v.version + v.createdAt}>
							<strong>{v.version}</strong>
							<span className="st-muted"> · {dateText(v.createdAt)}</span>
							{v.changelog && <p className="st-muted">{v.changelog}</p>}
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}

function BackButton({ onBack }) {
	return (
		<button className="st-back" onClick={onBack}>
			<Icon name="back" size={16} /> Back
		</button>
	);
}

export default function StoreApp() {
	const { openApp } = useWindows();
	const [apps, setApps] = useState(null);
	const [error, setError] = useState("");
	const [view, setView] = useState({ name: "home" }); // home | category | search | installed | detail
	const [previousView, setPreviousView] = useState({ name: "home" });
	const [query, setQuery] = useState("");
	const [installed, setInstalledState] = useState(() => getInstalled());

	useEffect(() => {
		api("GET", "/api/store/apps")
			.then((res) => setApps(res.apps || []))
			.catch((err) => setError(err.message));
	}, []);

	const installedApps = useMemo(() => {
		if (!apps) return [];
		return apps.filter((a) => installed[a.id]);
	}, [apps, installed]);

	function refreshInstalled() {
		setInstalledState(getInstalled());
	}

	function openDetail(id) {
		if (view.name !== "detail") setPreviousView(view);
		setView({ name: "detail", id });
	}

	function search(e) {
		e.preventDefault();
		setView({ name: "search" });
	}

	if (error) return <div className="st-root"><p className="st-error">Could not load the store: {error}</p></div>;
	if (!apps) return <div className="st-root"><p className="st-empty">Loading the store…</p></div>;

	const lower = query.trim().toLowerCase();
	const featured = apps.filter((a) => a.featured);
	const searchResults = lower
		? apps.filter((a) => a.name.toLowerCase().includes(lower) || (a.summary || "").toLowerCase().includes(lower) || (a.developer || "").toLowerCase().includes(lower))
		: [];
	const categoryApps = view.name === "category" ? apps.filter((a) => a.category === view.category) : [];

	return (
		<div className="st-root">
			<aside className="st-nav" aria-label="Store sections">
				<div className="st-brand">
					<span className="st-brand-icon"><Icon name="store" size={20} /></span>
					<span>Store</span>
				</div>
				<form className="st-search" onSubmit={search} role="search">
					<input
						type="search"
						value={query}
						onChange={(e) => { setQuery(e.target.value); setView({ name: "search" }); }}
						placeholder="Search apps"
						aria-label="Search apps"
					/>
				</form>
				<button className={"st-nav-item" + (view.name === "home" ? " is-active" : "")} onClick={() => setView({ name: "home" })}>Home</button>
				<button className={"st-nav-item" + (view.name === "installed" ? " is-active" : "")} onClick={() => { refreshInstalled(); setView({ name: "installed" }); }}>
					Installed <span className="st-count">{installedApps.length}</span>
				</button>
				<div className="st-nav-label">Categories</div>
				{CATEGORIES.map((c) => (
					<button
						key={c}
						className={"st-nav-item" + (view.name === "category" && view.category === c ? " is-active" : "")}
						onClick={() => setView({ name: "category", category: c })}
					>
						{c}
					</button>
				))}
			</aside>

			<main className="st-main">
				{view.name === "home" && (
					<>
						<Row title="Featured" apps={featured} installed={installed} onOpen={openDetail} />
						{CATEGORIES.map((c) => (
							<Row
								key={c}
								title={c}
								apps={apps.filter((a) => a.category === c).slice(0, 8)}
								installed={installed}
								onOpen={openDetail}
								onSeeAll={() => setView({ name: "category", category: c })}
							/>
						))}
						{apps.length === 0 && <p className="st-empty">No apps in the store yet.</p>}
					</>
				)}

				{view.name === "category" && (
					<section className="st-section">
						<h2>{view.category}</h2>
						<Grid apps={categoryApps} installed={installed} onOpen={openDetail} empty="No apps in this category yet." />
					</section>
				)}

				{view.name === "search" && (
					<section className="st-section">
						<h2>{lower ? "Results for “" + query.trim() + "”" : "Search"}</h2>
						{lower ? (
							<Grid apps={searchResults} installed={installed} onOpen={openDetail} empty="No apps match that search." />
						) : (
							<p className="st-empty">Type a name, a summary or a developer.</p>
						)}
					</section>
				)}

				{view.name === "installed" && (
					<section className="st-section">
						<h2>Installed on this device</h2>
						{installedApps.length === 0 && <p className="st-empty">You have not installed any apps yet.</p>}
						<ul className="st-installed">
							{installedApps.map((app) => (
								<li key={app.id}>
									<AppIcon icon={app.icon} name={app.name} size={40} />
									<button className="st-installed-name" onClick={() => openDetail(app.id)}>{app.name}</button>
									<span className="st-muted">{installed[app.id].version}</span>
									<button className="st-btn" onClick={() => openApp("store:" + app.id)}>Open</button>
								</li>
							))}
						</ul>
					</section>
				)}

				{view.name === "detail" && (
					<Detail
						appId={view.id}
						installed={installed}
						onChange={refreshInstalled}
						onBack={() => setView(previousView)}
						onOpenApp={(id) => openApp("store:" + id)}
						onRemoveApp={(id) => {
							setApps((prev) => (prev || []).filter((a) => a.id !== id));
							setView(previousView);
						}}
						onUpdateApp={(updated) => {
							setApps((prev) => (prev || []).map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
						}}
					/>
				)}
			</main>
		</div>
	);
}
