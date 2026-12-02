import { useState, useEffect, useRef, useCallback } from "react";
import { evaluate } from "../../expression.js";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/graphing.css";

// ── Constants ─────────────────────────────────────────────────────────────────

const LS_KEY = "mathlabos-graphing-v2";
const COLORS = [
	"#8ab4f8", "#f28b82", "#81c995",
	"#fdd663", "#c58af9", "#ff8d4a", "#45bcd8",
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function loadFns() {
	try {
		const raw = localStorage.getItem(LS_KEY);
		if (raw) {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) {
				return parsed
					.map((f, i) => ({
						id: f.id || String(Date.now() + i),
						expr: String(f.expr || ""),
						enabled: f.enabled !== false,
						color: f.color || COLORS[i % COLORS.length],
					}))
					.filter((f) => f.expr.trim());
			}
		}
	} catch { /* ignore */ }
	return [];
}

function saveFns(list) {
	try {
		localStorage.setItem(
			LS_KEY,
			JSON.stringify(list.map(({ id, expr, enabled, color }) => ({ id, expr, enabled, color }))),
		);
	} catch { /* ignore */ }
}

/** Evaluate expr with x substituted as a string number. */
function evalAt(expr, x) {
	const sub = expr.replace(/\bx\b/g, "(" + x + ")");
	return evaluate(sub);
}

/** Return a "nice" grid step in math units so that ~70 CSS pixels fit one step. */
function niceStep(scale) {
	const rawStep = 70 / scale;
	const logRaw = Math.log10(rawStep);
	if (!isFinite(logRaw)) return 1;
	const pow = Math.pow(10, Math.floor(logRaw));
	if (!isFinite(pow) || pow <= 0) return 1;
	const frac = rawStep / pow;
	if (frac < 1.5) return pow;
	if (frac < 3.5) return 2 * pow;
	if (frac < 7.5) return 5 * pow;
	return 10 * pow;
}

/** Format a tick value to avoid floating-point noise. */
function formatTick(val, step) {
	if (Math.abs(val) < step * 0.01) return "0";
	const decimals = Math.max(0, -Math.floor(Math.log10(step)));
	return parseFloat(val.toFixed(decimals + 1)).toString();
}

let _uid = 0;
function uid() { return String(++_uid) + "_" + Date.now(); }

// ── Component ─────────────────────────────────────────────────────────────────

