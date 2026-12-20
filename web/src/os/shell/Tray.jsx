import { formatClockTime, formatClockDate } from "./clockPrefs.js";
// System tray: clock/date, battery, Wi-Fi, notification bell, quick settings, calendar.

import { useEffect, useRef, useState } from "react";
import { useNotifications, NotificationsPanel } from "./Notifications.jsx";
import { Icon } from "../icons/OsIcon.jsx";
import { useWindows } from "../windows/WindowManager.jsx";
import { chatRealtime } from "../../chat2/ChatRealtime.js";
import "./trayPanel.css";

// ---- Clock ----------------------------------------------------------------

function useClock() {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const id = setInterval(() => setNow(new Date()), 1000);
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

// ---- Shell prefs ----------------------------------------------------------

const SHELL_KEY = "mathlabos-shell-v1";
const FOCUS_KEY = "mathlabos-focus-v1";

function loadFocusState() {
	try {
		const raw = JSON.parse(localStorage.getItem(FOCUS_KEY) || "null");
		if (!raw || typeof raw !== "object") return { active: false, durationMin: 25, endsAt: null };
		if (raw.active && raw.endsAt && Date.now() >= raw.endsAt) {
			return { active: false, durationMin: raw.durationMin || 25, endsAt: null };
		}
		return {
			active: Boolean(raw.active),
			durationMin: [15, 25, 45].includes(raw.durationMin) ? raw.durationMin : 25,
			endsAt: raw.endsAt || null,
		};
	} catch {
		return { active: false, durationMin: 25, endsAt: null };
	}
}

function saveFocusState(next) {
	try {
		localStorage.setItem(FOCUS_KEY, JSON.stringify(next));
		window.dispatchEvent(new CustomEvent("mathlabos-focus", { detail: next }));
	} catch {}
}

function useFocusMode() {
	const [focus, setFocus] = useState(loadFocusState);
	const [tick, setTick] = useState(0);

	useEffect(() => {
		function sync() {
			setFocus(loadFocusState());
		}
		window.addEventListener("mathlabos-focus", sync);
		window.addEventListener("storage", sync);
		return () => {
			window.removeEventListener("mathlabos-focus", sync);
			window.removeEventListener("storage", sync);
		};
	}, []);

	useEffect(() => {
		if (!focus.active) return undefined;
		const id = setInterval(() => {
			setTick((t) => t + 1);
			if (focus.endsAt && Date.now() >= focus.endsAt) {
				const off = { active: false, durationMin: focus.durationMin, endsAt: null };
				setFocus(off);
				saveFocusState(off);
			}
		}, 5000);
		return () => clearInterval(id);
	}, [focus.active, focus.endsAt, focus.durationMin]);

	const minsLeft = focus.active && focus.endsAt
		? Math.max(1, Math.ceil((focus.endsAt - Date.now()) / 60000))
		: focus.durationMin;

	function toggleFocus(durationOverride) {
		const dur = durationOverride ?? focus.durationMin;
		const next = focus.active && !durationOverride
			? { active: false, durationMin: dur, endsAt: null }
			: { active: true, durationMin: dur, endsAt: Date.now() + dur * 60000 };
		setFocus(next);
		saveFocusState(next);
	}

	function setDuration(dur) {
		const next = focus.active
			? { active: true, durationMin: dur, endsAt: Date.now() + dur * 60000 }
			: { active: false, durationMin: dur, endsAt: null };
		setFocus(next);
		saveFocusState(next);
	}

	void tick;
	return { focus, minsLeft, toggleFocus, setDuration };
}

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

// ---- Account from storage -------------------------------------------------

function readStoredAccount() {
	try {
		const a = JSON.parse(localStorage.getItem("mathlabos-account-v1") ?? "{}");
		return typeof a.username === "string" ? a.username : null;
	} catch { return null; }
}

// ---- Toggle tile ----------------------------------------------------------

function ToggleTile({ icon, label, active, onClick, disabled, title }) {
	return (
		<button
			className={"os-qs-tile" + (active ? " active" : "") + (disabled ? " disabled" : "")}
			onClick={disabled ? undefined : onClick}
			aria-pressed={disabled ? undefined : active}
			aria-label={label}
			title={title ?? label}
			disabled={disabled}
			type="button"
		>
			<span className="os-qs-tile-icon">{icon}</span>
			<span className="os-qs-tile-label">{label}</span>
		</button>
	);
}

// ---- Power menu -----------------------------------------------------------

function PowerMenu({ onClose, onLock }) {
	const [confirm, setConfirm] = useState(null); // null | "signout" | "restart"
	const [notice, setNotice] = useState(null);

	function doLock() {
		if (typeof onLock === "function") {
			onClose();
			onLock();
		} else {
			setNotice("Lock screen is not available.");
		}
	}

	function doSignOut() {
		onClose();
		window.dispatchEvent(new Event("mathlabos-signout"));
	}

	function doRestart() {
		onClose();
		window.location.reload();
	}

	if (confirm === "signout") {
		return (
			<div className="os-power-confirm">
				<p className="os-power-confirm-text">Sign out?</p>
				<div className="os-power-confirm-row">
					<button className="os-power-btn-primary" onClick={doSignOut} type="button">Sign out</button>
					<button className="os-power-btn-cancel" onClick={() => setConfirm(null)} type="button">Cancel</button>
				</div>
			</div>
		);
	}

	if (confirm === "restart") {
		return (
			<div className="os-power-confirm">
				<p className="os-power-confirm-text">Restart now?</p>
				<div className="os-power-confirm-row">
					<button className="os-power-btn-primary" onClick={doRestart} type="button">Restart</button>
					<button className="os-power-btn-cancel" onClick={() => setConfirm(null)} type="button">Cancel</button>
				</div>
			</div>
		);
	}

	return (
		<div className="os-power-menu" role="menu">
			{notice && <div className="os-power-notice" role="status">{notice}</div>}
			<button className="os-power-item" onClick={doLock} type="button" role="menuitem">
				<Icon name="lock" size={16} />
				<span>Lock</span>
			</button>
			<button className="os-power-item" onClick={() => setConfirm("signout")} type="button" role="menuitem">
				<span className="os-power-item-spacer" aria-hidden="true" />
				<span>Sign out</span>
			</button>
			<button className="os-power-item" onClick={() => setConfirm("restart")} type="button" role="menuitem">
				<span className="os-power-item-spacer" aria-hidden="true" />
				<span>Restart</span>
			</button>
			<button className="os-power-item os-power-item-cancel" onClick={onClose} type="button" role="menuitem">
				<span className="os-power-item-spacer" aria-hidden="true" />
				<span>Cancel</span>
			</button>
		</div>
	);
}

// ---- Quick Settings (ChromeOS-style) --------------------------------------

function QuickSettings({
	onClose, autoHide, onAutoHideChange,
	account, openApp, onLock,
	online, battery, now,
	focusState,
}) {
	const { dnd, toggleDnd: setNotificationsDnd } = useNotifications();
	const [volume, setVolume] = useState(() => Number(loadShellPref("volume", 80)));
	const [brightness, setBrightness] = useState(() => Number(loadShellPref("brightness", 100)));
	const [nightLight, setNightLight] = useState(() => Boolean(loadShellPref("nightLight", false)));
	const [highContrast, setHighContrast] = useState(() => Boolean(loadShellPref("highContrast", false)));
	const [airdropOpen, setAirdropOpen] = useState(false);
	const [airdropTo, setAirdropTo] = useState("");
	const [airdropTitle, setAirdropTitle] = useState("");
	const [airdropUrl, setAirdropUrl] = useState("");
	const [airdropStatus, setAirdropStatus] = useState("");
	const [powerMenuOpen, setPowerMenuOpen] = useState(false);
	const powerBtnRef = useRef(null);
	const powerMenuRef = useRef(null);

	// Apply night light class & CSS filter variable on the HTML root
	useEffect(() => {
		document.documentElement.classList.toggle("os-night-light", nightLight);
		document.documentElement.style.setProperty(
			"--os-night-filter",
			nightLight ? "sepia(0.25) saturate(1.1) brightness(0.9) hue-rotate(-8deg)" : "opacity(1)"
		);
	}, [nightLight]);

	// Apply high contrast class & CSS filter variable on the HTML root
	useEffect(() => {
		document.documentElement.classList.toggle("os-high-contrast", highContrast);
		document.documentElement.style.setProperty(
			"--os-contrast-filter",
			highContrast ? "contrast(1.4) saturate(0.7)" : "opacity(1)"
		);
	}, [highContrast]);

	// Close power menu on outside click
	useEffect(() => {
		if (!powerMenuOpen) return;
		function onDown(e) {
			if (
				!powerMenuRef.current?.contains(e.target) &&
				!powerBtnRef.current?.contains(e.target)
			) {
				setPowerMenuOpen(false);
			}
		}
		document.addEventListener("mousedown", onDown);
		return () => document.removeEventListener("mousedown", onDown);
	}, [powerMenuOpen]);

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

	function toggleDnd() {
		setNotificationsDnd(!dnd);
	}

	const [magnifier, setMagnifier] = useState(() => Boolean(loadShellPref("magnifier", false)));
	useEffect(() => {
		document.documentElement.classList.toggle("os-magnifier", magnifier);
	}, [magnifier]);

	function toggleMagnifier() {
		const v = !magnifier;
		setMagnifier(v);
		saveShellPref("magnifier", v);
	}

	function toggleNightLight() {
		const v = !nightLight;
		setNightLight(v);
		saveShellPref("nightLight", v);
	}

	function toggleHighContrast() {
		const v = !highContrast;
		setHighContrast(v);
		saveShellPref("highContrast", v);
	}

	const displayName = account ?? readStoredAccount() ?? "User";
	const initial = displayName.charAt(0).toUpperCase();

	const timeStr = formatClockTime(now);
	const battPct = battery ? Math.round(battery.level * 100) : null;

	return (
		<div className="os-quick-settings" role="dialog" aria-label="Quick settings">

			{/* Header: avatar + name + power */}
			<div className="os-qs-header">
				<div className="os-qs-avatar" aria-hidden="true">{initial}</div>
				<span className="os-qs-account-name">{displayName}</span>
				<div className="os-qs-power-wrap" ref={powerBtnRef}>
					<button
						className="os-qs-power-btn"
						aria-label="Power options"
						aria-expanded={powerMenuOpen}
						onClick={() => setPowerMenuOpen(v => !v)}
						type="button"
					>
						<Icon name="power" size={18} />
					</button>
					{powerMenuOpen && (
						<div className="os-qs-power-menu" ref={powerMenuRef}>
							<PowerMenu
								onClose={() => setPowerMenuOpen(false)}
								onLock={onLock}
							/>
						</div>
					)}
				</div>
			</div>

			{/* Toggle tiles — 2-column grid */}
			<div className="os-qs-tiles" role="group" aria-label="Quick toggles">
				<ToggleTile
					icon={<Icon name="wifi" size={20} />}
					label={online ? "Wi-Fi" : "Offline"}
					active={online}
					onClick={() => {}}
					title={online ? "Connected to internet" : "No internet connection"}
				/>
				<ToggleTile
					icon={<Icon name="bell" size={20} />}
					label="Do Not Disturb"
					active={dnd}
					onClick={toggleDnd}
				/>
				<ToggleTile
					icon={<span className="os-qs-tile-emoji" aria-hidden="true">&#128269;</span>}
					label="Magnifier"
					active={magnifier}
					onClick={toggleMagnifier}
					title="Zoom the desktop to 175%"
				/>
				<ToggleTile
					icon={<span className="os-qs-tile-emoji" aria-hidden="true">&#9728;</span>}
					label="Night Light"
					active={nightLight}
					onClick={toggleNightLight}
					title="Toggle warm colour filter"
				/>
				<ToggleTile
					icon={<span className="os-qs-tile-emoji" aria-hidden="true">&#10753;</span>}
					label="Accessibility"
					active={highContrast}
					onClick={toggleHighContrast}
					title="Toggle high contrast"
				/>
				<ToggleTile
					icon={<Icon name="camera" size={20} />}
					label="Screenshot"
					active={false}
					onClick={openApp ? () => { openApp("screenshot"); onClose(); } : undefined}
					disabled={!openApp}
					title={openApp ? "Open Screenshot app" : "Screenshot not available"}
				/>
				<ToggleTile
					icon={<span className="os-qs-tile-emoji" aria-hidden="true">&#127919;</span>}
					label={focusState.focus.active ? `Focus (${focusState.minsLeft}m)` : "Focus Mode"}
					active={focusState.focus.active}
					onClick={() => focusState.toggleFocus()}
					title="Block Games & Chat and silence chat notifications"
				/>
				<ToggleTile
					icon={<span className="os-qs-tile-emoji" aria-hidden="true">&#128225;</span>}
					label="AirDrop"
					active={airdropOpen}
					onClick={() => { setAirdropOpen(v => !v); setAirdropStatus(""); }}
					title="Share a link or note with nearby users"
				/>
			</div>

			{/* Focus Mode duration selector */}
			<div className="os-qs-section os-qs-section-compact">
				<div className="os-qs-label">Focus duration</div>
				<div className="os-qs-row">
					{[15, 25, 45].map(m => (
						<button
							key={m}
							type="button"
							className={"os-qs-chip" + (focusState.focus.durationMin === m ? " active" : "")}
							onClick={() => focusState.setDuration(m)}
						>
							{m}m
						</button>
					))}
				</div>
			</div>

			{/* Quick AirDrop Share */}
			{airdropOpen && (
				<form
					className="os-qs-airdrop-box"
					onSubmit={(e) => {
						e.preventDefault();
						const title = airdropTitle.trim() || "Shared item";
						const url = airdropUrl.trim();
						if (!url && !airdropTitle.trim()) return;
						const payload = {
							type: "airdrop_offer",
							from: account || readStoredAccount() || "User",
							to: airdropTo.trim() || "nearby",
							title,
							url: url || undefined,
							content: !url ? title : undefined,
						};
						chatRealtime.send(payload);
						setAirdropStatus("Sent via AirDrop!");
						setAirdropTitle("");
						setAirdropUrl("");
					}}
				>
					<div className="os-qs-label">Nearby AirDrop Share</div>
					<input
						type="text"
						className="os-qs-airdrop-input"
						placeholder="Recipient username (or blank for nearby)"
						value={airdropTo}
						onChange={(e) => setAirdropTo(e.target.value)}
					/>
					<input
						type="text"
						className="os-qs-airdrop-input"
						placeholder="Title or quick note"
						value={airdropTitle}
						onChange={(e) => setAirdropTitle(e.target.value)}
					/>
					<input
						type="text"
						className="os-qs-airdrop-input"
						placeholder="https://... (optional link)"
						value={airdropUrl}
						onChange={(e) => setAirdropUrl(e.target.value)}
					/>
					<div className="os-qs-row">
						<button type="submit" className="os-qs-chip active">Send</button>
						{airdropStatus && <span className="os-qs-airdrop-status">{airdropStatus}</span>}
					</div>
				</form>
			)}

			{/* Volume + brightness sliders */}
			<div className="os-qs-section">
				<div className="os-qs-slider-row">
					<Icon name="volume" size={16} />
					<input
						type="range"
						className="os-qs-slider"
						min={0}
						max={100}
						value={volume}
						onChange={e => changeVolume(Number(e.target.value))}
						aria-label="Volume"
					/>
					<span className="os-qs-slider-val">{volume}</span>
				</div>
				<div className="os-qs-slider-row">
					<span className="os-qs-tile-emoji os-qs-slider-icon" aria-hidden="true">&#9728;</span>
					<input
						type="range"
						className="os-qs-slider"
						min={50}
						max={100}
						value={brightness}
						onChange={e => changeBrightness(Number(e.target.value))}
						aria-label="Brightness"
					/>
					<span className="os-qs-slider-val">{brightness}</span>
				</div>
			</div>

			{/* Footer: battery + current time */}
			<div className="os-qs-footer">
				{battPct !== null && (
					<span className="os-qs-battery-row">
						<Icon name="battery" size={14} />
						<span>{battPct}%{battery?.charging ? " ⚡" : ""}</span>
					</span>
				)}
				<span className="os-qs-time-footer">{timeStr}</span>
			</div>

			{/* Auto-hide shelf */}
			<div className="os-qs-section os-qs-section-compact">
				<div className="os-qs-label">Auto-hide shelf</div>
				<div className="os-qs-row">
					<button
						className={"os-qs-chip" + (autoHide ? " active" : "")}
						onClick={() => onAutoHideChange?.(!autoHide)}
						aria-label={autoHide ? "Auto-hide shelf on" : "Auto-hide shelf off"}
						aria-pressed={autoHide}
						type="button"
					>
						{autoHide ? "On" : "Off"}
					</button>
				</div>
			</div>

			{/* Settings shortcut */}
			<button
				className="os-qs-settings-btn"
				onClick={() => { openApp?.("settings"); onClose(); }}
				type="button"
			>
				<Icon name="settings" size={16} />
				<span>Settings</span>
			</button>
		</div>
	);
}

// ---- Calendar popover -----------------------------------------------------

function CalendarPopover() {
	const today = new Date();
	const [viewDate, setViewDate] = useState(
		() => new Date(today.getFullYear(), today.getMonth(), 1)
	);

	const year = viewDate.getFullYear();
	const month = viewDate.getMonth();

	const monthLabel = new Intl.DateTimeFormat(undefined, {
		month: "long", year: "numeric",
	}).format(viewDate);

	const todayLabel = new Intl.DateTimeFormat(undefined, {
		weekday: "long", month: "long", day: "numeric",
	}).format(today);

	const daysInMonth = new Date(year, month + 1, 0).getDate();
	const startDow = new Date(year, month, 1).getDay(); // 0 = Sunday

	const cells = [];
	for (let i = 0; i < startDow; i++) cells.push(null);
	for (let d = 1; d <= daysInMonth; d++) cells.push(d);

	function isToday(d) {
		return d !== null
			&& d === today.getDate()
			&& month === today.getMonth()
			&& year === today.getFullYear();
	}

	const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

	return (
		<div className="os-calendar" role="dialog" aria-label="Calendar">
			<div className="os-cal-today-label">{todayLabel}</div>
			<div className="os-cal-header">
				<button
					className="os-cal-nav"
					onClick={() => setViewDate(new Date(year, month - 1, 1))}
					aria-label="Previous month"
					type="button"
				>&#8249;</button>
				<span className="os-cal-month">{monthLabel}</span>
				<button
					className="os-cal-nav"
					onClick={() => setViewDate(new Date(year, month + 1, 1))}
					aria-label="Next month"
					type="button"
				>&#8250;</button>
			</div>
			<div className="os-cal-grid" role="grid" aria-label={monthLabel}>
				{DOW.map(d => (
					<div key={d} className="os-cal-dow" role="columnheader">{d}</div>
				))}
				{cells.map((d, i) => (
					<div
						key={i}
						className={"os-cal-cell" + (d === null ? " empty" : "") + (isToday(d) ? " today" : "")}
						role={d !== null ? "gridcell" : "presentation"}
						aria-current={isToday(d) ? "date" : undefined}
					>
						{d}
					</div>
				))}
			</div>
		</div>
	);
}

// ---- Main tray component ---------------------------------------------------

export default function Tray({
	wallpaper, onChangeWallpaper,
	autoHide, onAutoHideChange,
	account, onLock,
	betaUnlocked, onExitBeta,
}) {
	const now = useClock();
	const battery = useBattery();
	const online = useOnline();
	const { unread } = useNotifications();
	const { openApp } = useWindows();
	const focusState = useFocusMode();
	const [notifOpen, setNotifOpen] = useState(false);
	const [qsOpen, setQsOpen] = useState(false);
	const [calOpen, setCalOpen] = useState(false);
	const trayRef = useRef(null);

	// Apply saved volume, brightness, and persistent toggles on mount
	useEffect(() => {
		const vol = Number(loadShellPref("volume", 80));
		window.mathlabosVolume = vol / 100;
		const bright = Number(loadShellPref("brightness", 100));
		document.documentElement.style.setProperty("--os-brightness", (bright / 100).toFixed(2));
		const nl = Boolean(loadShellPref("nightLight", false));
		document.documentElement.classList.toggle("os-night-light", nl);
		document.documentElement.style.setProperty(
			"--os-night-filter",
			nl ? "sepia(0.25) saturate(1.1) brightness(0.9) hue-rotate(-8deg)" : "opacity(1)"
		);
		const hc = Boolean(loadShellPref("highContrast", false));
		document.documentElement.classList.toggle("os-high-contrast", hc);
		document.documentElement.style.setProperty(
			"--os-contrast-filter",
			hc ? "contrast(1.4) saturate(0.7)" : "opacity(1)"
		);
		document.documentElement.classList.toggle("os-magnifier", Boolean(loadShellPref("magnifier", false)));
	}, []);

	// Close panels on outside click or Escape key
	useEffect(() => {
		if (!notifOpen && !qsOpen && !calOpen) return;
		function onDown(e) {
			if (e.target instanceof Node && !trayRef.current?.contains(e.target)) {
				setNotifOpen(false);
				setQsOpen(false);
				setCalOpen(false);
			}
		}
		function onKey(e) {
			if (e.key === "Escape") {
				setNotifOpen(false);
				setQsOpen(false);
				setCalOpen(false);
			}
		}
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [notifOpen, qsOpen, calOpen]);

	const timeStr = formatClockTime(now);
	const dateStr = formatClockDate(now);

	const battPct = battery ? Math.round(battery.level * 100) : null;

	return (
		<div className="os-tray" ref={trayRef}>

			{/* Subtle Beta badge + 1-click Exit Beta */}
			{betaUnlocked && (
				<div className="os-tray-beta-pill" title="MathLabOS Beta unlocked">
					<span className="os-tray-beta-badge">BETA</span>
					<button
						type="button"
						className="os-tray-beta-exit"
						onClick={() => onExitBeta?.()}
						title="Exit Beta"
					>
						Exit Beta
					</button>
				</div>
			)}

			{/* Subtle Focus Mode indicator */}
			{focusState.focus.active && (
				<button
					type="button"
					className="os-tray-focus-pill"
					onClick={() => { setQsOpen(v => !v); setNotifOpen(false); setCalOpen(false); }}
					title={`Focus Mode active (${focusState.minsLeft}m left)`}
				>
					<span aria-hidden="true">&#127919;</span>
					<span>{focusState.minsLeft}m</span>
				</button>
			)}

			{/* Wi-Fi / online indicator — click opens quick settings */}
			<button
				className={"os-tray-btn os-tray-wifi" + (online ? "" : " os-tray-offline")}
				aria-label={online ? "Connected — open quick settings" : "Offline — open quick settings"}
				title={online ? "Online" : "Offline"}
				onClick={() => { setQsOpen(v => !v); setNotifOpen(false); setCalOpen(false); }}
				type="button"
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
				onClick={() => { setNotifOpen(v => !v); setQsOpen(false); setCalOpen(false); }}
				type="button"
			>
				<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
					<path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.1-2.1-5.6-5-6.3V4c0-.8-.7-1.5-1.5-1.5S10 3.2 10 4v.7C7.1 5.4 5 7.9 5 11v5l-2 2v1h18v-1l-2-2z"/>
				</svg>
				{unread > 0 && (
					<span className="os-tray-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>
				)}
			</button>

			{/* Clock — click opens calendar */}
			<button
				className="os-tray-clock"
				onClick={() => { setCalOpen(v => !v); setQsOpen(false); setNotifOpen(false); }}
				aria-label="Calendar"
				type="button"
			>
				<span className="os-tray-time">{timeStr}</span>
				<span className="os-tray-date">{dateStr}</span>
			</button>

			{/* Popovers */}
			{notifOpen && (
				<div className="os-tray-popover os-tray-popover-left">
					<NotificationsPanel onClose={() => setNotifOpen(false)} onOpenApp={openApp} />
				</div>
			)}
			{qsOpen && (
				<div className="os-tray-popover">
					<QuickSettings
						onClose={() => setQsOpen(false)}
						autoHide={autoHide}
						onAutoHideChange={onAutoHideChange}
						account={account}
						openApp={openApp}
						onLock={onLock}
						online={online}
						battery={battery}
						now={now}
						focusState={focusState}
					/>
				</div>
			)}
			{calOpen && (
				<div className="os-tray-popover">
					<CalendarPopover />
				</div>
			)}
		</div>
	);
}
