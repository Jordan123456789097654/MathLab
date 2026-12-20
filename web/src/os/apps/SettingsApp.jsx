import AboutSection from "./AboutSection.jsx";
import DeveloperSection from "./DeveloperSection.jsx";
import { useState, useEffect, useRef } from "react";
import { getPerfMode, setPerfMode } from "../perf.js";
import { APPS } from "./registry.js";
import { useWindows } from "../windows/WindowManager.jsx";
import { WALLPAPER_NAMES, DYNAMIC_WALLPAPERS } from "../shell/Desktop.jsx";
import { SOUND_PACKS, SOUND_NAMES, getSoundSettings, saveSoundSettings, playSound } from "../sounds.js";
import { CLOAK_PRESETS, getSavedCloakId, applyTabCloak } from "../../lib/tabCloak.js";
import "./settingsApp.css";

// ── storage helpers ───────────────────────────────────────────────
function readJson(key) {
	try {
		const v = localStorage.getItem(key);
		return v ? JSON.parse(v) : null;
	} catch {
		return null;
	}
}

function writeJson(key, val) {
	try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

function readShell() {
	return readJson("mathlabos-shell-v1") ?? {};
}

function writeShell(patch) {
	const obj = readShell();
	Object.assign(obj, patch);
	writeJson("mathlabos-shell-v1", obj);
}

function getAccount() {
	return readJson("mathlabos-account-v1");
}

function formatBytes(n) {
	if (!n) return "0 B";
	const units = ["B", "KB", "MB", "GB"];
	let i = 0;
	while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
	return `${n.toFixed(1)} ${units[i]}`;
}

// ── accent colours ────────────────────────────────────────────────
const ACCENT_OPTIONS = [
	{ id: "blue",   label: "Blue",   color: "#4285f4" },
	{ id: "green",  label: "Green",  color: "#34a853" },
	{ id: "purple", label: "Purple", color: "#9334e6" },
	{ id: "red",    label: "Red",    color: "#ea4335" },
	{ id: "amber",  label: "Amber",  color: "#fbbc04" },
	{ id: "teal",   label: "Teal",   color: "#24c1e0" },
	{ id: "pink",   label: "Pink",   color: "#f06292" },
];

function accentColor(id) {
	return ACCENT_OPTIONS.find(a => a.id === id)?.color ?? ACCENT_OPTIONS[0].color;
}

function applyThemePref(val) {
	writeJson("mathlabos-theme-v1", val);
	const root = document.documentElement;
	const osRoot = document.querySelector(".os-root");
	if (val === "light" || val === "dark") {
		root.setAttribute("data-theme", val);
		if (osRoot) osRoot.setAttribute("data-theme", val);
	} else {
		root.removeAttribute("data-theme");
		if (osRoot) {
			const sysDark = typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
			osRoot.setAttribute("data-theme", sysDark ? "dark" : "light");
		}
	}
	window.dispatchEvent(new CustomEvent("mathlabos-theme", { detail: val }));
}

function applyAccentPref(id) {
	writeShell({ accent: id });
	const col = accentColor(id);
	document.documentElement.style.setProperty("--os-accent", col);
	const osRoot = document.querySelector(".os-root");
	if (osRoot) osRoot.style.setProperty("--os-accent", col);
	window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { accent: id } }));
}

function applyBrightnessPref(v) {
	writeShell({ brightness: v });
	document.documentElement.style.setProperty("--os-brightness", (v / 100).toFixed(2));
	window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { brightness: v } }));
}

// ── wallpapers — derived from Desktop.jsx so there is one source of truth ──
const WALLPAPERS = WALLPAPER_NAMES;

// ── sidebar groups (ChromeOS order) ──────────────────────────────
export const GROUPS = [
	{ id: "network",           label: "Network",              keywords: "wifi wi-fi online offline internet connection network" },
	{ id: "accounts",          label: "Accounts",             keywords: "account sign in signout user admin login" },
	{ id: "device",            label: "Device",               keywords: "displays brightness storage power performance keyboard battery disk files device trash empty" },
	{ id: "personalization",   label: "Personalization",      keywords: "wallpaper dynamic live starfield sky waves theme light dark system appearance background accent colour color glass blur corner radius icon pack bell schedule periods clock seconds 24h" },
	{ id: "sound",             label: "Sound",                keywords: "sound audio volume mute notification system master" },
	{ id: "notifications",     label: "Notifications",        keywords: "notifications dnd do not disturb toast groups alerts bell focus study blocker" },
	{ id: "shelf",             label: "Shelf",                keywords: "shelf taskbar dock auto-hide autohide pinned running apps position bottom" },
	{ id: "privacy",           label: "Security and Privacy", keywords: "privacy security clear data local storage delete sign out every device sessions close warning panic key boss shortcut tab cloak disguise title favicon" },
	{ id: "apps",              label: "Apps",                 keywords: "apps launcher visibility show hide applications store adblock ad block ads" },
	{ id: "accessibility",     label: "Accessibility",        keywords: "motion contrast font text scale a11y accessibility reduce larger cursor sticky shelf screen reader" },
	{ id: "advanced",          label: "Advanced",             keywords: "advanced reset layout icons theme developer portal" },
	{ id: "about",             label: "About MathLabOS",      keywords: "about version credits changelog mathlabos libraries" },
];

function groupMatches(group, q) {
	if (!q) return true;
	const lq = q.toLowerCase();
	return group.label.toLowerCase().includes(lq) || group.keywords.toLowerCase().includes(lq);
}

// ── reusable components ───────────────────────────────────────────
function SettingsRow({ label, description, control, column = false }) {
	return (
		<div className={"os-srow" + (column ? " os-srow--column" : "")}>
			<div className="os-srow-text">
				<span className="os-srow-label">{label}</span>
				{description && <span className="os-srow-desc">{description}</span>}
			</div>
			{control != null && <div className="os-srow-control">{control}</div>}
		</div>
	);
}

function SettingsCard({ title, children }) {
	return (
		<div className="os-scard">
			{title && <h3 className="os-scard-title">{title}</h3>}
			<div className="os-scard-body">{children}</div>
		</div>
	);
}

function Toggle({ id, checked, onChange }) {
	return (
		<label className="os-stoggle" htmlFor={id}>
			<input
				id={id}
				type="checkbox"
				className="os-stoggle-input"
				checked={checked}
				onChange={e => onChange(e.target.checked)}
			/>
			<span className="os-stoggle-track" aria-hidden="true" />
		</label>
	);
}

// ── Network ───────────────────────────────────────────────────────
function NetworkSection() {
	const [online, setOnline] = useState(navigator.onLine);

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

	return (
		<SettingsCard>
			<SettingsRow
				label="Wi-Fi"
				description="Network settings are managed by the browser. This page cannot change your Wi-Fi connection."
				control={
					<span className={`os-sbadge ${online ? "os-sbadge--ok" : "os-sbadge--err"}`}>
						{online ? "Online" : "Offline"}
					</span>
				}
			/>
		</SettingsCard>
	);
}

// ── Bluetooth ─────────────────────────────────────────────────────
function BluetoothSection() {
	return (
		<SettingsCard>
			<SettingsRow
				label="Bluetooth"
				description="Bluetooth pairing is not available in a browser-based environment. Use your operating system's Bluetooth settings to pair devices."
			/>
		</SettingsCard>
	);
}

