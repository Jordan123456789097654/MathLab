import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/typing.css";

const LS_BEST_KEY = "mathlabos-typing-best-v1";
const LS_CUSTOM_KEY = "mathlabos-typing-custom-v1";

function loadBest() {
	try { return parseInt(localStorage.getItem(LS_BEST_KEY), 10) || 0; } catch { return 0; }
}
function saveBest(n) {
	try { localStorage.setItem(LS_BEST_KEY, String(n)); } catch {}
}
function loadCustomText() {
	try {
		return localStorage.getItem(LS_CUSTOM_KEY) || "Paste or type your own custom practice text here, then click Apply to start typing.";
	} catch {
		return "Paste or type your own custom practice text here, then click Apply to start typing.";
	}
}
function saveCustomText(text) {
	try { localStorage.setItem(LS_CUSTOM_KEY, text); } catch {}
}

const PACKS = [
	{ id: "quotes", label: "Quotes" },
	{ id: "code", label: "Code (JS)" },
	{ id: "words", label: "Speed Words" },
	{ id: "numbers", label: "Numbers & Symbols" },
	{ id: "punctuation", label: "Punctuation" },
	{ id: "custom", label: "Custom Text" },
];

const TIME_MODES = [
	{ id: "15", label: "15s", seconds: 15 },
	{ id: "30", label: "30s", seconds: 30 },
	{ id: "60", label: "60s", seconds: 60 },
	{ id: "passage", label: "Full Passage", seconds: null },
];

const QUOTES_PASSAGES = [
	"The quick brown fox jumps over the lazy dog near the river bank on a sunny afternoon.",
	"Science is the systematic study of the natural world through careful observation and experiment.",
	"A journey of a thousand miles begins with a single step, and the courage to keep moving forward.",
	"Great software is built not just with logic, but with empathy for the people who use it every day.",
	"Simplicity is about subtracting the obvious and adding the meaningful to every line we create.",
	"The best way to predict the future is to invent it with patience, curiosity, and steady craft.",
	"Stay hungry, stay foolish, and never let the noise of others drown out your own inner voice.",
	"In the middle of difficulty lies opportunity for those who keep their eyes open and hands steady.",
];

const CODE_PASSAGES = [
	"const total = items.filter((x) => x.active).reduce((sum, x) => sum + x.price, 0);",
	"async function fetchUser(id) { const res = await fetch(`/api/users/${id}`); return res.json(); }",
	"const debounce = (fn, ms = 250) => { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; };",
	"export const clamp = (val, min, max) => Math.min(max, Math.max(min, Number(val) || 0));",
	"const unique = [...new Set(records.map((r) => r.email.trim().toLowerCase()))].sort();",
	"useEffect(() => { const ctrl = new AbortController(); loadData(ctrl.signal); return () => ctrl.abort(); }, [query]);",
];

const PUNCTUATION_PASSAGES = [
	"Wait—did Dr. Vance really say, \"Check the logs (v2.4) before 5:30 p.m.,\" or was that yesterday?",
	"\"Honestly,\" she whispered, \"I'm 99% sure it's either option A, option B, or none of the above!\"",
	"Note: Please verify Alice's e-mail, Bob's phone # (555-0192), & the updated Q3/Q4 budget.",
	"Why? Because half-measures—no matter how well-intentioned—rarely solve complex, multi-part problems!",
	"\"Ready, set, go!\" shouted Coach Miller; everyone sprinted past the 100-meter mark in seconds.",
];

