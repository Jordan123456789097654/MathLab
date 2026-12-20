import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import "./developersPortal.css";

const HEX6_RE = /^#[0-9a-f]{6}$/i;
const SAFE_HEX_RE = /^#[0-9a-f]{3,8}$/i;
const SAFE_GRADIENT_RE = /^(linear|radial)-gradient\(\s*[a-zA-Z0-9\s,%.#()-]+\s*\)$/i;
const FORBIDDEN_CSS_RE = /[;{}<>\\]|url\s*\(|expression\s*\(|javascript:|var\s*\(|\/\*/i;

export const ANIMATED_WALLPAPER_PRESETS = [
	{ id: "", name: "None (Static Wallpaper)" },
	{ id: "waves", name: "Gradient Waves" },
	{ id: "starfield", name: "Starfield" },
	{ id: "sky", name: "Time-of-Day Sky" },
	{ id: "aurora", name: "Aurora Borealis" },
	{ id: "matrix", name: "Matrix Rain" },
	{ id: "bokeh", name: "Floating Bokeh" },
	{ id: "synthwave", name: "Synthwave Grid" },
	{ id: "fireflies", name: "Midnight Fireflies" },
	{ id: "snowfall", name: "Christmas Snowfall" },
	{ id: "holiday_lights", name: "Christmas Lights" },
	{ id: "new_year", name: "New Year Fireworks" },
];

const CUSTOM_ICON_APPS = [
	{ id: "browser", label: "Browser", glyph: "🌐", hue: "linear-gradient(135deg,#38bdf8,#2563eb)" },
	{ id: "games", label: "Games", glyph: "🎮", hue: "linear-gradient(135deg,#a855f7,#6366f1)" },
	{ id: "chat", label: "Chat", glyph: "💬", hue: "linear-gradient(135deg,#22c55e,#16a34a)" },
	{ id: "files", label: "Files", glyph: "📁", hue: "linear-gradient(135deg,#38bdf8,#0284c7)" },
	{ id: "settings", label: "Settings", glyph: "⚙️", hue: "linear-gradient(135deg,#64748b,#334155)" },
	{ id: "shop", label: "Shop", glyph: "🛍️", hue: "linear-gradient(135deg,#f59e0b,#d97706)" },
	{ id: "musicplayer", label: "Music", glyph: "🎵", hue: "linear-gradient(135deg,#ec4899,#db2777)" },
	{ id: "themes", label: "Themes", glyph: "🎨", hue: "linear-gradient(135deg,#f472b6,#9333ea)" },
	{ id: "notes", label: "Notes", glyph: "📝", hue: "linear-gradient(135deg,#eab308,#ca8a04)" },
	{ id: "calculator", label: "Calculator", glyph: "🧮", hue: "linear-gradient(135deg,#06b6d4,#0891b2)" },
	{ id: "clock", label: "Clock", glyph: "⏰", hue: "linear-gradient(135deg,#6366f1,#4f46e5)" },
	{ id: "camera", label: "Camera", glyph: "📷", hue: "linear-gradient(135deg,#f43f5e,#e11d48)" },
	{ id: "photos", label: "Photos", glyph: "🖼️", hue: "linear-gradient(135deg,#fb923c,#ea580c)" },
	{ id: "bible", label: "Bible", glyph: "📖", hue: "linear-gradient(135deg,#8b5cf6,#6d28d9)" },
	{ id: "arcade", label: "Arcade", glyph: "🕹️", hue: "linear-gradient(135deg,#ef4444,#b91c1c)" },
	{ id: "terminal", label: "Terminal", glyph: ">_", hue: "linear-gradient(135deg,#34d399,#059669)" },
];

const DEFAULT_THEME = {
	name: "Cobalt Glass",
	description: "Sleek dark ChromeOS-inspired glassmorphism with crisp cobalt accents.",
	accentColor: "#8ab4f8",
	bgColor: "#0b111e",
	surfaceColor: "#161f33",
	textColor: "#e8eaed",
	mutedTextColor: "#94a3b8",
	borderColor: "#28354f",
	shelfBgColor: "#0f172a",
	windowTitlebarColor: "#131c31",
	glassBlur: 12,
	cornerRadius: "rounded",
	windowShadow: "soft",
	wallpaperDim: 15,
	fontFamily: "default",
	iconPack: "default",
	windowOpacity: 0.92,
	shelfOpacity: 0.85,
	shelfStyle: "bar",
	windowBorderWidth: 1,
	accentGlow: false,
	uiAnimationSpeed: "normal",
	titlebarStyle: "chromeos",
	soundPack: "default",
	soundUrls: {},
	cursorPack: "default",
	cursorImage: "",
	bootBgColor: "#060913",
	bootAccentColor: "#8ab4f8",
	bootTagline: "MathLabOS",
	lockBgCss: "linear-gradient(135deg, #0b111e 0%, #162a4f 100%)",
	lockCardColor: "#161f33",
	customCss: "",
	wallpaperName: "Cobalt Horizon",
	wallpaperCss: "linear-gradient(135deg, #0b111e 0%, #162a4f 52%, #090d16 100%)",
	wallpaperImage: "",
	animatedWallpaper: "",
	customIcons: {},
};

const FALLBACK_TEMPLATES = [
	{
		slug: "starter-theme-pack",
		manifest: {
			...DEFAULT_THEME,
			name: "Starter Theme Pack",
			description: "Clean blank starter template for building custom MathLabOS themes and wallpaper packs.",
			wallpaperName: "Starter Slate",
			wallpaperCss: "linear-gradient(135deg, #0b111e 0%, #162238 50%, #0d1526 100%)",
		},
	},
	{
		slug: "midnight-neon-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Midnight Neon",
			description: "Electric cyan highlights over deep slate glass with crisp translucent surfaces.",
			accentColor: "#38bdf8",
			bgColor: "#090d16",
			surfaceColor: "#111827",
			textColor: "#f1f5f9",
			glassBlur: 16,
			cornerRadius: "rounded",
			iconPack: "vibrant",
			wallpaperName: "Midnight Neon Glow",
			wallpaperCss: "radial-gradient(circle at 20% 20%, #0c4a6e 0%, #090d16 55%, #05080f 100%)",
		},
	},
	{
		slug: "sunset-vapor-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Sunset Vapor",
			description: "Warm twilight magenta-to-amber gradient paired with pill-shaped glass windows.",
			accentColor: "#f472b6",
			bgColor: "#1a1025",
			surfaceColor: "#27173a",
			textColor: "#fdf2f8",
			borderColor: "#4c286b",
			shelfBgColor: "#1f1230",
			windowTitlebarColor: "#2b1942",
			glassBlur: 14,
			cornerRadius: "pill",
			iconPack: "vibrant",
			wallpaperName: "Twilight Horizon",
			wallpaperCss: "linear-gradient(135deg, #3b0764 0%, #9d174d 52%, #ea580c 100%)",
		},
	},
	{
		slug: "monochrome-minimal-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Monochrome Minimal",
			description: "Distraction-free high-contrast grayscale workspace with sharp corners and monochrome icons.",
			accentColor: "#e5e7eb",
			bgColor: "#0a0a0a",
			surfaceColor: "#171717",
			textColor: "#f5f5f5",
			mutedTextColor: "#a3a3a3",
			borderColor: "#2e2e2e",
			shelfBgColor: "#111111",
			windowTitlebarColor: "#1c1c1c",
			glassBlur: 8,
			cornerRadius: "sharp",
			iconPack: "monochrome",
			wallpaperName: "Carbon Matte",
			wallpaperCss: "linear-gradient(160deg, #171717 0%, #0a0a0a 65%, #000000 100%)",
		},
	},
	{
		slug: "emerald-terminal-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Emerald Terminal",
			description: "Phosphor emerald accents on obsidian green with sharp hacker-console geometry.",
			accentColor: "#34d399",
			bgColor: "#04110b",
			surfaceColor: "#082016",
			textColor: "#ecfdf5",
			mutedTextColor: "#6ee7b7",
			borderColor: "#11422e",
			shelfBgColor: "#061810",
			windowTitlebarColor: "#09261a",
			glassBlur: 10,
			cornerRadius: "sharp",
			fontFamily: "mono",
			iconPack: "default",
			wallpaperName: "Matrix Canopy",
			wallpaperCss: "radial-gradient(circle at 80% 15%, #065f46 0%, #04110b 55%, #020805 100%)",
			animatedWallpaper: "matrix",
		},
	},
	{
		slug: "aurora-borealis-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Aurora Borealis",
			description: "Arctic teal and violet northern lights with soft frosted glass windows.",
			accentColor: "#2dd4bf",
			bgColor: "#04151f",
			surfaceColor: "#0a2233",
			textColor: "#f0fdfa",
			borderColor: "#164e63",
			glassBlur: 18,
			cornerRadius: "rounded",
			iconPack: "vibrant",
			wallpaperName: "Polar Shimmer",
			wallpaperCss: "linear-gradient(155deg, #022c22 0%, #0f766e 45%, #4c1d95 100%)",
			animatedWallpaper: "aurora",
		},
	},
	{
		slug: "crimson-velvet-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Crimson Velvet",
			description: "Deep ruby surfaces and warm coral highlights with deep window elevation.",
			accentColor: "#fb7185",
			bgColor: "#16090d",
			surfaceColor: "#261018",
			textColor: "#fff1f2",
			borderColor: "#4c1d2e",
			shelfBgColor: "#1b0b11",
			windowTitlebarColor: "#2b121b",
			glassBlur: 14,
			cornerRadius: "rounded",
			windowShadow: "deep",
			wallpaperName: "Velvet Dusk",
			wallpaperCss: "linear-gradient(140deg, #4c0519 0%, #16090d 60%, #090305 100%)",
		},
	},
	{
		slug: "solar-amber-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Solar Amber",
			description: "Warm golden-hour amber accents over espresso slate with rounded typography.",
			accentColor: "#fbbf24",
			bgColor: "#14100a",
			surfaceColor: "#241d12",
			textColor: "#fef3c7",
			borderColor: "#45361e",
			shelfBgColor: "#1a140c",
			windowTitlebarColor: "#292014",
			glassBlur: 10,
			cornerRadius: "rounded",
			fontFamily: "rounded",
			wallpaperName: "Golden Horizon",
			wallpaperCss: "radial-gradient(circle at 75% 25%, #92400e 0%, #14100a 60%, #0a0805 100%)",
		},
	},
	{
		slug: "synthwave-grid-theme",
		manifest: {
			...DEFAULT_THEME,
			name: "Synthwave Grid",
			description: "Retro-futuristic neon magenta & cyan horizon built for late-night coding.",
			accentColor: "#e879f9",
			bgColor: "#0e071f",
			surfaceColor: "#1a0e36",
			textColor: "#fae8ff",
			borderColor: "#4a1d7a",
			shelfBgColor: "#130929",
			windowTitlebarColor: "#211145",
			glassBlur: 16,
			cornerRadius: "pill",
			windowShadow: "deep",
			iconPack: "vibrant",
			wallpaperName: "Retro Horizon",
			wallpaperCss: "linear-gradient(180deg, #1e1b4b 0%, #581c87 55%, #be185d 100%)",
			animatedWallpaper: "synthwave",
		},
	},
];

