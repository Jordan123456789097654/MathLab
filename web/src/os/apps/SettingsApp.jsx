import AboutSection from "./AboutSection.jsx";
import { useState, useEffect, useRef } from "react";
import { getPerfMode, setPerfMode } from "../perf.js";
import { APPS } from "./registry.js";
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

// ── wallpapers ────────────────────────────────────────────────────
const WALLPAPERS = [
	"Default (gradient)",
	"Mesh gradient",
	"Solid colour",
	"Aurora",
	"Night sky",
];

// ── sidebar groups (ChromeOS order) ──────────────────────────────
const GROUPS = [
	{ id: "network",           label: "Network",              keywords: "wifi wi-fi online offline internet connection network" },
	{ id: "bluetooth",         label: "Bluetooth",            keywords: "bluetooth wireless pair connect" },
	{ id: "connected-devices", label: "Connected devices",    keywords: "usb devices peripherals connected hardware" },
	{ id: "accounts",          label: "Accounts",             keywords: "account sign in signout user admin login" },
	{ id: "device",            label: "Device",               keywords: "displays brightness storage power performance keyboard battery disk files device" },
	{ id: "personalization",   label: "Personalization",      keywords: "wallpaper theme light dark system shelf auto-hide background appearance" },
	{ id: "search-assistant",  label: "Search and Assistant", keywords: "search assistant google" },
	{ id: "privacy",           label: "Security and Privacy", keywords: "privacy security clear data local storage delete" },
	{ id: "apps",              label: "Apps",                 keywords: "apps launcher visibility show hide applications" },
	{ id: "accessibility",     label: "Accessibility",        keywords: "motion contrast font text scale a11y accessibility reduce larger" },
	{ id: "advanced",          label: "Advanced",             keywords: "advanced developer debug developer-mode reset" },
	{ id: "about",             label: "About ChromeOS",       keywords: "about version credits changelog mathLabOS libraries" },
];

function groupMatches(group, q) {
	if (!q) return true;
	const lq = q.toLowerCase();
	return group.label.toLowerCase().includes(lq) || group.keywords.toLowerCase().includes(lq);
}