// ── Connected devices ─────────────────────────────────────────────
function ConnectedDevicesSection() {
	return (
		<SettingsCard>
			<SettingsRow
				label="Connected devices"
				description="Device management is handled by the browser and your operating system. USB and peripheral devices appear here when supported."
			/>
		</SettingsCard>
	);
}

// ── Accounts ─────────────────────────────────────────────────────
function AccountsSection() {
	const account = getAccount();

	return (
		<SettingsCard title="Your account">
			{account ? (
				<>
					<SettingsRow
						label={account.username ?? account.name ?? "Signed-in account"}
						description={account.isAdmin ? "Administrator" : "Standard user"}
					/>
					<SettingsRow
						label="Sign out"
						description="Sign out of your MathLabOS account on this device"
						control={
							<button
								className="os-sbtn"
								onClick={() => window.dispatchEvent(new Event("mathlabos-signout"))}
							>
								Sign out
							</button>
						}
					/>
				</>
			) : (
				<SettingsRow
					label="No account signed in"
					description="Sign in to access your files and settings across devices"
				/>
			)}
		</SettingsCard>
	);
}

// ── Device ────────────────────────────────────────────────────────
function DeviceSection() {
	const [battery, setBattery]   = useState(null);
	const [storage, setStorage]   = useState(null);
	const [perfMode, setPerfModeState] = useState(() => getPerfMode());
	const [brightness, setBrightness] = useState(() => readShell().brightness ?? 80);
	const [trashConfirm, setTrashConfirm] = useState(false);
	const [trashMsg, setTrashMsg] = useState(null);

	useEffect(() => {
		let alive = true;
		let batRef = null;
		let updateFn = null;

		if (navigator.getBattery) {
			navigator.getBattery().then(bat => {
				if (!alive) return;
				batRef = bat;
				updateFn = () => {
					if (alive) setBattery({ level: bat.level, charging: bat.charging });
				};
				updateFn();
				bat.addEventListener("levelchange", updateFn);
				bat.addEventListener("chargingchange", updateFn);
			}).catch(() => {});
		}

		fetch("/api/files/usage")
			.then(r => r.ok ? r.json() : null)
			.then(data => { if (alive && data) setStorage(data); })
			.catch(() => {});

		return () => {
			alive = false;
			if (batRef && updateFn) {
				batRef.removeEventListener("levelchange", updateFn);
				batRef.removeEventListener("chargingchange", updateFn);
			}
		};
	}, []);

	useEffect(() => {
		function onPerf(e) { setPerfModeState(e.detail); }
		window.addEventListener("mathlabos-perf", onPerf);
		return () => window.removeEventListener("mathlabos-perf", onPerf);
	}, []);

	function handlePerf(mode) {
		setPerfMode(mode);
		setPerfModeState(mode);
	}

	async function emptyTrash() {
		if (!trashConfirm) {
			setTrashConfirm(true);
			return;
		}
		setTrashConfirm(false);
		setTrashMsg(null);
		try {
			const r = await fetch("/api/files/trash/empty", { method: "POST" });
			if (r.ok) {
				setTrashMsg("Trash emptied.");
				fetch("/api/files/usage")
					.then(res => res.ok ? res.json() : null)
					.then(data => { if (data) setStorage(data); })
					.catch(() => {});
			} else {
				const j = await r.json().catch(() => ({}));
				setTrashMsg(j.error ?? "Could not empty trash.");
			}
		} catch {
			setTrashMsg("Could not reach the server.");
		}
	}

	const batteryPct = battery ? Math.round(battery.level * 100) : null;
	const usedPct = storage && storage.pool > 0
		? Math.min(100, Math.round(storage.used / storage.pool * 100))
		: 0;

	return (
		<>
			<SettingsCard title="Displays">
				<SettingsRow
					label="Brightness"
					description="Screen brightness is managed by the browser and operating system"
					control={
						<input
							type="range"
							className="os-sslider"
							min={10}
							max={100}
							step={5}
							value={brightness}
							onChange={e => {
								const v = Number(e.target.value);
								setBrightness(v);
								applyBrightnessPref(v);
							}}
							aria-label="Brightness"
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Storage management">
				{storage ? (
					<>
						<SettingsRow
							label="Files"
							description={`${formatBytes(storage.used)} used of ${formatBytes(storage.pool)}`}
							control={
								<div className="os-sstorage-wrap">
									<div className="os-sstorage-bar">
										<div className="os-sstorage-fill" style={{ width: `${usedPct}%` }} />
									</div>
								</div>
							}
						/>
						<SettingsRow
							label="Empty trash"
							description={trashMsg ?? "Permanently delete files in the trash"}
							control={
								trashConfirm ? (
									<div className="os-sconfirm-row">
										<span className="os-sconfirm-label">Are you sure?</span>
										<button className="os-sbtn os-sbtn--danger" onClick={emptyTrash}>Yes, empty</button>
										<button className="os-sbtn" onClick={() => setTrashConfirm(false)}>Cancel</button>
									</div>
								) : (
									<button className="os-sbtn os-sbtn--danger" onClick={emptyTrash}>Empty trash</button>
								)
							}
						/>
					</>
				) : (
					<SettingsRow label="Files" description="Loading storage usage…" />
				)}
			</SettingsCard>

			<SettingsCard title="Power &amp; Lock">
				<SettingsRow
					label="Performance mode"
					description="Low: disables animations and pauses inactive windows. Balanced: default. High: all effects enabled."
					control={
						<select
							className="os-sselect"
							value={perfMode}
							onChange={e => handlePerf(e.target.value)}
						>
							<option value="low">Low</option>
							<option value="balanced">Balanced</option>
							<option value="high">High</option>
						</select>
					}
				/>
				<SettingsRow
					label="Auto-lock after inactivity"
					description="Automatically lock the desktop when idle"
					control={
						<select
							className="os-sselect"
							defaultValue={String(readShell().autoLockMin ?? 10)}
							onChange={e => {
								const min = Number(e.target.value);
								writeShell({ autoLockMin: min });
								window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { autoLockMin: min } }));
							}}
						>
							<option value="0">Off</option>
							<option value="5">5 minutes</option>
							<option value="10">10 minutes</option>
							<option value="15">15 minutes</option>
							<option value="30">30 minutes</option>
						</select>
					}
				/>
				{battery && (
					<SettingsRow
						label="Battery"
						description={battery.charging ? "Charging" : "On battery"}
						control={
							<div className="os-sbattery">
								<div className="os-sbattery-bar">
									<div className="os-sbattery-fill" style={{ width: `${batteryPct}%` }} />
								</div>
								<span className="os-sbattery-label">{batteryPct}%</span>
							</div>
						}
					/>
				)}
			</SettingsCard>

			<SettingsCard title="Keyboard">
				<SettingsRow
					label="Keyboard shortcuts"
					description="Keyboard shortcuts are configured by the browser and operating system. Use Ctrl+F within Settings to search."
				/>
			</SettingsCard>
		</>
	);
}