function validateThemeManifest(raw) {
	const errors = [];
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return { valid: false, errors: ["Manifest must be a JSON object."] };
	}

	const name = typeof raw.name === "string" ? raw.name.trim() : "";
	if (!name) errors.push("name is required (string, max 60 chars).");
	else if (name.length > 60) errors.push("name must be 60 characters or fewer.");

	if (raw.description !== undefined && typeof raw.description !== "string") {
		errors.push("description must be a string.");
	}

	for (const key of ["accentColor", "bgColor", "surfaceColor", "textColor"]) {
		if (typeof raw[key] !== "string" || !HEX6_RE.test(raw[key].trim())) {
			errors.push(`${key} must be a 6-digit hex color (e.g. #8ab4f8).`);
		}
	}

	for (const key of ["mutedTextColor", "borderColor", "shelfBgColor", "windowTitlebarColor"]) {
		if (raw[key] !== undefined && raw[key] !== "" && (typeof raw[key] !== "string" || !HEX6_RE.test(raw[key].trim()))) {
			errors.push(`${key} must be a 6-digit hex color if provided.`);
		}
	}

	const blur = Number(raw.glassBlur ?? 12);
	if (!Number.isFinite(blur) || blur < 0 || blur > 24) {
		errors.push("glassBlur must be a number between 0 and 24.");
	}

	const cr = raw.cornerRadius ?? "rounded";
	if (!["sharp", "rounded", "pill"].includes(cr)) {
		errors.push("cornerRadius must be 'sharp', 'rounded', or 'pill'.");
	}

	const shadow = raw.windowShadow ?? "soft";
	if (!["none", "soft", "deep"].includes(shadow)) {
		errors.push("windowShadow must be 'none', 'soft', or 'deep'.");
	}

	const dim = Number(raw.wallpaperDim ?? 15);
	if (!Number.isFinite(dim) || dim < 0 || dim > 60) {
		errors.push("wallpaperDim must be between 0 and 60.");
	}

	const font = raw.fontFamily ?? "default";
	if (!["default", "rounded", "mono"].includes(font)) {
		errors.push("fontFamily must be 'default', 'rounded', or 'mono'.");
	}

	const pack = raw.iconPack ?? "default";
	if (!["default", "monochrome", "vibrant"].includes(pack)) {
		errors.push("iconPack must be 'default', 'monochrome', or 'vibrant'.");
	}

	if (raw.wallpaperCss) {
		const wp = String(raw.wallpaperCss).trim();
		if (FORBIDDEN_CSS_RE.test(wp) || (!SAFE_HEX_RE.test(wp) && !SAFE_GRADIENT_RE.test(wp))) {
			errors.push("wallpaperCss must be a safe linear-gradient(...), radial-gradient(...), or hex color (no url() or semicolons).");
		}
	}

	if (raw.animatedWallpaper !== undefined && raw.animatedWallpaper !== "") {
		const validIds = ANIMATED_WALLPAPER_PRESETS.map((p) => p.id);
		if (!validIds.includes(raw.animatedWallpaper)) {
			errors.push(`animatedWallpaper '${raw.animatedWallpaper}' is not a recognized preset ID.`);
		}
	}

	if (raw.windowOpacity !== undefined) {
		const wo = Number(raw.windowOpacity);
		if (!Number.isFinite(wo) || wo < 0.65 || wo > 1) {
			errors.push("windowOpacity must be a number between 0.65 and 1.0.");
		}
	}

	if (raw.shelfOpacity !== undefined) {
		const so = Number(raw.shelfOpacity);
		if (!Number.isFinite(so) || so < 0.3 || so > 1) {
			errors.push("shelfOpacity must be a number between 0.3 and 1.0.");
		}
	}

	if (raw.shelfStyle !== undefined && !["bar", "floating", "pill"].includes(raw.shelfStyle)) {
		errors.push("shelfStyle must be 'bar', 'floating', or 'pill'.");
	}

	if (raw.windowBorderWidth !== undefined) {
		const bw = Number(raw.windowBorderWidth);
		if (!Number.isFinite(bw) || bw < 0 || bw > 3) {
			errors.push("windowBorderWidth must be a number between 0 and 3.");
		}
	}

	if (raw.accentGlow !== undefined && typeof raw.accentGlow !== "boolean") {
		errors.push("accentGlow must be a boolean.");
	}

	if (raw.uiAnimationSpeed !== undefined && !["normal", "snappy", "calm", "off"].includes(raw.uiAnimationSpeed)) {
		errors.push("uiAnimationSpeed must be 'normal', 'snappy', 'calm', or 'off'.");
	}

	if (raw.wallpaperImage !== undefined && typeof raw.wallpaperImage !== "string") {
		errors.push("wallpaperImage must be a string (data URL or image URL).");
	}

	if (raw.customIcons !== undefined) {
		if (!raw.customIcons || typeof raw.customIcons !== "object" || Array.isArray(raw.customIcons)) {
			errors.push("customIcons must be an object mapping app IDs to image URLs.");
		}
	}

	if (raw.titlebarStyle !== undefined && !["chromeos", "macos", "retro"].includes(raw.titlebarStyle)) {
		errors.push("titlebarStyle must be 'chromeos', 'macos', or 'retro'.");
	}

	if (raw.soundPack !== undefined && !["default", "retro", "chime", "soft", "cyber"].includes(raw.soundPack)) {
		errors.push("soundPack must be 'default', 'retro', 'chime', 'soft', or 'cyber'.");
	}

	if (raw.cursorPack !== undefined && !["default", "crosshair", "neon-dot", "retro-arrow"].includes(raw.cursorPack)) {
		errors.push("cursorPack must be 'default', 'crosshair', 'neon-dot', or 'retro-arrow'.");
	}

	for (const key of ["bootBgColor", "bootAccentColor", "lockCardColor"]) {
		if (raw[key] !== undefined && raw[key] !== "" && (typeof raw[key] !== "string" || !HEX6_RE.test(raw[key].trim()))) {
			errors.push(`${key} must be a 6-digit hex color if provided.`);
		}
	}

	if (raw.lockBgCss !== undefined && raw.lockBgCss !== "") {
		const lwp = String(raw.lockBgCss).trim();
		if (FORBIDDEN_CSS_RE.test(lwp) || (!SAFE_HEX_RE.test(lwp) && !SAFE_GRADIENT_RE.test(lwp))) {
			errors.push("lockBgCss must be a safe linear-gradient(...), radial-gradient(...), or hex color.");
		}
	}

	if (raw.customCss !== undefined && typeof raw.customCss !== "string") {
		errors.push("customCss must be a string.");
	}

	return { valid: errors.length === 0, errors };
}

function normalizeTheme(raw) {
	const rawWo = Number(raw?.windowOpacity ?? DEFAULT_THEME.windowOpacity);
	const rawSo = Number(raw?.shelfOpacity ?? DEFAULT_THEME.shelfOpacity);
	const rawBw = Number(raw?.windowBorderWidth ?? DEFAULT_THEME.windowBorderWidth);
	return {
		...DEFAULT_THEME,
		...(raw && typeof raw === "object" ? raw : {}),
		glassBlur: Math.max(0, Math.min(24, Number(raw?.glassBlur ?? DEFAULT_THEME.glassBlur) || 0)),
		wallpaperDim: Math.max(0, Math.min(60, Number(raw?.wallpaperDim ?? DEFAULT_THEME.wallpaperDim) || 0)),
		windowOpacity: Math.max(0.65, Math.min(1, Number.isFinite(rawWo) ? rawWo : DEFAULT_THEME.windowOpacity)),
		shelfOpacity: Math.max(0.3, Math.min(1, Number.isFinite(rawSo) ? rawSo : DEFAULT_THEME.shelfOpacity)),
		shelfStyle: ["bar", "floating", "pill"].includes(raw?.shelfStyle) ? raw.shelfStyle : DEFAULT_THEME.shelfStyle,
		windowBorderWidth: Math.max(0, Math.min(3, Number.isFinite(rawBw) ? rawBw : DEFAULT_THEME.windowBorderWidth)),
		accentGlow: Boolean(raw?.accentGlow ?? DEFAULT_THEME.accentGlow),
		uiAnimationSpeed: ["normal", "snappy", "calm", "off"].includes(raw?.uiAnimationSpeed)
			? raw.uiAnimationSpeed
			: DEFAULT_THEME.uiAnimationSpeed,
		titlebarStyle: ["chromeos", "macos", "retro"].includes(raw?.titlebarStyle)
			? raw.titlebarStyle
			: DEFAULT_THEME.titlebarStyle,
		soundPack: ["default", "retro", "chime", "soft", "cyber"].includes(raw?.soundPack)
			? raw.soundPack
			: DEFAULT_THEME.soundPack,
		soundUrls:
			raw?.soundUrls && typeof raw.soundUrls === "object" && !Array.isArray(raw.soundUrls)
				? { ...raw.soundUrls }
				: {},
		cursorPack: ["default", "crosshair", "neon-dot", "retro-arrow"].includes(raw?.cursorPack)
			? raw.cursorPack
			: DEFAULT_THEME.cursorPack,
		cursorImage: typeof raw?.cursorImage === "string" ? raw.cursorImage : "",
		bootBgColor: typeof raw?.bootBgColor === "string" && HEX6_RE.test(raw.bootBgColor) ? raw.bootBgColor : DEFAULT_THEME.bootBgColor,
		bootAccentColor: typeof raw?.bootAccentColor === "string" && HEX6_RE.test(raw.bootAccentColor) ? raw.bootAccentColor : DEFAULT_THEME.bootAccentColor,
		bootTagline: typeof raw?.bootTagline === "string" ? raw.bootTagline : DEFAULT_THEME.bootTagline,
		lockBgCss: typeof raw?.lockBgCss === "string" ? raw.lockBgCss : DEFAULT_THEME.lockBgCss,
		lockCardColor: typeof raw?.lockCardColor === "string" && HEX6_RE.test(raw.lockCardColor) ? raw.lockCardColor : DEFAULT_THEME.lockCardColor,
		customCss: typeof raw?.customCss === "string" ? raw.customCss : "",
		wallpaperImage: typeof raw?.wallpaperImage === "string" ? raw.wallpaperImage : "",
		customIcons:
			raw?.customIcons && typeof raw.customIcons === "object" && !Array.isArray(raw.customIcons)
				? { ...raw.customIcons }
				: {},
	};
}

function readFileAsDataUrl(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
		reader.onerror = () => reject(new Error("Could not read file."));
		reader.readAsDataURL(file);
	});
}

function readFileAsBase64(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			const idx = res.indexOf(",");
			resolve(idx >= 0 ? res.slice(idx + 1) : res);
		};
		reader.onerror = () => reject(new Error("Could not read zip file."));
		reader.readAsDataURL(file);
	});
}

/**
 * Resizes raster icon uploads on a hidden <canvas> to max 128x128 PNG,
 * while keeping SVGs and GIFs compact as data URLs.
 */
async function processCustomIconFile(file) {
	const name = (file.name || "").toLowerCase();
	const isSvg = file.type === "image/svg+xml" || name.endsWith(".svg");
	const isGif = file.type === "image/gif" || name.endsWith(".gif");
	const dataUrl = await readFileAsDataUrl(file);
	if (isSvg || isGif) {
		return dataUrl;
	}
	return new Promise((resolve) => {
		const img = new Image();
		img.onload = () => {
			const maxDim = 128;
			const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
			const w = Math.max(1, Math.round((img.width || maxDim) * scale));
			const h = Math.max(1, Math.round((img.height || maxDim) * scale));
			const canvas = document.createElement("canvas");
			canvas.width = w;
			canvas.height = h;
			const ctx = canvas.getContext("2d");
			if (!ctx) {
				resolve(dataUrl);
				return;
			}
			ctx.clearRect(0, 0, w, h);
			ctx.drawImage(img, 0, 0, w, h);
			resolve(canvas.toDataURL("image/png"));
		};
		img.onerror = () => resolve(dataUrl);
		img.src = dataUrl;
	});
}

