import { useState, useEffect, useRef, useCallback } from "react";
import "../library-math.css";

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

const MODES = ["addition", "subtraction", "multiplication", "squares"];
const DIFFS = ["easy", "medium", "hard"];

function makeQuestion(mode, diff) {
	const ranges = {
		easy:   [1, 12],
		medium: [1, 25],
		hard:   [1, 50],
	};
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
	// squares
	const sqHi = diff === "easy" ? 10 : diff === "medium" ? 15 : 20;
	const n = rand(2, sqHi);
	return { text: `${n}²`, answer: n * n };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function MentalApp({ windowId, props }) {
	const [selectedModes, setSelectedModes] = useState(["addition", "subtraction"]);
	const [diff, setDiff] = useState("easy");

	const [phase, setPhase]       = useState("setup"); // "setup" | "round" | "result"
	const [question, setQuestion] = useState(null);
	const [answer, setAnswer]     = useState("");
	const [feedback, setFeedback] = useState(""); // "correct" | "wrong" | ""
	const [score, setScore]       = useState(0);
	const [streak, setStreak]     = useState(0);
	const [bestStreak, setBestStreak] = useState(0);
	const [timeLeft, setTimeLeft] = useState(60);
	const [bestScores, setBestScores] = useState(loadBest);

	const inputRef    = useRef(null);
	const timerRef    = useRef(null);
	const feedbackRef = useRef(null);

	const toggleMode = (m) => {
		setSelectedModes((prev) =>
			prev.includes(m)
				? (prev.length > 1 ? prev.filter((x) => x !== m) : prev)
				: [...prev, m]
		);
	};

	const pickQuestion = useCallback(() => {
		const mode = selectedModes[Math.floor(Math.random() * selectedModes.length)];
		return makeQuestion(mode, diff);
	}, [selectedModes, diff]);

	const startRound = () => {
		setScore(0);
		setStreak(0);
		setBestStreak(0);
		setFeedback("");
		setAnswer("");
		setTimeLeft(60);
		setQuestion(pickQuestion());
		setPhase("round");
	};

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

	useEffect(() => {
		if (phase === "round" && inputRef.current) inputRef.current.focus();
	}, [phase, question]);

	const submit = useCallback(() => {
		if (!question) return;
		const val = parseInt(answer, 10);
		if (isNaN(val)) return;

		const correct = val === question.answer;
		setFeedback(correct ? "correct" : "wrong");
		clearTimeout(feedbackRef.current);
		feedbackRef.current = setTimeout(() => setFeedback(""), 500);

		if (correct) {
			setScore((s) => s + 1);
			setStreak((s) => { const next = s + 1; setBestStreak((b) => Math.max(b, next)); return next; });
		} else {
			setStreak(0);
		}

		setAnswer("");
		setQuestion(pickQuestion());
	}, [question, answer, pickQuestion]);

	// Save best score on result
	useEffect(() => {
		if (phase !== "result") return;
		setBestScores((prev) => {
			const key = `${diff}-${selectedModes.sort().join(",")}`;
			if ((prev[key] || 0) >= score) return prev;
			const next = { ...prev, [key]: score };
			saveBest(next);
			return next;
		});
	}, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

	useEffect(() => {
		return () => {
			clearInterval(timerRef.current);
			clearTimeout(feedbackRef.current);
		};
	}, []);

	const handleKeyDown = (e) => {
		if (e.key === "Enter") submit();
	};

	const bestKey = `${diff}-${[...selectedModes].sort().join(",")}`;
	const bestForConfig = bestScores[bestKey] || 0;

	return (
		<div className="os-math-mental">
			{phase === "setup" && (
				<div className="os-math-mental-setup">
					<div>
						<div className="os-math-label" style={{ marginBottom: 6 }}>Operations</div>
						<div className="os-math-row" style={{ gap: 6 }}>
							{MODES.map((m) => (
								<button
									key={m}
									className={`os-math-chip${selectedModes.includes(m) ? " os-math-active" : ""}`}
									onClick={() => toggleMode(m)}
								>
									{m.charAt(0).toUpperCase() + m.slice(1)}
								</button>
							))}
						</div>
					</div>

					<div>
						<div className="os-math-label" style={{ marginBottom: 6 }}>Difficulty</div>
						<div className="os-math-row" style={{ gap: 6 }}>
							{DIFFS.map((d) => (
								<button
									key={d}
									className={`os-math-chip${diff === d ? " os-math-active" : ""}`}
									onClick={() => setDiff(d)}
								>
									{d.charAt(0).toUpperCase() + d.slice(1)}
								</button>
							))}
						</div>
					</div>

					{bestForConfig > 0 && (
						<div className="os-math-label">
							Best score for this config: {bestForConfig}
						</div>
					)}

					<button className="os-math-btn os-math-btn-primary" onClick={startRound}>
						Start 60s round
					</button>
				</div>
			)}

			{phase === "round" && question && (
				<>
					<div className={`os-math-mental-timer${timeLeft <= 10 ? " urgent" : ""}`}>
						{timeLeft}s
					</div>

					<div className="os-math-mental-round">
						<div className="os-math-mental-q">{question.text}</div>

						<input
							ref={inputRef}
							className="os-math-mental-ans-input"
							type="number"
							value={answer}
							onChange={(e) => setAnswer(e.target.value)}
							onKeyDown={handleKeyDown}
							aria-label="Your answer"
						/>

						<button className="os-math-btn os-math-btn-primary" onClick={submit}>
							Submit
						</button>

						<div className={`os-math-mental-feedback ${feedback}`}>
							{feedback === "correct" ? "✓" : feedback === "wrong" ? `✗ ${question.answer}` : ""}
						</div>
					</div>

					<div className="os-math-mental-stats">
						<span>Score: {score}</span>
						<span>Streak: {streak}</span>
						<span>Best streak: {bestStreak}</span>
					</div>
				</>
			)}

			{phase === "result" && (
				<div className="os-math-mental-result">
					<div style={{ fontSize: 18, fontWeight: 600 }}>Time is up!</div>
					<div className="os-math-mental-score">{score}</div>
					<div className="os-math-label">correct in 60 seconds</div>
					{score > bestForConfig - (score > 0 ? 1 : 0) && score > 0 && (
						<div style={{ color: "#fdd663", fontWeight: 600 }}>New best!</div>
					)}
					<div className="os-math-mental-best">
						Best for this config: {bestForConfig}
					</div>
					<div className="os-math-mental-stats">
						<span>Best streak: {bestStreak}</span>
					</div>
					<button className="os-math-btn os-math-btn-primary" onClick={() => setPhase("setup")}>
						Play again
					</button>
				</div>
			)}
		</div>
	);
}
