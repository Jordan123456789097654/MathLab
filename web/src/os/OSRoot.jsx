// OSRoot: boot → lock → desktop. Entry point for MathLabOS.

import { useEffect, useRef, useState } from "react";
import { WindowManagerProvider, useWindows, useWindowShortcuts } from "./windows/WindowManager.jsx";
import WindowFrame from "./windows/WindowFrame.jsx";
import Overview from "./windows/Overview.jsx";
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

function crashCount() {
	try {
		return JSON.parse(localStorage.getItem("mathlabos-crashes-v1") ?? "[]").length;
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

function DesktopLayer({ account }) {
	const { windows, openApp, closeWindow } = useWindows();
	const { notify } = useNotifications();
	useWindowShortcuts(); // wires Alt+Tab → cycleFocus

	// Dictation shortcut: Ctrl+Shift+Space starts or stops speaking into the focused field.
	useEffect(() => {
		function onKey(e) {
			if (e.ctrlKey && e.shiftKey && e.code === "Space") {
				e.preventDefault();
				toggleDictation((msg) => notify({ title: "Dictation", body: msg }));
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [notify]);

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

	function changeWallpaper(wp) {
		if (wallpaper.type === "image" && wp.type !== "image") {
			try { URL.revokeObjectURL(wallpaper.url); } catch {}
		}
		if (wp.type === "gradient") saveWallpaperIndex(wp.index);
		setWallpaper(wp);
	}

	// Keyboard shortcuts: Task Manager, close launcher
	useEffect(() => {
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
	}, [openApp, launcherOpen]);

	function handleOpenApp(id, props) {
		openApp(id, props);
		setLauncherOpen(false);
	}

	return (
			<>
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
			/>

			{launcherOpen && (
				<Launcher
					openApp={handleOpenApp}
					onClose={() => setLauncherOpen(false)}
				/>
			)}

			{overviewOpen && (
				<Overview onClose={() => setOverviewOpen(false)} />
			)}

			<StorageWatch />

			{tourOpen && <Tour account={account} onDone={() => setTourOpen(false)} />}
		</>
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

	// The registry hides admin apps from everyone who isn't an admin, and safe mode hides the store.
	setViewerIsAdmin(isAdmin === true);

	const rootClass = ["os-root", perfMode === "low" ? "os-low-perf" : ""].filter(Boolean).join(" ");

	function startWithMode(mode) {
		setSafeMode(mode === "safe");
		setPhase("boot");
	}

	return (
		<div className={rootClass} data-theme="dark">
			<NotificationsProvider>
			<WindowManagerProvider>
				{phase === "safe" && (
					<SafeMode onStart={startWithMode} />
				)}
				{phase === "boot" && (
					<Boot onDone={() => setPhase("desktop")} />
				)}
				{phase === "lock" && (
					<Lock
						account={account}
						onUnlock={() => setPhase("desktop")}
						onSignOut={onExit}
					/>
				)}
				{phase === "desktop" && (
					<DesktopLayer account={account} />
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
