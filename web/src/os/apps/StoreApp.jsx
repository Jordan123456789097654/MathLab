import { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api.js";
import { useWindows } from "../windows/WindowManager.jsx";
import "./store.css";

const CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];

const INSTALLED_KEY = "mathlabos-installed-v1";

function getInstalled() {
	try {
		const raw = localStorage.getItem(INSTALLED_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch {
		return {};
	}
}

function setInstalled(map) {
	try {
		localStorage.setItem(INSTALLED_KEY, JSON.stringify(map));
	} catch {}
}

function isInstalled(appId, version) {
	const map = getInstalled();
	return map[appId]?.version === version;
}

function installApp(app, version) {
	const map = getInstalled();
	map[app.id] = { id: app.id, name: app.name, version, installedAt: Date.now() };
	setInstalled(map);
}

function uninstallApp(appId) {
	const map = getInstalled();
	delete map[appId];
	setInstalled(map);
}

// Render an app icon safely; falls back to a placeholder
function AppIcon({ icon, name, size = 44, className }) {
	if (icon && (icon.startsWith("data:image/png;base64,") || icon.startsWith("data:image/jpeg;base64,"))) {
		return (
			<img
				src={icon}
				alt=""
				width={size}
				height={size}
				className={className || "os-store-app-icon"}
				style={{ width: size, height: size }}
			/>
		);
	}
	return (
		<div
			className={className || "os-store-app-icon-placeholder"}
			style={{ width: size, height: size }}
			aria-hidden="true"
		>
			{(name || "?")[0].toUpperCase()}
		</div>
	);
}

// ---- Home page ----
function HomePage({ onSelectApp, onCategory }) {
	const [apps, setApps] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState(null);

	useEffect(() => {
		setLoading(true);
		api("GET", "/api/store/apps")
			.then((d) => {
				setApps(d.apps || []);
				setLoading(false);
			})
			.catch((e) => {
				setErr(e.message);
				setLoading(false);
			});
	}, []);

	if (loading) return <div className="os-store-no-results">Loading…</div>;
	if (err) return <div className="os-store-no-results os-store-error">{err}</div>;
	if (apps.length === 0) return <div className="os-store-no-results">No apps in the store yet.</div>;

	// Featured: pick up to 6 from each category or all
	const featured = apps.slice(0, 6);

	return (
		<div>
			<div className="os-store-category-section">
				<div className="os-store-section-header">
					<h2 className="os-store-section-title">Featured</h2>
				</div>
				<div className="os-store-featured-row">
					{featured.map((app) => (
						<button
							key={app.id}
							className="os-store-featured-card"
							onClick={() => onSelectApp(app.id)}
						>
							<AppIcon icon={app.icon} name={app.name} size={56} className="os-store-featured-icon" />
							<div className="os-store-featured-name">{app.name}</div>
							<div className="os-store-featured-summary">{app.summary}</div>
							<div className="os-store-featured-cat">{app.category}</div>
						</button>
					))}
				</div>
			</div>

			{CATEGORIES.map((cat) => {
				const catApps = apps.filter((a) => a.category === cat);
				if (catApps.length === 0) return null;
				return (
					<div className="os-store-category-section" key={cat}>
						<div className="os-store-section-header">
							<h2 className="os-store-section-title">{cat}</h2>
							<button className="os-store-see-all" onClick={() => onCategory(cat)}>
								See all
							</button>
						</div>
						<div className="os-store-app-row">
							{catApps.slice(0, 8).map((app) => (
								<button
									key={app.id}
									className="os-store-app-card"
									onClick={() => onSelectApp(app.id)}
								>
									<AppIcon icon={app.icon} name={app.name} size={44} />
									<div className="os-store-app-name">{app.name}</div>
									<div className="os-store-app-dev">{app.developer}</div>
								</button>
							))}
						</div>
					</div>
				);
			})}
		</div>
	);
}

// ---- Category page ----
function CategoryPage({ category, onSelectApp }) {
	const [apps, setApps] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState(null);

	useEffect(() => {
		setLoading(true);
		api("GET", `/api/store/apps?category=${encodeURIComponent(category)}`)
			.then((d) => {
				setApps(d.apps || []);
				setLoading(false);
			})
			.catch((e) => {
				setErr(e.message);
				setLoading(false);
			});
	}, [category]);

	if (loading) return <div className="os-store-no-results">Loading…</div>;
	if (err) return <div className="os-store-no-results os-store-error">{err}</div>;

	return (
		<div>
			<h2 className="os-store-section-title" style={{ marginBottom: 16 }}>{category}</h2>
			{apps.length === 0 ? (
				<div className="os-store-no-results">No apps in this category yet.</div>
			) : (
				<div className="os-store-search-results">
					{apps.map((app) => (
						<button
							key={app.id}
							className="os-store-app-card"
							onClick={() => onSelectApp(app.id)}
							style={{ width: "100%" }}
						>
							<AppIcon icon={app.icon} name={app.name} size={44} />
							<div className="os-store-app-name">{app.name}</div>
							<div className="os-store-app-dev">{app.developer}</div>
						</button>
					))}
				</div>
			)}
		</div>
	);
}

// ---- Search results page ----
function SearchPage({ query, onSelectApp }) {
	const [apps, setApps] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState(null);

	useEffect(() => {
		if (!query.trim()) {
			setApps([]);
			setLoading(false);
			return;
		}
		setLoading(true);
		api("GET", `/api/store/apps?q=${encodeURIComponent(query)}`)
			.then((d) => {
				setApps(d.apps || []);
				setLoading(false);
			})
			.catch((e) => {
				setErr(e.message);
				setLoading(false);
			});
	}, [query]);

	if (loading) return <div className="os-store-no-results">Searching…</div>;
	if (err) return <div className="os-store-no-results os-store-error">{err}</div>;

	return (
		<div>
			<h2 className="os-store-section-title" style={{ marginBottom: 16 }}>
				Results for "{query}"
			</h2>
			{apps.length === 0 ? (
				<div className="os-store-no-results">No results found.</div>
			) : (
				<div className="os-store-search-results">
					{apps.map((app) => (
						<button
							key={app.id}
							className="os-store-app-card"
							onClick={() => onSelectApp(app.id)}
							style={{ width: "100%" }}
						>
							<AppIcon icon={app.icon} name={app.name} size={44} />
							<div className="os-store-app-name">{app.name}</div>
							<div className="os-store-app-dev">{app.developer}</div>
						</button>
					))}
				</div>
			)}
		</div>
	);
}

// ---- App detail page ----
function DetailPage({ appId, onBack }) {
	const [app, setApp] = useState(null);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState(null);
	const [selectedVersion, setSelectedVersion] = useState(null);
	const [installed, setInstalled] = useState(false);
	// Uninstall confirmation state
	const [confirmUninstall, setConfirmUninstall] = useState(false);
	const [deleteData, setDeleteData] = useState(false);

	const { openApp } = useWindows();

	useEffect(() => {
		setLoading(true);
		api("GET", `/api/store/apps/${appId}`)
			.then((d) => {
				setApp(d.app);
				setSelectedVersion(d.app.version);
				setInstalled(isInstalled(d.app.id, d.app.version));
				setLoading(false);
			})
			.catch((e) => {
				setErr(e.message);
				setLoading(false);
			});
	}, [appId]);

	function handleInstall() {
		if (!app) return;
		installApp(app, selectedVersion);
		setInstalled(true);
	}

	function handleUninstallConfirm() {
		if (!app) return;
		uninstallApp(app.id);
		if (deleteData) {
			try { localStorage.removeItem("mathlabos-appdata-" + app.id); } catch {}
		}
		setInstalled(false);
		setConfirmUninstall(false);
		setDeleteData(false);
	}

	function handleOpen() {
		if (!app) return;
		openApp("store:" + app.id);
	}

	if (loading) return <div className="os-store-no-results">Loading…</div>;
	if (err) return <div className="os-store-no-results os-store-error">{err}</div>;
	if (!app) return null;

	const privacy = app.privacy || {};
	const privacyItems = [
		privacy.usesCamera && "Uses camera",
		privacy.usesMic && "Uses microphone",
		privacy.usesFiles && "Accesses files",
		privacy.usesNotifications && "Sends notifications",
	].filter(Boolean);

	const isCurrentVersionInstalled = isInstalled(app.id, selectedVersion);

	return (
		<div className="os-store-detail">
			<button className="os-store-back-btn" onClick={onBack}>
				← Back
			</button>
			<div className="os-store-detail-header">
				<AppIcon
					icon={app.icon}
					name={app.name}
					size={72}
					className="os-store-detail-icon"
				/>
				<div className="os-store-detail-meta">
					<div className="os-store-detail-name">{app.name}</div>
					<div className="os-store-detail-dev">{app.developer}</div>
					<div className="os-store-detail-cat">{app.category}</div>
				</div>
				{isCurrentVersionInstalled ? (
					<div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
						<button className="os-store-install-btn" onClick={handleOpen}>
							Open
						</button>
						{confirmUninstall ? (
							<div
								style={{
									background: "var(--surface-secondary, #f4f4f5)",
									border: "1px solid var(--border, #e0e0e0)",
									borderRadius: 8,
									padding: "10px 14px",
									fontSize: "0.85rem",
									display: "flex",
									flexDirection: "column",
									gap: 8,
									minWidth: 200,
								}}
							>
								<div style={{ fontWeight: 600 }}>Uninstall {app.name}?</div>
								<label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
									<input
										type="checkbox"
										checked={deleteData}
										onChange={(e) => setDeleteData(e.target.checked)}
									/>
									Also delete app data
								</label>
								<div style={{ display: "flex", gap: 6 }}>
									<button
										className="os-store-install-btn"
										style={{ background: "var(--danger, #e74c3c)", flex: 1 }}
										onClick={handleUninstallConfirm}
									>
										Uninstall
									</button>
									<button
										className="os-store-back-btn"
										style={{ padding: "6px 12px" }}
										onClick={() => { setConfirmUninstall(false); setDeleteData(false); }}
									>
										Cancel
									</button>
								</div>
							</div>
						) : (
							<button
								className="os-store-install-btn"
								style={{ background: "var(--surface-secondary, #f4f4f5)", color: "var(--text, #111)", border: "1px solid var(--border, #ccc)" }}
								onClick={() => { setConfirmUninstall(true); setDeleteData(false); }}
							>
								Uninstall
							</button>
						)}
					</div>
				) : (
					<button className="os-store-install-btn" onClick={handleInstall}>
						Install
					</button>
				)}
			</div>

			{app.screenshots && app.screenshots.length > 0 && (
				<div className="os-store-screenshots">
					{app.screenshots.map((src, i) => {
						if (!src.startsWith("data:image/")) return null;
						return (
							<img
								key={i}
								src={src}
								alt=""
								className="os-store-screenshot"
							/>
						);
					})}
				</div>
			)}

			<div className="os-store-detail-section">
				<div className="os-store-detail-section-title">About</div>
				<div className="os-store-detail-desc">{app.description}</div>
			</div>

			{app.versions && app.versions.length > 1 && (
				<div className="os-store-detail-section">
					<div className="os-store-detail-section-title">Version</div>
					<div className="os-store-version-picker">
						<select
							className="os-store-version-select"
							value={selectedVersion}
							onChange={(e) => setSelectedVersion(e.target.value)}
						>
							{[...app.versions].reverse().map((v) => (
								<option key={v.version} value={v.version}>
									{v.version}
								</option>
							))}
						</select>
						{selectedVersion !== app.version && (
							<span style={{ opacity: 0.55, fontSize: "0.8rem" }}>
								(older version)
							</span>
						)}
					</div>
				</div>
			)}

			{privacyItems.length > 0 && (
				<div className="os-store-detail-section">
					<div className="os-store-detail-section-title">Privacy</div>
					<ul className="os-store-privacy-list">
						{privacyItems.map((item) => (
							<li key={item} className="os-store-privacy-item">
								<span className="os-store-privacy-dot" />
								{item}
							</li>
						))}
					</ul>
				</div>
			)}
		</div>
	);
}

// ---- Submit form ----
function SubmitForm({ onBack }) {
	const [form, setForm] = useState({
		name: "",
		developer: "",
		category: "Productivity",
		summary: "",
		description: "",
		version: "",
		changelog: "",
		packageContent: "",
		usesCamera: false,
		usesMic: false,
		usesFiles: false,
		usesNotifications: false,
		icon: "",
	});
	const [submitting, setSubmitting] = useState(false);
	const [err, setErr] = useState(null);
	const [success, setSuccess] = useState(false);

	function set(key, value) {
		setForm((f) => ({ ...f, [key]: value }));
	}

	async function handleSubmit(e) {
		e.preventDefault();
		setErr(null);
		setSubmitting(true);
		try {
			await api("POST", "/api/store/apps", {
				name: form.name,
				developer: form.developer,
				category: form.category,
				summary: form.summary,
				description: form.description,
				version: form.version,
				changelog: form.changelog,
				packageContent: form.packageContent,
				icon: form.icon || "data:image/png;base64,iVBORw0KGgo=", // placeholder if none provided
				screenshots: [],
				privacy: {
					usesCamera: form.usesCamera,
					usesMic: form.usesMic,
					usesFiles: form.usesFiles,
					usesNotifications: form.usesNotifications,
				},
			});
			setSuccess(true);
		} catch (e) {
			setErr(e.message);
		} finally {
			setSubmitting(false);
		}
	}

	if (success) {
		return (
			<div className="os-store-submit">
				<button className="os-store-back-btn" onClick={onBack}>
					← Back
				</button>
				<div className="os-store-success">
					Your app has been submitted and is pending admin review.
				</div>
			</div>
		);
	}

	return (
		<div className="os-store-submit">
			<button className="os-store-back-btn" onClick={onBack}>
				← Back
			</button>
			<div className="os-store-form-title">Submit an app</div>
			<form onSubmit={handleSubmit}>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-name">App name</label>
					<input
						id="store-name"
						className="os-store-input"
						value={form.name}
						onChange={(e) => set("name", e.target.value)}
						maxLength={100}
						required
					/>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-dev">Developer name</label>
					<input
						id="store-dev"
						className="os-store-input"
						value={form.developer}
						onChange={(e) => set("developer", e.target.value)}
						maxLength={100}
						required
					/>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-cat">Category</label>
					<select
						id="store-cat"
						className="os-store-select"
						value={form.category}
						onChange={(e) => set("category", e.target.value)}
					>
						{["Productivity", "Developer tools", "Games", "Education"].map((c) => (
							<option key={c} value={c}>{c}</option>
						))}
					</select>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-ver">Version</label>
					<input
						id="store-ver"
						className="os-store-input"
						value={form.version}
						onChange={(e) => set("version", e.target.value)}
						maxLength={40}
						placeholder="1.0.0"
						required
					/>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-summary">Short summary</label>
					<input
						id="store-summary"
						className="os-store-input"
						value={form.summary}
						onChange={(e) => set("summary", e.target.value)}
						maxLength={200}
						required
					/>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-desc">Description</label>
					<textarea
						id="store-desc"
						className="os-store-textarea"
						value={form.description}
						onChange={(e) => set("description", e.target.value)}
						maxLength={4000}
						rows={5}
						required
					/>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-pkg">
						Package JSON (manifest + code)
					</label>
					<textarea
						id="store-pkg"
						className="os-store-textarea"
						value={form.packageContent}
						onChange={(e) => set("packageContent", e.target.value)}
						rows={8}
						placeholder={'{"name":"My App","version":"1.0.0","permissions":[],"source":"..."}'}
						required
					/>
					<div className="os-store-hint">Max 512 KB. No fetch, eval, localStorage, or import() calls.</div>
				</div>
				<div className="os-store-field">
					<label className="os-store-label" htmlFor="store-changelog">Changelog</label>
					<input
						id="store-changelog"
						className="os-store-input"
						value={form.changelog}
						onChange={(e) => set("changelog", e.target.value)}
						maxLength={500}
					/>
				</div>
				<div className="os-store-field">
					<div className="os-store-label">Permissions requested</div>
					{[
						["usesCamera", "Camera"],
						["usesMic", "Microphone"],
						["usesFiles", "File access"],
						["usesNotifications", "Notifications"],
					].map(([key, label]) => (
						<label key={key} className="os-store-checkbox-row">
							<input
								type="checkbox"
								checked={form[key]}
								onChange={(e) => set(key, e.target.checked)}
							/>
							{label}
						</label>
					))}
				</div>
				{err && <div className="os-store-error">{err}</div>}
				<button
					type="submit"
					className="os-store-submit-btn"
					disabled={submitting}
				>
					{submitting ? "Submitting…" : "Submit for review"}
				</button>
			</form>
		</div>
	);
}

// ---- Root component ----
export default function StoreApp({ windowId, props }) {
	const [view, setView] = useState("home"); // "home" | "category" | "detail" | "search" | "submit"
	const [selectedAppId, setSelectedAppId] = useState(null);
	const [selectedCategory, setSelectedCategory] = useState(null);
	const [searchQuery, setSearchQuery] = useState("");
	const [searchInput, setSearchInput] = useState("");

	function goHome() {
		setView("home");
		setSelectedAppId(null);
		setSelectedCategory(null);
		setSearchQuery("");
		setSearchInput("");
	}

	function goApp(id) {
		setSelectedAppId(id);
		setView("detail");
	}

	function goCategory(cat) {
		setSelectedCategory(cat);
		setView("category");
	}

	function handleSearch(e) {
		e.preventDefault();
		if (!searchInput.trim()) return;
		setSearchQuery(searchInput.trim());
		setView("search");
	}

	return (
		<div className="os-store">
			<div className="os-store-topbar">
				<span className="os-store-title">App Store</span>
				<form onSubmit={handleSearch} style={{ display: "flex", gap: 6 }}>
					<input
						className="os-store-search"
						type="search"
						placeholder="Search apps…"
						value={searchInput}
						onChange={(e) => setSearchInput(e.target.value)}
						aria-label="Search apps"
					/>
				</form>
				<button
					className={`os-store-nav-btn${view === "home" ? " active" : ""}`}
					onClick={goHome}
				>
					Home
				</button>
				<button
					className={`os-store-nav-btn${view === "submit" ? " active" : ""}`}
					onClick={() => setView("submit")}
				>
					Submit App
				</button>
			</div>

			<div className="os-store-body">
				{view === "home" && (
					<HomePage onSelectApp={goApp} onCategory={goCategory} />
				)}
				{view === "category" && selectedCategory && (
					<CategoryPage
						category={selectedCategory}
						onSelectApp={goApp}
					/>
				)}
				{view === "search" && (
					<SearchPage query={searchQuery} onSelectApp={goApp} />
				)}
				{view === "detail" && selectedAppId && (
					<DetailPage appId={selectedAppId} onBack={() => setView("home")} />
				)}
				{view === "submit" && (
					<SubmitForm onBack={goHome} />
				)}
			</div>
		</div>
	);
}
