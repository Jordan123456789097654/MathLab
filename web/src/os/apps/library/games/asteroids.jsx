import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const W = 540;
const H = 440;
const SHIP_R = 13;
const TURN_SPEED = 4.2; // rad/s
const THRUST = 320; // px/s^2
const DRAG = 0.985;
const MAX_SPEED = 360;
const BULLET_SPEED = 520;
const BULLET_LIFE = 1.05;
const FIRE_COOLDOWN = 0.17;
const INVULN_TIME = 2.2;
const LS_KEY = "mathlabos-game-asteroids-v1";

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
		body: JSON.stringify({ game: "asteroids", score }),
	}).catch(() => {});
}

function makeStars() {
	const stars = [];
	for (let i = 0; i < 75; i++) {
		stars.push({
			x: Math.random() * W,
			y: Math.random() * H,
			r: Math.random() < 0.25 ? 1.6 : 1,
			a: 0.25 + Math.random() * 0.65,
		});
	}
	return stars;
}

function makeAsteroid(x, y, size, speedMult = 1) {
	const radii = { 3: 34, 2: 20, 1: 11 };
	const r = radii[size];
	const angle = Math.random() * Math.PI * 2;
	const baseSpeed = (size === 3 ? 52 : size === 2 ? 85 : 125) * speedMult;
	const speed = baseSpeed * (0.75 + Math.random() * 0.55);
	const verts = [];
	const count = size === 3 ? 11 : size === 2 ? 9 : 7;
	for (let i = 0; i < count; i++) {
		const a = (i / count) * Math.PI * 2;
		const jag = 0.74 + Math.random() * 0.42;
		verts.push({ a, d: r * jag });
	}
	return {
		x,
		y,
		vx: Math.cos(angle) * speed,
		vy: Math.sin(angle) * speed,
		r,
		size,
		rot: Math.random() * Math.PI * 2,
		rotSpeed: (Math.random() - 0.5) * 2.2,
		verts,
	};
}

function spawnWave(wave, shipX, shipY) {
	const count = 3 + wave;
	const speedMult = 1 + (wave - 1) * 0.1;
	const asteroids = [];
	for (let i = 0; i < count; i++) {
		let x, y;
		for (let tries = 0; tries < 20; tries++) {
			x = Math.random() * W;
			y = Math.random() * H;
			if (Math.hypot(x - shipX, y - shipY) > 130) break;
		}
		asteroids.push(makeAsteroid(x, y, 3, speedMult));
	}
	return asteroids;
}

function wrap(val, max) {
	if (val < 0) return val + max;
	if (val > max) return val - max;
	return val;
}

function initGameState() {
	const ship = {
		x: W / 2,
		y: H / 2,
		vx: 0,
		vy: 0,
		angle: -Math.PI / 2,
		invuln: INVULN_TIME,
		thrusting: false,
	};
	return {
		ship,
		bullets: [],
		asteroids: spawnWave(1, ship.x, ship.y),
		particles: [],
		stars: makeStars(),
		fireTimer: 0,
		score: 0,
		lives: 3,
		wave: 1,
		waveBanner: 1.5,
		state: "idle", // idle | running | dead
	};
}

