import { useEffect, useRef, useState } from "react";

const CANVAS_W = 1200;
const CANVAS_H = 720;

const TOOLS = [
	{ id: "pen", label: "Pen" },
	{ id: "highlighter", label: "Highlighter" },
	{ id: "rect", label: "Rectangle" },
	{ id: "arrow", label: "Arrow" },
	{ id: "text", label: "Text" },
];

const SWATCHES = ["#f28b82", "#fdd663", "#81c995", "#8ab4f8", "#c58af9", "#ffffff", "#202124"];

function drawArrow(ctx, x1, y1, x2, y2, size) {
	const angle = Math.atan2(y2 - y1, x2 - x1);
	const headLen = Math.max(12, size * 4);
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.lineTo(x2, y2);
	ctx.stroke();

	ctx.beginPath();
	ctx.moveTo(x2, y2);
	ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
	ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
	ctx.closePath();
	ctx.fill();
}

function drawPageFrame(ctx, capture) {
	const title = capture?.title || "New Tab";
	const url = capture?.url || "mathlab://newtab";
	const previewText = capture?.previewText || "";

	// Page background
	ctx.fillStyle = "#1e2024";
	ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

	// Top browser capture bar
	ctx.fillStyle = "#2b2d33";
	ctx.fillRect(0, 0, CANVAS_W, 56);
	ctx.fillStyle = "#3c4043";
	ctx.fillRect(0, 55, CANVAS_W, 1);

	// Window dots
	const dots = ["#f28b82", "#fdd663", "#81c995"];
	dots.forEach((c, idx) => {
		ctx.fillStyle = c;
		ctx.beginPath();
		ctx.arc(26 + idx * 20, 28, 6, 0, Math.PI * 2);
		ctx.fill();
	});

	// Address pill
	ctx.fillStyle = "#202124";
	ctx.beginPath();
	ctx.roundRect(100, 12, CANVAS_W - 140, 32, 16);
	ctx.fill();

	ctx.fillStyle = "#e8eaed";
	ctx.font = "600 13px system-ui, -apple-system, sans-serif";
	ctx.fillText(title.slice(0, 48), 120, 32);

	ctx.fillStyle = "#9aa0a6";
	ctx.font = "12px system-ui, -apple-system, sans-serif";
	const urlText = url.slice(0, 72);
	const titleWidth = ctx.measureText(title.slice(0, 48)).width;
	ctx.fillText(" — " + urlText, 128 + titleWidth, 32);

	// Page body content
	ctx.fillStyle = "#e8eaed";
	ctx.font = "600 22px system-ui, -apple-system, sans-serif";
	ctx.fillText(title.slice(0, 64), 48, 110);

	ctx.fillStyle = "#8ab4f8";
	ctx.font = "13px system-ui, -apple-system, sans-serif";
	ctx.fillText(url.slice(0, 96), 48, 136);

	if (previewText) {
		ctx.fillStyle = "#bdc1c6";
		ctx.font = "15px system-ui, -apple-system, sans-serif";
		const words = previewText.replace(/\s+/g, " ").trim().split(" ");
		let line = "";
		let y = 180;
		const maxW = CANVAS_W - 96;
		for (const word of words) {
			const test = line ? line + " " + word : word;
			if (ctx.measureText(test).width > maxW) {
				ctx.fillText(line, 48, y);
				line = word;
				y += 24;
				if (y > CANVAS_H - 48) break;
			} else {
				line = test;
			}
		}
		if (line && y <= CANVAS_H - 48) {
			ctx.fillText(line, 48, y);
		}
	} else {
		ctx.fillStyle = "#9aa0a6";
		ctx.font = "14px system-ui, -apple-system, sans-serif";
		ctx.fillText("Use the annotation tools above to draw, highlight, add shapes, or place text notes.", 48, 184);
	}
}

