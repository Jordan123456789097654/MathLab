import { useState, useEffect, useRef } from "react";
import { useNotifications } from "../../../shell/Notifications.jsx";
import "../library-productivity.css";

const STORAGE_KEY = "mathlabos-pomodoro-v1";
const FOCUS_SEC = 25 * 60;
const BREAK_SEC = 5 * 60;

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

function pad2(n) { return String(Math.floor(n)).padStart(2, "0"); }

export default function PomodoroApp({ windowId, props }) {
	const { notify } = useNotifications();
	const [phase, setPhase] = useState("focus");
	const [running, setRunning] = useState(false);
	const [remaining, setRemaining] = useState(FOCUS_SEC);
	const endRef = useRef(null);
	const intervalRef = useRef(null);
	const [data, setData] = useState(loadData);
	const dataRef = useRef(data);
	const notifyRef = useRef(notify);

	useEffect(() => { dataRef.current = data; }, [data]);
	useEffect(() => { notifyRef.current = notify; }, [notify]);

	const totalSec = phase === "focus" ? FOCUS_SEC : BREAK_SEC;
	const pct = 1 - remaining / totalSec;

	const start = () => {
		endRef.current = Date.now() + remaining * 1000;
		setRunning(true);
	};

	const pause = () => {
		setRunning(false);
	};

	const reset = () => {
		setRunning(false);
		setRemaining(phase === "focus" ? FOCUS_SEC : BREAK_SEC);
	};

	const switchPhase = (p) => {
		setRunning(false);
		setPhase(p);
		setRemaining(p === "focus" ? FOCUS_SEC : BREAK_SEC);
	};

	useEffect(() => {
		if (running) {
			intervalRef.current = setInterval(() => {
				const r = Math.round((endRef.current - Date.now()) / 1000);
				if (r <= 0) {
					setRunning(false);
					clearInterval(intervalRef.current);
					intervalRef.current = null;
					setPhase(prevPhase => {
						if (prevPhase === "focus") {
							const tk = todayKey();
							const nd = { ...dataRef.current, [tk]: (dataRef.current[tk] ?? 0) + 1 };
							dataRef.current = nd;
							setData(nd);
							saveData(nd);
							notifyRef.current({
								title: "Focus session complete!",
								body: "Time for a 5-minute break.",
								appId: "pomodoro",
							});
							setRemaining(BREAK_SEC);
							return "break";
						} else {
							notifyRef.current({
								title: "Break over!",
								body: "Ready for another focus session?",
								appId: "pomodoro",
							});
							setRemaining(FOCUS_SEC);
							return "focus";
						}
					});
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

	const todayCount = data[todayKey()] ?? 0;
	const mins = pad2(Math.floor(remaining / 60));
	const secs = pad2(remaining % 60);

	const r = 90;
	const circ = 2 * Math.PI * r;
	const offset = circ * (1 - pct);

	return (
		<div className="os-prod-pomo">
			<div className="os-prod-pomo-tabs">
				<button
					className={"os-prod-filter-btn" + (phase === "focus" ? " os-prod-active" : "")}
					onClick={() => switchPhase("focus")}
				>
					Focus
				</button>
				<button
					className={"os-prod-filter-btn" + (phase === "break" ? " os-prod-active" : "")}
					onClick={() => switchPhase("break")}
				>
					Break
				</button>
			</div>

			<div
				className="os-prod-pomo-ring-wrap"
				aria-label={mins + ":" + secs + " remaining in " + phase + " phase"}
				role="timer"
			>
				<svg className="os-prod-pomo-ring" viewBox="0 0 200 200" aria-hidden="true">
					<circle cx="100" cy="100" r={r} className="os-prod-pomo-ring-bg" />
					<circle
						cx="100"
						cy="100"
						r={r}
						className="os-prod-pomo-ring-fg"
						strokeDasharray={circ}
						strokeDashoffset={offset}
						transform="rotate(-90 100 100)"
					/>
				</svg>
				<div className="os-prod-pomo-time">{mins}:{secs}</div>
				<div className="os-prod-pomo-label">{phase === "focus" ? "Focus" : "Break"}</div>
			</div>

			<div className="os-prod-row os-prod-pomo-controls">
				{running ? (
					<button className="os-prod-btn os-prod-btn-primary" onClick={pause}>Pause</button>
				) : (
					<button className="os-prod-btn os-prod-btn-primary" onClick={start}>Start</button>
				)}
				<button className="os-prod-btn" onClick={reset}>Reset</button>
			</div>

			<div className="os-prod-pomo-sessions">
				<span>Sessions today:</span>
				<strong>{todayCount}</strong>
				{todayCount > 0 && (
					<span className="os-prod-pomo-dots" aria-hidden="true">
						{Array.from({ length: Math.min(todayCount, 20) }).map((_, i) => (
							<span key={i} className="os-prod-pomo-dot">🍅</span>
						))}
					</span>
				)}
			</div>
		</div>
	);
}
