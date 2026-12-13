import { useState, useCallback } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import { evaluate, convertUnit, UNIT_GROUPS } from "./expression.js";
import "./calc-clock.css";

// ── Constants ────────────────────────────────────────────────────────────────

const MAX_HISTORY = 50;

const KEYPAD = [
	{ label: "C",   val: "C",          cls: "os-calc-btn-clear" },
	{ label: "(",   val: "(" },
	{ label: ")",   val: ")" },
	{ label: <Icon name="backspace" size={16} />, val: "BACKSPACE" },
	{ label: "7",   val: "7" },
	{ label: "8",   val: "8" },
	{ label: "9",   val: "9" },
	{ label: "÷",   val: "/",          cls: "os-calc-btn-op" },
	{ label: "4",   val: "4" },
	{ label: "5",   val: "5" },
	{ label: "6",   val: "6" },
	{ label: "×",   val: "*",          cls: "os-calc-btn-op" },
	{ label: "1",   val: "1" },
	{ label: "2",   val: "2" },
	{ label: "3",   val: "3" },
	{ label: "−",   val: "-",          cls: "os-calc-btn-op" },
	{ label: "0",   val: "0" },
	{ label: ".",   val: "." },
	{ label: "=",   val: "=",          cls: "os-calc-btn-eq" },
	{ label: "+",   val: "+",          cls: "os-calc-btn-op" },
];

const SCI_BUTTONS = [
	{ label: "sin",  val: "sin("  },
	{ label: "cos",  val: "cos("  },
	{ label: "tan",  val: "tan("  },
	{ label: "asin", val: "asin(" },
	{ label: "acos", val: "acos(" },
	{ label: "atan", val: "atan(" },
	{ label: "log",  val: "log("  },
	{ label: "ln",   val: "ln("   },
	{ label: "√",    val: "sqrt(" },
	{ label: "abs",  val: "abs("  },
	{ label: "π",    val: "pi"    },
	{ label: "e",    val: "e"     },
	{ label: "xʸ",   val: "^"     },
	{ label: "(",    val: "("     },
	{ label: ")",    val: ")"     },
];

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtResult(n) {
	// Use toPrecision to avoid runaway decimals, then trim trailing zeros
	if (Number.isInteger(n)) return String(n);
	const s = parseFloat(n.toPrecision(12)).toString();
	return s;
}

// ── Main component ────────────────────────────────────────────────────────────

