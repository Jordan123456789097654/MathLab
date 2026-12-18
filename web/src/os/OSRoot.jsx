// OSRoot: boot → lock → desktop. Entry point for MathLabOS.

import { useEffect, useRef, useState } from "react";
import { WindowManagerProvider, useWindows, useWindowShortcuts } from "./windows/WindowManager.jsx";
import WindowFrame from "./windows/WindowFrame.jsx";
import Overview, { WindowSwitcher } from "./windows/Overview.jsx";
import { NotificationsProvider, useNotifications } from "./shell/Notifications.jsx";
import { setKilled } from "./apps/killed.js";
import { toggleDictation } from "./dictation.js";
import { usePerfMode } from "./perf.js";
import { setViewerIsAdmin, setViewerIsModerator, setSafeMode, appById } from "./apps/registry.js";
import Boot from "./shell/Boot.jsx";
import Lock from "./shell/Lock.jsx";
import Desktop from "./shell/Desktop.jsx";
import Shelf from "./shell/Shelf.jsx";
import Launcher from "./shell/Launcher.jsx";
import SafeMode from "./shell/SafeMode.jsx";
import Tour from "./shell/Tour.jsx";
import StorageWatch from "./shell/StorageWatch.jsx";
import HolidayPopup from "../components/HolidayPopup.jsx";
import "./os.css";
import "./chrome-look.css";
import "./chrome-v2.css";
import OsErrorBoundary from "./shell/OsErrorBoundary.jsx";
import { autoUpdateInstalledApps } from "./apps/autoUpdate.js";
import { initCloseWarning } from "./closeWarning.js";

// Safe mode starts on request (?safe=1) or after three crashes in a row.
const CRASH_LIMIT = 3;
const CRASH_WINDOW_MS = 10 * 60 * 1000;

const SYNC_KEYS = [
	"mathlabos-shell-v1",
	"mathlabos-notes-v1",
	"mathlabos-todos-v1",
	"mathlabos-stickies-v1",
	"mathlabos-calendar-v1",
];
const SYNC_TS_KEY = "mathlabos-sync-ts-v1";

