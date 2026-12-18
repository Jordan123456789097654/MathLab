import { useEffect, useRef, useState } from "react";
import { useWindows } from "./WindowManager.jsx";
import { appById } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import "./windows.css";

function OverviewCard({ win, isFocused, minimized, onPick, onCloseWin }) {
	const app = appById(win.appId);
	const iconIsEmoji = app && [...app.icon].length <= 2 && app.icon.codePointAt(0) > 127;

	return (
		<div
			className={`os-overview-card${isFocused ? " os-overview-card--focused" : ""}${minimized ? " os-overview-card--minimized" : ""}`}
			role="button"
			tabIndex={0}
			onClick={() => onPick(win.id, minimized)}
			onKeyDown={e => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					onPick(win.id, minimized);
				}
			}}
			aria-label={`${minimized ? "Restore" : "Focus"} ${win.title}`}
		>
			<div className="os-overview-card-header">
				{app && (iconIsEmoji
					? <span className="os-overview-header-emoji" aria-hidden="true">{app.icon}</span>
					: <Icon name={app.icon} size={16} className="os-overview-header-icon" />
				)}
				<span className="os-overview-label">{win.title}</span>
				<button
					type="button"
					className="os-overview-card-close"
					aria-label={`Close ${win.title}`}
					onClick={e => { e.stopPropagation(); onCloseWin(win.id); }}
				>
					×
				</button>
			</div>
			<div className="os-overview-thumb">
				{app && (iconIsEmoji
					? <span className="os-overview-emoji">{app.icon}</span>
					: <Icon name={app.icon} size={48} />
				)}
			</div>
		</div>
	);
}

/**
 * Alt+Tab visual window switcher HUD rendered when `switcher` is active.
 */
export function WindowSwitcher() {
	const {
		windows,
		switcher = null,
		activeDeskId = "desk-1",
		commitSwitcher,
		cancelSwitcher,
	} = useWindows();

	if (!switcher) return null;

	const ids = Array.isArray(switcher.ids) ? switcher.ids : [];
	const items = ids.length > 0
		? ids.map(id => windows.find(w => w.id === id)).filter(Boolean)
		: [...windows]
			.filter(w => !w.minimized && (w.deskId || "desk-1") === activeDeskId)
			.sort((a, b) => b.z - a.z);

	if (items.length === 0) return null;

	const activeId = switcher.activeId ?? items[switcher.index ?? 0]?.id;

	return (
		<div className="os-switcher-overlay" onClick={() => cancelSwitcher?.()}>
			<div
				className="os-switcher-hud"
				role="listbox"
				aria-label="Window switcher"
				onClick={e => e.stopPropagation()}
			>
				{items.map(w => {
					const app = appById(w.appId);
					const iconIsEmoji = app && [...app.icon].length <= 2 && app.icon.codePointAt(0) > 127;
					const isSelected = w.id === activeId;
					return (
						<button
							key={w.id}
							type="button"
							role="option"
							aria-selected={isSelected}
							className={`os-switcher-item${isSelected ? " os-switcher-item--active" : ""}`}
							onClick={() => commitSwitcher?.(w.id)}
						>
							<span className="os-switcher-icon">
								{app && (iconIsEmoji
									? <span className="os-overview-emoji" aria-hidden="true">{app.icon}</span>
									: <Icon name={app.icon} size={32} />
								)}
							</span>
							<span className="os-switcher-title">{w.title}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}

/**
 * Full-screen overview grid of open & minimized windows with Virtual Desks bar.
 * @param {{ open: boolean, onClose: () => void }} props
 */
export default function Overview({ open, onClose }) {
	const {
		windows,
		focusWindow,
		restoreWindow,
		closeWindow,
		desks = [{ id: "desk-1", name: "Desk 1" }],
		activeDeskId = "desk-1",
		addDesk,
		removeDesk,
		switchDesk,
	} = useWindows();

	const [filter, setFilter] = useState("");
	const filterRef = useRef(null);

	// Close on Escape key and reset filter when opened.
	useEffect(() => {
		if (!open) return;
		setFilter("");
		const id = requestAnimationFrame(() => filterRef.current?.focus());
		function onKey(e) {
			if (e.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKey);
		return () => {
			cancelAnimationFrame(id);
			window.removeEventListener("keydown", onKey);
		};
	}, [open, onClose]);

	if (!open) return null;

	function pick(id, isMinimized) {
		if (isMinimized) restoreWindow(id);
		else focusWindow(id);
		onClose();
	}

	const q = filter.trim().toLowerCase();
	const deskWindows = windows.filter(w => (w.deskId || "desk-1") === activeDeskId);
	const matching = q
		? deskWindows.filter(w => w.title.toLowerCase().includes(q))
		: deskWindows;

	const visible = matching.filter(w => !w.minimized);
	const minimized = matching.filter(w => w.minimized);
	const maxZ = visible.reduce((m, w) => Math.max(m, w.z), -Infinity);

	return (
		<div className="os-overview" onClick={onClose} role="dialog" aria-label="Window overview">
			{/* Top bar: Virtual Desks + quick filter */}
			<div className="os-overview-topbar" onClick={e => e.stopPropagation()}>
				<div className="os-overview-desks" role="tablist" aria-label="Virtual desks">
					{desks.map(desk => {
						const count = windows.filter(w => (w.deskId || "desk-1") === desk.id).length;
						const active = desk.id === activeDeskId;
						return (
							<div
								key={desk.id}
								className={`os-overview-desk-pill${active ? " active" : ""}`}
							>
								<button
									type="button"
									role="tab"
									aria-selected={active}
									className="os-overview-desk-btn"
									onClick={() => switchDesk?.(desk.id)}
								>
									<span>{desk.name}</span>
									<span className="os-overview-desk-count">{count}</span>
								</button>
								{desks.length > 1 && removeDesk && (
									<button
										type="button"
										className="os-overview-desk-close"
										aria-label={`Remove ${desk.name}`}
										onClick={() => removeDesk(desk.id)}
									>
										×
									</button>
								)}
							</div>
						);
					})}
					{addDesk && (
						<button
							type="button"
							className="os-overview-desk-add"
							onClick={() => addDesk()}
						>
							+ New Desk
						</button>
					)}
				</div>

				<input
					ref={filterRef}
					type="search"
					className="os-overview-filter"
					placeholder="Filter windows…"
					value={filter}
					onChange={e => setFilter(e.target.value)}
					aria-label="Filter windows"
				/>
			</div>

			{/* Open windows */}
			<div className="os-overview-body" onClick={e => e.stopPropagation()}>
				{visible.length === 0 && minimized.length === 0 ? (
					<p className="os-overview-empty">
						{q ? `No windows match "${filter}"` : "No open windows on this desk"}
					</p>
				) : (
					<>
						{visible.length > 0 && (
							<div className="os-overview-grid">
								{visible.map(w => (
									<OverviewCard
										key={w.id}
										win={w}
										isFocused={w.z === maxZ}
										minimized={false}
										onPick={pick}
										onCloseWin={closeWindow}
									/>
								))}
							</div>
						)}

						{minimized.length > 0 && (
							<div className="os-overview-min-section">
								<div className="os-overview-section-label">Minimized</div>
								<div className="os-overview-grid os-overview-grid--min">
									{minimized.map(w => (
										<OverviewCard
											key={w.id}
											win={w}
											isFocused={false}
											minimized={true}
											onPick={pick}
											onCloseWin={closeWindow}
										/>
									))}
								</div>
							</div>
						)}
					</>
				)}
			</div>
		</div>
	);
}