export default function GraphingApp({ windowId, props }) {
	const canvasRef  = useRef(null);
	const wrapRef    = useRef(null);
	const viewRef    = useRef({ ox: 0, oy: 0, scale: 60 });
	const fnsRef     = useRef(loadFns());
	const dragRef    = useRef(null);
	const pinchRef   = useRef(null);
	const ptrsRef    = useRef(new Map()); // pointerId → {x, y}
	const dprRef     = useRef(1);
	const hoverRef   = useRef(null); // { logX } or null

	const [fns, _setFns]         = useState(fnsRef.current);
	const [input, setInput]      = useState("");
	const [inputError, setInputError] = useState("");
	const [hoverInfo, setHoverInfo]   = useState(null);

	/** Sync fnsRef, React state, and localStorage atomically. */
	const setFns = useCallback((updater) => {
		const next = typeof updater === "function" ? updater(fnsRef.current) : updater;
		fnsRef.current = next;
		_setFns(next);
		saveFns(next);
	}, []);

	// ── Draw ──────────────────────────────────────────────────────────────────

	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const dpr = dprRef.current;
		// Logical (CSS) dimensions
		const W = canvas.width / dpr;
		const H = canvas.height / dpr;
		if (W <= 0 || H <= 0) return;

		const ctx = canvas.getContext("2d");
		ctx.save();
		ctx.scale(dpr, dpr);
		ctx.clearRect(0, 0, W, H);

		const { ox, oy, scale } = viewRef.current;
		const hover = hoverRef.current;

		// Theme colours — read once per frame
		const cs      = getComputedStyle(document.documentElement);
		const bg       = cs.getPropertyValue("--os-surface").trim()      || "#2d2f34";
		const gridMaj  = cs.getPropertyValue("--os-border").trim()        || "rgba(255,255,255,0.10)";
		const axisCol  = cs.getPropertyValue("--os-text-muted").trim()    || "#9aa0a6";
		const textCol  = cs.getPropertyValue("--os-text").trim()          || "#e8eaed";

		// Background
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, W, H);

		const cx = W / 2 + ox;
		const cy = H / 2 + oy;
		const step = niceStep(scale);

		// Minor grid (step/5)
		const minorStep = step / 5;
		const mss = minorStep * scale;
		if (mss >= 4) { // only draw minor lines when spaced enough
			ctx.strokeStyle = "rgba(128,128,128,0.08)";
			ctx.lineWidth = 0.5;
			const mStartX = Math.ceil(-cx / mss) - 1;
			const mEndX   = Math.floor((W - cx) / mss) + 1;
			for (let i = mStartX; i <= mEndX; i++) {
				const px = cx + i * mss;
				ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
			}
			const mStartY = Math.ceil(-cy / mss) - 1;
			const mEndY   = Math.floor((H - cy) / mss) + 1;
			for (let i = mStartY; i <= mEndY; i++) {
				const py = cy + i * mss;
				ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(W, py); ctx.stroke();
			}
		}

		// Major grid
		const ss = step * scale;
		ctx.strokeStyle = gridMaj;
		ctx.lineWidth = 1;
		const gStartX = Math.ceil(-cx / ss) - 1;
		const gEndX   = Math.floor((W - cx) / ss) + 1;
		for (let i = gStartX; i <= gEndX; i++) {
			const px = cx + i * ss;
			ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
		}
		const gStartY = Math.ceil(-cy / ss) - 1;
		const gEndY   = Math.floor((H - cy) / ss) + 1;
		for (let i = gStartY; i <= gEndY; i++) {
			const py = cy + i * ss;
			ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(W, py); ctx.stroke();
		}

		// Axes
		ctx.strokeStyle = axisCol;
		ctx.lineWidth = 1.5;
		ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
		ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();

		// Axis arrowheads
		ctx.fillStyle = axisCol;
		ctx.beginPath(); ctx.moveTo(W - 2, cy); ctx.lineTo(W - 9, cy - 4); ctx.lineTo(W - 9, cy + 4); ctx.closePath(); ctx.fill();
		ctx.beginPath(); ctx.moveTo(cx, 2);     ctx.lineTo(cx - 4, 9);     ctx.lineTo(cx + 4, 9);     ctx.closePath(); ctx.fill();

		// Tick labels
		ctx.font = "10px 'Google Sans', system-ui, sans-serif";
		ctx.fillStyle = textCol;
		for (let i = gStartX; i <= gEndX; i++) {
			if (i === 0) continue;
			const val = i * step;
			const px  = cx + val * scale;
			ctx.textAlign    = "center";
			ctx.textBaseline = "top";
			const labelY = Math.min(Math.max(cy + 4, 4), H - 14);
			ctx.fillText(formatTick(val, step), px, labelY);
		}
		for (let i = gStartY; i <= gEndY; i++) {
			if (i === 0) continue;
			const val = i * step;
			const py  = cy - val * scale;
			ctx.textAlign    = "right";
			ctx.textBaseline = "middle";
			const labelX = Math.min(Math.max(cx - 4, 4), W - 4);
			ctx.fillText(formatTick(val, step), labelX, py);
		}
		// "0" at origin
		ctx.fillStyle    = axisCol;
		ctx.textAlign    = "right";
		ctx.textBaseline = "top";
		ctx.fillText("0", Math.min(Math.max(cx - 4, 4), W - 4), Math.min(Math.max(cy + 4, 4), H - 14));

		// Plot curves
		const activeFns = fnsRef.current.filter((f) => f.enabled);
		activeFns.forEach((fn) => {
			ctx.strokeStyle = fn.color;
			ctx.lineWidth   = 2;
			ctx.beginPath();
			let started = false;
			let prevPy  = null;

			for (let px = 0; px < W; px++) {
				const mathX = (px - cx) / scale;
				let mathY;
				try {
					mathY = evalAt(fn.expr, mathX);
					if (!isFinite(mathY)) { started = false; prevPy = null; continue; }
				} catch { started = false; prevPy = null; continue; }

				const py = cy - mathY * scale;

				// Break line on large discontinuities (tan-like asymptotes)
				if (started && prevPy !== null && Math.abs(py - prevPy) > H * 0.8) {
					ctx.stroke();
					ctx.beginPath();
					started = false;
				}

				if (!started) { ctx.moveTo(px, py); started = true; }
				else ctx.lineTo(px, py);
				prevPy = py;
			}
			ctx.stroke();
		});

		// Hover crosshair + dots
		if (hover !== null) {
			const hpx = cx + hover.logX * scale;
			// Dashed vertical line
			ctx.strokeStyle = "rgba(200,200,200,0.28)";
			ctx.lineWidth   = 1;
			ctx.setLineDash([4, 4]);
			ctx.beginPath(); ctx.moveTo(hpx, 0); ctx.lineTo(hpx, H); ctx.stroke();
			ctx.setLineDash([]);

			// Dots at each function's y value
			activeFns.forEach((fn) => {
				try {
					const mathY = evalAt(fn.expr, hover.logX);
					if (!isFinite(mathY)) return;
					const hpy = cy - mathY * scale;
					if (hpy < -12 || hpy > H + 12) return;
					ctx.beginPath();
					ctx.arc(hpx, hpy, 4.5, 0, Math.PI * 2);
					ctx.fillStyle = fn.color;
					ctx.fill();
					ctx.strokeStyle = bg;
					ctx.lineWidth   = 1.5;
					ctx.stroke();
				} catch { /* ignore */ }
			});
		}

		ctx.restore();
	}, []); // stable — reads all mutable state from refs

	// ── Resize observer ───────────────────────────────────────────────────────

	useEffect(() => {
		const wrap   = wrapRef.current;
		const canvas = canvasRef.current;
		if (!wrap || !canvas) return;

		const obs = new ResizeObserver((entries) => {
			const rect = entries[0].contentRect;
			const dpr  = window.devicePixelRatio || 1;
			dprRef.current    = dpr;
			canvas.width      = Math.floor(rect.width  * dpr);
			canvas.height     = Math.floor(rect.height * dpr);
			canvas.style.width  = rect.width  + "px";
			canvas.style.height = rect.height + "px";
			draw();
		});
		obs.observe(wrap);
		return () => obs.disconnect();
	}, [draw]);

	// Initial draw + redraw when fns list changes
	useEffect(() => { draw(); }, [draw, fns]);

	// ── Pointer events (pan + pinch) ──────────────────────────────────────────

	const onPointerDown = useCallback((e) => {
		e.currentTarget.setPointerCapture(e.pointerId);
		ptrsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

		if (ptrsRef.current.size === 1) {
			dragRef.current  = { x: e.clientX, y: e.clientY, ox: viewRef.current.ox, oy: viewRef.current.oy };
			pinchRef.current = null;
		} else {
			dragRef.current = null;
			const pts  = [...ptrsRef.current.values()];
			const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
			pinchRef.current = { dist, scale: viewRef.current.scale };
		}
	}, []);

	const onPointerMove = useCallback((e) => {
		if (!ptrsRef.current.has(e.pointerId)) return;
		ptrsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

		if (ptrsRef.current.size >= 2 && pinchRef.current) {
			const pts  = [...ptrsRef.current.values()];
			const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
			viewRef.current.scale = Math.max(10, Math.min(500, pinchRef.current.scale * dist / pinchRef.current.dist));
			draw();
		} else if (ptrsRef.current.size === 1 && dragRef.current) {
			viewRef.current.ox = dragRef.current.ox + (e.clientX - dragRef.current.x);
			viewRef.current.oy = dragRef.current.oy + (e.clientY - dragRef.current.y);
			draw();
		}
	}, [draw]);

	const onPointerUp = useCallback((e) => {
		ptrsRef.current.delete(e.pointerId);
		if (ptrsRef.current.size < 2) pinchRef.current = null;
		if (ptrsRef.current.size === 0) dragRef.current = null;
	}, []);

	// ── Wheel zoom ────────────────────────────────────────────────────────────

	const onWheel = useCallback((e) => {
		e.preventDefault();
		const factor = e.deltaY > 0 ? 0.9 : 1.1;
		viewRef.current.scale = Math.max(10, Math.min(500, viewRef.current.scale * factor));
		draw();
	}, [draw]);

	// ── Hover tooltip ─────────────────────────────────────────────────────────

	const onMouseMove = useCallback((e) => {
		if (dragRef.current) return;
		const canvas = canvasRef.current;
		if (!canvas) return;
		const rect  = canvas.getBoundingClientRect();
		const px    = e.clientX - rect.left;
		const py    = e.clientY - rect.top;
		const { ox, scale } = viewRef.current;
		const cx    = rect.width / 2 + ox;
		const logX  = (px - cx) / scale;

		hoverRef.current = { logX };

		const activeFns = fnsRef.current.filter((f) => f.enabled);
		const vals = activeFns.map((fn) => {
			try {
				const y = evalAt(fn.expr, logX);
				if (!isFinite(y)) return null;
				return { id: fn.id, expr: fn.expr, color: fn.color, y };
			} catch { return null; }
		}).filter(Boolean);

		setHoverInfo({ px, py, x: logX, vals });
		draw();
	}, [draw]);

	const onMouseLeave = useCallback(() => {
		hoverRef.current = null;
		setHoverInfo(null);
		draw();
	}, [draw]);

	// ── Zoom buttons ──────────────────────────────────────────────────────────

	const zoomIn    = useCallback(() => { viewRef.current.scale = Math.min(500, viewRef.current.scale * 1.25); draw(); }, [draw]);
	const zoomOut   = useCallback(() => { viewRef.current.scale = Math.max(10,  viewRef.current.scale / 1.25); draw(); }, [draw]);
	const resetView = useCallback(() => { viewRef.current = { ox: 0, oy: 0, scale: 60 }; draw(); }, [draw]);

	// ── Add / toggle / remove functions ──────────────────────────────────────

	const handleAdd = useCallback(() => {
		const expr = input.trim();
		if (!expr) return;
		try {
			evalAt(expr, 0);
			evalAt(expr, 1);
			setInputError("");
		} catch (err) {
			setInputError(err.message);
			return;
		}

		setFns((prev) => {
			if (prev.some((f) => f.expr === expr)) return prev;
			const color = COLORS[prev.length % COLORS.length];
			return [...prev, { id: uid(), expr, enabled: true, color }];
		});
		setInput("");
	}, [input, setFns]);

	const handleInputKeyDown = useCallback((e) => {
		if (e.key === "Enter") handleAdd();
	}, [handleAdd]);

	const toggleFn = useCallback((id) => {
		setFns((prev) => prev.map((f) => f.id === id ? { ...f, enabled: !f.enabled } : f));
		draw();
	}, [setFns, draw]);

	const removeFn = useCallback((id) => {
		setFns((prev) => prev.filter((f) => f.id !== id));
		draw();
	}, [setFns, draw]);

	// ── Tooltip placement (flip when too close to right edge) ─────────────────

	const tooltipLeft = hoverInfo
		? (hoverInfo.px + 16 > (wrapRef.current?.clientWidth ?? 0) - 150
			? hoverInfo.px - 130
			: hoverInfo.px + 16)
		: 0;

	// ── Render ────────────────────────────────────────────────────────────────

	return (
		<div className="graph-root">
			{/* Header */}
			<div className="graph-header">
				<Icon name="graphing" size={18} />
				<span className="graph-title">Graphing Calculator</span>
			</div>

			{/* Toolbar */}
			<div className="graph-toolbar">
				<span className="graph-label">f(x) =</span>
				<input
					className="graph-input"
					value={input}
					onChange={(e) => { setInput(e.target.value); setInputError(""); }}
					onKeyDown={handleInputKeyDown}
					placeholder="e.g. sin(x),  x^2 − 3"
					spellCheck={false}
					aria-label="Function expression"
				/>
				<button className="graph-btn graph-btn-primary" onClick={handleAdd}>
					Add
				</button>
				{inputError && <span className="graph-error">{inputError}</span>}
			</div>

			{/* Canvas area */}
			<div ref={wrapRef} className="graph-canvas-wrap">
				<canvas
					ref={canvasRef}
					className="graph-canvas"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={onPointerUp}
					onPointerCancel={onPointerUp}
					onWheel={onWheel}
					onMouseMove={onMouseMove}
					onMouseLeave={onMouseLeave}
				/>

				{/* Zoom controls */}
				<div className="graph-zoom-controls">
					<button className="graph-zoom-btn" onClick={zoomIn}    title="Zoom in"    aria-label="Zoom in">+</button>
					<button className="graph-zoom-btn" onClick={zoomOut}   title="Zoom out"   aria-label="Zoom out">−</button>
					<button className="graph-zoom-btn" onClick={resetView} title="Reset view" aria-label="Reset view" style={{ fontSize: 12 }}>⌂</button>
				</div>

				{/* Hover tooltip */}
				{hoverInfo && hoverInfo.vals.length > 0 && (
					<div
						className="graph-tooltip"
						style={{
							left: tooltipLeft,
							top: Math.max(8, hoverInfo.py - 12),
						}}
					>
						<div className="graph-tooltip-x">x = {hoverInfo.x.toFixed(3)}</div>
						{hoverInfo.vals.map((v) => (
							<div key={v.id} className="graph-tooltip-row">
								<span className="graph-tooltip-dot" style={{ background: v.color }} />
								<span>{v.y.toFixed(4)}</span>
							</div>
						))}
					</div>
				)}
			</div>

			{/* Hint */}
			<div className="graph-hint">Drag to pan · Scroll / pinch to zoom</div>

			{/* Legend */}
			{fns.length > 0 && (
				<div className="graph-legend">
					{fns.map((fn) => (
						<div
							key={fn.id}
							className={`graph-fn-item${fn.enabled ? "" : " graph-fn-disabled"}`}
						>
							<button
								className="graph-fn-toggle"
								style={{
									background: fn.enabled ? fn.color : "transparent",
									borderColor: fn.color,
									color: fn.color,
								}}
								onClick={() => toggleFn(fn.id)}
								aria-label={fn.enabled ? `Hide ${fn.expr}` : `Show ${fn.expr}`}
								title={fn.enabled ? "Hide" : "Show"}
							/>
							<span
								className="graph-fn-expr"
								onClick={() => setInput(fn.expr)}
								title={`Click to edit: ${fn.expr}`}
							>
								{fn.expr}
							</span>
							<button
								className="graph-fn-remove"
								onClick={() => removeFn(fn.id)}
								aria-label={`Remove ${fn.expr}`}
								title="Remove"
							>
								×
							</button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
