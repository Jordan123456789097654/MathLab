import { useEffect, useRef } from "react";

const W = 800;
const H = 500;

export function PongAirHockeyView({ room, state, username, isSpectator, onInput }) {
	const canvasRef = useRef(null);
	const keysRef = useRef({ up: false, down: false, left: false, right: false });
	const mode = room?.options?.mode || state?.mode || (room?.game === "airhockey" ? "airhockey" : "pong");
	const isAirHockey = mode === "airhockey";

	// Keyboard controls
	useEffect(() => {
		if (isSpectator || room?.status !== "active") return;
		const mapKey = (k) => {
			if (k === "w" || k === "W" || k === "ArrowUp") return "up";
			if (k === "s" || k === "S" || k === "ArrowDown") return "down";
			if (isAirHockey && (k === "a" || k === "A" || k === "ArrowLeft")) return "left";
			if (isAirHockey && (k === "d" || k === "D" || k === "ArrowRight")) return "right";
			return null;
		};

		const emitKeys = () => {
			const k = keysRef.current;
			const dy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
			const dx = isAirHockey ? (k.right ? 1 : 0) - (k.left ? 1 : 0) : 0;
			onInput({ type: "input", dy, dx, up: k.up, down: k.down, left: k.left, right: k.right });
		};

		const onKeyDown = (e) => {
			const dir = mapKey(e.key);
			if (!dir) return;
			e.preventDefault();
			if (!keysRef.current[dir]) {
				keysRef.current[dir] = true;
				emitKeys();
			}
		};
		const onKeyUp = (e) => {
			const dir = mapKey(e.key);
			if (!dir) return;
			e.preventDefault();
			if (keysRef.current[dir]) {
				keysRef.current[dir] = false;
				emitKeys();
			}
		};

		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
		};
	}, [isSpectator, room?.status, isAirHockey, onInput]);

	// Pointer / Touch drag controls
	const handlePointerMove = (e) => {
		if (isSpectator || room?.status !== "active") return;
		if (e.buttons === 0 && e.pointerType === "mouse") return;
		const canvas = canvasRef.current;
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const x = ((e.clientX - rect.left) / rect.width) * W;
		const y = ((e.clientY - rect.top) / rect.height) * H;
		onInput({ type: "input", targetY: y, ...(isAirHockey ? { targetX: x } : {}) });
	};

	// Render frame
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");

		// Background
		ctx.fillStyle = isAirHockey ? "#071426" : "#070a12";
		ctx.fillRect(0, 0, W, H);

		// Center line & circle
		ctx.strokeStyle = isAirHockey ? "rgba(56, 189, 248, 0.28)" : "rgba(255, 255, 255, 0.16)";
		ctx.lineWidth = 3;
		ctx.setLineDash(isAirHockey ? [] : [10, 10]);
		ctx.beginPath();
		ctx.moveTo(W / 2, 0);
		ctx.lineTo(W / 2, H);
		ctx.stroke();
		ctx.setLineDash([]);

		if (isAirHockey) {
			ctx.beginPath();
			ctx.arc(W / 2, H / 2, 70, 0, Math.PI * 2);
			ctx.stroke();
			// Goal boxes
			ctx.strokeStyle = "rgba(244, 63, 94, 0.65)";
			ctx.strokeRect(0, H / 2 - 80, 12, 160);
			ctx.strokeRect(W - 12, H / 2 - 80, 12, 160);
		}

		const scores = state?.scores || [state?.score1 ?? 0, state?.score2 ?? 0];
		ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
		ctx.font = "bold 56px ui-monospace, monospace";
		ctx.textAlign = "center";
		ctx.fillText(String(scores[0] ?? 0), W * 0.25, 72);
		ctx.fillText(String(scores[1] ?? 0), W * 0.75, 72);

		const p1 = state?.paddles?.[0] || state?.p1 || { x: 24, y: H / 2, r: 22, w: 14, h: 90 };
		const p2 = state?.paddles?.[1] || state?.p2 || { x: W - 24, y: H / 2, r: 22, w: 14, h: 90 };
		const ball = state?.ball || state?.puck || { x: W / 2, y: H / 2, r: 10 };

		if (isAirHockey) {
			// Circular mallets
			const drawMallet = (p, color) => {
				const r = p.r || 24;
				ctx.save();
				ctx.shadowColor = color;
				ctx.shadowBlur = 16;
				ctx.fillStyle = color;
				ctx.beginPath();
				ctx.arc(p.x ?? 50, p.y ?? H / 2, r, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = "#0b1120";
				ctx.beginPath();
				ctx.arc(p.x ?? 50, p.y ?? H / 2, r * 0.42, 0, Math.PI * 2);
				ctx.fill();
				ctx.restore();
			};
			drawMallet(p1, "#38bdf8");
			drawMallet(p2, "#fb7185");
		} else {
			// Rectangular paddles
			const drawPaddle = (p, color) => {
				const w = p.w || 14;
				const h = p.h || 90;
				const x = p.x ?? 20;
				const y = (p.y ?? H / 2) - h / 2;
				ctx.save();
				ctx.shadowColor = color;
				ctx.shadowBlur = 14;
				ctx.fillStyle = color;
				ctx.fillRect(x, y, w, h);
				ctx.restore();
			};
			drawPaddle(p1, "#8ab4f8");
			drawPaddle(p2, "#f28b82");
		}

		// Ball / Puck
		ctx.save();
		ctx.shadowColor = "#ffffff";
		ctx.shadowBlur = 16;
		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.arc(ball.x ?? W / 2, ball.y ?? H / 2, ball.r || 10, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}, [state, isAirHockey]);

	return (
		<div className="mp-canvas-wrap">
			<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
				<span className="mp-pill mp-pill-accent">{isAirHockey ? "Air Hockey" : "Pong"}</span>
				<span className="mp-pill">
					Controls: {isAirHockey ? "WASD / Arrows or Drag" : "W/S or Up/Down or Drag"}
				</span>
			</div>
			<canvas
				ref={canvasRef}
				width={W}
				height={H}
				className="mp-canvas"
				onPointerDown={handlePointerMove}
				onPointerMove={handlePointerMove}
			/>
		</div>
	);
}

