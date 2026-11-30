import { useState, useEffect, useRef, useCallback } from "react";
import "../../library-games.css";

const LS_KEY = "mathlabos-game-typing-v1";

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
];

function pickPassage(last) {
	let idx;
	do { idx = Math.floor(Math.random()*PASSAGES.length); }
	while (idx === last && PASSAGES.length > 1);
	return idx;
}

export default function TypingGame({ windowId, props }) {
	const [passageIdx, setPassageIdx] = useState(() => Math.floor(Math.random()*PASSAGES.length));
	const [input,      setInput]      = useState("");
	const [status,     setStatus]     = useState("idle"); // idle | typing | done
	const [startTime,  setStartTime]  = useState(null);
	const [elapsed,    setElapsed]    = useState(0);
	const [wpm,        setWpm]        = useState(0);
	const [accuracy,   setAccuracy]   = useState(100);
	const [best,       setBest]       = useState(loadBest);
	const [errors,     setErrors]     = useState(0);
	const intervalRef  = useRef(null);
	const inputRef     = useRef(null);

	const passage = PASSAGES[passageIdx];

	const stopTimer = useCallback(() => {
		if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
	}, []);

	useEffect(() => () => stopTimer(), [stopTimer]);

	const restart = useCallback(() => {
		stopTimer();
		setPassageIdx(pickPassage(passageIdx));
		setInput("");
		setStatus("idle");
		setStartTime(null);
		setElapsed(0);
		setWpm(0);
		setAccuracy(100);
		setErrors(0);
		setTimeout(() => inputRef.current?.focus(), 50);
	}, [passageIdx, stopTimer]);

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

		setInput(val);

		// Count errors up to the typed length
		let errs = 0;
		for (let i=0;i<val.length;i++) {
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
			const mins = (Date.now() - startTime) / 60000;
			const wordCount = passage.trim().split(/\s+/).length;
			const finalWpm = Math.round(wordCount / Math.max(mins, 0.001));
			const acc = Math.round(((passage.length - errs) / passage.length) * 100);
			setWpm(finalWpm);
			setAccuracy(Math.max(0, acc));
			setStatus("done");
			setBest(b => {
				const nb = Math.max(b, finalWpm);
				saveBest(nb);
				return nb;
			});
		}
	}, [status, passage, startTime, stopTimer]);

	// Render passage with per-character coloring
	const chars = passage.split("").map((ch, i) => {
		let cls = "os-game-typing-char";
		if (i < input.length) {
			cls += input[i] === ch ? " os-game-typing-correct" : " os-game-typing-wrong";
		} else if (i === input.length) {
			cls += " os-game-typing-cursor";
		}
		return { ch, cls };
	});

	const pct = Math.round((input.length / passage.length) * 100);

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">WPM: <strong>{wpm}</strong></div>
				<div className="os-game-title">Typing Test</div>
				<div className="os-game-stat">Best: <strong>{best || "—"}</strong></div>
			</div>

			<div className="os-game-typing-wrap">
				<div className="os-game-typing-passage" aria-live="off">
					{chars.map(({ ch, cls }, i) => (
						<span key={i} className={cls}>
							{ch === " " ? " " : ch}
						</span>
					))}
				</div>

				<div className="os-game-typing-progress">
					<div className="os-game-typing-bar" style={{ width: `${pct}%` }} />
				</div>

				<textarea
					ref={inputRef}
					className="os-game-typing-input"
					value={input}
					onChange={handleChange}
					disabled={status === "done"}
					placeholder={status === "idle" ? "Start typing to begin…" : ""}
					autoComplete="off"
					autoCorrect="off"
					autoCapitalize="off"
					spellCheck={false}
					rows={3}
				/>

				{status !== "idle" && (
					<div className="os-game-typing-stats">
						<span>⏱ {elapsed}s</span>
						<span>Accuracy: {status === "done" ? accuracy : Math.round(((input.length - errors) / Math.max(input.length,1)) * 100)}%</span>
						<span>Errors: {errors}</span>
					</div>
				)}

				{status === "done" && (
					<div className="os-game-typing-result">
						<div className="os-game-overlay-title">{wpm} WPM{best === wpm ? " — New best!" : ""}</div>
						<div className="os-game-overlay-hint">Accuracy {accuracy}%</div>
						<button className="os-game-btn" onClick={restart}>Try Again</button>
					</div>
				)}

				{status === "idle" && (
					<div style={{ textAlign:"center", marginTop:"8px" }}>
						<button className="os-game-btn-sm" onClick={restart}>New Passage</button>
					</div>
				)}
			</div>
		</div>
	);
}
