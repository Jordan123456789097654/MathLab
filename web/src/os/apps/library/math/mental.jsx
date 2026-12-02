import { useState, useEffect, useRef, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/mental.css";

// ── Constants ─────────────────────────────────────────────────────────────────

const LS_KEY = "mathlabos-mental-v1";

function loadBest() {
	try {
		const raw = localStorage.getItem(LS_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch { return {}; }
}

function saveBest(obj) {
	try { localStorage.setItem(LS_KEY, JSON.stringify(obj)); } catch { /* ignore */ }
}

function rand(lo, hi) {
	return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

// ── Question generation ───────────────────────────────────────────────────────

const OPERATIONS = [
	{ id: "addition",       label: "+  Add" },
	{ id: "subtraction",    label: "−  Subtract" },
	{ id: "multiplication", label: "×  Multiply" },
	{ id: "division",       label: "÷  Divide" },
	{ id: "squares",        label: "²  Squares" },
	{ id: "percentages",    label: "%  Percents" },
];

const RANGES = [
	{ id: "easy",   label: "Easy",   desc: "1–12" },
	{ id: "medium", label: "Medium", desc: "1–25" },
	{ id: "hard",   label: "Hard",   desc: "1–50" },
];

const DURATIONS = [10, 25, 60];

function makeQuestion(mode, diff) {
	const ranges = { easy: [1, 12], medium: [1, 25], hard: [1, 50] };
	const [lo, hi] = ranges[diff];

	if (mode === "addition") {
		const a = rand(lo, hi), b = rand(lo, hi);
		return { text: `${a} + ${b}`, answer: a + b };
	}
	if (mode === "subtraction") {
		let a = rand(lo, hi), b = rand(lo, hi);
		if (a < b) [a, b] = [b, a];
		return { text: `${a} − ${b}`, answer: a - b };
	}
	if (mode === "multiplication") {
		const mHi = diff === "easy" ? 12 : diff === "medium" ? 15 : 20;
		const a = rand(2, mHi), b = rand(2, mHi);
		return { text: `${a} × ${b}`, answer: a * b };
	}
	if (mode === "division") {
		// generate integer division: pick divisor and quotient, multiply for dividend
		const dHi = diff === "easy" ? 10 : diff === "medium" ? 12 : 15;
		const divisor = rand(2, dHi);
		const quotient = rand(2, dHi);
		const dividend = divisor * quotient;
		return { text: `${dividend} ÷ ${divisor}`, answer: quotient };
	}
	if (mode === "squares") {
		const sqHi = diff === "easy" ? 10 : diff === "medium" ? 15 : 20;
		const n = rand(2, sqHi);
		return { text: `${n}²`, answer: n * n };
	}
	// percentages: e.g. "15% of 60"
	const pcts = diff === "easy" ? [10, 20, 25, 50] : diff === "medium" ? [5, 10, 15, 20, 25, 50] : [5, 10, 15, 20, 25, 30, 40, 50, 75];
	const pct = pcts[rand(0, pcts.length - 1)];
	const base = rand(lo, hi) * (diff === "easy" ? 10 : 1);
	const answer = Math.round((pct / 100) * base);
	return { text: `${pct}% of ${base}`, answer };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function MentalApp({ windowId, props }) {
	// Setup state
	const [selectedOps, setSelectedOps] = useState(["addition", "subtraction"]);
	const [diff, setDiff]               = useState("easy");
	const [duration, setDuration]       = useState(60);

	// Round state
	const [phase, setPhase]         = useState("setup"); // "setup" | "round" | "result"
	const [question, setQuestion]   = useState(null);
	const [answer, setAnswer]       = useState("");
	const [feedback, setFeedback]   = useState(""); // "correct" | "wrong" | ""
	const [qFlash, setQFlash]       = useState(""); // "flash-correct" | "flash-wrong" | ""
	const [score, setScore]         = useState(0);
	const [streak, setStreak]       = useState(0);
	const [bestStreak, setBestStreak] = useState(0);
	const [timeLeft, setTimeLeft]   = useState(60);
	const [bestScores, setBestScores] = useState(loadBest);

	const inputRef      = useRef(null);
	const timerRef      = useRef(null);
	const feedbackRef   = useRef(null);
	const qFlashRef     = useRef(null);

	const toggleOp = (op) => {
		setSelectedOps((prev) =>
			prev.includes(op)
				? (prev.length > 1 ? prev.filter((x) => x !== op) : prev)
				: [...prev, op]
		);
	};

	const pickQuestion = useCallback(() => {
		const op = selectedOps[Math.floor(Math.random() * selectedOps.length)];
		return makeQuestion(op, diff);
	}, [selectedOps, diff]);

	const startRound = () => {
		setScore(0);
		setStreak(0);
		setBestStreak(0);
		setFeedback("");
		setQFlash("");
		setAnswer("");
		setTimeLeft(duration);
		setQuestion(pickQuestion());
		setPhase("round");
	};

	// Countdown timer
	useEffect(() => {
		if (phase !== "round") return;
		timerRef.current = setInterval(() => {
			setTimeLeft((t) => {
				if (t <= 1) {
					clearInterval(timerRef.current);
					setPhase("result");
					return 0;
				}
				return t - 1;
			});
		}, 1000);
		return () => clearInterval(timerRef.current);
	}, [phase]);

	// Auto-focus input during round
	useEffect(() => {
		if (phase === "round" && inputRef.current) inputRef.current.focus();
	}, [phase, question]);

	const submit = useCallback(() => {
		if (!question) return;
		const val = parseInt(answer, 10);
		if (isNaN(val)) return;

		const correct = val === question.answer;

		// question flash
		clearTimeout(qFlashRef.current);
		setQFlash(correct ? "flash-correct" : "flash-wrong");
		qFlashRef.current = setTimeout(() => setQFlash(""), 300);

		// feedback text
		setFeedback(correct ? "correct" : "wrong");
		clearTimeout(feedbackRef.current);
		feedbackRef.current = setTimeout(() => setFeedback(""), 600);

		if (correct) {
			setScore((s) => s + 1);
			setStreak((s) => {
				const next = s + 1;
				setBestStreak((b) => Math.max(b, next));
				return next;
			});
		} else {
			setStreak(0);
		}

		setAnswer("");
		setQuestion(pickQuestion());
	}, [question, answer, pickQuestion]);

	// Skip with Escape
	const handleKeyDown = (e) => {
		if (e.key === "Enter") { e.preventDefault(); submit(); }
		if (e.key === "Escape") {
			setStreak(0);
			setAnswer("");
			setQuestion(pickQuestion());
		}
	};

	// Save best score on result
	useEffect(() => {
		if (phase !== "result") return;
		setBestScores((prev) => {
			const key = `${duration}s-${diff}-${[...selectedOps].sort().join(",")}`;
			if ((prev[key] || 0) >= score) return prev;
			const next = { ...prev, [key]: score };
			saveBest(next);
			return next;
		});
	}, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			clearInterval(timerRef.current);
			clearTimeout(feedbackRef.current);
			clearTimeout(qFlashRef.current);
		};
	}, []);

	const bestKey         = `${duration}s-${diff}-${[...selectedOps].sort().join(",")}`;
	const bestForConfig   = bestScores[bestKey] || 0;
	const isNewBest       = phase === "result" && score > 0 && score >= bestForConfig;
	const timerPct        = phase === "round" ? (timeLeft / duration) * 100 : 100;
	const streakDots      = Math.min(streak, 10);

	return (
		<div className="mental-root">
			{/* ── Header ─────────────────────────────────────────────────────── */}
			<div className="mental-header">
				<Icon name="mental" size={18} />
				<span className="mental-header-title">Mental Maths</span>
			</div>

			<div className="mental-body">
				{/* ══ SETUP ══════════════════════════════════════════════════════ */}
				{phase === "setup" && (
					<div className="mental-setup">
						{/* Operations */}
						<div>
							<div className="mental-section-label">Operations</div>
							<div className="mental-chip-row">
								{OPERATIONS.map((op) => (
									<button
										key={op.id}
										className={`mental-chip${selectedOps.includes(op.id) ? " active" : ""}`}
										onClick={() => toggleOp(op.id)}
									>
										{op.label}
									</button>
								))}
							</div>
						</div>

						{/* Range / difficulty */}
						<div>
							<div className="mental-section-label">Number Range</div>
							<div className="mental-chip-row">
								{RANGES.map((r) => (
									<button
										key={r.id}
										className={`mental-chip${diff === r.id ? " active" : ""}`}
										onClick={() => setDiff(r.id)}
									>
										{r.label} <span style={{ opacity: 0.65, fontSize: 11 }}>{r.desc}</span>
									</button>
								))}
							</div>
						</div>

						{/* Duration */}
						<div>
							<div className="mental-section-label">Round Length</div>
							<div className="mental-chip-row">
								{DURATIONS.map((d) => (
									<button
										key={d}
										className={`mental-chip${duration === d ? " active" : ""}`}
										onClick={() => setDuration(d)}
									>
										{d}s
									</button>
								))}
							</div>
						</div>

						{/* Best score badge */}
						{bestForConfig > 0 && (
							<div className="mental-best-badge">
								Best for this config:&nbsp;<span>{bestForConfig}</span>
							</div>
						)}

						<button className="mental-start-btn" onClick={startRound}>
							Start
						</button>
					</div>
				)}

				{/* ══ ROUND ══════════════════════════════════════════════════════ */}
				{phase === "round" && question && (
					<div className="mental-round">
						{/* Timer bar */}
						<div className="mental-timer-bar" style={{ marginBottom: 8 }}>
							<div
								className={`mental-timer-bar-fill${timeLeft <= Math.ceil(duration * 0.17) ? " urgent" : ""}`}
								style={{ width: `${timerPct}%` }}
							/>
						</div>

						{/* Timer number */}
						<div className={`mental-timer-display${timeLeft <= Math.ceil(duration * 0.17) ? " urgent" : ""}`}>
							{timeLeft}s
						</div>

						{/* Stats row */}
						<div className="mental-round-stats">
							<div className="mental-stat-pill">
								<span className="mental-stat-label">Score</span>
								<span className="mental-stat-value">{score}</span>
							</div>
							<div className="mental-stat-pill">
								<span className="mental-stat-label">Streak</span>
								<span className={`mental-stat-value${streak >= 5 ? " streak-fire" : ""}`}>{streak}</span>
							</div>
							<div className="mental-stat-pill">
								<span className="mental-stat-label">Best</span>
								<span className="mental-stat-value">{bestStreak}</span>
							</div>
						</div>

						{/* Streak dots */}
						{streakDots > 0 && (
							<div className="mental-streak-dots" aria-hidden="true">
								{Array.from({ length: streakDots }).map((_, i) => (
									<div key={i} className="mental-dot" />
								))}
							</div>
						)}

						{/* Question */}
						<div className={`mental-question${qFlash ? " " + qFlash : ""}`} aria-live="polite">
							{question.text}
						</div>

						{/* Answer input + submit */}
						<div className="mental-ans-wrap">
							<input
								ref={inputRef}
								className={`mental-ans-input${feedback === "correct" ? " correct-flash" : feedback === "wrong" ? " wrong-flash" : ""}`}
								type="number"
								inputMode="numeric"
								value={answer}
								onChange={(e) => setAnswer(e.target.value)}
								onKeyDown={handleKeyDown}
								aria-label="Your answer"
							/>
							<button className="mental-submit-btn" onClick={submit}>
								Go
							</button>
						</div>

						{/* Feedback */}
						<div className={`mental-feedback ${feedback || "empty"}`}>
							{feedback === "correct" ? "✓ Correct!" : feedback === "wrong" ? `✗ Answer: ${question.answer}` : ""}
						</div>

						{/* Skip hint */}
						<div className="mental-skip-hint">Esc to skip</div>
					</div>
				)}

				{/* ══ RESULT ═════════════════════════════════════════════════════ */}
				{phase === "result" && (
					<div className="mental-result">
						<div className="mental-result-title">Time's up!</div>

						<div className="mental-result-score">{score}</div>
						<div className="mental-result-label">
							correct in {duration}s
						</div>

						{isNewBest && score > 0 && (
							<div className="mental-new-best">🏆 New best!</div>
						)}

						{/* Stats */}
						<div className="mental-result-stats">
							<div className="mental-result-stat">
								<span className="mental-result-stat-val">{bestStreak}</span>
								<span className="mental-result-stat-lbl">Best streak</span>
							</div>
							{score > 0 && (
								<div className="mental-result-stat">
									<span className="mental-result-stat-val">
										{Math.round((duration / score) * 10) / 10}s
									</span>
									<span className="mental-result-stat-lbl">Avg / Q</span>
								</div>
							)}
							<div className="mental-result-stat">
								<span className="mental-result-stat-val">{bestForConfig}</span>
								<span className="mental-result-stat-lbl">Record</span>
							</div>
						</div>

						<button className="mental-play-again-btn" onClick={() => setPhase("setup")}>
							Play Again
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
