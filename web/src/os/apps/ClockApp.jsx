import { useState, useEffect, useRef, useCallback } from "react";
import "./calc-clock.css";

// ── World clock city list ─────────────────────────────────────────────────────

const WORLD_CITIES = [
	{ name: "London",      tz: "Europe/London"      },
	{ name: "New York",    tz: "America/New_York"    },
	{ name: "Los Angeles", tz: "America/Los_Angeles" },
	{ name: "São Paulo",   tz: "America/Sao_Paulo"   },
	{ name: "Lagos",       tz: "Africa/Lagos"        },
	{ name: "Paris",       tz: "Europe/Paris"        },
	{ name: "Dubai",       tz: "Asia/Dubai"          },
	{ name: "Tbilisi",     tz: "Asia/Tbilisi"        },
	{ name: "Delhi",       tz: "Asia/Kolkata"        },
	{ name: "Tokyo",       tz: "Asia/Tokyo"          },
	{ name: "Beijing",     tz: "Asia/Shanghai"       },
	{ name: "Sydney",      tz: "Australia/Sydney"    },
];

// ── Alarms localStorage key ───────────────────────────────────────────────────

const ALARMS_KEY = "mathlabos-alarms-v1";

function loadAlarms() {
	try {
		const raw = localStorage.getItem(ALARMS_KEY);
		return raw ? JSON.parse(raw) : [];
	} catch {
		return [];
	}
}

function saveAlarms(alarms) {
	try {
		localStorage.setItem(ALARMS_KEY, JSON.stringify(alarms));
	} catch {}
}

// ── Notification helper (graceful fallback if Notifications.jsx not wired) ───

async function fireNotify(title, body) {
	try {
		// Notifications.jsx may not exist yet; dynamic import avoids a build error.
		const mod = await import("../shell/Notifications.jsx");
		if (typeof mod.notify === "function") {
			mod.notify({ title, body, appId: "clock" });
			return;
		}
	} catch { /* module not available */ }
	// Fallback: use the native Notification API when permission is granted
	if (typeof Notification !== "undefined" && Notification.permission === "granted") {
		new Notification(title, { body });
		return;
	}
	window.alert(`${title}: ${body}`);
}

// ── Formatting helpers ────────────────────────────────────────────────────────

function pad2(n) { return String(Math.floor(n)).padStart(2, "0"); }

/** Format milliseconds as MM:SS or H:MM:SS */
function fmtTimer(totalMs) {
	const s = Math.floor(totalMs / 1000);
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	if (h > 0) return `${h}:${pad2(m)}:${pad2(sec)}`;
	return `${pad2(m)}:${pad2(sec)}`;
}

/** Format milliseconds as HH:MM:SS.cc (stopwatch) */
function fmtStopwatch(totalMs) {
	const ms  = totalMs % 1000;
	const s   = Math.floor(totalMs / 1000);
	const h   = Math.floor(s / 3600);
	const m   = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	const cs  = Math.floor(ms / 10);
	return `${pad2(h)}:${pad2(m)}:${pad2(sec)}.${pad2(cs)}`;
}