const COMMON_WORDS = [
	"the", "be", "to", "of", "and", "a", "in", "that", "have", "it", "for", "not", "on", "with", "he",
	"as", "you", "do", "at", "this", "but", "his", "by", "from", "they", "we", "say", "her", "she",
	"or", "an", "will", "my", "one", "all", "would", "there", "their", "what", "so", "up", "out",
	"if", "about", "who", "get", "which", "go", "me", "when", "make", "can", "like", "time", "no",
	"just", "him", "know", "take", "people", "into", "year", "your", "good", "some", "could", "them",
	"see", "other", "than", "then", "now", "look", "only", "come", "its", "over", "think", "also",
	"back", "after", "use", "two", "how", "our", "work", "first", "well", "way", "even", "new",
	"want", "because", "any", "these", "give", "day", "most", "us", "code", "fast", "type", "clean",
	"focus", "light", "sound", "world", "build", "learn", "craft", "speed", "spark", "bright",
];

const NUMBER_SYMBOL_TOKENS = [
	"1024", "42%", "$19.99", "#404", "3.14", "100%", "(2+2)", "8080", "0xFF", "99.5",
	"24/7", "[0]", "{id}", "@root", "7*8=56", "12:45", "v2.0", "50/50", "1,000", "$0.00",
	"<=10", ">=99", "a+b", "x^2", "192.168", "256", "512", "10-key", "98.6", "2026",
	"3/4", "15%", "#1", "&Co.", "!true", "&&", "||", "->", "=>", "+1",
];

function buildRandomPassage(pool, count) {
	const out = [];
	let prev = "";
	for (let i = 0; i < count; i++) {
		let pick;
		do {
			pick = pool[Math.floor(Math.random() * pool.length)];
		} while (pick === prev && pool.length > 1);
		prev = pick;
		out.push(pick);
	}
	return out.join(" ");
}

function generatePassage(packId, timeModeId, customText, prevPassage = "") {
	const wordTarget = timeModeId === "60" ? 85 : timeModeId === "30" ? 55 : 35;

	if (packId === "words") {
		return buildRandomPassage(COMMON_WORDS, wordTarget);
	}
	if (packId === "numbers") {
		return buildRandomPassage(NUMBER_SYMBOL_TOKENS, Math.min(wordTarget, 45));
	}
	if (packId === "custom") {
		const cleaned = (customText || "").replace(/\s+/g, " ").trim();
		return cleaned || "Type your own custom passage here to practice anything you like.";
	}

	const list =
		packId === "code" ? CODE_PASSAGES :
		packId === "punctuation" ? PUNCTUATION_PASSAGES :
		QUOTES_PASSAGES;

	// For longer timed modes, chain 2-3 passages so fast typists don't run out of text
	if (timeModeId === "30" || timeModeId === "60") {
		const count = timeModeId === "60" ? 3 : 2;
		const chosen = [];
		const used = new Set();
		for (let i = 0; i < count && used.size < list.length; i++) {
			let candidate;
			do {
				candidate = list[Math.floor(Math.random() * list.length)];
			} while (used.has(candidate) || (i === 0 && candidate === prevPassage && list.length > 1));
			used.add(candidate);
			chosen.push(candidate);
		}
		return chosen.join(" ");
	}

	let candidate;
	do {
		candidate = list[Math.floor(Math.random() * list.length)];
	} while (candidate === prevPassage && list.length > 1);
	return candidate;
}

function formatKeyLabel(ch) {
	if (ch === " ") return "Space";
	if (ch === "\n") return "Enter";
	return ch;
}

function formatUserLabel(username) {
	if (!username || typeof username !== "string") return "Player";
	const at = username.indexOf("@");
	return at > 0 ? username.slice(0, at) : username;
}

