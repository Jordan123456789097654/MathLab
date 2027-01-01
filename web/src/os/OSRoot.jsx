// OSRoot: boot → lock → desktop. Entry point for MathLabOS.

import { useEffect, useRef, useState } from "react";
import { WindowManagerProvider, useWindows, useWindowShortcuts } from "./windows/WindowManager.jsx";
import WindowFrame from "./windows/WindowFrame.jsx";
import Overview, { WindowSwitcher } from "./windows/Overview.jsx";
import { NotificationsProvider, useNotifications } from "./shell/Notifications.jsx";
import { setKilled } from "./apps/killed.js";
import { toggleDictation } from "./dictation.js";
import { usePerfMode } from "./perf.js";
import { setViewerIsAdmin, setViewerIsModerator, setSafeMode, setBetaUnlocked, appById, APPS } from "./apps/registry.js";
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
import "./desktop-refresh.css";
import OsErrorBoundary from "./shell/OsErrorBoundary.jsx";
import { autoUpdateInstalledApps } from "./apps/autoUpdate.js";
import { initCloseWarning } from "./closeWarning.js";
import { applyTabCloak, getSavedCloakId, installCloakObserver, syncTabCloakFromAccount } from "../lib/tabCloak.js";
import { applyThemeCursor } from "./themeCursors.js";
import { api } from "../lib/api.js";
import { chatRealtime } from "../chat2/ChatRealtime.js";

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
	amber:  { dark: "#fdd663", light: "#e37400" },
	teal:   { dark: "#78d9ec", light: "#007b83" },
	pink:   { dark: "#ff8bcb", light: "#d01884" },
};

const CORNER_RADIUS_PX = {
	sharp: "2px",
	rounded: "12px",
	pill: "22px",
};

