import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import EquationBuilderModal from "../../../../components/EquationBuilderModal.jsx";
import "../library-math.css";
import "../app-css/equations.css";

// ── Storage ───────────────────────────────────────────────────────────────────

const STORAGE_KEY = "mathlabos-equations";

function loadProgress() {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return {};
		const data = JSON.parse(raw);
		return (data && typeof data === "object") ? data : {};
	} catch {
		return {};
	}
}

function saveProgress(data) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
	} catch { /* quota exceeded or private mode — ignore */ }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function rand(lo, hi) {
	return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

// ── Equation levels ───────────────────────────────────────────────────────────

const LEVELS = [
	{ id: 1, label: "One-step (÷)", desc: "ax = c" },
	{ id: 2, label: "One-step (+/−)", desc: "x ± b = c" },
	{ id: 3, label: "Two-step", desc: "ax + b = c" },
	{ id: 4, label: "Brackets", desc: "a(x + b) = c" },
];

/**
 * Returns an equation object: { type, a, b, c, x, lhsOf }
 * lhsOf(val) evaluates the LHS when x = val.
 */
function makeEquation(levelId) {
	switch (levelId) {
		case 1: {
			const a = rand(2, 9) * (Math.random() < 0.25 ? -1 : 1);
			const x = rand(-10, 10);
			const c = a * x;
			return { type: 1, a, b: 0, c, x, lhsOf: (v) => a * v };
		}
		case 2: {
			const x = rand(-10, 10);
			const b = rand(-15, 15);
			const c = x + b;
			return { type: 2, a: 1, b, c, x, lhsOf: (v) => v + b };
		}
		case 3: {
			const a = rand(2, 9) * (Math.random() < 0.25 ? -1 : 1);
			const x = rand(-10, 10);
			const b = rand(-20, 20);
			const c = a * x + b;
			return { type: 3, a, b, c, x, lhsOf: (v) => a * v + b };
		}
		case 4: {
			const a = rand(2, 6) * (Math.random() < 0.2 ? -1 : 1);
			const x = rand(-8, 8);
			const b = rand(-10, 10);
			const c = a * (x + b);
			return { type: 4, a, b, c, x, lhsOf: (v) => a * (v + b) };
		}
		default:
			return makeEquation(3);
	}
}

function formatEquation({ type, a, b, c }) {
	const aStr = a === 1 ? "x" : a === -1 ? "−x" : `${a}x`;

	if (type === 1) {
		return `${aStr} = ${c}`;
	}
	if (type === 2) {
		if (b === 0)  return `x = ${c}`;
		if (b > 0)    return `x + ${b} = ${c}`;
		return `x − ${Math.abs(b)} = ${c}`;
	}
	if (type === 3) {
		if (b === 0)  return `${aStr} = ${c}`;
		if (b > 0)    return `${aStr} + ${b} = ${c}`;
		return `${aStr} − ${Math.abs(b)} = ${c}`;
	}
	if (type === 4) {
		const inner = b === 0 ? "x" : b > 0 ? `x + ${b}` : `x − ${Math.abs(b)}`;
		const aFmt  = a === 1 ? "" : a === -1 ? "−" : `${a}`;
		return `${aFmt}(${inner}) = ${c}`;
	}
	return "?";
}

/** Returns an array of hint strings for the given equation. */
function getHints({ type, a, b, c, x }) {
	if (type === 1) {
		return [`Divide both sides by ${a}:  x = ${c} ÷ ${a} = ${x}`];
	}
	if (type === 2) {
		if (b === 0) return [`x is already isolated: x = ${x}`];
		const op    = b > 0 ? `Subtract ${b}` : `Add ${Math.abs(b)}`;
		const delta = b > 0 ? `${c} − ${b}` : `${c} + ${Math.abs(b)}`;
		return [`${op} from both sides:  x = ${delta} = ${x}`];
	}
	if (type === 3) {
		if (b === 0) {
			return [`Divide both sides by ${a}:  x = ${c} ÷ ${a} = ${x}`];
		}
		const rhs1   = c - b;
		const op1    = b > 0 ? `subtract ${b}` : `add ${Math.abs(b)}`;
		const delta1 = b > 0 ? `${c} − ${b}` : `${c} + ${Math.abs(b)}`;
		const aStr   = a === 1 ? "x" : a === -1 ? "−x" : `${a}x`;
		return [
			`Step 1: ${op1} from both sides →  ${aStr} = ${delta1} = ${rhs1}`,
			`Step 2: divide both sides by ${a}  →  x = ${rhs1} ÷ ${a} = ${x}`,
		];
	}
	if (type === 4) {
		const rhs1   = c / a;
		const inner  = b === 0 ? "x" : b > 0 ? `x + ${b}` : `x − ${Math.abs(b)}`;
		const op2    = b > 0 ? `subtract ${b}` : `add ${Math.abs(b)}`;
		const delta2 = b > 0 ? `${rhs1} − ${b}` : `${rhs1} + ${Math.abs(b)}`;
		return [
			`Step 1: divide both sides by ${a}  →  ${inner} = ${c} ÷ ${a} = ${rhs1}`,
			`Step 2: ${op2} from both sides  →  x = ${delta2} = ${x}`,
		];
	}
	return [];
}

// ── Balance scale SVG ─────────────────────────────────────────────────────────

/**
 * tilt:    −1 (left heavy) | 0 (balanced) | 1 (right heavy)
 * bouncing: true when celebrating a correct answer
 */
function BalanceScale({ tilt, bouncing }) {
	const angle = tilt * 16; // degrees rotation of the beam

	// When bouncing we do NOT set an inline transform so the CSS animation runs
	const beamStyle = bouncing
		? undefined
		: { transform: `rotate(${angle}deg)` };

	return (
		<svg
			className="eqn-scale"
			viewBox="0 0 200 100"
			xmlns="http://www.w3.org/2000/svg"
			aria-hidden="true"
		>
			{/* Fulcrum stand */}
			<polygon points="100,78 92,96 108,96" className="eqn-scale-fulcrum" />
			<rect x="84" y="95" width="32" height="3" rx="1.5" className="eqn-scale-fulcrum" />

			{/* Pivot knob */}
			<circle cx="100" cy="78" r="4" className="eqn-scale-pivot" />

			{/* Beam + pans group — rotates around the pivot */}
			<g
				className={bouncing ? "eqn-scale-bouncing" : "eqn-scale-beam-group"}
				style={beamStyle}
			>
				{/* Beam */}
				<rect x="18" y="75" width="164" height="4" rx="2" className="eqn-scale-beam" />

				{/* Left chain */}
				<line x1="30" y1="75" x2="30" y2="58" className="eqn-scale-chain" />
				{/* Right chain */}
				<line x1="170" y1="75" x2="170" y2="58" className="eqn-scale-chain" />

				{/* Left pan */}
				<ellipse cx="30" cy="56" rx="22" ry="6" className="eqn-scale-pan" />
				{/* Right pan */}
				<ellipse cx="170" cy="56" rx="22" ry="6" className="eqn-scale-pan" />
			</g>
		</svg>
	);
}

// ── Main component ────────────────────────────────────────────────────────────

export default function EquationsApp({ windowId, props }) {
	// ── Initialise from saved state ─────────────────────────────────────────
	const initSaved = useMemo(loadProgress, []);

	const [level,     setLevel]     = useState(initSaved.level     ?? 3);
	const [correct,   setCorrect]   = useState(initSaved.correct   ?? 0);
	const [attempted, setAttempted] = useState(initSaved.attempted ?? 0);
	const [hintsUsed, setHintsUsed] = useState(initSaved.hintsUsed ?? 0);
	const [streak,    setStreak]    = useState(0);

	const [equation,   setEquation]   = useState(() => makeEquation(initSaved.level ?? 3));
	const [answer,     setAnswer]     = useState("");
	const [feedback,   setFeedback]   = useState(""); // "correct" | "wrong" | ""
	const [hintIndex,  setHintIndex]  = useState(0);
	const [hintsShown, setHintsShown] = useState([]);
	const [wrongAnswers, setWrongAnswers] = useState([]);
	const [bouncing,   setBouncing]   = useState(false);
	const [builderOpen, setBuilderOpen] = useState(false);

	const inputRef        = useRef(null);
	const feedbackTimerRef = useRef(null);
	const nextTimerRef    = useRef(null);
	const bounceTimerRef  = useRef(null);

	// Save progress whenever scores change
	useEffect(() => {
		saveProgress({ correct, attempted, hintsUsed, level });
	}, [correct, attempted, hintsUsed, level]);

	// Focus input when a new question appears
	useEffect(() => {
		if (inputRef.current) inputRef.current.focus();
	}, [equation]);

	// Cleanup all timers on unmount
	useEffect(() => {
		return () => {
			clearTimeout(feedbackTimerRef.current);
			clearTimeout(nextTimerRef.current);
			clearTimeout(bounceTimerRef.current);
		};
	}, []);

	// ── Actions ─────────────────────────────────────────────────────────────

	const nextQuestion = useCallback((lvl) => {
		const usedLevel = lvl ?? level;
		setEquation(makeEquation(usedLevel));
		setAnswer("");
		setFeedback("");
		setHintIndex(0);
		setHintsShown([]);
		setWrongAnswers([]);
		setBouncing(false);
	}, [level]);

	const submit = useCallback(() => {
		const val = parseInt(answer, 10);
		if (isNaN(val)) return;

		setAttempted((a) => a + 1);

		if (val === equation.x) {
			setFeedback("correct");
			setCorrect((c) => c + 1);
			setStreak((s) => s + 1);
			setBouncing(true);

			// Stop the bounce animation after it plays, then advance
			clearTimeout(bounceTimerRef.current);
			bounceTimerRef.current = setTimeout(() => setBouncing(false), 750);

			clearTimeout(feedbackTimerRef.current);
			clearTimeout(nextTimerRef.current);
			nextTimerRef.current = setTimeout(() => nextQuestion(), 1050);
		} else {
			setFeedback("wrong");
			setStreak(0);
			setWrongAnswers((prev) => [...prev, val]);
			setAnswer("");

			clearTimeout(feedbackTimerRef.current);
			feedbackTimerRef.current = setTimeout(() => setFeedback(""), 700);
		}
	}, [answer, equation, nextQuestion]);

	const handleKeyDown = useCallback((e) => {
		if (e.key === "Enter") submit();
	}, [submit]);

	const showNextHint = useCallback(() => {
		const hints = getHints(equation);
		if (hintIndex < hints.length) {
			setHintsShown((prev) => [...prev, hints[hintIndex]]);
			setHintIndex((i) => i + 1);
			setHintsUsed((h) => h + 1);
		}
	}, [equation, hintIndex]);

	const changeLevel = useCallback((newLevel) => {
		setLevel(newLevel);
		clearTimeout(feedbackTimerRef.current);
		clearTimeout(nextTimerRef.current);
		clearTimeout(bounceTimerRef.current);
		setEquation(makeEquation(newLevel));
		setAnswer("");
		setFeedback("");
		setHintIndex(0);
		setHintsShown([]);
		setWrongAnswers([]);
		setBouncing(false);
	}, []);

	// ── Balance scale tilt computation ───────────────────────────────────────

	const scaleTilt = useMemo(() => {
		if (feedback === "correct") return 0;
		const val = parseInt(answer, 10);
		if (!answer || isNaN(val)) return 0;
		const lhs = equation.lhsOf(val);
		const rhs = equation.c;
		if (lhs < rhs) return -1; // LHS < RHS → left pan rises → beam tips right
		if (lhs > rhs) return  1; // LHS > RHS → left pan sinks → beam tips left
		return 0;
	}, [answer, equation, feedback]);

	// ── Derived display values ───────────────────────────────────────────────

	const hints       = getHints(equation);
	const hasMoreHints = hintIndex < hints.length;
	const accuracy    = attempted > 0 ? Math.round((correct / attempted) * 100) : null;

	// ── Render ───────────────────────────────────────────────────────────────

	return (
		<div className="eqn-root os-math-app">

			{/* ── Header ── */}
			<div className="os-math-header">
				<Icon name="equations" size={22} />
				<h1 className="os-math-title">Equations</h1>
				<button
					className="os-math-btn os-math-btn-sm"
					onClick={() => setBuilderOpen(true)}
					title="Open LaTeX / Scientific Equation Builder"
					style={{ marginLeft: 8 }}
				>
					∑ Equation Builder
				</button>
				<div className="eqn-header-spacer" />
				<div className="eqn-header-stats">
					{streak >= 3 && (
						<span className="eqn-streak" aria-label={`Streak: ${streak}`}>
							🔥 {streak}
						</span>
					)}
					<span className="eqn-stat">
						<span className="eqn-stat-value eqn-stat-correct">{correct}</span>
						<span className="eqn-stat-label">correct</span>
					</span>
					{accuracy !== null && (
						<span className="eqn-stat">
							<span className="eqn-stat-value">{accuracy}%</span>
							<span className="eqn-stat-label">accuracy</span>
						</span>
					)}
				</div>
			</div>

			{/* ── Level selector ── */}
			<div className="eqn-levels" role="toolbar" aria-label="Difficulty level">
				{LEVELS.map((lv) => (
					<button
						key={lv.id}
						className={`eqn-level-btn${level === lv.id ? " eqn-level-active" : ""}`}
						onClick={() => changeLevel(lv.id)}
						aria-pressed={level === lv.id}
						title={lv.desc}
					>
						{lv.label}
					</button>
				))}
			</div>

			{/* ── Main body ── */}
			<div className="os-math-body eqn-body">

				{/* Balance scale visual */}
				<BalanceScale tilt={scaleTilt} bouncing={bouncing} />

				{/* Equation card */}
				<div
					className={`eqn-equation${feedback ? ` eqn-eq-${feedback}` : ""}`}
					aria-label={`Equation: ${formatEquation(equation)}`}
				>
					{formatEquation(equation)}
				</div>

				{/* Answer input row */}
				<div className="eqn-input-row">
					<span className="eqn-x-label">x =</span>
					<input
						ref={inputRef}
						className={`eqn-answer-input${feedback === "wrong" ? " eqn-input-shake" : ""}`}
						type="number"
						inputMode="numeric"
						value={answer}
						onChange={(e) => setAnswer(e.target.value)}
						onKeyDown={handleKeyDown}
						aria-label="Your answer for x"
						placeholder="?"
						autoComplete="off"
					/>
					<button
						className="os-math-btn os-math-btn-primary eqn-check-btn"
						onClick={submit}
						disabled={answer === ""}
					>
						Check
					</button>
				</div>

				{/* Feedback message */}
				<div
					className={`eqn-feedback${feedback ? ` eqn-fb-${feedback}` : ""}`}
					aria-live="polite"
					aria-atomic="true"
				>
					{feedback === "correct"
						? "Correct!"
						: feedback === "wrong"
						? wrongAnswers.length >= 2
							? "Not quite — try the hint"
							: "Not quite — try again"
						: ""}
				</div>

				{/* Previous wrong guesses */}
				{wrongAnswers.length > 0 && (
					<div className="eqn-tried" aria-label="Values already tried">
						<span>Tried:</span>
						{wrongAnswers.map((v, i) => (
							<span key={i} className="eqn-tried-val">{v}</span>
						))}
					</div>
				)}

				{/* Skip / hint controls */}
				<div className="eqn-controls">
					{hasMoreHints && (
						<button
							className="os-math-btn os-math-btn-sm eqn-hint-btn"
							onClick={showNextHint}
						>
							{hintIndex === 0
								? "Show hint"
								: hints.length > 1
								? `Next step (${hintIndex + 1}/${hints.length})`
								: "Show answer"}
						</button>
					)}
					<button className="os-math-btn os-math-btn-sm" onClick={() => nextQuestion()}>
						Skip
					</button>
				</div>

				{/* Revealed hint steps */}
				{hintsShown.length > 0 && (
					<div className="eqn-hints" aria-label="Hints">
						{hintsShown.map((text, i) => (
							<div key={i} className="eqn-hint-step">
								<span className="eqn-hint-num" aria-hidden="true">{i + 1}</span>
								<span className="eqn-hint-text">{text}</span>
							</div>
						))}
					</div>
				)}

			</div>
			{builderOpen && (
				<EquationBuilderModal
					isOpen={builderOpen}
					onClose={() => setBuilderOpen(false)}
					initialLatex={formatEquation(equation)}
				/>
			)}
		</div>
	);
}
