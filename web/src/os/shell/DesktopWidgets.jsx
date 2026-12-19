// Toggleable desktop widgets pack for MathLabOS.
// Persisted in localStorage under "mathlabos-widgets-v1".
import { useEffect, useRef, useState } from "react";

const WIDGETS_KEY = "mathlabos-widgets-v1";
const BELL_LABELS_KEY = "mathlabos-bell-labels-v1";

export const DEFAULT_BELL_SCHEDULE = [
	{ id: "1", start: "09:00", end: "09:54", label: "Period 1" },
	{ id: "2", start: "09:55", end: "10:47", label: "Period 2" },
	{ id: "3", start: "10:48", end: "12:45", label: "Period 3" },
	{ id: "4", start: "12:46", end: "13:38", label: "Period 4" },
	{ id: "5", start: "13:39", end: "14:31", label: "Period 5" },
	{ id: "6", start: "14:32", end: "15:24", label: "Period 6" },
	{ id: "7", start: "15:25", end: "16:15", label: "Period 7" },
];

export function loadBellLabels() {
	try {
		const raw = JSON.parse(localStorage.getItem(BELL_LABELS_KEY) || "{}");
		return raw && typeof raw === "object" ? raw : {};
	} catch {
		return {};
	}
}

export function saveBellLabels(labels) {
	try {
		localStorage.setItem(BELL_LABELS_KEY, JSON.stringify(labels || {}));
		window.dispatchEvent(new CustomEvent("mathlabos-bell-labels", { detail: labels || {} }));
	} catch {}
}

function parseHHMM(str) {
	const [h, m] = String(str || "00:00").split(":").map(Number);
	return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function computeBellStatus(schedule, now = new Date()) {
	const list = Array.isArray(schedule) && schedule.length ? schedule : DEFAULT_BELL_SCHEDULE;
	const nowMins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

	for (let i = 0; i < list.length; i++) {
		const p = list[i];
		const startM = parseHHMM(p.start);
		const endM = parseHHMM(p.end);
		if (nowMins >= startM && nowMins < endM) {
			const left = Math.max(1, Math.ceil(endM - nowMins));
			const pct = Math.min(100, Math.max(0, ((nowMins - startM) / Math.max(1, endM - startM)) * 100));
			return {
				status: "in-period",
				current: p,
				next: list[i + 1] || null,
				minsLeft: left,
				progressPct: pct,
				pillText: `${p.label} • ${left}m left`,
			};
		}
		if (nowMins < startM) {
			const until = Math.max(1, Math.ceil(startM - nowMins));
			return {
				status: "before-period",
				current: null,
				next: p,
				minsUntil: until,
				progressPct: 0,
				pillText: `Next: ${p.label} in ${until}m`,
			};
		}
	}

	return {
		status: "done",
		current: null,
		next: null,
		progressPct: 100,
		pillText: "School Day Done",
	};
}

export function useBellSchedule() {
	const [serverSchedule, setServerSchedule] = useState(null);
	const [customLabels, setCustomLabels] = useState(loadBellLabels);
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		let cancelled = false;
		async function fetchConfig() {
			try {
				const res = await fetch("/api/config", { cache: "no-store" });
				if (!res.ok || cancelled) return;
				const data = await res.json().catch(() => null);
				const bs = data?.bellSchedule;
				const rawPeriods = Array.isArray(bs) ? bs : (Array.isArray(bs?.periods) ? bs.periods : null);
				if (!cancelled && rawPeriods) {
					setServerSchedule(
						bs && !Array.isArray(bs) && bs.enabled === false
							? []
							: rawPeriods.map((p, idx) => ({
								id: String(p.id ?? idx + 1),
								start: p.start,
								end: p.end,
								label: p.label || `Period ${idx + 1}`,
							}))
					);
				}
			} catch {}
		}
		fetchConfig();
		const cfgTimer = setInterval(fetchConfig, 5 * 60 * 1000);
		window.addEventListener("mathlabos-bell-updated", fetchConfig);
		return () => {
			cancelled = true;
			clearInterval(cfgTimer);
			window.removeEventListener("mathlabos-bell-updated", fetchConfig);
		};
	}, []);

	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), 10000);
		return () => clearInterval(id);
	}, []);

	useEffect(() => {
		function syncLabels() {
			setCustomLabels(loadBellLabels());
		}
		window.addEventListener("mathlabos-bell-labels", syncLabels);
		window.addEventListener("storage", syncLabels);
		return () => {
			window.removeEventListener("mathlabos-bell-labels", syncLabels);
			window.removeEventListener("storage", syncLabels);
		};
	}, []);

	const base = serverSchedule || DEFAULT_BELL_SCHEDULE;
	const schedule = base.map((p, idx) => {
		const key = String(p.id ?? idx + 1);
		const custom = typeof customLabels[key] === "string" ? customLabels[key].trim() : "";
		return { ...p, id: key, defaultLabel: p.label, label: custom || p.label };
	});

	const bell = computeBellStatus(schedule, now);
	return { schedule, bell, customLabels };
}

