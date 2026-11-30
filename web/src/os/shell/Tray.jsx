// System tray: clock/date, battery, Wi-Fi, notification bell, quick settings.

import { useEffect, useRef, useState } from "react";
import { useNotifications, NotificationsPanel } from "./Notifications.jsx";
import { GRADIENTS } from "./Desktop.jsx";
import { usePerfMode } from "../perf.js";
import { Icon } from "../icons/OsIcon.jsx";

// ---- Clock ----------------------------------------------------------------

function useClock() {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), 10000);
		return () => clearInterval(id);
	}, []);
	return now;
}

// ---- Battery --------------------------------------------------------------

function useBattery() {
	const [battery, setBattery] = useState(null); // null = not supported
	useEffect(() => {
		if (!("getBattery" in navigator)) return;
		let bObj = null;
		function update() {
			setBattery({ level: bObj.level, charging: bObj.charging });
		}
		navigator.getBattery().then(b => {
			bObj = b;
			update();
			b.addEventListener("levelchange", update);
			b.addEventListener("chargingchange", update);
		}).catch(() => {});
		return () => {
			if (bObj) {
				bObj.removeEventListener("levelchange", update);
				bObj.removeEventListener("chargingchange", update);
			}
		};
	}, []);
	return battery;
}

// ---- Wi-Fi ----------------------------------------------------------------

function useOnline() {
	const [online, setOnline] = useState(() => navigator.onLine);
	useEffect(() => {
		const on = () => setOnline(true);
		const off = () => setOnline(false);
		window.addEventListener("online", on);
		window.addEventListener("offline", off);
		return () => {
			window.removeEventListener("online", on);
			window.removeEventListener("offline", off);
		};
	}, []);
	return online;
}

// ---- Quick settings -------------------------------------------------------

const SHELL_KEY = "mathlabos-shell-v1";

function loadShellPref(key, fallback) {
	try {
		const all = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}");
		return key in all ? all[key] : fallback;
	} catch { return fallback; }
}
function saveShellPref(key, value) {
	try {
		const all = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}");
		all[key] = value;
		localStorage.setItem(SHELL_KEY, JSON.stringify(all));
	} catch {}
}

function QuickSettings({ wallpaper, onChangeWallpaper, onClose, autoHide, onAutoHideChange }) {
	const [perfMode, setPM] = usePerfMode();
	const [volume, setVolume] = useState(() => Number(loadShellPref("volume", 80)));
	const [brightness, setBrightness] = useState(() => Number(loadShellPref("brightness", 100)));
	const [theme, setTheme] = useState(() => document.documentElement.getAttribute("data-theme") ?? "dark");

	function changeTheme(t) {
		setTheme(t);
		document.documentElement.setAttribute("data-theme", t);
		saveShellPref("theme", t);
	}

	function changeVolume(v) {
		setVolume(v);
		saveShellPref("volume", v);
		window.mathlabosVolume = v / 100;
	}

	function changeBrightness(v) {
		setBrightness(v);
		saveShellPref("brightness", v);
		document.documentElement.style.setProperty("--os-brightness", (v / 100).toFixed(2));
	}

	function changePerfMode(m) {
		setPM(m); // setPM is the global setPerfMode returned by usePerfMode
	}

	const wp = wallpaper ?? { type: "gradient", index: 0 };

	return (
		<div className="os-quick-settings" role="dialog" aria-label="Quick settings">
			<div className="os-qs-section">
				<div className="os-qs-label">Theme</div>
				<div className="os-qs-row">
					<button
						className={"os-qs-chip" + (theme === "dark" ? " active" : "")}
						onClick={() => changeTheme("dark")}
					>Dark</button>
					<button
						className={"os-qs-chip" + (theme === "light" ? " active" : "")}
						onClick={() => changeTheme("light")}
					>Light</button>
				</div>
			</div>

			<div className="os-qs-section">
				<div className="os-qs-label">Volume</div>
				<input
					type="range"
					className="os-qs-slider"
					min={0}
					max={100}
					value={volume}
					onChange={e => changeVolume(Number(e.target.value))}
					aria-label="Volume"
				/>
				<span className="os-qs-volume-val">{volume}%</span>
			</div>

			<div className="os-qs-section">
				<div className="os-qs-label">Brightness</div>
				<input
					type="range"
					className="os-qs-slider"
					min={50}
					max={100}
					value={brightness}
					onChange={e => changeBrightness(Number(e.target.value))}
					aria-label="Brightness"
				/>
				<span className="os-qs-volume-val">{brightness}%</span>
			</div>

			<div className="os-qs-section">
				<div className="os-qs-label">Wallpaper</div>
				<div className="os-qs-swatches">
					{GRADIENTS.map((g, i) => (
						<button
							key={i}
							className={"os-qs-swatch" + (wp.type === "gradient" && wp.index === i ? " active" : "")}
							style={{ background: g }}
							onClick={() => { onChangeWallpaper?.({ type: "gradient", index: i }); onClose(); }}
							aria-label={"Wallpaper " + (i + 1)}
						/>
					))}
				</div>
			</div>

			<div className="os-qs-section">
				<div className="os-qs-label">Performance</div>
				<div className="os-qs-row">
					{["low", "balanced", "high"].map(m => (
						<button
							key={m}
							className={"os-qs-chip" + (perfMode === m ? " active" : "")}
							onClick={() => changePerfMode(m)}
						>
							{m.charAt(0).toUpperCase() + m.slice(1)}
						</button>
					))}
				</div>
			</div>

			<div className="os-qs-section">
				<div className="os-qs-label">Auto-hide shelf</div>
				<div className="os-qs-row">
					<button
						className={"os-qs-chip" + (autoHide ? " active" : "")}
						onClick={() => onAutoHideChange?.(!autoHide)}
						aria-label={autoHide ? "Auto-hide shelf on" : "Auto-hide shelf off"}
						aria-pressed={autoHide}
					>
						{autoHide ? "On" : "Off"}
					</button>
				</div>
			</div>
		</div>
	);
}

