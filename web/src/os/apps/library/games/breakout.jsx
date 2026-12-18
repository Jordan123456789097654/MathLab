import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const W = 440;
const H = 400;
const PADDLE_W = 84;
const PADDLE_H = 12;
const PADDLE_Y = H - 28;
const BALL_R = 7;
const ROWS = 5;
const COLS = 8;
const BRICK_GAP = 6;
const BRICK_TOP = 44;
const BRICK_LEFT = 18;
const BRICK_W = Math.floor((W - BRICK_LEFT * 2 - BRICK_GAP * (COLS - 1)) / COLS);
const BRICK_H = 18;
const ROW_COLORS = ["#ea4335", "#ff7043", "#fbbc04", "#34a853", "#4fc3f7"];
const LS_KEY = "mathlabos-game-breakout-v1";

function loadHigh() {
	try { return parseInt(localStorage.getItem(LS_KEY), 10) || 0; } catch { return 0; }
}
function saveHigh(n) {
	try { localStorage.setItem(LS_KEY, String(n)); } catch {}
}

function submitScore(score) {
	fetch("/api/games/score", {
		method: "POST",
		credentials: "same-origin",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ game: "breakout", score }),
	}).catch(() => {});
}

function makeBricks() {
	const bricks = [];
	for (let r = 0; r < ROWS; r++) {
		for (let c = 0; c < COLS; c++) {
			bricks.push({
				x: BRICK_LEFT + c * (BRICK_W + BRICK_GAP),
				y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
				color: ROW_COLORS[r % ROW_COLORS.length],
				alive: true,
			});
		}
	}
	return bricks;
}

function initGameState() {
	return {
		paddleX: (W - PADDLE_W) / 2,
		ballX: W / 2,
		ballY: PADDLE_Y - BALL_R - 2,
		ballVx: 190 * (Math.random() < 0.5 ? 1 : -1),
		ballVy: -240,
		bricks: makeBricks(),
		lives: 3,
		score: 0,
		state: "idle", // idle | running | won | dead
		keys: { left: false, right: false },
	};
}