function isFocusModeActive() {
	try {
		const raw = JSON.parse(localStorage.getItem("mathlabos-focus-v1") || "null");
		if (!raw || !raw.active) return false;
		if (raw.endsAt && Date.now() >= raw.endsAt) return false;
		return true;
	} catch {
		return false;
	}
}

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

	window.__mathlabCustomIcons = shell.customTheme?.customIcons || null;

	applyThemeCursor(shell.customTheme || null);

	const customCssText = typeof shell.customTheme?.customCss === "string" ? shell.customTheme.customCss.trim() : "";
	let customStyleEl = document.getElementById("mathlab-theme-custom-css");
	if (customCssText) {
		if (!customStyleEl) {
			customStyleEl = document.createElement("style");
			customStyleEl.id = "mathlab-theme-custom-css";
			document.head.appendChild(customStyleEl);
		}
		customStyleEl.textContent = customCssText;
	} else if (customStyleEl) {
		customStyleEl.textContent = "";
	}

	const osRoot = document.querySelector(".os-root");
	if (osRoot) {
		osRoot.setAttribute("data-titlebar-style", shell.customTheme?.titlebarStyle || "chromeos");
		const ct = shell.customTheme;
		if (ct && typeof ct === "object") {
			if (ct.accentColor) osRoot.style.setProperty("--os-accent", ct.accentColor);
			else osRoot.style.removeProperty("--os-accent");
			if (ct.bgColor) osRoot.style.setProperty("--os-bg", ct.bgColor);
			else osRoot.style.removeProperty("--os-bg");
			if (ct.surfaceColor) osRoot.style.setProperty("--os-surface", ct.surfaceColor);
			else osRoot.style.removeProperty("--os-surface");
			if (ct.textColor) osRoot.style.setProperty("--os-text", ct.textColor);
			else osRoot.style.removeProperty("--os-text");
			if (ct.borderColor) osRoot.style.setProperty("--os-border", ct.borderColor);
			else osRoot.style.removeProperty("--os-border");
			if (ct.mutedTextColor) osRoot.style.setProperty("--os-text-muted", ct.mutedTextColor);
			else osRoot.style.removeProperty("--os-text-muted");
			if (ct.shelfBgColor) osRoot.style.setProperty("--os-shelf-bg", ct.shelfBgColor);
			else osRoot.style.removeProperty("--os-shelf-bg");
			if (ct.windowTitlebarColor) osRoot.style.setProperty("--os-titlebar-bg", ct.windowTitlebarColor);
			else osRoot.style.removeProperty("--os-titlebar-bg");

			if (ct.windowOpacity !== undefined && ct.windowOpacity !== null) {
				const wo = Math.max(0.65, Math.min(1, Number(ct.windowOpacity)));
				if (Number.isFinite(wo)) osRoot.style.setProperty("--os-window-opacity", String(wo));
				else osRoot.style.removeProperty("--os-window-opacity");
			} else {
				osRoot.style.removeProperty("--os-window-opacity");
			}

			if (ct.shelfOpacity !== undefined && ct.shelfOpacity !== null) {
				const so = Math.max(0.3, Math.min(1, Number(ct.shelfOpacity)));
				if (Number.isFinite(so)) osRoot.style.setProperty("--os-shelf-opacity", String(so));
				else osRoot.style.removeProperty("--os-shelf-opacity");
			} else {
				osRoot.style.removeProperty("--os-shelf-opacity");
			}

			if (ct.windowBorderWidth !== undefined && ct.windowBorderWidth !== null) {
				const bw = Math.max(0, Math.min(3, Number(ct.windowBorderWidth)));
				if (Number.isFinite(bw)) osRoot.style.setProperty("--os-window-border-w", `${bw}px`);
				else osRoot.style.removeProperty("--os-window-border-w");
			} else {
				osRoot.style.removeProperty("--os-window-border-w");
			}

			if (ct.shelfStyle && ["bar", "floating", "pill"].includes(ct.shelfStyle)) {
				osRoot.setAttribute("data-shelf-style", ct.shelfStyle);
			} else {
				osRoot.removeAttribute("data-shelf-style");
			}

			if (ct.accentGlow) osRoot.setAttribute("data-accent-glow", "1");
			else osRoot.removeAttribute("data-accent-glow");

			if (ct.uiAnimationSpeed && ["normal", "snappy", "calm", "off"].includes(ct.uiAnimationSpeed)) {
				osRoot.setAttribute("data-anim-speed", ct.uiAnimationSpeed);
			} else {
				osRoot.removeAttribute("data-anim-speed");
			}
		} else {
			osRoot.style.removeProperty("--os-accent");
			osRoot.style.removeProperty("--os-bg");
			osRoot.style.removeProperty("--os-surface");
			osRoot.style.removeProperty("--os-text");
			osRoot.style.removeProperty("--os-border");
			osRoot.style.removeProperty("--os-text-muted");
			osRoot.style.removeProperty("--os-shelf-bg");
			osRoot.style.removeProperty("--os-titlebar-bg");
			osRoot.style.removeProperty("--os-window-opacity");
			osRoot.style.removeProperty("--os-shelf-opacity");
			osRoot.style.removeProperty("--os-window-border-w");
			osRoot.removeAttribute("data-shelf-style");
			osRoot.removeAttribute("data-accent-glow");
			osRoot.removeAttribute("data-anim-speed");
		}
	}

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

	const scalePct = Math.max(75, Math.min(150, Number(shell.fontScale ?? 90)));
	root.style.setProperty("--os-font-scale", (scalePct / 100).toFixed(2));
	root.style.zoom = "";

	if (shell.showSeconds) root.setAttribute("data-show-seconds", "1");
	else root.removeAttribute("data-show-seconds");

	if (shell.use24h) root.setAttribute("data-use24h", "1");
	else root.removeAttribute("data-use24h");

	if (shell.cursorSize) root.setAttribute("data-cursor-size", String(shell.cursorSize));
	else root.removeAttribute("data-cursor-size");

	const glassBlur = Number(shell.glassBlur ?? 12);
	root.style.setProperty("--os-glass-blur", `${Math.max(0, Math.min(24, glassBlur))}px`);

	const radiusPx = CORNER_RADIUS_PX[shell.cornerRadius] || CORNER_RADIUS_PX.rounded;
	root.style.setProperty("--os-window-radius", radiusPx);
	root.style.setProperty("--os-radius", radiusPx);

	const iconPack = shell.iconPack || "default";
	root.setAttribute("data-icon-pack", iconPack);

	if (shell.hideDesktopIcons !== false) root.setAttribute("data-hide-desktop-icons", "1");
	else root.removeAttribute("data-hide-desktop-icons");

	if (shell.hideWidgets) root.setAttribute("data-hide-widgets", "1");
	else root.removeAttribute("data-hide-widgets");

	if (shell.hideBellPill) root.setAttribute("data-hide-bell", "1");
	else root.removeAttribute("data-hide-bell");

	if (shell.desktopIconSize) root.setAttribute("data-desktop-icon-size", String(shell.desktopIconSize));
	else root.removeAttribute("data-desktop-icon-size");

	if (shell.windowShadow) root.setAttribute("data-window-shadow", String(shell.windowShadow));
	else root.removeAttribute("data-window-shadow");

	const dimPct = Math.max(0, Math.min(60, Number(shell.wallpaperDim ?? 0)));
	root.style.setProperty("--os-wallpaper-dim", (dimPct / 100).toFixed(2));

	const shelfHMap = { compact: "44px", default: "56px", large: "68px" };
	const shelfH = shelfHMap[shell.shelfSize] || "56px";
	root.style.setProperty("--os-shelf-h", shelfH);
	root.style.setProperty("--os-shelf-reserve", shell.autoHide ? "0px" : shelfH);

	const fontFamilyMap = {
		default: '"Google Sans", "Segoe UI", system-ui, sans-serif',
		rounded: 'ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, sans-serif',
		mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
	};
	root.style.setProperty("--os-font-family", fontFamilyMap[shell.fontFamily] || fontFamilyMap.default);

	if (shell.strongFocus) root.setAttribute("data-strong-focus", "1");
	else root.removeAttribute("data-strong-focus");

	if (shell.grayscale) root.setAttribute("data-grayscale", "1");
	else root.removeAttribute("data-grayscale");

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