function readSyncPayload() {
	const data = {};
	for (const key of SYNC_KEYS) {
		try {
			const raw = localStorage.getItem(key);
			if (raw !== null) data[key] = raw;
		} catch {}
	}
	return data;
}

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

	// Account notices, unrecognized-device alerts, admin broadcasts, friend requests & unread DMs.
	// Polled on mount and every 25s.
	const seenChatsRef = useRef(new Set());
	const lastUnreadRef = useRef({ dms: 0, friends: 0 });
	useEffect(() => {
		let cancelled = false;

		async function pollNotifications() {
			try {
				const [meRes, chatRes] = await Promise.all([
					fetch("/api/me", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
					fetch("/api/v2/chat/unread", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
				]);
				if (cancelled) return;

				if (meRes && Array.isArray(meRes.notices)) {
					let seen = [];
					try { seen = JSON.parse(localStorage.getItem("mathlabos-seen-notices-v1") || "[]"); } catch {}
					const seenSet = new Set(seen);
					for (const n of meRes.notices) {
						if (!n || seenSet.has(n.id)) continue;
						seenSet.add(n.id);
						const isSecurity = n.from === "security" || n.type === "security" || n.type === "device";
						const isBroadcast = n.from === "admin" || n.type === "broadcast";
						notify({
							title: isSecurity ? "Unrecognized device / sign-in alert" : isBroadcast ? "Admin broadcast" : "Account notice",
							body: String(n.text || n.message || ""),
							appId: isSecurity ? "settings" : (n.appId ?? null),
							action: isSecurity
								? { appId: "settings", label: "Open Settings" }
								: (n.appId ? { appId: n.appId, label: n.actionLabel || "Open" } : null),
						});
					}
					try { localStorage.setItem("mathlabos-seen-notices-v1", JSON.stringify([...seenSet].slice(-200))); } catch {}
				}

				if (chatRes && typeof chatRes === "object") {
					const friendReqs = Array.isArray(chatRes.friendRequests)
						? chatRes.friendRequests
						: (Array.isArray(chatRes.requests) ? chatRes.requests : null);
					if (friendReqs) {
						for (const fr of friendReqs) {
							const key = "fr:" + (fr.id || fr.from || fr.username);
							if (seenChatsRef.current.has(key)) continue;
							seenChatsRef.current.add(key);
							const sender = fr.from || fr.username || fr.displayName || "Someone";
							notify({
								title: "Friend request",
								body: `${sender} sent you a friend request.`,
								appId: "chat",
								action: { appId: "chat", label: "Open Chat" },
							});
						}
					} else {
						const frCount = Number(chatRes.friendRequests ?? chatRes.friendRequestCount ?? 0);
						if (frCount > lastUnreadRef.current.friends) {
							notify({
								title: "Friend requests",
								body: `You have ${frCount} pending friend request${frCount === 1 ? "" : "s"}.`,
								appId: "chat",
								action: { appId: "chat", label: "Open Chat" },
							});
						}
						lastUnreadRef.current.friends = frCount;
					}

					const dmList = Array.isArray(chatRes.dms)
						? chatRes.dms
						: (Array.isArray(chatRes.unreadDms) ? chatRes.unreadDms : null);
					if (dmList) {
						for (const dm of dmList) {
							const count = Number(dm.unread ?? dm.count ?? 1);
							if (count <= 0) continue;
							const key = "dm:" + (dm.id || dm.threadId || dm.from || dm.username) + ":" + (dm.lastMessageId || count);
							if (seenChatsRef.current.has(key)) continue;
							seenChatsRef.current.add(key);
							const sender = dm.from || dm.username || dm.name || "Direct Message";
							notify({
								title: `New DM from ${sender}`,
								body: dm.preview || dm.text || `${count} unread message${count === 1 ? "" : "s"}`,
								appId: "chat",
								action: { appId: "chat", label: "Open Chat" },
							});
						}
					} else {
						const dmCount = Number(chatRes.totalUnread ?? chatRes.unread ?? chatRes.dmUnread ?? 0);
						if (dmCount > lastUnreadRef.current.dms) {
							notify({
								title: "Unread direct messages",
								body: `You have ${dmCount} unread message${dmCount === 1 ? "" : "s"}.`,
								appId: "chat",
								action: { appId: "chat", label: "Open Chat" },
							});
						}
						lastUnreadRef.current.dms = dmCount;
					}
				}
			} catch {}
		}

		pollNotifications();
		const timer = setInterval(pollNotifications, 25 * 1000);
		return () => {
			cancelled = true;
			clearInterval(timer);
		};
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
		if (wp.type === "gradient") {
			saveWallpaperIndex(wp.index);
			window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { wallpaperIndex: wp.index } }));
		}
	}

	// Keep wallpaper synced if Cloud Sync or another tab updates mathlabos-shell-v1.
	useEffect(() => {
		function onShellSync() {
			const next = loadWallpaper();
			setWallpaper(prev => (prev.type === "gradient" && prev.index === next.index ? prev : next));
		}
		window.addEventListener("mathlabos-shell", onShellSync);
		window.addEventListener("storage", onShellSync);
		return () => {
			window.removeEventListener("mathlabos-shell", onShellSync);
			window.removeEventListener("storage", onShellSync);
		};
	}, []);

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

			<HolidayPopup account={account} />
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

	// Automatic OS Cloud Sync: hydrate on mount if remote is newer, and push changes debounced 2s.
	const lastSyncSnapshotRef = useRef("");
	const syncTimerRef = useRef(null);
	useEffect(() => {
		if (!account) return undefined;
		let cancelled = false;
		lastSyncSnapshotRef.current = JSON.stringify(readSyncPayload());

		async function hydrateFromCloud() {
			try {
				const res = await fetch("/api/os/sync", { credentials: "same-origin" });
				if (!res.ok || cancelled) return;
				const body = await res.json().catch(() => null);
				if (!body || typeof body !== "object" || cancelled) return;
				const remoteUpdatedAt = Number(body.updatedAt ?? body.ts ?? 0);
				const remoteData = (body.data && typeof body.data === "object")
					? body.data
					: (body.state && typeof body.state === "object" ? body.state : body);
				const localUpdatedAt = Number(localStorage.getItem(SYNC_TS_KEY) || 0);

				if (remoteData && typeof remoteData === "object" && (remoteUpdatedAt > localUpdatedAt || localUpdatedAt === 0)) {
					let changed = false;
					for (const key of SYNC_KEYS) {
						if (remoteData[key] === undefined || remoteData[key] === null) continue;
						const serialized = typeof remoteData[key] === "string"
							? remoteData[key]
							: JSON.stringify(remoteData[key]);
						if (localStorage.getItem(key) !== serialized) {
							localStorage.setItem(key, serialized);
							changed = true;
						}
					}
					localStorage.setItem(SYNC_TS_KEY, String(remoteUpdatedAt || Date.now()));
					lastSyncSnapshotRef.current = JSON.stringify(readSyncPayload());
					if (changed) {
						setEffectiveTheme(applyAllShellPrefs());
						window.dispatchEvent(new Event("mathlabos-shell"));
						window.dispatchEvent(new Event("storage"));
					}
				}
			} catch {}
		}

		function scheduleCloudPush() {
			const snapshot = JSON.stringify(readSyncPayload());
			if (snapshot === lastSyncSnapshotRef.current) return;
			if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
			syncTimerRef.current = setTimeout(async () => {
				if (cancelled) return;
				const payload = readSyncPayload();
				const nextSnap = JSON.stringify(payload);
				if (nextSnap === lastSyncSnapshotRef.current) return;
				const updatedAt = Date.now();
				try {
					const res = await fetch("/api/os/sync", {
						method: "PUT",
						credentials: "same-origin",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ data: payload, updatedAt }),
					});
					if (res.ok) {
						lastSyncSnapshotRef.current = nextSnap;
						localStorage.setItem(SYNC_TS_KEY, String(updatedAt));
					}
				} catch {}
			}, 2000);
		}

		hydrateFromCloud();
		const watchEvents = ["storage", "mathlabos-shell", "mathlabos-theme", "mathlabos-a11y"];
		for (const ev of watchEvents) window.addEventListener(ev, scheduleCloudPush);
		const pollId = setInterval(scheduleCloudPush, 3000);

		return () => {
			cancelled = true;
			if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
			for (const ev of watchEvents) window.removeEventListener(ev, scheduleCloudPush);
			clearInterval(pollId);
		};
	}, [account]);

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

	// The registry hides admin/mod apps from everyone who isn't an admin/mod.
	useEffect(() => {
		setViewerIsAdmin(isAdmin === true);
		if (isAdmin) setViewerIsModerator(true);
		fetch("/api/me", { credentials: "same-origin" })
			.then((r) => (r.ok ? r.json() : null))
			.then((d) => {
				if (d) setViewerIsModerator(d.isModerator === true || d.role === "mod" || d.isAdmin === true);
			})
			.catch(() => {});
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