// ── reusable components ───────────────────────────────────────────
function SettingsRow({ label, description, control }) {
	return (
		<div className="os-srow">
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
	const [battery, setBattery] = useState(null);
	const [storage, setStorage] = useState(null);
	const [perfMode, setPerfModeState] = useState(() => getPerfMode());
	const [brightness, setBrightness] = useState(80);

	useEffect(() => {
		let alive = true;

		if (navigator.getBattery) {
			navigator.getBattery().then(bat => {
				if (!alive) return;
				function update() {
					if (alive) setBattery({ level: bat.level, charging: bat.charging });
				}
				update();
				bat.addEventListener("levelchange", update);
				bat.addEventListener("chargingchange", update);
			});
		}

		fetch("/api/files/usage")
			.then(r => r.ok ? r.json() : null)
			.then(data => { if (alive && data) setStorage(data); })
			.catch(() => {});

		return () => { alive = false; };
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
							onChange={e => setBrightness(Number(e.target.value))}
							aria-label="Brightness"
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Storage management">
				{storage ? (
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
				) : (
					<SettingsRow label="Files" description="Loading storage usage…" />
				)}
			</SettingsCard>

			<SettingsCard title="Power">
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
	const [wallpaperIndex, setWallpaperIndex] = useState(() => readShell().wallpaperIndex ?? 0);
	const [theme, setTheme] = useState(() => readJson("mathlabos-theme-v1") ?? "system");
	const [autoHide, setAutoHide] = useState(() => !!readShell().autoHide);

	function handleWallpaper(idx) {
		setWallpaperIndex(idx);
		writeShell({ wallpaperIndex: idx });
		window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: idx }));
	}

	function handleTheme(val) {
		setTheme(val);
		writeJson("mathlabos-theme-v1", val);
		window.dispatchEvent(new CustomEvent("mathlabos-theme", { detail: val }));
		const root = document.documentElement;
		if (val === "light") root.setAttribute("data-theme", "light");
		else if (val === "dark") root.setAttribute("data-theme", "dark");
		else root.removeAttribute("data-theme");
	}

	function handleAutoHide(val) {
		setAutoHide(val);
		writeShell({ autoHide: val });
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: { autoHide: val } }));
	}

	return (
		<>
			<SettingsCard title="Background">
				<SettingsRow
					label="Wallpaper"
					description="Choose a background for your desktop"
					control={
						<select
							className="os-sselect"
							value={wallpaperIndex}
							onChange={e => handleWallpaper(Number(e.target.value))}
						>
							{WALLPAPERS.map((w, i) => (
								<option key={i} value={i}>{w}</option>
							))}
						</select>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Theme">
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
			</SettingsCard>

			<SettingsCard title="Shelf">
				<SettingsRow
					label="Auto-hide shelf"
					description="Automatically hide the shelf when not in use"
					control={
						<Toggle
							id="shelf-autohide"
							checked={autoHide}
							onChange={handleAutoHide}
						/>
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
	const [confirmed, setConfirmed] = useState(false);

	function clearData() {
		if (!confirmed) {
			setConfirmed(true);
			return;
		}
		const toRemove = [];
		for (let i = 0; i < localStorage.length; i++) {
			const k = localStorage.key(i);
			if (k && k.startsWith("mathlabos-")) toRemove.push(k);
		}
		toRemove.forEach(k => localStorage.removeItem(k));
		setConfirmed(false);
		window.dispatchEvent(new Event("mathlabos-data-cleared"));
	}

	return (
		<>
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
		</>
	);
}

// ── Apps ──────────────────────────────────────────────────────────
function AppsSection() {
	const account = getAccount();
	const isAdmin = !!account?.isAdmin;
	const visibleApps = APPS.filter(a => !a.adminOnly || isAdmin);

	const [visibility, setVisibility] = useState(() => readJson("mathlabos-app-visibility-v1") ?? {});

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

	return (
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
	);
}

// ── Accessibility ─────────────────────────────────────────────────
function AccessibilitySection() {
	const [reduceMotion, setReduceMotion] = useState(() => !!(readJson("mathlabos-a11y-v1") ?? {}).reduceMotion);
	const [highContrast, setHighContrast] = useState(() => !!readShell().highContrast);
	const [fontScale, setFontScale] = useState(() => readShell().fontScale ?? 100);

	function handleReduceMotion(val) {
		setReduceMotion(val);
		const a11y = readJson("mathlabos-a11y-v1") ?? {};
		a11y.reduceMotion = val;
		writeJson("mathlabos-a11y-v1", a11y);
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

	return (
		<>
			<SettingsCard title="Display">
				<SettingsRow
					label="Reduce motion"
					description="Minimise animations and transitions across MathLabOS"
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
					description="Increase contrast for text and interface elements"
					control={
						<Toggle
							id="a11y-high-contrast"
							checked={highContrast}
							onChange={handleHighContrast}
						/>
					}
				/>
			</SettingsCard>

			<SettingsCard title="Text">
				<SettingsRow
					label="Text size"
					description={`${fontScale}% — drag to adjust between 100% and 130%`}
					control={
						<input
							type="range"
							className="os-sslider"
							min={100}
							max={130}
							step={5}
							value={fontScale}
							onChange={e => handleFontScale(e.target.value)}
						/>
					}
				/>
			</SettingsCard>
		</>
	);
}

// ── Advanced ──────────────────────────────────────────────────────
function AdvancedSection() {
	return (
		<SettingsCard title="Developer">
			<SettingsRow
				label="Developer mode"
				description="Advanced developer options are not yet available in MathLabOS."
			/>
		</SettingsCard>
	);
}

// ── main component ────────────────────────────────────────────────
export default function SettingsApp({ windowId, props }) {
	const [activeGroup, setActiveGroup] = useState("network");
	const [search, setSearch] = useState("");
	const searchRef = useRef(null);

	// Apply stored settings on mount
	useEffect(() => {
		const shell = readShell();
		const scale = shell.fontScale ?? 100;
		document.documentElement.style.setProperty("--os-font-scale", String(scale / 100));
		if (shell.highContrast) document.documentElement.classList.add("os-high-contrast");
		const theme = readJson("mathlabos-theme-v1") ?? "system";
		if (theme === "light") document.documentElement.setAttribute("data-theme", "light");
		else if (theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
	}, []);

	// Ctrl+F / Cmd+F focuses the search box within the settings window
	useEffect(() => {
		function onKey(e) {
			if ((e.ctrlKey || e.metaKey) && e.key === "f") {
				e.preventDefault();
				searchRef.current?.focus();
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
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
			case "bluetooth":         return <BluetoothSection key={id} />;
			case "connected-devices": return <ConnectedDevicesSection key={id} />;
			case "accounts":          return <AccountsSection key={id} />;
			case "device":            return <DeviceSection key={id} />;
			case "personalization":   return <PersonalizationSection key={id} />;
			case "search-assistant":  return <SearchAssistantSection key={id} />;
			case "privacy":           return <PrivacySection key={id} />;
			case "apps":              return <AppsSection key={id} />;
			case "accessibility":     return <AccessibilitySection key={id} />;
			case "advanced":          return <AdvancedSection key={id} />;
			case "about":             return <div key={id} className="os-sabout-wrap"><AboutSection /></div>;
			default:                  return null;
		}
	}

	return (
		<div className="os-settings2">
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
