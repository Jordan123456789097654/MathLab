import { useState, useEffect, useRef, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/typing.css";

const LS_KEY = "mathlabos-typing-best-v1";

function loadBest() {
	try { return parseInt(localStorage.getItem(LS_KEY)) || 0; } catch { return 0; }
}
function saveBest(n) {
	try { localStorage.setItem(LS_KEY, String(n)); } catch {}
}

const PASSAGES = [
	"The quick brown fox jumps over the lazy dog near the river bank on a sunny afternoon.",
	"Pack my box with five dozen liquor jugs and ship them to the warehouse by Friday morning.",
	"How vexingly quick daft zebras jump over the new high brick wall near the old park.",
	"Bright blue birds sing in the tall pine trees while the cool breeze blows through the valley.",
	"Science is the systematic study of the natural world through careful observation and experiment.",
	"A journey of a thousand miles begins with a single step, and the courage to keep moving forward.",
	"The stars above remind us how vast the universe is, and how precious each moment truly can be.",
	"Great software is built not just with logic, but with empathy for the people who use it every day.",
];

function pickPassage(last) {
	let idx;
	do { idx = Math.floor(Math.random() * PASSAGES.length); }
	while (idx === last && PASSAGES.length > 1);
	return idx;
}

export default function TypingGame({ windowId, props }) {
	const [passageIdx, setPassageIdx] = useState(() => Math.floor(Math.random() * PASSAGES.length));
	const [input,      setInput]      = useState("");
	const [status,     setStatus]     = useState("idle"); // idle | typing | done
	const [startTime,  setStartTime]  = useState(null);
	const [elapsed,    setElapsed]    = useState(0);
	const [wpm,        setWpm]        = useState(0);
	const [accuracy,   setAccuracy]   = useState(100);
	const [best,       setBest]       = useState(loadBest);
	const [errors,     setErrors]     = useState(0);
	const [finalTime,  setFinalTime]  = useState(0);
	const intervalRef  = useRef(null);
	const inputRef     = useRef(null);

	const passage = PASSAGES[passageIdx];

	const stopTimer = useCallback(() => {
		if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
	}, []);

	useEffect(() => () => stopTimer(), [stopTimer]);

	const restart = useCallback((newPassage = false) => {
		stopTimer();
		if (newPassage) {
			setPassageIdx(prev => pickPassage(prev));
		}
		setInput("");
		setStatus("idle");
		setStartTime(null);
		setElapsed(0);
		setWpm(0);
		setAccuracy(100);
		setErrors(0);
		setFinalTime(0);
		setTimeout(() => inputRef.current?.focus(), 50);
	}, [stopTimer]);

	// Tab key to restart
	const handleKeyDown = useCallback((e) => {
		if (e.key === "Tab") {
			e.preventDefault();
			restart(false);
		}
	}, [restart]);

	const handleChange = useCallback((e) => {
		const val = e.target.value;
		if (status === "done") return;

		if (status === "idle") {
			setStatus("typing");
			const now = Date.now();
			setStartTime(now);
			intervalRef.current = setInterval(() => {
				setElapsed(Math.floor((Date.now() - now) / 1000));
			}, 200);
		}

		// Prevent typing beyond passage length
		if (val.length > passage.length) return;

		setInput(val);

		// Count errors up to the typed length
		let errs = 0;
		for (let i = 0; i < val.length; i++) {
			if (val[i] !== passage[i]) errs++;
		}
		setErrors(errs);

		if (val.length > 0 && startTime) {
			const mins = (Date.now() - startTime) / 60000;
			const wordsTyped = val.trim().split(/\s+/).length;
			setWpm(Math.round(wordsTyped / Math.max(mins, 0.001)));
		}

		if (val === passage) {
			stopTimer();
			const endTime = Date.now();
			const mins = (endTime - startTime) / 60000;
			const secs = Math.round((endTime - startTime) / 1000);
			const wordCount = passage.trim().split(/\s+/).length;
			const finalWpm = Math.round(wordCount / Math.max(mins, 0.001));
			const acc = Math.max(0, Math.round(((passage.length - errs) / passage.length) * 100));
			setWpm(finalWpm);
			setAccuracy(acc);
			setFinalTime(secs);
			setStatus("done");
			setBest(b => {
				const nb = Math.max(b, finalWpm);
				saveBest(nb);
				return nb;
			});
		}
	}, [status, passage, startTime, stopTimer]);

	// Build character spans for passage display
	const chars = passage.split("").map((ch, i) => {
		let cls = "typ-char";
		if (i < input.length) {
			cls += input[i] === ch ? " typ-char-correct" : " typ-char-wrong";
		} else if (i === input.length) {
			cls += " typ-char-cursor";
		} else {
			cls += " typ-char-untyped";
		}
		return { ch, cls };
	});

	const pct = Math.min(100, Math.round((input.length / passage.length) * 100));

	// Live accuracy (while typing)
	const liveAccuracy = input.length === 0
		? 100
		: Math.max(0, Math.round(((input.length - errors) / input.length) * 100));

	const isNewBest = status === "done" && wpm > 0 && wpm >= best;

	return (
		<div className="typ-root">
			{/* ── Header ── */}
			<div className="typ-header">
				<div className="typ-header-brand">
					<Icon name="typing" size={20} />
					<span className="typ-header-title">Typing Test</span>
				</div>
				<div className="typ-header-best">
					Best: <strong>{best > 0 ? `${best} WPM` : "—"}</strong>
				</div>
			</div>

			{/* ── Live stats bar (hidden in idle) ── */}
			<div className={`typ-stats-bar${status !== "idle" ? " typ-stats-visible" : ""}`}>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${status === "done" ? " typ-stat-accent" : ""}`}>
						{wpm}
					</span>
					<span className="typ-stat-label">WPM</span>
				</div>
				<div className="typ-stat-pill">
					<span className="typ-stat-value">{status === "done" ? finalTime : elapsed}s</span>
					<span className="typ-stat-label">Time</span>
				</div>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${(status === "typing" ? liveAccuracy : accuracy) < 90 ? " typ-stat-danger" : ""}`}>
						{status === "done" ? accuracy : liveAccuracy}%
					</span>
					<span className="typ-stat-label">Accuracy</span>
				</div>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${errors > 0 ? " typ-stat-danger" : ""}`}>
						{errors}
					</span>
					<span className="typ-stat-label">Errors</span>
				</div>
			</div>

			{/* ── Main content ── */}
			<div className="typ-content">
				{/* Passage display */}
				<div className="typ-passage-wrap">
					<div className="typ-passage" aria-live="off" aria-label="Typing passage">
						{chars.map(({ ch, cls }, i) => (
							<span key={i} className={cls}>
								{ch}
							</span>
						))}
					</div>
					{status === "idle" && (
						<div className="typ-idle-hint">Start typing…</div>
					)}
				</div>

				{/* Progress bar */}
				<div className="typ-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
					<div className="typ-progress-fill" style={{ width: `${pct}%` }} />
				</div>

				{/* Results panel (shown when done) */}
				{status === "done" && (
					<div className="typ-results-panel">
						<div className="typ-results-wpm-wrap">
							<div className="typ-results-wpm">{wpm}</div>
							<div className="typ-results-wpm-label">words per minute</div>
						</div>
						{isNewBest && (
							<div className="typ-results-new-best"><Icon name="starFilled" size={16} /> New best!</div>
						)}
						<div className="typ-results-grid">
							<div className="typ-results-cell">
								<span className="typ-results-cell-value" style={{ color: "var(--os-accent)" }}>
									{accuracy}%
								</span>
								<span className="typ-results-cell-label">Accuracy</span>
							</div>
							<div className="typ-results-cell">
								<span className="typ-results-cell-value">{finalTime}s</span>
								<span className="typ-results-cell-label">Time</span>
							</div>
							<div className="typ-results-cell">
								<span className="typ-results-cell-value" style={{ color: errors > 0 ? "var(--os-danger)" : "inherit" }}>
									{errors}
								</span>
								<span className="typ-results-cell-label">Mistakes</span>
							</div>
						</div>
						<div className="typ-results-actions">
							<button className="typ-btn" onClick={() => restart(false)}>
								Try Again
							</button>
							<button className="typ-btn typ-btn-ghost" onClick={() => restart(true)}>
								New Passage
							</button>
						</div>
					</div>
				)}

				{/* Input textarea */}
				<textarea
					ref={inputRef}
					className="typ-input"
					value={input}
					onChange={handleChange}
					onKeyDown={handleKeyDown}
					disabled={status === "done"}
					placeholder={status === "idle" ? "Start typing to begin…" : ""}
					autoComplete="off"
					autoCorrect="off"
					autoCapitalize="off"
					spellCheck={false}
					rows={2}
					aria-label="Type the passage here"
				/>

				{/* Idle action row */}
				{status === "idle" && (
					<div className="typ-idle-row">
						<button className="typ-btn typ-btn-ghost" onClick={() => restart(true)}>
							New Passage
						</button>
						<span className="typ-hint-key"><kbd>Tab</kbd> to restart</span>
					</div>
				)}
			</div>
		</div>
	);
}
