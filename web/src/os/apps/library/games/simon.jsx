import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const LS_KEY = "mathlabos-game-simon-v1";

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
		body: JSON.stringify({ game: "simon", score }),
	}).catch(() => {});
}

const PADS = [
	{
		id: 0,
		label: "Green",
		freq: 329.63, // E4
		base: "#15803d",
		lit: "#4ade80",
		glow: "rgba(74, 222, 128, 0.75)",
		radius: "100% 16px 16px 16px",
	},
	{
		id: 1,
		label: "Red",
		freq: 261.63, // C4
		base: "#b91c1c",
		lit: "#f87171",
		glow: "rgba(248, 113, 113, 0.75)",
		radius: "16px 100% 16px 16px",
	},
	{
		id: 2,
		label: "Yellow",
		freq: 220.0, // A3
		base: "#a16207",
		lit: "#facc15",
		glow: "rgba(250, 204, 21, 0.75)",
		radius: "16px 16px 16px 100%",
	},
	{
		id: 3,
		label: "Blue",
		freq: 164.81, // E3
		base: "#1d4ed8",
		lit: "#60a5fa",
		glow: "rgba(96, 165, 250, 0.75)",
		radius: "16px 16px 100% 16px",
	},
];

export default function SimonGame() {
	const [phase, setPhase] = useState("idle"); // idle | showing | input | dead
	const [round, setRound] = useState(0);
	const [activePad, setActivePad] = useState(null);
	const [high, setHigh] = useState(loadHigh);
	const [lastScore, setLastScore] = useState(0);

	const seqRef = useRef([]);
	const stepRef = useRef(0);
	const timersRef = useRef([]);
	const audioCtxRef = useRef(null);
	const mountedRef = useRef(true);

	const clearTimers = useCallback(() => {
		for (const id of timersRef.current) clearTimeout(id);
		timersRef.current = [];
	}, []);

	const schedule = useCallback((fn, ms) => {
		const id = setTimeout(fn, ms);
		timersRef.current.push(id);
		return id;
	}, []);

	const playTone = useCallback((freq, durationMs = 260, type = "sine") => {
		try {
			const Ctx = window.AudioContext || window.webkitAudioContext;
			if (!Ctx) return;
			if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
			const ctx = audioCtxRef.current;
			if (ctx.state === "suspended") ctx.resume();

			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = type;
			osc.frequency.setValueAtTime(freq, ctx.currentTime);

			gain.gain.setValueAtTime(0.001, ctx.currentTime);
			gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);

			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start();
			osc.stop(ctx.currentTime + durationMs / 1000 + 0.02);
		} catch {}
	}, []);

	const playSequence = useCallback((seq, currentRound) => {
		clearTimers();
		setPhase("showing");
		setActivePad(null);

		const onMs = Math.max(220, 400 - currentRound * 14);
		const gapMs = Math.max(100, 170 - currentRound * 5);
		const stepMs = onMs + gapMs;

		seq.forEach((padId, idx) => {
			schedule(() => {
				if (!mountedRef.current) return;
				setActivePad(padId);
				playTone(PADS[padId].freq, onMs);
			}, 300 + idx * stepMs);

			schedule(() => {
				if (!mountedRef.current) return;
				setActivePad(null);
			}, 300 + idx * stepMs + onMs);
		});

		schedule(() => {
			if (!mountedRef.current) return;
			stepRef.current = 0;
			setPhase("input");
		}, 300 + seq.length * stepMs + 40);
	}, [clearTimers, schedule, playTone]);

	const startGame = useCallback(() => {
		clearTimers();
		const firstPad = Math.floor(Math.random() * 4);
		const seq = [firstPad];
		seqRef.current = seq;
		stepRef.current = 0;
		setRound(1);
		setLastScore(0);
		playSequence(seq, 1);
	}, [clearTimers, playSequence]);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			clearTimers();
			if (audioCtxRef.current) {
				audioCtxRef.current.close().catch(() => {});
			}
		};
	}, [clearTimers]);

	const handlePadPress = (padId) => {
		if (phase !== "input") return;

		setActivePad(padId);
		schedule(() => {
			if (mountedRef.current) setActivePad((cur) => (cur === padId ? null : cur));
		}, 200);

		const expected = seqRef.current[stepRef.current];
		if (padId !== expected) {
			// Mistake!
			clearTimers();
			playTone(110, 420, "sawtooth");
			const finalScore = round * 100;
			const nextHigh = Math.max(loadHigh(), finalScore);
			saveHigh(nextHigh);
			setHigh(nextHigh);
			setLastScore(finalScore);
			submitScore(finalScore);
			setActivePad(null);
			setPhase("dead");
			return;
		}

		playTone(PADS[padId].freq, 220);
		stepRef.current += 1;

		if (stepRef.current >= seqRef.current.length) {
			// Completed round!
			const nextRound = round + 1;
			const nextSeq = [...seqRef.current, Math.floor(Math.random() * 4)];
			seqRef.current = nextSeq;
			setRound(nextRound);
			setPhase("showing");
			schedule(() => {
				if (mountedRef.current) playSequence(nextSeq, nextRound);
			}, 550);
		}
	};

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">
					Round: <strong>{round}</strong>
				</div>
				<div className="os-game-title">Simon Says</div>
				<div className="os-game-stat">
					Best: <strong>{high}</strong>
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
					gap: 16,
				}}
			>
				<div
					style={{
						position: "relative",
						display: "grid",
						gridTemplateColumns: "repeat(2, 1fr)",
						gap: 14,
						width: "min(330px, 100%)",
						aspectRatio: "1 / 1",
						padding: 14,
						borderRadius: "50%",
						background: "#0b0f19",
						border: "2px solid var(--os-border)",
						boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
					}}
				>
					{PADS.map((pad) => {
						const isLit = activePad === pad.id;
						return (
							<button
								key={pad.id}
								type="button"
								aria-label={pad.label}
								disabled={phase !== "input"}
								onMouseDown={() => handlePadPress(pad.id)}
								style={{
									border: "none",
									borderRadius: pad.radius,
									background: isLit ? pad.lit : pad.base,
									opacity: isLit ? 1 : 0.78,
									boxShadow: isLit
										? `0 0 28px ${pad.glow}, inset 0 0 18px rgba(255,255,255,0.45)`
										: "inset 0 -6px 14px rgba(0,0,0,0.35)",
									cursor: phase === "input" ? "pointer" : "default",
									transform: isLit ? "scale(0.98)" : "scale(1)",
									transition: "background 90ms, box-shadow 90ms, transform 80ms, opacity 90ms",
								}}
							/>
						);
					})}

					{/* Center status hub */}
					<div
						style={{
							position: "absolute",
							top: "50%",
							left: "50%",
							transform: "translate(-50%, -50%)",
							width: 96,
							height: 96,
							borderRadius: "50%",
							background: "var(--os-surface)",
							border: "4px solid #0b0f19",
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							pointerEvents: "none",
							boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
						}}
					>
						<span style={{ fontSize: 11, color: "var(--os-text-muted)", textTransform: "uppercase", letterSpacing: 0.6 }}>
							{phase === "showing" ? "Watch" : phase === "input" ? "Repeat" : "Round"}
						</span>
						<strong style={{ fontSize: 24, lineHeight: 1.1 }}>{round}</strong>
					</div>
				</div>

				<div style={{ fontSize: 12, color: "var(--os-text-muted)" }}>
					{phase === "showing"
						? "Watch and listen to the sequence..."
						: phase === "input"
						? "Your turn! Repeat the sequence."
						: "Test your memory with glowing pads & tones."}
				</div>

				{phase === "idle" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">🎶 Simon Says</div>
						<div className="os-game-overlay-hint">
							Watch the sequence of glowing pads and repeat it from memory!
						</div>
						<button type="button" className="os-game-btn" onClick={startGame}>
							Start Game
						</button>
					</div>
				)}

				{phase === "dead" && (
					<div className="os-game-overlay">
						<div className="os-game-overlay-title">Wrong Pad!</div>
						<div className="os-game-overlay-hint">
							Reached Round <strong>{round}</strong> • Score: <strong>{lastScore}</strong> • Best: <strong>{high}</strong>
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