function cityTime(tz) {
	const now = new Date();
	const timeStr = now.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit" });
	const dateStr = now.toLocaleDateString("en-GB", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
	return { timeStr, dateStr };
}

// ── World clock tab ───────────────────────────────────────────────────────────

function WorldClock({ tick }) {
	return (
		<div className="os-clock-world-grid">
			{WORLD_CITIES.map((city) => {
				const { timeStr, dateStr } = cityTime(city.tz);
				return (
					<div key={city.name} className="os-clock-city">
						<div className="os-clock-city-name">{city.name}</div>
						<div className="os-clock-city-time">{timeStr}</div>
						<div className="os-clock-city-date">{dateStr}</div>
					</div>
				);
			})}
		</div>
	);
}

// ── Alarms tab ────────────────────────────────────────────────────────────────

function AlarmsTab() {
	const [alarms,    setAlarms]    = useState(loadAlarms);
	const [newTime,   setNewTime]   = useState("07:00");
	const [newLabel,  setNewLabel]  = useState("");
	const [newRepeat, setNewRepeat] = useState("once");
	// AlarmsTab refreshes its display whenever the user edits the list.
	// Global alarm firing is handled by the ClockApp root component's interval
	// so alarms fire even when this tab is not active.

	const addAlarm = () => {
		if (!newTime) return;
		const alarm = {
			id:      Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
			time:    newTime,
			label:   newLabel.trim().slice(0, 80),
			repeat:  newRepeat,
			enabled: true,
		};
		const next = [...alarms, alarm];
		setAlarms(next);
		saveAlarms(next);
		setNewLabel("");
	};

	const toggleAlarm = (id) => {
		const next = alarms.map((a) => a.id === id ? { ...a, enabled: !a.enabled } : a);
		setAlarms(next);
		saveAlarms(next);
	};

	const removeAlarm = (id) => {
		const next = alarms.filter((a) => a.id !== id);
		setAlarms(next);
		saveAlarms(next);
	};

	return (
		<div>
			{/* Add alarm row */}
			<div className="os-clock-alarm-add">
				<input
					type="time"
					value={newTime}
					onChange={(e) => setNewTime(e.target.value)}
					aria-label="Alarm time"
				/>
				<input
					type="text"
					placeholder="Label (optional)"
					value={newLabel}
					maxLength={80}
					onChange={(e) => setNewLabel(e.target.value)}
					onKeyDown={(e) => { if (e.key === "Enter") addAlarm(); }}
				/>
				<select value={newRepeat} onChange={(e) => setNewRepeat(e.target.value)} aria-label="Repeat">
					<option value="once">Once</option>
					<option value="daily">Daily</option>
					<option value="weekdays">Weekdays</option>
					<option value="weekends">Weekends</option>
				</select>
				<button className="os-clock-add-btn" onClick={addAlarm}>Add</button>
			</div>

			{/* Alarm list */}
			<div className="os-clock-alarm-list">
				{alarms.length === 0 && (
					<p className="os-clock-empty">No alarms set.</p>
				)}
				{alarms.map((alarm) => (
					<div
						key={alarm.id}
						className="os-clock-alarm-item"
						style={{ opacity: alarm.enabled ? 1 : 0.45 }}
					>
						<div>
							<div className="os-clock-alarm-time">{alarm.time}</div>
							<div className="os-clock-alarm-label">
								{alarm.label || "Alarm"}&ensp;&middot;&ensp;{alarm.repeat}
							</div>
						</div>
						<div className="os-clock-alarm-actions">
							<button
								className="os-clock-btn os-clock-btn-sm"
								onClick={() => toggleAlarm(alarm.id)}
							>
								{alarm.enabled ? "Off" : "On"}
							</button>
							<button
								className="os-clock-btn os-clock-btn-sm os-danger"
								onClick={() => removeAlarm(alarm.id)}
							>
								Delete
							</button>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}

// ── Timer tab ─────────────────────────────────────────────────────────────────

function TimerTab() {
	const [hh,        setHh]        = useState(0);
	const [mm,        setMm]        = useState(5);
	const [ss,        setSs]        = useState(0);
	const [remaining, setRemaining] = useState(null);   // ms, null = not started
	const [running,   setRunning]   = useState(false);
	const [done,      setDone]      = useState(false);
	const endRef     = useRef(null);
	const intervalRef = useRef(null);

	const totalMs = () => ((hh * 3600) + (mm * 60) + ss) * 1000;

	const startTimer = () => {
		const ms = remaining !== null ? remaining : totalMs();
		if (ms <= 0) return;
		endRef.current = Date.now() + ms;
		setRunning(true);
		setDone(false);
	};

	const pauseTimer = () => {
		setRunning(false);
	};

	const resetTimer = () => {
		setRunning(false);
		setRemaining(null);
		setDone(false);
	};

	useEffect(() => {
		if (running) {
			intervalRef.current = setInterval(() => {
				const r = endRef.current - Date.now();
				if (r <= 0) {
					setRemaining(0);
					setRunning(false);
					setDone(true);
					clearInterval(intervalRef.current);
					intervalRef.current = null;
					fireNotify("Timer", "Time’s up!");
				} else {
					setRemaining(r);
				}
			}, 100);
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

	const displayMs  = remaining !== null ? remaining : totalMs();
	const displayStr = fmtTimer(displayMs);

	const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, parseInt(n) || 0));

	return (
		<div style={{ textAlign: "center" }}>
			{/* Time inputs — only shown before timer starts */}
			{!running && remaining === null && !done && (
				<div className="os-clock-timer-inputs">
					<div className="os-clock-timer-field">
						<label>Hours</label>
						<input
							type="number"
							min="0" max="23"
							value={hh}
							onChange={(e) => setHh(clamp(e.target.value, 0, 23))}
						/>
					</div>
					<span className="os-clock-timer-sep">:</span>
					<div className="os-clock-timer-field">
						<label>Min</label>
						<input
							type="number"
							min="0" max="59"
							value={mm}
							onChange={(e) => setMm(clamp(e.target.value, 0, 59))}
						/>
					</div>
					<span className="os-clock-timer-sep">:</span>
					<div className="os-clock-timer-field">
						<label>Sec</label>
						<input
							type="number"
							min="0" max="59"
							value={ss}
							onChange={(e) => setSs(clamp(e.target.value, 0, 59))}
						/>
					</div>
				</div>
			)}

			{/* Big display */}
			<div
				className="os-clock-big-display"
				style={done ? { color: "var(--os-danger, #ef4444)" } : {}}
			>
				{done ? "Done!" : displayStr}
			</div>

			{/* Controls */}
			<div className="os-clock-controls">
				{done ? (
					<button className="os-clock-btn os-primary" onClick={resetTimer}>Reset</button>
				) : !running ? (
					<>
						<button
							className="os-clock-btn os-primary"
							onClick={startTimer}
							disabled={totalMs() === 0 && remaining === null}
						>
							{remaining !== null ? "Resume" : "Start"}
						</button>
						{remaining !== null && (
							<button className="os-clock-btn" onClick={resetTimer}>Reset</button>
						)}
					</>
				) : (
					<>
						<button className="os-clock-btn" onClick={pauseTimer}>Pause</button>
						<button className="os-clock-btn" onClick={resetTimer}>Reset</button>
					</>
				)}
			</div>
		</div>
	);
}

// ── Stopwatch tab ─────────────────────────────────────────────────────────────

function StopwatchTab() {
	const [elapsed, setElapsed] = useState(0);
	const [running, setRunning] = useState(false);
	const [laps,    setLaps]    = useState([]);
	const startRef  = useRef(null);
	const baseRef   = useRef(0);
	const rafRef    = useRef(null);

	// RAF tick — reads from refs only, so the callback reference is stable
	const tick = useCallback(() => {
		setElapsed(baseRef.current + (Date.now() - startRef.current));
		rafRef.current = requestAnimationFrame(tick);
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	const startWatch = () => {
		startRef.current  = Date.now();
		setRunning(true);
		rafRef.current = requestAnimationFrame(tick);
	};

	const pauseWatch = () => {
		if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
		baseRef.current = baseRef.current + (Date.now() - startRef.current);
		setRunning(false);
	};

	const resetWatch = () => {
		if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
		baseRef.current = 0;
		setElapsed(0);
		setRunning(false);
		setLaps([]);
	};

	const recordLap = () => {
		const now = baseRef.current + (Date.now() - (startRef.current ?? Date.now()));
		setLaps((ls) => [...ls, now]);
	};

	// Cleanup RAF on unmount
	useEffect(() => () => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
	}, []);

	return (
		<div style={{ textAlign: "center" }}>
			<div className="os-clock-big-display">{fmtStopwatch(elapsed)}</div>

			<div className="os-clock-controls">
				{!running ? (
					<button className="os-clock-btn os-primary" onClick={startWatch}>
						{elapsed > 0 ? "Resume" : "Start"}
					</button>
				) : (
					<>
						<button className="os-clock-btn" onClick={pauseWatch}>Pause</button>
						<button className="os-clock-btn" onClick={recordLap}>Lap</button>
					</>
				)}
				{(elapsed > 0 || laps.length > 0) && (
					<button className="os-clock-btn" onClick={resetWatch}>Reset</button>
				)}
			</div>

			{laps.length > 0 && (
				<div className="os-clock-laps">
					{laps.map((lapMs, i) => {
						const prev  = i > 0 ? laps[i - 1] : 0;
						const delta = lapMs - prev;
						return (
							<div key={i} className="os-clock-lap">
								<span className="os-clock-lap-num">Lap {i + 1}</span>
								<span className="os-clock-lap-delta">{fmtStopwatch(delta)}</span>
								<span className="os-clock-lap-total">{fmtStopwatch(lapMs)}</span>
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}

// ── Root component ────────────────────────────────────────────────────────────

export default function ClockApp({ windowId, props }) {
	const [tab, setTab] = useState("world");
	const [tick, setTick] = useState(0);
	const globalFiredRef = useRef(new Set());

	// 1-second ticker for the world clock
	useEffect(() => {
		const id = setInterval(() => setTick((n) => n + 1), 1000);
		return () => clearInterval(id);
	}, []);

	// Alarm checker — runs while the Clock window is open, regardless of active tab
	useEffect(() => {
		const checkAlarms = () => {
			const now    = new Date();
			const hhmm   = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
			const dayStr = now.toDateString();
			const current = loadAlarms();
			let changed = false;

			current.forEach((alarm) => {
				if (!alarm.enabled) return;
				if (alarm.time !== hhmm) return;
				const key = `${alarm.id}-${hhmm}-${dayStr}`;
				if (globalFiredRef.current.has(key)) return;
				globalFiredRef.current.add(key);
				fireNotify("Alarm", alarm.label || alarm.time);
				if (alarm.repeat === "once") {
					alarm.enabled = false;
					changed = true;
				}
			});

			if (changed) saveAlarms(current);
		};

		checkAlarms();
		const id = setInterval(checkAlarms, 10_000);
		return () => clearInterval(id);
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	const TABS = [
		{ id: "world",     label: "World Clock" },
		{ id: "alarms",    label: "Alarms"      },
		{ id: "timer",     label: "Timer"       },
		{ id: "stopwatch", label: "Stopwatch"   },
	];

	return (
		<div className="os-clock">
			{/* Tab bar */}
			<div className="os-clock-tabs">
				{TABS.map((t) => (
					<button
						key={t.id}
						className={`os-clock-tab${tab === t.id ? " os-active" : ""}`}
						onClick={() => setTab(t.id)}
					>
						{t.label}
					</button>
				))}
			</div>

			{/* Body */}
			<div className="os-clock-body">
				{tab === "world"     && <WorldClock tick={tick} />}
				{tab === "alarms"    && <AlarmsTab />}
				{tab === "timer"     && <TimerTab />}
				{tab === "stopwatch" && <StopwatchTab />}
			</div>
		</div>
	);
}
