import { useState, useEffect, useRef } from "react";
import { useNotifications } from "../../../shell/Notifications.jsx";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/pomodoro.css";

const STORAGE_KEY  = "mathlabos-pomodoro-v1";
const SETTINGS_KEY = "mathlabos-pomodoro-settings-v1";

function todayKey() {
	const d = new Date();
	return (
		d.getFullYear() +
		"-" +
		String(d.getMonth() + 1).padStart(2, "0") +
		"-" +
		String(d.getDate()).padStart(2, "0")
	);
}

function loadData() {
	try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"); } catch { return {}; }
}

function saveData(data) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function loadSettings() {
	try {
		const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
		return {
			focusMin: Math.min(60, Math.max(1, Number(s.focusMin) || 25)),
			breakMin: Math.min(30, Math.max(1, Number(s.breakMin) || 5)),
		};
	} catch {
		return { focusMin: 25, breakMin: 5 };
	}
}

function saveSettings(settings) {
	try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
}

function pad2(n) { return String(Math.floor(n)).padStart(2, "0"); }

export default function PomodoroApp({ windowId, props }) {
	const { notify } = useNotifications();

	const [settings, setSettings]       = useState(loadSettings);
	const [phase, setPhase]             = useState("focus");
	const [running, setRunning]         = useState(false);
	const [remaining, setRemaining]     = useState(() => loadSettings().focusMin * 60);
	const [data, setData]               = useState(loadData);
	const [finished, setFinished]       = useState(false);
	const [showSettings, setShowSettings] = useState(false);

	// Refs keep latest values accessible from one-time effects without stale closures
	const endRef             = useRef(null);
	const intervalRef        = useRef(null);
	const dataRef            = useRef(data);
	const notifyRef          = useRef(notify);
	const phaseRef           = useRef(phase);
	const settingsRef        = useRef(settings);
	const runningRef         = useRef(running);
	const remainingRef       = useRef(remaining);
	const finishedTimeoutRef = useRef(null);

	useEffect(() => { dataRef.current     = data;     }, [data]);
	useEffect(() => { notifyRef.current   = notify;   }, [notify]);
	useEffect(() => { phaseRef.current    = phase;    }, [phase]);
	useEffect(() => { settingsRef.current = settings; }, [settings]);
	useEffect(() => { runningRef.current  = running;  }, [running]);
	useEffect(() => { remainingRef.current = remaining; }, [remaining]);

	// ── Derived display values ────────────────────────────────────────────────
	const totalSec  = phase === "focus" ? settings.focusMin * 60 : settings.breakMin * 60;
	const pct       = 1 - remaining / totalSec;
	const todayCount = data[todayKey()] ?? 0;
	const mins      = pad2(Math.floor(remaining / 60));
	const secs      = pad2(remaining % 60);

	const ringR   = 90;
	const circ    = 2 * Math.PI * ringR;
	const offset  = circ * (1 - pct);

	// ── Timer tick ───────────────────────────────────────────────────────────
	useEffect(() => {
		if (running) {
			intervalRef.current = setInterval(() => {
				const r = Math.round((endRef.current - Date.now()) / 1000);
				if (r <= 0) {
					clearInterval(intervalRef.current);
					intervalRef.current = null;
					setRunning(false);
					setFinished(true);
					if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
					finishedTimeoutRef.current = setTimeout(() => setFinished(false), 2000);

					const curPhase = phaseRef.current;
					const s        = settingsRef.current;

					if (curPhase === "focus") {
						const tk = todayKey();
						const nd = { ...dataRef.current, [tk]: (dataRef.current[tk] ?? 0) + 1 };
						dataRef.current = nd;
						setData(nd);
						saveData(nd);
						notifyRef.current({ title: "Focus complete!", body: "Time for a break.", appId: "pomodoro" });
						setPhase("break");
						setRemaining(s.breakMin * 60);
					} else {
						notifyRef.current({ title: "Break over!", body: "Ready for another focus session?", appId: "pomodoro" });
						setPhase("focus");
						setRemaining(s.focusMin * 60);
					}
				} else {
					setRemaining(r);
				}
			}, 500);
		} else {
			if (intervalRef.current) {
				clearInterval(intervalRef.current);
				intervalRef.current = null;
			}
		}
		return () => {
			if (intervalRef.current) {
				clearInterval(intervalRef.current);
				intervalRef.current = null;
			}
		};
	}, [running]);

	// Cleanup timeout on unmount
	useEffect(() => () => {
		if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
	}, []);

	// ── Keyboard shortcuts (registered once, reads live values via refs) ──────
	useEffect(() => {
		const handleKey = (e) => {
			const tag = e.target.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

			if (e.key === " " || e.code === "Space") {
				e.preventDefault();
				if (runningRef.current) {
					setRunning(false);
				} else {
					endRef.current = Date.now() + remainingRef.current * 1000;
					setRunning(true);
				}
			} else if (e.key === "r" || e.key === "R") {
				setRunning(false);
				setFinished(false);
				if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
				const s = settingsRef.current;
				setRemaining(phaseRef.current === "focus" ? s.focusMin * 60 : s.breakMin * 60);
			} else if (e.key === "s" || e.key === "S") {
				setRunning(false);
				setFinished(false);
				if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
				const nextP = phaseRef.current === "focus" ? "break" : "focus";
				const s     = settingsRef.current;
				setPhase(nextP);
				setRemaining(nextP === "focus" ? s.focusMin * 60 : s.breakMin * 60);
			}
		};
		window.addEventListener("keydown", handleKey);
		return () => window.removeEventListener("keydown", handleKey);
	}, []); // runs once; uses refs for live values

	// ── Control handlers ─────────────────────────────────────────────────────
	const handleStart = () => {
		if (finished) return;
		endRef.current = Date.now() + remaining * 1000;
		setRunning(true);
	};

	const handlePause = () => setRunning(false);

	const handleReset = () => {
		setRunning(false);
		setFinished(false);
		if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
		setRemaining(phase === "focus" ? settings.focusMin * 60 : settings.breakMin * 60);
	};

	const handleSkip = () => {
		setRunning(false);
		setFinished(false);
		if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
		const nextP = phase === "focus" ? "break" : "focus";
		setPhase(nextP);
		setRemaining(nextP === "focus" ? settings.focusMin * 60 : settings.breakMin * 60);
	};

	const switchPhase = (p) => {
		if (p === phase) return;
		setRunning(false);
		setFinished(false);
		if (finishedTimeoutRef.current) clearTimeout(finishedTimeoutRef.current);
		setPhase(p);
		setRemaining(p === "focus" ? settings.focusMin * 60 : settings.breakMin * 60);
	};

	const adjustFocusMin = (delta) => {
		setSettings(prev => {
			const next = { ...prev, focusMin: Math.min(60, Math.max(1, prev.focusMin + delta)) };
			saveSettings(next);
			if (phase === "focus" && !running) setRemaining(next.focusMin * 60);
			return next;
		});
	};

	const adjustBreakMin = (delta) => {
		setSettings(prev => {
			const next = { ...prev, breakMin: Math.min(30, Math.max(1, prev.breakMin + delta)) };
			saveSettings(next);
			if (phase === "break" && !running) setRemaining(next.breakMin * 60);
			return next;
		});
	};

	const rootClass = [
		"pomo-root",
		phase === "break" ? "pomo-break"    : "",
		finished          ? "pomo-finished" : "",
	].filter(Boolean).join(" ");

	return (
		<div className={rootClass}>

			{/* Header */}
			<div className="pomo-header">
				<Icon name="pomodoro" size={18} />
				<span className="pomo-title">Pomodoro</span>
				<div className="pomo-header-right">
					{todayCount > 0 && (
						<span className="pomo-sessions-badge" title={`${todayCount} sessions completed today`}>
							{todayCount} today
						</span>
					)}
					<button
						className={"pomo-icon-btn" + (showSettings ? " pomo-icon-btn-active" : "")}
						onClick={() => setShowSettings(s => !s)}
						aria-label="Toggle settings"
						title="Configure focus and break durations"
					>
						⚙
					</button>
				</div>
			</div>

			{/* Settings panel */}
			{showSettings && (
				<div className="pomo-settings">
					<div className="pomo-setting-row">
						<span className="pomo-setting-label">Focus time</span>
						<div className="pomo-adj-ctrl">
							<button className="pomo-adj-btn" onClick={() => adjustFocusMin(-5)} disabled={settings.focusMin <= 5} title="−5 min">−5</button>
							<button className="pomo-adj-btn" onClick={() => adjustFocusMin(-1)} disabled={settings.focusMin <= 1} title="−1 min">−</button>
							<span className="pomo-setting-val">{settings.focusMin}m</span>
							<button className="pomo-adj-btn" onClick={() => adjustFocusMin(1)}  disabled={settings.focusMin >= 60} title="+1 min">+</button>
							<button className="pomo-adj-btn" onClick={() => adjustFocusMin(5)}  disabled={settings.focusMin >= 56} title="+5 min">+5</button>
						</div>
					</div>
					<div className="pomo-setting-row">
						<span className="pomo-setting-label">Break time</span>
						<div className="pomo-adj-ctrl">
							<button className="pomo-adj-btn" onClick={() => adjustBreakMin(-5)} disabled={settings.breakMin <= 5} title="−5 min">−5</button>
							<button className="pomo-adj-btn" onClick={() => adjustBreakMin(-1)} disabled={settings.breakMin <= 1} title="−1 min">−</button>
							<span className="pomo-setting-val">{settings.breakMin}m</span>
							<button className="pomo-adj-btn" onClick={() => adjustBreakMin(1)}  disabled={settings.breakMin >= 30} title="+1 min">+</button>
							<button className="pomo-adj-btn" onClick={() => adjustBreakMin(5)}  disabled={settings.breakMin >= 26} title="+5 min">+5</button>
						</div>
					</div>
				</div>
			)}

			{/* Phase tabs */}
			<div className="pomo-tabs">
				<button
					className={"pomo-tab" + (phase === "focus" ? " pomo-tab-active" : "")}
					onClick={() => switchPhase("focus")}
				>
					Focus
				</button>
				<button
					className={"pomo-tab" + (phase === "break" ? " pomo-tab-active" : "")}
					onClick={() => switchPhase("break")}
				>
					Break
				</button>
			</div>

			{/* Progress ring + timer */}
			<div
				className="pomo-ring-wrap"
				role="timer"
				aria-live="off"
				aria-label={mins + ":" + secs + " remaining in " + phase + " phase"}
			>
				<svg className="pomo-ring-svg" viewBox="0 0 200 200" aria-hidden="true">
					<circle cx="100" cy="100" r={ringR} className="pomo-ring-bg" />
					<circle
						cx="100"
						cy="100"
						r={ringR}
						className="pomo-ring-fg"
						strokeDasharray={circ}
						strokeDashoffset={offset}
						transform="rotate(-90 100 100)"
					/>
				</svg>
				<div className="pomo-ring-center" aria-hidden="true">
					<span className="pomo-time">{mins}:{secs}</span>
					<span className="pomo-phase-label">{phase === "focus" ? "FOCUS" : "BREAK"}</span>
				</div>
			</div>

			{/* Controls */}
			<div className="pomo-controls">
				{running ? (
					<button className="pomo-btn pomo-btn-primary" onClick={handlePause}>
						Pause
					</button>
				) : (
					<button className="pomo-btn pomo-btn-primary" onClick={handleStart}>
						Start
					</button>
				)}
				<button className="pomo-btn" onClick={handleReset}>Reset</button>
				<button className="pomo-btn" onClick={handleSkip}>Skip</button>
			</div>

			{/* Session dots */}
			<div className="pomo-sessions">
				{todayCount > 0 ? (
					<>
						<span className="pomo-muted">Today:</span>
						<div className="pomo-dots" role="img" aria-label={todayCount + " sessions completed"}>
							{Array.from({ length: Math.min(todayCount, 20) }).map((_, i) => (
								<span key={i} className="pomo-dot" />
							))}
							{todayCount > 20 && (
								<span className="pomo-muted">+{todayCount - 20}</span>
							)}
						</div>
					</>
				) : (
					<span className="pomo-muted pomo-empty-hint">Start your first session!</span>
				)}
			</div>

			{/* Keyboard shortcut hint */}
			<div className="pomo-shortcuts" aria-hidden="true">
				<kbd>Space</kbd> play/pause · <kbd>R</kbd> reset · <kbd>S</kbd> skip
			</div>
		</div>
	);
}