export const WIDGET_DEFS = [
	{ id: "bell", label: "Bell Countdown" },
	{ id: "clock", label: "Clock Widget" },
	{ id: "sticky", label: "Quick Sticky Note" },
	{ id: "pomodoro", label: "Pomodoro Mini-Timer" },
	{ id: "weather", label: "Weather Widget" },
	{ id: "monitor", label: "System Monitor" },
];

const DEFAULT_WIDGETS = {
	bell: true,
	clock: false,
	sticky: false,
	pomodoro: false,
	weather: false,
	monitor: false,
	clockMode: "digital",
	stickyText: "",
	tempUnit: "F",
};

export function loadWidgetsConfig() {
	try {
		const raw = localStorage.getItem(WIDGETS_KEY);
		const parsed = raw ? JSON.parse(raw) : {};
		return { ...DEFAULT_WIDGETS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
	} catch {
		return { ...DEFAULT_WIDGETS };
	}
}

export function saveWidgetsConfig(patch) {
	const next = { ...loadWidgetsConfig(), ...patch };
	try {
		localStorage.setItem(WIDGETS_KEY, JSON.stringify(next));
		window.dispatchEvent(new CustomEvent("mathlabos-widgets", { detail: next }));
	} catch {}
	return next;
}

function ClockWidget({ mode, onToggleMode, onClose }) {
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(id);
	}, []);

	const sec = now.getSeconds();
	const min = now.getMinutes();
	const hr = now.getHours() % 12;
	const secDeg = sec * 6;
	const minDeg = min * 6 + sec * 0.1;
	const hrDeg = hr * 30 + min * 0.5;

	return (
		<div className="os-widget-card" role="region" aria-label="Clock widget">
			<div className="os-widget-head">
				<span className="os-widget-title">Clock</span>
				<div className="os-widget-actions">
					<button type="button" className="os-widget-pill" onClick={onToggleMode}>
						{mode === "analog" ? "Digital" : "Analog"}
					</button>
					<button type="button" className="os-widget-close" onClick={onClose} aria-label="Hide Clock widget">×</button>
				</div>
			</div>
			{mode === "analog" ? (
				<div className="os-widget-clock-analog">
					<svg width="96" height="96" viewBox="0 0 100 100" aria-hidden="true">
						<circle cx="50" cy="50" r="45" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
						{[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
							<line
								key={deg}
								x1="50"
								y1="10"
								x2="50"
								y2={deg % 90 === 0 ? "16" : "13"}
								stroke="rgba(255,255,255,0.55)"
								strokeWidth={deg % 90 === 0 ? "2" : "1"}
								transform={`rotate(${deg} 50 50)`}
							/>
						))}
						<line x1="50" y1="50" x2="50" y2="26" stroke="#fff" strokeWidth="3" strokeLinecap="round" transform={`rotate(${hrDeg} 50 50)`} />
						<line x1="50" y1="50" x2="50" y2="18" stroke="#fff" strokeWidth="2" strokeLinecap="round" transform={`rotate(${minDeg} 50 50)`} />
						<line x1="50" y1="54" x2="50" y2="14" stroke="#8ab4f8" strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${secDeg} 50 50)`} />
						<circle cx="50" cy="50" r="3" fill="#8ab4f8" />
					</svg>
				</div>
			) : (
				<div className="os-widget-clock-digital">
					<div className="os-widget-clock-time">
						{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
					</div>
					<div className="os-widget-clock-date">
						{now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
					</div>
				</div>
			)}
		</div>
	);
}

function StickyWidget({ text, onChange, onClose }) {
	return (
		<div className="os-widget-card os-widget-sticky" role="region" aria-label="Quick sticky note">
			<div className="os-widget-head">
				<span className="os-widget-title">Sticky Note</span>
				<div className="os-widget-actions">
					{text && (
						<button type="button" className="os-widget-pill" onClick={() => onChange("")}>
							Clear
						</button>
					)}
					<button type="button" className="os-widget-close" onClick={onClose} aria-label="Hide Sticky Note">×</button>
				</div>
			</div>
			<textarea
				className="os-widget-sticky-input"
				rows={4}
				value={text}
				onChange={(e) => onChange(e.target.value)}
				placeholder="Jot down a quick note…"
				aria-label="Quick sticky note text"
			/>
		</div>
	);
}

function PomodoroWidget({ onClose }) {
	const [isBreak, setIsBreak] = useState(false);
	const [running, setRunning] = useState(false);
	const [secondsLeft, setSecondsLeft] = useState(25 * 60);

	useEffect(() => {
		if (!running) return;
		const id = setInterval(() => {
			setSecondsLeft((prev) => {
				if (prev <= 1) {
					setRunning(false);
					const nextBreak = !isBreak;
					setIsBreak(nextBreak);
					return (nextBreak ? 5 : 25) * 60;
				}
				return prev - 1;
			});
		}, 1000);
		return () => clearInterval(id);
	}, [running, isBreak]);

	function switchMode(breakMode) {
		setRunning(false);
		setIsBreak(breakMode);
		setSecondsLeft((breakMode ? 5 : 25) * 60);
	}

	const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
	const ss = String(secondsLeft % 60).padStart(2, "0");

	return (
		<div className="os-widget-card" role="region" aria-label="Pomodoro timer">
			<div className="os-widget-head">
				<span className="os-widget-title">Pomodoro · {isBreak ? "Break" : "Focus"}</span>
				<button type="button" className="os-widget-close" onClick={onClose} aria-label="Hide Pomodoro timer">×</button>
			</div>
			<div className="os-widget-pomo-time">{mm}:{ss}</div>
			<div className="os-widget-pomo-controls">
				<button type="button" className="os-widget-pill" onClick={() => setRunning((r) => !r)}>
					{running ? "Pause" : "Start"}
				</button>
				<button type="button" className="os-widget-pill" onClick={() => switchMode(isBreak)}>
					Reset
				</button>
				<button type="button" className="os-widget-pill" onClick={() => switchMode(!isBreak)}>
					{isBreak ? "Focus" : "Break"}
				</button>
			</div>
		</div>
	);
}

const WEATHER_CONDITIONS = [
	{ icon: "☀️", label: "Clear Sky", tempF: 72 },
	{ icon: "⛅", label: "Partly Cloudy", tempF: 68 },
	{ icon: "🌤️", label: "Mostly Sunny", tempF: 75 },
	{ icon: "🌧️", label: "Light Rain", tempF: 61 },
];

function WeatherWidget({ unit, onToggleUnit, onClose }) {
	const [idx, setIdx] = useState(0);
	const current = WEATHER_CONDITIONS[idx % WEATHER_CONDITIONS.length];
	const temp = unit === "C" ? Math.round(((current.tempF - 32) * 5) / 9) : current.tempF;

	return (
		<div className="os-widget-card" role="region" aria-label="Weather widget">
			<div className="os-widget-head">
				<span className="os-widget-title">Weather</span>
				<div className="os-widget-actions">
					<button type="button" className="os-widget-pill" onClick={onToggleUnit}>°{unit}</button>
					<button type="button" className="os-widget-pill" onClick={() => setIdx((i) => i + 1)} title="Cycle forecast">↻</button>
					<button type="button" className="os-widget-close" onClick={onClose} aria-label="Hide Weather widget">×</button>
				</div>
			</div>
			<div className="os-widget-weather-row">
				<span className="os-widget-weather-icon" aria-hidden="true">{current.icon}</span>
				<div>
					<div className="os-widget-weather-temp">{temp}°{unit}</div>
					<div className="os-widget-weather-desc">{current.label} · Local</div>
				</div>
			</div>
		</div>
	);
}

function SystemMonitorWidget({ onClose }) {
	const [fps, setFps] = useState(60);
	const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
	const [memText, setMemText] = useState("—");
	const framesRef = useRef(0);
	const lastRef = useRef(performance.now());

	useEffect(() => {
		let rafId;
		function tick(now) {
			framesRef.current += 1;
			if (now - lastRef.current >= 1000) {
				setFps(Math.round((framesRef.current * 1000) / (now - lastRef.current)));
				framesRef.current = 0;
				lastRef.current = now;
				if (performance.memory) {
					const mb = Math.round(performance.memory.usedJSHeapSize / 1048576);
					setMemText(`${mb} MB`);
				} else if (navigator.deviceMemory) {
					setMemText(`${navigator.deviceMemory} GB`);
				}
			}
			rafId = requestAnimationFrame(tick);
		}
		rafId = requestAnimationFrame(tick);
		const onLine = () => setOnline(true);
		const offLine = () => setOnline(false);
		window.addEventListener("online", onLine);
		window.addEventListener("offline", offLine);
		return () => {
			cancelAnimationFrame(rafId);
			window.removeEventListener("online", onLine);
			window.removeEventListener("offline", offLine);
		};
	}, []);

	return (
		<div className="os-widget-card" role="region" aria-label="System monitor widget">
			<div className="os-widget-head">
				<span className="os-widget-title">System Monitor</span>
				<button type="button" className="os-widget-close" onClick={onClose} aria-label="Hide System Monitor">×</button>
			</div>
			<div className="os-widget-monitor-grid">
				<div>
					<div className="os-widget-monitor-label">FPS</div>
					<div className="os-widget-monitor-val">{fps}</div>
				</div>
				<div>
					<div className="os-widget-monitor-label">Memory</div>
					<div className="os-widget-monitor-val">{memText}</div>
				</div>
				<div>
					<div className="os-widget-monitor-label">Status</div>
					<div className={"os-widget-monitor-val " + (online ? "is-ok" : "is-off")}>
						{online ? "Online" : "Offline"}
					</div>
				</div>
			</div>
		</div>
	);
}

function BellCountdownWidget({ onClose }) {
	const { schedule, bell, customLabels } = useBellSchedule();
	const [editing, setEditing] = useState(false);

	function updateLabel(id, val) {
		const next = { ...customLabels, [id]: val };
		saveBellLabels(next);
	}

	return (
		<div className="os-widget-card os-widget-bell" role="region" aria-label="Bell countdown widget">
			<div className="os-widget-head">
				<span className="os-widget-title">Bell Schedule</span>
				<div className="os-widget-actions">
					<button type="button" className="os-widget-pill" onClick={() => setEditing((v) => !v)}>
						{editing ? "Done" : "Edit"}
					</button>
					<button type="button" className="os-widget-close" onClick={onClose} aria-label="Hide Bell Countdown">×</button>
				</div>
			</div>
			<div className="os-widget-bell-status">{bell.pillText}</div>
			{bell.status === "in-period" && (
				<div className="os-widget-bell-bar" aria-hidden="true">
					<div className="os-widget-bell-fill" style={{ width: `${bell.progressPct}%` }} />
				</div>
			)}
			<div className="os-widget-bell-sub">
				{bell.current
					? `${bell.current.start} – ${bell.current.end}`
					: bell.next
						? `Starts at ${bell.next.start}`
						: schedule.length === 0
							? "Bell schedule disabled"
							: `All ${schedule.length} periods complete`}
			</div>
			{editing && (
				<div className="os-widget-bell-edit">
					{schedule.map((p) => (
						<div key={p.id} className="os-widget-bell-edit-row">
							<span className="os-widget-bell-time">{p.start}</span>
							<input
								type="text"
								className="os-widget-bell-input"
								value={customLabels[p.id] ?? ""}
								placeholder={p.defaultLabel}
								maxLength={28}
								onChange={(e) => updateLabel(p.id, e.target.value)}
								aria-label={`Custom label for ${p.defaultLabel}`}
							/>
						</div>
					))}
				</div>
			)}
		</div>
	);
}

export default function DesktopWidgets() {
	const [cfg, setCfg] = useState(loadWidgetsConfig);

	useEffect(() => {
		function sync() {
			setCfg(loadWidgetsConfig());
		}
		window.addEventListener("mathlabos-widgets", sync);
		window.addEventListener("storage", sync);
		return () => {
			window.removeEventListener("mathlabos-widgets", sync);
			window.removeEventListener("storage", sync);
		};
	}, []);

	const anyOpen = cfg.bell || cfg.clock || cfg.sticky || cfg.pomodoro || cfg.weather || cfg.monitor;
	if (!anyOpen) return null;

	return (
		<div className="os-widgets-layer">
			{cfg.bell && (
				<BellCountdownWidget onClose={() => setCfg(saveWidgetsConfig({ bell: false }))} />
			)}
			{cfg.clock && (
				<ClockWidget
					mode={cfg.clockMode}
					onToggleMode={() => setCfg(saveWidgetsConfig({ clockMode: cfg.clockMode === "analog" ? "digital" : "analog" }))}
					onClose={() => setCfg(saveWidgetsConfig({ clock: false }))}
				/>
			)}
			{cfg.weather && (
				<WeatherWidget
					unit={cfg.tempUnit}
					onToggleUnit={() => setCfg(saveWidgetsConfig({ tempUnit: cfg.tempUnit === "F" ? "C" : "F" }))}
					onClose={() => setCfg(saveWidgetsConfig({ weather: false }))}
				/>
			)}
			{cfg.pomodoro && (
				<PomodoroWidget onClose={() => setCfg(saveWidgetsConfig({ pomodoro: false }))} />
			)}
			{cfg.sticky && (
				<StickyWidget
					text={cfg.stickyText}
					onChange={(stickyText) => setCfg(saveWidgetsConfig({ stickyText }))}
					onClose={() => setCfg(saveWidgetsConfig({ sticky: false }))}
				/>
			)}
			{cfg.monitor && (
				<SystemMonitorWidget onClose={() => setCfg(saveWidgetsConfig({ monitor: false }))} />
			)}
		</div>
	);
}
