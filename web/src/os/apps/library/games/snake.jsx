import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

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
		state: "idle", // idle | running | dead
	};
}

export default function SnakeGame({ windowId, props }) {
	const canvasRef = useRef(null);
	const gameRef   = useRef(initState());
	const rafRef    = useRef(null);
	const lastRef   = useRef(0);
	const [display, setDisplay] = useState({ score: 0, high: loadHigh(), state: "idle" });
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const SPEED = reducedMotion ? 300 : 130; // ms per tick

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
		const border   = style.getPropertyValue("--os-border").trim()   || "rgba(255,255,255,0.1)";

		ctx.fillStyle = surface;
		ctx.fillRect(0, 0, COLS*CELL, ROWS*CELL);

		// Grid lines
		ctx.strokeStyle = surface2;
		ctx.lineWidth = 0.5;
		for (let x=0;x<=COLS;x++) { ctx.beginPath(); ctx.moveTo(x*CELL,0); ctx.lineTo(x*CELL,ROWS*CELL); ctx.stroke(); }
		for (let y=0;y<=ROWS;y++) { ctx.beginPath(); ctx.moveTo(0,y*CELL); ctx.lineTo(COLS*CELL,y*CELL); ctx.stroke(); }

		// Snake
		g.snake.forEach(([x,y], i) => {
			ctx.fillStyle = i === 0 ? accent : surface2;
			ctx.beginPath();
			ctx.roundRect(x*CELL+1, y*CELL+1, CELL-2, CELL-2, 4);
			ctx.fill();
		});

		// Food
		ctx.fillStyle = danger;
		ctx.beginPath();
		ctx.arc(g.food[0]*CELL+CELL/2, g.food[1]*CELL+CELL/2, CELL/2-2, 0, Math.PI*2);
		ctx.fill();
	}, []);

	const tick = useCallback((ts) => {
		const g = gameRef.current;
		if (g.state !== "running") return;
		if (ts - lastRef.current >= SPEED) {
			lastRef.current = ts;
			g.dir = g.nextDir;
			const head = [g.snake[0][0]+g.dir[0], g.snake[0][1]+g.dir[1]];
			// Wall collision
			if (head[0]<0||head[0]>=COLS||head[1]<0||head[1]>=ROWS) {
				g.state = "dead";
				const high = loadHigh();
				if (g.score > high) saveHigh(g.score);
				setDisplay({ score: g.score, high: Math.max(g.score, high), state: "dead" });
				draw();
				return;
			}
			// Self collision
			if (g.snake.some(s => s[0]===head[0] && s[1]===head[1])) {
				g.state = "dead";
				const high = loadHigh();
				if (g.score > high) saveHigh(g.score);
				setDisplay({ score: g.score, high: Math.max(g.score, high), state: "dead" });
				draw();
				return;
			}
			g.snake.unshift(head);
			if (head[0]===g.food[0] && head[1]===g.food[1]) {
				g.score++;
				g.food = randFood(g.snake);
				setDisplay(d => ({ ...d, score: g.score }));
			} else {
				g.snake.pop();
			}
		}
		draw();
		rafRef.current = requestAnimationFrame(tick);
	}, [draw, SPEED]);

	const start = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		gameRef.current = initState();
		gameRef.current.state = "running";
		lastRef.current = 0;
		setDisplay({ score: 0, high: loadHigh(), state: "running" });
		rafRef.current = requestAnimationFrame(tick);
	}, [tick]);

	useEffect(() => {
		draw();
		const onKey = (e) => {
			const g = gameRef.current;
			const map = {
				ArrowUp:"UP", ArrowDown:"DOWN", ArrowLeft:"LEFT", ArrowRight:"RIGHT",
				w:"UP", s:"DOWN", a:"LEFT", d:"RIGHT",
				W:"UP", S:"DOWN", A:"LEFT", D:"RIGHT",
			};
			if (e.code === "Space") {
				e.preventDefault();
				if (g.state !== "running") start();
				return;
			}
			const dirName = map[e.key];
			if (!dirName) return;
			e.preventDefault();
			const newDir = DIR[dirName];
			// prevent reversing
			if (newDir[0]+g.dir[0]===0 && newDir[1]+g.dir[1]===0) return;
			g.nextDir = newDir;
			if (g.state !== "running") start();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		};
	}, [draw, start]);

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">Score: <strong>{display.score}</strong></div>
				<div className="os-game-title">Snake</div>
				<div className="os-game-stat">Best: <strong>{display.high}</strong></div>
			</div>
			<div className="os-game-canvas-wrap">
				<canvas
					ref={canvasRef}
					width={COLS*CELL}
					height={ROWS*CELL}
					className="os-game-canvas"
				/>
				{display.state !== "running" && (
					<div className="os-game-overlay">
						{display.state === "dead" && (
							<div className="os-game-overlay-title">Game Over</div>
						)}
						{display.state === "idle" && (
							<div className="os-game-overlay-title">Snake</div>
						)}
						<div className="os-game-overlay-hint">Arrow keys / WASD to move</div>
						<button className="os-game-btn" onClick={start}>
							{display.state === "dead" ? "Play Again" : "Start"}
						</button>
						<div className="os-game-overlay-hint">or press Space</div>
					</div>
				)}
			</div>
		</div>
	);
}
