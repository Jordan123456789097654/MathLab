import { useState, useEffect, useRef, useCallback } from "react";
import "../library-math.css";

// ── Helpers ───────────────────────────────────────────────────────────────────

function randInt(lo, hi) {
	return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function makeQuestion(tables) {
	const table = tables[randInt(0, tables.length - 1)];
	const other = randInt(2, 12);
	return { a: table, b: other, answer: table * other };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function TimesTableApp({ windowId, props }) {
	// Setup
	const [selectedTables, setSelectedTables] = useState([2, 3, 4, 5]);
	const [numQ, setNumQ] = useState(10);
	const [useTimer, setUseTimer] = useState(true);
	const [timerSecs, setTimerSecs] = useState(60);

	// Game
	const [phase, setPhase]         = useState("setup"); // "setup" | "quiz" | "result"
	const [question, setQuestion]   = useState(null);
	const [answer, setAnswer]       = useState("");
	const [feedback, setFeedback]   = useState(""); // "correct" | "wrong" | ""
	const [score, setScore]         = useState(0);
	const [streak, setStreak]       = useState(0);
	const [bestStreak, setBestStreak] = useState(0);
	const [qIndex, setQIndex]       = useState(0);
	const [timeLeft, setTimeLeft]   = useState(0);
	const [wrongCount, setWrongCount] = useState(0);

	const inputRef   = useRef(null);
	const timerRef   = useRef(null);
	const feedbackRef = useRef(null);

	const tables = Array.from({ length: 11 }, (_, i) => i + 2);

	const toggleTable = (t) => {
		setSelectedTables((prev) =>
			prev.includes(t)
				? (prev.length > 1 ? prev.filter((x) => x !== t) : prev)
				: [...prev, t]
		);
	};

	const startGame = () => {
		setScore(0);
		setStreak(0);
		setBestStreak(0);
		setWrongCount(0);
		setQIndex(0);
		setFeedback("");
		setAnswer("");
		const q = makeQuestion(selectedTables);
		setQuestion(q);
		setTimeLeft(timerSecs);
		setPhase("quiz");
	};

	// Timer
	useEffect(() => {
		if (phase !== "quiz" || !useTimer) return;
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
	}, [phase, useTimer]);

	// Focus input when quiz starts or new question
	useEffect(() => {
		if (phase === "quiz" && inputRef.current) inputRef.current.focus();
	}, [phase, question]);

	const submit = useCallback(() => {
		if (!question) return;
		const val = parseInt(answer, 10);
		if (isNaN(val)) return;

		const correct = val === question.answer;
		setFeedback(correct ? "correct" : "wrong");

		// Clear feedback after 500ms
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
			setWrongCount((w) => w + 1);
		}

		const nextIndex = qIndex + 1;
		if (!useTimer && nextIndex >= numQ) {
			setPhase("result");
			return;
		}

		setQIndex(nextIndex);
		setAnswer("");
		setQuestion(makeQuestion(selectedTables));
	}, [question, answer, qIndex, numQ, useTimer, selectedTables]);

	useEffect(() => {
		return () => {
			clearInterval(timerRef.current);
			clearTimeout(feedbackRef.current);
		};
	}, []);

	const handleKeyDown = (e) => {
		if (e.key === "Enter") submit();
	};

	return (
		<div className="os-math-times">
			{phase === "setup" && (
				<div className="os-math-times-setup">
					<div>
						<div className="os-math-label" style={{ marginBottom: 6 }}>Choose tables</div>
						<div className="os-math-times-tables">
							{tables.map((t) => (
								<button
									key={t}
									className={`os-math-chip${selectedTables.includes(t) ? " os-math-active" : ""}`}
									onClick={() => toggleTable(t)}
								>
									{t}×
								</button>
							))}
						</div>
					</div>

					<div className="os-math-row">
						<label className="os-math-label" htmlFor="times-mode">Mode</label>
						<button
							id="times-mode"
							className={`os-math-chip${useTimer ? "" : " os-math-active"}`}
							onClick={() => setUseTimer(false)}
						>Fixed questions</button>
						<button
							className={`os-math-chip${useTimer ? " os-math-active" : ""}`}
							onClick={() => setUseTimer(true)}
						>Timed</button>
					</div>

					{!useTimer && (
						<div className="os-math-row">
							<label className="os-math-label" htmlFor="times-numq">Questions</label>
							<select
								id="times-numq"
								className="os-math-select"
								value={numQ}
								onChange={(e) => setNumQ(Number(e.target.value))}
							>
								{[5, 10, 15, 20, 30].map((n) => (
									<option key={n} value={n}>{n}</option>
								))}
							</select>
						</div>
					)}

					{useTimer && (
						<div className="os-math-row">
							<label className="os-math-label" htmlFor="times-secs">Seconds</label>
							<select
								id="times-secs"
								className="os-math-select"
								value={timerSecs}
								onChange={(e) => setTimerSecs(Number(e.target.value))}
							>
								{[30, 60, 90, 120].map((n) => (
									<option key={n} value={n}>{n}s</option>
								))}
							</select>
						</div>
					)}

					<button className="os-math-btn os-math-btn-primary" onClick={startGame}>
						Start
					</button>
				</div>
			)}

			{phase === "quiz" && question && (
				<>
					{useTimer && (
						<div className={`os-math-times-timer${timeLeft <= 10 ? " urgent" : ""}`}>
							{timeLeft}s
						</div>
					)}
					{!useTimer && (
						<div className="os-math-label" style={{ textAlign: "center" }}>
							Question {qIndex + 1} of {numQ}
						</div>
					)}

					<div className="os-math-times-question">
						<div className="os-math-times-q">
							{question.a} × {question.b} = ?
						</div>

						<div className="os-math-times-answer">
							<input
								ref={inputRef}
								className="os-math-times-ans-input"
								type="number"
								value={answer}
								onChange={(e) => setAnswer(e.target.value)}
								onKeyDown={handleKeyDown}
								aria-label="Your answer"
							/>
							<button className="os-math-btn os-math-btn-primary" onClick={submit}>
								Go
							</button>
						</div>

						<div className={`os-math-times-feedback ${feedback}`}>
							{feedback === "correct" ? "✓ Correct!" : feedback === "wrong" ? `✗ ${question.answer}` : ""}
						</div>
					</div>

					<div className="os-math-times-stats">
						<span>Score: {score}</span>
						<span>Streak: {streak}</span>
						<span>Best: {bestStreak}</span>
						<span>Wrong: {wrongCount}</span>
					</div>
				</>
			)}

			{phase === "result" && (
				<div className="os-math-times-result">
					<div style={{ fontSize: 18, fontWeight: 600 }}>
						{useTimer ? `Time's up!` : "Done!"}
					</div>
					<div className="os-math-times-score">{score}</div>
					<div className="os-math-label">correct answers</div>
					<div className="os-math-times-stats">
						<span>Best streak: {bestStreak}</span>
						<span>Wrong: {wrongCount}</span>
					</div>
					<button className="os-math-btn os-math-btn-primary" onClick={() => setPhase("setup")}>
						Play again
					</button>
				</div>
			)}
		</div>
	);
}
