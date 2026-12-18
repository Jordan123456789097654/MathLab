// Desktop surface: wallpaper, icons for pinned launcher apps, and right-click menu.

import { useEffect, useRef, useState } from "react";
import { visibleApps } from "../apps/registry.js";
import { Icon } from "../icons/OsIcon.jsx";
import { workArea } from "../windows/workArea.js";
import DailyVerse from "./DailyVerse.jsx";
import DesktopWidgets, { WIDGET_DEFS, loadWidgetsConfig, saveWidgetsConfig } from "./DesktopWidgets.jsx";

function AppIcon({ icon, size = 36 }) {
	if (!icon) return null;
	const isWord = /^[a-zA-Z][a-zA-Z0-9]*$/.test(icon);
	if (isWord) return <Icon name={icon} size={size} />;
	return <span className="os-icon-emoji" aria-hidden="true">{icon}</span>;
}

// Every built-in wallpaper carries the MathLabOS logo. The custom upload is separate.
const LOGO = "url(/mathlabos-logo.svg) center 42% / min(70vw, 720px) no-repeat";

// Each entry: { name, bg } — bg is the CSS background value (without the logo layer).
// Redesigned originals (1–4) + 3 unchanged originals (5–7) + 12 new wallpapers (8–19).
const WALLPAPER_DEFS = [
	/* 1 — Ocean Depths: redesigned default, rich teal-to-indigo sweep */
	{ name: "Ocean Depths",   bg: "linear-gradient(145deg,#0b1e3d 0%,#0d4c7a 35%,#0a7ea4 65%,#06b6c8 100%)" },
	/* 2 — Midnight City: redesigned dark navy with cobalt accent */
	{ name: "Midnight City",  bg: "linear-gradient(160deg,#060b18 0%,#0f1f45 45%,#1a3a8f 80%,#2251c5 100%)" },
	/* 3 — Cosmic Violet: redesigned deep space purple */
	{ name: "Cosmic Violet",  bg: "radial-gradient(ellipse at 30% 25%,#5b21b6 0%,#1e0a40 50%,#0d0d1a 100%)" },
	/* 4 — Forest Night: redesigned dark green with emerald glow */
	{ name: "Forest Night",   bg: "linear-gradient(155deg,#071a0f 0%,#0d3b22 40%,#1a5c38 70%,#22845a 100%)" },
	/* 5 — original (unchanged) */
	{ name: "Crimson Dusk",   bg: "linear-gradient(135deg,#2d1515 0%,#450920 50%,#7b2d8b 100%)" },
	/* 6 — original (unchanged) */
	{ name: "Slate Horizon",  bg: "linear-gradient(135deg,#1c2833 0%,#2c3e50 50%,#3d566e 100%)" },
	/* 7 — original (unchanged) */
	{ name: "Ember Glow",     bg: "linear-gradient(135deg,#2c1810 0%,#6b2737 50%,#c95e1e 100%)" },

	/* ── 12 NEW WALLPAPERS ── */
	/* 8 — Aurora Borealis: green-cyan-pink shimmer */
	{ name: "Aurora Borealis", bg: "linear-gradient(170deg,#011c14 0%,#024d33 20%,#00a878 45%,#00d4c2 65%,#c026d3 85%,#6b21a8 100%)" },
	/* 9 — Sunset Reef: warm coral-to-purple */
	{ name: "Sunset Reef",    bg: "linear-gradient(135deg,#ff6b35 0%,#f7931e 25%,#e040b6 60%,#5b21b6 100%)" },
	/* 10 — Rose Gold: gentle pink-gold shimmer */
	{ name: "Rose Gold",      bg: "radial-gradient(ellipse at 60% 40%,#f9c5d1 0%,#e8809c 30%,#b8465a 60%,#5c1a2c 100%)" },
	/* 11 — Arctic Frost: pale ice blue */
	{ name: "Arctic Frost",   bg: "linear-gradient(145deg,#dff6ff 0%,#93d5ef 30%,#3b9fcc 60%,#1a5a8a 100%)" },
	/* 12 — Molten Lava: fiery red-orange */
	{ name: "Molten Lava",    bg: "radial-gradient(ellipse at 50% 70%,#ff4500 0%,#b22222 40%,#4a0000 80%,#1a0000 100%)" },
	/* 13 — Deep Space: star-field dark with blue nebula */
	{ name: "Deep Space",     bg: "radial-gradient(ellipse at 20% 60%,#1e3a8a 0%,#0c1445 40%,#030712 100%)" },
	/* 14 — Peach Haze: soft pastel sunrise */
	{ name: "Peach Haze",     bg: "linear-gradient(160deg,#fde68a 0%,#fca5a5 35%,#f472b6 65%,#c026d3 100%)" },
	/* 15 — Neon Night: vivid cyan-pink city lights */
	{ name: "Neon Night",     bg: "linear-gradient(135deg,#0f0f0f 0%,#0d2033 25%,#00f5d4 50%,#f20089 75%,#1a001a 100%)" },
	/* 16 — Sage Meadow: calm green nature tones */
	{ name: "Sage Meadow",    bg: "linear-gradient(170deg,#1a3a1a 0%,#2d6a2d 30%,#52a85a 60%,#8bc88b 100%)" },
	/* 17 — Golden Hour: amber sunset */
	{ name: "Golden Hour",    bg: "linear-gradient(155deg,#92400e 0%,#d97706 30%,#fbbf24 55%,#fef3c7 100%)" },
	/* 18 — Nebula Dream: abstract purple-blue clouds */
	{ name: "Nebula Dream",   bg: "radial-gradient(ellipse at 40% 30%,#7c3aed 0%,#2563eb 35%,#1e40af 60%,#0f172a 100%)" },
	/* 19 — Tidal Wave: deep ocean greens and teals */
	{ name: "Tidal Wave",     bg: "linear-gradient(145deg,#042f2e 0%,#065f46 30%,#059669 55%,#34d399 80%,#6ee7b7 100%)" },
];

