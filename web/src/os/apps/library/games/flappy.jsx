import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const W = 380;
const H = 460;
const BIRD_X = 90;
const BIRD_R = 14;
const GRAVITY = 1150;
const FLAP_VEL = -360;
const PIPE_W = 56;
const PIPE_GAP = 136;
const PIPE_SPEED = 165;
const PIPE_INTERVAL = 1.55; // seconds
const LS_KEY = "mathlabos-game-flappy-v1";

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
		body: JSON.stringify({ game: "flappy", score }),
	}).catch(() => {});
}

function initGameState() {
	return {
		birdY: H / 2 - 20,
		birdVy: 0,
		pipes: [],
		spawnTimer: 0.4,
		score: 0,
		state: "idle", // idle | running | dead
	};
}

export default function FlappyGame() {
	const canvasRef = useRef(null);
	const gameRef = useRef(initGameState());
	const rafRef = useRef(null);
	const lastTsRef = useRef(0);

	const [display, setDisplay] = useState({
		score: 0,
		high: loadHigh(),
		state: "idle",
	});

	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		const g = gameRef.current;

		// Sky gradient
		const sky = ctx.createLinearGradient(0, 0, 0, H);
		sky.addColorStop(0, "#1a2a4a");
		sky.addColorStop(1, "#2b4c7e");
		ctx.fillStyle = sky;
		ctx.fillRect(0, 0, W, H);

		// Subtle stars/clouds
		ctx.fillStyle = "rgba(255,255,255,0.08)";
		ctx.beginPath();
		ctx.arc(70, 80, 26, 0, Math.PI * 2);
		ctx.arc(95, 84, 20, 0, Math.PI * 2);
		ctx.arc(280, 110, 30, 0, Math.PI * 2);
		ctx.arc(310, 116, 22, 0, Math.PI * 2);
		ctx.fill();

		// Pipes
		for (const p of g.pipes) {
			ctx.fillStyle = "#34a853";
			ctx.strokeStyle = "#1e7e34";
			ctx.lineWidth = 2;

			// Top pipe
			ctx.fillRect(p.x, 0, PIPE_W, p.topH);
			ctx.strokeRect(p.x, -1, PIPE_W, p.topH + 1);
			// Top lip
			ctx.fillStyle = "#46bf65";
			ctx.fillRect(p.x - 4, p.topH - 18, PIPE_W + 8, 18);
			ctx.strokeRect(p.x - 4, p.topH - 18, PIPE_W + 8, 18);

			// Bottom pipe
			const botY = p.topH + PIPE_GAP;
			const botH = H - 24 - botY;
			ctx.fillStyle = "#34a853";
			ctx.fillRect(p.x, botY, PIPE_W, botH);
			ctx.strokeRect(p.x, botY, PIPE_W, botH);
			// Bottom lip
			ctx.fillStyle = "#46bf65";
			ctx.fillRect(p.x - 4, botY, PIPE_W + 8, 18);
			ctx.strokeRect(p.x - 4, botY, PIPE_W + 8, 18);
		}

		// Ground strip
		ctx.fillStyle = "#5c4033";
		ctx.fillRect(0, H - 24, W, 24);
		ctx.fillStyle = "#7cb342";
		ctx.fillRect(0, H - 24, W, 6);

		// Bird
		ctx.save();
		ctx.translate(BIRD_X, g.birdY);
		const angle = Math.max(-0.45, Math.min(0.65, g.birdVy / 500));
		ctx.rotate(angle);

		// Body
		ctx.fillStyle = "#fbbc04";
		ctx.beginPath();
		ctx.arc(0, 0, BIRD_R, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = "#e37400";
		ctx.lineWidth = 2;
		ctx.stroke();

		// Wing
		ctx.fillStyle = "#fff3cd";
		ctx.beginPath();
		ctx.ellipse(-4, 2, 7, 4.5, -0.2, 0, Math.PI * 2);
		ctx.fill();

		// Eye
		ctx.fillStyle = "#fff";
		ctx.beginPath();
		ctx.arc(5, -4, 4.5, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = "#202124";
		ctx.beginPath();
		ctx.arc(6.5, -4, 2.2, 0, Math.PI * 2);
		ctx.fill();

		// Beak
		ctx.fillStyle = "#ea4335";
		ctx.beginPath();
		ctx.moveTo(10, -1);
		ctx.lineTo(19, 2);
		ctx.lineTo(10, 5);
		ctx.closePath();
		ctx.fill();
		ctx.restore();

		// In-canvas score
		if (g.state === "running") {
			ctx.fillStyle = "rgba(0,0,0,0.35)";
			ctx.font = "bold 30px system-ui, sans-serif";
			ctx.textAlign = "center";
			ctx.fillText(String(g.score), W / 2 + 2, 52);
			ctx.fillStyle = "#ffffff";
			ctx.fillText(String(g.score), W / 2, 50);
		}
	}, []);

	const endGame = useCallback(() => {
		const g = gameRef.current;
		if (g.state === "dead") return;
		g.state = "dead";
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		const prevHigh = loadHigh();
		const nextHigh = Math.max(prevHigh, g.score);
		if (g.score > prevHigh) saveHigh(g.score);
		setDisplay({ score: g.score, high: nextHigh, state: "dead" });
		submitScore(g.score);
		draw();
	}, [draw]);

	const tick = useCallback((ts) => {
		const g = gameRef.current;
		if (g.state !== "running") return;

		if (!lastTsRef.current) lastTsRef.current = ts;
		const dt = Math.min(0.05, (ts - lastTsRef.current) / 1000);
		lastTsRef.current = ts;

		// Bird physics
		g.birdVy += GRAVITY * dt;
		g.birdY += g.birdVy * dt;

		// Spawn pipes
		g.spawnTimer -= dt;
		if (g.spawnTimer <= 0) {
			g.spawnTimer = PIPE_INTERVAL;
			const minTop = 55;
			const maxTop = H - 24 - PIPE_GAP - 55;
			const topH = Math.floor(minTop + Math.random() * (maxTop - minTop));
			g.pipes.push({ x: W + 10, topH, passed: false });
		}

		// Move pipes & check score / collision
		for (const p of g.pipes) {
			p.x -= PIPE_SPEED * dt;
			if (!p.passed && p.x + PIPE_W < BIRD_X) {
				p.passed = true;
				g.score += 1;
				setDisplay((d) => ({ ...d, score: g.score }));
			}
			// Collision with pipe
			if (BIRD_X + BIRD_R - 3 > p.x && BIRD_X - BIRD_R + 3 < p.x + PIPE_W) {
				if (g.birdY - BIRD_R + 3 < p.topH || g.birdY + BIRD_R - 3 > p.topH + PIPE_GAP) {
					endGame();
					return;
				}
			}
		}
		g.pipes = g.pipes.filter((p) => p.x + PIPE_W > -20);

		// Ceiling / ground collision
		if (g.birdY - BIRD_R < 0) {
			g.birdY = BIRD_R;
			g.birdVy = 0;
		}
		if (g.birdY + BIRD_R >= H - 24) {
			g.birdY = H - 24 - BIRD_R;
			endGame();
			return;
		}

		draw();
		rafRef.current = requestAnimationFrame(tick);
	}, [draw, endGame]);

	const startAndFlap = useCallback(() => {
		const g = gameRef.current;
		if (g.state === "dead") return;
		if (g.state === "idle") {
			g.state = "running";
			lastTsRef.current = 0;
			setDisplay((d) => ({ ...d, state: "running" }));
			g.birdVy = FLAP_VEL;
			rafRef.current = requestAnimationFrame(tick);
			return;
		}
		g.birdVy = FLAP_VEL;
	}, [tick]);

	const restart = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		gameRef.current = initGameState();
		lastTsRef.current = 0;
		setDisplay({ score: 0, high: loadHigh(), state: "idle" });
		draw();
	}, [draw]);

	useEffect(() => {
		draw();
		const onKey = (e) => {
			if (e.code === "Space" || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
				e.preventDefault();
				if (gameRef.current.state === "dead") restart();
				else startAndFlap();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		};
	}, [draw, startAndFlap, restart]);

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">Score: <strong>{display.score}</strong></div>
				<div className="os-game-title">Flappy Math</div>
				<div className="os-game-stat">Best: <strong>{display.high}</strong></div>
			</div>

			<div className="os-game-canvas-wrap">
				<canvas
					ref={canvasRef}
					width={W}
					height={H}
					onMouseDown={startAndFlap}
					onTouchStart={(e) => { e.preventDefault(); startAndFlap(); }}
					style={{
						borderRadius: 10,
						border: "1px solid var(--os-border)",
						maxWidth: "100%",
						maxHeight: "100%",
						cursor: "pointer",
					}}
				/>

				{display.state === "idle" && (
					<div className="os-game-overlay" onClick={startAndFlap} style={{ cursor: "pointer" }}>
						<div className="os-game-overlay-title">🐦 Flappy Math</div>
						<div className="os-game-overlay-hint">Click or press Space / ↑ to flap</div>
						<button type="button" className="os-game-btn" onClick={(e) => { e.stopPropagation(); startAndFlap(); }}>
							Start Flying
						</button>
					</div>
				)}

				{display.state === "dead" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">Game Over!</div>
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
