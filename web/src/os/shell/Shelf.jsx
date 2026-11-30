// Shelf (taskbar): launcher button, pinned + open apps, tray.
// Setting: autoHide stored in mathlabos-shell-v1.

import { useEffect, useRef, useState } from "react";
import { APPS, visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import { useWindows } from "../windows/WindowManager.jsx";
import Tray from "./Tray.jsx";

const SHELL_KEY = "mathlabos-shell-v1";

function loadShellPref(key, fallback) {
	try {
		const all = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}");
		return key in all ? all[key] : fallback;
	} catch { return fallback; }
}
function saveShellPref(key, value) {
	try {
		const all = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}");
		all[key] = value;
		localStorage.setItem(SHELL_KEY, JSON.stringify(all));
	} catch {}
}

function ShelfApp({ app, isOpen, isActive, onOpen, onContextMenu }) {
	const isWord = app.icon && /^[a-zA-Z][a-zA-Z0-9]*$/.test(app.icon);
	return (
		<button
			className={"os-shelf-app" + (isOpen ? " os-shelf-app-open" : "") + (isActive ? " os-shelf-app-active" : "")}
			onClick={onOpen}
			onContextMenu={onContextMenu}
			title={app.title}
			aria-label={app.title}
		>
			<span className="os-shelf-app-icon">
				{isWord
					? <Icon name={app.icon} size={22} />
					: <span className="os-icon-emoji" aria-hidden="true">{app.icon}</span>}
			</span>
			{isOpen && <span className="os-shelf-app-dot" aria-hidden="true" />}
		</button>
	);
}

export default function Shelf({
	launcherOpen,
	onToggleLauncher,
	onToggleOverview,
	wallpaper,
	onChangeWallpaper,
}) {
	const { windows, openApp, focusWindow, minimizeWindow, restoreWindow } = useWindows();
	const [autoHide, setAutoHide] = useState(() => loadShellPref("autoHide", false));
	const [revealed, setRevealed] = useState(true);
	const shelfRef = useRef(null);
	const hideTimerRef = useRef(null);

	function handleAutoHideChange(v) {
		setAutoHide(v);
		saveShellPref("autoHide", v);
	}

	// Auto-hide: reveal when mouse enters bottom 8 px; hide 2 s after pointer leaves shelf.
	useEffect(() => {
		if (!autoHide) {
			if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null; }
			setRevealed(true);
			return;
		}
		setRevealed(false);

		function clearHideTimer() {
			if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null; }
		}

		function onWindowMove(e) {
			if (e.clientY > window.innerHeight - 8) {
				clearHideTimer();
				setRevealed(true);
			}
		}

		const el = shelfRef.current;

		function onShelfEnter() {
			clearHideTimer();
		}

		function onShelfLeave() {
			clearHideTimer();
			hideTimerRef.current = setTimeout(() => setRevealed(false), 2000);
		}

		window.addEventListener("mousemove", onWindowMove);
		if (el) {
			el.addEventListener("mouseenter", onShelfEnter);
			el.addEventListener("mouseleave", onShelfLeave);
		}

		return () => {
			clearHideTimer();
			window.removeEventListener("mousemove", onWindowMove);
			if (el) {
				el.removeEventListener("mouseenter", onShelfEnter);
				el.removeEventListener("mouseleave", onShelfLeave);
			}
		};
	}, [autoHide]);

	// Apply saved theme on mount
	useEffect(() => {
		const saved = loadShellPref("theme", "dark");
		document.documentElement.setAttribute("data-theme", saved);
	}, []);

	const pinnedApps = visibleApps().filter(a => a.pinned);
	// Open apps that are not pinned
	const openUnpinned = windows.filter(w => !visibleApps().find(a => a.id === w.appId && a.pinned));

	function handleShelfAppClick(app) {
		const openWins = windows.filter(w => w.appId === app.id);
		if (openWins.length === 0) {
			openApp(app.id);
		} else {
			const front = [...openWins].sort((a, b) => b.z - a.z)[0];
			if (front.minimized) {
				restoreWindow(front.id);
			} else {
				minimizeWindow(front.id);
			}
		}
	}

	function isAppOpen(appId) {
		return windows.some(w => w.appId === appId);
	}

	function isAppActive(appId) {
		if (!windows.length) return false;
		const front = [...windows].sort((a, b) => b.z - a.z)[0];
		return front.appId === appId;
	}

	const shelfClasses = [
		"os-shelf",
		autoHide ? "os-shelf-autohide" : "",
		autoHide && !revealed ? "os-shelf-hidden" : "",
	].filter(Boolean).join(" ");

	return (
		<div className={shelfClasses} ref={shelfRef}>
			{/* Launcher button */}
			<button
				className={"os-shelf-launcher" + (launcherOpen ? " active" : "")}
				onClick={onToggleLauncher}
				aria-label="Launcher"
				title="Launcher"
			>
				<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d="M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z"/>
				</svg>
			</button>

			{/* All Apps button */}
			<button
				className={"os-shelf-btn os-shelf-allapps" + (launcherOpen ? " active" : "")}
				onClick={onToggleLauncher}
				aria-label="All apps"
				title="All apps"
			>
				<Icon name="apps" size={20} />
			</button>

			{/* Separator */}
			<div className="os-shelf-sep" />

			{/* Pinned apps */}
			{pinnedApps.map(app => (
				<ShelfApp
					key={app.id}
					app={app}
					isOpen={isAppOpen(app.id)}
					isActive={isAppActive(app.id)}
					onOpen={() => handleShelfAppClick(app)}
					onContextMenu={e => { e.preventDefault(); }}
				/>
			))}

			{/* Open unpinned windows */}
			{openUnpinned.map(win => {
				const app = visibleApps().find(a => a.id === win.appId);
				if (!app) return null;
				return (
					<button
						key={win.id}
						className={"os-shelf-win" + (win.minimized ? "" : " os-shelf-app-open")}
						onClick={() => {
							if (win.minimized) restoreWindow(win.id);
							else focusWindow(win.id);
						}}
						title={win.title}
					>
						<span className="os-shelf-win-title">{win.title}</span>
					</button>
				);
			})}

			<div className="os-shelf-spacer" />

			{/* Overview toggle */}
			<button
				className="os-shelf-btn"
				onClick={onToggleOverview}
				aria-label="Overview"
				title="Overview (all windows)"
			>
				<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d="M3 5v14h18V5H3zm4 12H5v-2h2v2zm0-4H5v-2h2v2zm0-4H5V7h2v2zm10 8H9v-2h8v2zm0-4H9v-2h8v2zm0-4H9V7h8v2z"/>
				</svg>
			</button>

			{/* Auto-hide toggle */}
			<button
				className="os-shelf-btn"
				onClick={() => handleAutoHideChange(!autoHide)}
				aria-label={autoHide ? "Pin shelf" : "Auto-hide shelf"}
				title={autoHide ? "Pin shelf" : "Auto-hide shelf"}
			>
				<Icon name={autoHide ? "pin" : "chevronDown"} size={16} />
			</button>

			{/* Tray */}
			<Tray
				wallpaper={wallpaper}
				onChangeWallpaper={onChangeWallpaper}
				autoHide={autoHide}
				onAutoHideChange={handleAutoHideChange}
			/>
		</div>
	);
}
