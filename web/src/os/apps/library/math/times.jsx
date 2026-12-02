import { useState, useEffect, useRef, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/times.css";

// ── LocalStorage ──────────────────────────────────────────────────────────────

const STORAGE_KEY = "mathlabos-times";

function loadStats() {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { mastery: {}, bestScore: 0, bestStreak: 0 };
		const parsed = JSON.parse(raw);
		return {
			mastery:     (parsed && typeof parsed.mastery === "object") ? parsed.mastery : {},
			bestScore:   (parsed && typeof parsed.bestScore === "number") ? parsed.bestScore : 0,
			bestStreak:  (parsed && typeof parsed.bestStreak === "number") ? parsed.bestStreak : 0,
		};
	} catch {
		return { mastery: {}, bestScore: 0, bestStreak: 0 };
	}
}

function saveStats(stats) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(stats)); } catch {}
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function randInt(lo, hi) {
	return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function makeQuestion(tables) {
	const table = tables[randInt(0, tables.length - 1)];
	const other = randInt(2, 12);
	return { a: table, b: other, answer: table * other };
}

const ALL_TABLES = Array.from({ length: 11 }, (_, i) => i + 2); // 2..12

// ── Component ─────────────────────────────────────────────────────────────────

export default function TimesTableApp({ windowId, props }) {
	// Persisted stats
	const [stats, setStats] = useState(loadStats);

	// Setup
	const [selectedTables, setSelectedTables] = useState([2, 3, 4, 5, 6]);
	const [numQ,      setNumQ]      = useState(10);
	const [useTimer,  setUseTimer]  = useState(false);
	const [timerSecs, setTimerSecs] = useState(60);

	// Game
	const [phase,        setPhase]        = useState("setup"); // "setup" | "quiz" | "result"
	const [question,     setQuestion]     = useState(null);
	const [answer,       setAnswer]       = useState("");
	const [feedback,     setFeedback]     = useState(""); // "" | "correct" | "wrong"
	const [score,        setScore]        = useState(0);
	const [streak,       setStreak]       = useState(0);
	const [bestStreak,   setBestStreak]   = useState(0);
	const [qIndex,       setQIndex]       = useState(0);
	const [timeLeft,     setTimeLeft]     = useState(0);
	const [wrongCount,   setWrongCount]   = useState(0);
	const [roundMastery, setRoundMastery] = useState({});  // { table: { correct, seen } }

	// Refs — mirrors of state for use inside effects/timer callbacks
	const scoreRef        = useRef(0);
	const bestStreakRef   = useRef(0);
	const roundMasteryRef = useRef({});

	useEffect(() => { scoreRef.current = score; },              [score]);
	useEffect(() => { bestStreakRef.current = bestStreak; },    [bestStreak]);
	useEffect(() => { roundMasteryRef.current = roundMastery; },[roundMastery]);

	const inputRef    = useRef(null);
	const timerRef    = useRef(null);
	const feedbackRef = useRef(null);
	// Store a unique key per question to force re-animation
	const questionKey = useRef(0);

	// ── Setup helpers ──────────────────────────────────────────────────────────

	const toggleTable = (t) => {
		setSelectedTables(prev =>
			prev.includes(t)
				? (prev.length > 1 ? prev.filter(x => x !== t) : prev)
				: [...prev, t]
		);
	};

	const selectPreset = (preset) => {
		if (preset === "all")  setSelectedTables([...ALL_TABLES]);
		if (preset === "low")  setSelectedTables([2, 3, 4, 5, 6]);
		if (preset === "high") setSelectedTables([7, 8, 9, 10, 11, 12]);
	};

	// ── Game lifecycle ─────────────────────────────────────────────────────────

	const startGame = useCallback(() => {
		clearInterval(timerRef.current);
		clearTimeout(feedbackRef.current);
		setScore(0);
		setStreak(0);
		setBestStreak(0);
		setWrongCount(0);
		setQIndex(0);
		setFeedback("");
		setAnswer("");
		setRoundMastery({});
		scoreRef.current = 0;
		bestStreakRef.current = 0;
		roundMasteryRef.current = {};
		questionKey.current = 0;
		setQuestion(makeQuestion(selectedTables));
		setTimeLeft(timerSecs);
		setPhase("quiz");
	}, [selectedTables, timerSecs]);

	// Save stats once per round when phase → "result"
	useEffect(() => {
		if (phase !== "result") return;
		const finalScore      = scoreRef.current;
		const finalBestStreak = bestStreakRef.current;
		const finalMastery    = roundMasteryRef.current;

		setStats(prev => {
			const newMastery = { ...prev.mastery };
			Object.entries(finalMastery).forEach(([table, { correct, seen }]) => {
				const existing = newMastery[table] || { correct: 0, seen: 0 };
				newMastery[table] = {
					correct: existing.correct + correct,
					seen:    existing.seen + seen,
				};
			});
			const updated = {
				mastery:    newMastery,
				bestScore:  Math.max(prev.bestScore || 0, finalScore),
				bestStreak: Math.max(prev.bestStreak || 0, finalBestStreak),
			};
			saveStats(updated);
			return updated;
		});
	}, [phase]);

	// ── Timer ──────────────────────────────────────────────────────────────────

	useEffect(() => {
		if (phase !== "quiz" || !useTimer) return;
		timerRef.current = setInterval(() => {
			setTimeLeft(t => {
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

	// ── Focus input when quiz starts or new question appears ───────────────────

	useEffect(() => {
		if (phase === "quiz" && inputRef.current) inputRef.current.focus();
	}, [phase, question]);

	// ── Submit answer ──────────────────────────────────────────────────────────

	const submit = useCallback(() => {
		if (!question) return;
		const val = parseInt(answer, 10);
		if (isNaN(val) || answer.trim() === "") return;

		const correct = val === question.answer;
		setFeedback(correct ? "correct" : "wrong");
		questionKey.current += 1;

		clearTimeout(feedbackRef.current);
		feedbackRef.current = setTimeout(() => setFeedback(""), 700);

		// Update per-table mastery for this round
		setRoundMastery(prev => {
			const key = String(question.a);
			const cur = prev[key] || { correct: 0, seen: 0 };
			return {
				...prev,
				[key]: { correct: cur.correct + (correct ? 1 : 0), seen: cur.seen + 1 },
			};
		});

		if (correct) {
			setScore(s => {
				const next = s + 1;
				scoreRef.current = next;
				return next;
			});
			setStreak(s => {
				const next = s + 1;
				setBestStreak(b => {
					const best = Math.max(b, next);
					bestStreakRef.current = best;
					return best;
				});
				return next;
			});
		} else {
			setStreak(0);
			setWrongCount(w => w + 1);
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

	// ── Keyboard handler ───────────────────────────────────────────────────────

	const handleKeyDown = (e) => {
		if (e.key === "Enter") submit();
	};

	// ── Cleanup ────────────────────────────────────────────────────────────────

	useEffect(() => {
		return () => {
			clearInterval(timerRef.current);
			clearTimeout(feedbackRef.current);
		};
	}, []);

	// ── Derived display values ─────────────────────────────────────────────────

	const timerPct    = useTimer ? (timeLeft / timerSecs) * 100 : 100;
	const timerUrgent = useTimer && timeLeft <= 10;

	const masteryPct = (table) => {
		const m = stats.mastery[String(table)];
		if (!m || m.seen === 0) return null;
		return Math.round((m.correct / m.seen) * 100);
	};

	// ── Render ─────────────────────────────────────────────────────────────────

	return (
		<div className="times-root">

			{/* ── Header ── */}
			<div className="times-header">
				<Icon name="times" size={22} />
				<span className="times-header-title">Times Tables</span>
				{phase === "quiz" && useTimer && (
					<div className={`times-timer-badge${timerUrgent ? " urgent" : ""}`}>
						{timeLeft}s
					</div>
				)}
				{phase === "quiz" && !useTimer && (
					<div className="times-progress-badge">{qIndex + 1}/{numQ}</div>
				)}
			</div>

			{/* ── Setup phase ── */}
			{phase === "setup" && (
				<div className="times-body">
					<div className="times-setup">

						<section className="times-section">
							<div className="times-section-label">Tables to practise</div>
							<div className="times-presets">
								<button className="times-preset-btn" onClick={() => selectPreset("low")}>2–6</button>
								<button className="times-preset-btn" onClick={() => selectPreset("high")}>7–12</button>
								<button className="times-preset-btn" onClick={() => selectPreset("all")}>All</button>
							</div>
							<div className="times-chips">
								{ALL_TABLES.map(t => (
									<button
										key={t}
										className={`times-chip${selectedTables.includes(t) ? " active" : ""}`}
										onClick={() => toggleTable(t)}
										aria-pressed={selectedTables.includes(t)}
									>
										{t}×
									</button>
								))}
							</div>
						</section>

						<section className="times-section">
							<div className="times-section-label">Mode</div>
							<div className="times-mode-toggle">
								<button
									className={`times-mode-btn${!useTimer ? " active" : ""}`}
									onClick={() => setUseTimer(false)}
								>
									Fixed questions
								</button>
								<button
									className={`times-mode-btn${useTimer ? " active" : ""}`}
									onClick={() => setUseTimer(true)}
								>
									Timed race
								</button>
							</div>
						</section>

						{!useTimer && (
							<section className="times-section">
								<div className="times-section-label">Questions per round</div>
								<div className="times-chips">
									{[5, 10, 15, 20, 30].map(n => (
										<button
											key={n}
											className={`times-chip${numQ === n ? " active" : ""}`}
											onClick={() => setNumQ(n)}
										>
											{n}
										</button>
									))}
								</div>
							</section>
						)}

						{useTimer && (
							<section className="times-section">
								<div className="times-section-label">Time limit</div>
								<div className="times-chips">
									{[30, 60, 90, 120].map(n => (
										<button
											key={n}
											className={`times-chip${timerSecs === n ? " active" : ""}`}
											onClick={() => setTimerSecs(n)}
										>
											{n}s
										</button>
									))}
								</div>
							</section>
						)}

						<button className="times-start-btn" onClick={startGame}>
							Start
						</button>

						{/* Per-table mastery overview */}
						{Object.keys(stats.mastery).length > 0 && (
							<section className="times-section">
								<div className="times-section-label">Your mastery</div>
								<div className="times-mastery-grid">
									{ALL_TABLES.map(t => {
										const pct = masteryPct(t);
										return (
											<div key={t} className="times-mastery-item">
												<div className="times-mastery-label">{t}×</div>
												<div className="times-mastery-bar-bg">
													<div
														className={`times-mastery-bar${pct === null ? "" : pct >= 80 ? " great" : pct >= 50 ? " ok" : ""}`}
														style={{ width: pct !== null ? `${pct}%` : "0%" }}
													/>
												</div>
												<div className="times-mastery-pct">{pct !== null ? `${pct}%` : "—"}</div>
											</div>
										);
									})}
								</div>
								{(stats.bestScore > 0 || stats.bestStreak > 0) && (
									<div className="times-alltime">
										{stats.bestScore  > 0 && <span>Best score: <strong>{stats.bestScore}</strong></span>}
										{stats.bestStreak > 0 && <span>Best streak: <strong>{stats.bestStreak}</strong></span>}
									</div>
								)}
							</section>
						)}

					</div>
				</div>
			)}

			{/* ── Quiz phase ── */}
			{phase === "quiz" && question && (
				<div className="times-body">
					<div className="times-quiz">

						{/* Timer bar */}
						{useTimer && (
							<div className="times-timer-track">
								<div
									className={`times-timer-fill${timerUrgent ? " urgent" : ""}`}
									style={{ width: `${timerPct}%` }}
								/>
							</div>
						)}

						{/* Progress dots */}
						{!useTimer && (
							<div className="times-progress-dots" aria-hidden="true">
								{Array.from({ length: Math.min(numQ, 30) }, (_, i) => (
									<div
										key={i}
										className={`times-dot${i < qIndex ? " done" : i === qIndex ? " current" : ""}`}
									/>
								))}
							</div>
						)}

						{/* Question + input */}
						<div className="times-quiz-center">
							<div
								key={questionKey.current}
								className={`times-question${feedback ? ` fb-${feedback}` : ""}`}
								aria-live="polite"
								aria-atomic="true"
							>
								{question.a} × {question.b} = ?
							</div>

							<div className="times-answer-row">
								<input
									ref={inputRef}
									className="times-ans-input"
									type="number"
									inputMode="numeric"
									value={answer}
									onChange={e => setAnswer(e.target.value)}
									onKeyDown={handleKeyDown}
									aria-label="Your answer"
									min="0"
									max="999"
									autoComplete="off"
								/>
								<button className="times-go-btn" onClick={submit}>Go</button>
							</div>

							<div
								key={`fb-${questionKey.current}`}
								className={`times-feedback${feedback ? ` ${feedback}` : ""}`}
								aria-live="polite"
								aria-atomic="true"
							>
								{feedback === "correct" && "✓ Correct!"}
								{feedback === "wrong"   && `✗ The answer is ${question.answer}`}
							</div>
						</div>

						{/* Stats strip */}
						<div className="times-stats-row">
							<div className="times-stat">
								<span className="times-stat-val">{score}</span>
								<span className="times-stat-lbl">Score</span>
							</div>
							<div className="times-stat">
								<span className={`times-stat-val${streak >= 5 ? " streak-high" : streak >= 3 ? " streak-mid" : ""}`}>
									{streak}
								</span>
								<span className="times-stat-lbl">Streak</span>
							</div>
							<div className="times-stat">
								<span className="times-stat-val">{bestStreak}</span>
								<span className="times-stat-lbl">Best</span>
							</div>
							<div className="times-stat">
								<span className="times-stat-val wrong-val">{wrongCount}</span>
								<span className="times-stat-lbl">Wrong</span>
							</div>
						</div>

					</div>
				</div>
			)}

			{/* ── Result phase ── */}
			{phase === "result" && (
				<div className="times-body">
					<div className="times-result">
						<div className="times-result-heading">
							{useTimer
								? "Time's up!"
								: score === numQ
									? "Perfect score!"
									: "Round done!"}
						</div>

						<div className="times-result-score">{score}</div>
						<div className="times-result-subtext">
							{useTimer ? "correct answers" : `out of ${numQ}`}
						</div>

						<div className="times-result-badges">
							<div className="times-badge">
								<span className="times-badge-val">{bestStreak}</span>
								<span className="times-badge-lbl">Best streak</span>
							</div>
							<div className="times-badge">
								<span className="times-badge-val">{wrongCount}</span>
								<span className="times-badge-lbl">Wrong</span>
							</div>
							{!useTimer && numQ > 0 && (
								<div className="times-badge">
									<span className="times-badge-val">{Math.round((score / numQ) * 100)}%</span>
									<span className="times-badge-lbl">Accuracy</span>
								</div>
							)}
						</div>

						{/* Per-table breakdown for this round */}
						{Object.keys(roundMastery).length > 0 && (
							<div className="times-result-breakdown">
								<div className="times-section-label" style={{ marginBottom: 8 }}>This round</div>
								<div className="times-mastery-grid">
									{Object.keys(roundMastery)
										.map(Number)
										.sort((a, b) => a - b)
										.map(t => {
											const { correct, seen } = roundMastery[String(t)];
											const pct = Math.round((correct / seen) * 100);
											return (
												<div key={t} className="times-mastery-item">
													<div className="times-mastery-label">{t}×</div>
													<div className="times-mastery-bar-bg">
														<div
															className={`times-mastery-bar${pct >= 80 ? " great" : pct >= 50 ? " ok" : ""}`}
															style={{ width: `${pct}%` }}
														/>
													</div>
													<div className="times-mastery-pct">{pct}%</div>
												</div>
											);
										})}
								</div>
							</div>
						)}

						<div className="times-result-actions">
							<button className="times-start-btn" onClick={startGame}>Play again</button>
							<button className="times-secondary-btn" onClick={() => setPhase("setup")}>Settings</button>
						</div>
					</div>
				</div>
			)}

		</div>
	);
}
