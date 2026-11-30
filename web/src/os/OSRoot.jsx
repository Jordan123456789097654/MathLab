// OSRoot: boot → lock → desktop. Entry point for MathLabOS.

import { useEffect, useState } from "react";
import { WindowManagerProvider, useWindows, useWindowShortcuts } from "./windows/WindowManager.jsx";
import WindowFrame from "./windows/WindowFrame.jsx";
import Overview from "./windows/Overview.jsx";
import { NotificationsProvider } from "./shell/Notifications.jsx";
import { usePerfMode } from "./perf.js";
import { setViewerIsAdmin, setSafeMode } from "./apps/registry.js";
import Boot from "./shell/Boot.jsx";
import Lock from "./shell/Lock.jsx";
import Desktop from "./shell/Desktop.jsx";
import Shelf from "./shell/Shelf.jsx";
import Launcher from "./shell/Launcher.jsx";
import SafeMode from "./shell/SafeMode.jsx";
import Tour from "./shell/Tour.jsx";
import FeedbackButton from "./shell/FeedbackButton.jsx";
import StorageWatch from "./shell/StorageWatch.jsx";
import "./os.css";
import "./chrome-look.css";
import OsErrorBoundary from "./shell/OsErrorBoundary.jsx";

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

function DesktopLayer({ onExit, account }) {
	const { windows, openApp } = useWindows();
	useWindowShortcuts(); // wires Alt+Tab → cycleFocus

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

	function handleOpenApp(id) {
		openApp(id);
		setLauncherOpen(false);
	}

	return (
		<NotificationsProvider>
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
			<FeedbackButton account={account} />

			{tourOpen && <Tour account={account} onDone={() => setTourOpen(false)} />}

			<button className="os-exit-btn" onClick={onExit} title="Exit MathLabOS">
				Exit MathLabOS
			</button>
		</NotificationsProvider>
	);
}

// ---------------------------------------------------------------------------
// OSRoot — the public export
// ---------------------------------------------------------------------------

function OSRootInner({ account, isAdmin, onExit }) {
	const [safeNeeded] = useState(() => new URLSearchParams(window.location.search).get("safe") === "1" || crashCount() >= CRASH_LIMIT);
	const [phase, setPhase] = useState(() => (safeNeeded ? "safe" : "boot")); // "safe" | "boot" | "lock" | "desktop"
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

	// The registry hides admin apps from everyone who isn't an admin, and safe mode hides the store.
	setViewerIsAdmin(isAdmin === true);

	const rootClass = ["os-root", perfMode === "low" ? "os-low-perf" : ""].filter(Boolean).join(" ");

	function startWithMode(mode) {
		setSafeMode(mode === "safe");
		setPhase("boot");
	}

	return (
		<div className={rootClass} data-theme="dark">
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
					<DesktopLayer onExit={onExit} account={account} />
				)}
			</WindowManagerProvider>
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
