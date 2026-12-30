// App launcher: search, quick calculator, keyboard navigation, recently used row, and app grid.

import { useEffect, useRef, useState } from "react";
import { visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import { isComingSoon } from "../apps/comingSoon.js";
import { isKilled } from "../apps/killed.js";
import { GROUPS as SETTINGS_SECTIONS } from "../apps/settingsGroups.js";

const RECENT_KEY = "mathlabos-recent-apps";
const VISIBILITY_KEY = "mathlabos-app-visibility-v1";
const MAX_RECENT = 5;
const COMMANDS = [
	{ id: "overview", label: "Show window overview", keywords: "windows desks switch" },
	{ id: "lock", label: "Lock screen", keywords: "session secure" },
];

function getHiddenAppIds() {
	try {
		const raw = JSON.parse(localStorage.getItem(VISIBILITY_KEY) ?? "{}");
		if (!raw || typeof raw !== "object") return new Set();
		return new Set(Object.entries(raw).filter(([, v]) => v === false).map(([k]) => k));
	} catch {
		return new Set();
	}
}

function evalQuickCalc(query) {
	const trimmed = query.trim();
	if (!trimmed.startsWith("=")) return null;
	const expr = trimmed.slice(1).trim();
	if (!expr || !/^[0-9+\-*/().%\s^]+$/.test(expr)) return null;
	try {
		const normalized = expr.replace(/\^/g, "**");
		// Safe arithmetic-only evaluation after strict character whitelist.
		const result = Function(`"use strict"; return (${normalized});`)();
		if (typeof result === "number" && Number.isFinite(result)) {
			return String(Math.round(result * 1e10) / 1e10);
		}
	} catch {}
	return null;
}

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

function AppButton({ app, onOpen, small = false, selected = false }) {
	const isWord = app.icon && /^[a-zA-Z][a-zA-Z0-9]*$/.test(app.icon);
	const killed = isKilled(app.id);
	const locked = killed || isComingSoon(app.id);
	return (
		<button
			data-app-id={app.id}
			className={
				"os-launcher-app" +
				(small ? " os-launcher-app-small" : "") +
				(locked ? " os-launcher-app-locked" : "") +
				(selected ? " os-launcher-app-selected" : "")
			}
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

export default function Launcher({ openApp, onClose, betaUnlocked, onCommand }) {
	const [query, setQuery] = useState("");
	const [recent, setRecent] = useState(() => loadRecent());
	const [hiddenIds, setHiddenIds] = useState(() => getHiddenAppIds());
	const [selectedIdx, setSelectedIdx] = useState(-1);
	const inputRef = useRef(null);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	useEffect(() => {
		function syncVisibility() {
			setHiddenIds(getHiddenAppIds());
		}
		window.addEventListener("mathlabos-app-visibility", syncVisibility);
		window.addEventListener("storage", syncVisibility);
		return () => {
			window.removeEventListener("mathlabos-app-visibility", syncVisibility);
			window.removeEventListener("storage", syncVisibility);
		};
	}, []);

	useEffect(() => {
		function onKey(e) {
			if (e.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	const isBeta = betaUnlocked ?? (window.__mathlabBetaUnlocked === true);
	const allVisible = visibleApps().filter(a => !hiddenIds.has(a.id) && (!a.betaOnly || isBeta));
	const launcherApps = allVisible.filter(a => a.launcher);
	const q = query.trim().toLowerCase();
	const calcResult = evalQuickCalc(query);

	const filtered = q
		? launcherApps.filter(a => a.title.toLowerCase().includes(q))
		: launcherApps;

	// Settings sections that match the search, so the launcher can open a section directly.
	const settingMatches = q
		? SETTINGS_SECTIONS.filter(s => (s.label + " " + s.keywords).toLowerCase().includes(q))
		: [];
	const commandMatches = q ? COMMANDS.filter((c) => (c.label + " " + c.keywords).toLowerCase().includes(q)) : [];

	const recentApps = recent
		.map(id => allVisible.find(a => a.id === id))
		.filter(Boolean);

	// Combined navigable targets when searching or arrowing through results.
	const navTargets = [
		...filtered
			.filter(a => !isKilled(a.id) && !isComingSoon(a.id))
			.map(a => ({ type: "app", id: a.id })),
		...settingMatches.map(s => ({ type: "setting", id: s.id })),
		...commandMatches.map(c => ({ type: "command", id: c.id })),
	];

	useEffect(() => {
		setSelectedIdx(q && navTargets.length > 0 ? 0 : -1);
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [query]);

	function handleOpen(id) {
		saveRecent(id);
		setRecent(loadRecent());
		openApp(id);
	}

	function activateTarget(target) {
		if (!target) return;
		if (target.type === "app") {
			handleOpen(target.id);
		} else if (target.type === "command") {
			onCommand?.(target.id);
			onClose?.();
		} else {
			openApp("settings", { section: target.id });
			onClose?.();
		}
	}

	function onSearchKeyDown(e) {
		if (e.key === "ArrowDown") {
			if (navTargets.length === 0) return;
			e.preventDefault();
			setSelectedIdx(i => (i + 1) % navTargets.length);
		} else if (e.key === "ArrowUp") {
			if (navTargets.length === 0) return;
			e.preventDefault();
			setSelectedIdx(i => (i <= 0 ? navTargets.length - 1 : i - 1));
		} else if (e.key === "Enter") {
			if (navTargets.length === 0) return;
			e.preventDefault();
			const idx = selectedIdx >= 0 && selectedIdx < navTargets.length ? selectedIdx : 0;
			activateTarget(navTargets[idx]);
		}
	}

	const activeTarget = selectedIdx >= 0 ? navTargets[selectedIdx] : null;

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
						placeholder="Search apps, settings, commands, or = 2+2…"
						value={query}
						onChange={e => setQuery(e.target.value)}
						onKeyDown={onSearchKeyDown}
						autoComplete="off"
						spellCheck={false}
					/>
					{query && (
						<button className="os-launcher-clear" onClick={() => setQuery("")} aria-label="Clear search">
							<Icon name="close" size={16} />
						</button>
					)}
				</div>

				{calcResult !== null && (
					<div className="os-launcher-calc" role="status" aria-label="Quick calculation">
						<span className="os-launcher-calc-label">Calculator</span>
						<span className="os-launcher-calc-val">= {calcResult}</span>
					</div>
				)}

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

				{(filtered.length > 0 || (settingMatches.length === 0 && commandMatches.length === 0 && calcResult === null)) && (
					<section className="os-launcher-section">
						{!q && <h3 className="os-launcher-section-title">All apps</h3>}
						{filtered.length === 0 ? (
							<p className="os-launcher-empty">No apps match "{query}"</p>
						) : (
							<div className="os-launcher-grid">
								{filtered.map(app => (
									<AppButton
										key={app.id}
										app={app}
										onOpen={handleOpen}
										selected={activeTarget?.type === "app" && activeTarget.id === app.id}
									/>
								))}
							</div>
						)}
					</section>
				)}

				{settingMatches.length > 0 && (
					<section className="os-launcher-section">
						<h3 className="os-launcher-section-title">Settings</h3>
						<div className="os-launcher-settings-list">
							{settingMatches.map(s => (
								<button
									key={s.id}
									className={
										"os-launcher-setting" +
										(activeTarget?.type === "setting" && activeTarget.id === s.id ? " active" : "")
									}
									onClick={() => { openApp("settings", { section: s.id }); onClose?.(); }}
								>
									{s.label}
								</button>
							))}
						</div>
					</section>
				)}
				{commandMatches.length > 0 && <section className="os-launcher-section">
					<h3 className="os-launcher-section-title">Commands</h3>
					<div className="os-launcher-settings-list">{commandMatches.map((c) => <button key={c.id}
						className={"os-launcher-setting" + (activeTarget?.type === "command" && activeTarget.id === c.id ? " active" : "")}
						onClick={() => activateTarget({ type: "command", id: c.id })}>{c.label}</button>)}</div>
				</section>}
			</div>
		</div>
	);
}