export default function CalculatorApp({ windowId, props }) {
	const [tab, setTab]             = useState("calc");   // "calc" | "convert" | "history"
	const [scientific, setScientific] = useState(false);
	const [expression, setExpression] = useState("");
	const [display, setDisplay]     = useState("0");
	const [isResult, setIsResult]   = useState(false);
	const [isError, setIsError]     = useState(false);
	const [history, setHistory]     = useState([]);

	// Unit converter state
	const [cvDomain, setCvDomain] = useState("length");
	const [cvFrom,   setCvFrom]   = useState("m");
	const [cvTo,     setCvTo]     = useState("km");
	const [cvValue,  setCvValue]  = useState("1");

	// ── Key handler ──────────────────────────────────────────────────────────

	const handleKey = useCallback((val) => {
		if (val === "C") {
			setExpression("");
			setDisplay("0");
			setIsResult(false);
			setIsError(false);
			return;
		}

		if (val === "BACKSPACE") {
			if (isResult || isError) {
				setExpression("");
				setDisplay("0");
				setIsResult(false);
				setIsError(false);
			} else {
				setExpression((e) => {
					const next = e.slice(0, -1);
					setDisplay(next || "0");
					return next;
				});
			}
			return;
		}

		if (val === "=") {
			const expr = expression.trim();
			if (!expr) return;
			try {
				const result = evaluate(expr);
				const resultStr = fmtResult(result);
				setHistory((h) => [{ expr, result: resultStr }, ...h].slice(0, MAX_HISTORY));
				setDisplay(resultStr);
				setExpression(resultStr);
				setIsResult(true);
				setIsError(false);
			} catch (err) {
				setDisplay(err.message ?? "Error");
				setIsResult(false);
				setIsError(true);
			}
			return;
		}

		// After a completed result, pressing an operator continues the expression;
		// pressing anything else starts fresh.
		const wasResult = isResult;
		const wasError  = isError;
		setIsResult(false);
		setIsError(false);

		if (wasResult && /^[+\-*/^]$/.test(val)) {
			// continue: append operator to result
			const next = expression + val;
			setExpression(next);
			setDisplay(next);
		} else if (wasResult || wasError) {
			// start fresh
			setExpression(val);
			setDisplay(val || "0");
		} else {
			const next = expression + val;
			setExpression(next);
			setDisplay(next || "0");
		}
	}, [expression, isResult, isError]);

	// ── Recall history entry ─────────────────────────────────────────────────

	const recallHistory = useCallback((item) => {
		setExpression(item.result);
		setDisplay(item.result);
		setIsResult(true);
		setIsError(false);
		setTab("calc");
	}, []);

	// ── Unit converter helpers ───────────────────────────────────────────────

	const handleDomainChange = (d) => {
		const units = UNIT_GROUPS[d] || [];
		setCvDomain(d);
		setCvFrom(units[0] || "");
		setCvTo(units[1] || "");
	};

	let cvResult = "";
	try {
		const v = parseFloat(cvValue);
		if (!isNaN(v) && cvFrom && cvTo) {
			const r = convertUnit(v, cvFrom, cvTo);
			cvResult = parseFloat(r.toPrecision(10)).toString();
		}
	} catch { /* invalid combination while switching */ }

	// ── Render ───────────────────────────────────────────────────────────────

	return (
		<div className="os-calc">

			{/* Tab bar */}
			<div className="os-calc-tabs">
				{[
					{ id: "calc",    label: "Calculator" },
					{ id: "convert", label: "Convert" },
					{ id: "history", label: "History" },
				].map((t) => (
					<button
						key={t.id}
						className={`os-calc-tab${tab === t.id ? " os-active" : ""}`}
						onClick={() => setTab(t.id)}
					>
						{t.label}
					</button>
				))}
			</div>

			{/* ── Calculator panel ── */}
			{tab === "calc" && (
				<>
					{/* Display */}
					<div className="os-calc-display">
						<div className="os-calc-expr">{expression || " "}</div>
						<div className={`os-calc-result${isError ? " os-calc-error" : ""}`}>
							{display}
						</div>
					</div>

					{/* Body: sci toggle + optional sci panel + keypad */}
					<div className="os-calc-body">
						<div className="os-calc-sci-toggle-row">
							<button
								className="os-calc-sci-toggle"
								onClick={() => setScientific((s) => !s)}
							>
								{scientific ? "Basic" : "Scientific"}
							</button>
						</div>

						{scientific && (
							<div className="os-calc-sci-panel">
								{SCI_BUTTONS.map((btn) => (
									<button
										key={btn.label}
										className="os-calc-btn os-calc-btn-sci"
										onClick={() => handleKey(btn.val)}
									>
										{btn.label}
									</button>
								))}
							</div>
						)}

						<div className="os-calc-keypad">
							{KEYPAD.map((btn) => (
								<button
									key={btn.val}
									className={`os-calc-btn${btn.cls ? ` ${btn.cls}` : ""}`}
									onClick={() => handleKey(btn.val)}
								>
									{btn.label}
								</button>
							))}
						</div>
					</div>
				</>
			)}

			{/* ── Unit converter panel ── */}
			{tab === "convert" && (
				<div className="os-calc-convert">
					<div>
						<span className="os-calc-convert-label">Category</span>
						<select
							value={cvDomain}
							onChange={(e) => handleDomainChange(e.target.value)}
						>
							<option value="length">Length</option>
							<option value="weight">Weight</option>
							<option value="temperature">Temperature</option>
						</select>
					</div>

					<div>
						<span className="os-calc-convert-label">Value</span>
						<input
							type="number"
							value={cvValue}
							onChange={(e) => setCvValue(e.target.value)}
						/>
					</div>

					<div className="os-calc-convert-pair">
						<div>
							<span className="os-calc-convert-label">From</span>
							<select value={cvFrom} onChange={(e) => setCvFrom(e.target.value)}>
								{(UNIT_GROUPS[cvDomain] || []).map((u) => (
									<option key={u} value={u}>{u}</option>
								))}
							</select>
						</div>
						<div>
							<span className="os-calc-convert-label">To</span>
							<select value={cvTo} onChange={(e) => setCvTo(e.target.value)}>
								{(UNIT_GROUPS[cvDomain] || []).map((u) => (
									<option key={u} value={u}>{u}</option>
								))}
							</select>
						</div>
					</div>

					{cvResult !== "" && (
						<div className="os-calc-convert-result">
							{cvValue}&thinsp;{cvFrom}&ensp;=&ensp;{cvResult}&thinsp;{cvTo}
						</div>
					)}
				</div>
			)}

			{/* ── History panel ── */}
			{tab === "history" && (
				<div className="os-calc-history">
					{history.length === 0 ? (
						<p className="os-calc-history-empty">No history yet. Try a calculation first.</p>
					) : (
						history.map((item, i) => (
							<div
								key={i}
								className="os-calc-history-item"
								onClick={() => recallHistory(item)}
								title="Tap to recall result"
							>
								<div className="os-calc-history-expr">{item.expr}</div>
								<div className="os-calc-history-result">= {item.result}</div>
							</div>
						))
					)}
				</div>
			)}
		</div>
	);
}
