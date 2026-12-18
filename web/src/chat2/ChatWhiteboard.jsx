import { useEffect, useRef, useState, useCallback } from "react";
import { api } from "../lib/api.js";
import { chatRealtime } from "./ChatRealtime.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

const SWATCHES = [
	"#ffffff",
	"#ed4245",
	"#faa61a",
	"#fee75c",
	"#23a55a",
	"#00a8fc",
	"#5865f2",
	"#eb459e",
];

const WIDTHS = [2, 4, 8, 14];

export default function ChatWhiteboard({ roomId, onClose, wsEvents }) {
	const canvasRef = useRef(null);
	const drawingRef = useRef(false);
	const lastPosRef = useRef(null);

	const [tool, setTool] = useState("pen"); // "pen" | "eraser"
	const [color, setColor] = useState("#ffffff");
	const [lineWidth, setLineWidth] = useState(4);
	const [showGrid, setShowGrid] = useState(true);
	const [loading, setLoading] = useState(false);

	const drawSegment = useCallback((ctx, stroke) => {
		if (!ctx || !stroke) return;
		const { x0, y0, x1, y1, color: sColor, width, tool: sTool } = stroke;
		ctx.save();
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.lineWidth = Number(width) || 4;
		if (sTool === "eraser") {
			ctx.globalCompositeOperation = "destination-out";
			ctx.strokeStyle = "rgba(0,0,0,1)";
		} else {
			ctx.globalCompositeOperation = "source-over";
			ctx.strokeStyle = sColor || "#ffffff";
		}
		ctx.beginPath();
		ctx.moveTo(x0, y0);
		ctx.lineTo(x1, y1);
		ctx.stroke();
		ctx.restore();
	}, []);

	const clearCanvasLocal = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		ctx.clearRect(0, 0, canvas.width, canvas.height);
	}, []);

	// Load existing whiteboard strokes for this room
	useEffect(() => {
		if (!roomId) return;
		let cancelled = false;
		clearCanvasLocal();
		setLoading(true);
		api("GET", `${BASE}/whiteboard/${encodeURIComponent(roomId)}`)
			.then((data) => {
				if (cancelled) return;
				const strokes = data?.strokes || data?.paths || data?.actions || [];
				const canvas = canvasRef.current;
				if (!canvas || !Array.isArray(strokes)) return;
				const ctx = canvas.getContext("2d");
				for (const s of strokes) {
					drawSegment(ctx, s);
				}
			})
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => { cancelled = true; };
	}, [roomId, clearCanvasLocal, drawSegment]);

	// Listen for remote whiteboard events
	useEffect(() => {
		const handler = (event) => {
			if (!event || event.roomId !== roomId) return;
			if (event.type === "whiteboard-draw" && event.stroke) {
				const canvas = canvasRef.current;
				if (!canvas) return;
				drawSegment(canvas.getContext("2d"), event.stroke);
			} else if (event.type === "whiteboard-clear") {
				clearCanvasLocal();
			}
		};
		if (wsEvents) return wsEvents(handler);
		return chatRealtime.subscribe(handler);
	}, [roomId, wsEvents, drawSegment, clearCanvasLocal]);

	const getCanvasCoords = (e) => {
		const canvas = canvasRef.current;
		if (!canvas) return null;
		const rect = canvas.getBoundingClientRect();
		if (!rect.width || !rect.height) return null;
		return {
			x: ((e.clientX - rect.left) * canvas.width) / rect.width,
			y: ((e.clientY - rect.top) * canvas.height) / rect.height,
		};
	};

	const handlePointerDown = (e) => {
		const pos = getCanvasCoords(e);
		if (!pos) return;
		e.currentTarget.setPointerCapture?.(e.pointerId);
		drawingRef.current = true;
		lastPosRef.current = pos;
	};

	const handlePointerMove = (e) => {
		if (!drawingRef.current || !lastPosRef.current) return;
		const pos = getCanvasCoords(e);
		if (!pos) return;
		const canvas = canvasRef.current;
		if (!canvas) return;
		const stroke = {
			x0: lastPosRef.current.x,
			y0: lastPosRef.current.y,
			x1: pos.x,
			y1: pos.y,
			color,
			width: tool === "eraser" ? Math.max(12, lineWidth * 2.5) : lineWidth,
			tool,
		};
		drawSegment(canvas.getContext("2d"), stroke);
		lastPosRef.current = pos;
		chatRealtime.send({ type: "whiteboard-draw", roomId, stroke });
	};

	const handlePointerUp = () => {
		drawingRef.current = false;
		lastPosRef.current = null;
	};

	const handleClear = () => {
		clearCanvasLocal();
		chatRealtime.send({ type: "whiteboard-clear", roomId });
	};

	return (
		<div className="c2-whiteboard-panel">
			<div className="c2-whiteboard-toolbar">
				<div className="c2-whiteboard-group">
					<button
						type="button"
						className={`c2-wb-btn${tool === "pen" ? " active" : ""}`}
						onClick={() => setTool("pen")}
						title="Pen"
					>
						<Icon name="pencil" size={14} />
						<span>Pen</span>
					</button>
					<button
						type="button"
						className={`c2-wb-btn${tool === "eraser" ? " active" : ""}`}
						onClick={() => setTool("eraser")}
						title="Eraser"
					>
						<span>Eraser</span>
					</button>
				</div>

				<div className="c2-whiteboard-group">
					{SWATCHES.map((c) => (
						<button
							key={c}
							type="button"
							className={`c2-wb-swatch${color === c && tool === "pen" ? " active" : ""}`}
							style={{ background: c }}
							onClick={() => { setColor(c); setTool("pen"); }}
							title={c}
						/>
					))}
					<input
						type="color"
						className="c2-wb-color-input"
						value={color}
						onChange={(e) => { setColor(e.target.value); setTool("pen"); }}
						title="Custom color"
					/>
				</div>

				<div className="c2-whiteboard-group">
					{WIDTHS.map((w) => (
						<button
							key={w}
							type="button"
							className={`c2-wb-btn${lineWidth === w ? " active" : ""}`}
							onClick={() => setLineWidth(w)}
							title={`Width ${w}px`}
						>
							<span
								className="c2-wb-dot"
								style={{ width: Math.min(14, w + 2), height: Math.min(14, w + 2) }}
							/>
						</button>
					))}
				</div>

				<div className="c2-whiteboard-group" style={{ marginLeft: "auto" }}>
					<button
						type="button"
						className={`c2-wb-btn${showGrid ? " active" : ""}`}
						onClick={() => setShowGrid((v) => !v)}
						title="Toggle math coordinate grid"
					>
						Grid
					</button>
					<button
						type="button"
						className="c2-wb-btn danger"
						onClick={handleClear}
						title="Clear whiteboard for everyone"
					>
						Clear
					</button>
					<button
						type="button"
						className="c2-wb-btn"
						onClick={onClose}
						title="Close whiteboard"
					>
						<Icon name="close" size={14} />
					</button>
				</div>
			</div>

			<div className={`c2-whiteboard-stage${showGrid ? " has-grid" : ""}`}>
				{loading && <div className="c2-whiteboard-loading">Loading board…</div>}
				<canvas
					ref={canvasRef}
					width={1200}
					height={720}
					className="c2-whiteboard-canvas"
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerUp}
					onPointerCancel={handlePointerUp}
				/>
			</div>
		</div>
	);
}
