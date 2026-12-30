import { workArea } from "./workArea.js";
import { createContext, useContext, useCallback, useEffect, useState } from "react";
import { appById } from "../apps/registry.js";
import { isComingSoon } from "../apps/comingSoon.js";
import { isKilled } from "../apps/killed.js";

const WindowsContext = createContext(null);

const STORAGE_KEY = "mathlabos-windows-v1";
const DESKS_KEY = "mathlabos-desks-v1";
const ACTIVE_DESK_KEY = "mathlabos-active-desk-v1";
const FOCUS_KEY = "mathlabos-focus-v1";
const MAX_DESKS = 4;

const DISTRACTING_APPS = new Set([
	"games", "chat", "arcade", "forum",
	"snake", "game2048", "minesweeper", "tictactoe", "memory", "typing",
	"flappy", "breakout", "reaction", "asteroids", "aim", "whack", "simon",
	"piano", "drums", "synth", "dice", "eightball", "puzzle",
]);

function isFocusActive() {
	try {
		const raw = JSON.parse(localStorage.getItem(FOCUS_KEY) || "null");
		if (!raw || !raw.active) return false;
		if (raw.endsAt && Date.now() >= raw.endsAt) return false;
		return true;
	} catch {
		return false;
	}
}

let gId = 1;

function normalizeZ(ws) {
	const sorted = [...ws].sort((a, b) => a.z - b.z);
	const rank = new Map();
	sorted.forEach((w, i) => rank.set(w.id, i + 1));
	return ws.map((w) => ({ ...w, z: rank.get(w.id) || 1 }));
}

function bringToFront(ws, id) {
	const target = ws.find((w) => w.id === id);
	if (!target) return ws;
	const maxZ = ws.reduce((m, w) => Math.max(m, w.z), 0);
	if (target.z === maxZ && maxZ <= 200) return ws;
	const next = ws.map((w) => (w.id === id ? { ...w, z: maxZ + 1 } : w));
	return normalizeZ(next);
}

export function clampWindowPos(x, y, w = 800) {
	const wa = workArea();
	return {
		x: Math.max(-(w - 100), Math.min(wa.w - 100, x)),
		y: Math.max(0, Math.min(wa.h - 40, y)),
	};
}

function loadDesks() {
	try {
		const saved = JSON.parse(localStorage.getItem(DESKS_KEY) || "null");
		if (Array.isArray(saved) && saved.length > 0) return saved.slice(0, MAX_DESKS);
	} catch {}
	return [
		{ id: "desk-1", name: "Desk 1 (School)" },
		{ id: "desk-2", name: "Desk 2 (Chill)" },
	];
}

function loadFromStorage() {
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
		if (!Array.isArray(saved)) return [];
		const wa = workArea();
		const wins = saved.map((s, i) => {
			const app = appById(s.appId);
			if (!app) return null;
			const w = Math.min(Math.max(320, s.w ?? 860), Math.max(320, wa.w - 16));
			const h = Math.min(Math.max(220, s.h ?? 600), Math.max(220, wa.h - 16));
			const { x, y } = clampWindowPos(s.x ?? 100, s.y ?? 48, w);
			return {
				id:        String(s.id ?? gId++),
				appId:     s.appId,
				title:     app.title,
				deskId:    s.deskId || "desk-1",
				x,
				y,
				w,
				h,
				minimized: Boolean(s.minimized),
				maximized: Boolean(s.maximized),
				snap:      s.snap || null,
				pinnedTop: Boolean(s.pinnedTop),
				opacity:   typeof s.opacity === "number" ? Math.min(1, Math.max(0.35, s.opacity)) : 1,
				z:         i + 1,
				props:     s.props ?? {},
			};
		}).filter(Boolean);
		if (wins.length) {
			gId = Math.max(...wins.map((w) => parseInt(w.id, 10) || 0)) + 1;
		}
		return normalizeZ(wins);
	} catch {
		return [];
	}
}

