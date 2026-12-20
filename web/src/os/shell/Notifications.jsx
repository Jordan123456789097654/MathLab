// Notifications system for MathLabOS.
// Exports: NotificationsProvider, useNotifications, NotificationsPanel

import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import { appById } from "../apps/registry.js";
import { playNotificationSound } from "../sounds.js";
import { playThemeSound } from "../themeSounds.js";
import "./notifications.css";

const SHELL_KEY = "mathlabos-shell-v1";
const FEED_KEY = "mathlabos-activity-feed-v1";
const MAX_FEED = 30;
const MAX_TOASTS = 4;
const TOAST_MS = 5000;

function loadFeed() {
	try {
		const raw = JSON.parse(localStorage.getItem(FEED_KEY) ?? "[]");
		if (!Array.isArray(raw)) return [];
		return raw.slice(0, MAX_FEED).filter((x) => x && typeof x === "object");
	} catch { return []; }
}

function saveFeed(items) {
	try {
		localStorage.setItem(FEED_KEY, JSON.stringify(items.slice(0, MAX_FEED)));
	} catch {}
}

function readShell() {
	try {
		return JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}") || {};
	} catch { return {}; }
}

function getNotifPrefs() {
	const all = readShell();
	return {
		dnd: Boolean(all.dnd),
		toasts: all.toasts !== false,
		grouping: all.grouping !== false,
	};
}

function saveDnd(value) {
	try {
		const all = readShell();
		all.dnd = value;
		localStorage.setItem(SHELL_KEY, JSON.stringify(all));
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { dnd: value } }));
	} catch {}
}

function relativeTime(ts) {
	const diff = Date.now() - ts;
	const sec = Math.floor(diff / 1000);
	if (sec < 60) return "just now";
	const min = Math.floor(sec / 60);
	if (min < 60) return min + "m ago";
	const hr = Math.floor(min / 60);
	if (hr < 24) return hr + "h ago";
	const d = Math.floor(hr / 24);
	return d + "d ago";
}

function groupByApp(items) {
	// items are newest-first; we want groups ordered by their most recent notification
	const map = new Map();
	for (const item of items) {
		const key = item.appId || "System";
		if (!map.has(key)) map.set(key, []);
		map.get(key).push(item);
	}
	return Array.from(map.entries()).map(([appId, notifications]) => ({ appId, notifications }));
}

const NotificationsContext = createContext(null);

function reducer(state, action) {
	switch (action.type) {
		case "add":
			return {
				items: [action.item, ...state.items].slice(0, MAX_FEED),
				unread: state.unread + 1,
			};
		case "dismiss": {
			const items = state.items.filter(x => x.id !== action.id);
			return { items, unread: items.filter(x => !x.read).length };
		}
		case "clearGroup": {
			const targetGroup = action.appId || "System";
			const items = state.items.filter(x => (x.appId || "System") !== targetGroup);
			return { items, unread: items.filter(x => !x.read).length };
		}
		case "clearAll":
			return { items: [], unread: 0 };
		case "markRead":
			return {
				items: state.items.map(x => (x.read ? x : { ...x, read: true })),
				unread: 0,
			};
		case "markOneRead": {
			let decremented = 0;
			const items = state.items.map((x) => {
				if (x.id !== action.id) return x;
				if (!x.read) decremented = 1;
				return { ...x, read: true };
			});
			return { items, unread: Math.max(0, state.unread - decremented) };
		}
		default:
			return state;
	}
}

function initNotificationState() {
	const items = loadFeed();
	const unread = items.filter((x) => !x.read).length;
	return { items, unread };
}