export default function ScreenshotAnnotator({ open, capture, onClose }) {
	const canvasRef = useRef(null);
	const baseImageRef = useRef(null);
	const undoStackRef = useRef([]);
	const drawingRef = useRef(false);
	const startRef = useRef({ x: 0, y: 0 });
	const snapshotRef = useRef(null);

	const [tool, setTool] = useState("pen");
	const [color, setColor] = useState("#f28b82");
	const [strokeSize, setStrokeSize] = useState(4);
	const [canUndo, setCanUndo] = useState(false);
	const [saving, setSaving] = useState(false);
	const [status, setStatus] = useState("");
	const [textPrompt, setTextPrompt] = useState(null); // { x, y, cssX, cssY, value }

	useEffect(() => {
		if (!open) return;
		setStatus("");
		setTextPrompt(null);
		undoStackRef.current = [];
		setCanUndo(false);

		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");

		const saveBase = () => {
			baseImageRef.current = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
		};

		if (capture?.imageDataUrl) {
			const img = new Image();
			img.onload = () => {
				ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
				ctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
				saveBase();
			};
			img.onerror = () => {
				drawPageFrame(ctx, capture);
				saveBase();
			};
			img.src = capture.imageDataUrl;
		} else {
			drawPageFrame(ctx, capture);
			saveBase();
		}
	}, [open, capture]);

	useEffect(() => {
		if (!open) return;
		const onKey = (e) => {
			if (e.key === "Escape") {
				if (textPrompt) setTextPrompt(null);
				else onClose();
			} else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
				e.preventDefault();
				handleUndo();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, textPrompt]);

	if (!open) return null;

	function pushUndo() {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		undoStackRef.current.push(ctx.getImageData(0, 0, CANVAS_W, CANVAS_H));
		if (undoStackRef.current.length > 30) undoStackRef.current.shift();
		setCanUndo(true);
	}

	function handleUndo() {
		const canvas = canvasRef.current;
		if (!canvas || undoStackRef.current.length === 0) return;
		const prev = undoStackRef.current.pop();
		canvas.getContext("2d").putImageData(prev, 0, 0);
		setCanUndo(undoStackRef.current.length > 0);
	}

	function handleClear() {
		const canvas = canvasRef.current;
		if (!canvas || !baseImageRef.current) return;
		pushUndo();
		canvas.getContext("2d").putImageData(baseImageRef.current, 0, 0);
	}

	function canvasCoords(e) {
		const canvas = canvasRef.current;
		const rect = canvas.getBoundingClientRect();
		return {
			x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
			y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
			cssX: e.clientX - rect.left,
			cssY: e.clientY - rect.top,
		};
	}

	function onPointerDown(e) {
		if (e.button !== 0) return;
		const pos = canvasCoords(e);
		if (tool === "text") {
			setTextPrompt({ x: pos.x, y: pos.y, cssX: pos.cssX, cssY: pos.cssY, value: "" });
			return;
		}
		const canvas = canvasRef.current;
		const ctx = canvas.getContext("2d");
		pushUndo();
		drawingRef.current = true;
		startRef.current = pos;
		snapshotRef.current = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);

		if (tool === "pen" || tool === "highlighter") {
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(pos.x, pos.y);
			ctx.strokeStyle = color;
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.globalAlpha = tool === "highlighter" ? 0.35 : 1;
			ctx.lineWidth = tool === "highlighter" ? strokeSize * 4 : strokeSize;
			ctx.lineTo(pos.x + 0.01, pos.y + 0.01);
			ctx.stroke();
		}
	}

	function onPointerMove(e) {
		if (!drawingRef.current) return;
		const pos = canvasCoords(e);
		const canvas = canvasRef.current;
		const ctx = canvas.getContext("2d");

		if (tool === "pen" || tool === "highlighter") {
			ctx.lineTo(pos.x, pos.y);
			ctx.stroke();
			return;
		}

		if (snapshotRef.current) {
			ctx.putImageData(snapshotRef.current, 0, 0);
		}
		ctx.save();
		ctx.strokeStyle = color;
		ctx.fillStyle = color;
		ctx.lineWidth = strokeSize;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		if (tool === "rect") {
			const w = pos.x - startRef.current.x;
			const h = pos.y - startRef.current.y;
			ctx.strokeRect(startRef.current.x, startRef.current.y, w, h);
		} else if (tool === "arrow") {
			drawArrow(ctx, startRef.current.x, startRef.current.y, pos.x, pos.y, strokeSize);
		}
		ctx.restore();
	}

	function onPointerUp() {
		if (!drawingRef.current) return;
		drawingRef.current = false;
		if (tool === "pen" || tool === "highlighter") {
			canvasRef.current?.getContext("2d").restore();
		}
		snapshotRef.current = null;
	}

	function commitText() {
		if (!textPrompt) return;
		const value = textPrompt.value.trim();
		if (value) {
			const canvas = canvasRef.current;
			const ctx = canvas.getContext("2d");
			pushUndo();
			ctx.save();
			ctx.fillStyle = color;
			ctx.font = `600 ${Math.max(16, strokeSize * 5)}px system-ui, -apple-system, sans-serif`;
			ctx.fillText(value, textPrompt.x, textPrompt.y);
			ctx.restore();
		}
		setTextPrompt(null);
	}

	function toPngBlob() {
		return new Promise((resolve) => {
			canvasRef.current.toBlob((blob) => resolve(blob), "image/png");
		});
	}

	async function handleSaveToFiles() {
		if (saving) return;
		setSaving(true);
		setStatus("Saving to Files…");
		try {
			const blob = await toPngBlob();
			if (!blob) throw new Error("Failed to encode PNG.");
			const filename = `annotated-${Date.now()}.png`;
			const res = await fetch(`/api/files/upload?parent=root&name=${encodeURIComponent(filename)}`, {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "image/png" },
				body: blob,
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || `Upload failed (${res.status})`);
			}
			setStatus(`Saved to Files as ${filename}`);
		} catch (err) {
			setStatus("Save failed: " + err.message);
		} finally {
			setSaving(false);
		}
	}

	async function handleDownloadPng() {
		const blob = await toPngBlob();
		if (!blob) return;
		const filename = `annotated-${Date.now()}.png`;
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = filename;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setStatus(`Downloaded ${filename}`);
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	return (
		<div className="annotator-overlay" onClick={onClose}>
			<div className="annotator-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Screenshot & Annotation Tool">
				<div className="annotator-header">
					<div className="annotator-tools">
						{TOOLS.map((t) => (
							<button
								key={t.id}
								type="button"
								className={"annotator-tool-btn" + (tool === t.id ? " active" : "")}
								onClick={() => {
									setTool(t.id);
									setTextPrompt(null);
								}}
							>
								{t.label}
							</button>
						))}
						<span className="annotator-sep" />
						<div className="annotator-colors">
							{SWATCHES.map((sw) => (
								<button
									key={sw}
									type="button"
									className={"annotator-swatch" + (color.toLowerCase() === sw ? " active" : "")}
									style={{ background: sw }}
									title={sw}
									onClick={() => setColor(sw)}
								/>
							))}
							<input type="color" className="annotator-color-input" value={color} title="Custom color" onChange={(e) => setColor(e.target.value)} />
						</div>
						<span className="annotator-sep" />
						<label className="annotator-size">
							<span>Size</span>
							<input type="range" min={2} max={12} value={strokeSize} onChange={(e) => setStrokeSize(Number(e.target.value))} />
						</label>
						<button type="button" className="annotator-tool-btn" disabled={!canUndo} onClick={handleUndo}>
							Undo
						</button>
						<button type="button" className="annotator-tool-btn" onClick={handleClear}>
							Clear
						</button>
					</div>
					<div className="annotator-actions">
						<button type="button" className="button primary" disabled={saving} onClick={handleSaveToFiles}>
							{saving ? "Saving…" : "Save to Files"}
						</button>
						<button type="button" className="button" onClick={handleDownloadPng}>
							Download PNG
						</button>
						<button type="button" className="modal-close" title="Close" onClick={onClose}>
							×
						</button>
					</div>
				</div>

				<div className="annotator-stage">
					<div className="annotator-canvas-wrap">
						<canvas
							ref={canvasRef}
							width={CANVAS_W}
							height={CANVAS_H}
							className="annotator-canvas"
							onPointerDown={onPointerDown}
							onPointerMove={onPointerMove}
							onPointerUp={onPointerUp}
							onPointerLeave={onPointerUp}
						/>
						{textPrompt && (
							<input
								type="text"
								autoFocus
								className="annotator-text-input"
								style={{ left: textPrompt.cssX, top: textPrompt.cssY, color }}
								placeholder="Type note & press Enter…"
								value={textPrompt.value}
								onChange={(e) => setTextPrompt((p) => ({ ...p, value: e.target.value }))}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										commitText();
									} else if (e.key === "Escape") {
										setTextPrompt(null);
									}
								}}
								onBlur={commitText}
							/>
						)}
					</div>
				</div>

				{status && (
					<div className="annotator-status" role="status">
						{status}
					</div>
				)}
			</div>
		</div>
	);
}
