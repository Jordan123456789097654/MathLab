// App launcher: search, recently used row, and 5-per-row app grid.

import { useEffect, useRef, useState } from "react";
import { APPS, visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import { isComingSoon } from "../apps/comingSoon.js";
import { isKilled } from "../apps/killed.js";
import { GROUPS as SETTINGS_SECTIONS } from "../apps/SettingsApp.jsx";

const RECENT_KEY = "mathlabos-recent-apps";
const MAX_RECENT = 5;

function loadRecent() {
	try {
		const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
		return Array.isArray(r) ? r.filter(id => typeof id === "string") : [];
	} catch { return []; }
}

function saveRecent(id) {
	try {
		const prev = loadRecent().filter(x => x !== id);
		const next = [id, ...prev].slice(0, MAX_RECENT);
		localStorage.setItem(RECENT_KEY, JSON.stringify(next));
	} catch {}
}

function AppButton({ app, onOpen, small = false }) {
	const isWord = app.icon && /^[a-zA-Z][a-zA-Z0-9]*$/.test(app.icon);
	const killed = isKilled(app.id);
	const locked = killed || isComingSoon(app.id);
	return (
		<button
			className={"os-launcher-app" + (small ? " os-launcher-app-small" : "") + (locked ? " os-launcher-app-locked" : "")}
			onClick={() => { if (!locked) onOpen(app.id); }}
			title={killed ? app.title + " (closed by an administrator)" : locked ? app.title + " (coming soon)" : app.title}
			aria-disabled={locked || undefined}
		>
			{locked && <span className="os-coming-soon-badge">{killed ? "UNAVAILABLE" : "COMING SOON"}</span>}
			<span className="os-launcher-app-icon">
				{isWord
					? <Icon name={app.icon} size={small ? 24 : 36} />
					: <span className="os-icon-emoji" aria-hidden="true">{app.icon}</span>}
			</span>
			<span className="os-launcher-app-label">{app.title}</span>
		</button>
	);
}

export default function Launcher({ openApp, onClose }) {
	const [query, setQuery] = useState("");
	const [recent, setRecent] = useState(() => loadRecent());
	const inputRef = useRef(null);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	useEffect(() => {
		function onKey(e) {
			if (e.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const launcherApps = visibleApps().filter(a => a.launcher);
	const q = query.trim().toLowerCase();
	const filtered = q
		? launcherApps.filter(a => a.title.toLowerCase().includes(q))
		: launcherApps;

	// Settings sections that match the search, so the launcher can open a section directly.
	const settingMatches = q
		? SETTINGS_SECTIONS.filter(s => (s.label + " " + s.keywords).toLowerCase().includes(q))
		: [];

	const recentApps = recent
		.map(id => visibleApps().find(a => a.id === id))
		.filter(Boolean);

	function handleOpen(id) {
		saveRecent(id);
		setRecent(loadRecent());
		openApp(id);
	}

	return (
		<div className="os-launcher" role="dialog" aria-label="App launcher">
			<div className="os-launcher-backdrop" onClick={onClose} />
			<div className="os-launcher-panel">
				<div className="os-launcher-search-row">
					<Icon name="search" size={18} />
					<input
						ref={inputRef}
						type="text"
						className="os-launcher-search"
						placeholder="Search apps…"
						value={query}
						onChange={e => setQuery(e.target.value)}
						autoComplete="off"
						spellCheck={false}
					/>
					{query && (
						<button className="os-launcher-clear" onClick={() => setQuery("")} aria-label="Clear search">
							<Icon name="close" size={16} />
						</button>
					)}
				</div>

				{!q && recentApps.length > 0 && (
					<section className="os-launcher-section">
						<h3 className="os-launcher-section-title">Continue where you left off</h3>
						<div className="os-launcher-recent-row">
							{recentApps.map(app => (
								<AppButton key={app.id} app={app} onOpen={handleOpen} small />
							))}
						</div>
					</section>
				)}

				<section className="os-launcher-section">
					{!q && <h3 className="os-launcher-section-title">All apps</h3>}
					{filtered.length === 0 ? (
						<p className="os-launcher-empty">No apps match "{query}"</p>
					) : (
						<div className="os-launcher-grid">
							{filtered.map(app => (
								<AppButton key={app.id} app={app} onOpen={handleOpen} />
							))}
						</div>
					)}
				</section>

				{settingMatches.length > 0 && (
					<section className="os-launcher-section">
						<h3 className="os-launcher-section-title">Settings</h3>
						<div className="os-launcher-settings-list">
							{settingMatches.map(s => (
								<button
									key={s.id}
									className="os-launcher-setting"
									onClick={() => { openApp("settings", { section: s.id }); onClose?.(); }}
								>
									{s.label}
								</button>
							))}
						</div>
					</section>
				)}
			</div>
		</div>
	);
}