export function NotificationsProvider({ children }) {
	const nextId = useRef(Date.now());
	const [state, dispatch] = useReducer(reducer, null, initNotificationState);
	const [toasts, setToasts] = useState([]);
	const [dnd, setDnd] = useState(() => getNotifPrefs().dnd);
	const toastTimersRef = useRef(new Map());

	useEffect(() => {
		saveFeed(state.items);
	}, [state.items]);

	const dismissToast = useCallback((id) => {
		const timer = toastTimersRef.current.get(id);
		if (timer) {
			clearTimeout(timer);
			toastTimersRef.current.delete(id);
		}
		setToasts(prev => prev.filter(t => t.id !== id));
	}, []);

	const scheduleToastDismiss = useCallback((id) => {
		const existing = toastTimersRef.current.get(id);
		if (existing) clearTimeout(existing);
		const timer = setTimeout(() => {
			toastTimersRef.current.delete(id);
			setToasts(prev => prev.filter(t => t.id !== id));
		}, TOAST_MS);
		toastTimersRef.current.set(id, timer);
	}, []);

	const pauseToastDismiss = useCallback((id) => {
		const timer = toastTimersRef.current.get(id);
		if (timer) {
			clearTimeout(timer);
			toastTimersRef.current.delete(id);
		}
	}, []);

	// Sync DND from storage and shell events
	useEffect(() => {
		function syncDnd() {
			setDnd(getNotifPrefs().dnd);
		}
		function onStorage(e) {
			if (e.key === SHELL_KEY) syncDnd();
		}
		window.addEventListener("storage", onStorage);
		window.addEventListener("mathlabos-shell", syncDnd);
		return () => {
			window.removeEventListener("storage", onStorage);
			window.removeEventListener("mathlabos-shell", syncDnd);
		};
	}, []);

	useEffect(() => {
		const timers = toastTimersRef.current;
		return () => {
			for (const t of timers.values()) clearTimeout(t);
			timers.clear();
		};
	}, []);

	const toggleDnd = useCallback((val) => {
		saveDnd(val);
		setDnd(val);
	}, []);

	const notify = useCallback(({ title, body, appId, action }) => {
		const id = nextId.current++;
		const normalizedAction = action && typeof action === "object" && action.appId
			? { appId: String(action.appId), label: String(action.label || "Open") }
			: null;
		const item = {
			id,
			title: String(title ?? ""),
			body: String(body ?? ""),
			appId: appId ?? normalizedAction?.appId ?? null,
			action: normalizedAction,
			read: false,
			timestamp: Date.now(),
		};
		dispatch({ type: "add", item });

		const shell = readShell();
		const prefs = getNotifPrefs();
		if (!prefs.dnd && shell.soundOn !== false && shell.notifySound !== false) {
			const hasCustomNotifySound = Boolean(
				shell.customTheme?.soundUrls?.notify ||
				(shell.customTheme?.soundPack && shell.customTheme.soundPack !== "default")
			);
			if (hasCustomNotifySound) {
				playThemeSound("notify");
			} else {
				playNotificationSound(item.appId === "chat" ? "dm" : "notif");
			}
		}
		if (!prefs.dnd && prefs.toasts) {
			setToasts(prev => {
				const next = [...prev, { id, title: item.title, body: item.body }];
				while (next.length > MAX_TOASTS) {
					const evicted = next.shift();
					const oldTimer = toastTimersRef.current.get(evicted.id);
					if (oldTimer) {
						clearTimeout(oldTimer);
						toastTimersRef.current.delete(evicted.id);
					}
				}
				return next;
			});
			scheduleToastDismiss(id);
		}
	}, [scheduleToastDismiss]);

	// Listen for AppRunner's sj.notify() custom event on document.
	useEffect(() => {
		function onRunnerNotify(e) {
			const detail = e.detail;
			if (!detail || typeof detail !== "object") return;
			notify({
				appId: detail.appId ?? null,
				title: detail.title ?? "",
				body: detail.body ?? "",
				action: detail.action ?? null,
			});
		}
		document.addEventListener("os-runner-notify", onRunnerNotify);
		return () => document.removeEventListener("os-runner-notify", onRunnerNotify);
	}, [notify]);

	const dismissOne = useCallback((id) => dispatch({ type: "dismiss", id }), []);
	const clearGroup = useCallback((appId) => dispatch({ type: "clearGroup", appId }), []);
	const clearAll = useCallback(() => {
		for (const t of toastTimersRef.current.values()) clearTimeout(t);
		toastTimersRef.current.clear();
		setToasts([]);
		saveFeed([]);
		dispatch({ type: "clearAll" });
	}, []);
	const markRead = useCallback(() => dispatch({ type: "markRead" }), []);
	const markOneRead = useCallback((id) => dispatch({ type: "markOneRead", id }), []);

	return (
		<NotificationsContext.Provider value={{
			items: state.items,
			unread: state.unread,
			notify,
			clearAll,
			clearGroup,
			dismissOne,
			markRead,
			markOneRead,
			dnd,
			toggleDnd,
		}}>
			{children}
			{toasts.length > 0 && (
				<div className="os-toast-layer" aria-live="polite" aria-atomic="false">
					{toasts.map(t => (
						<div
							key={t.id}
							className="os-toast"
							role="status"
							onMouseEnter={() => pauseToastDismiss(t.id)}
							onMouseLeave={() => scheduleToastDismiss(t.id)}
						>
							<div className="os-toast-content">
								{t.title && <div className="os-toast-title">{t.title}</div>}
								{t.body && <div className="os-toast-body">{t.body}</div>}
							</div>
							<button
								type="button"
								className="os-toast-dismiss"
								onClick={() => dismissToast(t.id)}
								aria-label="Dismiss notification"
							><Icon name="close" size={14} /></button>
						</div>
					))}
				</div>
			)}
		</NotificationsContext.Provider>
	);
}

export function useNotifications() {
	const ctx = useContext(NotificationsContext);
	if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
	return ctx;
}