function hexToRgba(hex, alpha) {
	if (!HEX6_RE.test(hex || "")) return `rgba(22, 31, 51, ${alpha})`;
	const n = parseInt(hex.slice(1), 16);
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;
	return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function MiniDesktopPreview({ theme }) {
	const [activePreviewApp, setActivePreviewApp] = useState("Themes & Store");

	const radiusPx = theme.cornerRadius === "sharp" ? "4px" : theme.cornerRadius === "pill" ? "20px" : "13px";
	const iconRadius = theme.cornerRadius === "sharp" ? "4px" : theme.cornerRadius === "pill" ? "50%" : "11px";
	const btnRadius = theme.cornerRadius === "sharp" ? "4px" : theme.cornerRadius === "pill" ? "999px" : "8px";
	const baseShadow =
		theme.windowShadow === "none"
			? "none"
			: theme.windowShadow === "deep"
			? "0 24px 48px rgba(0,0,0,0.72), 0 4px 12px rgba(0,0,0,0.45)"
			: "0 12px 28px rgba(0,0,0,0.45)";
	const shadowCss = theme.accentGlow
		? `${baseShadow === "none" ? "" : baseShadow + ", "}0 0 22px ${hexToRgba(theme.accentColor, 0.45)}`
		: baseShadow;
	const fontCss =
		theme.fontFamily === "mono"
			? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
			: theme.fontFamily === "rounded"
			? '"Nunito", "Quicksand", system-ui, -apple-system, sans-serif'
			: '"Inter", system-ui, -apple-system, sans-serif';

	const wallpaperStyle = theme.wallpaperImage
		? {
				backgroundColor: theme.bgColor,
				backgroundImage: `url(${theme.wallpaperImage})`,
				backgroundSize: "cover",
				backgroundPosition: "center",
		  }
		: {
				background: theme.wallpaperCss?.trim() || theme.bgColor,
		  };

	const surfaceAlpha = Number.isFinite(Number(theme.windowOpacity))
		? Number(theme.windowOpacity)
		: theme.glassBlur > 0
		? 0.78
		: 0.96;
	const shelfAlpha = Number.isFinite(Number(theme.shelfOpacity))
		? Number(theme.shelfOpacity)
		: theme.glassBlur > 0
		? 0.8
		: 0.95;
	const borderWidth = Math.max(0, Math.min(3, Number(theme.windowBorderWidth ?? 1)));
	const shelfStyleClass =
		theme.shelfStyle === "floating"
			? "devp-mini-shelf--floating"
			: theme.shelfStyle === "pill"
			? "devp-mini-shelf--pill"
			: "devp-mini-shelf--bar";

	const customIcons = theme.customIcons && typeof theme.customIcons === "object" ? theme.customIcons : {};

	const iconStyleFor = (hueBg) => {
		if (theme.iconPack === "monochrome") {
			return {
				background: "rgba(255,255,255,0.12)",
				color: theme.textColor,
				filter: "grayscale(1)",
			};
		}
		if (theme.iconPack === "vibrant") {
			return {
				background: hueBg,
				color: "#ffffff",
				boxShadow: `0 6px 14px ${hexToRgba(theme.accentColor, 0.35)}`,
			};
		}
		return {
			background: hexToRgba(theme.surfaceColor, 0.85),
			color: theme.accentColor,
		};
	};

	const desktopApps = [
		{ appId: "files", id: "Files", glyph: "📁", hue: "linear-gradient(135deg,#38bdf8,#2563eb)" },
		{ appId: "terminal", id: "Terminal", glyph: ">_", hue: "linear-gradient(135deg,#34d399,#059669)" },
		{ appId: "themes", id: "Themes & Store", glyph: "🎨", hue: "linear-gradient(135deg,#f472b6,#9333ea)" },
	];

	// Include any extra customized apps in the shelf so all custom icons preview live
	const extraCustomShelfApps = Object.keys(customIcons)
		.filter((id) => !desktopApps.some((d) => d.appId === id))
		.map((id) => {
			const meta = CUSTOM_ICON_APPS.find((a) => a.id === id);
			return { appId: id, id: meta?.label || id, glyph: meta?.glyph || "✨", hue: meta?.hue || "" };
		});
	const shelfApps = [...desktopApps, ...extraCustomShelfApps];

	const cursorStyle =
		theme.cursorPack === "crosshair"
			? "crosshair"
			: theme.cursorPack === "neon-dot"
			? "cell"
			: theme.cursorPack === "retro-arrow"
			? "pointer"
			: "default";

	return (
		<div
			className="devp-mini-desktop"
			style={{
				...wallpaperStyle,
				fontFamily: fontCss,
				color: theme.textColor,
				cursor: cursorStyle,
			}}
		>
			<div
				className="devp-mini-dim"
				style={{ opacity: (Number(theme.wallpaperDim) || 0) / 100 }}
			/>

			{theme.animatedWallpaper && (
				<div className="devp-mini-anim-badge">
					✨ Live: {theme.animatedWallpaper}
				</div>
			)}

			<div className="devp-mini-workspace">
				<div className="devp-mini-icons">
					{desktopApps.map((app) => {
						const customUrl = customIcons[app.appId];
						return (
							<div
								key={app.id}
								className="devp-mini-icon-item"
								onClick={() => setActivePreviewApp(app.id)}
								title={`Click to focus ${app.id}`}
							>
								<div
									className="devp-mini-icon-box"
									style={{
										borderRadius: iconRadius,
										...(customUrl ? { background: "transparent", padding: 0, overflow: "hidden" } : iconStyleFor(app.hue)),
									}}
								>
									{customUrl ? (
										<img src={customUrl} alt={app.id} className="devp-mini-icon-img" />
									) : (
										app.glyph
									)}
								</div>
								<span className="devp-mini-icon-label" style={{ color: theme.textColor }}>
									{app.id}
								</span>
							</div>
						);
					})}
				</div>

				<div
					className="devp-mini-window"
					style={{
						background: hexToRgba(theme.surfaceColor, surfaceAlpha),
						backdropFilter: `blur(${theme.glassBlur}px)`,
						WebkitBackdropFilter: `blur(${theme.glassBlur}px)`,
						border: `${borderWidth}px solid ${theme.accentGlow ? theme.accentColor : theme.borderColor || "rgba(255,255,255,0.14)"}`,
						borderRadius: radiusPx,
						boxShadow: shadowCss,
					}}
				>
					<div
						className="devp-mini-titlebar"
						style={{
							background: hexToRgba(theme.windowTitlebarColor || theme.surfaceColor, Math.min(1, surfaceAlpha + 0.05)),
							borderBottomColor: theme.borderColor || "rgba(255,255,255,0.08)",
							color: theme.textColor,
							flexDirection: theme.titlebarStyle === "macos" ? "row-reverse" : "row",
						}}
					>
						<span>{activePreviewApp} — {theme.name || "Untitled"}</span>
						{theme.titlebarStyle === "retro" ? (
							<div className="devp-mini-dots" style={{ gap: 3 }}>
								<span style={{ background: theme.borderColor || "#64748b", borderRadius: 2, width: 11, height: 11 }} />
								<span style={{ background: theme.borderColor || "#64748b", borderRadius: 2, width: 11, height: 11 }} />
								<span style={{ background: "#ef4444", borderRadius: 2, width: 11, height: 11 }} />
							</div>
						) : theme.titlebarStyle === "macos" ? (
							<div className="devp-mini-dots">
								<span style={{ background: "#ff5f57" }} />
								<span style={{ background: "#febc2e" }} />
								<span style={{ background: "#28c840" }} />
							</div>
						) : (
							<div className="devp-mini-dots">
								<span style={{ background: "#fbbf24" }} />
								<span style={{ background: "#34d399" }} />
								<span style={{ background: "#f87171" }} />
							</div>
						)}
					</div>
					<div className="devp-mini-win-body">
						<p className="devp-mini-win-title" style={{ color: theme.textColor }}>
							{theme.name || "Untitled Theme"}
						</p>
						<p className="devp-mini-win-desc" style={{ color: theme.mutedTextColor || theme.textColor }}>
							{theme.description || "Live MathLabOS window preview reflecting glass blur, corner radius, shadows, and palette."}
						</p>
						<div className="devp-mini-win-actions">
							<button
								type="button"
								className="devp-mini-btn-accent"
								style={{
									background: theme.accentColor,
									color: "#060913",
									borderRadius: btnRadius,
									boxShadow: theme.accentGlow ? `0 0 14px ${hexToRgba(theme.accentColor, 0.65)}` : "none",
								}}
								onClick={() => setActivePreviewApp("Equipped!")}
							>
								Apply Theme
							</button>
							<button
								type="button"
								className="devp-mini-btn-ghost"
								style={{
									color: theme.textColor,
									border: `1px solid ${theme.borderColor || "rgba(255,255,255,0.2)"}`,
									borderRadius: btnRadius,
								}}
								onClick={() => setActivePreviewApp("Themes & Store")}
							>
								Reset
							</button>
						</div>
					</div>
				</div>
			</div>

			<div
				className={`devp-mini-shelf ${shelfStyleClass}`}
				style={{
					background: hexToRgba(theme.shelfBgColor || theme.surfaceColor, shelfAlpha),
					backdropFilter: `blur(${theme.glassBlur}px)`,
					WebkitBackdropFilter: `blur(${theme.glassBlur}px)`,
					borderColor: theme.accentGlow ? hexToRgba(theme.accentColor, 0.55) : theme.borderColor || "rgba(255,255,255,0.12)",
					borderRadius: theme.cornerRadius === "sharp" ? "4px" : "14px",
				}}
			>
				<div className="devp-mini-shelf-apps">
					<div
						className="devp-mini-shelf-dot"
						style={{
							background: theme.accentColor,
							color: "#060913",
							borderRadius: "50%",
							boxShadow: theme.accentGlow ? `0 0 10px ${hexToRgba(theme.accentColor, 0.6)}` : "none",
						}}
					>
						M
					</div>
					{shelfApps.map((app) => {
						const customUrl = customIcons[app.appId];
						return (
							<div
								key={app.appId}
								className="devp-mini-shelf-dot"
								title={app.id}
								style={{
									background: customUrl ? "transparent" : "rgba(255,255,255,0.08)",
									borderRadius: iconRadius,
									overflow: "hidden",
								}}
							>
								{customUrl ? (
									<img src={customUrl} alt={app.id} className="devp-mini-shelf-img" />
								) : (
									app.glyph
								)}
							</div>
						);
					})}
				</div>
				<div style={{ fontSize: 11, fontWeight: 600, color: theme.textColor }}>
					12:45 PM
				</div>
			</div>
		</div>
	);
}

const DOC_SECTIONS = [
	{ id: "quickstart", label: "1. Quickstart & Project Tree" },
	{ id: "schema", label: "2. theme.config.js & Schema" },
	{ id: "tokens", label: "3. styles/tokens.css" },
	{ id: "assets", label: "4. Icons, Sounds & Cursors" },
	{ id: "bootlock", label: "5. Boot, Lock & Scoped CSS" },
	{ id: "wallpapers", label: "6. Wallpapers & Publishing" },
];

const SCHEMA_ROWS = [
	["name", "string", '"Cobalt Glass"', "Required. Max 60 characters."],
	["description", "string", '""', "Optional. Max 240 characters."],
	["accentColor", "hex6", '"#8ab4f8"', "Required. 6-digit hex (#RRGGBB)."],
	["bgColor", "hex6", '"#0b111e"', "Required. 6-digit hex (#RRGGBB)."],
	["surfaceColor", "hex6", '"#161f33"', "Required. 6-digit hex (#RRGGBB)."],
	["textColor", "hex6", '"#e8eaed"', "Required. 6-digit hex (#RRGGBB)."],
	["mutedTextColor", "hex6", '"#94a3b8"', "Optional. 6-digit hex (#RRGGBB)."],
	["borderColor", "hex6", '"#28354f"', "Optional. 6-digit hex (#RRGGBB)."],
	["shelfBgColor", "hex6", '"#0f172a"', "Optional. 6-digit hex (#RRGGBB)."],
	["windowTitlebarColor", "hex6", '"#131c31"', "Optional. 6-digit hex (#RRGGBB)."],
	["glassBlur", "integer", "12", "0 to 24 (px)."],
	["cornerRadius", "enum", '"rounded"', '"sharp" | "rounded" | "pill"'],
	["windowShadow", "enum", '"soft"', '"none" | "soft" | "deep"'],
	["wallpaperDim", "integer", "15", "0 to 60 (%)."],
	["fontFamily", "enum", '"default"', '"default" | "rounded" | "mono"'],
	["iconPack", "enum", '"default"', '"default" | "monochrome" | "vibrant"'],
	["windowOpacity", "number", "0.92", "0.65 to 1.0 (window surface opacity)."],
	["shelfOpacity", "number", "0.85", "0.3 to 1.0 (shelf/dock background opacity)."],
	["shelfStyle", "enum", '"bar"', '"bar" | "floating" | "pill"'],
	["windowBorderWidth", "integer", "1", "0 to 3 (px)."],
	["accentGlow", "boolean", "false", "true | false — neon accent glow on active windows & controls."],
	["uiAnimationSpeed", "enum", '"normal"', '"normal" | "snappy" | "calm" | "off"'],
	["titlebarStyle", "enum", '"chromeos"', '"chromeos" | "macos" | "retro"'],
	["soundPack", "enum", '"default"', '"default" | "retro" | "chime" | "soft" | "cyber"'],
	["cursorPack", "enum", '"default"', '"default" | "crosshair" | "neon-dot" | "retro-arrow"'],
	["bootBgColor", "hex6", '"#060913"', "Boot screen background color."],
	["bootAccentColor", "hex6", '"#8ab4f8"', "Boot screen accent/spinner color."],
	["bootTagline", "string", '"MathLabOS"', "Boot screen tagline text."],
	["lockBgCss", "string", '"linear-gradient(...)"', "Lock screen safe CSS gradient or hex."],
	["lockCardColor", "hex6", '"#161f33"', "Lock screen card surface color."],
	["customCss", "string", '""', "Custom CSS loaded from styles/components.css."],
	["wallpaperName", "string", '""', "Optional. Max 60 characters."],
	["wallpaperCss", "string", '""', "Safe linear-gradient / radial-gradient / hex only."],
	["wallpaperImage", "string", '""', "Optional data URL or image URL (.png/.jpg/.webp/.gif)."],
	["animatedWallpaper", "string", '""', "Empty or one of the 11 animated preset IDs."],
	["customIcons", "object", "{}", "Optional map of appId -> image data URL / URL."],
];

const TOKEN_ROWS = [
	["--os-accent", "Primary interactive accent color (buttons, active tabs, highlights)."],
	["--os-bg", "Base desktop / application background color."],
	["--os-surface", "Elevated window, card, and panel surface color."],
	["--os-text", "Primary foreground text color."],
	["--os-text-muted", "Secondary labels, descriptions, and subtle metadata."],
	["--os-border", "Subtle dividers, window outlines, and input borders."],
	["--os-shelf-bg", "Bottom ChromeOS-style shelf / dock background."],
	["--os-titlebar-bg", "Window titlebar header background."],
	["--os-glass-blur", "Backdrop blur radius in pixels (0px–24px)."],
	["--os-window-radius", "Window & card corner radius derived from cornerRadius."],
	["--os-window-opacity", "Window surface opacity (0.65–1.0)."],
	["--os-shelf-opacity", "Shelf / dock background opacity (0.3–1.0)."],
	["--os-window-border-width", "Window outline width in pixels (0px–3px)."],
	["--os-accent-glow", "Accent glow shadow toggle for active windows and buttons."],
	["--os-anim-speed", "UI transition speed multiplier (normal, snappy, calm, off)."],
	["--os-wallpaper-dim", "Darkening overlay opacity over the desktop wallpaper."],
	["--os-font-family", "OS-wide font stack (default, rounded, or mono)."],
	["--os-shelf-h", "Fixed height of the bottom shelf dock."],
];

function generateThemeConfigJs(t) {
	const cfg = {
		name: t.name,
		description: t.description,
		titlebarStyle: t.titlebarStyle || "chromeos",
		soundPack: t.soundPack || "default",
		cursorPack: t.cursorPack || "default",
		uiAnimationSpeed: t.uiAnimationSpeed || "normal",
		shelfStyle: t.shelfStyle || "bar",
		accentGlow: Boolean(t.accentGlow),
		boot: {
			bgColor: t.bootBgColor || "#060913",
			accentColor: t.bootAccentColor || "#8ab4f8",
			tagline: t.bootTagline || "MathLabOS",
		},
		lock: {
			bgCss: t.lockBgCss || t.wallpaperCss || t.bgColor,
			cardColor: t.lockCardColor || t.surfaceColor,
		},
		wallpaper: {
			name: t.wallpaperName || "",
			animated: t.animatedWallpaper || "",
			dim: Number(t.wallpaperDim ?? 15),
		},
	};
	return `export default ${JSON.stringify(cfg, null, 2)};\n`;
}

function generateTokensCss(t) {
	const radius = t.cornerRadius === "sharp" ? "4px" : t.cornerRadius === "pill" ? "20px" : "13px";
	return `:root {\n` +
		`  --os-accent: ${t.accentColor};\n` +
		`  --os-bg: ${t.bgColor};\n` +
		`  --os-surface: ${t.surfaceColor};\n` +
		`  --os-text: ${t.textColor};\n` +
		`  --os-text-muted: ${t.mutedTextColor || "#94a3b8"};\n` +
		`  --os-border: ${t.borderColor || "#28354f"};\n` +
		`  --os-shelf-bg: ${t.shelfBgColor || "#0f172a"};\n` +
		`  --os-titlebar-bg: ${t.windowTitlebarColor || "#131c31"};\n` +
		`  --os-glass-blur: ${t.glassBlur ?? 12}px;\n` +
		`  --os-window-radius: ${radius};\n` +
		`  --os-window-opacity: ${t.windowOpacity ?? 0.92};\n` +
		`  --os-shelf-opacity: ${t.shelfOpacity ?? 0.85};\n` +
		`  --os-window-border-width: ${t.windowBorderWidth ?? 1}px;\n` +
		`}\n`;
}

function CopyCodeBtn({ getText, label = "Copy" }) {
	const [copied, setCopied] = useState(false);
	return (
		<button
			type="button"
			className="devp-btn devp-btn--ghost"
			style={{ padding: "4px 10px", fontSize: 11.5 }}
			onClick={() => {
				const txt = typeof getText === "function" ? getText() : String(getText || "");
				navigator.clipboard?.writeText?.(txt).then(() => {
					setCopied(true);
					setTimeout(() => setCopied(false), 1600);
				}).catch(() => {});
			}}
		>
			{copied ? "Copied!" : label}
		</button>
	);
}

export default function DevelopersPortal() {
	const [tab, setTab] = useState("studio");
	const [me, setMe] = useState({ loading: true, user: null, signedOut: false });

	// Studio state
	const [theme, setTheme] = useState(DEFAULT_THEME);
	const [gradAngle, setGradAngle] = useState(135);
	const [gradColor1, setGradColor1] = useState("#0b111e");
	const [gradColor2, setGradColor2] = useState("#1e3a8a");
	const [studioStatus, setStudioStatus] = useState("");
	const [studioError, setStudioError] = useState("");
	const [studioBusy, setStudioBusy] = useState(false);
	const [exportBusy, setExportBusy] = useState(false);
	const [selectedIconApp, setSelectedIconApp] = useState("browser");
	const [iconDragOver, setIconDragOver] = useState(false);
	const wallpaperImageInputRef = useRef(null);
	const iconImageInputRef = useRef(null);

	// Templates state
	const [templates, setTemplates] = useState(FALLBACK_TEMPLATES);
	const [tplLoading, setTplLoading] = useState(false);

	// Publish tab state (.zip Code Project ONLY)
	const [publishProject, setPublishProject] = useState(null);
	const [publishStatus, setPublishStatus] = useState("");
	const [publishError, setPublishError] = useState("");
	const [publishBusy, setPublishBusy] = useState(false);
	const [zipBusy, setZipBusy] = useState(false);
	const [zipSummary, setZipSummary] = useState(null);
	const [dragOver, setDragOver] = useState(false);
	const zipInputRef = useRef(null);

	// Docs tab state
	const [docSection, setDocSection] = useState("quickstart");
	const [docsCopied, setDocsCopied] = useState("");
	const docsContentRef = useRef(null);

	function copyCurrentDocSection() {
		const txt = docsContentRef.current?.innerText || "";
		if (!txt) return;
		navigator.clipboard?.writeText?.(txt).then(() => {
			setDocsCopied("section");
			setTimeout(() => setDocsCopied(""), 1800);
		}).catch(() => {});
	}

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const res = await fetch("/api/me", { credentials: "same-origin" });
				if (cancelled) return;
				if (res.status === 401) {
					setMe({ loading: false, user: null, signedOut: true });
					return;
				}
				const data = await res.json().catch(() => null);
				if (!res.ok || !data) {
					setMe({ loading: false, user: null, signedOut: true });
					return;
				}
				setMe({ loading: false, user: data, signedOut: false });
			} catch {
				if (!cancelled) setMe({ loading: false, user: null, signedOut: true });
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			setTplLoading(true);
			try {
				const res = await fetch("/api/developers/templates", { credentials: "same-origin" });
				if (!res.ok) return;
				const data = await res.json().catch(() => null);
				const list = Array.isArray(data?.templates) ? data.templates : Array.isArray(data) ? data : null;
				if (!cancelled && list && list.length > 0) {
					setTemplates(list);
				}
			} catch {
				// Keep fallback templates
			} finally {
				if (!cancelled) setTplLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	function updateField(key, value) {
		setTheme((prev) => ({ ...prev, [key]: value }));
		setStudioStatus("");
		setStudioError("");
	}

	function applyTwoColorGradient() {
		const css = `linear-gradient(${gradAngle}deg, ${gradColor1} 0%, ${gradColor2} 100%)`;
		updateField("wallpaperCss", css);
	}

	async function handleExportProjectZip() {
		setStudioError("");
		setStudioStatus("");
		const check = validateThemeManifest(theme);
		if (!check.valid) {
			setStudioError(check.errors[0]);
			return;
		}
		setExportBusy(true);
		try {
			const res = await fetch("/api/developers/export-zip", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ theme }),
			});
			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(errData.error || `Export failed (${res.status})`);
			}
			const slug = (theme.name || "theme").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "theme";
			const ct = res.headers.get("content-type") || "";
			let blob;
			let filename = `${slug}-theme-project.zip`;
			if (ct.includes("application/json")) {
				const data = await res.json();
				if (data.filename) filename = data.filename;
				const binStr = atob(data.zipBase64 || "");
				const bytes = new Uint8Array(binStr.length);
				for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
				blob = new Blob([bytes], { type: "application/zip" });
			} else {
				blob = await res.blob();
			}
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = filename;
			document.body.appendChild(a);
			a.click();
			a.remove();
			URL.revokeObjectURL(url);
			setStudioStatus(`Exported multi-folder project "${filename}".`);
		} catch (e) {
			setStudioError(e.message || "Failed to export .zip project.");
		} finally {
			setExportBusy(false);
		}
	}

	async function publishManifest(manifest, setStatusFn, setErrorFn, setBusyFn) {
		setStatusFn("");
		setErrorFn("");
		if (me.signedOut) {
			setErrorFn("Sign in at / first to publish themes.");
			return;
		}
		const check = validateThemeManifest(manifest);
		if (!check.valid) {
			setErrorFn(check.errors[0]);
			return;
		}
		setBusyFn(true);
		try {
			const res = await api("POST", "/api/themes", manifest);
			setStatusFn(`Published "${res?.theme?.name || manifest.name}" to the MathLabOS Themes app!`);
		} catch (e) {
			setErrorFn(e.message || "Failed to publish theme.");
		} finally {
			setBusyFn(false);
		}
	}

	function loadTemplateIntoStudio(tpl) {
		const next = normalizeTheme(tpl.manifest || tpl);
		setTheme(next);
		setStudioStatus(`Loaded "${next.name}" into Studio.`);
		setStudioError("");
		setTab("studio");
	}

	async function handleWallpaperImageUpload(file) {
		if (!file) return;
		try {
			const dataUrl = await readFileAsDataUrl(file);
			updateField("wallpaperImage", dataUrl);
			setStudioStatus(`Loaded custom wallpaper "${file.name}".`);
		} catch (e) {
			setStudioError(e.message || "Failed to load wallpaper image.");
		}
	}

	async function handleCustomIconUpload(file, appId = selectedIconApp) {
		if (!file || !appId) return;
		try {
			const processedUrl = await processCustomIconFile(file);
			setTheme((prev) => ({
				...prev,
				customIcons: {
					...(prev.customIcons || {}),
					[appId]: processedUrl,
				},
			}));
			setStudioError("");
			setStudioStatus(`Updated custom icon for "${appId}" (${file.name}).`);
		} catch (e) {
			setStudioError(e.message || "Failed to process icon image.");
		}
	}

	function handleRemoveCustomIcon(appId) {
		setTheme((prev) => {
			const nextIcons = { ...(prev.customIcons || {}) };
			delete nextIcons[appId];
			return { ...prev, customIcons: nextIcons };
		});
		setStudioStatus(`Removed custom icon for "${appId}".`);
	}

	async function handleZipUpload(file) {
		if (!file) return;
		setPublishError("");
		setPublishStatus("");
		setZipBusy(true);
		try {
			const zipBase64 = await readFileAsBase64(file);
			const res = await api("POST", "/api/developers/parse-zip", {
				filename: file.name,
				zipBase64,
			});
			const filesList = Array.isArray(res?.files) ? res.files : null;
			if (filesList) {
				const hasConfig = filesList.some((f) => f === "theme.config.js" || f.endsWith("/theme.config.js"));
				const hasTokens = filesList.some((f) => f === "styles/tokens.css" || f.endsWith("/styles/tokens.css"));
				if (!hasConfig || !hasTokens) {
					throw new Error("Invalid code project: .zip must contain both theme.config.js and styles/tokens.css.");
				}
			}
			const extractedManifest = res?.themeConfig || res?.manifest || res?.theme || res || {};
			const extractedIcons = res?.customIcons || extractedManifest?.customIcons || {};
			const extractedWallpaper = res?.wallpaperImage || extractedManifest?.wallpaperImage || "";
			const extractedCss = res?.customCss || extractedManifest?.customCss || "";
			const merged = normalizeTheme({
				...extractedManifest,
				customIcons: extractedIcons,
				wallpaperImage: extractedWallpaper,
				customCss: extractedCss,
			});
			setTheme(merged);
			setPublishProject(merged);
			const iconCount = Object.keys(merged.customIcons || {}).length;
			const hasWallpaper = Boolean(merged.wallpaperImage);
			setZipSummary({
				fileName: file.name,
				name: merged.name,
				iconCount,
				hasWallpaper,
				hasCustomCss: Boolean(merged.customCss?.trim()),
			});
			setPublishStatus(
				`Extracted code project "${merged.name}" from ${file.name} (${iconCount} custom ${iconCount === 1 ? "icon" : "icons"}${hasWallpaper ? ", + wallpaper" : ""}).`
			);
		} catch (e) {
			setZipSummary(null);
			setPublishProject(null);
			setPublishError(e.message || "Failed to parse .zip theme code project.");
		} finally {
			setZipBusy(false);
		}
	}

	function handlePublishFile(file) {
		if (!file) return;
		const lower = (file.name || "").toLowerCase();
		if (lower.endsWith(".json") || file.type === "application/json") {
			setPublishError("Standalone JSON files are not accepted. Please upload a .zip Theme Code Project containing theme.config.js and styles/tokens.css.");
			setPublishStatus("");
			return;
		}
		if (!lower.endsWith(".zip") && file.type !== "application/zip" && file.type !== "application/x-zip-compressed") {
			setPublishError("Only .zip Theme Code Projects are accepted.");
			setPublishStatus("");
			return;
		}
		handleZipUpload(file);
	}

	const authLabel = me.loading
		? "Checking session…"
		: me.user
		? `Signed in as ${me.user.displayName || me.user.username || me.user.email}`
		: "Not signed in";

	return (
		<div className="devp-root">
			<header className="devp-header">
				<div className="devp-brand">
					<div className="devp-logo">M</div>
					<div>
						<div className="devp-brand-title">MathLabOS Developers</div>
						<div className="devp-brand-sub">Theme Studio, Templates &amp; Design Tokens</div>
					</div>
				</div>

				<nav className="devp-nav" aria-label="Developer Portal Sections">
					{[
						{ id: "studio", label: "Studio" },
						{ id: "templates", label: "Templates (.zip)" },
						{ id: "publish", label: "Publish" },
						{ id: "docs", label: "Docs" },
					].map((item) => (
						<button
							key={item.id}
							type="button"
							className={`devp-tab-btn ${tab === item.id ? "active" : ""}`}
							onClick={() => setTab(item.id)}
						>
							{item.label}
						</button>
					))}
				</nav>

				<div className="devp-header-right">
					<div className={`devp-auth-badge ${me.loading ? "" : me.user ? "signed-in" : "signed-out"}`}>
						<span className="devp-auth-dot" />
						<span>{authLabel}</span>
					</div>
					<a href="/" className="devp-back-link">
						← Back to MathLabOS
					</a>
				</div>
			</header>

			<main className="devp-main">
				{tab === "studio" && (
					<section>
						<div className="devp-section-head">
							<div>
								<h1>Advanced Theme &amp; Wallpaper Studio</h1>
								<p>Customize every MathLabOS design token and preview your desktop in real time.</p>
							</div>
							<div className="devp-studio-actions">
								<button
									type="button"
									className="devp-btn"
									disabled={exportBusy}
									onClick={handleExportProjectZip}
								>
									{exportBusy ? "Exporting…" : "Export Project (.zip)"}
								</button>
								<button
									type="button"
									className="devp-btn devp-btn-primary"
									disabled={studioBusy}
									onClick={() => publishManifest(theme, setStudioStatus, setStudioError, setStudioBusy)}
								>
									{studioBusy ? "Publishing…" : "Publish to Themes App"}
								</button>
							</div>
						</div>

						{studioError && <div className="devp-alert devp-alert-error">{studioError}</div>}
						{studioStatus && <div className="devp-alert devp-alert-success">{studioStatus}</div>}

						<div className="devp-studio-grid">
							<div className="devp-controls-panel">
								<div className="devp-group">
									<h2 className="devp-group-title">Identity</h2>
									<div className="devp-field-grid">
										<div className="devp-field devp-field-full">
											<label className="devp-label">Theme Name <span>name</span></label>
											<input
												className="devp-input"
												maxLength={60}
												value={theme.name}
												onChange={(e) => updateField("name", e.target.value)}
											/>
										</div>
										<div className="devp-field devp-field-full">
											<label className="devp-label">Description <span>description</span></label>
											<textarea
												className="devp-textarea"
												maxLength={240}
												value={theme.description}
												onChange={(e) => updateField("description", e.target.value)}
											/>
										</div>
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Color Palette (Hex)</h2>
									<div className="devp-field-grid">
										{[
											["accentColor", "Accent Color"],
											["bgColor", "Background"],
											["surfaceColor", "Surface"],
											["textColor", "Primary Text"],
											["mutedTextColor", "Muted Text"],
											["borderColor", "Border Color"],
											["shelfBgColor", "Shelf Background"],
											["windowTitlebarColor", "Window Titlebar"],
										].map(([key, label]) => (
											<div key={key} className="devp-field">
												<label className="devp-label">{label} <span>{key}</span></label>
												<div className="devp-color-row">
													<input
														type="color"
														className="devp-color-picker"
														value={HEX6_RE.test(theme[key]) ? theme[key] : "#000000"}
														onChange={(e) => updateField(key, e.target.value)}
													/>
													<input
														className="devp-input"
														value={theme[key]}
														maxLength={7}
														onChange={(e) => updateField(key, e.target.value)}
													/>
												</div>
											</div>
										))}
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Glass, Geometry &amp; Typography</h2>
									<div className="devp-field-grid">
										<div className="devp-field">
											<label className="devp-label">Glass Blur: {theme.glassBlur}px <span>glassBlur</span></label>
											<input
												type="range"
												min={0}
												max={24}
												className="devp-range"
												value={theme.glassBlur}
												onChange={(e) => updateField("glassBlur", Number(e.target.value))}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Wallpaper Dim: {theme.wallpaperDim}% <span>wallpaperDim</span></label>
											<input
												type="range"
												min={0}
												max={60}
												className="devp-range"
												value={theme.wallpaperDim}
												onChange={(e) => updateField("wallpaperDim", Number(e.target.value))}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Corner Radius <span>cornerRadius</span></label>
											<select
												className="devp-select"
												value={theme.cornerRadius}
												onChange={(e) => updateField("cornerRadius", e.target.value)}
											>
												<option value="sharp">sharp</option>
												<option value="rounded">rounded</option>
												<option value="pill">pill</option>
											</select>
										</div>
										<div className="devp-field">
											<label className="devp-label">Window Shadow <span>windowShadow</span></label>
											<select
												className="devp-select"
												value={theme.windowShadow}
												onChange={(e) => updateField("windowShadow", e.target.value)}
											>
												<option value="none">none</option>
												<option value="soft">soft</option>
												<option value="deep">deep</option>
											</select>
										</div>
										<div className="devp-field">
											<label className="devp-label">Font Family <span>fontFamily</span></label>
											<select
												className="devp-select"
												value={theme.fontFamily}
												onChange={(e) => updateField("fontFamily", e.target.value)}
											>
												<option value="default">default</option>
												<option value="rounded">rounded</option>
												<option value="mono">mono</option>
											</select>
										</div>
										<div className="devp-field">
											<label className="devp-label">Icon Pack <span>iconPack</span></label>
											<select
												className="devp-select"
												value={theme.iconPack}
												onChange={(e) => updateField("iconPack", e.target.value)}
											>
												<option value="default">default</option>
												<option value="monochrome">monochrome</option>
												<option value="vibrant">vibrant</option>
											</select>
										</div>
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Advanced Surface, Shelf &amp; Motion</h2>
									<div className="devp-field-grid">
										<div className="devp-field">
											<label className="devp-label">Window Opacity: {Math.round(Number(theme.windowOpacity ?? 0.92) * 100)}% <span>windowOpacity</span></label>
											<input
												type="range"
												min={0.65}
												max={1}
												step={0.01}
												className="devp-range"
												value={theme.windowOpacity ?? 0.92}
												onChange={(e) => updateField("windowOpacity", Number(e.target.value))}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Shelf Opacity: {Math.round(Number(theme.shelfOpacity ?? 0.85) * 100)}% <span>shelfOpacity</span></label>
											<input
												type="range"
												min={0.3}
												max={1}
												step={0.01}
												className="devp-range"
												value={theme.shelfOpacity ?? 0.85}
												onChange={(e) => updateField("shelfOpacity", Number(e.target.value))}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Shelf Style <span>shelfStyle</span></label>
											<select
												className="devp-select"
												value={theme.shelfStyle || "bar"}
												onChange={(e) => updateField("shelfStyle", e.target.value)}
											>
												<option value="bar">bar (full width)</option>
												<option value="floating">floating (dock)</option>
												<option value="pill">pill (centered)</option>
											</select>
										</div>
										<div className="devp-field">
											<label className="devp-label">Window Border: {theme.windowBorderWidth ?? 1}px <span>windowBorderWidth</span></label>
											<input
												type="range"
												min={0}
												max={3}
												step={1}
												className="devp-range"
												value={theme.windowBorderWidth ?? 1}
												onChange={(e) => updateField("windowBorderWidth", Number(e.target.value))}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Animation Speed <span>uiAnimationSpeed</span></label>
											<select
												className="devp-select"
												value={theme.uiAnimationSpeed || "normal"}
												onChange={(e) => updateField("uiAnimationSpeed", e.target.value)}
											>
												<option value="normal">normal</option>
												<option value="snappy">snappy</option>
												<option value="calm">calm</option>
												<option value="off">off</option>
											</select>
										</div>
										<div className="devp-field">
											<label className="devp-label">Neon Accent Glow <span>accentGlow</span></label>
											<label className="devp-toggle-row">
												<span>{theme.accentGlow ? "Enabled" : "Disabled"}</span>
												<input
													type="checkbox"
													checked={Boolean(theme.accentGlow)}
													onChange={(e) => updateField("accentGlow", e.target.checked)}
												/>
											</label>
										</div>
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Wallpaper &amp; Animated Preset</h2>
									<div className="devp-field-grid">
										<div className="devp-field">
											<label className="devp-label">Wallpaper Name <span>wallpaperName</span></label>
											<input
												className="devp-input"
												maxLength={60}
												value={theme.wallpaperName}
												onChange={(e) => updateField("wallpaperName", e.target.value)}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Animated Preset <span>animatedWallpaper</span></label>
											<select
												className="devp-select"
												value={theme.animatedWallpaper}
												onChange={(e) => updateField("animatedWallpaper", e.target.value)}
											>
												{ANIMATED_WALLPAPER_PRESETS.map((p) => (
													<option key={p.id || "none"} value={p.id}>
														{p.id ? `${p.name} (${p.id})` : p.name}
													</option>
												))}
											</select>
										</div>
										<div className="devp-field devp-field-full">
											<label className="devp-label">Custom Wallpaper Image (.png, .jpg, .webp, .gif) <span>wallpaperImage</span></label>
											<div className="devp-wp-upload-row">
												<input
													ref={wallpaperImageInputRef}
													type="file"
													accept=".png,.jpg,.jpeg,.webp,.gif,image/png,image/jpeg,image/webp,image/gif"
													style={{ display: "none" }}
													onChange={(e) => {
														handleWallpaperImageUpload(e.target.files?.[0]);
														e.target.value = "";
													}}
												/>
												<button
													type="button"
													className="devp-btn"
													onClick={() => wallpaperImageInputRef.current?.click()}
												>
													Upload Wallpaper Image
												</button>
												{theme.wallpaperImage ? (
													<>
														<img src={theme.wallpaperImage} alt="Wallpaper preview" className="devp-wp-thumb" />
														<span style={{ fontSize: 12, color: "#6ee7b7" }}>Custom image active</span>
														<button
															type="button"
															className="devp-btn"
															onClick={() => updateField("wallpaperImage", "")}
														>
															Clear Image
														</button>
													</>
												) : (
													<span style={{ fontSize: 12, color: "#94a3b8" }}>Optional image override over CSS gradient</span>
												)}
											</div>
										</div>
										<div className="devp-field devp-field-full">
											<label className="devp-label">2-Color Gradient Helper &amp; Raw CSS <span>wallpaperCss</span></label>
											<div className="devp-gradient-helper">
												<input
													type="color"
													className="devp-color-picker"
													value={gradColor1}
													onChange={(e) => setGradColor1(e.target.value)}
													title="Gradient Start Color"
												/>
												<input
													type="color"
													className="devp-color-picker"
													value={gradColor2}
													onChange={(e) => setGradColor2(e.target.value)}
													title="Gradient End Color"
												/>
												<input
													type="number"
													className="devp-input"
													min={0}
													max={360}
													value={gradAngle}
													onChange={(e) => setGradAngle(Number(e.target.value) || 0)}
													title="Angle (deg)"
												/>
												<button type="button" className="devp-btn" onClick={applyTwoColorGradient}>
													Apply Gradient
												</button>
											</div>
											<input
												className="devp-input"
												maxLength={500}
												value={theme.wallpaperCss}
												onChange={(e) => updateField("wallpaperCss", e.target.value)}
												placeholder="linear-gradient(135deg, #0b111e 0%, #1e3a8a 100%)"
											/>
										</div>
									</div>
								</div>

								<div className="devp-group">
									<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
										<h2 className="devp-group-title" style={{ margin: 0 }}>Custom App Icons Maker</h2>
										{Object.keys(theme.customIcons || {}).length > 0 && (
											<button
												type="button"
												className="devp-btn"
												style={{ padding: "4px 10px", fontSize: 11.5 }}
												onClick={() => updateField("customIcons", {})}
											>
												Clear All ({Object.keys(theme.customIcons).length})
											</button>
										)}
									</div>
									<div className="devp-icon-maker">
										<div className="devp-icon-app-grid">
											{CUSTOM_ICON_APPS.map((app) => {
												const hasCustom = Boolean(theme.customIcons?.[app.id]);
												return (
													<button
														key={app.id}
														type="button"
														className={`devp-icon-app-btn ${selectedIconApp === app.id ? "active" : ""} ${hasCustom ? "has-custom" : ""}`}
														onClick={() => setSelectedIconApp(app.id)}
														title={`Select ${app.id}`}
													>
														<span>{app.glyph}</span>
														<span>{app.id}</span>
													</button>
												);
											})}
										</div>

										<div
											className={`devp-icon-dropzone ${iconDragOver ? "drag-over" : ""}`}
											onDragOver={(e) => { e.preventDefault(); setIconDragOver(true); }}
											onDragLeave={() => setIconDragOver(false)}
											onDrop={(e) => {
												e.preventDefault();
												setIconDragOver(false);
												handleCustomIconUpload(e.dataTransfer.files?.[0], selectedIconApp);
											}}
											onClick={() => iconImageInputRef.current?.click()}
										>
											<input
												ref={iconImageInputRef}
												type="file"
												accept=".png,.jpg,.jpeg,.webp,.gif,.svg,image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
												style={{ display: "none" }}
												onChange={(e) => {
													handleCustomIconUpload(e.target.files?.[0], selectedIconApp);
													e.target.value = "";
												}}
											/>
											<strong style={{ display: "block", fontSize: 13, marginBottom: 3 }}>
												Drop icon for <code>{selectedIconApp}</code> or click to upload
											</strong>
											<span style={{ fontSize: 11.5, color: "#94a3b8" }}>
												Any .png, .jpg, .webp, .gif, or .svg — raster images auto-resize to max 128×128 PNG
											</span>
										</div>

										{Object.keys(theme.customIcons || {}).length > 0 && (
											<div className="devp-icon-list">
												{Object.entries(theme.customIcons).map(([appId, url]) => (
													<div key={appId} className="devp-icon-chip">
														<img src={url} alt={appId} className="devp-icon-chip-img" />
														<span>{appId}</span>
														<button
															type="button"
															className="devp-icon-chip-remove"
															title={`Remove ${appId} icon`}
															onClick={() => handleRemoveCustomIcon(appId)}
														>
															×
														</button>
													</div>
												))}
											</div>
										)}
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Titlebar, Sound &amp; Cursor Packs</h2>
									<div className="devp-field-grid">
										<div className="devp-field">
											<label className="devp-label">Titlebar Style <span>titlebarStyle</span></label>
											<select
												className="devp-select"
												value={theme.titlebarStyle || "chromeos"}
												onChange={(e) => updateField("titlebarStyle", e.target.value)}
											>
												<option value="chromeos">chromeos</option>
												<option value="macos">macos</option>
												<option value="retro">retro</option>
											</select>
										</div>
										<div className="devp-field">
											<label className="devp-label">Sound Pack <span>soundPack</span></label>
											<select
												className="devp-select"
												value={theme.soundPack || "default"}
												onChange={(e) => updateField("soundPack", e.target.value)}
											>
												<option value="default">default</option>
												<option value="retro">retro</option>
												<option value="chime">chime</option>
												<option value="soft">soft</option>
												<option value="cyber">cyber</option>
											</select>
										</div>
										<div className="devp-field devp-field-full">
											<label className="devp-label">Cursor Pack <span>cursorPack</span></label>
											<select
												className="devp-select"
												value={theme.cursorPack || "default"}
												onChange={(e) => updateField("cursorPack", e.target.value)}
											>
												<option value="default">default</option>
												<option value="crosshair">crosshair</option>
												<option value="neon-dot">neon-dot</option>
												<option value="retro-arrow">retro-arrow</option>
											</select>
										</div>
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Boot &amp; Lock Screens</h2>
									<div className="devp-field-grid">
										<div className="devp-field">
											<label className="devp-label">Boot Background <span>bootBgColor</span></label>
											<div className="devp-color-row">
												<input
													type="color"
													className="devp-color-picker"
													value={HEX6_RE.test(theme.bootBgColor) ? theme.bootBgColor : "#060913"}
													onChange={(e) => updateField("bootBgColor", e.target.value)}
												/>
												<input
													className="devp-input"
													maxLength={7}
													value={theme.bootBgColor || "#060913"}
													onChange={(e) => updateField("bootBgColor", e.target.value)}
												/>
											</div>
										</div>
										<div className="devp-field">
											<label className="devp-label">Boot Accent <span>bootAccentColor</span></label>
											<div className="devp-color-row">
												<input
													type="color"
													className="devp-color-picker"
													value={HEX6_RE.test(theme.bootAccentColor) ? theme.bootAccentColor : "#8ab4f8"}
													onChange={(e) => updateField("bootAccentColor", e.target.value)}
												/>
												<input
													className="devp-input"
													maxLength={7}
													value={theme.bootAccentColor || "#8ab4f8"}
													onChange={(e) => updateField("bootAccentColor", e.target.value)}
												/>
											</div>
										</div>
										<div className="devp-field">
											<label className="devp-label">Boot Tagline <span>bootTagline</span></label>
											<input
												className="devp-input"
												maxLength={80}
												value={theme.bootTagline ?? "MathLabOS"}
												onChange={(e) => updateField("bootTagline", e.target.value)}
											/>
										</div>
										<div className="devp-field">
											<label className="devp-label">Lock Card Color <span>lockCardColor</span></label>
											<div className="devp-color-row">
												<input
													type="color"
													className="devp-color-picker"
													value={HEX6_RE.test(theme.lockCardColor) ? theme.lockCardColor : "#161f33"}
													onChange={(e) => updateField("lockCardColor", e.target.value)}
												/>
												<input
													className="devp-input"
													maxLength={7}
													value={theme.lockCardColor || "#161f33"}
													onChange={(e) => updateField("lockCardColor", e.target.value)}
												/>
											</div>
										</div>
										<div className="devp-field devp-field-full">
											<label className="devp-label">Lock Screen Background CSS <span>lockBgCss</span></label>
											<input
												className="devp-input"
												maxLength={500}
												value={theme.lockBgCss || ""}
												onChange={(e) => updateField("lockBgCss", e.target.value)}
												placeholder="linear-gradient(135deg, #0b111e 0%, #162a4f 100%)"
											/>
										</div>
									</div>
								</div>

								<div className="devp-group">
									<h2 className="devp-group-title">Custom CSS (styles/components.css)</h2>
									<div className="devp-field">
										<label className="devp-label">Component Overrides <span>customCss</span></label>
										<textarea
											className="devp-code-textarea"
											style={{ minHeight: 140 }}
											value={theme.customCss || ""}
											onChange={(e) => updateField("customCss", e.target.value)}
											placeholder="/* styles/components.css — optional OS component overrides */"
											spellCheck={false}
										/>
									</div>
								</div>
							</div>

							<div className="devp-preview-sticky">
								<div className="devp-card">
									<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
										<strong style={{ fontSize: 14 }}>Live Interactive Mini-Desktop Preview</strong>
										<span style={{ fontSize: 12, color: "#94a3b8" }}>Click icons or buttons inside preview</span>
									</div>
									<MiniDesktopPreview theme={theme} />
								</div>
							</div>
						</div>
					</section>
				)}

				{tab === "templates" && (
					<section>
						<div className="devp-section-head">
							<div>
								<h1>Theme Starter Templates (.zip)</h1>
								<p>Download ready-to-edit theme packs or load any template directly into the Studio.</p>
							</div>
							<a href="/api/developers/all-templates.zip" className="devp-btn devp-btn-primary">
								Download All Templates (.zip)
							</a>
						</div>

						{tplLoading && <p style={{ color: "#94a3b8", fontSize: 13 }}>Refreshing templates from server…</p>}

						<div className="devp-templates-grid">
							{templates.map((tpl) => {
								const m = tpl.manifest || tpl;
								const bg = m.wallpaperCss || m.bgColor || "#0b111e";
								return (
									<article key={tpl.slug || m.name} className="devp-tpl-card">
										<div className="devp-tpl-banner" style={{ background: bg }}>
											<div className="devp-tpl-swatches">
												{[m.accentColor, m.bgColor, m.surfaceColor, m.textColor].filter(Boolean).map((c, idx) => (
													<span key={idx} className="devp-tpl-swatch" style={{ background: c }} title={c} />
												))}
											</div>
											<span className="devp-tpl-badge">{m.cornerRadius || "rounded"} · {m.iconPack || "default"}</span>
										</div>
										<div className="devp-tpl-body">
											<h3 className="devp-tpl-title">{m.name}</h3>
											<p className="devp-tpl-desc">{m.description}</p>
											<div className="devp-tpl-meta">
												<span>blur: {m.glassBlur ?? 12}px</span>
												{m.animatedWallpaper && <span>live: {m.animatedWallpaper}</span>}
											</div>
											<div className="devp-tpl-actions">
												<a
													href={`/api/developers/templates/${encodeURIComponent(tpl.slug)}.zip`}
													className="devp-btn"
												>
													Download .zip
												</a>
												<button
													type="button"
													className="devp-btn devp-btn-primary"
													onClick={() => loadTemplateIntoStudio(tpl)}
												>
													Load in Studio
												</button>
											</div>
										</div>
									</article>
								);
							})}
						</div>
					</section>
				)}

				{tab === "publish" && (
					<section>
						<div className="devp-section-head">
							<div>
								<h1>Publish Theme Code Project</h1>
								<p>Upload a multi-folder <code>.zip</code> Theme Code Project (containing <code>theme.config.js</code> and <code>styles/tokens.css</code>) or publish directly from Studio.</p>
							</div>
						</div>

						{me.signedOut && (
							<div className="devp-alert devp-alert-warn">
								<span>Sign in at / first to publish themes</span>
								<a href="/" className="devp-btn">Go to Sign In</a>
							</div>
						)}

						{publishError && <div className="devp-alert devp-alert-error">{publishError}</div>}
						{publishStatus && <div className="devp-alert devp-alert-success">{publishStatus}</div>}

						<div className="devp-publish-grid">
							<div className="devp-card">
								<div className="devp-zip-box">
									<div>
										<strong style={{ display: "block", fontSize: 13.5 }}>Upload .zip Theme Code Project</strong>
										<span style={{ fontSize: 12, color: "#94a3b8" }}>
											Requires <code>theme.config.js</code> + <code>styles/tokens.css</code> (plus optional <code>styles/components.css</code>, <code>icons/</code>, <code>sounds/</code>, <code>cursors/</code>)
										</span>
									</div>
									<div>
										<input
											ref={zipInputRef}
											type="file"
											accept=".zip,application/zip,application/x-zip-compressed"
											style={{ display: "none" }}
											onChange={(e) => {
												handlePublishFile(e.target.files?.[0]);
												e.target.value = "";
											}}
										/>
										<button
											type="button"
											className="devp-btn devp-btn-primary"
											disabled={zipBusy}
											onClick={() => zipInputRef.current?.click()}
										>
											{zipBusy ? "Parsing .zip…" : "Select .zip Project"}
										</button>
									</div>
								</div>

								{zipSummary && (
									<div className="devp-zip-badge">
										<span>📦 {zipSummary.fileName}</span>
										<span>·</span>
										<span>Theme: {zipSummary.name}</span>
										<span>·</span>
										<span>{zipSummary.iconCount} custom {zipSummary.iconCount === 1 ? "icon" : "icons"}</span>
										<span>·</span>
										<span>{zipSummary.hasWallpaper ? "Wallpaper image included" : "CSS wallpaper"}</span>
										{zipSummary.hasCustomCss && (
											<>
												<span>·</span>
												<span>styles/components.css</span>
											</>
										)}
									</div>
								)}

								<div
									className={`devp-dropzone ${dragOver ? "drag-over" : ""}`}
									onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
									onDragLeave={() => setDragOver(false)}
									onDrop={(e) => {
										e.preventDefault();
										setDragOver(false);
										handlePublishFile(e.dataTransfer.files?.[0]);
									}}
									onClick={() => zipInputRef.current?.click()}
								>
									<strong style={{ display: "block", marginBottom: 4 }}>Drop .zip Theme Code Project here or click to browse</strong>
									<span style={{ fontSize: 12, color: "#94a3b8" }}>
										Only <code>.zip</code> code projects with <code>theme.config.js</code> + <code>styles/tokens.css</code> are accepted
									</span>
								</div>

								{(() => {
									const activeTarget = publishProject || theme;
									const targetCheck = validateThemeManifest(activeTarget);
									return (
										<>
											<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
												{zipSummary?.files?.length > 0 && (
													<div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(15, 23, 42, 0.7)", border: "1px solid rgba(148,163,184,0.18)" }}>
														<div style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", marginBottom: 6 }}>
															Files included in <code>{zipSummary.filename}</code> ({zipSummary.files.length})
														</div>
														<div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
															{zipSummary.files.map((f) => (
																<span key={f} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "rgba(138,180,248,0.12)", color: "#cbd5e1", border: "1px solid rgba(138,180,248,0.22)" }}>
																	{f}
																</span>
															))}
														</div>
													</div>
												)}

												{(Object.keys(activeTarget.customIcons || {}).length > 0 || activeTarget.wallpaperImage || activeTarget.wallpaperCss || Object.keys(activeTarget.soundUrls || {}).length > 0 || activeTarget.cursorImage) && (
													<div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(15, 23, 42, 0.7)", border: "1px solid rgba(148,163,184,0.18)", display: "flex", flexDirection: "column", gap: 8 }}>
														<div style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8" }}>
															Assets &amp; Media Ready to Publish
														</div>
														{Object.keys(activeTarget.customIcons || {}).length > 0 && (
															<div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
																<span style={{ fontSize: 11.5, color: "#cbd5e1" }}>Icons ({Object.keys(activeTarget.customIcons).length}):</span>
																{Object.entries(activeTarget.customIcons).map(([appId, src]) => (
																	<span key={appId} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, padding: "3px 7px", borderRadius: 8, background: "rgba(255,255,255,0.06)" }}>
																		<img src={src} alt={appId} style={{ width: 16, height: 16, objectFit: "contain", borderRadius: 3 }} />
																		{appId}
																	</span>
																))}
															</div>
														)}
														<div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 11.5, color: "#cbd5e1" }}>
															{activeTarget.wallpaperImage ? (
																<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
																	<img src={activeTarget.wallpaperImage} alt="Wallpaper" style={{ width: 40, height: 24, objectFit: "cover", borderRadius: 4, border: "1px solid rgba(255,255,255,0.2)" }} />
																	Custom Wallpaper Image
																</span>
															) : activeTarget.wallpaperCss ? (
																<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
																	<span style={{ width: 32, height: 18, borderRadius: 4, background: activeTarget.wallpaperCss, border: "1px solid rgba(255,255,255,0.2)" }} />
																	Gradient Wallpaper
																</span>
															) : null}
															<span>Sound Pack: <strong>{activeTarget.soundPack || "default"}</strong>{Object.keys(activeTarget.soundUrls || {}).length ? ` (+${Object.keys(activeTarget.soundUrls).length} audio files)` : ""}</span>
															<span>Cursor: <strong>{activeTarget.cursorImage ? "Custom Image" : (activeTarget.cursorPack || "default")}</strong></span>
															<span>Titlebar: <strong>{activeTarget.titlebarStyle || "chromeos"}</strong></span>
														</div>
													</div>
												)}

												<div>
													<div style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", marginBottom: 4 }}>
														<code>theme.config.js</code> ({publishProject ? "from uploaded .zip" : "from Studio"})
													</div>
													<pre className="devp-docs-pre" style={{ maxHeight: 160, overflowY: "auto", margin: 0 }}>
														{generateThemeConfigJs(activeTarget)}
													</pre>
												</div>
												<div>
													<div style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", marginBottom: 4 }}>
														<code>styles/tokens.css</code>
													</div>
													<pre className="devp-docs-pre" style={{ maxHeight: 140, overflowY: "auto", margin: 0 }}>
														{generateTokensCss(activeTarget)}
													</pre>
												</div>
												{activeTarget.customCss && (
													<div>
														<div style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", marginBottom: 4 }}>
															<code>styles/components.css</code>
														</div>
														<pre className="devp-docs-pre" style={{ maxHeight: 120, overflowY: "auto", margin: 0 }}>
															{activeTarget.customCss}
														</pre>
													</div>
												)}
											</div>

											<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, gap: 10, flexWrap: "wrap" }}>
												<div style={{ fontSize: 13, color: targetCheck.valid ? "#6ee7b7" : "#fca5a5" }}>
													{targetCheck.valid
														? `✓ Ready to publish (${publishProject ? "Uploaded .zip Project" : "Current Studio Project"})`
														: `✕ ${targetCheck.errors[0]}`}
												</div>
												<div style={{ display: "flex", gap: 8 }}>
													{publishProject && (
														<button
															type="button"
															className="devp-btn"
															onClick={() => loadTemplateIntoStudio(publishProject)}
														>
															Edit in Studio
														</button>
													)}
													<button
														type="button"
														className="devp-btn devp-btn-primary"
														disabled={publishBusy || !targetCheck.valid || me.signedOut}
														onClick={() =>
															publishManifest(activeTarget, setPublishStatus, setPublishError, setPublishBusy)
														}
													>
														{publishBusy ? "Publishing…" : "Publish Theme Project"}
													</button>
												</div>
											</div>
										</>
									);
								})()}
							</div>

							<div className="devp-card">
								<strong style={{ display: "block", fontSize: 14, marginBottom: 12 }}>Project Preview</strong>
								<MiniDesktopPreview theme={normalizeTheme(publishProject || theme)} />
							</div>
						</div>
					</section>
				)}

				{tab === "docs" && (
					<section className="devp-docs-layout">
						<aside className="devp-docs-sidebar">
							{DOC_SECTIONS.map((s) => (
								<button
									key={s.id}
									type="button"
									className={`devp-docs-nav-btn ${docSection === s.id ? "active" : ""}`}
									onClick={() => setDocSection(s.id)}
								>
									{s.label}
								</button>
							))}
						</aside>

						<div className="devp-docs-content" ref={docsContentRef}>
							<div className="devp-docs-toolbar">
								<span className="devp-hint" style={{ margin: 0 }}>
									Select any text or use the Copy buttons below to paste into your theme project.
								</span>
								<div style={{ display: "flex", gap: 8 }}>
									<button type="button" className="devp-btn devp-btn--ghost" onClick={copyCurrentDocSection}>
										{docsCopied === "section" ? "Copied Section!" : "Copy This Section"}
									</button>
									<CopyCodeBtn
										label="Copy theme.config.js"
										getText={() => generateThemeConfigJs(studio)}
									/>
									<CopyCodeBtn
										label="Copy tokens.css"
										getText={() => generateTokensCss(studio)}
									/>
								</div>
							</div>
							{docSection === "quickstart" && (
								<div>
									<h2>Quickstart &amp; Multi-Folder Code Project</h2>
									<p>
										MathLabOS themes are multi-folder <strong>code projects</strong> packaged as <code>.zip</code> archives.
										Each project combines a JavaScript config (<code>theme.config.js</code>), CSS design tokens &amp; stylesheets
										(<code>styles/tokens.css</code>, <code>styles/wallpaper.css</code>, <code>styles/components.css</code>),
										and optional asset folders (<code>icons/</code>, <code>sounds/</code>, <code>cursors/</code>).
									</p>
									<h3>Full Multi-Folder .zip Project Tree</h3>
									<pre className="devp-docs-pre">
{`my-theme-project.zip
├── theme.config.js          (required: metadata, titlebar, sound, cursor, boot & lock config)
├── wallpaper.svg            (optional: vector/raster wallpaper: .svg, .png, .jpg, .webp, .gif)
├── styles/
│   ├── tokens.css           (required: :root CSS custom properties)
│   ├── wallpaper.css        (optional: gradient/background CSS)
│   └── components.css       (optional: scoped OS component CSS overrides)
├── icons/                   (optional: custom vector/raster app icons)
│   ├── browser.svg
│   ├── files.svg
│   ├── terminal.svg
│   └── themes.svg
├── sounds/                  (optional: custom UI audio effects)
│   ├── notify.mp3
│   ├── startup.mp3
│   └── click.ogg
└── cursors/                 (optional: custom cursor assets)
    └── cursor.svg`}
									</pre>
									<h3>Building &amp; Publishing Workflow</h3>
									<ol>
										<li>Design your theme in the <strong>Studio</strong> tab (or load a starter from <strong>Templates (.zip)</strong>).</li>
										<li>Click <strong>Export Project (.zip)</strong> to download the complete multi-folder code project.</li>
										<li>Edit <code>theme.config.js</code>, <code>styles/tokens.css</code>, <code>styles/components.css</code>, or add assets in <code>icons/</code>, <code>sounds/</code>, and <code>cursors/</code>.</li>
										<li>Upload your <code>.zip</code> project in the <strong>Publish</strong> tab (parsed via <code>POST /api/developers/parse-zip</code>) or publish directly from Studio.</li>
									</ol>
								</div>
							)}

							{docSection === "schema" && (
								<div>
									<h2>theme.config.js &amp; Project Schema</h2>
									<h3>Complete theme.config.js Example</h3>
									<pre className="devp-docs-pre">
{`export default {
  name: "Cobalt Glass",
  description: "Sleek dark ChromeOS-inspired glassmorphism with crisp cobalt accents.",
  titlebarStyle: "chromeos", // "chromeos" | "macos" | "retro"
  soundPack: "chime",        // "default" | "retro" | "chime" | "soft" | "cyber"
  cursorPack: "default",     // "default" | "crosshair" | "neon-dot" | "retro-arrow"
  uiAnimationSpeed: "snappy",// "normal" | "snappy" | "calm" | "off"
  shelfStyle: "floating",    // "bar" | "floating" | "pill"
  accentGlow: true,
  boot: {
    bgColor: "#060913",
    accentColor: "#8ab4f8",
    tagline: "MathLabOS"
  },
  lock: {
    bgCss: "linear-gradient(135deg, #0b111e 0%, #162a4f 100%)",
    cardColor: "#161f33"
  },
  wallpaper: {
    name: "Cobalt Horizon",
    animated: "aurora",
    dim: 15
  }
};`}
									</pre>
									<h3>All {SCHEMA_ROWS.length} Supported Project Fields</h3>
									<div className="devp-table-wrap">
										<table className="devp-table">
											<thead>
												<tr>
													<th>Field</th>
													<th>Type</th>
													<th>Default</th>
													<th>Validation Rules</th>
												</tr>
											</thead>
											<tbody>
												{SCHEMA_ROWS.map(([field, type, def, rules]) => (
													<tr key={field}>
														<td><code>{field}</code></td>
														<td>{type}</td>
														<td><code>{def}</code></td>
														<td>{rules}</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								</div>
							)}

							{docSection === "tokens" && (
								<div>
									<h2>styles/tokens.css &amp; CSS Design Tokens</h2>
									<h3>Complete styles/tokens.css Example</h3>
									<pre className="devp-docs-pre">
{`:root {
  --os-accent: #8ab4f8;
  --os-bg: #0b111e;
  --os-surface: #161f33;
  --os-text: #e8eaed;
  --os-text-muted: #94a3b8;
  --os-border: #28354f;
  --os-shelf-bg: #0f172a;
  --os-titlebar-bg: #131c31;
  --os-glass-blur: 14px;
  --os-window-radius: 13px;
  --os-window-opacity: 0.92;
  --os-shelf-opacity: 0.85;
  --os-window-border-width: 1px;
}`}
									</pre>
									<p>When a theme is equipped in MathLabOS, these CSS custom properties are applied to the OS root:</p>
									<div className="devp-table-wrap">
										<table className="devp-table">
											<thead>
												<tr>
													<th>Token</th>
													<th>Purpose</th>
												</tr>
											</thead>
											<tbody>
												{TOKEN_ROWS.map(([token, desc]) => (
													<tr key={token}>
														<td><code>{token}</code></td>
														<td>{desc}</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								</div>
							)}

							{docSection === "assets" && (
								<div>
									<h2>Custom Vector Icons, Sound Packs &amp; Cursors</h2>
									<h3>Custom Vector Icons Guide (<code>icons/*.svg</code> / <code>.png</code>)</h3>
									<p>
										Place per-app icon files inside <code>icons/</code> named by app ID (e.g. <code>icons/browser.svg</code> or <code>icons/terminal.png</code>).
										Vector <code>.svg</code> files are kept crisp at any DPI (recommended <code>viewBox="0 0 64 64"</code>).
										Raster images (<code>.png</code>, <code>.jpg</code>, <code>.webp</code>) are automatically resized to max <code>128×128</code> PNG in Studio.
									</p>
									<p>
										<strong>All 16+ supported app IDs:</strong>{" "}
										<code>browser</code>, <code>games</code>, <code>chat</code>, <code>files</code>,{" "}
										<code>settings</code>, <code>shop</code>, <code>musicplayer</code>, <code>themes</code>,{" "}
										<code>notes</code>, <code>calculator</code>, <code>clock</code>, <code>camera</code>,{" "}
										<code>photos</code>, <code>bible</code>, <code>arcade</code>, <code>terminal</code>
										{" "}(plus any custom app IDs registered in the shell).
									</p>

									<h3>Custom Sound Packs (<code>soundPack</code> &amp; <code>sounds/</code>)</h3>
									<p>
										Choose a built-in preset via <code>soundPack</code> in <code>theme.config.js</code>:{" "}
										<code>"default"</code>, <code>"retro"</code>, <code>"chime"</code>, <code>"soft"</code>, or <code>"cyber"</code>.
									</p>
									<p>
										To bundle custom audio cues, add <code>.mp3</code>, <code>.wav</code>, or <code>.ogg</code> files in{" "}
										<code>sounds/</code> (for example <code>sounds/notify.mp3</code>, <code>sounds/startup.wav</code>, <code>sounds/click.ogg</code>).
									</p>

									<h3>Custom Cursors (<code>cursorPack</code> &amp; <code>cursors/</code>)</h3>
									<p>
										Set <code>cursorPack</code> to <code>"default"</code>, <code>"crosshair"</code>,{" "}
										<code>"neon-dot"</code>, or <code>"retro-arrow"</code>, or supply a custom pointer asset at{" "}
										<code>cursors/cursor.svg</code> or <code>cursors/cursor.png</code> (recommended <code>32×32</code> with hotspot at <code>0, 0</code>).
									</p>
								</div>
							)}

							{docSection === "bootlock" && (
								<div>
									<h2>Boot Screen, Lock Screen, Titlebars &amp; Scoped CSS</h2>
									<h3>Boot &amp; Lock Screen Customization (<code>boot.*</code> &amp; <code>lock.*</code>)</h3>
									<p>
										Customize the OS startup splash and lock screen in <code>theme.config.js</code>:
									</p>
									<ul>
										<li><code>boot.bgColor</code> (<code>bootBgColor</code>): 6-digit hex background color for the boot screen.</li>
										<li><code>boot.accentColor</code> (<code>bootAccentColor</code>): 6-digit hex color for the boot progress bar / logo glow.</li>
										<li><code>boot.tagline</code> (<code>bootTagline</code>): Custom tagline displayed beneath the boot emblem (max 80 chars).</li>
										<li><code>lock.bgCss</code> (<code>lockBgCss</code>): Safe CSS gradient or hex background for the lock screen.</li>
										<li><code>lock.cardColor</code> (<code>lockCardColor</code>): 6-digit hex surface color for the lock screen sign-in card.</li>
									</ul>

									<h3>Titlebar Styles (<code>titlebarStyle</code>)</h3>
									<ul>
										<li><code>"chromeos"</code>: Clean ChromeOS-style header with right-aligned window controls.</li>
										<li><code>"macos"</code>: Left-aligned traffic-light window controls (close, minimize, maximize).</li>
										<li><code>"retro"</code>: Crisp squared classic desktop window controls.</li>
									</ul>

									<h3>Scoped CSS Rules (<code>styles/components.css</code>)</h3>
									<p>
										Add custom component overrides in <code>styles/components.css</code>. Keep rules scoped to OS shell classes
										(e.g. <code>.os-window</code>, <code>.os-shelf</code>, <code>.os-titlebar</code>) and avoid{" "}
										<code>@import</code>, external <code>url()</code>, or <code>expression()</code>.
									</p>
									<pre className="devp-docs-pre">
{`/* styles/components.css */
.os-window.is-focused {
  box-shadow: 0 0 24px color-mix(in srgb, var(--os-accent) 40%, transparent);
}
.os-shelf {
  border-top: 1px solid var(--os-border);
}`}
									</pre>
								</div>
							)}

							{docSection === "wallpapers" && (
								<div>
									<h2>Wallpapers, Presets &amp; Publishing</h2>
									<h3>Safe CSS Gradient Rules (<code>styles/wallpaper.css</code>)</h3>
									<p>
										For security, <code>wallpaperCss</code> only accepts <code>linear-gradient(...)</code>,{" "}
										<code>radial-gradient(...)</code>, or a hex color (e.g. <code>#0b111e</code>).{" "}
										<code>url()</code>, semicolons (<code>;</code>), braces, comments, and CSS functions like{" "}
										<code>var()</code> or <code>expression()</code> are rejected.
									</p>
									<pre className="devp-docs-pre">
{`background: linear-gradient(135deg, #0b111e 0%, #1e3a8a 100%);`}
									</pre>
									<h3>All 11 Animated Wallpaper Preset IDs</h3>
									<div className="devp-table-wrap">
										<table className="devp-table">
											<thead>
												<tr>
													<th>Preset ID</th>
													<th>Display Name</th>
												</tr>
											</thead>
											<tbody>
												{ANIMATED_WALLPAPER_PRESETS.filter((p) => p.id).map((p) => (
													<tr key={p.id}>
														<td><code>{p.id}</code></td>
														<td>{p.name}</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
									<h3>Publishing &amp; Moderation</h3>
									<p>
										Themes published via <code>POST /api/themes</code> appear immediately in the MathLabOS{" "}
										<strong>Themes</strong> app, sorted by install count and creation time.
									</p>
									<ul>
										<li><strong>Authentication:</strong> You must be signed in at <code>/</code> to publish or equip themes.</li>
										<li><strong>Ownership &amp; Deletion:</strong> Only the theme author or a MathLabOS administrator can delete a published theme via <code>DELETE /api/themes/:id</code>.</li>
										<li><strong>Equipping:</strong> Any signed-in user can equip a theme from the <strong>Themes</strong> app, which increments its install counter and applies its tokens, icons, sounds, cursors, and custom CSS immediately.</li>
									</ul>
								</div>
							)}
						</div>
					</section>
				)}
			</main>
		</div>
	);
}
