import { useState, useEffect, useRef, useCallback } from "react";
import { evaluate } from "../../expression.js";
import "../library-math.css";

// ── Constants ─────────────────────────────────────────────────────────────────

const LS_KEY = "mathlabos-graph-v1";
const MAX_SAVED = 5;
const COLORS = ["#8ab4f8","#f28b82","#81c995","#fdd663","#c58af9"];

// ── Helpers ───────────────────────────────────────────────────────────────────

function loadSaved() {
	try {
		const raw = localStorage.getItem(LS_KEY);
		if (raw) return JSON.parse(raw);
	} catch { /* ignore */ }
	return [];
}

function saveSaved(list) {
	try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

/** Evaluate expr with x substituted as a string number. */
function evalAt(expr, x) {
	// Replace standalone x with (number) to avoid partial matches in identifiers
	const sub = expr.replace(/\bx\b/g, "(" + x + ")");
	return evaluate(sub);
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function GraphingApp({ windowId, props }) {
	const canvasRef = useRef(null);
	const wrapRef = useRef(null);

	const [input, setInput] = useState("sin(x)");
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(loadSaved);

	// View state: offset = canvas-pixel offset of math origin from canvas center
	const viewRef = useRef({ ox: 0, oy: 0, scale: 60 });
	const dragRef = useRef(null);

	// ── Draw ──────────────────────────────────────────────────────────────────

	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const { width: W, height: H } = canvas;
		const ctx = canvas.getContext("2d");
		const { ox, oy, scale } = viewRef.current;

		// Get CSS variables from body for theming
		const style = getComputedStyle(document.documentElement);
		const bg       = style.getPropertyValue("--os-surface").trim()  || "#2d2f34";
		const gridCol  = style.getPropertyValue("--os-border").trim()   || "rgba(255,255,255,0.1)";
		const axisCol  = style.getPropertyValue("--os-text-muted").trim() || "#9aa0a6";
		const textCol  = style.getPropertyValue("--os-text").trim()     || "#e8eaed";

		ctx.clearRect(0, 0, W, H);
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, W, H);

		const cx = W / 2 + ox;
		const cy = H / 2 + oy;

		// Grid
		ctx.strokeStyle = gridCol;
		ctx.lineWidth = 1;

		const startX = Math.floor((-cx) / scale);
		const endX   = Math.ceil((W - cx) / scale);
		for (let gx = startX; gx <= endX; gx++) {
			const px = cx + gx * scale;
			ctx.beginPath();
			ctx.moveTo(px, 0);
			ctx.lineTo(px, H);
			ctx.stroke();
		}
		const startY = Math.floor((-cy) / scale);
		const endY   = Math.ceil((H - cy) / scale);
		for (let gy = startY; gy <= endY; gy++) {
			const py = cy + gy * scale;
			ctx.beginPath();
			ctx.moveTo(0, py);
			ctx.lineTo(W, py);
			ctx.stroke();
		}

		// Axes
		ctx.strokeStyle = axisCol;
		ctx.lineWidth = 1.5;
		ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
		ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();

		// Axis labels
		ctx.fillStyle = textCol;
		ctx.font = "10px monospace";
		ctx.textAlign = "center";
		for (let gx = startX; gx <= endX; gx++) {
			if (gx === 0) continue;
			const px = cx + gx * scale;
			ctx.fillText(String(gx), px, cy + 12);
		}
		ctx.textAlign = "right";
		for (let gy = startY; gy <= endY; gy++) {
			if (gy === 0) continue;
			const py = cy - gy * scale;
			ctx.fillText(String(gy), cx - 4, py + 3);
		}

		// Plot curves: saved + current input (if non-empty)
		const toDraw = [...saved];
		const currentTrimmed = input.trim();
		if (currentTrimmed) {
			toDraw.push({ expr: currentTrimmed, _current: true });
		}

		toDraw.forEach((item, idx) => {
			const color = COLORS[idx % COLORS.length];
			ctx.strokeStyle = color;
			ctx.lineWidth = 2;
			ctx.beginPath();
			let started = false;

			for (let px = 0; px < W; px++) {
				const mathX = (px - cx) / scale;
				let mathY;
				try {
					mathY = evalAt(item.expr, mathX);
					if (!isFinite(mathY)) { started = false; continue; }
				} catch { started = false; continue; }
				const py = cy - mathY * scale;
				if (!started) { ctx.moveTo(px, py); started = true; }
				else ctx.lineTo(px, py);
			}
			ctx.stroke();
		});
	}, [input, saved]);

	// ── Resize observer ───────────────────────────────────────────────────────

	useEffect(() => {
		const wrap = wrapRef.current;
		const canvas = canvasRef.current;
		if (!wrap || !canvas) return;

		const obs = new ResizeObserver((entries) => {
			const e = entries[0];
			canvas.width  = Math.floor(e.contentRect.width);
			canvas.height = Math.floor(e.contentRect.height);
			draw();
		});
		obs.observe(wrap);
		return () => obs.disconnect();
	}, [draw]);

	useEffect(() => { draw(); }, [draw]);

	// ── Pointer (pan) ─────────────────────────────────────────────────────────

	const onPointerDown = (e) => {
		e.currentTarget.setPointerCapture(e.pointerId);
		dragRef.current = { x: e.clientX, y: e.clientY, ox: viewRef.current.ox, oy: viewRef.current.oy };
	};

	const onPointerMove = (e) => {
		if (!dragRef.current) return;
		const dx = e.clientX - dragRef.current.x;
		const dy = e.clientY - dragRef.current.y;
		viewRef.current.ox = dragRef.current.ox + dx;
		viewRef.current.oy = dragRef.current.oy + dy;
		draw();
	};

	const onPointerUp = () => { dragRef.current = null; };

	// ── Wheel (zoom) ─────────────────────────────────────────────────────────

	const onWheel = (e) => {
		e.preventDefault();
		const factor = e.deltaY > 0 ? 0.9 : 1.1;
		viewRef.current.scale = Math.max(10, Math.min(300, viewRef.current.scale * factor));
		draw();
	};

	// ── Save ─────────────────────────────────────────────────────────────────

	const handleSave = () => {
		const expr = input.trim();
		if (!expr) return;
		// validate
		try { evalAt(expr, 1); setError(""); }
		catch (err) { setError(err.message); return; }

		setSaved((prev) => {
			if (prev.some((s) => s.expr === expr)) return prev;
			const next = [{ expr }, ...prev].slice(0, MAX_SAVED);
			saveSaved(next);
			return next;
		});
	};

	const handleDelete = (expr) => {
		setSaved((prev) => {
			const next = prev.filter((s) => s.expr !== expr);
			saveSaved(next);
			return next;
		});
	};

	const handleLoad = (expr) => {
		setInput(expr);
		setError("");
	};

	const handleInputChange = (e) => {
		setInput(e.target.value);
		setError("");
	};

	const handleInputKeyDown = (e) => {
		if (e.key === "Enter") handleSave();
	};

	return (
		<div className="os-math-graph">
			<div className="os-math-graph-toolbar">
				<span className="os-math-label">f(x) =</span>
				<input
					className="os-math-graph-fn-input"
					value={input}
					onChange={handleInputChange}
					onKeyDown={handleInputKeyDown}
					placeholder="e.g. sin(x) or x^2 - 3"
					spellCheck={false}
					aria-label="Function expression"
				/>
				<button className="os-math-btn os-math-btn-primary os-math-btn-sm" onClick={handleSave}>
					Save
				</button>
				<button className="os-math-btn os-math-btn-sm" onClick={() => { viewRef.current = { ox: 0, oy: 0, scale: 60 }; draw(); }}>
					Reset view
				</button>
				{error && <span className="os-math-graph-fn-error">{error}</span>}
			</div>

			<div
				ref={wrapRef}
				className="os-math-graph-canvas-wrap"
			>
				<canvas
					ref={canvasRef}
					className="os-math-graph-canvas"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={onPointerUp}
					onPointerCancel={onPointerUp}
					onWheel={onWheel}
				/>
			</div>

			<p className="os-math-graph-hint">Drag to pan · Scroll to zoom</p>

			{saved.length > 0 && (
				<div className="os-math-graph-saved">
					{saved.map((item, idx) => (
						<div
							key={item.expr}
							className="os-math-graph-saved-item"
							style={{ borderLeftColor: COLORS[idx % COLORS.length], borderLeftWidth: 3 }}
							onClick={() => handleLoad(item.expr)}
							title="Click to load"
						>
							<span>{item.expr}</span>
							<button
								className="os-math-graph-saved-del"
								onClick={(e) => { e.stopPropagation(); handleDelete(item.expr); }}
								aria-label={`Remove ${item.expr}`}
							>×</button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