// Relative timestamp that updates every 30 s
function RelTime({ timestamp }) {
	const [label, setLabel] = useState(() => relativeTime(timestamp));
	useEffect(() => {
		const id = setInterval(() => setLabel(relativeTime(timestamp)), 30000);
		return () => clearInterval(id);
	}, [timestamp]);
	return (
		<time dateTime={new Date(timestamp).toISOString()} className="os-notification-time">
			{label}
		</time>
	);
}

function NotificationItem({ n, onDismiss, onAction }) {
	return (
		<li className={"os-notification-item" + (n.read ? "" : " is-unread")}>
			<div className="os-notification-content">
				{n.title && <div className="os-notification-title">{n.title}</div>}
				{n.body && <div className="os-notification-body">{n.body}</div>}
				<div className="os-notification-meta" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
					<RelTime timestamp={n.timestamp} />
					{n.action?.appId && (
						<button
							type="button"
							className="os-notification-action"
							style={{
								background: "var(--os-accent, #8ab4f8)",
								color: "#0b1220",
								border: "none",
								borderRadius: 999,
								padding: "2px 10px",
								fontSize: 11,
								fontWeight: 600,
								cursor: "pointer",
							}}
							onClick={() => onAction(n)}
						>
							{n.action.label || "Open"}
						</button>
					)}
				</div>
			</div>
			<button
				type="button"
				className="os-notification-dismiss"
				onClick={(e) => { e.stopPropagation(); onDismiss(n.id); }}
				aria-label="Dismiss"
			><Icon name="close" size={14} /></button>
		</li>
	);
}

export function NotificationsPanel({ onClose, onOpenApp }) {
	const { items, clearAll, clearGroup, dismissOne, markRead, markOneRead, dnd, toggleDnd } = useNotifications();
	const [grouping, setGrouping] = useState(() => getNotifPrefs().grouping);

	useEffect(() => {
		markRead();
	}, [markRead]);

	function handleAction(n) {
		markOneRead(n.id);
		if (n.action?.appId && onOpenApp) {
			onOpenApp(n.action.appId);
			onClose?.();
		}
	}

	useEffect(() => {
		function sync() {
			setGrouping(getNotifPrefs().grouping);
		}
		window.addEventListener("mathlabos-shell", sync);
		window.addEventListener("storage", sync);
		return () => {
			window.removeEventListener("mathlabos-shell", sync);
			window.removeEventListener("storage", sync);
		};
	}, []);

	const groups = groupByApp(items);

	return (
		<div className="os-notifications-panel" role="region" aria-label="Notifications">
			<div className="os-notifications-header">
				<span className="os-notifications-title">Notifications</span>
				<div className="os-notifications-controls">
					<div className="os-dnd-switch">
						<span className="os-dnd-label">DND</span>
						<button
							type="button"
							role="switch"
							aria-checked={dnd}
							className={"os-dnd-toggle" + (dnd ? " on" : "")}
							onClick={() => toggleDnd(!dnd)}
							aria-label="Do Not Disturb"
						>
							<span className="os-dnd-thumb" />
						</button>
					</div>
					{items.length > 0 && (
						<button
							type="button"
							className="os-notifications-clear"
							onClick={(e) => { e.stopPropagation(); clearAll(); }}
						>
							Clear all
						</button>
					)}
				</div>
				<button type="button" className="os-notifications-close" onClick={onClose} aria-label="Close notifications"><Icon name="close" size={16} /></button>
			</div>

			{items.length === 0 ? (
				<div className="os-notifications-empty">You're all caught up</div>
			) : grouping ? (
				<div className="os-notifications-list">
					{groups.map(({ appId, notifications }) => {
						const appTitle = appId === "System" ? "System" : (appById(appId)?.title || appId);
						return (
							<div key={appId} className="os-notif-group">
								<div className="os-notif-group-header">
									<span className="os-notif-group-title">{appTitle}</span>
									<span className="os-notif-group-count">{notifications.length}</span>
									<button
										type="button"
										className="os-notif-group-clear"
										onClick={(e) => { e.stopPropagation(); clearGroup(appId); }}
										aria-label={"Clear " + appTitle + " notifications"}
									>
										Clear
									</button>
								</div>
								<ul className="os-notif-group-items" role="list">
									{notifications.map(n => (
										<NotificationItem key={n.id} n={n} onDismiss={dismissOne} onAction={handleAction} />
									))}
								</ul>
							</div>
						);
					})}
				</div>
			) : (
				<ul className="os-notifications-list os-notif-group-items" role="list">
					{items.map(n => (
						<NotificationItem key={n.id} n={n} onDismiss={dismissOne} onAction={handleAction} />
					))}
				</ul>
			)}
		</div>
	);
}