function saveToStorage(windows) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(
			windows.map((w) => ({
				id: w.id, appId: w.appId, deskId: w.deskId || "desk-1",
				x: w.x, y: w.y, w: w.w, h: w.h,
				minimized: w.minimized, maximized: w.maximized, snap: w.snap,
				pinnedTop: Boolean(w.pinnedTop),
				opacity: typeof w.opacity === "number" ? w.opacity : 1,
				props: w.props,
			}))
		));
	} catch {}
}

function defaultSizeFor(appId, wa) {
	const app = appById(appId);
	const map = {
		browser: { w: Math.min(1160, wa.w - 36), h: Math.min(760, wa.h - 24) },
		chat: { w: Math.min(980, wa.w - 40), h: Math.min(680, wa.h - 28) },
		settings: { w: Math.min(920, wa.w - 40), h: Math.min(660, wa.h - 28) },
		files: { w: Math.min(900, wa.w - 40), h: Math.min(620, wa.h - 28) },
		vsstudio: { w: Math.min(1040, wa.w - 40), h: Math.min(700, wa.h - 28) },
		calculator: { w: 380, h: 540 },
		clock: { w: 460, h: 520 },
		terminal: { w: 740, h: 480 },
	};
	const pref = app?.defaultSize || map[appId] || { w: 860, h: 600 };
	return {
		w: Math.max(320, Math.min(pref.w, wa.w - 20)),
		h: Math.max(220, Math.min(pref.h, wa.h - 20)),
	};
}

