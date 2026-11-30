import { useState, useEffect, useRef, useCallback } from "react";
import "../library-productivity.css";

const MAX_UNDO = 30;

const TOOLS = [
	{ id: "pen",    label: "Pen"    },
	{ id: "eraser", label: "Eraser" },
	{ id: "line",   label: "Line"   },
	{ id: "rect",   label: "Rect"   },
	{ id: "circle", label: "Circle" },
];

function getPos(e, canvas) {
	const rect = canvas.getBoundingClientRect();
	const sx = canvas.width / rect.width;
	const sy = canvas.height / rect.height;
	const src = e.touches ? e.touches[0] : e;
	return {
		x: (src.clientX - rect.left) * sx,
		y: (src.clientY - rect.top) * sy,
	};
}

export default function PaintApp({ windowId, props }) {
	const canvasRef = useRef(null);
	const [tool, setTool]   = useState("pen");
	const [color, setColor] = useState("#1e1e1e");
	const [size, setSize]   = useState(4);
	const [undoLen, setUndoLen] = useState(0);

	const toolRef   = useRef(tool);
	const colorRef  = useRef(color);
	const sizeRef   = useRef(size);
	const undoStack = useRef([]);
	const drawing   = useRef(false);
	const startPos  = useRef(null);
	const lastPos   = useRef(null);
	const snapshot  = useRef(null);

	useEffect(() => { toolRef.current  = tool;  }, [tool]);
	useEffect(() => { colorRef.current = color; }, [color]);
	useEffect(() => { sizeRef.current  = size;  }, [size]);

	// Fill white on mount
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
	}, []);

	const pushUndo = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		undoStack.current.push(canvas.toDataURL());
		if (undoStack.current.length > MAX_UNDO) undoStack.current.shift();
		setUndoLen(undoStack.current.length);
	}, []);

	const undo = useCallback(() => {
		if (undoStack.current.length === 0) return;
		const canvas = canvasRef.current;
		if (!canvas) return;
		const dataUrl = undoStack.current.pop();
		setUndoLen(undoStack.current.length);
		const ctx = canvas.getContext("2d");
		const img = new Image();
		img.onload = () => {
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(img, 0, 0);
		};
		img.src = dataUrl;
	}, []);

	const clear = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		pushUndo();
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
	}, [pushUndo]);

	const savePng = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		canvas.toBlob(blob => {
			if (!blob) return;
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = "drawing.png";
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			URL.revokeObjectURL(url);
		}, "image/png");
	}, []);

	const onDown = useCallback((e) => {
		e.preventDefault();
		const canvas = canvasRef.current;
		if (!canvas) return;
		const pos = getPos(e, canvas);
		pushUndo();
		drawing.current = true;
		startPos.current = pos;
		lastPos.current = pos;
		const ctx = canvas.getContext("2d");
		const t = toolRef.current;
		if (t === "pen") {
			ctx.globalCompositeOperation = "source-over";
			ctx.strokeStyle = colorRef.current;
			ctx.lineWidth = sizeRef.current;
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.beginPath();
			ctx.moveTo(pos.x, pos.y);
		} else if (t === "eraser") {
			ctx.globalCompositeOperation = "destination-out";
			ctx.lineWidth = sizeRef.current * 3;
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.beginPath();
			ctx.moveTo(pos.x, pos.y);
		} else {
			// shape tools: save snapshot for live preview
			snapshot.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
		}
	}, [pushUndo]);

	const onMove = useCallback((e) => {
		if (!drawing.current) return;
		e.preventDefault();
		const canvas = canvasRef.current;
		if (!canvas) return;
		const pos = getPos(e, canvas);
		const ctx = canvas.getContext("2d");
		const t = toolRef.current;

		if (t === "pen") {
			ctx.globalCompositeOperation = "source-over";
			ctx.strokeStyle = colorRef.current;
			ctx.lineWidth = sizeRef.current;
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.lineTo(pos.x, pos.y);
			ctx.stroke();
			ctx.beginPath();
			ctx.moveTo(pos.x, pos.y);
		} else if (t === "eraser") {
			ctx.globalCompositeOperation = "destination-out";
			ctx.lineWidth = sizeRef.current * 3;
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.lineTo(pos.x, pos.y);
			ctx.stroke();
			ctx.beginPath();
			ctx.moveTo(pos.x, pos.y);
		} else if (snapshot.current) {
			// Live preview: restore snapshot then draw
			ctx.globalCompositeOperation = "source-over";
			ctx.putImageData(snapshot.current, 0, 0);
			const sp = startPos.current;
			ctx.strokeStyle = colorRef.current;
			ctx.lineWidth = sizeRef.current;
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.beginPath();
			if (t === "line") {
				ctx.moveTo(sp.x, sp.y);
				ctx.lineTo(pos.x, pos.y);
				ctx.stroke();
			} else if (t === "rect") {
				ctx.strokeRect(sp.x, sp.y, pos.x - sp.x, pos.y - sp.y);
			} else if (t === "circle") {
				const rx = Math.abs(pos.x - sp.x) / 2;
				const ry = Math.abs(pos.y - sp.y) / 2;
				const cx = sp.x + (pos.x - sp.x) / 2;
				const cy = sp.y + (pos.y - sp.y) / 2;
				ctx.ellipse(cx, cy, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, 2 * Math.PI);
				ctx.stroke();
			}
		}
		lastPos.current = pos;
	}, []);

	const onUp = useCallback((e) => {
		if (!drawing.current) return;
		drawing.current = false;
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		ctx.globalCompositeOperation = "source-over";
		if (snapshot.current) {
			// Final shape is already drawn in onMove; just clear snapshot
			snapshot.current = null;
		}
		startPos.current = null;
		lastPos.current = null;
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		canvas.addEventListener("pointerdown", onDown);
		canvas.addEventListener("pointermove", onMove);
		canvas.addEventListener("pointerup", onUp);
		canvas.addEventListener("pointerleave", onUp);
		return () => {
			canvas.removeEventListener("pointerdown", onDown);
			canvas.removeEventListener("pointermove", onMove);
			canvas.removeEventListener("pointerup", onUp);
			canvas.removeEventListener("pointerleave", onUp);
		};
	}, [onDown, onMove, onUp]);

	return (
		<div className="os-prod-paint">
			<div className="os-prod-paint-toolbar">
				{TOOLS.map(t => (
					<button
						key={t.id}
						className={"os-prod-filter-btn" + (tool === t.id ? " os-prod-active" : "")}
						onClick={() => setTool(t.id)}
					>
						{t.label}
					</button>
				))}
				<div className="os-prod-paint-sep" />
				<label className="os-prod-paint-color-wrap" aria-label="Stroke colour">
					<input
						type="color"
						value={color}
						onChange={e => setColor(e.target.value)}
						aria-label="Stroke colour"
					/>
				</label>
				<div className="os-prod-paint-size-wrap">
					<span className="os-prod-muted">Size:</span>
					<input
						type="range"
						min="1"
						max="40"
						value={size}
						onChange={e => setSize(Number(e.target.value))}
						aria-label="Brush size"
					/>
					<span className="os-prod-muted">{size}px</span>
				</div>
				<div className="os-prod-paint-sep" />
				<button
					className="os-prod-btn"
					onClick={undo}
					disabled={undoLen === 0}
					aria-label="Undo"
				>
					Undo
				</button>
				<button className="os-prod-btn" onClick={clear}>Clear</button>
				<button className="os-prod-btn os-prod-btn-primary" onClick={savePng}>Save PNG</button>
			</div>
			<div className="os-prod-paint-canvas-wrap">
				<canvas
					ref={canvasRef}
					width={760}
					height={520}
					className="os-prod-paint-canvas"
					aria-label="Drawing canvas"
					role="img"
				/>
			</div>
		</div>
	);
}