export default function AsteroidsGame() {
	const canvasRef = useRef(null);
	const gameRef = useRef(initGameState());
	const keysRef = useRef({});
	const rafRef = useRef(null);
	const lastTsRef = useRef(0);

	const [display, setDisplay] = useState({
		score: 0,
		high: loadHigh(),
		lives: 3,
		wave: 1,
		state: "idle",
	});

	const draw = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		const g = gameRef.current;

		// Deep space background
		ctx.fillStyle = "#070b14";
		ctx.fillRect(0, 0, W, H);

		// Stars
		for (const s of g.stars) {
			ctx.fillStyle = `rgba(220, 235, 255, ${s.a})`;
			ctx.beginPath();
			ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
			ctx.fill();
		}

		// Particles
		for (const p of g.particles) {
			const alpha = Math.max(0, p.life / p.maxLife);
			ctx.fillStyle = p.color.replace("ALPHA", alpha.toFixed(2));
			ctx.beginPath();
			ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
			ctx.fill();
		}

		// Bullets
		for (const b of g.bullets) {
			ctx.save();
			ctx.fillStyle = "#60a5fa";
			ctx.shadowColor = "#3b82f6";
			ctx.shadowBlur = 8;
			ctx.beginPath();
			ctx.arc(b.x, b.y, 2.8, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}

		// Asteroids
		for (const a of g.asteroids) {
			ctx.save();
			ctx.translate(a.x, a.y);
			ctx.rotate(a.rot);
			ctx.strokeStyle = "#94a3b8";
			ctx.fillStyle = "#1e293b";
			ctx.lineWidth = 2;
			ctx.beginPath();
			a.verts.forEach((v, idx) => {
				const vx = Math.cos(v.a) * v.d;
				const vy = Math.sin(v.a) * v.d;
				if (idx === 0) ctx.moveTo(vx, vy);
				else ctx.lineTo(vx, vy);
			});
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}

		// Ship
		const sh = g.ship;
		const blinkHide = sh.invuln > 0 && Math.floor(sh.invuln * 10) % 2 === 0;
		if (g.state !== "dead" && !blinkHide) {
			ctx.save();
			ctx.translate(sh.x, sh.y);
			ctx.rotate(sh.angle);

			// Thruster flame
			if (sh.thrusting && g.state === "running") {
				ctx.fillStyle = "#f97316";
				ctx.beginPath();
				ctx.moveTo(-SHIP_R + 2, -5);
				ctx.lineTo(-SHIP_R - 9 - Math.random() * 6, 0);
				ctx.lineTo(-SHIP_R + 2, 5);
				ctx.closePath();
				ctx.fill();
			}

			// Ship hull
			ctx.strokeStyle = "#38bdf8";
			ctx.fillStyle = "#0f172a";
			ctx.lineWidth = 2.2;
			ctx.shadowColor = "#38bdf8";
			ctx.shadowBlur = 8;
			ctx.beginPath();
			ctx.moveTo(SHIP_R + 3, 0);
			ctx.lineTo(-SHIP_R, -SHIP_R * 0.78);
			ctx.lineTo(-SHIP_R * 0.55, 0);
			ctx.lineTo(-SHIP_R, SHIP_R * 0.78);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}

		// Wave banner
		if (g.state === "running" && g.waveBanner > 0) {
			ctx.save();
			ctx.globalAlpha = Math.min(1, g.waveBanner);
			ctx.fillStyle = "#e2e8f0";
			ctx.font = "bold 20px system-ui, sans-serif";
			ctx.textAlign = "center";
			ctx.fillText(`WAVE ${g.wave}`, W / 2, 42);
			ctx.restore();
		}
	}, []);

	const spawnParticles = (g, x, y, color, count = 10) => {
		for (let i = 0; i < count; i++) {
			const a = Math.random() * Math.PI * 2;
			const sp = 40 + Math.random() * 140;
			const life = 0.35 + Math.random() * 0.4;
			g.particles.push({
				x,
				y,
				vx: Math.cos(a) * sp,
				vy: Math.sin(a) * sp,
				r: 1.5 + Math.random() * 2,
				life,
				maxLife: life,
				color,
			});
		}
	};

	const endGame = useCallback(() => {
		const g = gameRef.current;
		g.state = "dead";
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		const high = Math.max(loadHigh(), g.score);
		saveHigh(high);
		submitScore(g.score);
		setDisplay({
			score: g.score,
			high,
			lives: 0,
			wave: g.wave,
			state: "dead",
		});
		draw();
	}, [draw]);

	const tick = useCallback((ts) => {
		const g = gameRef.current;
		if (g.state !== "running") return;

		if (!lastTsRef.current) lastTsRef.current = ts;
		const dt = Math.min((ts - lastTsRef.current) / 1000, 0.05);
		lastTsRef.current = ts;

		const keys = keysRef.current;
		const sh = g.ship;

		// Input
		if (keys.ArrowLeft || keys.KeyA) sh.angle -= TURN_SPEED * dt;
		if (keys.ArrowRight || keys.KeyD) sh.angle += TURN_SPEED * dt;

		sh.thrusting = !!(keys.ArrowUp || keys.KeyW);
		if (sh.thrusting) {
			sh.vx += Math.cos(sh.angle) * THRUST * dt;
			sh.vy += Math.sin(sh.angle) * THRUST * dt;
			const spd = Math.hypot(sh.vx, sh.vy);
			if (spd > MAX_SPEED) {
				sh.vx = (sh.vx / spd) * MAX_SPEED;
				sh.vy = (sh.vy / spd) * MAX_SPEED;
			}
		} else {
			const factor = Math.pow(DRAG, dt * 60);
			sh.vx *= factor;
			sh.vy *= factor;
		}

		sh.x = wrap(sh.x + sh.vx * dt, W);
		sh.y = wrap(sh.y + sh.vy * dt, H);
		if (sh.invuln > 0) sh.invuln = Math.max(0, sh.invuln - dt);
		if (g.waveBanner > 0) g.waveBanner = Math.max(0, g.waveBanner - dt);

		// Firing
		g.fireTimer = Math.max(0, g.fireTimer - dt);
		if (keys.Space && g.fireTimer <= 0) {
			g.fireTimer = FIRE_COOLDOWN;
			g.bullets.push({
				x: sh.x + Math.cos(sh.angle) * (SHIP_R + 4),
				y: sh.y + Math.sin(sh.angle) * (SHIP_R + 4),
				vx: Math.cos(sh.angle) * BULLET_SPEED + sh.vx * 0.25,
				vy: Math.sin(sh.angle) * BULLET_SPEED + sh.vy * 0.25,
				life: BULLET_LIFE,
			});
		}

		// Update bullets
		for (let i = g.bullets.length - 1; i >= 0; i--) {
			const b = g.bullets[i];
			b.x = wrap(b.x + b.vx * dt, W);
			b.y = wrap(b.y + b.vy * dt, H);
			b.life -= dt;
			if (b.life <= 0) g.bullets.splice(i, 1);
		}

		// Update asteroids
		for (const a of g.asteroids) {
			a.x = wrap(a.x + a.vx * dt, W);
			a.y = wrap(a.y + a.vy * dt, H);
			a.rot += a.rotSpeed * dt;
		}

		// Update particles
		for (let i = g.particles.length - 1; i >= 0; i--) {
			const p = g.particles[i];
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.life -= dt;
			if (p.life <= 0) g.particles.splice(i, 1);
		}

		// Bullet-asteroid collisions
		let scoreChanged = false;
		for (let bi = g.bullets.length - 1; bi >= 0; bi--) {
			const b = g.bullets[bi];
			let hit = false;
			for (let ai = g.asteroids.length - 1; ai >= 0; ai--) {
				const a = g.asteroids[ai];
				if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + 3) {
					hit = true;
					g.asteroids.splice(ai, 1);
					const pts = a.size === 3 ? 20 : a.size === 2 ? 50 : 100;
					g.score += pts;
					scoreChanged = true;
					spawnParticles(g, a.x, a.y, "rgba(148, 163, 184, ALPHA)", 10);
					if (a.size > 1) {
						const speedMult = 1 + (g.wave - 1) * 0.1;
						g.asteroids.push(makeAsteroid(a.x, a.y, a.size - 1, speedMult));
						g.asteroids.push(makeAsteroid(a.x, a.y, a.size - 1, speedMult));
					}
					break;
				}
			}
			if (hit) g.bullets.splice(bi, 1);
		}

		// Ship-asteroid collisions
		if (sh.invuln <= 0) {
			for (let ai = g.asteroids.length - 1; ai >= 0; ai--) {
				const a = g.asteroids[ai];
				if (Math.hypot(sh.x - a.x, sh.y - a.y) < a.r + SHIP_R * 0.72) {
					spawnParticles(g, sh.x, sh.y, "rgba(56, 189, 248, ALPHA)", 18);
					g.lives -= 1;
					if (g.lives <= 0) {
						endGame();
						return;
					}
					sh.x = W / 2;
					sh.y = H / 2;
					sh.vx = 0;
					sh.vy = 0;
					sh.angle = -Math.PI / 2;
					sh.invuln = INVULN_TIME;
					scoreChanged = true;
					break;
				}
			}
		}

		// Next wave
		if (g.asteroids.length === 0) {
			g.wave += 1;
			g.waveBanner = 1.6;
			sh.invuln = Math.max(sh.invuln, 1.5);
			g.asteroids = spawnWave(g.wave, sh.x, sh.y);
			scoreChanged = true;
		}

		if (scoreChanged) {
			setDisplay((d) => ({
				score: g.score,
				high: Math.max(d.high, g.score),
				lives: g.lives,
				wave: g.wave,
				state: "running",
			}));
		}

		draw();
		rafRef.current = requestAnimationFrame(tick);
	}, [draw, endGame]);

	const startGame = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		const fresh = initGameState();
		fresh.state = "running";
		gameRef.current = fresh;
		lastTsRef.current = 0;
		setDisplay({
			score: 0,
			high: loadHigh(),
			lives: 3,
			wave: 1,
			state: "running",
		});
		rafRef.current = requestAnimationFrame(tick);
	}, [tick]);

	useEffect(() => {
		draw();
		const onKeyDown = (e) => {
			if (["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(e.code)) {
				e.preventDefault();
			}
			keysRef.current[e.code] = true;
			if (e.code === "Enter" && gameRef.current.state !== "running") {
				startGame();
			}
		};
		const onKeyUp = (e) => {
			keysRef.current[e.code] = false;
		};
		const onBlur = () => {
			keysRef.current = {};
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		};
	}, [draw, startGame]);

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">
					Score: <strong>{display.score}</strong> • Wave: <strong>{display.wave}</strong>
				</div>
				<div className="os-game-title">Asteroids</div>
				<div className="os-game-stat">
					Lives: <strong>{"❤️".repeat(Math.max(0, display.lives)) || "0"}</strong> • Best: <strong>{display.high}</strong>
				</div>
			</div>

			<div className="os-game-canvas-wrap">
				<canvas
					ref={canvasRef}
					width={W}
					height={H}
					style={{
						borderRadius: 10,
						border: "1px solid var(--os-border)",
						maxWidth: "100%",
						maxHeight: "100%",
					}}
				/>

				{display.state === "idle" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">🚀 Asteroids</div>
						<div className="os-game-overlay-hint">
							Rotate: ← / → or A / D • Thrust: ↑ or W • Shoot: Space
						</div>
						<button type="button" className="os-game-btn" onClick={startGame}>
							Launch Ship
						</button>
					</div>
				)}

				{display.state === "dead" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">Game Over!</div>
						<div className="os-game-overlay-hint">
							Score: <strong>{display.score}</strong> • Wave: <strong>{display.wave}</strong> • Best: <strong>{display.high}</strong>
						</div>
						<button type="button" className="os-game-btn" onClick={startGame}>
							Play Again
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
