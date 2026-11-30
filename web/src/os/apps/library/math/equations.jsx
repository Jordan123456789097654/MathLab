import { useState, useRef, useEffect, useCallback } from "react";
import "../library-math.css";

// ── Helpers ───────────────────────────────────────────────────────────────────

function rand(lo, hi) {
	return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

/**
 * Generate ax + b = c with an integer answer x.
 * Guarantees a != 0 and |x| <= 20.
 */
function makeEquation() {
	const a = rand(1, 9) * (Math.random() < 0.3 ? -1 : 1);
	const x = rand(-10, 10);
	const b = rand(-20, 20);
	const c = a * x + b;
	return { a, b, c, x };
}

function formatExpr(a, b, c) {
	const aStr = a === 1 ? "x" : a === -1 ? "-x" : `${a}x`;
	let bStr = "";
	if (b > 0) bStr = ` + ${b}`;
	else if (b < 0) bStr = ` - ${Math.abs(b)}`;
	return `${aStr}${bStr} = ${c}`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function EquationsApp({ windowId, props }) {
	const [equation, setEquation] = useState(() => makeEquation());
	const [answer, setAnswer]     = useState("");
	const [feedback, setFeedback] = useState(""); // "correct" | "wrong" | ""
	const [correct, setCorrect]   = useState(0);
	const [attempted, setAttempted] = useState(0);
	const [hintsUsed, setHintsUsed] = useState(0);
	const [hintLevel, setHintLevel] = useState(0); // 0 = no hint, 1 = step 1, 2 = step 2 (answer)
	const [wrongAnswers, setWrongAnswers] = useState([]);

	const inputRef    = useRef(null);
	const feedbackRef = useRef(null);

	useEffect(() => {
		if (inputRef.current) inputRef.current.focus();
	}, [equation]);

	const nextQuestion = useCallback(() => {
		setEquation(makeEquation());
		setAnswer("");
		setFeedback("");
		setHintLevel(0);
		setWrongAnswers([]);
	}, []);

	const submit = useCallback(() => {
		const val = parseInt(answer, 10);
		if (isNaN(val)) return;

		const { x } = equation;
		setAttempted((a) => a + 1);

		if (val === x) {
			setFeedback("correct");
			setCorrect((c) => c + 1);
			clearTimeout(feedbackRef.current);
			feedbackRef.current = setTimeout(nextQuestion, 800);
		} else {
			setFeedback("wrong");
			setWrongAnswers((prev) => [...prev, val]);
			setAnswer("");
			clearTimeout(feedbackRef.current);
			feedbackRef.current = setTimeout(() => setFeedback(""), 600);
		}
	}, [answer, equation, nextQuestion]);

	const handleKeyDown = (e) => {
		if (e.key === "Enter") submit();
	};

	const showHint = () => {
		setHintLevel((h) => Math.min(h + 1, 2));
		setHintsUsed((h) => h + 1);
	};

	useEffect(() => {
		return () => clearTimeout(feedbackRef.current);
	}, []);

	const { a, b, c, x } = equation;
	const exprStr = formatExpr(a, b, c);

	// Hint texts
	let hint1 = "";
	let hint2 = "";
	if (hintLevel >= 1) {
		// step 1: subtract b
		const rhs1 = c - b;
		if (b !== 0) {
			hint1 = `Step 1: ${exprStr.split("=")[0].trim()} — subtract ${b > 0 ? b : `(${b})`} from both sides → ${a === 1 ? "x" : a === -1 ? "-x" : `${a}x`} = ${rhs1}`;
		} else {
			hint1 = `Step 1: ${a === 1 ? "x" : a === -1 ? "-x" : `${a}x`} = ${rhs1}`;
		}
	}
	if (hintLevel >= 2) {
		hint2 = `Step 2: divide both sides by ${a} → x = ${x}`;
	}

	return (
		<div className="os-math-eq">
			<div className="os-math-eq-stats">
				<span>Correct: {correct}</span>
				<span>Attempts: {attempted}</span>
				<span>Hints used: {hintsUsed}</span>
			</div>

			<div className="os-math-eq-problem">
				<div className="os-math-eq-expr">{exprStr}</div>
				<div className="os-math-label">Find x</div>

				<div className="os-math-eq-row">
					<span style={{ fontFamily: "monospace", fontSize: 18 }}>x =</span>
					<input
						ref={inputRef}
						className="os-math-eq-input"
						type="number"
						value={answer}
						onChange={(e) => setAnswer(e.target.value)}
						onKeyDown={handleKeyDown}
						aria-label="Value of x"
					/>
					<button className="os-math-btn os-math-btn-primary" onClick={submit}>
						Check
					</button>
				</div>

				<div className={`os-math-eq-feedback ${feedback}`}>
					{feedback === "correct" ? "✓ Correct!" : feedback === "wrong" ? "✗ Try again" : ""}
				</div>

				{wrongAnswers.length > 0 && (
					<div className="os-math-label">
						Tried: {wrongAnswers.join(", ")}
					</div>
				)}

				<div className="os-math-row" style={{ justifyContent: "center" }}>
					{hintLevel < 2 && (
						<button className="os-math-btn os-math-btn-sm" onClick={showHint}>
							{hintLevel === 0 ? "Show hint" : "Show answer"}
						</button>
					)}
					<button className="os-math-btn os-math-btn-sm" onClick={nextQuestion}>
						Skip
					</button>
				</div>

				{hintLevel >= 1 && (
					<div className="os-math-eq-hint">{hint1}</div>
				)}
				{hintLevel >= 2 && (
					<div className="os-math-eq-hint">{hint2}</div>
				)}
			</div>
		</div>
	);
}
