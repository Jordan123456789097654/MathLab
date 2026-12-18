// OSRoot: boot → lock → desktop. Entry point for MathLabOS.

import { useEffect, useRef, useState } from "react";
import { WindowManagerProvider, useWindows, useWindowShortcuts } from "./windows/WindowManager.jsx";
import WindowFrame from "./windows/WindowFrame.jsx";
import Overview, { WindowSwitcher } from "./windows/Overview.jsx";
import { NotificationsProvider, useNotifications } from "./shell/Notifications.jsx";
import { setKilled } from "./apps/killed.js";
import { toggleDictation } from "./dictation.js";
import { usePerfMode } from "./perf.js";
import { setViewerIsAdmin, setSafeMode, appById } from "./apps/registry.js";
import Boot from "./shell/Boot.jsx";
import Lock from "./shell/Lock.jsx";
import Desktop from "./shell/Desktop.jsx";
import Shelf from "./shell/Shelf.jsx";
import Launcher from "./shell/Launcher.jsx";
import SafeMode from "./shell/SafeMode.jsx";
import Tour from "./shell/Tour.jsx";
import StorageWatch from "./shell/StorageWatch.jsx";
import "./os.css";
import "./chrome-look.css";
import "./chrome-v2.css";
import OsErrorBoundary from "./shell/OsErrorBoundary.jsx";
import { autoUpdateInstalledApps } from "./apps/autoUpdate.js";
import { initCloseWarning } from "./closeWarning.js";

// Safe mode starts on request (?safe=1) or after three crashes in a row.
const CRASH_LIMIT = 3;
const CRASH_WINDOW_MS = 10 * 60 * 1000;

const ACCENT_HEX = {
	blue:   { dark: "#8ab4f8", light: "#1a73e8" },
	green:  { dark: "#81c995", light: "#1e8e3e" },
	purple: { dark: "#c58af9", light: "#9334e6" },
	red:    { dark: "#f28b82", light: "#d93025" },
};

function resolveEffectiveTheme() {
	let pref = "system";
	try {
		const raw = localStorage.getItem("mathlabos-theme-v1");
		if (raw) pref = JSON.parse(raw);
	} catch {}
	if (pref === "light" || pref === "dark") return pref;
	return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyAllShellPrefs() {
	const theme = resolveEffectiveTheme();
	const root = document.documentElement;
	root.setAttribute("data-theme", theme);

	let shell = {};
	try { shell = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}") || {}; } catch {}

	const accentId = shell.accent || "blue";
	const pair = ACCENT_HEX[accentId] || ACCENT_HEX.blue;
	root.style.setProperty("--os-accent", theme === "light" ? pair.light : pair.dark);

	const vol = Number(shell.volume ?? 80);
	window.mathlabosVolume = Math.max(0, Math.min(1, vol / 100));

	const bright = Number(shell.brightness ?? 100);
	root.style.setProperty("--os-brightness", (bright / 100).toFixed(2));

	const nightLight = Boolean(shell.nightLight);
	root.classList.toggle("os-night-light", nightLight);
	root.style.setProperty(
		"--os-night-filter",
		nightLight ? "sepia(0.25) saturate(1.1) brightness(0.9) hue-rotate(-8deg)" : "opacity(1)"
	);

	const highContrast = Boolean(shell.highContrast);
	root.classList.toggle("os-high-contrast", highContrast);
	root.style.setProperty(
		"--os-contrast-filter",
		highContrast ? "contrast(1.4) saturate(0.7)" : "opacity(1)"
	);

	root.classList.toggle("os-magnifier", Boolean(shell.magnifier));

	if (shell.fontScale) root.style.setProperty("--os-font-scale", String(shell.fontScale));
	else root.style.removeProperty("--os-font-scale");

	if (shell.showSeconds) root.setAttribute("data-show-seconds", "1");
	else root.removeAttribute("data-show-seconds");

	if (shell.use24h) root.setAttribute("data-use24h", "1");
	else root.removeAttribute("data-use24h");

	if (shell.cursorSize) root.setAttribute("data-cursor-size", String(shell.cursorSize));
	else root.removeAttribute("data-cursor-size");

	let a11y = {};
	try { a11y = JSON.parse(localStorage.getItem("mathlabos-a11y-v1") ?? "{}") || {}; } catch {}
	root.classList.toggle("os-reduce-motion", Boolean(a11y.reduceMotion));

	return theme;
}

function crashCount() {
	try {
		const raw = JSON.parse(localStorage.getItem("mathlabos-crashes-v1") ?? "[]");
		if (!Array.isArray(raw)) return 0;
		const now = Date.now();
		return raw.filter(c => {
			const ts = typeof c === "number" ? c : c?.ts;
			return typeof ts === "number" && (now - ts) < CRASH_WINDOW_MS;
		}).length;
	} catch {
		return 0;
	}
}

// The welcome tour is shown once per account.
function tourSeen(account) {
	try {
		return JSON.parse(localStorage.getItem("mathlabos-tour-v1") ?? "{}")[account] === true;
	} catch {
		return false;
	}
}

// ---------------------------------------------------------------------------
// Wallpaper helpers — gradient index persisted, image URL kept in memory only
// ---------------------------------------------------------------------------

function loadWallpaper() {
	try {
		const p = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		return { type: "gradient", index: Number(p.wallpaperIndex ?? 0) };
	} catch { return { type: "gradient", index: 0 }; }
}

function saveWallpaperIndex(index) {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		all.wallpaperIndex = index;
		localStorage.setItem("mathlabos-shell-v1", JSON.stringify(all));
	} catch {}
}

