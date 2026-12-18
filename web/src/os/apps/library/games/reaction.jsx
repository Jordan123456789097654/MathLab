import { useState, useRef, useEffect, useCallback } from "react";
import "../../library-games.css";

const TOTAL_ROUNDS = 5;
const LS_KEY = "mathlabos-game-reaction-v1";

function loadBest() {
	try { return parseInt(localStorage.getItem(LS_KEY), 10) || 0; } catch { return 0; }
}
function saveBest(n) {
	try { localStorage.setItem(LS_KEY, String(n)); } catch {}
}

function submitScore(score) {
	fetch("/api/games/score", {
		method: "POST",
		credentials: "same-origin",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ game: "reaction", score }),
	}).catch(() => {});
}

export default function ReactionGame() {
	const [phase, setPhase] = useState("idle"); // idle | waiting | ready | tooEarly | roundResult | done
	const [rounds, setRounds] = useState([]);
	const [lastMs, setLastMs] = useState(0);
	const [bestScore, setBestScore] = useState(loadBest);

	const timerRef = useRef(null);
	const readyAtRef = useRef(0);

	const clearWaitTimer = useCallback(() => {
		if (timerRef.current) {
			clearTimeout(timerRef.current);
			timerRef.current = null;
		}
	}, []);

	useEffect(() => () => clearWaitTimer(), [clearWaitTimer]);

	const beginRound = useCallback(() => {
		clearWaitTimer();
		setPhase("waiting");
		const delay = 1400 + Math.random() * 2400;
		timerRef.current = setTimeout(() => {
			readyAtRef.current = performance.now();
			setPhase("ready");
		}, delay);
	}, [clearWaitTimer]);

	const startNewTest = useCallback(() => {
		setRounds([]);
		setLastMs(0);
		beginRound();
	}, [beginRound]);

	const handlePadClick = useCallback(() => {
		if (phase === "idle") {
			startNewTest();
			return;
		}
		if (phase === "waiting") {
			clearWaitTimer();
			setPhase("tooEarly");
			return;
		}
		if (phase === "tooEarly") {
			beginRound();
			return;
		}
		if (phase === "ready") {
			const ms = Math.max(1, Math.round(performance.now() - readyAtRef.current));
			const nextRounds = [...rounds, ms];
			setLastMs(ms);
			setRounds(nextRounds);

			if (nextRounds.length >= TOTAL_ROUNDS) {
				const avgMs = Math.round(nextRounds.reduce((a, b) => a + b, 0) / nextRounds.length);
				const score = Math.max(0, Math.round(1000 - avgMs));
				setBestScore((prev) => {
					const nb = Math.max(prev, score);
					saveBest(nb);
					return nb;
				});
				submitScore(score);
				setPhase("done");
			} else {
				setPhase("roundResult");
			}
			return;
		}
		if (phase === "roundResult") {
			beginRound();
		}
	}, [phase, rounds, startNewTest, clearWaitTimer, beginRound]);

	const avgMs = rounds.length
		? Math.round(rounds.reduce((a, b) => a + b, 0) / rounds.length)
		: 0;
	const finalScore = Math.max(0, Math.round(1000 - avgMs));

	const padStyles = {
		idle: { bg: "var(--os-surface2)", color: "var(--os-text)" },
		waiting: { bg: "#c5221f", color: "#ffffff" },
		ready: { bg: "#1e8e3e", color: "#ffffff" },
		tooEarly: { bg: "#e37400", color: "#ffffff" },
		roundResult: { bg: "#1a73e8", color: "#ffffff" },
		done: { bg: "var(--os-surface2)", color: "var(--os-text)" },
	}[phase];

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">
					Round: <strong>{Math.min(rounds.length + (phase === "done" ? 0 : 1), TOTAL_ROUNDS)} / {TOTAL_ROUNDS}</strong>
				</div>
				<div className="os-game-title">Reaction Test</div>
				<div className="os-game-stat">Best Score: <strong>{bestScore || "—"}</strong></div>
			</div>

			<div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 16, gap: 12 }}>
				{phase !== "done" ? (
					<button
						type="button"
						onMouseDown={handlePadClick}
						style={{
							flex: 1,
							borderRadius: 14,
							border: "1px solid var(--os-border)",
							background: padStyles.bg,
							color: padStyles.color,
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							gap: 10,
							cursor: "pointer",
							padding: 24,
							transition: "background 120ms ease",
						}}
					>
						{phase === "idle" && (
							<>
								<div style={{ fontSize: 38 }}>⚡</div>
								<div style={{ fontSize: 22, fontWeight: 700 }}>5-Round Reaction Speed Test</div>
								<div style={{ fontSize: 13.5, opacity: 0.85 }}>
									Wait for the screen to turn green, then click as fast as you can!
								</div>
								<div className="os-game-btn" style={{ marginTop: 8 }}>Click Anywhere to Start</div>
							</>
						)}
						{phase === "waiting" && (
							<>
								<div style={{ fontSize: 36 }}>⏳</div>
								<div style={{ fontSize: 26, fontWeight: 800 }}>Wait for green...</div>
								<div style={{ fontSize: 13, opacity: 0.85 }}>Do not click yet!</div>
							</>
						)}
						{phase === "ready" && (
							<>
								<div style={{ fontSize: 40 }}>🟢</div>
								<div style={{ fontSize: 32, fontWeight: 800 }}>CLICK NOW!</div>
							</>
						)}
						{phase === "tooEarly" && (
							<>
								<div style={{ fontSize: 36 }}>⚠️</div>
								<div style={{ fontSize: 24, fontWeight: 700 }}>Too early!</div>
								<div style={{ fontSize: 13.5, opacity: 0.9 }}>Click to retry this round</div>
							</>
						)}
						{phase === "roundResult" && (
							<>
								<div style={{ fontSize: 38, fontWeight: 800 }}>{lastMs} ms</div>
								<div style={{ fontSize: 14, opacity: 0.9 }}>
									Round {rounds.length} of {TOTAL_ROUNDS} complete • Click for next round
								</div>
							</>
						)}
					</button>
				) : (
					<div
						style={{
							flex: 1,
							borderRadius: 14,
							border: "1px solid var(--os-border)",
							background: "var(--os-surface2)",
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							gap: 14,
							padding: 24,
						}}
					>
						<div style={{ fontSize: 36 }}>🏁</div>
						<div style={{ fontSize: 22, fontWeight: 700 }}>Average: {avgMs} ms</div>
						<div style={{ fontSize: 14, color: "var(--os-text-muted)" }}>
							Arcade Score: <strong style={{ color: "var(--os-accent)" }}>{finalScore}</strong>
						</div>

						<div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
							{rounds.map((ms, i) => (
								<div
									key={i}
									style={{
										padding: "6px 12px",
										borderRadius: 8,
										background: "var(--os-surface)",
										border: "1px solid var(--os-border)",
										fontSize: 12.5,
										fontWeight: 600,
									}}
								>
									R{i + 1}: {ms} ms
								</div>
							))}
						</div>

						<button type="button" className="os-game-btn" onClick={startNewTest} style={{ marginTop: 6 }}>
							Play Again
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
