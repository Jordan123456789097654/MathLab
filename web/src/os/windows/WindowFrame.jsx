import { workArea } from "./workArea.js";
import { Suspense, useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { useWindows } from "./WindowManager.jsx";
import { appById } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import CrashBoundary from "../shell/CrashBoundary.jsx";
import { snapZoneFor, snapRect } from "./snap.js";
import "./windows.css";

// Compute snap rectangle including 3-column thirds alongside snapRect().
function computeSnapRect(zone, vw, vh) {
	const w3 = Math.floor(vw / 3);
	switch (zone) {
		case "third-1": return { x: 0,      y: 0, w: w3,            h: vh };
		case "third-2": return { x: w3,     y: 0, w: w3,            h: vh };
		case "third-3": return { x: w3 * 2, y: 0, w: vw - w3 * 2,   h: vh };
		default:        return snapRect(zone, vw, vh);
	}
}

// Overlay shown while dragging a window toward a snap edge.
function SnapPreview({ zone }) {
	if (!zone) return null;
	const { x, y, w, h } = computeSnapRect(zone, globalThis.innerWidth, workArea().h);
	return (
		<div
			className="os-snap-preview"
			style={{ left: x, top: y, width: w, height: h }}
		/>
	);
}

// Small icon shown in the title bar (emoji or vector icon).
function TitleIcon({ icon }) {
	if (!icon) return null;
	const isEmoji = [...icon].length <= 2 && icon.codePointAt(0) > 127;
	if (isEmoji) {
		return <span className="os-window-titlebar-emoji" aria-hidden="true">{icon}</span>;
	}
	return <Icon name={icon} size={16} className="os-window-titlebar-icon" />;
}

/**
 * Renders one window.
 * @param {{ window: object }} props  — `window` matches the shape from useWindows().
 */
export default function WindowFrame({ window: win }) {
	const {
		windows,
		activeDeskId = "desk-1",
		desks = [{ id: "desk-1", name: "Desk 1 (School)" }],
		focusWindow, closeWindow, minimizeWindow,
		toggleMaximize, moveWindow, resizeWindow, snapWindow,
		moveWindowToDesk, togglePinTop, setWindowOpacity,
	} = useWindows();

	const titleDragRef  = useRef(null);
	const resizeDragRef = useRef(null);
	const leaveTimerRef = useRef(null);
	const snapHoverRef  = useRef(null);
	const titleMenuRef  = useRef(null);
	const opacityWrapRef = useRef(null);
	const [snapPreview, setSnapPreview] = useState(null);
	const [snapMenuOpen, setSnapMenuOpen] = useState(false);
	const [opacityOpen, setOpacityOpen] = useState(false);
	const [titleMenu, setTitleMenu]     = useState(null);
	// "close" or "min" while the short exit animation plays; the window is removed/minimized when it ends.
	const [leaving, setLeaving] = useState(null);

	useEffect(() => {
		return () => {
			if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
			if (snapHoverRef.current) clearTimeout(snapHoverRef.current);
		};
	}, []);

	// Close opacity popover on outside click or Escape.
	useEffect(() => {
		if (!opacityOpen) return;
		function onDown(e) {
			if (opacityWrapRef.current && !opacityWrapRef.current.contains(e.target)) {
				setOpacityOpen(false);
			}
		}
		function onKey(e) {
			if (e.key === "Escape") setOpacityOpen(false);
		}
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [opacityOpen]);

	// Close titlebar context menu on outside click or Escape.
	useEffect(() => {
		if (!titleMenu) return;
		function onDown(e) {
			if (titleMenuRef.current && !titleMenuRef.current.contains(e.target)) {
				setTitleMenu(null);
			}
		}
		function onKey(e) {
			if (e.key === "Escape") setTitleMenu(null);
		}
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [titleMenu]);

	const leave = useCallback((kind) => {
		if (leaving) return;
		setLeaving(kind);
		leaveTimerRef.current = setTimeout(() => {
			leaveTimerRef.current = null;
			if (kind === "close") {
				closeWindow(win.id);
			} else {
				setLeaving(null);
				minimizeWindow(win.id);
			}
		}, 160);
	}, [leaving, closeWindow, minimizeWindow, win.id]);

	// All hooks run before any early return. A return above a hook changes the hook count and crashes the desktop.
	const app = appById(win.appId);
	const AppComponent = app ? app.component : null;

	const winDeskId = win.deskId || "desk-1";
	const isHidden = Boolean(win.minimized) || winDeskId !== activeDeskId;

	// Focused = highest z-index among non-minimized windows on the active desk.
	const maxZ = windows.reduce((m, w) => {
		if (w.minimized || (w.deskId || "desk-1") !== activeDeskId) return m;
		return Math.max(m, w.z);
	}, -Infinity);
	const isFocused = !isHidden && win.z === maxZ;

	// Compute displayed rectangle
	const isMaxed = win.maximized || win.snap === "max";
	let rect;
	if (win.snap) {
		const wa = workArea();
		rect = computeSnapRect(win.snap, wa.w, wa.h);
	} else if (win.maximized) {
		const wa = workArea();
		rect = { x: 0, y: 0, w: wa.w, h: wa.h };
	} else {
		rect = { x: win.x, y: win.y, w: win.w, h: win.h };
	}

	// ── Focus ───────────────────────────────────────────────────────────────
	// Use capture phase so button stopPropagation() doesn't block it.
	const handleFocusCapture = useCallback(() => {
		focusWindow(win.id);
	}, [focusWindow, win.id]);

	// ── Title-bar drag ──────────────────────────────────────────────────────
	const onTitleDown = useCallback((e) => {
		if (e.button !== 0) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		if (win.snap || win.maximized) {
			// Will restore on first significant move
			titleDragRef.current = { startX: e.clientX, startY: e.clientY, wasSnapped: true };
		} else {
			titleDragRef.current = { startX: e.clientX, startY: e.clientY, ox: win.x, oy: win.y, wasSnapped: false };
		}
	}, [win]);

	const onTitleMove = useCallback((e) => {
		const d = titleDragRef.current;
		if (!d) return;
		const dx = e.clientX - d.startX;
		const dy = e.clientY - d.startY;

		if (d.wasSnapped) {
			if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
				// Restore: center the unmaximized window under the pointer
				const nx = e.clientX - win.w / 2;
				const ny = e.clientY - 18;
				titleDragRef.current = { startX: e.clientX, startY: e.clientY, ox: nx, oy: ny, wasSnapped: false };
				moveWindow(win.id, nx, ny);
			}
			return;
		}

		moveWindow(win.id, d.ox + dx, d.oy + dy);
		const zone = snapZoneFor(e.clientX, e.clientY, globalThis.innerWidth, workArea().h);
		setSnapPreview(zone);
	}, [win, moveWindow]);

	const onTitleUp = useCallback(() => {
		if (!titleDragRef.current) return;
		if (snapPreview) snapWindow(win.id, snapPreview);
		titleDragRef.current = null;
		setSnapPreview(null);
	}, [win.id, snapPreview, snapWindow]);

	// ── Resize handles ──────────────────────────────────────────────────────
	const onResizeDown = useCallback((e) => {
		if (e.button !== 0) return;
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		resizeDragRef.current = {
			dir: e.currentTarget.dataset.dir || "se",
			startX: e.clientX, startY: e.clientY,
			ox: rect.x, oy: rect.y, ow: rect.w, oh: rect.h,
		};
	}, [rect.x, rect.y, rect.w, rect.h]);

	const onResizeMove = useCallback((e) => {
		const d = resizeDragRef.current;
		if (!d) return;
		const dx = e.clientX - d.startX;
		const dy = e.clientY - d.startY;
		let nx = d.ox, ny = d.oy, nw = d.ow, nh = d.oh;
		if (d.dir.includes("e")) nw = d.ow + dx;
		if (d.dir.includes("s")) nh = d.oh + dy;
		if (d.dir.includes("w")) { nw = d.ow - dx; nx = d.ox + dx; }
		if (d.dir.includes("n")) {
			nh = d.oh - dy;
			ny = d.oy + dy;
			if (ny < 0) {
				nh = d.oy + d.oh;
				ny = 0;
			}
		}
		// Never let a window reach under the shelf.
		if (ny + nh > workArea().h) nh = Math.max(200, workArea().h - ny);
		// Keep the window at its minimum size without letting it jump when an edge hits the limit.
		if (nw < 320) { if (d.dir.includes("w")) nx = d.ox + d.ow - 320; nw = 320; }
		if (nh < 200) { if (d.dir.includes("n")) ny = Math.max(0, d.oy + d.oh - 200); nh = 200; }
		moveWindow(win.id, nx, ny);
		resizeWindow(win.id, nw, nh);
	}, [win.id, resizeWindow, moveWindow]);

	const onResizeUp = useCallback(() => { resizeDragRef.current = null; }, []);

	const onTitleContextMenu = useCallback((e) => {
		e.preventDefault();
		e.stopPropagation();
		const vw = globalThis.innerWidth || 1280;
		const vh = workArea().h;
		setTitleMenu({
			x: Math.max(8, Math.min(e.clientX, vw - 210)),
			y: Math.max(8, Math.min(e.clientY, vh - 240)),
		});
	}, []);

	if (!app || !AppComponent) return null;

	return (
		<>
			{!isHidden && <SnapPreview zone={snapPreview} />}
			<div
				className={`os-window${isMaxed ? " os-window--max" : ""}${isFocused ? " os-window--focused" : ""}${win.pinnedTop ? " os-window--pinned" : ""}${leaving ? " os-window--" + leaving : ""}`}
				style={{
					display: isHidden ? "none" : undefined,
					left: rect.x,
					top: rect.y,
					width: rect.w,
					height: rect.h,
					zIndex: (win.pinnedTop ? 1000 : 10) + win.z,
					opacity: typeof win.opacity === "number" ? win.opacity : 1,
				}}
				onPointerDownCapture={handleFocusCapture}
			>
				{/* ── Title bar ── */}
				<div
					className="os-window-titlebar"
					onPointerDown={onTitleDown}
					onPointerMove={onTitleMove}
					onPointerUp={onTitleUp}
					onPointerCancel={onTitleUp}
					onDoubleClick={() => toggleMaximize(win.id)}
					onContextMenu={onTitleContextMenu}
				>
					<div className="os-window-title-group">
						<TitleIcon icon={app.icon} />
						<span className="os-window-title">{win.title}</span>
					</div>
					<div className="os-window-controls">
						{/* Opacity slider popover */}
						<div className="os-window-opacity-wrap" ref={opacityWrapRef}>
							<button
								className={"os-window-btn os-window-btn--opacity" + (opacityOpen || (win.opacity != null && win.opacity < 0.99) ? " os-window-btn--active" : "")}
								aria-label="Window opacity"
								title={`Window opacity (${Math.round((win.opacity ?? 1) * 100)}%)`}
								onPointerDown={e => e.stopPropagation()}
								onClick={e => { e.stopPropagation(); setOpacityOpen(v => !v); }}
							>
								<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
									<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
									<path d="M8 2a6 6 0 0 1 0 12V2z" fill="currentColor" />
								</svg>
							</button>
							{opacityOpen && (
								<div
									className="os-window-opacity-pop"
									onPointerDown={e => e.stopPropagation()}
									onClick={e => e.stopPropagation()}
								>
									<div className="os-window-opacity-head">
										<span>Opacity</span>
										<span>{Math.round((win.opacity ?? 1) * 100)}%</span>
									</div>
									<input
										type="range"
										min={35}
										max={100}
										step={1}
										value={Math.round((win.opacity ?? 1) * 100)}
										onChange={e => setWindowOpacity?.(win.id, Number(e.target.value) / 100)}
										aria-label="Window opacity percentage"
									/>
								</div>
							)}
						</div>
						{/* Always-on-Top Pin */}
						<button
							className={"os-window-btn os-window-btn--pin" + (win.pinnedTop ? " os-window-btn--active" : "")}
							aria-label={win.pinnedTop ? "Unpin from top" : "Pin always on top"}
							title={win.pinnedTop ? "Pinned on top (click to unpin)" : "Always on top"}
							aria-pressed={Boolean(win.pinnedTop)}
							onPointerDown={e => e.stopPropagation()}
							onClick={e => { e.stopPropagation(); togglePinTop?.(win.id); }}
						>
							<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
								<path d="M9.8 1.5l4.7 4.7-1.4 1.4-1.1-.4-2.6 2.6.6 2.2-1.2 1.2-2.7-2.7-3.4 3.4-1.1-1.1 3.4-3.4-2.7-2.7 1.2-1.2 2.2.6 2.6-2.6-.4-1.1 1.3-1.4z" fill="currentColor" />
							</svg>
						</button>
						<button
							className="os-window-btn os-window-btn--min"
							aria-label="Minimize"
							onPointerDown={e => e.stopPropagation()}
							onClick={e => { e.stopPropagation(); leave("min"); }}
						>
							<svg width="10" height="2" viewBox="0 0 10 2" aria-hidden="true">
								<rect width="10" height="2" fill="currentColor" />
							</svg>
						</button>
						<div
							className="os-window-max-wrap"
							onMouseEnter={() => {
								if (snapHoverRef.current) clearTimeout(snapHoverRef.current);
								snapHoverRef.current = setTimeout(() => setSnapMenuOpen(true), 220);
							}}
							onMouseLeave={() => {
								if (snapHoverRef.current) clearTimeout(snapHoverRef.current);
								snapHoverRef.current = setTimeout(() => setSnapMenuOpen(false), 180);
							}}
						>
							<button
								className="os-window-btn os-window-btn--max"
								aria-label={isMaxed ? "Restore" : "Maximize"}
								onPointerDown={e => e.stopPropagation()}
								onClick={e => { e.stopPropagation(); setSnapMenuOpen(false); toggleMaximize(win.id); }}
							>
								{isMaxed
									? (
										<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
											<path d="M2 0v2H0v8h8V8h2V0H2zm5 9H1V3h6v6zM9 7H8V2H3V1h6v6z" fill="currentColor" />
										</svg>
									) : (
										<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
											<rect x="0.75" y="0.75" width="8.5" height="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
										</svg>
									)
								}
							</button>
							{snapMenuOpen && (
								<div
									className="os-snap-menu"
									role="menu"
									aria-label="Snap layouts"
									onPointerDown={e => e.stopPropagation()}
									onClick={e => e.stopPropagation()}
								>
									<div className="os-snap-menu-label">Snap layouts</div>
									<div className="os-snap-layout-grid">
										{/* 50 / 50 halves */}
										<div className="os-snap-layout-box os-snap-layout-box--2col" aria-label="Halves">
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "left" ? " is-active" : "")} title="Left Half" aria-label="Snap Left Half" onClick={() => { snapWindow(win.id, "left"); setSnapMenuOpen(false); }} />
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "right" ? " is-active" : "")} title="Right Half" aria-label="Snap Right Half" onClick={() => { snapWindow(win.id, "right"); setSnapMenuOpen(false); }} />
										</div>
										{/* 4 quarters */}
										<div className="os-snap-layout-box os-snap-layout-box--quad" aria-label="Quarters">
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "tl" ? " is-active" : "")} title="Top-Left" aria-label="Snap Top-Left" onClick={() => { snapWindow(win.id, "tl"); setSnapMenuOpen(false); }} />
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "tr" ? " is-active" : "")} title="Top-Right" aria-label="Snap Top-Right" onClick={() => { snapWindow(win.id, "tr"); setSnapMenuOpen(false); }} />
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "bl" ? " is-active" : "")} title="Bottom-Left" aria-label="Snap Bottom-Left" onClick={() => { snapWindow(win.id, "bl"); setSnapMenuOpen(false); }} />
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "br" ? " is-active" : "")} title="Bottom-Right" aria-label="Snap Bottom-Right" onClick={() => { snapWindow(win.id, "br"); setSnapMenuOpen(false); }} />
										</div>
										{/* 3-column thirds */}
										<div className="os-snap-layout-box os-snap-layout-box--3col" aria-label="Thirds">
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "third-1" ? " is-active" : "")} title="Left Third" aria-label="Snap Left Third" onClick={() => { snapWindow(win.id, "third-1"); setSnapMenuOpen(false); }} />
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "third-2" ? " is-active" : "")} title="Center Third" aria-label="Snap Center Third" onClick={() => { snapWindow(win.id, "third-2"); setSnapMenuOpen(false); }} />
											<button type="button" className={"os-snap-layout-cell" + (win.snap === "third-3" ? " is-active" : "")} title="Right Third" aria-label="Snap Right Third" onClick={() => { snapWindow(win.id, "third-3"); setSnapMenuOpen(false); }} />
										</div>
									</div>
								</div>
							)}
						</div>
						<button
							className="os-window-btn os-window-btn--close"
							aria-label="Close"
							onPointerDown={e => e.stopPropagation()}
							onClick={e => { e.stopPropagation(); leave("close"); }}
						>
							<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
								<path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
							</svg>
						</button>
					</div>
				</div>

				{/* ── App content ── */}
				<div className="os-window-content">
					<CrashBoundary appId={win.appId} onClose={() => closeWindow(win.id)}>
						<Suspense fallback={<div className="os-app-loading" role="status">Loading app…</div>}>
							<AppComponent windowId={win.id} props={win.props} />
						</Suspense>
					</CrashBoundary>
				</div>

				{/* ── Edge and corner handles (the bottom-right corner is the one below) — hidden when maximised/snapped ── */}
				{!isMaxed && ["n", "s", "e", "w", "ne", "nw", "sw"].map((dir) => (
					<div
						key={dir}
						className={"os-window-rh os-window-rh--" + dir}
						data-dir={dir}
						onPointerDown={onResizeDown}
						onPointerMove={onResizeMove}
						onPointerUp={onResizeUp}
						onPointerCancel={onResizeUp}
					/>
				))}
				{/* ── Resize handle — bottom-right corner ── */}
				{!isMaxed && (
					<div
						className="os-window-resize-handle"
						data-dir="se"
						onPointerDown={onResizeDown}
						onPointerMove={onResizeMove}
						onPointerUp={onResizeUp}
						onPointerCancel={onResizeUp}
					/>
				)}
			</div>

			{/* ── Titlebar right-click context menu ── */}
			{titleMenu && createPortal(
				<div
					ref={titleMenuRef}
					className="os-window-ctx-menu"
					style={{ left: titleMenu.x, top: titleMenu.y }}
					role="menu"
				>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); leave("min"); }}
					>
						Minimize
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); toggleMaximize(win.id); }}
					>
						{isMaxed ? "Restore" : "Maximize"}
					</button>
					<div className="os-window-ctx-sep" />
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "left"); }}
					>
						Snap Left
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "right"); }}
					>
						Snap Right
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "tl"); }}
					>
						Snap Top-Left
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "tr"); }}
					>
						Snap Top-Right
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "bl"); }}
					>
						Snap Bottom-Left
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "br"); }}
					>
						Snap Bottom-Right
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "third-1"); }}
					>
						Snap Left Third
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "third-2"); }}
					>
						Snap Center Third
					</button>
					<button
						className="os-window-ctx-item"
						role="menuitem"
						onClick={() => { setTitleMenu(null); snapWindow(win.id, "third-3"); }}
					>
						Snap Right Third
					</button>
					{moveWindowToDesk && desks.length > 0 && (
						<>
							<div className="os-window-ctx-sep" />
							<div className="os-window-ctx-sublabel">Move to Desk</div>
							{desks.map(d => (
								<button
									key={d.id}
									className={"os-window-ctx-item" + (d.id === winDeskId ? " active" : "")}
									role="menuitem"
									disabled={d.id === winDeskId}
									onClick={() => { setTitleMenu(null); moveWindowToDesk(win.id, d.id); }}
								>
									{d.name}{d.id === winDeskId ? " (current)" : ""}
								</button>
							))}
						</>
					)}
					<div className="os-window-ctx-sep" />
					<button
						className="os-window-ctx-item os-window-ctx-item--danger"
						role="menuitem"
						onClick={() => { setTitleMenu(null); leave("close"); }}
					>
						Close
					</button>
				</div>,
				document.body
			)}
		</>
	);
}
