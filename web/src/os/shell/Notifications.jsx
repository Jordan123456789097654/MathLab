// Notifications system for MathLabOS.
// Exports: NotificationsProvider, useNotifications, NotificationsPanel

import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import "./notifications.css";

const SHELL_KEY = "mathlabos-shell-v1";

function readDnd() {
	try {
		const all = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}");
		return Boolean(all.dnd);
	} catch { return false; }
}

function saveDnd(value) {
	try {
		const all = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}");
		all.dnd = value;
		localStorage.setItem(SHELL_KEY, JSON.stringify(all));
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
		const key = item.appId ?? "System";
		if (!map.has(key)) map.set(key, []);
		map.get(key).push(item);
	}
	return Array.from(map.entries()).map(([appId, notifications]) => ({ appId, notifications }));
}

const NotificationsContext = createContext(null);

function reducer(state, action) {
	switch (action.type) {
		case "add":
			return { items: [action.item, ...state.items], unread: state.unread + 1 };
		case "dismiss":
			return { ...state, items: state.items.filter(x => x.id !== action.id) };
		case "clearGroup":
			return { ...state, items: state.items.filter(x => (x.appId ?? "System") !== action.appId) };
		case "clearAll":
			return { items: [], unread: 0 };
		case "markRead":
			return { ...state, unread: 0 };
		default:
			return state;
	}
}

export function NotificationsProvider({ children }) {
	const nextId = useRef(1);
	const [state, dispatch] = useReducer(reducer, { items: [], unread: 0 });
	const [toasts, setToasts] = useState([]);
	const [dnd, setDnd] = useState(readDnd);

	// Sync DND from storage events (cross-tab / other shell components)
	useEffect(() => {
		function onStorage(e) {
			if (e.key === SHELL_KEY) setDnd(readDnd());
		}
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);

	const toggleDnd = useCallback((val) => {
		saveDnd(val);
		setDnd(val);
	}, []);

	const notify = useCallback(({ title, body, appId }) => {
		const id = nextId.current++;
		const item = {
			id,
			title: String(title ?? ""),
			body: String(body ?? ""),
			appId: appId ?? null,
			timestamp: Date.now(),
		};
		dispatch({ type: "add", item });

		// Read DND fresh on every call so setting takes effect immediately
		if (!readDnd()) {
			setToasts(prev => [...prev, { id, title: item.title, body: item.body }]);
			setTimeout(() => {
				setToasts(prev => prev.filter(t => t.id !== id));
			}, 5000);
		}
	}, []);

	const dismissOne = useCallback((id) => dispatch({ type: "dismiss", id }), []);
	const clearGroup = useCallback((appId) => dispatch({ type: "clearGroup", appId }), []);
	const clearAll = useCallback(() => dispatch({ type: "clearAll" }), []);
	const markRead = useCallback(() => dispatch({ type: "markRead" }), []);
	const dismissToast = useCallback((id) => setToasts(prev => prev.filter(t => t.id !== id)), []);

	return (
		<NotificationsContext.Provider value={{
			items: state.items,
			unread: state.unread,
			notify,
			clearAll,
			clearGroup,
			dismissOne,
			markRead,
			dnd,
			toggleDnd,
		}}>
			{children}
			{toasts.length > 0 && (
				<div className="os-toast-layer" aria-live="polite" aria-atomic="false">
					{toasts.map(t => (
						<div key={t.id} className="os-toast" role="status">
							<div className="os-toast-content">
								{t.title && <div className="os-toast-title">{t.title}</div>}
								{t.body && <div className="os-toast-body">{t.body}</div>}
							</div>
							<button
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

export function NotificationsPanel({ onClose }) {
	const { items, clearAll, clearGroup, dismissOne, markRead, dnd, toggleDnd } = useNotifications();

	useEffect(() => {
		markRead();
	}, [markRead]);

	const groups = groupByApp(items);

	return (
		<div className="os-notifications-panel" role="region" aria-label="Notifications">
			<div className="os-notifications-header">
				<span className="os-notifications-title">Notifications</span>
				<div className="os-notifications-controls">
					<div className="os-dnd-switch">
						<span className="os-dnd-label">DND</span>
						<button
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
						<button className="os-notifications-clear" onClick={clearAll}>
							Clear all
						</button>
					)}
				</div>
				<button className="os-notifications-close" onClick={onClose} aria-label="Close notifications"><Icon name="close" size={16} /></button>
			</div>

			{items.length === 0 ? (
				<div className="os-notifications-empty">You're all caught up</div>
			) : (
				<div className="os-notifications-list">
					{groups.map(({ appId, notifications }) => (
						<div key={appId} className="os-notif-group">
							<div className="os-notif-group-header">
								<span className="os-notif-group-title">{appId}</span>
								<span className="os-notif-group-count">{notifications.length}</span>
								<button
									className="os-notif-group-clear"
									onClick={() => clearGroup(appId)}
									aria-label={"Clear " + appId + " notifications"}
								>
									Clear
								</button>
							</div>
							<ul className="os-notif-group-items" role="list">
								{notifications.map(n => (
									<li key={n.id} className="os-notification-item">
										<div className="os-notification-content">
											{n.title && <div className="os-notification-title">{n.title}</div>}
											{n.body && <div className="os-notification-body">{n.body}</div>}
											<RelTime timestamp={n.timestamp} />
										</div>
										<button
											className="os-notification-dismiss"
											onClick={() => dismissOne(n.id)}
											aria-label="Dismiss"
										><Icon name="close" size={14} /></button>
									</li>
								))}
							</ul>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