export function WindowManagerProvider({ children }) {
	const [desks, setDesks] = useState(loadDesks);
	const [activeDeskId, setActiveDeskId] = useState(() => {
		try {
			const saved = localStorage.getItem(ACTIVE_DESK_KEY);
			return desks.some((desk) => desk.id === saved) ? saved : desks[0].id;
		} catch { return desks[0].id; }
	});
	const [windows, setWindows] = useState(loadFromStorage);
	const [viewportTick, setViewportTick] = useState(0);
	const [switcher, setSwitcher] = useState(null);

	useEffect(() => { saveToStorage(windows); }, [windows]);
	useEffect(() => {
		try { localStorage.setItem(ACTIVE_DESK_KEY, activeDeskId); } catch {}
	}, [activeDeskId]);
	useEffect(() => {
		try { localStorage.setItem(DESKS_KEY, JSON.stringify(desks)); } catch {}
	}, [desks]);

	useEffect(() => {
		function onResize() {
			setViewportTick((t) => t + 1);
			setWindows((ws) => ws.map((w) => {
				const { x, y } = clampWindowPos(w.x, w.y, w.w);
				if (x === w.x && y === w.y) return w;
				return { ...w, x, y };
			}));
		}
		window.addEventListener("resize", onResize);
		window.addEventListener("mathlabos-shell", onResize);
		return () => {
			window.removeEventListener("resize", onResize);
			window.removeEventListener("mathlabos-shell", onResize);
		};
	}, []);

	const addDesk = useCallback(() => {
		setDesks((prev) => {
			if (prev.length >= MAX_DESKS) return prev;
			const num = prev.length + 1;
			const id = "desk-" + Date.now().toString(36);
			const next = [...prev, { id, name: `Desk ${num}` }];
			setActiveDeskId(id);
			return next;
		});
	}, []);

	const removeDesk = useCallback((deskId) => {
		setDesks((prev) => {
			if (prev.length <= 1) return prev;
			const remaining = prev.filter((d) => d.id !== deskId);
			const fallbackId = remaining[0].id;
			setWindows((ws) => ws.map((w) => (w.deskId === deskId ? { ...w, deskId: fallbackId } : w)));
			setActiveDeskId((cur) => (cur === deskId ? fallbackId : cur));
			return remaining;
		});
	}, []);

	const switchDesk = useCallback((deskId) => {
		setActiveDeskId(deskId);
	}, []);

	const moveWindowToDesk = useCallback((winId, deskId) => {
		setWindows((ws) => ws.map((w) => (w.id === winId ? { ...w, deskId } : w)));
	}, []);

	const openApp = useCallback((appId, props = {}) => {
		const app = appById(appId);
		if (!app) return null;
		if (isComingSoon(appId) || isKilled(appId)) return null;
		if (DISTRACTING_APPS.has(appId) && isFocusActive()) {
			window.dispatchEvent(new CustomEvent("mathlabos-focus-blocked", {
				detail: { appId, title: app.title },
			}));
			return null;
		}
		const id = String(gId++);
		const wa = workArea();
		const { w, h } = defaultSizeFor(appId, wa);
		const off = ((parseInt(id, 10) || 1) % 7) * 22;
		const x = Math.max(8, Math.min(wa.w - w - 8, Math.floor((wa.w - w) / 2) + off - 44));
		const y = Math.max(8, Math.min(wa.h - h - 8, Math.floor((wa.h - h) / 2) + off - 30));
		const startMax = appId === "browser" && wa.w <= 1024;
		setWindows((ws) => {
			const maxZ = ws.reduce((m, item) => Math.max(m, item.z), 0);
			const win = {
				id, appId, title: app.title, deskId: activeDeskId,
				x, y, w, h,
				minimized: false, maximized: startMax, snap: null,
				pinnedTop: false, opacity: 1,
				z: maxZ + 1, props,
			};
			return normalizeZ([...ws, win]);
		});
		fetch("/api/logs/app", {
			method: "POST",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ appId, title: app.title }),
		}).catch(() => {});
		return id;
	}, [activeDeskId]);

	const focusWindow = useCallback((id) => {
		setWindows((ws) => {
			const target = ws.find((w) => w.id === id);
			if (!target) return ws;
			if (target.deskId && target.deskId !== activeDeskId) {
				setActiveDeskId(target.deskId);
			}
			const next = target.minimized
				? ws.map((w) => (w.id === id ? { ...w, minimized: false } : w))
				: ws;
			return bringToFront(next, id);
		});
	}, [activeDeskId]);

	const closeWindow = useCallback((id) => {
		setWindows((ws) => normalizeZ(ws.filter((w) => w.id !== id)));
	}, []);

	const minimizeWindow = useCallback((id) => {
		setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
	}, []);

	const restoreWindow = useCallback((id) => {
		setWindows((ws) => {
			const next = ws.map((w) => (w.id === id ? { ...w, minimized: false } : w));
			return bringToFront(next, id);
		});
	}, []);

	const toggleMaximize = useCallback((id) => {
		setWindows((ws) => {
			const next = ws.map((w) => (w.id === id ? { ...w, maximized: !w.maximized, snap: null, minimized: false } : w));
			return bringToFront(next, id);
		});
	}, []);

	const moveWindow = useCallback((id, x, y) => {
		setWindows((ws) => ws.map((w) => {
			if (w.id !== id) return w;
			const clamped = clampWindowPos(x, y, w.w);
			return { ...w, x: clamped.x, y: clamped.y, snap: null, maximized: false };
		}));
	}, []);

	const resizeWindow = useCallback((id, nw, nh) => {
		setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, w: Math.max(320, nw), h: Math.max(220, nh) } : w)));
	}, []);

	const snapWindow = useCallback((id, preset) => {
		const valid = new Set(["left", "right", "max", "tl", "tr", "bl", "br", "third-1", "third-2", "third-3"]);
		const zone = valid.has(preset) ? preset : "max";
		setWindows((ws) => {
			const next = ws.map((w) => (w.id === id ? { ...w, snap: zone, maximized: zone === "max", minimized: false } : w));
			return bringToFront(next, id);
		});
	}, []);

	const cycleFocus = useCallback((reverse = false) => {
		setWindows((ws) => {
			const deskWins = ws.filter((w) => (w.deskId || "desk-1") === activeDeskId);
			if (deskWins.length < 2) return ws;
			const mru = [...deskWins].sort((a, b) => b.z - a.z);
			setSwitcher((cur) => {
				if (!cur) {
					const ids = mru.map((w) => w.id);
					return { ids, index: reverse ? ids.length - 1 : 1 };
				}
				const len = cur.ids.length;
				const nextIdx = (cur.index + (reverse ? -1 : 1) + len) % len;
				return { ...cur, index: nextIdx };
			});
			return ws;
		});
	}, [activeDeskId]);

	const commitSwitcher = useCallback(() => {
		setSwitcher((cur) => {
			if (!cur) return null;
			const chosenId = cur.ids[cur.index];
			if (chosenId) focusWindow(chosenId);
			return null;
		});
	}, [focusWindow]);

	const cancelSwitcher = useCallback(() => setSwitcher(null), []);

	const togglePinTop = useCallback((id) => {
		setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, pinnedTop: !w.pinnedTop } : w)));
	}, []);

	const setWindowOpacity = useCallback((id, opacity) => {
		const clamped = Math.min(1, Math.max(0.35, Number(opacity) || 1));
		setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, opacity: clamped } : w)));
	}, []);

	const endTask = closeWindow;

	const ctx = {
		windows,
		desks,
		activeDeskId,
		viewportTick,
		switcher,
		addDesk,
		removeDesk,
		switchDesk,
		moveWindowToDesk,
		openApp,
		focusWindow,
		closeWindow,
		minimizeWindow,
		restoreWindow,
		toggleMaximize,
		moveWindow,
		resizeWindow,
		snapWindow,
		togglePinTop,
		setWindowOpacity,
		cycleFocus,
		commitSwitcher,
		cancelSwitcher,
		endTask,
	};

	return (
		<WindowsContext.Provider value={ctx}>
			{children}
		</WindowsContext.Provider>
	);
}

