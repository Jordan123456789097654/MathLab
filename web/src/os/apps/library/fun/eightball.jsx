import { useState, useRef, useEffect, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/eightball.css";

const ANSWERS = [
	"It is certain.",
	"It is decidedly so.",
	"Without a doubt.",
	"Yes, definitely.",
	"You may rely on it.",
	"As I see it, yes.",
	"Most likely.",
	"Outlook good.",
	"Yes.",
	"Signs point to yes.",
	"Reply hazy, try again.",
	"Ask again later.",
	"Better not tell you now.",
	"Cannot predict now.",
	"Concentrate and ask again.",
	"Don't count on it.",
	"My reply is no.",
	"My sources say no.",
	"Outlook not so good.",
	"Very doubtful.",
];

const POSITIVE_COUNT = 10;
const NEUTRAL_COUNT  = 5;

function getTone(answer) {
	const idx = ANSWERS.indexOf(answer);
	if (idx < 0) return "neutral";
	if (idx < POSITIVE_COUNT) return "positive";
	if (idx < POSITIVE_COUNT + NEUTRAL_COUNT) return "neutral";
	return "negative";
}

function hashAnswer(text) {
	let h = 0;
	for (let i = 0; i < text.length; i++) {
		h = (h * 31 + text.charCodeAt(i)) >>> 0;
	}
	return ANSWERS[h % ANSWERS.length];
}

const STORAGE_KEY = "mathlabos-eightball-history";

function loadHistory() {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		if (Array.isArray(parsed)) return parsed;
	} catch (_) {}
	return [];
}

function saveHistory(list) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
	} catch (_) {}
}

export default function EightBallApp({ windowId, props }) {
	const [question, setQuestion]     = useState("");
	const [answer, setAnswer]         = useState(null);
	const [shaking, setShaking]       = useState(false);
	const [revealKey, setRevealKey]   = useState(0);
	const [history, setHistory]       = useState(() => loadHistory());
	const timerRef                    = useRef(null);
	const inputRef                    = useRef(null);

	const prefersReduced = useRef(
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);

	// Persist history whenever it changes
	useEffect(() => {
		saveHistory(history);
	}, [history]);

	const ask = useCallback(() => {
		const q = question.trim();
		if (!q || shaking) return;

		const result = hashAnswer(q + Date.now());

		setAnswer(null);

		if (prefersReduced.current) {
			setAnswer(result);
			setRevealKey(k => k + 1);
			setHistory(prev => [{ q, a: result, tone: getTone(result) }, ...prev].slice(0, 50));
		} else {
			setShaking(true);
			clearTimeout(timerRef.current);
			timerRef.current = setTimeout(() => {
				setShaking(false);
				setAnswer(result);
				setRevealKey(k => k + 1);
				setHistory(prev => [{ q, a: result, tone: getTone(result) }, ...prev].slice(0, 50));
			}, 680);
		}
	}, [question, shaking]);

	// Space bar on the ball shakes / asks again with same question
	const handleBallKeyDown = useCallback((e) => {
		if (e.key === " " || e.key === "Enter") {
			e.preventDefault();
			ask();
		}
	}, [ask]);

	const handleInputKeyDown = useCallback((e) => {
		if (e.key === "Enter") ask();
	}, [ask]);

	const clearHistory = useCallback(() => {
		setHistory([]);
	}, []);

	const tone = answer ? getTone(answer) : null;

	return (
		<div className="eight-root">
			{/* Header */}
			<div className="eight-header">
				<Icon name="eightball" size={18} />
				<span className="eight-header-title">Magic 8-Ball</span>
			</div>

			{/* Scrollable body */}
			<div className="eight-body">
				{/* Ball */}
				<div
					className={`eight-ball-wrap${shaking ? " eight-shaking" : ""}`}
					role="button"
					tabIndex={0}
					aria-label="Shake the Magic 8-Ball"
					onClick={ask}
					onKeyDown={handleBallKeyDown}
				>
					<div className="eight-ball-outer">
						<div className="eight-ball-inner">
							{answer ? (
								<span
									key={revealKey}
									className={`eight-ball-answer-text eight-answer-reveal eight-tone-${tone}`}
								>
									{answer}
								</span>
							) : (
								<span className="eight-ball-numeral">8</span>
							)}
						</div>
					</div>
				</div>

				{/* Hint */}
				<p className="eight-hint">
					{shaking ? "Consulting the spirits…" : "Type a yes/no question, then press Ask or Enter"}
				</p>

				{/* Input + Ask button */}
				<div className="eight-controls">
					<input
						ref={inputRef}
						className="eight-input"
						type="text"
						placeholder="Will it rain tomorrow?"
						value={question}
						onChange={e => setQuestion(e.target.value)}
						onKeyDown={handleInputKeyDown}
						maxLength={200}
						aria-label="Your question"
					/>
					<button
						className="eight-ask-btn"
						onClick={ask}
						disabled={shaking || !question.trim()}
						aria-label="Ask the Magic 8-Ball"
					>
						Ask
					</button>
				</div>

				{/* History */}
				<div className="eight-history">
					<div className="eight-history-header">
						<span className="eight-history-title">History</span>
						{history.length > 0 && (
							<button
								className="eight-history-clear"
								onClick={clearHistory}
								aria-label="Clear history"
							>
								Clear
							</button>
						)}
					</div>
					{history.length === 0 ? (
						<p className="eight-history-empty">No questions asked yet.</p>
					) : (
						<div className="eight-history-list" role="list">
							{history.map((item, i) => (
								<div
									key={i}
									className="eight-history-item"
									role="listitem"
								>
									<span className={`eight-history-dot eight-tone-${item.tone}`} aria-hidden="true" />
									<div className="eight-history-content">
										<span className="eight-history-q" title={item.q}>{item.q}</span>
										<span className={`eight-history-a eight-tone-${item.tone}`}>{item.a}</span>
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