export const GRADIENTS = WALLPAPER_DEFS.map((w) => LOGO + ", " + w.bg);
export const WALLPAPER_NAMES = WALLPAPER_DEFS.map((w) => w.name);

function loadShellPref(key, fallback) {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		return key in all ? all[key] : fallback;
	} catch { return fallback; }
}

function saveShellPref(key, value) {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		all[key] = value;
		localStorage.setItem("mathlabos-shell-v1", JSON.stringify(all));
	} catch {}
}

export default function Desktop({ openApp, wallpaper, onChangeWallpaper, children }) {
	const fileRef = useRef(null);
	const [ctxMenu, setCtxMenu] = useState(null);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [sortAsc, setSortAsc] = useState(() => loadShellPref("sortIcons", false));
	const [showVerse, setShowVerse] = useState(() => loadShellPref("showDailyVerse", true));
	const [widgetsCfg, setWidgetsCfg] = useState(loadWidgetsConfig);

	useEffect(() => {
		function syncWidgets() {
			setWidgetsCfg(loadWidgetsConfig());
		}
		window.addEventListener("mathlabos-widgets", syncWidgets);
		window.addEventListener("storage", syncWidgets);
		return () => {
			window.removeEventListener("mathlabos-widgets", syncWidgets);
			window.removeEventListener("storage", syncWidgets);
		};
	}, []);

	useEffect(() => {
		function syncVerse() {
			setShowVerse(loadShellPref("showDailyVerse", true));
		}
		window.addEventListener("mathlabos-shell", syncVerse);
		window.addEventListener("storage", syncVerse);
		return () => {
			window.removeEventListener("mathlabos-shell", syncVerse);
			window.removeEventListener("storage", syncVerse);
		};
	}, []);

	// Close context menu or wallpaper picker on Escape.
	useEffect(() => {
		if (!ctxMenu && !pickerOpen) return;
		function onKey(e) {
			if (e.key === "Escape") {
				setCtxMenu(null);
				setPickerOpen(false);
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [ctxMenu, pickerOpen]);

	// Live wallpaper updates from SettingsApp.
	useEffect(() => {
		function onWallpaper(e) {
			const idx = Number(e.detail);
			if (Number.isFinite(idx)) {
				onChangeWallpaper?.({ type: "gradient", index: idx });
			}
		}
		window.addEventListener("mathlabos-wallpaper", onWallpaper);
		return () => window.removeEventListener("mathlabos-wallpaper", onWallpaper);
	}, [onChangeWallpaper]);

	const desktopApps = visibleApps().filter(a => a.launcher && a.pinned);
	const sortedApps = sortAsc
		? [...desktopApps].sort((a, b) => a.title.localeCompare(b.title))
		: desktopApps;

	const wp = wallpaper ?? { type: "gradient", index: 0 };
	const bgStyle = wp.type === "image"
		? { backgroundImage: `url(${wp.url})`, backgroundSize: "cover", backgroundPosition: "center" }
		: { background: GRADIENTS[wp.index % GRADIENTS.length] };

	function onContextMenu(e) {
		if (e.target.closest(".os-window, .os-desktop-icon, .os-shelf, .os-widget-card")) return;
		e.preventDefault();
		setCtxMenu({
			x: Math.max(8, Math.min(e.clientX, window.innerWidth - 210)),
			y: Math.max(8, Math.min(e.clientY, workArea().h - 360)),
		});
	}

	function handleFile(e) {
		const file = e.target.files?.[0];
		if (!file) return;
		const url = URL.createObjectURL(file);
		onChangeWallpaper?.({ type: "image", url });
		e.target.value = "";
		setPickerOpen(false);
	}

	function pickGradient(i) {
		onChangeWallpaper?.({ type: "gradient", index: i });
		setPickerOpen(false);
	}

	function toggleSort() {
		const next = !sortAsc;
		setSortAsc(next);
		saveShellPref("sortIcons", next);
		setCtxMenu(null);
	}

	function toggleVerse() {
		const next = !showVerse;
		setShowVerse(next);
		saveShellPref("showDailyVerse", next);
		window.dispatchEvent(new Event("mathlabos-shell"));
		setCtxMenu(null);
	}

	return (
		<div
			className="os-desktop"
			style={bgStyle}
			onContextMenu={onContextMenu}
			onClick={() => { setCtxMenu(null); setPickerOpen(false); }}
		>
			<DailyVerse />
			<DesktopWidgets />
			<div className="os-desktop-icons">
				{sortedApps.map(app => (
					<button
						key={app.id}
						className="os-desktop-icon"
						onDoubleClick={() => openApp(app.id)}
						onKeyDown={e => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								setCtxMenu(null);
								setPickerOpen(false);
								openApp(app.id);
							}
						}}
						title={app.title}
						onClick={e => {
							e.stopPropagation();
							setCtxMenu(null);
							setPickerOpen(false);
						}}
					>
						<span className="os-icon-graphic">
							<AppIcon icon={app.icon} size={36} />
						</span>
						<span className="os-icon-label">{app.title}</span>
					</button>
				))}
			</div>

			{/* Window layer rendered as children */}
			{children}

			{ctxMenu && (
				<div
					className="os-ctx-menu"
					style={{ left: ctxMenu.x, top: ctxMenu.y }}
					onClick={e => e.stopPropagation()}
				>
					<button
						className="os-ctx-item"
						onClick={() => { setPickerOpen(true); setCtxMenu(null); }}
					>
						Change wallpaper
					</button>
					<button className="os-ctx-item" onClick={toggleSort}>
						{sortAsc ? "Unsort icons" : "Sort icons A–Z"}
					</button>
					<button className="os-ctx-item" onClick={toggleVerse}>
						{showVerse ? "Hide Verse of the Day" : "Show Verse of the Day"}
					</button>
					<button
						className="os-ctx-item"
						onClick={() => { openApp("settings"); setCtxMenu(null); }}
					>
						Open Settings
					</button>
					<button
						className="os-ctx-item"
						onClick={() => { openApp("settings", { section: "device" }); setCtxMenu(null); }}
					>
						Display settings
					</button>
					<button
						className="os-ctx-item"
						onClick={() => { openApp("files"); setCtxMenu(null); }}
					>
						New folder (in Files)
					</button>
					<div className="os-ctx-sep" />
					<div className="os-ctx-label">Desktop Widgets</div>
					{WIDGET_DEFS.map((w) => (
						<button
							key={w.id}
							className="os-ctx-item"
							onClick={() => {
								const next = saveWidgetsConfig({ [w.id]: !widgetsCfg[w.id] });
								setWidgetsCfg(next);
								setCtxMenu(null);
							}}
						>
							{widgetsCfg[w.id] ? "✓ " : "   "}{w.label}
						</button>
					))}
				</div>
			)}

			{pickerOpen && (
				<div
					className="os-wallpaper-picker"
					role="dialog"
					aria-label="Choose wallpaper"
					onClick={e => e.stopPropagation()}
				>
					<div className="os-wallpaper-header">
						<div className="os-wallpaper-heading">Choose wallpaper</div>
						<button
							type="button"
							className="os-wallpaper-close"
							onClick={() => setPickerOpen(false)}
							aria-label="Close wallpaper picker"
						>
							<Icon name="close" size={16} />
						</button>
					</div>
					<div className="os-wallpaper-swatches">
						{GRADIENTS.map((g, i) => (
							<button
								key={i}
								className={"os-wallpaper-swatch" + (wp.type === "gradient" && wp.index === i ? " active" : "")}
								style={{ background: g }}
								onClick={() => pickGradient(i)}
								aria-label={WALLPAPER_NAMES[i] || ("Gradient " + (i + 1))}
								title={WALLPAPER_NAMES[i] || ("Gradient " + (i + 1))}
							/>
						))}
					</div>
					<button
						className="os-wallpaper-upload-btn"
						onClick={() => fileRef.current?.click()}
					>
						Upload image…
					</button>
					<input
						ref={fileRef}
						type="file"
						accept="image/*"
						style={{ display: "none" }}
						onChange={handleFile}
					/>
				</div>
			)}
		</div>
	);
}