// The welcome tutorial is tracked per-account on the server (`tutorialCompleted`).

// ---------------------------------------------------------------------------
// Wallpaper helpers — gradient index persisted, image URL kept in memory only
// ---------------------------------------------------------------------------

function loadWallpaper() {
	try {
		const p = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		if (p.wallpaperType === "custom-image" && p.customWallpaperImage) {
			return { type: "custom-image", url: p.customWallpaperImage };
		}
		if (p.wallpaperType === "custom" && p.customWallpaperCss) {
			return { type: "custom", css: p.customWallpaperCss };
		}
		if (p.wallpaperType === "dynamic" && p.dynamicWallpaper) {
			return { type: "dynamic", preset: p.dynamicWallpaper };
		}
		return { type: "gradient", index: Number(p.wallpaperIndex ?? 0) };
	} catch { return { type: "gradient", index: 0 }; }
}

function saveWallpaperPref(wp) {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		if (wp.type === "custom-image" && wp.url) {
			all.wallpaperType = "custom-image";
			all.customWallpaperImage = wp.url;
		} else if (wp.type === "custom" && wp.css) {
			all.wallpaperType = "custom";
			all.customWallpaperCss = wp.css;
		} else if (wp.type === "dynamic") {
			all.wallpaperType = "dynamic";
			all.dynamicWallpaper = wp.preset || "waves";
		} else if (wp.type === "gradient") {
			all.wallpaperType = "gradient";
			all.wallpaperIndex = wp.index;
		}
		localStorage.setItem("mathlabos-shell-v1", JSON.stringify(all));
	} catch {}
}

// ---------------------------------------------------------------------------
// Desktop layer — must live inside WindowManagerProvider to use useWindows()
// ---------------------------------------------------------------------------