export default function TypingGame({ windowId, props }) {
	const [pack, setPack] = useState("quotes");
	const [timeMode, setTimeMode] = useState("30");
	const [customText, setCustomText] = useState(loadCustomText);
	const [customDraft, setCustomDraft] = useState(loadCustomText);
	const [editingCustom, setEditingCustom] = useState(false);

	const [passage, setPassage] = useState(() => generatePassage("quotes", "30", ""));
	const [input, setInput] = useState("");
	const [status, setStatus] = useState("idle"); // idle | typing | done

	const [elapsedMs, setElapsedMs] = useState(0);
	const [wpm, setWpm] = useState(0);
	const [rawWpm, setRawWpm] = useState(0);
	const [accuracy, setAccuracy] = useState(100);
	const [best, setBest] = useState(loadBest);
	const [errors, setErrors] = useState(0);
	const [combo, setCombo] = useState(0);
	const [maxCombo, setMaxCombo] = useState(0);
	const [missedKeys, setMissedKeys] = useState({});
	const [finalStats, setFinalStats] = useState(null);

	const [showLeaderboard, setShowLeaderboard] = useState(false);
	const [leaderboard, setLeaderboard] = useState([]);
	const [lbLoading, setLbLoading] = useState(false);

	const intervalRef = useRef(null);
	const inputRef = useRef(null);
	const cursorRef = useRef(null);
	const startTimeRef = useRef(null);
	const strokesRef = useRef({ total: 0, correct: 0, combo: 0, maxCombo: 0, missed: {} });
	const latestInputRef = useRef("");
	const finishedRef = useRef(false);

	const activeModeObj = useMemo(
		() => TIME_MODES.find((m) => m.id === timeMode) || TIME_MODES[1],
		[timeMode]
	);
	const timeLimitSec = activeModeObj.seconds;

	const stopTimer = useCallback(() => {
		if (intervalRef.current) {
			clearInterval(intervalRef.current);
			intervalRef.current = null;
		}
	}, []);

	const fetchLeaderboard = useCallback(() => {
		setLbLoading(true);
		fetch("/api/games/leaderboard?game=typing", { credentials: "include" })
			.then((r) => (r.ok ? r.json() : null))
			.then((data) => {
				if (data && Array.isArray(data.scores)) {
					setLeaderboard(data.scores.slice(0, 5));
				}
			})
			.catch(() => {})
			.finally(() => setLbLoading(false));
	}, []);

	useEffect(() => {
		fetchLeaderboard();
		return () => stopTimer();
	}, [fetchLeaderboard, stopTimer]);

	// Keep active cursor scrolled into view
	useEffect(() => {
		if (status === "typing" && cursorRef.current) {
			cursorRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
		}
	}, [input.length, status]);

	const finishRun = useCallback((typedVal, endMs) => {
		if (finishedRef.current) return;
		finishedRef.current = true;
		stopTimer();

		const startMs = startTimeRef.current || endMs;
		const durationMs = Math.max(250, endMs - startMs);
		const mins = durationMs / 60000;
		const secs = Math.max(1, Math.round(durationMs / 1000));

		let correctChars = 0;
		let currentErrors = 0;
		for (let i = 0; i < typedVal.length; i++) {
			if (typedVal[i] === passage[i]) correctChars++;
			else currentErrors++;
		}

		const finalWpm = Math.max(0, Math.round((correctChars / 5) / Math.max(mins, 0.015)));
		const finalRawWpm = Math.max(0, Math.round((typedVal.length / 5) / Math.max(mins, 0.015)));

		const { total, correct, maxCombo: bestCombo, missed } = strokesRef.current;
		const finalAcc = total > 0
			? Math.max(0, Math.min(100, Math.round((correct / total) * 100)))
			: (typedVal.length > 0 ? Math.round((correctChars / typedVal.length) * 100) : 100);

		setWpm(finalWpm);
		setRawWpm(finalRawWpm);
		setAccuracy(finalAcc);
		setErrors(currentErrors);
		setElapsedMs(durationMs);
		setStatus("done");
		setFinalStats({
			wpm: finalWpm,
			rawWpm: finalRawWpm,
			accuracy: finalAcc,
			timeSec: timeLimitSec ? Math.min(timeLimitSec, secs) : secs,
			errors: currentErrors,
			maxCombo: bestCombo,
			missed: { ...missed },
		});

		if (finalWpm > 0 && typedVal.length >= 5) {
			setBest((prevBest) => {
				const nb = Math.max(prevBest, finalWpm);
				saveBest(nb);
				return nb;
			});

			// Silent score submission
			fetch("/api/games/score", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ game: "typing", score: finalWpm }),
			})
				.then((r) => (r.ok ? r.json() : null))
				.then((data) => {
					if (data && Array.isArray(data.leaderboard)) {
						setLeaderboard(data.leaderboard.slice(0, 5));
					}
				})
				.catch(() => {});
		}
	}, [passage, stopTimer, timeLimitSec]);

	const resetRun = useCallback((nextPassageText) => {
		stopTimer();
		finishedRef.current = false;
		startTimeRef.current = null;
		latestInputRef.current = "";
		strokesRef.current = { total: 0, correct: 0, combo: 0, maxCombo: 0, missed: {} };

		if (typeof nextPassageText === "string") {
			setPassage(nextPassageText);
		}
		setInput("");
		setStatus("idle");
		setElapsedMs(0);
		setWpm(0);
		setRawWpm(0);
		setAccuracy(100);
		setErrors(0);
		setCombo(0);
		setMaxCombo(0);
		setMissedKeys({});
		setFinalStats(null);
		setTimeout(() => inputRef.current?.focus(), 40);
	}, [stopTimer]);

	const handlePackChange = useCallback((nextPack) => {
		setPack(nextPack);
		if (nextPack === "custom") {
			setEditingCustom(true);
		} else {
			setEditingCustom(false);
		}
		const nextText = generatePassage(nextPack, timeMode, customText, passage);
		resetRun(nextText);
	}, [timeMode, customText, passage, resetRun]);

	const handleTimeModeChange = useCallback((nextMode) => {
		setTimeMode(nextMode);
		const nextText = generatePassage(pack, nextMode, customText, passage);
		resetRun(nextText);
	}, [pack, customText, passage, resetRun]);

	const applyCustomText = useCallback(() => {
		const trimmed = customDraft.replace(/\s+/g, " ").trim();
		const finalCustom = trimmed || "Paste or type your own custom practice text here.";
		setCustomText(finalCustom);
		setCustomDraft(finalCustom);
		saveCustomText(finalCustom);
		setEditingCustom(false);
		resetRun(finalCustom);
	}, [customDraft, resetRun]);

	const handleKeyDown = useCallback((e) => {
		if (e.key === "Tab") {
			e.preventDefault();
			resetRun(null);
		}
	}, [resetRun]);

	const handleChange = useCallback((e) => {
		const val = e.target.value;
		if (status === "done" || finishedRef.current) return;
		if (val.length > passage.length) return;

		const now = Date.now();
		if (status === "idle") {
			setStatus("typing");
			startTimeRef.current = now;
			intervalRef.current = setInterval(() => {
				const tickNow = Date.now();
				const ms = tickNow - (startTimeRef.current || tickNow);
				setElapsedMs(ms);

				// Update live WPM on timer tick as well
				const currentVal = latestInputRef.current;
				if (currentVal.length > 0 && ms >= 400) {
					let cChars = 0;
					for (let i = 0; i < currentVal.length; i++) {
						if (currentVal[i] === passage[i]) cChars++;
					}
					const mins = ms / 60000;
					setWpm(Math.round((cChars / 5) / Math.max(mins, 0.015)));
					setRawWpm(Math.round((currentVal.length / 5) / Math.max(mins, 0.015)));
				}

				if (timeLimitSec && ms >= timeLimitSec * 1000) {
					finishRun(latestInputRef.current, tickNow);
				}
			}, 100);
		}

		// Track newly typed characters for combo & missed keys
		const prevVal = latestInputRef.current;
		if (val.length > prevVal.length) {
			const s = strokesRef.current;
			for (let i = prevVal.length; i < val.length; i++) {
				s.total++;
				if (val[i] === passage[i]) {
					s.correct++;
					s.combo++;
					if (s.combo > s.maxCombo) s.maxCombo = s.combo;
				} else {
					s.combo = 0;
					const expected = passage[i] || "?";
					s.missed[expected] = (s.missed[expected] || 0) + 1;
				}
			}
			setCombo(s.combo);
			setMaxCombo(s.maxCombo);
			setMissedKeys({ ...s.missed });
		}

		latestInputRef.current = val;
		setInput(val);

		let errs = 0;
		let correctChars = 0;
		for (let i = 0; i < val.length; i++) {
			if (val[i] === passage[i]) correctChars++;
			else errs++;
		}
		setErrors(errs);

		const s = strokesRef.current;
		const liveAcc = s.total > 0
			? Math.max(0, Math.min(100, Math.round((s.correct / s.total) * 100)))
			: 100;
		setAccuracy(liveAcc);

		const ms = now - (startTimeRef.current || now);
		if (val.length > 0 && ms >= 400) {
			const mins = ms / 60000;
			setWpm(Math.round((correctChars / 5) / Math.max(mins, 0.015)));
			setRawWpm(Math.round((val.length / 5) / Math.max(mins, 0.015)));
		}

		if (val.length === passage.length) {
			finishRun(val, now);
		}
	}, [status, passage, timeLimitSec, finishRun]);

	const chars = useMemo(() => {
		return passage.split("").map((ch, i) => {
			let cls = "typ-char";
			const isCursor = i === input.length && status !== "done";
			if (i < input.length) {
				cls += input[i] === ch ? " typ-char-correct" : " typ-char-wrong";
			} else if (isCursor) {
				cls += " typ-char-cursor";
			} else {
				cls += " typ-char-untyped";
			}
			return { ch, cls, isCursor };
		});
	}, [passage, input, status]);

	const elapsedSec = Math.floor(elapsedMs / 1000);
	const displayTime = timeLimitSec
		? Math.max(0, timeLimitSec - elapsedSec)
		: (status === "done" && finalStats ? finalStats.timeSec : elapsedSec);

	const progressPct = timeLimitSec
		? Math.min(100, Math.round((elapsedMs / (timeLimitSec * 1000)) * 100))
		: Math.min(100, Math.round((input.length / Math.max(1, passage.length)) * 100));

	const isNewBest = status === "done" && finalStats && finalStats.wpm > 0 && finalStats.wpm >= best;

	const missedList = useMemo(() => {
		const map = finalStats ? finalStats.missed : missedKeys;
		return Object.entries(map)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 8);
	}, [finalStats, missedKeys]);

	return (
		<div className="typ-root">
			{/* ── Header ── */}
			<div className="typ-header">
				<div className="typ-header-brand">
					<Icon name="typing" size={20} />
					<span className="typ-header-title">Typing Studio</span>
				</div>
				<div className="typ-header-right">
					<button
						type="button"
						className={`typ-lb-toggle${showLeaderboard ? " active" : ""}`}
						onClick={() => {
							const next = !showLeaderboard;
							setShowLeaderboard(next);
							if (next) fetchLeaderboard();
						}}
						title="Toggle Top 5 Leaderboard"
					>
						<Icon name="starFilled" size={13} />
						<span>Top 5</span>
					</button>
					<div className="typ-header-best">
						Best: <strong>{best > 0 ? `${best} WPM` : "—"}</strong>
					</div>
				</div>
			</div>

			{/* ── Mode & Pack Toolbar ── */}
			<div className="typ-toolbar">
				<div className="typ-pill-group" role="tablist" aria-label="Typing pack">
					{PACKS.map((p) => (
						<button
							key={p.id}
							type="button"
							role="tab"
							aria-selected={pack === p.id}
							className={`typ-pill-btn${pack === p.id ? " active" : ""}`}
							onClick={() => handlePackChange(p.id)}
						>
							{p.label}
						</button>
					))}
				</div>
				<div className="typ-pill-group typ-time-group" role="tablist" aria-label="Time mode">
					{TIME_MODES.map((m) => (
						<button
							key={m.id}
							type="button"
							role="tab"
							aria-selected={timeMode === m.id}
							className={`typ-pill-btn${timeMode === m.id ? " active" : ""}`}
							onClick={() => handleTimeModeChange(m.id)}
						>
							{m.label}
						</button>
					))}
				</div>
			</div>

			{/* ── Collapsible Top 5 Leaderboard Drawer ── */}
			{showLeaderboard && (
				<div className="typ-lb-drawer">
					<div className="typ-lb-header">
						<span>Top 5 Typing Leaderboard</span>
						<button type="button" className="typ-lb-refresh" onClick={fetchLeaderboard} disabled={lbLoading}>
							{lbLoading ? "Loading…" : "Refresh"}
						</button>
					</div>
					{leaderboard.length === 0 ? (
						<div className="typ-lb-empty">
							{lbLoading ? "Fetching scores…" : "No scores posted yet. Finish a run to claim #1!"}
						</div>
					) : (
						<div className="typ-lb-list">
							{leaderboard.map((entry, idx) => (
								<div key={`${entry.username}-${entry.at}-${idx}`} className="typ-lb-row">
									<span className="typ-lb-rank">#{idx + 1}</span>
									<span className="typ-lb-user">{formatUserLabel(entry.username)}</span>
									<span className="typ-lb-score">{entry.score} WPM</span>
								</div>
							))}
						</div>
					)}
				</div>
			)}

			{/* ── Custom Text Editor ── */}
			{pack === "custom" && editingCustom && (
				<div className="typ-custom-box">
					<textarea
						className="typ-custom-textarea"
						value={customDraft}
						onChange={(e) => setCustomDraft(e.target.value)}
						placeholder="Paste or type your custom practice passage…"
						rows={3}
					/>
					<div className="typ-custom-actions">
						<button type="button" className="typ-btn" onClick={applyCustomText}>
							Apply Text
						</button>
						<button type="button" className="typ-btn typ-btn-ghost" onClick={() => setEditingCustom(false)}>
							Cancel
						</button>
					</div>
				</div>
			)}

			{/* ── Live stats bar ── */}
			<div className={`typ-stats-bar${status !== "idle" ? " typ-stats-visible" : ""}`}>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${status === "done" ? " typ-stat-accent" : ""}`}>
						{wpm}
					</span>
					<span className="typ-stat-label">WPM</span>
				</div>
				<div className="typ-stat-pill">
					<span className="typ-stat-value">{rawWpm}</span>
					<span className="typ-stat-label">Raw</span>
				</div>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${accuracy < 90 ? " typ-stat-danger" : ""}`}>
						{accuracy}%
					</span>
					<span className="typ-stat-label">Accuracy</span>
				</div>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${combo >= 15 ? " typ-stat-accent" : ""}`}>
						{combo}
					</span>
					<span className="typ-stat-label">Combo</span>
				</div>
				<div className="typ-stat-pill">
					<span className={`typ-stat-value${timeLimitSec && displayTime <= 5 && status === "typing" ? " typ-stat-danger" : ""}`}>
						{displayTime}s
					</span>
					<span className="typ-stat-label">{timeLimitSec ? "Left" : "Time"}</span>
				</div>
			</div>

			{/* ── Main content ── */}
			<div className="typ-content">
				{/* Passage display */}
				<div className="typ-passage-wrap" onClick={() => inputRef.current?.focus()}>
					<div className="typ-passage" aria-live="off" aria-label="Typing passage">
						{chars.map(({ ch, cls, isCursor }, i) => (
							<span key={i} ref={isCursor ? cursorRef : null} className={cls}>
								{ch}
							</span>
						))}
					</div>
					{status === "idle" && (
						<div className="typ-idle-hint">
							{pack === "custom" && !editingCustom ? (
								<button
									type="button"
									className="typ-inline-edit-btn"
									onClick={(e) => { e.stopPropagation(); setEditingCustom(true); }}
								>
									<Icon name="edit" size={12} /> Edit Custom Text
								</button>
							) : (
								"Start typing…"
							)}
						</div>
					)}
				</div>

				{/* Progress bar */}
				<div className="typ-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
					<div className="typ-progress-fill" style={{ width: `${progressPct}%` }} />
				</div>

				{/* Results panel (shown when done) */}
				{status === "done" && finalStats && (
					<div className="typ-results-panel">
						<div className="typ-results-top">
							<div className="typ-results-wpm-wrap">
								<div className="typ-results-wpm">{finalStats.wpm}</div>
								<div className="typ-results-wpm-label">net wpm</div>
							</div>
							{isNewBest && (
								<div className="typ-results-new-best">
									<Icon name="starFilled" size={15} /> New Personal Best!
								</div>
							)}
						</div>

						<div className="typ-results-grid">
							<div className="typ-results-cell">
								<span className="typ-results-cell-value">{finalStats.rawWpm}</span>
								<span className="typ-results-cell-label">Raw WPM</span>
							</div>
							<div className="typ-results-cell">
								<span className="typ-results-cell-value" style={{ color: "var(--os-accent)" }}>
									{finalStats.accuracy}%
								</span>
								<span className="typ-results-cell-label">Accuracy</span>
							</div>
							<div className="typ-results-cell">
								<span className="typ-results-cell-value">{finalStats.maxCombo}</span>
								<span className="typ-results-cell-label">Max Combo</span>
							</div>
							<div className="typ-results-cell">
								<span className="typ-results-cell-value">{finalStats.timeSec}s</span>
								<span className="typ-results-cell-label">Time</span>
							</div>
							<div className="typ-results-cell">
								<span className="typ-results-cell-value" style={{ color: finalStats.errors > 0 ? "var(--os-danger)" : "inherit" }}>
									{finalStats.errors}
								</span>
								<span className="typ-results-cell-label">Errors</span>
							</div>
						</div>

						{/* Missed Keys Breakdown */}
						<div className="typ-missed-box">
							<span className="typ-missed-title">Missed Keys:</span>
							{missedList.length === 0 ? (
								<span className="typ-missed-clean">None — clean run!</span>
							) : (
								<div className="typ-missed-chips">
									{missedList.map(([keyChar, count]) => (
										<span key={keyChar} className="typ-missed-chip">
											<kbd>{formatKeyLabel(keyChar)}</kbd>
											<span>×{count}</span>
										</span>
									))}
								</div>
							)}
						</div>

						<div className="typ-results-actions">
							<button type="button" className="typ-btn" onClick={() => resetRun(null)}>
								Replay Same
							</button>
							<button
								type="button"
								className="typ-btn typ-btn-ghost"
								onClick={() => resetRun(generatePassage(pack, timeMode, customText, passage))}
							>
								Next Passage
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
					placeholder={status === "idle" ? "Start typing here to begin…" : ""}
					autoComplete="off"
					autoCorrect="off"
					autoCapitalize="off"
					spellCheck={false}
					rows={2}
					aria-label="Type the passage here"
				/>

				{/* Bottom action row */}
				{status !== "done" && (
					<div className="typ-idle-row">
						<button
							type="button"
							className="typ-btn typ-btn-ghost"
							onClick={() => resetRun(generatePassage(pack, timeMode, customText, passage))}
						>
							New Passage
						</button>
						<span className="typ-hint-key">
							<kbd>Tab</kbd> to restart
						</span>
						{maxCombo > 0 && status === "typing" && (
							<span className="typ-hint-key">Max combo: <strong>{maxCombo}</strong></span>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