export function TronView({ room, state, isSpectator, onInput }) {
	const canvasRef = useRef(null);

	useEffect(() => {
		if (isSpectator || room?.status !== "active") return;
		const onKeyDown = (e) => {
			let dir = null;
			if (e.key === "w" || e.key === "W" || e.key === "ArrowUp") dir = "up";
			else if (e.key === "s" || e.key === "S" || e.key === "ArrowDown") dir = "down";
			else if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") dir = "left";
			else if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") dir = "right";
			if (!dir) return;
			e.preventDefault();
			onInput({ type: "dir", dir, direction: dir });
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isSpectator, room?.status, onInput]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");

		// Dark neon grid
		ctx.fillStyle = "#05070e";
		ctx.fillRect(0, 0, W, H);
		ctx.strokeStyle = "rgba(0, 245, 255, 0.06)";
		ctx.lineWidth = 1;
		for (let x = 0; x <= W; x += 25) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, H);
			ctx.stroke();
		}
		for (let y = 0; y <= H; y += 25) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(W, y);
			ctx.stroke();
		}

		const gridW = state?.width || state?.cols || 80;
		const gridH = state?.height || state?.rows || 50;
		const cellW = W / gridW;
		const cellH = H / gridH;

		const cycles = state?.cycles || state?.players || [
			{ trail: [[15, 25]], x: 15, y: 25, color: "#00f5ff" },
			{ trail: [[65, 25]], x: 65, y: 25, color: "#ff2bd6" },
		];

		cycles.forEach((cyc, idx) => {
			const color = cyc.color || (idx === 0 ? "#00f5ff" : "#ff2bd6");
			const trail = cyc.trail || [];
			if (trail.length > 0) {
				ctx.save();
				ctx.strokeStyle = color;
				ctx.shadowColor = color;
				ctx.shadowBlur = 12;
				ctx.lineWidth = Math.max(3, cellW * 0.72);
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				ctx.beginPath();
				trail.forEach((pt, i) => {
					const px = (Array.isArray(pt) ? pt[0] : pt.x) * cellW + cellW / 2;
					const py = (Array.isArray(pt) ? pt[1] : pt.y) * cellH + cellH / 2;
					if (i === 0) ctx.moveTo(px, py);
					else ctx.lineTo(px, py);
				});
				ctx.stroke();
				ctx.restore();
			}

			if (cyc.x != null && cyc.y != null) {
				ctx.save();
				ctx.fillStyle = "#ffffff";
				ctx.shadowColor = color;
				ctx.shadowBlur = 16;
				ctx.fillRect(cyc.x * cellW, cyc.y * cellH, cellW, cellH);
				ctx.restore();
			}
		});
	}, [state]);

	return (
		<div className="mp-canvas-wrap">
			<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
				<span className="mp-pill" style={{ borderColor: "rgba(0,245,255,0.45)", color: "#00f5ff" }}>
					P1: Cyan Lightcycle
				</span>
				<span className="mp-pill" style={{ borderColor: "rgba(255,43,214,0.45)", color: "#ff2bd6" }}>
					P2: Magenta Lightcycle
				</span>
				<span className="mp-pill">Controls: WASD or Arrow Keys</span>
			</div>
			<canvas ref={canvasRef} width={W} height={H} className="mp-canvas" />
		</div>
	);
}
