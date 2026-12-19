// Shelf (taskbar): launcher button, pinned + open apps, tray.
// Settings: autoHide, showRunning, stickyShelf stored in mathlabos-shell-v1.
// Pin list stored in mathlabos-pins-v1 as an array of app ids.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { APPS, visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import { useWindows } from "../windows/WindowManager.jsx";
import { useBellSchedule, saveBellLabels } from "./DesktopWidgets.jsx";
import Tray from "./Tray.jsx";
import "./shelfMenu.css";

const SHELL_KEY = "mathlabos-shell-v1";
const PINS_KEY  = "mathlabos-pins-v2";

// ---- Shell prefs ------------------------------------------------------------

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
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { [key]: value } }));
	} catch {}
}

// ---- Pin list helpers -------------------------------------------------------

function getDefaultPins() {
	return APPS.filter(a => a.pinned).map(a => a.id);
}

function loadPins() {
	try {
		const raw = localStorage.getItem(PINS_KEY);
		if (raw === null) return getDefaultPins();
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : getDefaultPins();
	} catch { return getDefaultPins(); }
}

function savePins(ids) {
	try {
		localStorage.setItem(PINS_KEY, JSON.stringify(ids));
	} catch {}
}

// ---- ShelfMenu (context menu, rendered via portal) -------------------------

