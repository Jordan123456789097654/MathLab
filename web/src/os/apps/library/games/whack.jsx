import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const GAME_DURATION_MS = 30000;
const HOLE_COUNT = 9;
const LS_KEY = "mathlabos-game-whack-v1";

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
		body: JSON.stringify({ game: "whack", score }),
	}).catch(() => {});
}

const ITEM_CONFIG = {
	bug: { emoji: "🐛", pts: 10, label: "+10", color: "#4ade80", bg: "rgba(34, 197, 94, 0.18)", border: "#22c55e" },
	golden: { emoji: "🪲", pts: 30, label: "+30", color: "#facc15", bg: "rgba(250, 204, 21, 0.24)", border: "#eab308" },
	bomb: { emoji: "💣", pts: -20, label: "-20", color: "#f87171", bg: "rgba(239, 68, 68, 0.22)", border: "#ef4444" },
};

export default function WhackGame() {
	const [phase, setPhase] = useState("idle"); // idle | playing | done
	const [holes, setHoles] = useState(() => Array(HOLE_COUNT).fill(null));
	const [pops, setPops] = useState(() => Array(HOLE_COUNT).fill(null));
	const [score, setScore] = useState(0);
	const [whacked, setWhacked] = useState(0);
	const [timeLeftMs, setTimeLeftMs] = useState(GAME_DURATION_MS);
	const [high, setHigh] = useState(loadHigh);

	const startAtRef = useRef(0);
	const lastSpawnRef = useRef(0);
	const scoreRef = useRef(0);
	const finishedRef = useRef(false);
	const timerRef = useRef(null);

	const finishGame = useCallback(() => {
		if (finishedRef.current) return;
		finishedRef.current = true;
		if (timerRef.current) clearInterval(timerRef.current);
		const finalScore = scoreRef.current;
		const nextHigh = Math.max(loadHigh(), finalScore);
		saveHigh(nextHigh);
		setHigh(nextHigh);
		submitScore(finalScore);
		setHoles(Array(HOLE_COUNT).fill(null));
		setTimeLeftMs(0);
		setPhase("done");
	}, []);

	const startGame = useCallback(() => {
		if (timerRef.current) clearInterval(timerRef.current);
		const now = performance.now();
		startAtRef.current = now;
		lastSpawnRef.current = 0;
		scoreRef.current = 0;
		finishedRef.current = false;

		setScore(0);
		setWhacked(0);
		setTimeLeftMs(GAME_DURATION_MS);
		setHoles(Array(HOLE_COUNT).fill(null));
		setPops(Array(HOLE_COUNT).fill(null));
		setPhase("playing");

		timerRef.current = setInterval(() => {
			const t = performance.now();
			const elapsed = t - startAtRef.current;
			const remaining = Math.max(0, GAME_DURATION_MS - elapsed);
			setTimeLeftMs(remaining);

			if (remaining <= 0) {
				finishGame();
				return;
			}

			// Expire old items and spawn new ones
			const progress = elapsed / GAME_DURATION_MS;
			const spawnCooldown = 580 - progress * 200; // 580ms -> 380ms
			const shouldSpawn = t - lastSpawnRef.current >= spawnCooldown;

			setHoles((prev) => {
				let changed = false;
				const next = prev.map((item) => {
					if (item && t >= item.expiresAt) {
						changed = true;
						return null;
					}
					return item;
				});

				if (shouldSpawn) {
					const emptyIndices = [];
					for (let i = 0; i < HOLE_COUNT; i++) {
						if (!next[i]) emptyIndices.push(i);
					}
					const activeCount = HOLE_COUNT - emptyIndices.length;
					if (emptyIndices.length > 0 && activeCount < 3) {
						lastSpawnRef.current = t;
						const pick = emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
						const roll = Math.random();
						const type = roll < 0.16 ? "golden" : roll < 0.36 ? "bomb" : "bug";
						const ttl = type === "golden" ? 780 : 1050 - progress * 220;
						next[pick] = { type, expiresAt: t + ttl };
						changed = true;
					}
				}
				return changed ? next : prev;
			});

			setPops((prev) => {
				let changed = false;
				const next = prev.map((p) => {
					if (p && t >= p.until) {
						changed = true;
						return null;
					}
					return p;
				});
				return changed ? next : prev;
			});
		}, 60);
	}, [finishGame]);

	useEffect(() => {
		return () => {
			if (timerRef.current) clearInterval(timerRef.current);
		};
	}, []);

	const handleWhack = (idx) => {
		if (phase !== "playing") return;
		const item = holes[idx];
		if (!item) return;

		const cfg = ITEM_CONFIG[item.type];
		scoreRef.current = Math.max(0, scoreRef.current + cfg.pts);
		setScore(scoreRef.current);
		if (cfg.pts > 0) setWhacked((w) => w + 1);

		setHoles((prev) => {
			const next = [...prev];
			next[idx] = null;
			return next;
		});

		const until = performance.now() + 450;
		setPops((prev) => {
			const next = [...prev];
			next[idx] = { text: cfg.label, color: cfg.color, until };
			return next;
		});
	};

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">
					Score: <strong>{score}</strong> • Whacked: <strong>{whacked}</strong>
				</div>
				<div className="os-game-title">Whack-a-Bug</div>
				<div className="os-game-stat">
					Time: <strong>{(timeLeftMs / 1000).toFixed(1)}s</strong> • Best: <strong>{high}</strong>
				</div>
			</div>

			<div
				style={{
					flex: 1,
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					position: "relative",
					padding: 16,
					gap: 14,
				}}
			>
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(3, 1fr)",
						gap: 14,
						width: "min(360px, 100%)",
						aspectRatio: "1 / 1",
					}}
				>
					{holes.map((item, idx) => {
						const cfg = item ? ITEM_CONFIG[item.type] : null;
						const pop = pops[idx];
						return (
							<button
								key={idx}
								type="button"
								onMouseDown={() => handleWhack(idx)}
								style={{
									position: "relative",
									borderRadius: 16,
									border: `2px solid ${cfg ? cfg.border : "var(--os-border)"}`,
									background: cfg
										? cfg.bg
										: "radial-gradient(circle at 50% 65%, #0b0f19 0%, #1a2234 100%)",
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									fontSize: 40,
									cursor: item ? "pointer" : "default",
									transition: "transform 80ms, background 120ms, border-color 120ms",
									transform: item ? "scale(1.03)" : "scale(1)",
									boxShadow: item
										? `0 0 18px ${cfg.bg}`
										: "inset 0 6px 14px rgba(0,0,0,0.55)",
									padding: 0,
								}}
							>
								{item ? (
									<span style={{ filter: item.type === "golden" ? "drop-shadow(0 0 8px #facc15)" : "none" }}>
										{cfg.emoji}
									</span>
								) : (
									<span style={{ width: "54%", height: "22%", borderRadius: "50%", background: "rgba(0,0,0,0.45)" }} />
								)}

								{pop && (
									<span
										style={{
											position: "absolute",
											top: 6,
											fontSize: 15,
											fontWeight: 800,
											color: pop.color,
											textShadow: "0 1px 4px rgba(0,0,0,0.85)",
											pointerEvents: "none",
										}}
									>
										{pop.text}
									</span>
								)}
							</button>
						);
					})}
				</div>

				<div style={{ fontSize: 12, color: "var(--os-text-muted)", textAlign: "center" }}>
					🐛 Bug: <strong>+10</strong> • 🪲 Golden Bug: <strong>+30</strong> • 💣 Bomb: <strong>-20</strong>
				</div>

				{phase === "idle" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">🔨 Whack-a-Bug</div>
						<div className="os-game-overlay-hint">
							Squash bugs for +10, golden bugs for +30, and avoid bombs (-20)!
						</div>
						<button type="button" className="os-game-btn" onClick={startGame}>
							Start 30s Round
						</button>
					</div>
				)}

				{phase === "done" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">Time&apos;s Up!</div>
						<div className="os-game-overlay-hint">
							Score: <strong>{score}</strong> • Bugs Whacked: <strong>{whacked}</strong> • Best: <strong>{high}</strong>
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
