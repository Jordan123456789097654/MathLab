import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";
import "../app-css/snake.css";
import { Icon } from "../../../icons/OsIcon.jsx";

const CELL = 20;
const COLS = 20;
const ROWS = 20;
const LS_KEY = "mathlabos-game-snake-v1";

function loadHigh() {
	try { return parseInt(localStorage.getItem(LS_KEY)) || 0; } catch { return 0; }
}
function saveHigh(n) {
	try { localStorage.setItem(LS_KEY, String(n)); } catch {}
}

const DIR = { UP: [0,-1], DOWN: [0,1], LEFT: [-1,0], RIGHT: [1,0] };

function randFood(snake) {
	let pos;
	do {
		pos = [Math.floor(Math.random()*COLS), Math.floor(Math.random()*ROWS)];
	} while (snake.some(s => s[0]===pos[0] && s[1]===pos[1]));
	return pos;
}

function initState() {
	const snake = [[10,10],[9,10],[8,10]];
	return {
		snake,
		dir: [1,0],
		nextDir: [1,0],
		food: randFood(snake),
		score: 0,
		state: "idle", // idle | running | paused | dead
	};
}

function getSpeed(score, slow) {
	if (slow) return 300;
	return Math.max(60, 160 - Math.floor(score / 5) * 10);
}

