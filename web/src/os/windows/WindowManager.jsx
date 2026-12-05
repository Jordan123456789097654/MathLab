import { workArea } from "./workArea.js";
import { createContext, useContext, useCallback, useEffect, useState } from "react";
import { appById } from "../apps/registry.js";
import { isComingSoon } from "../apps/comingSoon.js";
import { isKilled } from "../apps/killed.js";

const WindowsContext = createContext(null);

const STORAGE_KEY = "mathlabos-windows-v1";

// Module-level counters; fine because only one provider mounts at a time.
let gId = 1;
let gZ  = 1;

function clampPos(x, y) {
	const vw = globalThis.innerWidth  || 1280;
	const vh = globalThis.innerHeight || 800;
	return {
		x: Math.max(-200, Math.min(vw - 120, x)),
		y: Math.max(0,    Math.min(workArea().h - 40, y)),
	};
}

function loadFromStorage() {
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
		if (!Array.isArray(saved)) return [];
		const wins = saved.map((s, i) => {
			const app = appById(s.appId);
			if (!app) return null;
			const { x, y } = clampPos(s.x ?? 100, s.y ?? 60);
			return {
				id:        s.id ?? String(gId++),
				appId:     s.appId,
				title:     app.title,
				x,
				y,
				w:         Math.max(320, s.w ?? 800),
				h:         Math.max(200, s.h ?? 600),
				minimized: false,
				maximized: false,
				snap:      null,
				z:         i + 1,
				props:     s.props ?? {},
			};
		}).filter(Boolean);
		if (wins.length) {
			gId = Math.max(...wins.map(w => parseInt(w.id, 10) || 0)) + 1;
			gZ  = wins.length + 1;
		}
		return wins;
	} catch {
		return [];
	}
}

function saveToStorage(windows) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(
			windows.map(w => ({ id: w.id, appId: w.appId, x: w.x, y: w.y, w: w.w, h: w.h, props: w.props }))
		));
	} catch {}
}

// ---------------------------------------------------------------------------

export function WindowManagerProvider({ children }) {
	const [windows, setWindows] = useState(loadFromStorage);

	useEffect(() => { saveToStorage(windows); }, [windows]);

	const openApp = useCallback((appId, props = {}) => {
		const app = appById(appId);
		if (!app) return null;
		// Locked apps (COMING SOON) cannot be opened.
		if (isComingSoon(appId) || isKilled(appId)) return null;
		const id  = String(gId++);
		const z   = gZ++;
		const vw  = globalThis.innerWidth  || 1280;
		const vh  = workArea().h;
		const w   = 800, h = 600;
		const off = (gId % 8) * 24;
		const x   = Math.max(0, Math.floor((vw - w) / 2) + off);
		const y   = Math.max(0, Math.floor((vh - h) / 2) + off);
		const win = { id, appId, title: app.title, x, y, w, h, minimized: false, maximized: false, snap: null, z, props };
		setWindows(ws => [...ws, win]);
		return id;
	}, []);

	const focusWindow = useCallback((id) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, z: gZ++ } : w));
	}, []);

	const closeWindow = useCallback((id) => {
		setWindows(ws => ws.filter(w => w.id !== id));
	}, []);

	const minimizeWindow = useCallback((id) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, minimized: true } : w));
	}, []);

	const restoreWindow = useCallback((id) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, minimized: false, maximized: false, snap: null, z: gZ++ } : w));
	}, []);

	const toggleMaximize = useCallback((id) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, maximized: !w.maximized, snap: null, z: gZ++ } : w));
	}, []);

	const moveWindow = useCallback((id, x, y) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, x, y, snap: null, maximized: false } : w));
	}, []);

	const resizeWindow = useCallback((id, nw, nh) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, w: Math.max(320, nw), h: Math.max(200, nh) } : w));
	}, []);

	const snapWindow = useCallback((id, zone) => {
		setWindows(ws => ws.map(w => w.id === id ? { ...w, snap: zone, maximized: zone === "max", z: gZ++ } : w));
	}, []);

	const cycleFocus = useCallback(() => {
		setWindows(ws => {
			const visible = [...ws].filter(w => !w.minimized).sort((a, b) => b.z - a.z);
			if (visible.length < 2) return ws;
			const next = visible[1]; // second-most-recent → bring to front
			return ws.map(w => w.id === next.id ? { ...w, z: gZ++ } : w);
		});
	}, []);

	const endTask = closeWindow;

	const ctx = {
		windows,
		openApp, focusWindow, closeWindow,
		minimizeWindow, restoreWindow, toggleMaximize,
		moveWindow, resizeWindow, snapWindow,
		cycleFocus, endTask,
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

/** Attach Alt+Tab → cycleFocus listener. Call inside any component under the provider. */
export function useWindowShortcuts() {
	const { cycleFocus } = useWindows();
	useEffect(() => {
		function onKey(e) {
			if (e.altKey && e.key === "Tab") {
				e.preventDefault();
				cycleFocus();
			}
		}
		globalThis.addEventListener("keydown", onKey);
		return () => globalThis.removeEventListener("keydown", onKey);
	}, [cycleFocus]);
}