export function useWindows() {
	const ctx = useContext(WindowsContext);
	if (!ctx) throw new Error("useWindows must be used inside WindowManagerProvider");
	return ctx;
}

export function useWindowShortcuts() {
	const {
		windows, desks, activeDeskId, switcher,
		cycleFocus, commitSwitcher, cancelSwitcher,
		snapWindow, toggleMaximize, minimizeWindow, switchDesk,
	} = useWindows();

	useEffect(() => {
		function onKeyDown(e) {
			if (e.altKey && !e.ctrlKey && e.key === "Tab") {
				e.preventDefault();
				cycleFocus(e.shiftKey);
				return;
			}
			if (e.key === "Escape" && switcher) {
				e.preventDefault();
				cancelSwitcher();
				return;
			}
			if (
				(e.ctrlKey && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
				(e.ctrlKey && e.shiftKey && (e.code === "BracketLeft" || e.code === "BracketRight" || e.key === "[" || e.key === "]" || e.key === "{" || e.key === "}"))
			) {
				if (desks.length > 1) {
					e.preventDefault();
					const idx = desks.findIndex((d) => d.id === activeDeskId);
					const dir = (e.key === "ArrowRight" || e.code === "BracketRight" || e.key === "]" || e.key === "}") ? 1 : -1;
					const next = desks[(idx + dir + desks.length) % desks.length];
					if (next) switchDesk(next.id);
				}
				return;
			}
			if (e.altKey && !e.ctrlKey && !e.shiftKey) {
				const tag = e.target?.tagName;
				if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;
				const activeWins = windows.filter((w) => !w.minimized && (w.deskId || "desk-1") === activeDeskId);
				if (!activeWins.length) return;
				const top = [...activeWins].sort((a, b) => b.z - a.z)[0];
				if (e.key === "[" || e.key === "ArrowLeft") {
					e.preventDefault();
					snapWindow(top.id, "left");
				} else if (e.key === "]" || e.key === "ArrowRight") {
					e.preventDefault();
					snapWindow(top.id, "right");
				} else if (e.key === "=" || e.key === "ArrowUp") {
					e.preventDefault();
					toggleMaximize(top.id);
				} else if (e.key === "-" || e.key === "ArrowDown") {
					e.preventDefault();
					if (top.maximized || top.snap) toggleMaximize(top.id);
					else minimizeWindow(top.id);
				}
			}
		}
		function onKeyUp(e) {
			if (e.key === "Alt" && switcher) {
				commitSwitcher();
			}
		}
		globalThis.addEventListener("keydown", onKeyDown);
		globalThis.addEventListener("keyup", onKeyUp);
		return () => {
			globalThis.removeEventListener("keydown", onKeyDown);
			globalThis.removeEventListener("keyup", onKeyUp);
		};
	}, [windows, desks, activeDeskId, switcher, cycleFocus, commitSwitcher, cancelSwitcher, snapWindow, toggleMaximize, minimizeWindow, switchDesk]);
}