function ShelfMenu({ menu, onClose, children }) {
	const menuRef = useRef(null);

	useEffect(() => {
		function onDown(e) {
			if (menuRef.current && !menuRef.current.contains(e.target)) {
				onClose();
			}
		}
		function onKey(e) {
			if (e.key === "Escape") onClose();
		}
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [onClose]);

	// Position menu above the pointer; keep it on-screen horizontally.
	const isRightHalf = menu.x > window.innerWidth / 2;
	const style = {
		position: "fixed",
		bottom: `${window.innerHeight - menu.y}px`,
		...(isRightHalf
			? { right: `${window.innerWidth - menu.x}px` }
			: { left: `${menu.x}px` }),
	};

	return createPortal(
		<div className="os-shelf-menu" style={style} ref={menuRef} role="menu">
			{children}
		</div>,
		document.body
	);
}

function MenuItem({ icon, label, onClick, disabled, title: tooltip }) {
	return (
		<button
			className={"os-shelf-menu-item" + (disabled ? " os-shelf-menu-item-disabled" : "")}
			onClick={disabled ? undefined : onClick}
			disabled={!!disabled}
			role="menuitem"
			title={tooltip}
		>
			{icon && (
				<span className="os-shelf-menu-icon" aria-hidden="true">
					<Icon name={icon} size={15} />
				</span>
			)}
			<span>{label}</span>
		</button>
	);
}

// ---- ShelfApp button --------------------------------------------------------

function ShelfApp({ app, isOpen, isActive, onOpen, onContextMenu }) {
	const isWord = app.icon && /^[a-zA-Z][a-zA-Z0-9]*$/.test(app.icon);
	return (
		<button
			className={
				"os-shelf-app" +
				(isOpen   ? " os-shelf-app-open"   : "") +
				(isActive ? " os-shelf-app-active" : "")
			}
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

// ---- Shelf ------------------------------------------------------------------

export default function Shelf({
	launcherOpen,
	onToggleLauncher,
	onToggleOverview,
	wallpaper,
	onChangeWallpaper,
	account,
	onLock,
}) {
	const {
		windows,
		desks = [{ id: "desk-1", name: "Desk 1 (School)" }],
		activeDeskId = "desk-1",
		addDesk,
		removeDesk,
		switchDesk,
		openApp,
		focusWindow,
		closeWindow,
		minimizeWindow,
		restoreWindow,
	} = useWindows();

	const { schedule, bell, customLabels } = useBellSchedule();
	const [bellOpen, setBellOpen] = useState(false);
	const bellWrapRef = useRef(null);

	useEffect(() => {
		if (!bellOpen) return;
		function onDown(e) {
			if (bellWrapRef.current && !bellWrapRef.current.contains(e.target)) {
				setBellOpen(false);
			}
		}
		function onKey(e) {
			if (e.key === "Escape") setBellOpen(false);
		}
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [bellOpen]);

	const [autoHide,    setAutoHide]    = useState(() => loadShellPref("autoHide", false));
	const [showRunning, setShowRunning] = useState(() => loadShellPref("showRunning", true));
	const [stickyShelf, setStickyShelf] = useState(() => loadShellPref("stickyShelf", false));
	const [revealed,    setRevealed]    = useState(true);
	const [pinnedIds,   setPinnedIds]   = useState(() => loadPins());
	const [contextMenu, setContextMenu] = useState(null);
	// contextMenu shape: { x, y, type: "app" | "shelf", appId?, isPinned? }

	const shelfRef     = useRef(null);
	const hideTimerRef = useRef(null);
	const isHoveredRef = useRef(false);

	// React to Settings changes for autoHide / showRunning / stickyShelf.
	useEffect(() => {
		function syncPrefs() {
			setAutoHide(Boolean(loadShellPref("autoHide", false)));
			setShowRunning(loadShellPref("showRunning", true) !== false);
			setStickyShelf(Boolean(loadShellPref("stickyShelf", false)));
		}
		window.addEventListener("mathlabos-shell", syncPrefs);
		window.addEventListener("storage", syncPrefs);
		return () => {
			window.removeEventListener("mathlabos-shell", syncPrefs);
			window.removeEventListener("storage", syncPrefs);
		};
	}, []);

	// ---- Auto-hide ----------------------------------------------------------

	const effectiveAutoHide = autoHide && !stickyShelf;

	function handleAutoHideChange(v) {
		setAutoHide(v);
		saveShellPref("autoHide", v);
	}

	useEffect(() => {
		if (!effectiveAutoHide) {
			if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null; }
			setRevealed(true);
			return;
		}
		setRevealed(false);

		function clearHideTimer() {
			if (hideTimerRef.current) { clearTimeout(hideTimerRef.current); hideTimerRef.current = null; }
		}

		function scheduleHide(delay) {
			clearHideTimer();
			hideTimerRef.current = setTimeout(() => {
				if (!isHoveredRef.current) setRevealed(false);
			}, delay);
		}

		function onWindowMove(e) {
			if (e.clientY > window.innerHeight - 8) {
				setRevealed(true);
				if (!isHoveredRef.current) {
					scheduleHide(2500);
				}
			}
		}

		const el = shelfRef.current;

		function onShelfEnter() {
			isHoveredRef.current = true;
			clearHideTimer();
		}

		function onShelfLeave() {
			isHoveredRef.current = false;
			scheduleHide(2000);
		}

		window.addEventListener("mousemove", onWindowMove);
		if (el) {
			el.addEventListener("mouseenter", onShelfEnter);
			el.addEventListener("mouseleave", onShelfLeave);
		}

		return () => {
			isHoveredRef.current = false;
			clearHideTimer();
			window.removeEventListener("mousemove", onWindowMove);
			if (el) {
				el.removeEventListener("mouseenter", onShelfEnter);
				el.removeEventListener("mouseleave", onShelfLeave);
			}
		};
	}, [effectiveAutoHide]);

	// ---- Pin helpers --------------------------------------------------------

	function pinApp(appId) {
		if (pinnedIds.includes(appId)) return;
		const next = [...pinnedIds, appId];
		setPinnedIds(next);
		savePins(next);
	}

	function unpinApp(appId) {
		const next = pinnedIds.filter(id => id !== appId);
		setPinnedIds(next);
		savePins(next);
	}

	// ---- App lists ----------------------------------------------------------

	const visible = visibleApps();

	// Pinned apps in pin-list order, filtered to only visible apps.
	const pinnedApps = pinnedIds.map(id => visible.find(a => a.id === id)).filter(Boolean);

	// Open apps that are not in the pin list (deduplicated by appId).
	const openUnpinnedApps = showRunning
		? [...new Set(
			windows
				.filter(w => !pinnedIds.includes(w.appId))
				.map(w => w.appId)
		)].map(id => visible.find(a => a.id === id)).filter(Boolean)
		: [];

	// ---- Click helpers ------------------------------------------------------

	const visibleDeskWins = windows.filter(w => !w.minimized && (w.deskId || "desk-1") === activeDeskId);
	const topVisibleWin = visibleDeskWins.length
		? [...visibleDeskWins].sort((a, b) => b.z - a.z)[0]
		: null;

	function handleShelfAppClick(app) {
		const openWins = windows.filter(w => w.appId === app.id);
		if (openWins.length === 0) {
			openApp(app.id);
			return;
		}
		const front = [...openWins].sort((a, b) => b.z - a.z)[0];
		if (front.minimized) {
			restoreWindow(front.id);
		} else if (!topVisibleWin || topVisibleWin.id !== front.id) {
			focusWindow(front.id);
		} else {
			minimizeWindow(front.id);
		}
	}

	function isAppOpen(appId) {
		return windows.some(w => w.appId === appId);
	}

	function isAppActive(appId) {
		return Boolean(topVisibleWin && topVisibleWin.appId === appId);
	}

	// ---- Context menu -------------------------------------------------------

	const closeContextMenu = useCallback(() => setContextMenu(null), []);

	function handleAppContextMenu(e, app, isPinned) {
		e.preventDefault();
		e.stopPropagation();
		setContextMenu({ x: e.clientX, y: e.clientY, type: "app", appId: app.id, isPinned });
	}

	function handleShelfContextMenu(e) {
		e.preventDefault();
		// Only show the shelf menu when clicking on non-button shelf background.
		if (!e.target.closest("button")) {
			setContextMenu({ x: e.clientX, y: e.clientY, type: "shelf" });
		}
	}

	function ctxNewWindow(appId) {
		openApp(appId);
		closeContextMenu();
	}

	function ctxCloseWindow(appId) {
		const openWins = windows.filter(w => w.appId === appId);
		if (openWins.length > 0) {
			const front = [...openWins].sort((a, b) => b.z - a.z)[0];
			closeWindow(front.id);
		}
		closeContextMenu();
	}

	function ctxCloseAll(appId) {
		windows.filter(w => w.appId === appId).forEach(w => closeWindow(w.id));
		closeContextMenu();
	}

	function ctxPin(appId)   { pinApp(appId);   closeContextMenu(); }
	function ctxUnpin(appId) { unpinApp(appId); closeContextMenu(); }

	// ---- Build context menu element -----------------------------------------

	let menuEl = null;
	if (contextMenu) {
		if (contextMenu.type === "app") {
			const { appId, isPinned } = contextMenu;
			const appWins     = windows.filter(w => w.appId === appId);
			const hasOpen     = appWins.length > 0;
			const hasMultiple = appWins.length > 1;
			menuEl = (
				<ShelfMenu menu={contextMenu} onClose={closeContextMenu}>
					{isPinned
						? <MenuItem icon="close" label="Unpin from shelf" onClick={() => ctxUnpin(appId)} />
						: <MenuItem icon="add"   label="Pin to shelf"     onClick={() => ctxPin(appId)} />
					}
					<div className="os-shelf-menu-sep" />
					<MenuItem icon="apps"  label="New window"        onClick={() => ctxNewWindow(appId)} />
					{hasOpen     && <MenuItem icon="close" label="Close window"      onClick={() => ctxCloseWindow(appId)} />}
					{hasMultiple && <MenuItem icon="close" label="Close all windows" onClick={() => ctxCloseAll(appId)} />}
				</ShelfMenu>
			);
		} else {
			menuEl = (
				<ShelfMenu menu={contextMenu} onClose={closeContextMenu}>
					<MenuItem
						icon="pin"
						label={autoHide ? "Disable auto-hide" : "Auto-hide shelf"}
						onClick={() => { handleAutoHideChange(!autoHide); closeContextMenu(); }}
					/>
					<MenuItem
						icon="settings"
						label="Personalization settings"
						onClick={() => { openApp("settings", { section: "personalization" }); closeContextMenu(); }}
					/>
				</ShelfMenu>
			);
		}
	}

	// ---- Render -------------------------------------------------------------

	const shelfClasses = [
		"os-shelf",
		effectiveAutoHide ? "os-shelf-autohide" : "",
		effectiveAutoHide && !revealed ? "os-shelf-hidden" : "",
	].filter(Boolean).join(" ");

	return (
		<div className={shelfClasses} ref={shelfRef} onContextMenu={handleShelfContextMenu}>
			{/* Launcher button — the only button that opens the launcher */}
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
					onContextMenu={e => handleAppContextMenu(e, app, true)}
				/>
			))}

			{/* Running apps that are not pinned — shown after pinned, with a dot */}
			{openUnpinnedApps.map(app => (
				<ShelfApp
					key={app.id}
					app={app}
					isOpen={true}
					isActive={isAppActive(app.id)}
					onOpen={() => handleShelfAppClick(app)}
					onContextMenu={e => handleAppContextMenu(e, app, false)}
				/>
			))}

			<div className="os-shelf-spacer" />

			{/* Virtual Desks Switcher */}
			<div className="os-desk-switcher" role="group" aria-label="Virtual desktops">
				{desks.map((d) => {
					const active = d.id === activeDeskId;
					const count = windows.filter((w) => (w.deskId || "desk-1") === d.id).length;
					return (
						<div key={d.id} className={"os-desk-pill" + (active ? " active" : "")}>
							<button
								type="button"
								className="os-desk-pill-btn"
								onClick={() => switchDesk?.(d.id)}
								title={`${d.name}${count ? ` (${count} window${count === 1 ? "" : "s"})` : ""}`}
								aria-pressed={active}
							>
								<span className="os-desk-pill-name">{d.name}</span>
								{count > 0 && <span className="os-desk-pill-count">{count}</span>}
							</button>
							{desks.length > 1 && (
								<button
									type="button"
									className="os-desk-pill-close"
									onClick={(e) => { e.stopPropagation(); removeDesk?.(d.id); }}
									aria-label={`Close ${d.name}`}
									title={`Close ${d.name}`}
								>
									×
								</button>
							)}
						</div>
					);
				})}
				{desks.length < 4 && (
					<button
						type="button"
						className="os-desk-add-btn"
						onClick={() => addDesk?.()}
						title="New Desk (Ctrl+Shift+])"
						aria-label="New Desk"
					>
						+
					</button>
				)}
			</div>

			{/* Bell Schedule Pill */}
			<div className="os-bell-shelf-wrap" ref={bellWrapRef}>
				<button
					type="button"
					className={"os-bell-pill" + (bell.status === "in-period" ? " is-active" : "")}
					onClick={() => setBellOpen((v) => !v)}
					title="Bell Schedule"
					aria-expanded={bellOpen}
				>
					<span className="os-bell-dot" aria-hidden="true" />
					<span>{bell.pillText}</span>
				</button>
				{bellOpen && (
					<div className="os-bell-popover" role="dialog" aria-label="Bell Schedule">
						<div className="os-bell-pop-head">
							<span>Today's Schedule</span>
							<button
								type="button"
								className="os-bell-pop-link"
								onClick={() => { setBellOpen(false); openApp("settings", { section: "personalization" }); }}
							>
								Customize
							</button>
						</div>
						<div className="os-bell-pop-list">
							{schedule.map((p) => {
								const isCur = bell.current?.id === p.id;
								return (
									<div key={p.id} className={"os-bell-pop-row" + (isCur ? " is-current" : "")}>
										<input
											type="text"
											className="os-bell-pop-label-input"
											value={customLabels[p.id] ?? ""}
											placeholder={p.defaultLabel}
											maxLength={24}
											onChange={(e) => saveBellLabels({ ...customLabels, [p.id]: e.target.value })}
											aria-label={`Label for ${p.defaultLabel}`}
										/>
										<span className="os-bell-pop-time">{p.start} – {p.end}</span>
									</div>
								);
							})}
						</div>
					</div>
				)}
			</div>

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
				account={account}
				onLock={onLock}
			/>

			{/* Context menu (portal) */}
			{menuEl}
		</div>
	);
}
