import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const GAME_DURATION_MS = 30000;
const TARGET_TTL_MS = 1900;
const TARGET_COUNT = 2;
const LS_KEY = "mathlabos-game-aim-v1";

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
		body: JSON.stringify({ game: "aim", score }),
	}).catch(() => {});
}

let nextTargetId = 1;
function createTarget(now) {
	return {
		id: nextTargetId++,
		x: 10 + Math.random() * 80,
		y: 12 + Math.random() * 76,
		bornAt: now,
		ttl: TARGET_TTL_MS,
	};
}

export default function AimGame() {
	const [phase, setPhase] = useState("idle"); // idle | playing | done
	const [timeLeftMs, setTimeLeftMs] = useState(GAME_DURATION_MS);
	const [score, setScore] = useState(0);
	const [hits, setHits] = useState(0);
	const [clicks, setClicks] = useState(0);
	const [targets, setTargets] = useState([]);
	const [pops, setPops] = useState([]);
	const [high, setHigh] = useState(loadHigh);
	const [nowMs, setNowMs] = useState(() => performance.now());

	const startAtRef = useRef(0);
	const rafRef = useRef(null);
	const scoreRef = useRef(0);
	const finishedRef = useRef(false);

	const finishGame = useCallback(() => {
		if (finishedRef.current) return;
		finishedRef.current = true;
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		const finalScore = scoreRef.current;
		const nextHigh = Math.max(loadHigh(), finalScore);
		saveHigh(nextHigh);
		setHigh(nextHigh);
		submitScore(finalScore);
		setTargets([]);
		setTimeLeftMs(0);
		setPhase("done");
	}, []);

	const tick = useCallback(() => {
		const now = performance.now();
		const elapsed = now - startAtRef.current;
		const remaining = Math.max(0, GAME_DURATION_MS - elapsed);

		setNowMs(now);
		setTimeLeftMs(remaining);

		if (remaining <= 0) {
			finishGame();
			return;
		}

		// Replace expired targets
		setTargets((prev) => {
			let changed = false;
			const next = prev.map((t) => {
				if (now - t.bornAt >= t.ttl) {
					changed = true;
					return createTarget(now);
				}
				return t;
			});
			return changed ? next : prev;
		});

		// Prune old popups
		setPops((prev) => (prev.length ? prev.filter((p) => now - p.bornAt < 450) : prev));

		rafRef.current = requestAnimationFrame(tick);
	}, [finishGame]);

	const startGame = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		const now = performance.now();
		startAtRef.current = now;
		scoreRef.current = 0;
		finishedRef.current = false;
		setScore(0);
		setHits(0);
		setClicks(0);
		setPops([]);
		setTimeLeftMs(GAME_DURATION_MS);
		setNowMs(now);
		setTargets(Array.from({ length: TARGET_COUNT }, () => createTarget(now)));
		setPhase("playing");
		rafRef.current = requestAnimationFrame(tick);
	}, [tick]);

	useEffect(() => {
		return () => {
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		};
	}, []);

	const handleTargetHit = (e, target) => {
		e.stopPropagation();
		if (phase !== "playing") return;
		const now = performance.now();
		const age = Math.min(1, Math.max(0, (now - target.bornAt) / target.ttl));
		const pts = Math.round(100 + (1 - age) * 50);

		scoreRef.current += pts;
		setScore(scoreRef.current);
		setHits((h) => h + 1);
		setClicks((c) => c + 1);
		setTargets((prev) => prev.map((t) => (t.id === target.id ? createTarget(now) : t)));
		setPops((prev) => [
			...prev.slice(-6),
			{ id: target.id, x: target.x, y: target.y, text: `+${pts}`, color: "#4ade80", bornAt: now },
		]);
	};

	const handleArenaMiss = (e) => {
		if (phase !== "playing") return;
		const rect = e.currentTarget.getBoundingClientRect();
		const x = ((e.clientX - rect.left) / rect.width) * 100;
		const y = ((e.clientY - rect.top) / rect.height) * 100;
		const now = performance.now();

		scoreRef.current = Math.max(0, scoreRef.current - 25);
		setScore(scoreRef.current);
		setClicks((c) => c + 1);
		setPops((prev) => [
			...prev.slice(-6),
			{ id: nextTargetId++, x, y, text: "-25", color: "#f87171", bornAt: now },
		]);
	};

	const accuracy = clicks > 0 ? Math.round((hits / clicks) * 100) : 100;

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">
					Score: <strong>{score}</strong> • Hits: <strong>{hits}</strong> ({accuracy}%)
				</div>
				<div className="os-game-title">Aim Trainer</div>
				<div className="os-game-stat">
					Time: <strong>{(timeLeftMs / 1000).toFixed(1)}s</strong> • Best: <strong>{high}</strong>
				</div>
			</div>

			<div
				onMouseDown={handleArenaMiss}
				style={{
					flex: 1,
					position: "relative",
					overflow: "hidden",
					margin: 10,
					borderRadius: 12,
					border: "1px solid var(--os-border)",
					background: "radial-gradient(circle at center, #111827 0%, #090d16 100%)",
					cursor: phase === "playing" ? "crosshair" : "default",
				}}
			>
				{phase === "playing" && targets.map((t) => {
					const progress = Math.min(1, Math.max(0, (nowMs - t.bornAt) / t.ttl));
					const size = Math.round(56 - progress * 38);
					return (
						<button
							key={t.id}
							type="button"
							onMouseDown={(e) => handleTargetHit(e, t)}
							aria-label="Target"
							style={{
								position: "absolute",
								left: `${t.x}%`,
								top: `${t.y}%`,
								width: size,
								height: size,
								transform: "translate(-50%, -50%)",
								borderRadius: "50%",
								border: "2px solid #ffffff",
								background: "radial-gradient(circle, #ffffff 0%, #ffffff 22%, #ef4444 24%, #ef4444 58%, #b91c1c 100%)",
								boxShadow: "0 0 14px rgba(239, 68, 68, 0.55)",
								cursor: "crosshair",
								padding: 0,
							}}
						/>
					);
				})}

				{pops.map((p) => {
					const age = Math.min(1, (nowMs - p.bornAt) / 450);
					return (
						<div
							key={p.id}
							style={{
								position: "absolute",
								left: `${p.x}%`,
								top: `${p.y}%`,
								transform: `translate(-50%, calc(-50% - ${age * 22}px))`,
								color: p.color,
								fontWeight: 700,
								fontSize: 14,
								opacity: 1 - age,
								pointerEvents: "none",
								textShadow: "0 1px 4px rgba(0,0,0,0.8)",
							}}
						>
							{p.text}
						</div>
					);
				})}

				{phase === "idle" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">🎯 Aim Trainer</div>
						<div className="os-game-overlay-hint">
							Click targets before they shrink away! Faster hits earn bonus points; misses cost -25.
						</div>
						<button type="button" className="os-game-btn" onClick={startGame}>
							Start 30s Challenge
						</button>
					</div>
				)}

				{phase === "done" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">Time&apos;s Up!</div>
						<div className="os-game-overlay-hint">
							Score: <strong>{score}</strong> • Hits: <strong>{hits}</strong> • Accuracy: <strong>{accuracy}%</strong> • Best: <strong>{high}</strong>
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