// ── Personalization ───────────────────────────────────────────────
function PersonalizationSection() {
	const { openApp } = useWindows();
	const [wallpaperType, setWallpaperType] = useState(() => readShell().wallpaperType ?? "gradient");
	const [wallpaperIndex, setWallpaperIndex] = useState(() => readShell().wallpaperIndex ?? 0);
	const [dynamicPreset, setDynamicPreset] = useState(() => readShell().dynamicWallpaper ?? "waves");
	const [theme,   setTheme]   = useState(() => readJson("mathlabos-theme-v1") ?? "system");
	const [accent,  setAccent]  = useState(() => readShell().accent ?? "blue");
	const [glassBlur, setGlassBlur] = useState(() => Number(readShell().glassBlur ?? 12));
	const [cornerRadius, setCornerRadius] = useState(() => readShell().cornerRadius ?? "rounded");
	const [iconPack, setIconPack] = useState(() => readShell().iconPack ?? "default");
	const [showSec, setShowSec] = useState(() => !!readShell().showSeconds);
	const [use24h,  setUse24h]  = useState(() => !!readShell().use24h);
	const [dateFmtPref, setDateFmtPref] = useState(() => readShell().dateFormat ?? "browser");
	const [wallpaperDim, setWallpaperDim] = useState(() => Number(readShell().wallpaperDim ?? 0));
	const [showDesktopIcons, setShowDesktopIcons] = useState(() => !readShell().hideDesktopIcons);
	const [desktopIconSize, setDesktopIconSize] = useState(() => readShell().desktopIconSize ?? "md");
	const [showWidgets, setShowWidgets] = useState(() => !readShell().hideWidgets);
	const [windowShadow, setWindowShadow] = useState(() => readShell().windowShadow ?? "soft");
	const [fontFamily, setFontFamily] = useState(() => readShell().fontFamily ?? "default");

	function updateShellSetting(patch) {
		writeShell(patch);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: patch }));
	}
	function handleDateFmtPref(val) {
		setDateFmtPref(val);
		writeShell({ dateFormat: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { dateFormat: val } }));
	}

	function handleWallpaper(idx) {
		setWallpaperType("gradient");
		setWallpaperIndex(idx);
		writeShell({ wallpaperType: "gradient", wallpaperIndex: idx });
		window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: idx }));
	}

	function handleDynamicWallpaper(preset) {
		setWallpaperType("dynamic");
		setDynamicPreset(preset);
		writeShell({ wallpaperType: "dynamic", dynamicWallpaper: preset });
		window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: { type: "dynamic", preset } }));
	}

	function handleGlassBlur(val) {
		const n = Number(val);
		setGlassBlur(n);
		writeShell({ glassBlur: n });
		document.documentElement.style.setProperty("--os-glass-blur", `${n}px`);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { glassBlur: n } }));
	}

	function handleCornerRadius(val) {
		setCornerRadius(val);
		writeShell({ cornerRadius: val });
		const px = val === "sharp" ? "2px" : val === "pill" ? "22px" : "12px";
		document.documentElement.style.setProperty("--os-window-radius", px);
		document.documentElement.style.setProperty("--os-radius", px);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { cornerRadius: val } }));
	}

	function handleIconPack(val) {
		setIconPack(val);
		writeShell({ iconPack: val });
		document.documentElement.setAttribute("data-icon-pack", val);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { iconPack: val } }));
	}

	function handleTheme(val) {
		setTheme(val);
		applyThemePref(val);
	}

	function handleAccent(id) {
		setAccent(id);
		applyAccentPref(id);
	}

	function handleShowSeconds(val) {
		setShowSec(val);
		writeShell({ showSeconds: val });
		if (val) {
			document.documentElement.setAttribute("data-show-seconds", "1");
		} else {
			document.documentElement.removeAttribute("data-show-seconds");
		}
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { showSeconds: val } }));
	}

	function handleUse24h(val) {
		setUse24h(val);
		writeShell({ use24h: val });
		if (val) {
			document.documentElement.setAttribute("data-use24h", "1");
		} else {
			document.documentElement.removeAttribute("data-use24h");
		}
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { use24h: val } }));
	}

	return (
		<>
			<SettingsCard title="Background">
				<SettingsRow
					label="Static wallpaper"
					description="Choose a gradient background for your desktop"
					control={
						<select
							className="os-sselect"
							value={wallpaperType === "gradient" ? wallpaperIndex : -1}
							onChange={e => {
								const v = Number(e.target.value);
								if (v >= 0) handleWallpaper(v);
							}}
						>
							{wallpaperType === "dynamic" && <option value={-1}>Live wallpaper active</option>}
							{WALLPAPERS.map((w, i) => (
								<option key={i} value={i}>{w}</option>
							))}
						</select>
					}
				/>
				<SettingsRow
					label="Live animated wallpaper"
					description="Use an animated canvas or time-of-day sky wallpaper"
					column
					control={
						<div className="os-sseg-row">
							{DYNAMIC_WALLPAPERS.map(dw => (
								<button
									key={dw.id}
									type="button"
									className={"os-sbtn" + (wallpaperType === "dynamic" && dynamicPreset === dw.id ? " os-sbtn--primary" : "")}
									onClick={() => handleDynamicWallpaper(dw.id)}
								>
									{dw.name}
								</button>
							))}
						</div>
					}
				/>
				<SettingsRow
					label="Wallpaper dimming"
					description={`${wallpaperDim}% — darken bright wallpapers so desktop icons stay readable`}
					control={
						<input
							type="range"
							className="os-sslider"
							min={0}
							max={60}
							step={5}
							value={wallpaperDim}
							onChange={e => {
								const v = Number(e.target.value);
								setWallpaperDim(v);
								updateShellSetting({ wallpaperDim: v });
							}}
							aria-label="Wallpaper dimming"
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Desktop &amp; Windows">
				<SettingsRow
					label="Show desktop icons"
					description="Display shortcut icons on the desktop background"
					control={
						<Toggle
							id="pers-desktop-icons"
							checked={showDesktopIcons}
							onChange={val => {
								setShowDesktopIcons(val);
								updateShellSetting({ hideDesktopIcons: !val });
							}}
						/>
					}
				/>
				<SettingsRow
					label="Desktop icon size"
					description="Adjust the size of icons on the desktop"
					control={
						<div className="os-sseg-row">
							{[
								{ id: "sm", label: "Small" },
								{ id: "md", label: "Medium" },
								{ id: "lg", label: "Large" },
							].map(opt => (
								<button
									key={opt.id}
									type="button"
									className={"os-sbtn" + (desktopIconSize === opt.id ? " os-sbtn--primary" : "")}
									onClick={() => {
										setDesktopIconSize(opt.id);
										updateShellSetting({ desktopIconSize: opt.id });
									}}
								>
									{opt.label}
								</button>
							))}
						</div>
					}
				/>
				<SettingsRow
					label="Show desktop widgets"
					description="Display Bell Schedule, System Monitor, and Verse of the Day widgets"
					control={
						<Toggle
							id="pers-desktop-widgets"
							checked={showWidgets}
							onChange={val => {
								setShowWidgets(val);
								updateShellSetting({ hideWidgets: !val });
							}}
						/>
					}
				/>
				<SettingsRow
					label="Window shadow depth"
					description="Choose how strongly floating windows cast shadows"
					control={
						<div className="os-sseg-row">
							{[
								{ id: "none", label: "None" },
								{ id: "soft", label: "Soft" },
								{ id: "deep", label: "Deep" },
							].map(opt => (
								<button
									key={opt.id}
									type="button"
									className={"os-sbtn" + (windowShadow === opt.id ? " os-sbtn--primary" : "")}
									onClick={() => {
										setWindowShadow(opt.id);
										updateShellSetting({ windowShadow: opt.id });
									}}
								>
									{opt.label}
								</button>
							))}
						</div>
					}
				/>
				<SettingsRow
					label="Interface font"
					description="Change the primary typeface across MathLabOS"
					control={
						<select
							className="os-sselect"
							value={fontFamily}
							onChange={e => {
								setFontFamily(e.target.value);
								updateShellSetting({ fontFamily: e.target.value });
							}}
						>
							<option value="default">Google Sans (Default)</option>
							<option value="rounded">Rounded</option>
							<option value="mono">Monospace</option>
						</select>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Theme">
				{window.__mathlabBetaUnlocked === true && (
					<SettingsRow
						label="Community Themes &amp; Packs"
						description="Browse, install, and publish OS color themes, wallpapers, and icon packs"
						control={
							<button type="button" className="os-sbtn os-sbtn--primary" onClick={() => openApp("themes")}>
								Browse Themes
							</button>
						}
					/>
				)}
				<SettingsRow
					label="Colour scheme"
					description="Switch between light, dark, and system default"
					control={
						<select
							className="os-sselect"
							value={theme}
							onChange={e => handleTheme(e.target.value)}
						>
							<option value="light">Light</option>
							<option value="dark">Dark</option>
							<option value="system">System default</option>
						</select>
					}
				/>
				<SettingsRow
					label="Accent colour"
					description="Applied to buttons, toggles, and focused elements"
					control={
						<div className="os-saccent-row" role="group" aria-label="Accent colour">
							{ACCENT_OPTIONS.map(opt => (
								<button
									key={opt.id}
									className={"os-saccent-swatch" + (accent === opt.id ? " os-saccent-swatch--active" : "")}
									style={{ "--swatch-color": opt.color }}
									aria-label={opt.label}
									aria-pressed={accent === opt.id}
									title={opt.label}
									onClick={() => handleAccent(opt.id)}
									type="button"
								/>
							))}
						</div>
					}
				/>
				<SettingsRow
					label="Glass blur intensity"
					description={`${glassBlur}px backdrop blur on shelf, launcher, and overlays`}
					control={
						<input
							type="range"
							className="os-sslider"
							min={0}
							max={24}
							step={1}
							value={glassBlur}
							onChange={e => handleGlassBlur(e.target.value)}
							aria-label="Glass blur intensity"
						/>
					}
				/>
				<SettingsRow
					label="Window corner radius"
					description="Adjust window and card corner roundness"
					control={
						<div className="os-sseg-row" role="group" aria-label="Window corner radius">
							{[
								{ id: "sharp", label: "Sharp" },
								{ id: "rounded", label: "Rounded" },
								{ id: "pill", label: "Pill" },
							].map(opt => (
								<button
									key={opt.id}
									type="button"
									className={"os-sbtn" + (cornerRadius === opt.id ? " os-sbtn--primary" : "")}
									onClick={() => handleCornerRadius(opt.id)}
								>
									{opt.label}
								</button>
							))}
						</div>
					}
				/>
				<SettingsRow
					label="Icon pack style"
					description="Customize desktop and shelf icon appearance"
					control={
						<select
							className="os-sselect"
							value={iconPack}
							onChange={e => handleIconPack(e.target.value)}
							aria-label="Icon pack style"
						>
							<option value="default">Default</option>
							<option value="monochrome">Monochrome</option>
							<option value="vibrant">Vibrant</option>
						</select>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Clock">
				<SettingsRow
					label="Show seconds"
					description="Display seconds on the clock (data-show-seconds attribute; Tray reads it)"
					control={
						<Toggle
							id="clock-show-seconds"
							checked={showSec}
							onChange={handleShowSeconds}
						/>
					}
				/>
				<SettingsRow
					label="24-hour clock"
					description="Show times as 13:00 instead of 1:00 PM"
					control={
						<Toggle
							id="clock-use24h"
							checked={use24h}
							onChange={handleUse24h}
						/>
					}
				/>
				<SettingsRow
					label="Date format"
					description="How dates are written in the tray and the clock"
					control={
						<select id="clock-date-format" className="os-sselect" value={dateFmtPref} onChange={(e) => handleDateFmtPref(e.target.value)}>
							<option value="browser">Browser default</option>
							<option value="dmy">Day/month/year</option>
							<option value="mdy">Month/day/year</option>
						</select>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Sound ─────────────────────────────────────────────────────────
function SoundSection() {
	const [soundOn,     setSoundOn]     = useState(() => readShell().soundOn !== false);
	const [notifySound, setNotifySound] = useState(() => readShell().notifySound !== false);
	const [volume,      setVolume]      = useState(() => readShell().volume ?? 80);
	const [soundCfg,    setSoundCfg]    = useState(() => getSoundSettings());

	function updateSoundCfg(patch) {
		setSoundCfg(saveSoundSettings(patch));
	}

	function handleSoundOn(val) {
		setSoundOn(val);
		writeShell({ soundOn: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { soundOn: val } }));
	}

	function handleNotifySound(val) {
		setNotifySound(val);
		writeShell({ notifySound: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { notifySound: val } }));
	}

	function handleVolume(val) {
		const n = Number(val);
		setVolume(n);
		writeShell({ volume: n });
		window.mathlabosVolume = n / 100;
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { volume: n } }));
	}

	return (
		<>
			<SettingsCard title="Output">
				<SettingsRow
					label="System sounds"
					description="Master toggle for all MathLabOS audio (read as soundOn in mathlabos-shell-v1)"
					control={
						<Toggle
							id="sound-on"
							checked={soundOn}
							onChange={handleSoundOn}
						/>
					}
				/>
				<SettingsRow
					label="System volume"
					description={`${volume}% — also read as window.mathlabosVolume by audio-producing apps`}
					control={
						<input
							type="range"
							className="os-sslider"
							min={0}
							max={100}
							step={5}
							value={volume}
							onChange={e => handleVolume(e.target.value)}
							aria-label="Volume"
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Notifications">
				<SettingsRow
					label="Notification sounds"
					description="Play a sound when a notification arrives"
					control={
						<Toggle
							id="notify-sound"
							checked={notifySound}
							onChange={handleNotifySound}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Sound Pack &amp; Ringtones">
				<SettingsRow
					label="Mute synthesized sounds"
					description="Silence notification chimes, DM pops, and call ringtones"
					control={
						<Toggle
							id="sound-pack-muted"
							checked={soundCfg.muted}
							onChange={(val) => updateSoundCfg({ muted: val })}
						/>
					}
				/>
				<SettingsRow
					label="Sound pack"
					description="Tone character for synthesized OS chimes"
					control={
						<select
							className="os-sselect"
							value={soundCfg.soundPack}
							onChange={(e) => updateSoundCfg({ soundPack: e.target.value })}
							aria-label="Sound pack"
						>
							{SOUND_PACKS.map((p) => (
								<option key={p.id} value={p.id}>{p.label}</option>
							))}
						</select>
					}
				/>
				<SettingsRow
					label="Notification sound"
					description="Played when a system or app notification arrives"
					control={
						<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
							<select
								className="os-sselect"
								value={soundCfg.notifSound}
								onChange={(e) => updateSoundCfg({ notifSound: e.target.value })}
								aria-label="Notification sound"
							>
								{SOUND_NAMES.map((s) => (
									<option key={s.id} value={s.id}>{s.label}</option>
								))}
							</select>
							<button type="button" className="os-sbtn" onClick={() => playSound(soundCfg.notifSound, { force: true })}>
								Test
							</button>
						</div>
					}
				/>
				<SettingsRow
					label="Direct message sound"
					description="Played when a new chat message arrives"
					control={
						<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
							<select
								className="os-sselect"
								value={soundCfg.dmSound}
								onChange={(e) => updateSoundCfg({ dmSound: e.target.value })}
								aria-label="Direct message sound"
							>
								{SOUND_NAMES.map((s) => (
									<option key={s.id} value={s.id}>{s.label}</option>
								))}
							</select>
							<button type="button" className="os-sbtn" onClick={() => playSound(soundCfg.dmSound, { force: true })}>
								Test
							</button>
						</div>
					}
				/>
				<SettingsRow
					label="Call ringtone"
					description="Played for incoming voice or video calls"
					control={
						<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
							<select
								className="os-sselect"
								value={soundCfg.callRingtone}
								onChange={(e) => updateSoundCfg({ callRingtone: e.target.value })}
								aria-label="Call ringtone"
							>
								{SOUND_NAMES.map((s) => (
									<option key={s.id} value={s.id}>{s.label}</option>
								))}
							</select>
							<button type="button" className="os-sbtn" onClick={() => playSound(soundCfg.callRingtone, { force: true })}>
								Test
							</button>
						</div>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Notifications ─────────────────────────────────────────────────
function NotificationsSection() {
	const [dnd,      setDnd]      = useState(() => !!readShell().dnd);
	const [toasts,   setToasts]   = useState(() => readShell().toasts !== false);
	const [grouping, setGrouping] = useState(() => readShell().grouping !== false);
	const [focusCfg, setFocusCfg] = useState(() => {
		const f = readJson("mathlabos-focus-v1");
		return f && typeof f === "object"
			? { active: Boolean(f.active && (!f.endsAt || Date.now() < f.endsAt)), durationMin: [15, 25, 45].includes(f.durationMin) ? f.durationMin : 25, endsAt: f.endsAt || null }
			: { active: false, durationMin: 25, endsAt: null };
	});

	function updateFocus(next) {
		setFocusCfg(next);
		writeJson("mathlabos-focus-v1", next);
		window.dispatchEvent(new CustomEvent("mathlabos-focus", { detail: next }));
	}

	function handleDnd(val) {
		setDnd(val);
		writeShell({ dnd: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { dnd: val } }));
	}

	function handleToasts(val) {
		setToasts(val);
		writeShell({ toasts: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { toasts: val } }));
	}

	function handleGrouping(val) {
		setGrouping(val);
		writeShell({ grouping: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { grouping: val } }));
	}

	return (
		<>
			<SettingsCard title="Do Not Disturb">
				<SettingsRow
					label="Do Not Disturb"
					description="Silence notifications. Quick Settings and the tray bell also toggle this (dnd in mathlabos-shell-v1)."
					control={
						<Toggle
							id="notif-dnd"
							checked={dnd}
							onChange={handleDnd}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Focus / Study Mode">
				<SettingsRow
					label="Enable Focus Mode"
					description="Blocks distracting apps (Games & Chat) and silences chat notifications"
					control={
						<Toggle
							id="focus-mode-toggle"
							checked={focusCfg.active}
							onChange={val => updateFocus({
								active: val,
								durationMin: focusCfg.durationMin,
								endsAt: val ? Date.now() + focusCfg.durationMin * 60000 : null,
							})}
						/>
					}
				/>
				<SettingsRow
					label="Focus duration"
					description="Choose session length"
					control={
						<div className="os-sseg-row">
							{[15, 25, 45].map(m => (
								<button
									key={m}
									type="button"
									className={"os-sbtn" + (focusCfg.durationMin === m ? " os-sbtn--primary" : "")}
									onClick={() => updateFocus({
										active: focusCfg.active,
										durationMin: m,
										endsAt: focusCfg.active ? Date.now() + m * 60000 : null,
									})}
								>
									{m}m
								</button>
							))}
						</div>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Behaviour">
				<SettingsRow
					label="Show notification toasts"
					description="Show pop-up banners when new notifications arrive"
					control={
						<Toggle
							id="notif-toasts"
							checked={toasts}
							onChange={handleToasts}
						/>
					}
				/>
				<SettingsRow
					label="Group notifications"
					description="Combine multiple notifications from the same app"
					control={
						<Toggle
							id="notif-grouping"
							checked={grouping}
							onChange={handleGrouping}
						/>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Shelf ─────────────────────────────────────────────────────────
function ShelfSection() {
	const [autoHide,    setAutoHide]    = useState(() => !!readShell().autoHide);
	const [showRunning, setShowRunning] = useState(() => readShell().showRunning !== false);
	const [shelfSize,   setShelfSize]   = useState(() => readShell().shelfSize ?? "default");
	const [showBell,    setShowBell]    = useState(() => !readShell().hideBellPill);

	function handleAutoHide(val) {
		setAutoHide(val);
		writeShell({ autoHide: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { autoHide: val } }));
	}

	function handleShowRunning(val) {
		setShowRunning(val);
		writeShell({ showRunning: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { showRunning: val } }));
	}

	return (
		<>
			<SettingsCard title="Behaviour">
				<SettingsRow
					label="Auto-hide shelf"
					description="Automatically hide the shelf when not in use (autoHide in mathlabos-shell-v1)"
					control={
						<Toggle
							id="shelf-autohide"
							checked={autoHide}
							onChange={handleAutoHide}
						/>
					}
				/>
				<SettingsRow
					label="Show running apps"
					description="Always show open apps on the shelf even if they are not pinned"
					control={
						<Toggle
							id="shelf-show-running"
							checked={showRunning}
							onChange={handleShowRunning}
						/>
					}
				/>
				<SettingsRow
					label="Shelf size"
					description="Adjust the height of the bottom shelf"
					control={
						<div className="os-sseg-row">
							{[
								{ id: "compact", label: "Compact" },
								{ id: "default", label: "Default" },
								{ id: "large", label: "Large" },
							].map(opt => (
								<button
									key={opt.id}
									type="button"
									className={"os-sbtn" + (shelfSize === opt.id ? " os-sbtn--primary" : "")}
									onClick={() => {
										setShelfSize(opt.id);
										writeShell({ shelfSize: opt.id });
										window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { shelfSize: opt.id } }));
									}}
								>
									{opt.label}
								</button>
							))}
						</div>
					}
				/>
				<SettingsRow
					label="Show bell schedule on shelf"
					description="Display the live period countdown pill on the shelf"
					control={
						<Toggle
							id="shelf-show-bell"
							checked={showBell}
							onChange={val => {
								setShowBell(val);
								writeShell({ hideBellPill: !val });
								window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { hideBellPill: !val } }));
							}}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Position">
				<SettingsRow
					label="Shelf position"
					description="Position on screen"
					control={
						<span className="os-sbadge os-sbadge--ok">Bottom (fixed)</span>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Search and Assistant ──────────────────────────────────────────
function SearchAssistantSection() {
	return (
		<SettingsCard>
			<SettingsRow
				label="Search"
				description="Use the launcher search box to find apps and content. Full search and assistant features are not yet available."
			/>
		</SettingsCard>
	);
}

// ── Security and Privacy ──────────────────────────────────────────
const PRIVACY_ITEMS = [
	"Window positions and sizes (mathlabos-windows-v1)",
	"Wallpaper, theme, shelf settings, contrast, and font scale (mathlabos-shell-v1)",
	"Performance mode (mathlabos-perf-v1)",
	"Accessibility preferences such as reduce motion (mathlabos-a11y-v1)",
	"App launcher visibility (mathlabos-app-visibility-v1)",
	"Last username and remembered account (mathlabos-account-v1)",
	"Colour scheme preference (mathlabos-theme-v1)",
];

function PrivacySection() {
	const [cloakId, setCloakId] = useState(() => getSavedCloakId());
	const [closeWarning, setCloseWarning] = useState(() => readShell().closeWarning !== false);
	const [panicEnabled, setPanicEnabled] = useState(() => readShell().panicEnabled !== false);
	const [panicShortcut, setPanicShortcut] = useState(() => readShell().panicShortcut || "ctrl+shift+x");
	const [panicScreen, setPanicScreen] = useState(() => readShell().panicScreen || "classroom");
	const [panicRedirectUrl, setPanicRedirectUrl] = useState(() => readShell().panicRedirectUrl || "https://classroom.google.com");
	const [confirmed, setConfirmed] = useState(false);
	const [signoutConfirm, setSignoutConfirm] = useState(false);
	const [signoutMsg, setSignoutMsg] = useState(null);

	useEffect(() => {
		function syncCloak() {
			setCloakId(getSavedCloakId());
		}
		window.addEventListener("mathlab-tab-cloak", syncCloak);
		window.addEventListener("storage", syncCloak);
		return () => {
			window.removeEventListener("mathlab-tab-cloak", syncCloak);
			window.removeEventListener("storage", syncCloak);
		};
	}, []);

	function handleSelectCloak(presetId) {
		setCloakId(presetId);
		applyTabCloak(presetId);
	}

	function handlePanicEnabled(val) {
		setPanicEnabled(val);
		writeShell({ panicEnabled: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { panicEnabled: val } }));
	}

	function handlePanicShortcut(val) {
		setPanicShortcut(val);
		writeShell({ panicShortcut: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { panicShortcut: val } }));
	}
	function handlePanicScreen(val) {
		setPanicScreen(val);
		writeShell({ panicScreen: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { panicScreen: val } }));
	}
	function handlePanicRedirectUrl(val) {
		setPanicRedirectUrl(val);
		writeShell({ panicRedirectUrl: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { panicRedirectUrl: val } }));
	}

	function handleCloseWarning(val) {
		setCloseWarning(val);
		writeShell({ closeWarning: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { closeWarning: val } }));
	}

	function clearData() {
		if (!confirmed) {
			setConfirmed(true);
			return;
		}
		const toRemove = [];
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (k && k.startsWith("mathlabos-") && k !== "mathlabos-account-v1") toRemove.push(k);
		}
		toRemove.forEach(k => localStorage.removeItem(k));
		setConfirmed(false);
		window.dispatchEvent(new Event("mathlabos-data-cleared"));
	}

	async function signOutEveryDevice() {
		if (!signoutConfirm) {
			setSignoutConfirm(true);
			return;
		}
		setSignoutConfirm(false);
		setSignoutMsg(null);
		try {
			const r = await fetch("/api/sessions/revoke-others", { method: "POST" });
			if (r.ok) {
				setSignoutMsg("All other sessions have been signed out.");
			} else {
				const j = await r.json().catch(() => ({}));
				setSignoutMsg(j.error ?? "Could not revoke other sessions.");
			}
		} catch {
			setSignoutMsg("Could not reach the server.");
		}
	}

	return (
		<>
			<SettingsCard title="Tab Cloak">
				<SettingsRow
					label="Browser tab disguise"
					description="Change the browser tab title and icon across all pages and routes"
				/>
				<div
					style={{
						display: "grid",
						gridTemplateColumns: "repeat(auto-fill, minmax(185px, 1fr))",
						gap: "8px",
						padding: "4px 16px 14px",
					}}
				>
					{CLOAK_PRESETS.map(preset => {
						const active = cloakId === preset.id;
						return (
							<button
								key={preset.id}
								type="button"
								onClick={() => handleSelectCloak(preset.id)}
								aria-pressed={active}
								style={{
									display: "flex",
									alignItems: "center",
									gap: "10px",
									padding: "9px 12px",
									borderRadius: "10px",
									border: active
										? "1.5px solid var(--os-accent, #8ab4f8)"
										: "1px solid rgba(255, 255, 255, 0.1)",
									background: active
										? "color-mix(in srgb, var(--os-accent, #8ab4f8) 16%, var(--os-surface2))"
										: "var(--os-surface2)",
									color: "var(--os-text, inherit)",
									fontSize: "13px",
									fontWeight: active ? 600 : 500,
									textAlign: "left",
									cursor: "pointer",
									transition: "border-color 0.15s ease, background 0.15s ease",
								}}
							>
								<img
									src={preset.icon}
									alt=""
									width={18}
									height={18}
									style={{
										width: 18,
										height: 18,
										objectFit: "contain",
										borderRadius: "3px",
										flexShrink: 0,
									}}
								/>
								<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
									{preset.label}
								</span>
							</button>
						);
					})}
				</div>
			</SettingsCard>

			<SettingsCard title="Panic Key (Boss Key)">
				<SettingsRow
					label="Enable Panic Key"
					description="Instantly switch to an Algebra Practice / Google Classroom screen and mute audio"
					control={
						<Toggle
							id="panic-key-enabled"
							checked={panicEnabled}
							onChange={handlePanicEnabled}
						/>
					}
				/>
				<SettingsRow
					label="Panic shortcut"
					description="Key combination to toggle the overlay"
					control={
						<select
							className="os-sselect"
							value={panicShortcut}
							onChange={e => handlePanicShortcut(e.target.value)}
							aria-label="Panic shortcut"
						>
							<option value="ctrl+shift+x">Ctrl + Shift + X</option>
							<option value="double-esc">Double Escape</option>
							<option value="ctrl+shift+q">Ctrl + Shift + Q</option>
							<option value="alt+q">Alt + Q</option>
							<option value="double-backtick">Double Backtick (``)</option>
						</select>
					}
				/>
				<SettingsRow
					label="Panic screen style"
					description="Choose which disguise screen or redirect opens when triggered"
					control={
						<select
							className="os-sselect"
							value={panicScreen}
							onChange={e => handlePanicScreen(e.target.value)}
							aria-label="Panic screen style"
						>
							<option value="classroom">Google Classroom (Algebra 1)</option>
							<option value="docs">Google Docs (Essay Draft)</option>
							<option value="canvas">Canvas Dashboard (Assignments)</option>
							<option value="khan">Khan Academy (Linear Equations)</option>
							<option value="redirect">Redirect to Custom URL</option>
						</select>
					}
				/>
				{panicScreen === "redirect" && (
					<SettingsRow
						label="Redirect URL"
						description="Page to navigate to immediately when Panic Key is pressed"
						control={
							<input
								type="url"
								className="os-sinput-inline"
								value={panicRedirectUrl}
								onChange={e => handlePanicRedirectUrl(e.target.value)}
								placeholder="https://classroom.google.com"
							/>
						}
					/>
				)}
			</SettingsCard>

			<SettingsCard title="Browser behaviour &amp; Onboarding">
				<SettingsRow
					label="Warn before closing"
					description="Shows a prompt each time you close MathLab"
					control={
						<Toggle
							id="close-warning"
							checked={closeWarning}
							onChange={handleCloseWarning}
						/>
					}
				/>
				<SettingsRow
					label="Welcome tutorial"
					description="Replay the interactive MathLabOS walkthrough"
					control={
						<button
							type="button"
							className="os-sbtn"
							onClick={() => window.dispatchEvent(new CustomEvent("mathlabos-replay-tour"))}
						>
							Replay tutorial
						</button>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Stored on this device">
				<SettingsRow
					label="What MathLabOS keeps in your browser"
					description="All data is local to this device only. Nothing is sent to any server unless a feature explicitly requires it."
				/>
				{PRIVACY_ITEMS.map(item => (
					<SettingsRow key={item} label={item} />
				))}
			</SettingsCard>

			<SettingsCard title="Clear data">
				<SettingsRow
					label="Clear local MathLabOS data"
					description="Removes all MathLabOS settings, window positions, and remembered accounts from this device. Does not delete server-side files or account data."
					control={
						confirmed ? (
							<div className="os-sconfirm-row">
								<span className="os-sconfirm-label">Are you sure?</span>
								<button className="os-sbtn os-sbtn--danger" onClick={clearData}>Yes, clear</button>
								<button className="os-sbtn" onClick={() => setConfirmed(false)}>Cancel</button>
							</div>
						) : (
							<button className="os-sbtn os-sbtn--danger" onClick={clearData}>Clear data</button>
						)
					}
				/>
			</SettingsCard>

			<SettingsCard title="Sessions">
				<SettingsRow
					label="Sign out of every other device"
					description={signoutMsg ?? "Revoke all sessions except this one (POST /api/sessions/revoke-others)"}
					control={
						signoutConfirm ? (
							<div className="os-sconfirm-row">
								<span className="os-sconfirm-label">Are you sure?</span>
								<button className="os-sbtn os-sbtn--danger" onClick={signOutEveryDevice}>Yes, sign out</button>
								<button className="os-sbtn" onClick={() => setSignoutConfirm(false)}>Cancel</button>
							</div>
						) : (
							<button className="os-sbtn" onClick={signOutEveryDevice}>Sign out everywhere</button>
						)
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Apps ──────────────────────────────────────────────────────────
function AppsSection() {
	const account = getAccount();
	const isAdmin = !!account?.isAdmin;
	const visibleApps = APPS.filter(a => !a.adminOnly || isAdmin);
	const { openApp } = useWindows();

	const [visibility, setVisibility] = useState(() => readJson("mathlabos-app-visibility-v1") ?? {});
	const [adblockEnabled, setAdblockEnabled] = useState(() => readShell().adblockEnabled !== false);

	function isVisible(app) {
		if (app.id in visibility) return visibility[app.id];
		return app.launcher !== false;
	}

	function toggle(appId, val) {
		const next = { ...visibility, [appId]: val };
		setVisibility(next);
		writeJson("mathlabos-app-visibility-v1", next);
		window.dispatchEvent(new CustomEvent("mathlabos-app-visibility", { detail: next }));
	}

	function handleAdblock(val) {
		setAdblockEnabled(val);
		writeShell({ adblockEnabled: val });
	}

	return (
		<>
			<SettingsCard title="Ad blocker">
				<SettingsRow
					label="Block ads in apps"
					description="Remove ad elements from installed apps after they load. Takes effect the next time an app opens."
					control={
						<Toggle
							id="adblock-enabled"
							checked={adblockEnabled}
							onChange={handleAdblock}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Launcher">
				{visibleApps.map(app => (
					<SettingsRow
						key={app.id}
						label={app.title}
						description={app.adminOnly ? "Admin only" : undefined}
						control={
							<Toggle
								id={`app-vis-${app.id}`}
								checked={isVisible(app)}
								onChange={v => toggle(app.id, v)}
							/>
						}
					/>
				))}
			</SettingsCard>

			<SettingsCard title="Store">
				<SettingsRow
					label="App Store"
					description="Browse and install community apps"
					control={
						<button
							className="os-sbtn"
							onClick={() => openApp?.("store")}
						>
							Open the Store
						</button>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Accessibility ─────────────────────────────────────────────────
function AccessibilitySection() {
	const [reduceMotion, setReduceMotion] = useState(() => !!(readJson("mathlabos-a11y-v1") ?? {}).reduceMotion);
	const [highContrast, setHighContrast] = useState(() => !!readShell().highContrast);
	const [fontScale,    setFontScale]    = useState(() => readShell().fontScale ?? 90);
	const [cursorLarge,  setCursorLarge]  = useState(() => readShell().cursorSize === "large");
	const [stickyShelf,  setStickyShelf]  = useState(() => !!readShell().stickyShelf);
	const [srHints,      setSrHints]      = useState(() => !!readShell().screenReaderHints);

	function handleReduceMotion(val) {
		setReduceMotion(val);
		const a11y = readJson("mathlabos-a11y-v1") ?? {};
		a11y.reduceMotion = val;
		writeJson("mathlabos-a11y-v1", a11y);
		document.documentElement.classList.toggle("os-reduce-motion", val);
		window.dispatchEvent(new CustomEvent("mathlabos-a11y", { detail: a11y }));
	}

	function handleHighContrast(val) {
		setHighContrast(val);
		writeShell({ highContrast: val });
		document.documentElement.classList.toggle("os-high-contrast", val);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { highContrast: val } }));
	}

	function handleFontScale(val) {
		const n = Number(val);
		setFontScale(n);
		writeShell({ fontScale: n });
		document.documentElement.style.setProperty("--os-font-scale", String(n / 100));
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { fontScale: n } }));
	}

	function handleCursorLarge(val) {
		setCursorLarge(val);
		writeShell({ cursorSize: val ? "large" : "default" });
		document.documentElement.classList.toggle("os-large-cursor", val);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { cursorSize: val ? "large" : "default" } }));
	}

	function handleStickyShelf(val) {
		setStickyShelf(val);
		writeShell({ stickyShelf: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { stickyShelf: val } }));
	}

	function handleSrHints(val) {
		setSrHints(val);
		writeShell({ screenReaderHints: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { screenReaderHints: val } }));
	}

	const [strongFocus, setStrongFocus] = useState(() => !!readShell().strongFocus);
	const [grayscale, setGrayscale] = useState(() => !!readShell().grayscale);

	return (
		<>
			<SettingsCard title="Display">
				<SettingsRow
					label="Reduce motion"
					description="Minimise animations and transitions across MathLabOS (adds os-reduce-motion class to root)"
					control={
						<Toggle
							id="a11y-reduce-motion"
							checked={reduceMotion}
							onChange={handleReduceMotion}
						/>
					}
				/>
				<SettingsRow
					label="High contrast"
					description="Increase contrast for text and interface elements (adds os-high-contrast class to root)"
					control={
						<Toggle
							id="a11y-high-contrast"
							checked={highContrast}
							onChange={handleHighContrast}
						/>
					}
				/>
				<SettingsRow
					label="Strong keyboard focus rings"
					description="Show high-visibility focus outlines when navigating with Tab"
					control={
						<Toggle
							id="a11y-strong-focus"
							checked={strongFocus}
							onChange={val => {
								setStrongFocus(val);
								writeShell({ strongFocus: val });
								window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { strongFocus: val } }));
							}}
						/>
					}
				/>
				<SettingsRow
					label="Grayscale display"
					description="Remove all colour saturation across the desktop"
					control={
						<Toggle
							id="a11y-grayscale"
							checked={grayscale}
							onChange={val => {
								setGrayscale(val);
								writeShell({ grayscale: val });
								window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { grayscale: val } }));
							}}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Text">
				<SettingsRow
					label="Text size"
					description={`${fontScale}% — drag to adjust between 80% and 150% (CSS zoom via --os-font-scale on .os-root)`}
					control={
						<input
							type="range"
							className="os-sslider"
							min={80}
							max={150}
							step={5}
							value={fontScale}
							onChange={e => handleFontScale(e.target.value)}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Cursor and input">
				<SettingsRow
					label="Larger cursor"
					description="Use a larger mouse cursor (adds os-large-cursor class to root)"
					control={
						<Toggle
							id="a11y-large-cursor"
							checked={cursorLarge}
							onChange={handleCursorLarge}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Shelf">
				<SettingsRow
					label="Sticky shelf"
					description="Keep the shelf always visible, even in full-screen apps"
					control={
						<Toggle
							id="a11y-sticky-shelf"
							checked={stickyShelf}
							onChange={handleStickyShelf}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Screen reader">
				<SettingsRow
					label="Screen reader hints"
					description="Enable extra ARIA labels and hints for assistive technologies (stored only)"
					control={
						<Toggle
							id="a11y-sr-hints"
							checked={srHints}
							onChange={handleSrHints}
						/>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Language and region ───────────────────────────────────────────
function LanguageSection() {
	const [language,   setLanguage]   = useState(() => readShell().language   ?? "en");
	const [dateFormat, setDateFormat] = useState(() => readShell().dateFormat ?? "browser");

	function handleLanguage(val) {
		setLanguage(val);
		writeShell({ language: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { language: val } }));
	}

	function handleDateFormat(val) {
		setDateFormat(val);
		writeShell({ dateFormat: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { dateFormat: val } }));
	}

	const exampleDate = new Date();
	const d = exampleDate.getDate().toString().padStart(2, "0");
	const m = (exampleDate.getMonth() + 1).toString().padStart(2, "0");
	const y = exampleDate.getFullYear();
	const examples = {
		browser: new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(exampleDate),
		dmy:     `${d}/${m}/${y}`,
		mdy:     `${m}/${d}/${y}`,
	};

	return (
		<>
			<SettingsCard title="Language">
				<SettingsRow
					label="Display language"
					description="Language used in MathLabOS (stored; full localisation support is planned)"
					control={
						<select
							className="os-sselect"
							value={language}
							onChange={e => handleLanguage(e.target.value)}
						>
							<option value="en">English</option>
							<option value="es">Español (Spanish)</option>
						</select>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Region">
				<SettingsRow
					label="Date format"
					description={`Example: ${examples[dateFormat]}`}
					control={
						<select
							className="os-sselect"
							value={dateFormat}
							onChange={e => handleDateFormat(e.target.value)}
						>
							<option value="browser">Browser default</option>
							<option value="dmy">DD/MM/YYYY</option>
							<option value="mdy">MM/DD/YYYY</option>
						</select>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Advanced ──────────────────────────────────────────────────────
function AdvancedSection() {
	return <DeveloperSection />;
}

// ── main component ────────────────────────────────────────────────
export default function SettingsApp({ windowId, props }) {
	const [activeGroup, setActiveGroup] = useState(props?.section || "network");
	const [search, setSearch] = useState("");
	const searchRef = useRef(null);

	// Apply stored settings on mount
	useEffect(() => {
		const shell = readShell();

		// Font scale
		const scale = shell.fontScale ?? 90;
		document.documentElement.style.setProperty("--os-font-scale", String(scale / 100));

		// High contrast
		if (shell.highContrast) document.documentElement.classList.add("os-high-contrast");

		// Reduce motion
		const a11y = readJson("mathlabos-a11y-v1") ?? {};
		if (a11y.reduceMotion) document.documentElement.classList.add("os-reduce-motion");

		// Cursor size
		if (shell.cursorSize === "large") document.documentElement.classList.add("os-large-cursor");

		// Accent colour
		const accent = shell.accent ?? "blue";
		applyAccentPref(accent);

		// Brightness
		if (shell.brightness != null) {
			document.documentElement.style.setProperty("--os-brightness", (shell.brightness / 100).toFixed(2));
		}

		// Theme
		const theme = readJson("mathlabos-theme-v1") ?? "system";
		applyThemePref(theme);

		// Clock data attributes
		if (shell.showSeconds) document.documentElement.setAttribute("data-show-seconds", "1");
		else document.documentElement.removeAttribute("data-show-seconds");

		if (shell.use24h) document.documentElement.setAttribute("data-use24h", "1");
		else document.documentElement.removeAttribute("data-use24h");

		// Volume
		if (shell.volume != null) window.mathlabosVolume = shell.volume / 100;
	}, []);

	const isSearching = search.length > 0;
	const filteredGroups = isSearching
		? GROUPS.filter(g => groupMatches(g, search))
		: GROUPS;

	const groupsToShow = isSearching
		? filteredGroups
		: GROUPS.filter(g => g.id === activeGroup);

	function renderGroup(id) {
		switch (id) {
			case "network":           return <NetworkSection key={id} />;
			case "accounts":          return <AccountsSection key={id} />;
			case "device":            return <DeviceSection key={id} />;
			case "personalization":   return <PersonalizationSection key={id} />;
			case "sound":             return <SoundSection key={id} />;
			case "notifications":     return <NotificationsSection key={id} />;
			case "shelf":             return <ShelfSection key={id} />;
			case "privacy":           return <PrivacySection key={id} />;
			case "apps":              return <AppsSection key={id} />;
			case "accessibility":     return <AccessibilitySection key={id} />;
			case "advanced":          return <AdvancedSection key={id} />;
			case "about":             return <div key={id} className="os-sabout-wrap"><AboutSection /></div>;
			default:                  return null;
		}
	}

	return (
		<div
			className="os-settings2"
			tabIndex={-1}
			onKeyDown={(e) => {
				if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
					e.preventDefault();
					searchRef.current?.focus();
				}
			}}
		>
			<aside className="os-settings2-sidebar">
				<div className="os-settings2-search-wrap">
					<input
						ref={searchRef}
						type="search"
						className="os-settings2-search"
						placeholder="Search settings"
						value={search}
						onChange={e => setSearch(e.target.value)}
						aria-label="Search settings"
					/>
				</div>
				<nav className="os-settings2-nav" aria-label="Settings groups">
					{GROUPS.map(g => (
						<button
							key={g.id}
							className={
								"os-settings2-navitem" +
								(activeGroup === g.id && !isSearching ? " os-settings2-navitem--active" : "")
							}
							onClick={() => { setActiveGroup(g.id); setSearch(""); }}
						>
							{g.label}
						</button>
					))}
				</nav>
			</aside>

			<main className="os-settings2-main">
				{isSearching && filteredGroups.length === 0 && (
					<p className="os-settings2-empty">No settings match "{search}"</p>
				)}
				{groupsToShow.map(g => (
					<section key={g.id} className="os-settings2-section">
						{isSearching && <h2 className="os-settings2-group-title">{g.label}</h2>}
						{renderGroup(g.id)}
					</section>
				))}
			</main>
		</div>
	);
}
