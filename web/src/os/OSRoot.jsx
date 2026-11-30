// OSRoot: boot → lock → desktop. Entry point for MathLabOS.

import { useEffect, useState } from "react";
import { WindowManagerProvider, useWindows, useWindowShortcuts } from "./windows/WindowManager.jsx";
import { WindowFrame } from "./windows/WindowFrame.jsx";
import { Overview } from "./windows/Overview.jsx";
import { NotificationsProvider } from "./shell/Notifications.jsx";
import { usePerfMode } from "./perf.js";
import Boot from "./shell/Boot.jsx";
import Lock from "./shell/Lock.jsx";
import Desktop from "./shell/Desktop.jsx";
import Shelf from "./shell/Shelf.jsx";
import Launcher from "./shell/Launcher.jsx";
import "./os.css";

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

function DesktopLayer({ onExit }) {
	const { windows, openApp } = useWindows();
	useWindowShortcuts(); // wires Alt+Tab → cycleFocus

	const [launcherOpen, setLauncherOpen] = useState(false);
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

			<button className="os-exit-btn" onClick={onExit} title="Exit MathLabOS">
				Exit MathLabOS
			</button>
		</NotificationsProvider>
	);
}

// ---------------------------------------------------------------------------
// OSRoot — the public export
// ---------------------------------------------------------------------------

export default function OSRoot({ account, isAdmin, onExit }) {
	const [phase, setPhase] = useState("boot"); // "boot" | "lock" | "desktop"
	const [perfMode] = usePerfMode();

	const rootClass = ["os-root", perfMode === "low" ? "os-low-perf" : ""].filter(Boolean).join(" ");

	return (
		<div className={rootClass} data-theme="dark">
			<WindowManagerProvider>
				{phase === "boot" && (
					<Boot onDone={() => setPhase("lock")} />
				)}
				{phase === "lock" && (
					<Lock
						account={account}
						onUnlock={() => setPhase("desktop")}
						onSignOut={onExit}
					/>
				)}
				{phase === "desktop" && (
					<DesktopLayer onExit={onExit} />
				)}
			</WindowManagerProvider>
		</div>
	);
}
