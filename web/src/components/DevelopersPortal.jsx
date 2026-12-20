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
	wallpaperName: "Cobalt Horizon",
	wallpaperCss: "linear-gradient(135deg, #0b111e 0%, #162a4f 52%, #090d16 100%)",
	animatedWallpaper: "",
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

	return { valid: errors.length === 0, errors };
}

function normalizeTheme(raw) {
	return {
		...DEFAULT_THEME,
		...(raw && typeof raw === "object" ? raw : {}),
		glassBlur: Math.max(0, Math.min(24, Number(raw?.glassBlur ?? DEFAULT_THEME.glassBlur) || 0)),
		wallpaperDim: Math.max(0, Math.min(60, Number(raw?.wallpaperDim ?? DEFAULT_THEME.wallpaperDim) || 0)),
	};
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
	const shadowCss =
		theme.windowShadow === "none"
			? "none"
			: theme.windowShadow === "deep"
			? "0 24px 48px rgba(0,0,0,0.72), 0 4px 12px rgba(0,0,0,0.45)"
			: "0 12px 28px rgba(0,0,0,0.45)";
	const fontCss =
		theme.fontFamily === "mono"
			? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
			: theme.fontFamily === "rounded"
			? '"Nunito", "Quicksand", system-ui, -apple-system, sans-serif'
			: '"Inter", system-ui, -apple-system, sans-serif';

	const wallpaperBg = theme.wallpaperCss?.trim() || theme.bgColor;
	const surfaceAlpha = theme.glassBlur > 0 ? 0.78 : 0.96;
	const shelfAlpha = theme.glassBlur > 0 ? 0.8 : 0.95;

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
		{ id: "Files", glyph: "📁", hue: "linear-gradient(135deg,#38bdf8,#2563eb)" },
		{ id: "Terminal", glyph: ">_", hue: "linear-gradient(135deg,#34d399,#059669)" },
		{ id: "Themes & Store", glyph: "🎨", hue: "linear-gradient(135deg,#f472b6,#9333ea)" },
	];

	return (
		<div
			className="devp-mini-desktop"
			style={{
				background: wallpaperBg,
				fontFamily: fontCss,
				color: theme.textColor,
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
					{desktopApps.map((app) => (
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
									...iconStyleFor(app.hue),
								}}
							>
								{app.glyph}
							</div>
							<span className="devp-mini-icon-label" style={{ color: theme.textColor }}>
								{app.id}
							</span>
						</div>
					))}
				</div>

				<div
					className="devp-mini-window"
					style={{
						background: hexToRgba(theme.surfaceColor, surfaceAlpha),
						backdropFilter: `blur(${theme.glassBlur}px)`,
						WebkitBackdropFilter: `blur(${theme.glassBlur}px)`,
						border: `1px solid ${theme.borderColor || "rgba(255,255,255,0.14)"}`,
						borderRadius: radiusPx,
						boxShadow: shadowCss,
					}}
				>
					<div
						className="devp-mini-titlebar"
						style={{
							background: hexToRgba(theme.windowTitlebarColor || theme.surfaceColor, 0.9),
							borderBottomColor: theme.borderColor || "rgba(255,255,255,0.08)",
							color: theme.textColor,
						}}
					>
						<span>{activePreviewApp} — {theme.name || "Untitled"}</span>
						<div className="devp-mini-dots">
							<span style={{ background: "#fbbf24" }} />
							<span style={{ background: "#34d399" }} />
							<span style={{ background: "#f87171" }} />
						</div>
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
				className="devp-mini-shelf"
				style={{
					background: hexToRgba(theme.shelfBgColor || theme.surfaceColor, shelfAlpha),
					backdropFilter: `blur(${theme.glassBlur}px)`,
					WebkitBackdropFilter: `blur(${theme.glassBlur}px)`,
					borderColor: theme.borderColor || "rgba(255,255,255,0.12)",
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
						}}
					>
						M
					</div>
					{desktopApps.map((app) => (
						<div
							key={app.id}
							className="devp-mini-shelf-dot"
							style={{
								background: "rgba(255,255,255,0.08)",
								borderRadius: iconRadius,
							}}
						>
							{app.glyph}
						</div>
					))}
				</div>
				<div style={{ fontSize: 11, fontWeight: 600, color: theme.textColor }}>
					12:45 PM
				</div>
			</div>
		</div>
	);
}