// ---------------------------------------------------------------------------
// Desktop layer — must live inside WindowManagerProvider to use useWindows()
// ---------------------------------------------------------------------------

function DesktopLayer({ account, onLock, hidden }) {
	const { windows, openApp, closeWindow, switcher = null } = useWindows();
	const { notify } = useNotifications();
	useWindowShortcuts(); // wires Alt+Tab → cycleFocus / switcher

	// Dictation shortcut: Ctrl+Shift+Space starts or stops speaking into the focused field.
	useEffect(() => {
		if (hidden) return undefined;
		function onKey(e) {
			if (e.ctrlKey && e.shiftKey && e.code === "Space") {
				e.preventDefault();
				toggleDictation((msg) => notify({ title: "Dictation", body: msg }));
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [notify, hidden]);

	// Account notices (sign-in alerts and admin actions). Each one is shown once, as a notification.
	useEffect(() => {
		let cancelled = false;
		fetch("/api/me", { credentials: "same-origin" })
			.then((r) => (r.ok ? r.json() : null))
			.then((me) => {
				if (cancelled || !me || !Array.isArray(me.notices)) return;
				let seen = [];
				try { seen = JSON.parse(localStorage.getItem("mathlabos-seen-notices-v1") || "[]"); } catch {}
				const seenSet = new Set(seen);
				for (const n of me.notices) {
					if (seenSet.has(n.id)) continue;
					seenSet.add(n.id);
					notify({ title: n.from === "security" ? "Sign-in alert" : "Account notice", body: String(n.text || "") });
				}
				try { localStorage.setItem("mathlabos-seen-notices-v1", JSON.stringify([...seenSet].slice(-200))); } catch {}
			})
			.catch(() => {});
		return () => { cancelled = true; };
	}, [notify]);

	// Apps an administrator has force-closed. Checked on load and once a minute.
	const [killedIds, setKilledIds] = useState([]);
	const notifiedKills = useRef(new Set());
	useEffect(() => {
		let cancelled = false;
		async function check() {
			try {
				const res = await fetch("/api/os/killed", { credentials: "same-origin" });
				if (!res.ok || cancelled) return;
				const data = await res.json();
				const ids = (data.killed || []).map((k) => k.appId);
				setKilled(ids);
				setKilledIds((prev) => (prev.join() === ids.join() ? prev : ids));
			} catch {}
		}
		check();
		const timer = setInterval(check, 60 * 1000);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, []);

	// Close any open window of a killed app, and tell the user once.
	useEffect(() => {
		for (const w of windows) {
			if (!killedIds.includes(w.appId)) continue;
			closeWindow(w.id);
			if (!notifiedKills.current.has(w.appId)) {
				notifiedKills.current.add(w.appId);
				const title = appById(w.appId)?.title || "An app";
				notify({ title: "App closed", body: title + " was closed by an administrator.", appId: w.appId });
			}
		}
		for (const id of [...notifiedKills.current]) {
			if (!killedIds.includes(id)) notifiedKills.current.delete(id);
		}
	}, [windows, killedIds, closeWindow, notify]);

	const [launcherOpen, setLauncherOpen] = useState(false);
	const [tourOpen, setTourOpen] = useState(() => !tourSeen(account));
	const [overviewOpen, setOverviewOpen] = useState(false);
	const [wallpaper, setWallpaper] = useState(loadWallpaper);
	const wallpaperUrlRef = useRef(null);

	useEffect(() => {
		wallpaperUrlRef.current = wallpaper.type === "image" ? wallpaper.url : null;
	}, [wallpaper]);

	// Revoke any blob URL on unmount.
	useEffect(() => {
		return () => {
			if (wallpaperUrlRef.current && wallpaperUrlRef.current.startsWith("blob:")) {
				try { URL.revokeObjectURL(wallpaperUrlRef.current); } catch {}
			}
		};
	}, []);

	function changeWallpaper(wp) {
		setWallpaper(prev => {
			if (prev.type === "image" && prev.url && prev.url !== wp.url && prev.url.startsWith("blob:")) {
				try { URL.revokeObjectURL(prev.url); } catch {}
			}
			return wp;
		});
		if (wp.type === "gradient") saveWallpaperIndex(wp.index);
	}

	// Keyboard shortcuts: Task Manager, close launcher
	useEffect(() => {
		if (hidden) return undefined;
		function onKey(e) {
			if (e.ctrlKey && e.shiftKey && e.key === "Escape") {
				e.preventDefault();
				openApp("taskmanager");
			}
			if (e.key === "Escape" && launcherOpen) {
				setLauncherOpen(false);
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [openApp, launcherOpen, hidden]);

	function handleOpenApp(id, props) {
		openApp(id, props);
		setLauncherOpen(false);
	}

	return (
		<div
			className="os-desktop-layer"
			style={hidden ? { display: "none" } : { display: "contents" }}
			aria-hidden={hidden || undefined}
		>
			<Desktop
				openApp={handleOpenApp}
				wallpaper={wallpaper}
				onChangeWallpaper={changeWallpaper}
			>
				{windows.map(win => (
					<WindowFrame key={win.id} window={win} />
				))}
			</Desktop>

			<Shelf
				launcherOpen={launcherOpen}
				onToggleLauncher={() => setLauncherOpen(v => !v)}
				onToggleOverview={() => setOverviewOpen(v => !v)}
				wallpaper={wallpaper}
				onChangeWallpaper={changeWallpaper}
				account={account}
				onLock={onLock}
			/>

			{launcherOpen && (
				<Launcher
					openApp={handleOpenApp}
					onClose={() => setLauncherOpen(false)}
				/>
			)}

			<Overview open={overviewOpen} onClose={() => setOverviewOpen(false)} />

			{switcher && <WindowSwitcher />}

			<StorageWatch />

			{tourOpen && <Tour account={account} onDone={() => setTourOpen(false)} />}
		</div>
	);
}

// ---------------------------------------------------------------------------
// OSRoot — the public export
// ---------------------------------------------------------------------------

function OSRootInner({ account, isAdmin, onExit }) {
	useEffect(() => { autoUpdateInstalledApps().catch(() => {}); }, []);
	useEffect(() => initCloseWarning(), []);
	const [safeNeeded] = useState(() => new URLSearchParams(window.location.search).get("safe") === "1" || crashCount() >= CRASH_LIMIT);
	const [phase, setPhase] = useState(() => (safeNeeded ? "safe" : "boot")); // "safe" | "boot" | "lock" | "desktop"
	const [effectiveTheme, setEffectiveTheme] = useState(() => applyAllShellPrefs());

	// Sync shell, theme, a11y, and system color-scheme preferences.
	useEffect(() => {
		const sync = () => setEffectiveTheme(applyAllShellPrefs());
		sync();

		const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
		window.addEventListener("mathlabos-theme", sync);
		window.addEventListener("mathlabos-shell", sync);
		window.addEventListener("mathlabos-a11y", sync);
		window.addEventListener("storage", sync);
		mq?.addEventListener?.("change", sync);
		return () => {
			window.removeEventListener("mathlabos-theme", sync);
			window.removeEventListener("mathlabos-shell", sync);
			window.removeEventListener("mathlabos-a11y", sync);
			window.removeEventListener("storage", sync);
			mq?.removeEventListener?.("change", sync);
		};
	}, []);

	// Idle auto-lock: after 10 minutes with no mouse, keyboard or touch input, the desktop locks.
	useEffect(() => {
		if (phase !== "desktop") return undefined;
		const IDLE_MS = 10 * 60 * 1000;
		let last = Date.now();
		const bump = () => { last = Date.now(); };
		const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];
		for (const e of events) window.addEventListener(e, bump, { passive: true });
		const timer = setInterval(() => {
			if (Date.now() - last >= IDLE_MS) setPhase("lock");
		}, 15 * 1000);
		return () => {
			for (const e of events) window.removeEventListener(e, bump);
			clearInterval(timer);
		};
	}, [phase]);
	const [perfMode] = usePerfMode();

	// The account record the apps read (Settings, Chat, Messages). Removed when the desktop closes.
	useEffect(() => {
		try {
			localStorage.setItem("mathlabos-account-v1", JSON.stringify({ username: account, isAdmin: isAdmin === true }));
		} catch {}
		function onSignOut() {
			onExit();
		}
		window.addEventListener("mathlabos-signout", onSignOut);
		return () => {
			window.removeEventListener("mathlabos-signout", onSignOut);
			try {
				localStorage.removeItem("mathlabos-account-v1");
			} catch {}
		};
	}, [account, isAdmin, onExit]);

	// The registry hides admin apps from everyone who isn't an admin.
	useEffect(() => {
		setViewerIsAdmin(isAdmin === true);
	}, [isAdmin]);

	// If the account is signed out, suspended or banned while the desktop is open, return to the sign-in screen.
	useEffect(() => {
		let cancelled = false;
		async function check() {
			try {
				const res = await fetch("/api/me", { credentials: "same-origin" });
				if (!cancelled && (res.status === 401 || res.status === 403)) onExit();
			} catch {}
		}
		const timer = setInterval(check, 60 * 1000);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
	}, [onExit]);

	const rootClass = ["os-root", perfMode === "low" ? "os-low-perf" : ""].filter(Boolean).join(" ");

	function startWithMode(mode) {
		try { localStorage.removeItem("mathlabos-crashes-v1"); } catch {}
		setSafeMode(mode === "safe");
		setPhase("boot");
	}

	return (
		<div className={rootClass} data-theme={effectiveTheme}>
			<NotificationsProvider>
			<WindowManagerProvider>
				{phase === "safe" && (
					<SafeMode onStart={startWithMode} />
				)}
				{phase === "boot" && (
					<Boot onDone={() => setPhase("desktop")} />
				)}
				{(phase === "desktop" || phase === "lock") && (
					<DesktopLayer
						account={account}
						onLock={() => setPhase("lock")}
						hidden={phase === "lock"}
					/>
				)}
				{phase === "lock" && (
					<Lock
						account={account}
						onUnlock={() => setPhase("desktop")}
						onSignOut={onExit}
					/>
				)}
			</WindowManagerProvider>
			</NotificationsProvider>
		</div>
	);
}

// The desktop, with a top-level error screen so a failure never leaves a blank page.
export default function OSRoot(props) {
	return (
		<OsErrorBoundary>
			<OSRootInner {...props} />
		</OsErrorBoundary>
	);
}
