// Toggleable desktop widgets pack for MathLabOS.
// Persisted in localStorage under "mathlabos-widgets-v1".
import { useEffect, useRef, useState } from "react";

const WIDGETS_KEY = "mathlabos-widgets-v1";

export const WIDGET_DEFS = [
	{ id: "clock", label: "Clock Widget" },
	{ id: "sticky", label: "Quick Sticky Note" },
	{ id: "pomodoro", label: "Pomodoro Mini-Timer" },
	{ id: "weather", label: "Weather Widget" },
	{ id: "monitor", label: "System Monitor" },
];

const DEFAULT_WIDGETS = {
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

	const anyOpen = cfg.clock || cfg.sticky || cfg.pomodoro || cfg.weather || cfg.monitor;
	if (!anyOpen) return null;

	return (
		<div className="os-widgets-layer">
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