const DOC_SECTIONS = [
	{ id: "quickstart", label: "1. Quickstart" },
	{ id: "schema", label: "2. Theme JSON Schema" },
	{ id: "tokens", label: "3. CSS Design Tokens" },
	{ id: "wallpapers", label: "4. Wallpapers & Presets" },
	{ id: "publishing", label: "5. Publishing & Moderation" },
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
	["wallpaperName", "string", '""', "Optional. Max 60 characters."],
	["wallpaperCss", "string", '""', "Safe linear-gradient / radial-gradient / hex only."],
	["animatedWallpaper", "string", '""', "Empty or one of the 11 animated preset IDs."],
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
	["--os-wallpaper-dim", "Darkening overlay opacity over the desktop wallpaper."],
	["--os-font-family", "OS-wide font stack (default, rounded, or mono)."],
	["--os-shelf-h", "Fixed height of the bottom shelf dock."],
];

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

	// Templates state
	const [templates, setTemplates] = useState(FALLBACK_TEMPLATES);
	const [tplLoading, setTplLoading] = useState(false);

	// Publish tab state
	const [publishJson, setPublishJson] = useState(() => JSON.stringify(DEFAULT_THEME, null, 2));
	const [publishStatus, setPublishStatus] = useState("");
	const [publishError, setPublishError] = useState("");
	const [publishBusy, setPublishBusy] = useState(false);
	const [dragOver, setDragOver] = useState(false);
	const fileInputRef = useRef(null);

	// Docs tab state
	const [docSection, setDocSection] = useState("quickstart");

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

	async function handleCopyJson() {
		try {
			await navigator.clipboard.writeText(JSON.stringify(theme, null, 2));
			setStudioError("");
			setStudioStatus("Copied theme.json to clipboard!");
		} catch {
			setStudioError("Clipboard copy failed. Use Download theme.json instead.");
		}
	}

	function handleDownloadJson() {
		const blob = new Blob([JSON.stringify(theme, null, 2) + "\n"], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		const slug = (theme.name || "theme").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "theme";
		a.download = `${slug}.theme.json`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
		setStudioStatus("Downloaded theme.json.");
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
		setPublishJson(JSON.stringify(next, null, 2));
		setStudioStatus(`Loaded "${next.name}" into Studio.`);
		setStudioError("");
		setTab("studio");
	}

	const parsedPublish = useMemo(() => {
		try {
			const obj = JSON.parse(publishJson);
			const check = validateThemeManifest(obj);
			return { parseError: "", obj, check };
		} catch (e) {
			return { parseError: e.message || "Invalid JSON", obj: null, check: { valid: false, errors: ["Invalid JSON syntax."] } };
		}
	}, [publishJson]);

	function handlePublishFile(file) {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") {
				setPublishJson(reader.result);
				setPublishError("");
				setPublishStatus(`Loaded ${file.name}.`);
			}
		};
		reader.readAsText(file);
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
								<button type="button" className="devp-btn" onClick={handleCopyJson}>
									Copy theme.json
								</button>
								<button type="button" className="devp-btn" onClick={handleDownloadJson}>
									Download theme.json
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
								<h1>Publish Theme to MathLabOS</h1>
								<p>Upload or paste a <code>theme.json</code> manifest to validate and publish it to the OS Themes app.</p>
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
								<div
									className={`devp-dropzone ${dragOver ? "drag-over" : ""}`}
									onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
									onDragLeave={() => setDragOver(false)}
									onDrop={(e) => {
										e.preventDefault();
										setDragOver(false);
										handlePublishFile(e.dataTransfer.files?.[0]);
									}}
									onClick={() => fileInputRef.current?.click()}
								>
									<input
										ref={fileInputRef}
										type="file"
										accept=".json,application/json"
										style={{ display: "none" }}
										onChange={(e) => handlePublishFile(e.target.files?.[0])}
									/>
									<strong style={{ display: "block", marginBottom: 4 }}>Drop theme.json here or click to browse</strong>
									<span style={{ fontSize: 12, color: "#94a3b8" }}>Or paste/edit your JSON manifest below</span>
								</div>

								<textarea
									className="devp-code-textarea"
									value={publishJson}
									onChange={(e) => {
										setPublishJson(e.target.value);
										setPublishError("");
										setPublishStatus("");
									}}
									spellCheck={false}
								/>

								<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, gap: 10, flexWrap: "wrap" }}>
									<div style={{ fontSize: 13, color: parsedPublish.check.valid ? "#6ee7b7" : "#fca5a5" }}>
										{parsedPublish.check.valid
											? "✓ Valid theme.json manifest"
											: `✕ ${parsedPublish.check.errors[0]}`}
									</div>
									<div style={{ display: "flex", gap: 8 }}>
										{parsedPublish.obj && (
											<button
												type="button"
												className="devp-btn"
												onClick={() => loadTemplateIntoStudio(parsedPublish.obj)}
											>
												Edit in Studio
											</button>
										)}
										<button
											type="button"
											className="devp-btn devp-btn-primary"
											disabled={publishBusy || !parsedPublish.check.valid || me.signedOut}
											onClick={() =>
												publishManifest(parsedPublish.obj, setPublishStatus, setPublishError, setPublishBusy)
											}
										>
											{publishBusy ? "Publishing…" : "Publish Theme"}
										</button>
									</div>
								</div>
							</div>

							<div className="devp-card">
								<strong style={{ display: "block", fontSize: 14, marginBottom: 12 }}>Manifest Preview</strong>
								<MiniDesktopPreview theme={normalizeTheme(parsedPublish.obj)} />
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

						<div className="devp-docs-content">
							{docSection === "quickstart" && (
								<div>
									<h2>Quickstart</h2>
									<p>
										MathLabOS themes are portable JSON manifests (<code>theme.json</code>) that control desktop colors,
										frosted glass blur, corner geometry, window shadows, typography, icon packs, and static or live
										animated wallpapers.
									</p>
									<h3>Testing with .zip Templates</h3>
									<ol>
										<li>Open the <strong>Templates (.zip)</strong> tab and download any starter pack (or all 9 at once).</li>
										<li>Unzip the archive — each template includes <code>theme.json</code>, a standalone <code>preview.html</code>, and a <code>README.md</code>.</li>
										<li>Click <strong>Load in Studio</strong> on any template to tweak tokens with the live interactive desktop preview.</li>
										<li>Click <strong>Publish to Themes App</strong> (or upload in the <strong>Publish</strong> tab) to make your theme available in MathLabOS.</li>
									</ol>
								</div>
							)}

							{docSection === "schema" && (
								<div>
									<h2>Theme JSON Schema</h2>
									<p>All 19 supported fields in <code>theme.json</code> and their validation rules:</p>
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
									<h2>CSS Design Tokens</h2>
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

							{docSection === "wallpapers" && (
								<div>
									<h2>Wallpapers &amp; Animated Presets</h2>
									<h3>Safe CSS Gradient Rules</h3>
									<p>
										For security, <code>wallpaperCss</code> only accepts <code>linear-gradient(...)</code>,{" "}
										<code>radial-gradient(...)</code>, or a hex color (e.g. <code>#0b111e</code>).{" "}
										<code>url()</code>, semicolons (<code>;</code>), braces, comments, and CSS functions like{" "}
										<code>var()</code> or <code>expression()</code> are rejected.
									</p>
									<pre className="devp-docs-pre">
{`"wallpaperCss": "linear-gradient(135deg, #0b111e 0%, #1e3a8a 100%)"`}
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
								</div>
							)}

							{docSection === "publishing" && (
								<div>
									<h2>Publishing &amp; Moderation</h2>
									<p>
										Themes published via <code>POST /api/themes</code> appear immediately in the MathLabOS{" "}
										<strong>Themes</strong> app, sorted by install count and creation time.
									</p>
									<ul>
										<li><strong>Authentication:</strong> You must be signed in at <code>/</code> to publish or equip themes.</li>
										<li><strong>Ownership &amp; Deletion:</strong> Only the theme author or a MathLabOS administrator can delete a published theme via <code>DELETE /api/themes/:id</code>.</li>
										<li><strong>Equipping:</strong> Any signed-in user can equip a theme from the <strong>Themes</strong> app, which increments its install counter and applies its tokens immediately.</li>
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