export default function BreakoutGame() {
	const canvasRef = useRef(null);
	const gameRef = useRef(initGameState());
	const rafRef = useRef(null);
	const lastTsRef = useRef(0);

	const [display, setDisplay] = useState({
		score: 0,
		lives: 3,
		high: loadHigh(),
		state: "idle",
	});

	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		const g = gameRef.current;

		ctx.fillStyle = "#181a1f";
		ctx.fillRect(0, 0, W, H);

		// Bricks
		for (const b of g.bricks) {
			if (!b.alive) continue;
			ctx.fillStyle = b.color;
			ctx.beginPath();
			ctx.roundRect(b.x, b.y, BRICK_W, BRICK_H, 4);
			ctx.fill();
			ctx.fillStyle = "rgba(255,255,255,0.2)";
			ctx.fillRect(b.x + 2, b.y + 2, BRICK_W - 4, 3);
		}

		// Paddle
		ctx.fillStyle = "#8ab4f8";
		ctx.beginPath();
		ctx.roundRect(g.paddleX, PADDLE_Y, PADDLE_W, PADDLE_H, 6);
		ctx.fill();

		// Ball
		ctx.fillStyle = "#ffffff";
		ctx.beginPath();
		ctx.arc(g.ballX, g.ballY, BALL_R, 0, Math.PI * 2);
		ctx.fill();
	}, []);

	const finishGame = useCallback((finalState) => {
		const g = gameRef.current;
		if (g.state === "dead" || g.state === "won") return;
		g.state = finalState;
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		const prevHigh = loadHigh();
		const nextHigh = Math.max(prevHigh, g.score);
		if (g.score > prevHigh) saveHigh(g.score);
		setDisplay({ score: g.score, lives: g.lives, high: nextHigh, state: finalState });
		submitScore(g.score);
		draw();
	}, [draw]);

	const tick = useCallback((ts) => {
		const g = gameRef.current;
		if (g.state !== "running") return;

		if (!lastTsRef.current) lastTsRef.current = ts;
		const dt = Math.min(0.04, (ts - lastTsRef.current) / 1000);
		lastTsRef.current = ts;

		// Keyboard paddle movement
		const paddleSpeed = 360;
		if (g.keys.left) g.paddleX -= paddleSpeed * dt;
		if (g.keys.right) g.paddleX += paddleSpeed * dt;
		g.paddleX = Math.max(0, Math.min(W - PADDLE_W, g.paddleX));

		// Ball movement
		g.ballX += g.ballVx * dt;
		g.ballY += g.ballVy * dt;

		// Wall bounces
		if (g.ballX - BALL_R < 0) {
			g.ballX = BALL_R;
			g.ballVx = Math.abs(g.ballVx);
		} else if (g.ballX + BALL_R > W) {
			g.ballX = W - BALL_R;
			g.ballVx = -Math.abs(g.ballVx);
		}
		if (g.ballY - BALL_R < 0) {
			g.ballY = BALL_R;
			g.ballVy = Math.abs(g.ballVy);
		}

		// Paddle collision
		if (
			g.ballVy > 0 &&
			g.ballY + BALL_R >= PADDLE_Y &&
			g.ballY - BALL_R <= PADDLE_Y + PADDLE_H &&
			g.ballX >= g.paddleX - BALL_R &&
			g.ballX <= g.paddleX + PADDLE_W + BALL_R
		) {
			const hitOffset = (g.ballX - (g.paddleX + PADDLE_W / 2)) / (PADDLE_W / 2);
			const speed = Math.min(420, Math.hypot(g.ballVx, g.ballVy) * 1.015);
			const angle = hitOffset * (Math.PI / 3);
			g.ballVx = speed * Math.sin(angle);
			g.ballVy = -speed * Math.cos(angle);
			g.ballY = PADDLE_Y - BALL_R;
		}

		// Brick collisions
		for (const b of g.bricks) {
			if (!b.alive) continue;
			if (
				g.ballX + BALL_R > b.x &&
				g.ballX - BALL_R < b.x + BRICK_W &&
				g.ballY + BALL_R > b.y &&
				g.ballY - BALL_R < b.y + BRICK_H
			) {
				b.alive = false;
				g.score += 10;
				g.ballVy = -g.ballVy;
				setDisplay((d) => ({ ...d, score: g.score }));
				break;
			}
		}

		// Check win
		if (g.bricks.every((b) => !b.alive)) {
			g.score += g.lives * 50;
			finishGame("won");
			return;
		}

		// Bottom out (lose life)
		if (g.ballY - BALL_R > H) {
			g.lives -= 1;
			if (g.lives <= 0) {
				finishGame("dead");
				return;
			}
			g.ballX = g.paddleX + PADDLE_W / 2;
			g.ballY = PADDLE_Y - BALL_R - 2;
			g.ballVx = 190 * (Math.random() < 0.5 ? 1 : -1);
			g.ballVy = -240;
			setDisplay((d) => ({ ...d, lives: g.lives }));
		}

		draw();
		rafRef.current = requestAnimationFrame(tick);
	}, [draw, finishGame]);

	const start = useCallback(() => {
		const g = gameRef.current;
		if (g.state === "running") return;
		if (g.state === "dead" || g.state === "won") {
			gameRef.current = initGameState();
		}
		gameRef.current.state = "running";
		lastTsRef.current = 0;
		setDisplay({ score: gameRef.current.score, lives: gameRef.current.lives, high: loadHigh(), state: "running" });
		rafRef.current = requestAnimationFrame(tick);
	}, [tick]);

	const restart = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		gameRef.current = initGameState();
		gameRef.current.state = "running";
		lastTsRef.current = 0;
		setDisplay({ score: 0, lives: 3, high: loadHigh(), state: "running" });
		rafRef.current = requestAnimationFrame(tick);
	}, [tick]);

	const onMouseMove = useCallback((e) => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const rect = canvas.getBoundingClientRect();
		const scaleX = W / rect.width;
		const x = (e.clientX - rect.left) * scaleX;
		gameRef.current.paddleX = Math.max(0, Math.min(W - PADDLE_W, x - PADDLE_W / 2));
		if (gameRef.current.state === "idle") {
			gameRef.current.ballX = gameRef.current.paddleX + PADDLE_W / 2;
			draw();
		}
	}, [draw]);

	useEffect(() => {
		draw();
		const onKeyDown = (e) => {
			if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
				gameRef.current.keys.left = true;
			} else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
				gameRef.current.keys.right = true;
			} else if (e.code === "Space" && gameRef.current.state === "idle") {
				e.preventDefault();
				start();
			}
		};
		const onKeyUp = (e) => {
			if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
				gameRef.current.keys.left = false;
			} else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
				gameRef.current.keys.right = false;
			}
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		};
	}, [draw, start]);

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">Score: <strong>{display.score}</strong> • Lives: <strong>{"❤️".repeat(Math.max(0, display.lives))}</strong></div>
				<div className="os-game-title">Brick Breaker</div>
				<div className="os-game-stat">Best: <strong>{display.high}</strong></div>
			</div>

			<div className="os-game-canvas-wrap">
				<canvas
					ref={canvasRef}
					width={W}
					height={H}
					onMouseMove={onMouseMove}
					onClick={() => { if (display.state === "idle") start(); }}
					style={{
						borderRadius: 10,
						border: "1px solid var(--os-border)",
						maxWidth: "100%",
						maxHeight: "100%",
						cursor: "ew-resize",
					}}
				/>

				{display.state === "idle" && (
					<div className="os-game-overlay" onClick={start} style={{ cursor: "pointer" }}>
						<div className="os-game-overlay-title">🧱 Brick Breaker</div>
						<div className="os-game-overlay-hint">Move mouse or use ← / → arrows</div>
						<button type="button" className="os-game-btn" onClick={(e) => { e.stopPropagation(); start(); }}>
							Launch Ball
						</button>
					</div>
				)}

				{(display.state === "dead" || display.state === "won") && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">
							{display.state === "won" ? "You Cleared All Bricks! 🎉" : "Game Over!"}
						</div>
						<div className="os-game-overlay-hint">
							Score: <strong>{display.score}</strong> • Best: <strong>{display.high}</strong>
						</div>
						<button type="button" className="os-game-btn" onClick={restart}>
							Play Again
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