function DesktopLayer({ account, onLock, onExit, hidden, betaUnlocked, onExitBeta }) {
	const { windows, openApp, closeWindow, switcher = null } = useWindows();
	const { notify } = useNotifications();
	const [airdropOffer, setAirdropOffer] = useState(null);
	const [liveAlert, setLiveAlert] = useState(null);
	const [kickedReason, setKickedReason] = useState(null);
	useWindowShortcuts(); // wires Alt+Tab → cycleFocus / switcher

	// Auto-claim daily MathPoints streak on desktop mount/sign-in
	const dailyClaimedRef = useRef(false);
	useEffect(() => {
		if (hidden || dailyClaimedRef.current) return;
		dailyClaimedRef.current = true;
		api("POST", "/api/shop/daily-claim")
			.then((res) => {
				if (res && res.claimed === true) {
					const day = res.streak ?? res.day ?? 1;
					const reward = res.reward ?? res.points ?? res.amount ?? 0;
					notify({
						title: `Daily Streak: Day ${day}!`,
						body: `+${reward} MathPoints`,
						appId: "shop",
						action: { appId: "shop", label: "Open Shop" },
					});
				}
			})
			.catch(() => {});
	}, [hidden, notify]);

	// Notify user when Focus Mode blocks a distracting app
	useEffect(() => {
		function onFocusBlocked(e) {
			const title = e.detail?.title || "This app";
			notify({
				title: "Focus Mode Active",
				body: `${title} is blocked while Focus Mode is on. Turn off Focus Mode in Quick Settings to open it.`,
			});
		}
		window.addEventListener("mathlabos-focus-blocked", onFocusBlocked);
		return () => window.removeEventListener("mathlabos-focus-blocked", onFocusBlocked);
	}, [notify]);

	// Realtime AirDrop offers, admin live alerts, and session kicks
	useEffect(() => {
		function handleEvent(ev) {
			if (!ev || typeof ev !== "object") return;
			if (ev.type === "airdrop_offer") {
				if (ev.to && ev.to !== "nearby" && account && ev.to !== account) return;
				if (ev.from && account && ev.from === account && ev.to !== account) return;
				setAirdropOffer({
					id: ev.id || String(Date.now()),
					from: ev.from || "Nearby User",
					title: ev.title || ev.filename || "Shared Item",
					url: ev.url || "",
					content: ev.content || "",
				});
			} else if (ev.type === "live_alert") {
				if (ev.fullscreen || ev.urgent) {
					setLiveAlert({
						title: ev.title || "Administrator Alert",
						message: ev.message || ev.text || "",
						from: ev.from || "Admin",
					});
				} else {
					notify({
						title: ev.title || "Administrator Alert",
						body: ev.message || ev.text || "",
					});
				}
			} else if (ev.type === "session_kick") {
				setKickedReason(ev.reason || "Your session was terminated by an administrator.");
			}
		}

		chatRealtime.connect();
		const unsub = chatRealtime.subscribe(handleEvent);
		const onCustomAirdrop = (e) => handleEvent({ type: "airdrop_offer", ...(e.detail || {}) });
		const onCustomAlert = (e) => handleEvent({ type: "live_alert", ...(e.detail || {}) });
		const onCustomKick = (e) => handleEvent({ type: "session_kick", ...(e.detail || {}) });

		window.addEventListener("mathlabos-airdrop-offer", onCustomAirdrop);
		window.addEventListener("mathlabos-live-alert", onCustomAlert);
		window.addEventListener("mathlabos-session-kick", onCustomKick);
		return () => {
			unsub();
			chatRealtime.disconnect();
			window.removeEventListener("mathlabos-airdrop-offer", onCustomAirdrop);
			window.removeEventListener("mathlabos-live-alert", onCustomAlert);
			window.removeEventListener("mathlabos-session-kick", onCustomKick);
		};
	}, [account, notify]);

	async function acceptAirdrop() {
		if (!airdropOffer) return;
		const offer = airdropOffer;
		setAirdropOffer(null);
		if (offer.url) {
			openApp("browser", { url: offer.url });
			notify({ title: "AirDrop Accepted", body: `Opened ${offer.title} in Browser.` });
			return;
		}
		const filename = `${(offer.title || "airdrop-note").replace(/[^a-zA-Z0-9._-]+/g, "_")}.txt`;
		const bodyText = offer.content || offer.title || "";
		try {
			await fetch("/api/os/files", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ name: filename, content: bodyText }),
			});
		} catch {}
		notify({ title: "AirDrop Saved", body: `Saved "${filename}" to Files.`, appId: "files", action: { appId: "files", label: "Open Files" } });
	}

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

				if (meRes && Array.isArray(meRes.pendingSupportChats) && meRes.pendingSupportChats.length > 0) {
					for (const sc of meRes.pendingSupportChats) {
						if (!sc?.id || !sc.openRequestedForUser) continue;
						const seenKey = "staffchat-open:" + sc.id + ":" + (sc.updatedAt || "");
						if (seenChatsRef.current.has(seenKey)) continue;
						seenChatsRef.current.add(seenKey);
						openApp("staffchat", { chatId: sc.id, autoOpened: true });
						notify({
							title: `Staff message from ${sc.admin || "Admin"}`,
							body: sc.reason || "An administrator opened a live chat with you.",
							appId: "staffchat",
							action: { appId: "staffchat", label: "Open Staff Chat" },
						});
						fetch(`/api/support-chats/${encodeURIComponent(sc.id)}/ack-open`, {
							method: "POST",
							credentials: "same-origin",
						}).catch(() => {});
					}
				}

				if (chatRes && typeof chatRes === "object" && !isFocusModeActive()) {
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

	// Close any open betaOnly windows when beta is locked.
	useEffect(() => {
		if (betaUnlocked) return;
		for (const w of windows) {
			const desc = APPS.find((a) => a.id === w.appId);
			if (desc?.betaOnly) closeWindow(w.id);
		}
	}, [betaUnlocked, windows, closeWindow]);

	const [launcherOpen, setLauncherOpen] = useState(false);
	const [tourOpen, setTourOpen] = useState(false);
	useEffect(() => {
		if (!account) {
			setTourOpen(false);
			return;
		}
		let cancelled = false;
		api("GET", "/api/me")
			.then((me) => {
				if (!cancelled && me && me.tutorialCompleted !== true) {
					setTourOpen(true);
				}
			})
			.catch(() => {});
		const onReplayTour = () => setTourOpen(true);
		window.addEventListener("mathlabos-replay-tour", onReplayTour);
		return () => {
			cancelled = true;
			window.removeEventListener("mathlabos-replay-tour", onReplayTour);
		};
	}, [account]);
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
		if (wp.type === "gradient" || wp.type === "dynamic" || wp.type === "custom" || wp.type === "custom-image") {
			saveWallpaperPref(wp);
			window.dispatchEvent(new CustomEvent("mathlabos-shell", {
				detail: wp.type === "custom-image"
					? { wallpaperType: "custom-image", customWallpaperImage: wp.url }
					: wp.type === "custom"
						? { wallpaperType: "custom", customWallpaperCss: wp.css }
						: wp.type === "dynamic"
							? { wallpaperType: "dynamic", dynamicWallpaper: wp.preset }
							: { wallpaperType: "gradient", wallpaperIndex: wp.index },
			}));
		}
	}

	// Keep wallpaper synced if Cloud Sync or another tab updates mathlabos-shell-v1.
	useEffect(() => {
		function onShellSync() {
			const next = loadWallpaper();
			setWallpaper(prev => (
				prev.type === next.type && prev.index === next.index && prev.preset === next.preset && prev.css === next.css && prev.url === next.url
					? prev
					: next
			));
		}
		window.addEventListener("mathlabos-shell", onShellSync);
		window.addEventListener("storage", onShellSync);
		return () => {
			window.removeEventListener("mathlabos-shell", onShellSync);
			window.removeEventListener("storage", onShellSync);
		};
	}, []);

	// Keyboard shortcuts for the launcher and task manager.
	useEffect(() => {
		if (hidden) return undefined;
		function onKey(e) {
			if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyP") {
				e.preventDefault();
				setLauncherOpen((open) => !open);
				return;
			}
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
				betaUnlocked={betaUnlocked}
				onExitBeta={onExitBeta}
			/>

			{launcherOpen && (
				<Launcher
					openApp={handleOpenApp}
					onCommand={(id) => {
						if (id === "overview") setOverviewOpen(true);
						if (id === "lock") onLock();
					}}
					onClose={() => setLauncherOpen(false)}
					betaUnlocked={betaUnlocked}
				/>
			)}

			<Overview open={overviewOpen} onClose={() => setOverviewOpen(false)} />

			{switcher && <WindowSwitcher />}

			<StorageWatch />

			{tourOpen && <Tour account={account} onDone={() => setTourOpen(false)} />}

			<HolidayPopup account={account} />

			{/* AirDrop Offer Toast */}
			{airdropOffer && (
				<div className="os-airdrop-toast" role="dialog" aria-label="Incoming AirDrop">
					<div className="os-airdrop-toast-title">AirDrop from {airdropOffer.from}</div>
					<div className="os-airdrop-toast-body">
						{airdropOffer.title}
						{airdropOffer.url ? ` (${airdropOffer.url})` : ""}
					</div>
					<div className="os-airdrop-toast-actions">
						<button type="button" className="os-airdrop-btn os-airdrop-btn--accept" onClick={acceptAirdrop}>
							{airdropOffer.url ? "Open Link" : "Save to Files"}
						</button>
						<button type="button" className="os-airdrop-btn" onClick={() => setAirdropOffer(null)}>
							Decline
						</button>
					</div>
				</div>
			)}

			{/* Full-screen Admin Live Alert */}
			{liveAlert && (
				<div className="os-live-alert-overlay" role="alertdialog" aria-modal="true">
					<div className="os-live-alert-card">
						<div className="os-live-alert-badge">Administrator Alert</div>
						<h2>{liveAlert.title}</h2>
						<p>{liveAlert.message}</p>
						<button type="button" className="os-live-alert-btn" onClick={() => setLiveAlert(null)}>
							Acknowledge
						</button>
					</div>
				</div>
			)}

			{/* Forced Session Kick Overlay */}
			{kickedReason && (
				<div className="os-live-alert-overlay" role="alertdialog" aria-modal="true">
					<div className="os-live-alert-card os-live-alert-card--kick">
						<div className="os-live-alert-badge">Session Ended</div>
						<h2>You have been signed out</h2>
						<p>{kickedReason}</p>
						<button type="button" className="os-live-alert-btn" onClick={() => onExit?.()}>
							Return to Sign In
						</button>
					</div>
				</div>
			)}
		</div>
	);
}