export default function SnakeGame({ windowId, props }) {
	const canvasRef      = useRef(null);
	const gameRef        = useRef(initState());
	const rafRef         = useRef(null);
	const lastRef        = useRef(0);
	const flashTimerRef  = useRef(null);
	const reducedRef     = useRef(false);

	const [display, setDisplay] = useState({
		score: 0,
		high: loadHigh(),
		state: "idle",
		scoreFlash: false,
	});

	useEffect(() => {
		reducedRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}, []);

	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		const g = gameRef.current;
		const style = getComputedStyle(document.documentElement);
		const surface  = style.getPropertyValue("--os-surface").trim()  || "#2d2f34";
		const surface2 = style.getPropertyValue("--os-surface2").trim() || "#3c3f45";
		const accent   = style.getPropertyValue("--os-accent").trim()   || "#8ab4f8";
		const danger   = style.getPropertyValue("--os-danger").trim()   || "#f28b82";

		const W = COLS * CELL;
		const H = ROWS * CELL;

		// Background
		ctx.fillStyle = surface;
		ctx.fillRect(0, 0, W, H);

		// Subtle grid dots
		ctx.fillStyle = surface2;
		for (let x = 0; x < COLS; x++) {
			for (let y = 0; y < ROWS; y++) {
				ctx.beginPath();
				ctx.arc(x * CELL + CELL / 2, y * CELL + CELL / 2, 1, 0, Math.PI * 2);
				ctx.fill();
			}
		}

		const len = g.snake.length;

		// Draw snake body (back to front, fading tail)
		for (let i = len - 1; i >= 1; i--) {
			const [x, y] = g.snake[i];
			ctx.globalAlpha = Math.max(0.22, 1 - (i / len) * 0.68);
			ctx.fillStyle = accent;
			ctx.beginPath();
			ctx.roundRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4, 4);
			ctx.fill();
		}
		ctx.globalAlpha = 1;

		// Draw head
		if (len > 0) {
			const [hx, hy] = g.snake[0];
			ctx.fillStyle = accent;
			ctx.beginPath();
			ctx.roundRect(hx * CELL + 1, hy * CELL + 1, CELL - 2, CELL - 2, 6);
			ctx.fill();

			// Eyes positioned by movement direction
			const [dx, dy] = g.dir;
			ctx.fillStyle = surface;
			const cx = hx * CELL + CELL / 2;
			const cy = hy * CELL + CELL / 2;
			let e1x, e1y, e2x, e2y;
			if (dx === 1)       { e1x = cx + 3; e1y = cy - 3.5; e2x = cx + 3; e2y = cy + 3.5; }
			else if (dx === -1) { e1x = cx - 3; e1y = cy - 3.5; e2x = cx - 3; e2y = cy + 3.5; }
			else if (dy === -1) { e1x = cx - 3.5; e1y = cy - 3; e2x = cx + 3.5; e2y = cy - 3; }
			else                { e1x = cx - 3.5; e1y = cy + 3; e2x = cx + 3.5; e2y = cy + 3; }
			ctx.beginPath(); ctx.arc(e1x, e1y, 2.5, 0, Math.PI * 2); ctx.fill();
			ctx.beginPath(); ctx.arc(e2x, e2y, 2.5, 0, Math.PI * 2); ctx.fill();
		}

		// Food with glow
		const fx = g.food[0] * CELL + CELL / 2;
		const fy = g.food[1] * CELL + CELL / 2;
		// Soft glow ring
		ctx.globalAlpha = 0.22;
		ctx.fillStyle = danger;
		ctx.beginPath();
		ctx.arc(fx, fy, CELL * 0.75, 0, Math.PI * 2);
		ctx.fill();
		ctx.globalAlpha = 1;
		// Food body
		ctx.fillStyle = danger;
		ctx.beginPath();
		ctx.arc(fx, fy, CELL / 2 - 3, 0, Math.PI * 2);
		ctx.fill();
		// Shine highlight
		ctx.fillStyle = "rgba(255,255,255,0.4)";
		ctx.beginPath();
		ctx.arc(fx - 1.5, fy - 2, 2, 0, Math.PI * 2);
		ctx.fill();

		// Dim overlay when paused or dead
		if (g.state === "dead" || g.state === "paused") {
			ctx.fillStyle = "rgba(0,0,0,0.25)";
			ctx.fillRect(0, 0, W, H);
		}
	}, []);

	const tick = useCallback((ts) => {
		const g = gameRef.current;
		if (g.state !== "running") return;
		const spd = getSpeed(g.score, reducedRef.current);
		if (ts - lastRef.current >= spd) {
			lastRef.current = ts;
			g.dir = g.nextDir;
			const head = [g.snake[0][0] + g.dir[0], g.snake[0][1] + g.dir[1]];
			// Wall collision
			if (head[0] < 0 || head[0] >= COLS || head[1] < 0 || head[1] >= ROWS) {
				g.state = "dead";
				const high = loadHigh();
				if (g.score > high) saveHigh(g.score);
				setDisplay({ score: g.score, high: Math.max(g.score, high), state: "dead", scoreFlash: false });
				fetch("/api/games/score", {
					method: "POST",
					credentials: "same-origin",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ game: "snake", score: g.score }),
				}).catch(() => {});
				draw();
				return;
			}
			// Self collision
			if (g.snake.some(s => s[0] === head[0] && s[1] === head[1])) {
				g.state = "dead";
				const high = loadHigh();
				if (g.score > high) saveHigh(g.score);
				setDisplay({ score: g.score, high: Math.max(g.score, high), state: "dead", scoreFlash: false });
				fetch("/api/games/score", {
					method: "POST",
					credentials: "same-origin",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ game: "snake", score: g.score }),
				}).catch(() => {});
				draw();
				return;
			}
			g.snake.unshift(head);
			if (head[0] === g.food[0] && head[1] === g.food[1]) {
				g.score++;
				g.food = randFood(g.snake);
				clearTimeout(flashTimerRef.current);
				setDisplay(d => ({ ...d, score: g.score, scoreFlash: true }));
				flashTimerRef.current = setTimeout(() => {
					setDisplay(d => ({ ...d, scoreFlash: false }));
				}, 350);
			} else {
				g.snake.pop();
			}
		}
		draw();
		rafRef.current = requestAnimationFrame(tick);
	}, [draw]);

	const start = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		clearTimeout(flashTimerRef.current);
		gameRef.current = initState();
		gameRef.current.state = "running";
		lastRef.current = 0;
		setDisplay({ score: 0, high: loadHigh(), state: "running", scoreFlash: false });
		rafRef.current = requestAnimationFrame(tick);
	}, [tick]);

	const pause = useCallback(() => {
		const g = gameRef.current;
		if (g.state === "running") {
			g.state = "paused";
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
			setDisplay(d => ({ ...d, state: "paused" }));
			draw();
		} else if (g.state === "paused") {
			g.state = "running";
			lastRef.current = 0;
			setDisplay(d => ({ ...d, state: "running" }));
			rafRef.current = requestAnimationFrame(tick);
		}
	}, [draw, tick]);

	const steer = useCallback((dirName) => {
		const g = gameRef.current;
		if (g.state === "idle" || g.state === "dead") { start(); return; }
		const newDir = DIR[dirName];
		if (newDir[0] + g.dir[0] === 0 && newDir[1] + g.dir[1] === 0) return;
		g.nextDir = newDir;
		if (g.state === "paused") pause();
	}, [start, pause]);

	useEffect(() => {
		draw();
		const onKey = (e) => {
			const g = gameRef.current;
			const map = {
				ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT",
				w: "UP", s: "DOWN", a: "LEFT", d: "RIGHT",
				W: "UP", S: "DOWN", A: "LEFT", D: "RIGHT",
			};
			if (e.code === "Space" || e.key === "Enter") {
				e.preventDefault();
				if (g.state === "idle" || g.state === "dead") { start(); return; }
				pause();
				return;
			}
			if (e.key === "Escape" || e.key === "p" || e.key === "P") {
				if (g.state === "running" || g.state === "paused") {
					e.preventDefault();
					pause();
				}
				return;
			}
			const dirName = map[e.key];
			if (!dirName) return;
			e.preventDefault();
			const newDir = DIR[dirName];
			if (newDir[0] + g.dir[0] === 0 && newDir[1] + g.dir[1] === 0) return;
			g.nextDir = newDir;
			if (g.state === "idle" || g.state === "dead") start();
			else if (g.state === "paused") pause();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
			clearTimeout(flashTimerRef.current);
		};
	}, [draw, start, pause]);

	const { state, score, high, scoreFlash } = display;
	const level = Math.floor(score / 5) + 1;

	return (
		<div className="os-game-root snk-root">
			<div className="os-game-header snk-header">
				<div className="snk-header-left">
					<Icon name="snake" size={18} />
					<span className="os-game-title">Snake</span>
				</div>
				<div className="snk-scores">
					<div className={`snk-pill${scoreFlash ? " snk-flash" : ""}`}>
						<span className="snk-pill-label">Score</span>
						<strong className="snk-pill-val">{score}</strong>
					</div>
					<div className="snk-pill snk-pill-best">
						<span className="snk-pill-label">Best</span>
						<strong className="snk-pill-val">{high}</strong>
					</div>
					{state === "running" && (
						<div className="snk-pill snk-pill-level">
							<span className="snk-pill-label">Lv</span>
							<strong className="snk-pill-val">{level}</strong>
						</div>
					)}
				</div>
				{(state === "running" || state === "paused") && (
					<button
						className={`snk-pause-btn${state === "paused" ? " snk-paused" : ""}`}
						onClick={pause}
						aria-label={state === "paused" ? "Resume" : "Pause"}
						title={state === "paused" ? "Resume (P)" : "Pause (P)"}
					>
						{state === "paused" ? <Icon name="play" size={18} /> : <Icon name="pause" size={18} />}
					</button>
				)}
			</div>

			<div className="os-game-canvas-wrap">
				<canvas
					ref={canvasRef}
					width={COLS * CELL}
					height={ROWS * CELL}
					className="os-game-canvas snk-canvas"
					onClick={() => {
						const g = gameRef.current;
						if (g.state === "idle" || g.state === "dead") start();
						else if (g.state === "running" || g.state === "paused") pause();
					}}
				/>
				{state !== "running" && (
					<div className="os-game-overlay snk-overlay">
						{state === "idle" && (
							<div className="snk-overlay-icon snk-idle-icon">🐍</div>
						)}
						{state === "dead" && (
							<div className="snk-overlay-icon">💀</div>
						)}
						{state === "paused" && (
							<div className="snk-overlay-icon"><Icon name="pause" size={32} /></div>
						)}
						<div className={`os-game-overlay-title${state === "dead" ? " snk-gameover-title" : ""}`}>
							{state === "idle" ? "Snake" : state === "dead" ? "Game Over" : "Paused"}
						</div>
						{state === "dead" && score > 0 && (
							<div className="snk-score-line">
								Score: <strong>{score}</strong>
								{score >= high && high > 0 && (
									<span className="snk-new-record"> · New Best!</span>
								)}
							</div>
						)}
						<div className="os-game-overlay-hint">
							{state === "paused"
								? "P · Space to resume"
								: "Arrow keys · WASD to move"}
						</div>
						<button
							className="os-game-btn snk-start-btn"
							onClick={() => {
								if (state === "dead" || state === "idle") start();
								else pause();
							}}
						>
							{state === "dead" ? "Play Again" : state === "paused" ? "Resume" : "Start Game"}
						</button>
						{state !== "paused" && (
							<div className="os-game-overlay-hint">Space · click to begin</div>
						)}
					</div>
				)}
			</div>

			{/* Direction pad for mouse / touch */}
			<div className="snk-dpad">
				<div className="snk-dpad-row">
					<button className="snk-dpad-btn" onClick={() => steer("UP")} aria-label="Up"><Icon name="arrowUp" size={18} /></button>
				</div>
				<div className="snk-dpad-row">
					<button className="snk-dpad-btn" onClick={() => steer("LEFT")} aria-label="Left"><Icon name="arrowLeft" size={18} /></button>
					<button
						className="snk-dpad-btn snk-dpad-center"
						onClick={() => {
							const g = gameRef.current;
							if (g.state === "idle" || g.state === "dead") start();
							else pause();
						}}
						aria-label={state === "paused" ? "Resume" : state === "running" ? "Pause" : "Start"}
					>
						{state === "running" ? <Icon name="pause" size={18} /> : <Icon name="play" size={18} />}
					</button>
					<button className="snk-dpad-btn" onClick={() => steer("RIGHT")} aria-label="Right"><Icon name="arrowRight" size={18} /></button>
				</div>
				<div className="snk-dpad-row">
					<button className="snk-dpad-btn" onClick={() => steer("DOWN")} aria-label="Down"><Icon name="arrowDown" size={18} /></button>
				</div>
			</div>
		</div>
	);
}
