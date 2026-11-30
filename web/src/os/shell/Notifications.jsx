// Notifications system for MathLabOS.
// Exports: NotificationsProvider, useNotifications, NotificationsPanel

import { createContext, useCallback, useContext, useEffect, useReducer, useRef } from "react";

const NotificationsContext = createContext(null);

function reducer(state, action) {
	switch (action.type) {
		case "add":
			return { items: [action.item, ...state.items], unread: state.unread + 1 };
		case "clear":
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

	const notify = useCallback(({ title, body, appId }) => {
		dispatch({
			type: "add",
			item: {
				id: nextId.current++,
				title: String(title ?? ""),
				body: String(body ?? ""),
				appId: appId ?? null,
				timestamp: Date.now(),
			},
		});
	}, []);

	const clearAll = useCallback(() => dispatch({ type: "clear" }), []);
	const markRead = useCallback(() => dispatch({ type: "markRead" }), []);

	return (
		<NotificationsContext.Provider value={{ items: state.items, unread: state.unread, notify, clearAll, markRead }}>
			{children}
		</NotificationsContext.Provider>
	);
}

export function useNotifications() {
	const ctx = useContext(NotificationsContext);
	if (!ctx) throw new Error("useNotifications must be used inside NotificationsProvider");
	return ctx;
}

const FMT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function NotificationsPanel({ onClose }) {
	const { items, clearAll, markRead } = useNotifications();

	useEffect(() => {
		markRead();
	}, [markRead]);

	return (
		<div className="os-notifications-panel" role="region" aria-label="Notifications">
			<div className="os-notifications-header">
				<span className="os-notifications-title">Notifications</span>
				{items.length > 0 && (
					<button className="os-notifications-clear" onClick={clearAll}>
						Clear all
					</button>
				)}
				<button className="os-notifications-close" onClick={onClose} aria-label="Close notifications">
					✕
				</button>
			</div>
			{items.length === 0 ? (
				<div className="os-notifications-empty">No notifications</div>
			) : (
				<ul className="os-notifications-list" role="list">
					{items.map(n => (
						<li key={n.id} className="os-notification-item">
							{n.title && <div className="os-notification-title">{n.title}</div>}
							{n.body && <div className="os-notification-body">{n.body}</div>}
							<div className="os-notification-time">{FMT.format(new Date(n.timestamp))}</div>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