// ---------------------------------------------------------------------------
// OSRoot — the public export
// ---------------------------------------------------------------------------

function OSRootInner({ account, isAdmin, onExit }) {
	useEffect(() => { autoUpdateInstalledApps().catch(() => {}); }, []);
	useEffect(() => initCloseWarning(), []);
	useEffect(() => {
		applyTabCloak(getSavedCloakId(), { syncServer: false });
		syncTabCloakFromAccount();
		return installCloakObserver();
	}, []);
	const [safeNeeded] = useState(() => new URLSearchParams(window.location.search).get("safe") === "1" || crashCount() >= CRASH_LIMIT);
	const [phase, setPhase] = useState(() => (safeNeeded ? "safe" : "boot")); // "safe" | "boot" | "lock" | "desktop"
	const [effectiveTheme, setEffectiveTheme] = useState(() => applyAllShellPrefs());
	const [betaUnlocked, setBetaState] = useState(false);

	useEffect(() => {
		let cancelled = false;
		fetch("/api/config", { credentials: "same-origin" })
			.then((r) => (r.ok ? r.json() : null))
			.then((cfg) => {
				if (cancelled || !cfg) return;
				const unlocked = Boolean(cfg.betaUnlocked);
				setBetaState(unlocked);
				window.__mathlabBetaUnlocked = unlocked;
				setBetaUnlocked(unlocked);
			})
			.catch(() => {});
		return () => { cancelled = true; };
	}, []);

	async function handleExitBeta() {
		try {
			await fetch("/api/beta/lock", { method: "POST", credentials: "same-origin" });
		} catch {}
		setBetaState(false);
		window.__mathlabBetaUnlocked = false;
		setBetaUnlocked(false);
	}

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

	// Idle auto-lock: configurable in Settings (defaults to 10 minutes; 0 = Off).
	useEffect(() => {
		if (phase !== "desktop") return undefined;
		let idleMin = 10;
		try {
			const s = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
			if (typeof s.autoLockMin === "number") idleMin = s.autoLockMin;
		} catch {}
		const onShell = (e) => {
			if (typeof e.detail?.autoLockMin === "number") idleMin = e.detail.autoLockMin;
		};
		window.addEventListener("mathlabos-shell", onShell);
		let last = Date.now();
		const bump = () => { last = Date.now(); };
		const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"];
		for (const e of events) window.addEventListener(e, bump, { passive: true });
		const timer = setInterval(() => {
			if (idleMin > 0 && Date.now() - last >= idleMin * 60 * 1000) setPhase("lock");
		}, 15 * 1000);
		return () => {
			window.removeEventListener("mathlabos-shell", onShell);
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
						onExit={onExit}
						hidden={phase === "lock"}
						betaUnlocked={betaUnlocked}
						onExitBeta={handleExitBeta}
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