// ---- Main tray component ---------------------------------------------------

export default function Tray({ wallpaper, onChangeWallpaper, autoHide, onAutoHideChange }) {
	const now = useClock();
	const battery = useBattery();
	const online = useOnline();
	const { unread } = useNotifications();
	const [notifOpen, setNotifOpen] = useState(false);
	const [qsOpen, setQsOpen] = useState(false);
	const trayRef = useRef(null);

	// Apply saved volume and brightness on mount
	useEffect(() => {
		const vol = Number(loadShellPref("volume", 80));
		window.mathlabosVolume = vol / 100;
		const bright = Number(loadShellPref("brightness", 100));
		document.documentElement.style.setProperty("--os-brightness", (bright / 100).toFixed(2));
	}, []);

	// Close panels on outside click
	useEffect(() => {
		if (!notifOpen && !qsOpen) return;
		function onDown(e) {
			if (!trayRef.current?.contains(e.target)) {
				setNotifOpen(false);
				setQsOpen(false);
			}
		}
		document.addEventListener("mousedown", onDown);
		return () => document.removeEventListener("mousedown", onDown);
	}, [notifOpen, qsOpen]);

	const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
	const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
	const timeStr = timeFmt.format(now);
	const dateStr = dateFmt.format(now);

	const battPct = battery ? Math.round(battery.level * 100) : null;

	return (
		<div className="os-tray" ref={trayRef}>
			{/* Wi-Fi / online indicator */}
			<button
				className={"os-tray-btn os-tray-wifi" + (online ? "" : " os-tray-offline")}
				aria-label={online ? "Connected" : "Offline"}
				title={online ? "Online" : "Offline"}
				onClick={() => { setQsOpen(v => !v); setNotifOpen(false); }}
			>
				{online ? (
					<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<path d="M1 9l2 2c5.1-5.1 13.4-5.1 18.5 0l2-2C18.1 3.6 7 3.6 1 9zm8 8l3 3 3-3c-1.6-1.6-4.3-1.6-5.9 0zm-4-4l2 2c2.8-2.8 7.4-2.8 10.2 0l2-2C15.5 9.5 8.6 9.5 5 13z"/>
					</svg>
				) : (
					<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<path d="M22.6 11.1L20 8.5C15.5 4.1 8.9 3.6 3.9 7.3L1.4 4.8 0 6.2l3.1 3.1C.8 11.5-.1 14.4 0 17.5l2-.1c-.1-2.5.7-5 2.3-7L7 13c-1.1 1.4-1.7 3.2-1.7 5H7.3c0-1.5.5-2.9 1.4-4l2.5 2.5c-.7.9-1.1 2-1.1 3.1h2c0-.8.3-1.6.8-2.3L15 19.4c.3.3.3.8 0 1.1-.3.3-.8.3-1.1 0l-1.4 1.4c1 1 2.6 1 3.5 0 .6-.6.9-1.4.9-2.1L19.1 22l1.4-1.4-18-18L1.1 4l20.1 20.1L22.6 12.5l-1.5-1.4zm-3.4-1.5L17 11.8c-1.3-1.3-2.9-2.1-4.5-2.4L10.2 7c3.3-.4 6.7.9 9 3.6z"/>
					</svg>
				)}
			</button>

			{/* Battery */}
			{battery !== null && (
				<span
					className={"os-tray-battery" + (battery.charging ? " os-tray-charging" : "")}
					aria-label={`Battery ${battPct}%${battery.charging ? " charging" : ""}`}
					title={`Battery: ${battPct}%${battery.charging ? " (charging)" : ""}`}
				>
					<span className="os-battery-bar" style={{ "--pct": battPct + "%" }} />
					<span className="os-battery-label">{battPct}%</span>
				</span>
			)}

			{/* Notification bell */}
			<button
				className="os-tray-btn os-tray-bell"
				aria-label={unread > 0 ? `${unread} unread notifications` : "Notifications"}
				onClick={() => { setNotifOpen(v => !v); setQsOpen(false); }}
			>
				<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.1-2.1-5.6-5-6.3V4c0-.8-.7-1.5-1.5-1.5S10 3.2 10 4v.7C7.1 5.4 5 7.9 5 11v5l-2 2v1h18v-1l-2-2z"/>
				</svg>
				{unread > 0 && (
					<span className="os-tray-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>
				)}
			</button>

			{/* Clock */}
			<button
				className="os-tray-clock"
				onClick={() => { setQsOpen(v => !v); setNotifOpen(false); }}
				aria-label="Quick settings"
			>
				<span className="os-tray-time">{timeStr}</span>
				<span className="os-tray-date">{dateStr}</span>
			</button>

			{/* Popovers */}
			{notifOpen && (
				<div className="os-tray-popover os-tray-popover-left">
					<NotificationsPanel onClose={() => setNotifOpen(false)} />
				</div>
			)}
			{qsOpen && (
				<div className="os-tray-popover">
					<QuickSettings
						wallpaper={wallpaper}
						onChangeWallpaper={onChangeWallpaper}
						onClose={() => setQsOpen(false)}
						autoHide={autoHide}
						onAutoHideChange={onAutoHideChange}
					/>
				</div>
			)}
		</div>
	);
}
