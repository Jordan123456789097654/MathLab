// MathLab server.
//  - serves ./public
//  - Wisp endpoint at /wisp/ (the proxy's network path)
//  - accounts: username and password, sessions you can review and revoke
//  - community extensions: anyone signed in can publish; users install them per account
//  - site icons, fetched by the server so the browser never contacts the site
//  - admin panel for ADMIN_USERNAMES (default: jordan). Those usernames can't be signed up for; create them with tools/set-password.mjs --admin
//
// Local:  npm start            (127.0.0.1:8091, codes print in this terminal)
// Render: see render.yaml      (RESEND_API_KEY, RESEND_FROM, PUBLIC_ORIGIN, DATA_DIR, ADMIN_EMAILS)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import dns from "node:dns";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import { BLOCKED_HOSTNAME_PATTERNS } from "./web/src/lib/blockedSites.js";
import { handle as handleBible } from "./server/bible.js";
import {
	buildPatterns, validEntryInput, normalizeHost, hostBlocked, unlockHost, unlockedList,
	makeCodeRecord, checkCode, bypassAttemptAllowed, recordBypassFailure, clearBypassFailures,
} from "./server/blocklist.js";

// Re-applies the built-in blocklist plus admin-added hosts to the Wisp server. Called on startup and after changes.
function refreshBlocklist() {
	// A blocklist problem must never stop the server: log it and keep the last working list.
	try {
		wisp.options.allow_direct_ip = false;
		wisp.options.allow_udp_streams = false;
		wisp.options.stream_limit_per_host = 512;
		wisp.options.stream_limit_total = 2048;
		const extraDomains = (db.proxyThrottles?.domains || []).map((d) => ({ host: d }));
		wisp.options.hostname_blacklist = buildPatterns(BLOCKED_HOSTNAME_PATTERNS, [...(db.blocklist || []), ...extraDomains]);
	} catch (err) {
		console.error("[blocklist] could not apply the blocklist:", err);
	}
}
import { createChatV2 } from "./server/chat-v2/index.js";
import { createMultiplayer } from "./server/multiplayer.js";
import { validPage } from "./server/custom-pages.js";

// Refuse connections to blocked sites (adult sites etc). Checked on every Wisp stream.
// The Wisp blacklist is set by refreshBlocklist() once the database is ready.
import { createChat } from "./chat.js";
import { openStore } from "./db.js";
import { createAi } from "./ai.js";
import { createFiles } from "./files.js";
import { createStore } from "./store.js";

import { createForum } from "./forum.js";
import { createAdminTerminal, addLog as addTerminalLog } from "./adminTerminal.js";
import { createAdminTools } from "./adminTools.js";
import { createWebhooks, discordTimestamp } from "./lib/webhooks.js";
import { createShop } from "./lib/shop.js";
import { createZip, extractZip } from "./lib/zip.js";
import { createAiService, defaultAiState } from "./lib/ai.js";
import { createAiModerator, containsInstaBanCodeword } from "./lib/ai-moderator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, "public");

const DEVELOPER_THEME_TEMPLATES = [
	{
		slug: "starter-theme-pack",
		manifest: {
			name: "Starter Theme Pack",
			description: "Clean blank starter template for building custom MathLabOS themes and wallpaper packs.",
			accentColor: "#8ab4f8",
			bgColor: "#0b111e",
			surfaceColor: "#161f33",
			textColor: "#e8eaed",
			glassBlur: 12,
			cornerRadius: "rounded",
			iconPack: "default",
			wallpaperName: "Starter Slate",
			wallpaperCss: "linear-gradient(135deg, #0b111e 0%, #162238 50%, #0d1526 100%)",
		},
	},
	{
		slug: "midnight-neon-theme",
		manifest: {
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
			name: "Sunset Vapor",
			description: "Warm twilight magenta-to-amber gradient paired with pill-shaped glass windows.",
			accentColor: "#f472b6",
			bgColor: "#1a1025",
			surfaceColor: "#27173a",
			textColor: "#fdf2f8",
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
			name: "Monochrome Minimal",
			description: "Distraction-free high-contrast grayscale workspace with sharp corners and monochrome icons.",
			accentColor: "#e5e7eb",
			bgColor: "#0a0a0a",
			surfaceColor: "#171717",
			textColor: "#f5f5f5",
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
			name: "Emerald Terminal",
			description: "Phosphor emerald accents on obsidian green with sharp hacker-console geometry.",
			accentColor: "#34d399",
			bgColor: "#04110b",
			surfaceColor: "#082016",
			textColor: "#ecfdf5",
			glassBlur: 10,
			cornerRadius: "sharp",
			iconPack: "default",
			wallpaperName: "Matrix Canopy",
			wallpaperCss: "radial-gradient(circle at 80% 15%, #065f46 0%, #04110b 55%, #020805 100%)",
		},
	},
	{
		slug: "arctic-frost-theme",
		manifest: {
			name: "Arctic Frost",
			description: "Icy frost cyan accents over deep polar navy glass with soft rounded geometry.",
			accentColor: "#0ea5e9",
			bgColor: "#0b1524",
			surfaceColor: "#122238",
			textColor: "#f0f9ff",
			borderColor: "#1e3a5f",
			mutedTextColor: "#94a3b8",
			glassBlur: 18,
			cornerRadius: "rounded",
			iconPack: "default",
			windowShadow: "soft",
			fontFamily: "rounded",
			wallpaperName: "Glacial Dawn",
			wallpaperCss: "linear-gradient(135deg, #0b1524 0%, #0c4a6e 50%, #082f49 100%)",
		},
	},
	{
		slug: "crimson-obsidian-theme",
		manifest: {
			name: "Crimson Obsidian",
			description: "Deep obsidian black surfaces with sharp crimson accents and dramatic deep window shadows.",
			accentColor: "#ef4444",
			bgColor: "#09090b",
			surfaceColor: "#18181b",
			textColor: "#fafafa",
			borderColor: "#27272a",
			mutedTextColor: "#a1a1aa",
			windowTitlebarColor: "#0f0f12",
			glassBlur: 12,
			cornerRadius: "sharp",
			iconPack: "vibrant",
			windowShadow: "deep",
			wallpaperName: "Obsidian Ember",
			wallpaperCss: "radial-gradient(circle at 75% 20%, #7f1d1d 0%, #09090b 55%, #000000 100%)",
		},
	},
	{
		slug: "synthwave-retro-theme",
		manifest: {
			name: "Synthwave Retro",
			description: "Electric neon magenta on deep ultraviolet with pill windows and live synthwave horizon.",
			accentColor: "#ec4899",
			bgColor: "#13092b",
			surfaceColor: "#211145",
			textColor: "#fdf4ff",
			borderColor: "#4c1d95",
			mutedTextColor: "#d8b4fe",
			shelfBgColor: "#160b33",
			glassBlur: 14,
			cornerRadius: "pill",
			iconPack: "vibrant",
			animatedWallpaper: "synthwave",
			wallpaperName: "Synthwave Horizon",
			wallpaperCss: "linear-gradient(135deg, #13092b 0%, #581c87 50%, #be185d 100%)",
		},
	},
	{
		slug: "forest-sage-theme",
		manifest: {
			name: "Forest Sage",
			description: "Calming sage emerald tones on deep woodland slate with friendly rounded typography.",
			accentColor: "#10b981",
			bgColor: "#081712",
			surfaceColor: "#0f2920",
			textColor: "#ecfdf5",
			borderColor: "#14532d",
			mutedTextColor: "#6ee7b7",
			glassBlur: 12,
			cornerRadius: "rounded",
			iconPack: "default",
			windowShadow: "soft",
			fontFamily: "rounded",
			wallpaperName: "Misty Pines",
			wallpaperCss: "linear-gradient(145deg, #081712 0%, #064e3b 55%, #042f2e 100%)",
		},
	},
];

function sanitizeThemeCss(rawCss) {
	if (typeof rawCss !== "string") return "";
	let css = rawCss.slice(0, 16384);
	css = css.replace(/<\/style\b[^>]*>/gi, "");
	css = css.replace(/@import\b[^;]*;?/gi, "");
	css = css.replace(/expression\s*\([^)]*\)/gi, "");
	css = css.replace(/javascript\s*:/gi, "");
	// Strip url(...) unless it is a safe data:image/ URL
	css = css.replace(/url\s*\(([^)]*)\)/gi, (full, inner) => {
		const trimmed = inner.trim().replace(/^['"]|['"]$/g, "");
		return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(trimmed) ? full : "none";
	});
	return css.trim();
}

function parseThemeConfigJs(code) {
	if (typeof code !== "string") throw new Error("Empty config.");
	// Strip comments outside quotes and normalize single-quoted strings to double-quoted JSON strings
	let out = "";
	let i = 0;
	const n = code.length;
	while (i < n) {
		const ch = code[i];
		if (ch === "/" && code[i + 1] === "/") {
			while (i < n && code[i] !== "\n") i++;
			continue;
		}
		if (ch === "/" && code[i + 1] === "*") {
			i += 2;
			while (i < n && !(code[i] === "*" && code[i + 1] === "/")) i++;
			i += 2;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			const quote = ch;
			i++;
			let str = "";
			while (i < n && code[i] !== quote) {
				if (code[i] === "\\" && i + 1 < n) {
					const next = code[i + 1];
					if (quote === "'" && next === "'") {
						str += "'";
					} else {
						str += code[i] + next;
					}
					i += 2;
				} else {
					if (code[i] === '"' && quote !== '"') str += '\\"';
					else if (code[i] === "\n") str += "\\n";
					else if (code[i] === "\r") { /* skip */ }
					else str += code[i];
					i++;
				}
			}
			i++; // skip closing quote
			out += `"${str}"`;
			continue;
		}
		out += ch;
		i++;
	}

	// Extract the top-level object literal after `export default` or `module.exports =`
	const startIdx = out.indexOf("{");
	const endIdx = out.lastIndexOf("}");
	if (startIdx === -1 || endIdx <= startIdx) {
		throw new Error("Could not find exported config object.");
	}
	let objText = out.slice(startIdx, endIdx + 1);

	// Quote unquoted object keys outside strings
	let jsonText = "";
	let inStr = false;
	for (let j = 0; j < objText.length; j++) {
		const c = objText[j];
		if (c === '"' && objText[j - 1] !== "\\") {
			inStr = !inStr;
			jsonText += c;
			continue;
		}
		if (!inStr) {
			// Match unquoted identifier followed by colon after `{`, `,`, or whitespace
			const rest = objText.slice(j);
			const keyMatch = rest.match(/^([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/);
			if (keyMatch) {
				const prevNonWs = jsonText.trimEnd().slice(-1);
				if (prevNonWs === "{" || prevNonWs === ",") {
					jsonText += `"${keyMatch[1]}":`;
					j += keyMatch[0].length - 1;
					continue;
				}
			}
		}
		jsonText += c;
	}

	// Remove trailing commas before `}` or `]` outside strings
	jsonText = jsonText.replace(/,\s*([}\]])/g, "$1");
	return JSON.parse(jsonText);
}

function buildThemeTemplateFiles(tpl) {
	const m = tpl.manifest;
	const radiusPx = m.cornerRadius === "sharp" ? "4px" : m.cornerRadius === "pill" ? "22px" : "14px";
	const configJs = `// MathLabOS Theme Configuration
export default {
  name: ${JSON.stringify(m.name)},
  description: ${JSON.stringify(m.description)},
  wallpaperName: ${JSON.stringify(m.wallpaperName || "")},
  settings: {
    cornerRadius: ${JSON.stringify(m.cornerRadius || "rounded")},
    windowShadow: ${JSON.stringify(m.windowShadow || "soft")},
    glassBlur: ${Number(m.glassBlur ?? 12)},
    windowOpacity: ${Number(m.windowOpacity ?? 1)},
    shelfOpacity: ${Number(m.shelfOpacity ?? 0.9)},
    shelfStyle: ${JSON.stringify(m.shelfStyle || "bar")},
    windowBorderWidth: ${Number(m.windowBorderWidth ?? 1)},
    accentGlow: ${Boolean(m.accentGlow)},
    uiAnimationSpeed: ${JSON.stringify(m.uiAnimationSpeed || "normal")},
    fontFamily: ${JSON.stringify(m.fontFamily || "default")},
    iconPack: ${JSON.stringify(m.iconPack || "default")},
    titlebarStyle: ${JSON.stringify(m.titlebarStyle || "chromeos")},
    soundPack: ${JSON.stringify(m.soundPack || "default")},
    cursorPack: ${JSON.stringify(m.cursorPack || "default")},
    animatedWallpaper: ${JSON.stringify(m.animatedWallpaper || "")},
    wallpaperDim: ${Number(m.wallpaperDim ?? 0)},
  },
  boot: {
    bgColor: ${JSON.stringify(m.bgColor)},
    accentColor: ${JSON.stringify(m.accentColor)},
    tagline: ${JSON.stringify(m.name)},
  },
  lock: {
    bgCss: ${JSON.stringify(m.wallpaperCss || "")},
    cardColor: ${JSON.stringify(m.surfaceColor)},
  },
};
`;
	const tokensCss = `/* MathLabOS Design Tokens */
:root {
  --os-accent: ${m.accentColor};
  --os-bg: ${m.bgColor};
  --os-surface: ${m.surfaceColor};
  --os-text: ${m.textColor};
  --os-text-muted: ${m.mutedTextColor || "#9aa0a6"};
  --os-border: ${m.borderColor || "#3c4043"};
  --os-shelf-bg: ${m.shelfBgColor || m.bgColor};
  --os-titlebar-bg: ${m.windowTitlebarColor || m.surfaceColor};
}
`;
	const wallpaperCss = `/* Desktop Wallpaper */
.os-desktop {
  background: ${m.wallpaperCss || m.bgColor};
}
`;
	const componentsCss = `/* Optional Component Overrides (max 16 KB, sanitized on upload)
 * Uncomment or add rules below to customize windows, shelf, and desktop icons.
 */

/*
.os-window {
  backdrop-filter: blur(16px);
}

.os-shelf {
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
}

.os-desktop-icon:hover {
  transform: translateY(-2px);
}
*/
`;
	const iconsReadme = `# Custom App Icons

Drop PNG, SVG, WebP, JPG, or GIF files into this \`icons/\` folder named after the app ID:
- \`calc.png\`
- \`browser.svg\`
- \`files.png\`
- \`settings.svg\`
- \`terminal.png\`

Limits: max 30 icons per theme, max 160 KB per icon file.
`;
	const soundsReadme = `# Custom UI Sounds

Drop MP3, WAV, OGG, or WebM audio files into this \`sounds/\` folder using these names:
- \`notify.mp3\` (or \`.wav\`, \`.ogg\`, \`.webm\`)
- \`open.mp3\`
- \`click.mp3\`
- \`success.mp3\`

Limit: max 250 KB per sound file.
`;
	const cursorsReadme = `# Custom Cursor

Drop a single custom cursor image into this \`cursors/\` folder:
- \`cursor.png\` (or \`cursor.svg\`, \`cursor.webp\`, \`cursor.cur\`)

Recommended size: 24x24 or 32x32 px. Limit: max 64 KB.
`;
	const readme = `# ${m.name} — MathLabOS Theme Code Project

${m.description}

## Project Structure
- \`theme.config.js\` — Theme metadata, layout/animation/sound/cursor/titlebar settings, boot & lock screen config.
- \`styles/tokens.css\` — CSS color tokens (\`--os-accent\`, \`--os-bg\`, \`--os-surface\`, \`--os-text\`, etc.).
- \`styles/wallpaper.css\` — Desktop wallpaper gradient or color.
- \`styles/components.css\` — Optional custom CSS overrides for \`.os-window\`, \`.os-shelf\`, and \`.os-desktop-icon\`.
- \`icons/\` — Optional custom app icons (\`<appId>.png/.svg/.webp/.jpg/.gif\`).
- \`sounds/\` — Optional custom sound effects (\`notify\`, \`open\`, \`click\`, \`success\`).
- \`cursors/\` — Optional custom cursor (\`cursor.png/.svg/.webp/.cur\`).
- \`preview.html\` — Open locally in any browser to preview your colors and glass blur.

## Publishing to MathLabOS
1. Edit the files in this project using any code editor.
2. Zip the project folder and upload it in **Live Studio** (\`/developers\`) or **Themes & Store** inside MathLabOS!
`;
	const previewHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${m.name} — MathLabOS Theme Preview</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: 24px;
    background: ${m.wallpaperCss};
    color: ${m.textColor};
    font-family: "Google Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
  }
  .window {
    width: 100%;
    max-width: 520px;
    background: ${m.surfaceColor}d9;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: ${radiusPx};
    backdrop-filter: blur(${m.glassBlur}px);
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }
  .titlebar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    background: ${m.bgColor}cc;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 13px;
    font-weight: 600;
  }
  .dots { display: flex; gap: 7px; }
  .dot { width: 10px; height: 10px; border-radius: 999px; background: rgba(255,255,255,0.25); }
  .dot.accent { background: ${m.accentColor}; }
  .content { padding: 22px; }
  .tag {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: ${m.bgColor};
    background: ${m.accentColor};
    margin-bottom: 12px;
  }
  h1 { font-size: 22px; margin-bottom: 8px; }
  p { font-size: 14px; opacity: 0.85; line-height: 1.55; margin-bottom: 18px; }
  .meta {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    font-size: 12px;
    background: ${m.bgColor}99;
    padding: 12px;
    border-radius: ${radiusPx};
    margin-bottom: 16px;
  }
  .btn {
    display: inline-block;
    padding: 10px 18px;
    border-radius: ${radiusPx};
    background: ${m.accentColor};
    color: ${m.bgColor};
    font-weight: 700;
    font-size: 13px;
    text-decoration: none;
  }
</style>
</head>
<body>
  <div class="window">
    <div class="titlebar">
      <span>MathLabOS — ${m.name}</span>
      <div class="dots"><span class="dot"></span><span class="dot"></span><span class="dot accent"></span></div>
    </div>
    <div class="content">
      <span class="tag">${m.iconPack} icons · ${m.cornerRadius}</span>
      <h1>${m.name}</h1>
      <p>${m.description}</p>
      <div class="meta">
        <div><strong>Wallpaper:</strong> ${m.wallpaperName}</div>
        <div><strong>Glass Blur:</strong> ${m.glassBlur}px</div>
        <div><strong>Accent:</strong> ${m.accentColor}</div>
        <div><strong>Surface:</strong> ${m.surfaceColor}</div>
      </div>
      <span class="btn">Sample Primary Action</span>
    </div>
  </div>
</body>
</html>
`;
	const accent = m.accentColor || "#8ab4f8";
	const bg = m.bgColor || "#202124";
	const surface = m.surfaceColor || "#2d2f34";
	const text = m.textColor || "#e8eaed";
	const wrapIconSvg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none">
  <rect x="4" y="4" width="56" height="56" rx="16" fill="${surface}" stroke="${accent}" stroke-width="2.5"/>
  ${inner}
</svg>
`;
	const starterIcons = [
		{
			name: "icons/browser.svg",
			content: wrapIconSvg(`<circle cx="32" cy="32" r="16" stroke="${accent}" stroke-width="2.8"/><ellipse cx="32" cy="32" rx="7.5" ry="16" stroke="${text}" stroke-width="2.2"/><path d="M16 32h32M19 23h26M19 41h26" stroke="${text}" stroke-width="2.2" stroke-linecap="round"/>`),
		},
		{
			name: "icons/games.svg",
			content: wrapIconSvg(`<rect x="14" y="22" width="36" height="22" rx="11" stroke="${accent}" stroke-width="2.8"/><path d="M23 29v8M19 33h8" stroke="${text}" stroke-width="2.6" stroke-linecap="round"/><circle cx="39" cy="31" r="2" fill="${accent}"/><circle cx="43" cy="35" r="2" fill="${text}"/>`),
		},
		{
			name: "icons/chat.svg",
			content: wrapIconSvg(`<path d="M16 20h32a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H27l-9 7v-7h-2a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4z" stroke="${accent}" stroke-width="2.8" stroke-linejoin="round"/><path d="M23 30h18M23 36h12" stroke="${text}" stroke-width="2.6" stroke-linecap="round"/>`),
		},
		{
			name: "icons/files.svg",
			content: wrapIconSvg(`<path d="M14 20a4 4 0 0 1 4-4h10l4 4h14a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4V20z" stroke="${accent}" stroke-width="2.8" stroke-linejoin="round"/><path d="M22 33h20" stroke="${text}" stroke-width="2.4" stroke-linecap="round"/>`),
		},
		{
			name: "icons/settings.svg",
			content: wrapIconSvg(`<circle cx="32" cy="32" r="7" stroke="${accent}" stroke-width="2.8"/><path d="M32 14v5M32 45v5M14 32h5M45 32h5M19.3 19.3l3.5 3.5M41.2 41.2l3.5 3.5M44.7 19.3l-3.5 3.5M22.8 41.2l-3.5 3.5" stroke="${text}" stroke-width="2.6" stroke-linecap="round"/>`),
		},
		{
			name: "icons/themes.svg",
			content: wrapIconSvg(`<path d="M32 15a17 17 0 1 0 0 34c2.4 0 4-1.6 4-3.6 0-1-.4-1.9-1-2.6-.6-.7-.9-1.5-.9-2.4 0-2 1.6-3.4 3.6-3.4h4.3c4.4 0 7-2.8 7-7.2C49 21 41.4 15 32 15z" stroke="${accent}" stroke-width="2.6"/><circle cx="24" cy="27" r="2.2" fill="${text}"/><circle cx="32" cy="22" r="2.2" fill="${accent}"/><circle cx="40" cy="27" r="2.2" fill="${text}"/>`),
		},
		{
			name: "icons/musicplayer.svg",
			content: wrapIconSvg(`<path d="M26 42V22l18-4v20" stroke="${accent}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="22" cy="43" r="4.5" stroke="${text}" stroke-width="2.6"/><circle cx="40" cy="39" r="4.5" stroke="${text}" stroke-width="2.6"/>`),
		},
	];
	const wallpaperSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="55%" stop-color="${surface}"/>
      <stop offset="100%" stop-color="${bg}"/>
    </linearGradient>
    <radialGradient id="glow1" cx="25%" cy="30%" r="45%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="80%" cy="75%" r="40%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#bgGrad)"/>
  <rect width="1600" height="900" fill="url(#glow1)"/>
  <rect width="1600" height="900" fill="url(#glow2)"/>
  <circle cx="1280" cy="210" r="180" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="2"/>
  <circle cx="1280" cy="210" r="260" fill="none" stroke="${text}" stroke-opacity="0.10" stroke-width="1.5"/>
  <path d="M0 680 Q 400 590 800 670 T 1600 630 L 1600 900 L 0 900 Z" fill="${accent}" fill-opacity="0.12"/>
  <path d="M0 740 Q 450 670 900 740 T 1600 710 L 1600 900 L 0 900 Z" fill="${surface}" fill-opacity="0.35"/>
</svg>
`;
	return [
		{ name: "theme.config.js", content: configJs },
		{ name: "styles/tokens.css", content: tokensCss },
		{ name: "styles/wallpaper.css", content: wallpaperCss },
		{ name: "styles/components.css", content: componentsCss },
		{ name: "wallpaper.svg", content: wallpaperSvg },
		{ name: "icons/README.md", content: iconsReadme },
		...starterIcons,
		{ name: "sounds/README.md", content: soundsReadme },
		{ name: "cursors/README.md", content: cursorsReadme },
		{ name: "README.md", content: readme },
		{ name: "preview.html", content: previewHtml },
	];
}
const PORT = Number(process.env.PORT) || 8091;
const HOST = process.env.HOST || "127.0.0.1";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const LEGACY_FILE = path.join(DATA_DIR, "db.json"); // the old JSON store, imported once on first start
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || "").replace(/\/$/, "");
const SECURE_COOKIES = PUBLIC_ORIGIN.startsWith("https://");
const ALLOWED_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, PUBLIC_ORIGIN].filter(Boolean));
const ADMIN_EMAILS = (process.env.ADMIN_USERNAMES || "jordan")
	.split(",")
	.map((s) => s.trim().toLowerCase())
	.filter(Boolean);

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_COOLDOWN_MS = 30 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_TOUCH_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_CODE_BYTES = 100 * 1024;
const MAX_ICON_BYTES = 100 * 1024;
const SESSION_COOKIE = "sj_session";
const ALLOWED_PERMISSIONS = ["run-script", "inject-css", "storage"];
const HOST_RE = /^(\*|[a-z0-9-]+(\.[a-z0-9-]+)+)$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".mjs": "application/javascript; charset=utf-8",
	".wasm": "application/wasm",
	".css": "text/css; charset=utf-8",
	".json": "application/json",
	".map": "application/json",
	".png": "image/png",
	".svg": "image/svg+xml",
	".ico": "image/x-icon",
};

// ---------- storage ----------

// Fills in anything missing, so the rest of the server can rely on every part existing.
// Preserves all top-level scopes (including chatV2, ai, browserState, blocklist, customPages) so Postgres never wipes them on restart.
function normalize(parsed = {}) {
	return {
		...parsed,
		users: parsed.users || {},
		codes: parsed.codes || {},
		sessions: parsed.sessions || {},
		extensions: parsed.extensions || {},
		reports: parsed.reports || [],
		audit: parsed.audit || [],
		signIns: parsed.signIns || [],
		feedback: parsed.feedback || [],
		contacts: parsed.contacts || [],
		blocklist: parsed.blocklist || [],
		bypassCode: parsed.bypassCode || null,
		customPages: parsed.customPages || [],
		browserState: parsed.browserState || {},
		osSync: parsed.osSync || {},
		// Empty lists are not stored, so each part starts from its full defaults.
		chat: { messages: [], reports: [], filter: [], files: [], lastPurgeWeek: null, ...(parsed.chat || {}) },
		chatV2: parsed.chatV2 ? {
			channels: [],
			messages: [],
			dmMessages: [],
			dms: {},
			files: [],
			friends: {},
			friendRequests: [],
			reports: [],
			auditLog: [],
			mutes: {},
			bans: {},
			readReceipts: {},
			followedThreads: {},
			groups: {},
			groupMessages: [],
			events: [],
			lastPurgeWeek: null,
			...parsed.chatV2,
		} : undefined,
		dm: { threads: {}, messages: [], reports: [], ...(parsed.dm || {}) },
		files: { items: {}, versions: {}, links: {}, ...(parsed.files || {}) },
		store: { apps: {}, reviews: {}, packages: {}, ...(parsed.store || {}) },
		ai: defaultAiState(parsed.ai || {}),
		forum: { topics: {}, posts: [], reports: [], ...(parsed.forum || {}) },
		adminOs: { crashReports: [], accessLog: [], killList: [], userLimits: {}, ...(parsed.adminOs || {}) },
		leaderboards: { snake: [], "2048": [], minesweeper: [], typing: [], flappy: [], breakout: [], reaction: [], memory: [], ...(parsed.leaderboards || {}) },
		autoBackups: Array.isArray(parsed.autoBackups) ? parsed.autoBackups : [],
		proxyThrottles: { users: {}, domains: [], ...(parsed.proxyThrottles || {}) },
		webhooks: parsed.webhooks || {},
		shop: {
			items: Array.isArray(parsed.shop?.items) ? parsed.shop.items : [],
			orders: Array.isArray(parsed.shop?.orders) ? parsed.shop.orders : [],
			raffles: Array.isArray(parsed.shop?.raffles) ? parsed.shop.raffles : [],
			ledger: Array.isArray(parsed.shop?.ledger) ? parsed.shop.ledger : [],
		},
		gameReports: Array.isArray(parsed.gameReports) ? parsed.gameReports : [],
		themes: Array.isArray(parsed.themes) ? parsed.themes : [],
		config: {
			...defaultConfig(),
			...(parsed.config || {}),
			bellSchedule: parsed.config?.bellSchedule && Array.isArray(parsed.config.bellSchedule.periods)
				? parsed.config.bellSchedule
				: defaultBellSchedule(),
		},
	};
}

function defaultBellSchedule() {
	return {
		enabled: true,
		name: "Standard Schedule",
		periods: [
			{ id: "p1", label: "Period 1", start: "09:00", end: "09:54" },
			{ id: "p2", label: "Period 2", start: "09:55", end: "10:47" },
			{ id: "p3", label: "Period 3", start: "10:48", end: "12:45" },
			{ id: "p4", label: "Period 4", start: "12:46", end: "13:38" },
			{ id: "p5", label: "Period 5", start: "13:39", end: "14:31" },
			{ id: "p6", label: "Period 6", start: "14:32", end: "15:24" },
			{ id: "p7", label: "Period 7", start: "15:25", end: "16:15" },
		],
	};
}

function defaultConfig() {
	return { signupMode: "open", invites: [], maintenance: false, maintenanceUntil: null, announcement: "", limits: { loginPer15Min: 30 }, bellSchedule: defaultBellSchedule() };
}

const store = await openStore(process.env.DATABASE_URL);
let db = normalize(await store.load());

// First start on Postgres: bring in the old db.json, if there is one.
if (store.empty && fs.existsSync(LEGACY_FILE)) {
	db = normalize(JSON.parse(fs.readFileSync(LEGACY_FILE, "utf8")));
	await store.save(db);
	await store.flush();
	fs.renameSync(LEGACY_FILE, LEGACY_FILE + ".migrated");
	console.log("Imported db.json into PostgreSQL. The file is kept as db.json.migrated.");
}

// One-time cleanup: permanently delete all NitroMath seeded apps (idempotent; runs on every start).
{
	const NITROMATH_SUBMITTER = "nitromath-seed";
	const apps = Object.entries(db.store.apps || {}).filter(([, a]) => a.submittedBy === NITROMATH_SUBMITTER);
	if (apps.length > 0) {
		for (const [id] of apps) {
			for (const key of Object.keys(db.store.packages || {}).filter((k) => k.startsWith(id + "@"))) {
				delete db.store.packages[key];
			}
			delete db.store.apps[id];
		}
		await store.save(db);
		await store.flush();
		console.log(`App store: permanently deleted ${apps.length} NitroMath seeded apps.`);
	}
}

// Global chat. It receives the database and helpers it needs from here.
const chat = createChat({
	getDb: () => db,
	saveDb,
	sessionFor,
	isModerator: (name) => isAdminAccount(name) || db.users[name]?.role === "mod",
	isAdminAccount,
	audit,
	rateLimited,
	sendJson,
	dataDir: DATA_DIR,
	dmMember: () => false,
});

const webhooks = createWebhooks({ getDb: () => db, saveDb });

// The AI friend: chat, photos, customization, safety checks and admin flags.
const ai = createAi({ getDb: () => db, saveDb, sessionFor, isAdminAccount, rateLimited, sendJson, audit });
const aiService = createAiService({
	getDb: () => db,
	saveDb,
	onLog: (entry) => {
		const isCrisis = entry.status === "crisis";
		const isBlocked = entry.status === "blocked" || isCrisis;
		const color = isCrisis ? 0xdc2626 : isBlocked ? 0xf59e0b : entry.status === "error" ? 0xef4444 : 0xec4899;
		const title = isCrisis
			? "CRISIS / Self-Harm Alert"
			: isBlocked
				? "AI Safety Block"
				: entry.status === "error"
					? "AI Upstream Error"
					: "AI Chat";
		webhooks.dispatch("ai-logs", {
			title,
			color,
			timestamp: entry.at,
			fields: [
				{ name: "User", value: entry.user || "unknown", inline: true },
				{ name: "Model", value: entry.modelLabel || entry.model || "n/a", inline: true },
				{ name: "Category", value: entry.category || entry.status, inline: true },
				{ name: "IP", value: entry.ip || "n/a", inline: true },
				{ name: "Time", value: discordTimestamp(entry.at), inline: true },
				{ name: "Prompt", value: entry.promptExcerpt || "(empty)", inline: false },
				{ name: "Response / Action", value: entry.replyExcerpt || "-", inline: false },
			],
		});
	},
});

function extractChatImageDataUrls(v2, attachmentIds) {
	if (!v2 || !Array.isArray(attachmentIds) || attachmentIds.length === 0) return [];
	const out = [];
	for (const fid of attachmentIds.slice(0, 3)) {
		const f = (v2.files || []).find((x) => x.id === fid);
		if (!f || !f.data || typeof f.mime !== "string") continue;
		if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(f.mime)) continue;
		if (f.data.length > 2 * 1024 * 1024) continue;
		out.push(`data:${f.mime};base64,${f.data}`);
	}
	return out;
}

function openStaffChatForUser(targetUsername, { admin = "AI Moderator", reason = "Staff Support", message = "", aiHandled = true } = {}) {
	const target = typeof targetUsername === "string" ? targetUsername.trim().toLowerCase() : "";
	if (!target || !db.users[target]) return null;
	db.supportChats ||= [];
	const now = Date.now();
	let chat = db.supportChats.find((c) => c.user === target && c.status !== "closed");
	const initialText = message || `Staff opened a chat with you. Reason: ${reason}`;
	const msg = {
		id: crypto.randomBytes(6).toString("hex"),
		sender: admin,
		senderRole: "admin",
		text: initialText,
		at: now,
	};
	if (!chat) {
		chat = {
			id: "schat_" + crypto.randomBytes(6).toString("hex"),
			user: target,
			admin,
			reason: reason || "Staff Support",
			status: "open",
			aiHandled: Boolean(aiHandled),
			escalatedToHuman: false,
			createdAt: now,
			updatedAt: now,
			openRequestedForUser: true,
			unreadForUser: 1,
			unreadForAdmin: 0,
			messages: [msg],
		};
		db.supportChats.unshift(chat);
	} else {
		chat.admin = admin;
		if (reason) chat.reason = reason;
		if (!aiHandled) chat.aiHandled = false;
		chat.updatedAt = now;
		chat.openRequestedForUser = true;
		chat.unreadForUser = Number(chat.unreadForUser || 0) + 1;
		chat.messages.push(msg);
	}
	saveDb();
	return chat;
}

const aiModerator = createAiModerator({
	getDb: () => db,
	saveDb,
	aiService,
	setBanned: (admin, target, banned, reason) => osContext.setBanned(admin, target, banned, reason),
	openStaffChat: (target, opts) => openStaffChatForUser(target, opts),
	onModAction: (entry) => {
		const act = String(entry.action || entry.verdict || "review").toUpperCase();
		const color = act === "BAN" || act === "DENY" ? 0xdc2626 : act === "MUTE" || act === "ESCALATE" ? 0xf97316 : act === "APPROVE" ? 0x22c55e : 0xf59e0b;
		const title = entry.type === "report"
			? `AI Report Review: ${act}`
			: entry.type === "appeal"
				? `AI Ban Appeal Review: ${act}`
				: `AI Mod: ${act}`;
		const fields = [
			{ name: "Moderator", value: "Safety GPT OSS 20B", inline: true },
			{ name: "User", value: entry.user || entry.reportedUser || "unknown", inline: true },
			{ name: "Decision / Action", value: act + (entry.muteMinutes ? ` (${entry.muteMinutes}m)` : ""), inline: true },
			{ name: "Confidence", value: entry.confidence !== undefined ? `${entry.confidence}%` : "n/a", inline: true },
			{ name: "Category", value: entry.category || "-", inline: true },
			{ name: "Legal / Rule Section", value: entry.legalSection || "-", inline: true },
			{ name: "Time", value: discordTimestamp(entry.at || Date.now()), inline: true },
			{ name: "AI Reasoning", value: entry.reasoning || entry.reason || "-", inline: false },
		];
		if (entry.thinking) {
			fields.push({ name: "AI Thinking / Analysis", value: entry.thinking, inline: false });
		}
		if (entry.excerpt) {
			fields.push({ name: "Message / Context", value: entry.excerpt, inline: false });
		}
		webhooks.dispatch("mod-logs", { title, color, timestamp: entry.at || Date.now(), fields });
		webhooks.dispatch("ai-logs", { title, color, timestamp: entry.at || Date.now(), fields });
		webhooks.dispatch("ai-mod-logs", { title, color, timestamp: entry.at || Date.now(), fields });
	},
});
const shop = createShop({ getDb: () => db, saveDb });
const multiplayer = createMultiplayer({ getDb: () => db, saveDb, sessionFor, sendJson, rateLimited, webhooks });

// Shared context for the OS services (files, store, forum, admin tools and terminal).
const osContext = {
	getDb: () => db,
	saveDb,
	sessionFor,
	isAdminAccount,
	isModerator: (name) => isAdminAccount(name) || db.users[name]?.role === "mod",
	accessOf,
	rateLimited,
	sendJson,
	audit,
	webhooks,
	dataDir: DATA_DIR,
	// Account actions for the admin app. Each one is written to the access log by adminTools.js.
	resetPassword: (name) => {
		const temporary = randomPassword();
		db.users[name].password = hashPassword(temporary);
		db.users[name].mustChangePassword = true;
		return temporary;
	},
	deleteAccount: (name) => deleteUserData(name),
	purgeChat: (by) => chat.purge(by, "by an administrator"),
	flushStore: () => store.flush(),
	disconnectUser: (name) => disconnectUserSockets(name),
	muteUser: (name, durationMs) => {
		const target = String(name || "").trim().toLowerCase();
		const user = db.users[target];
		if (!user || isAdminAccount(target)) return false;
		const ms = Number.isFinite(durationMs) && durationMs > 0 ? Math.min(durationMs, 30 * 24 * 60 * 60 * 1000) : 0;
		user.chatMutedUntil = ms > 0 ? Date.now() + ms : 0;
		if (db.chatV2?.mutes) {
			if (ms > 0) db.chatV2.mutes[target] = { until: Date.now() + ms, reason: "Muted by moderator", by: "mod", at: Date.now() };
			else delete db.chatV2.mutes[target];
		}
		return true;
	},
	// Bans or unbans an account. A ban ends the account's sessions and blocks sign-in.
	// Written to the access log and sent to the user as a notice.
	setBanned: (admin, target, banned, reason) => {
		const user = db.users[target];
		if (!user) return false;
		user.banned = banned;
		user.banReason = banned ? String(reason || "") : "";
		user.bannedAt = banned ? Date.now() : null;
		user.bannedBy = banned ? String(admin || "") : "";
		if (banned) {
			for (const [key, s] of Object.entries(db.sessions)) if (s.email === target) delete db.sessions[key];
			disconnectUserSockets(target);
		}
		db.adminOs ??= {};
		db.adminOs.accessLog ??= [];
		db.adminOs.accessLog.unshift({ id: crypto.randomBytes(8).toString("hex"), admin, target, action: banned ? "ban" : "unban", reason, at: Date.now() });
		if (db.adminOs.accessLog.length > 20000) db.adminOs.accessLog.length = 20000;
		user.notices ??= [];
		user.notices.unshift({
			id: crypto.randomBytes(8).toString("hex"),
			from: "admin",
			text: "An administrator " + (banned ? "banned" : "unbanned") + " your account. Reason: " + reason,
			at: Date.now(),
		});
		if (user.notices.length > 100) user.notices.length = 100;
		saveDb();
		const now = Date.now();
		webhooks.dispatch("mod-logs", {
			title: `Account ${banned ? "Banned" : "Unbanned"}`,
			fields: [
				{ name: "Admin", value: admin, inline: true },
				{ name: "Target", value: target, inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
				{ name: "Reason", value: reason || "-", inline: false },
			],
			timestamp: now,
		});
		return true;
	},
};
const files = createFiles(osContext);
const storeApi = createStore(osContext);
const forum = createForum(osContext);
const adminTerminal = createAdminTerminal(osContext);
const adminTools = createAdminTools(osContext);

const chatV2 = createChatV2({
	getDb: () => db,
	saveDb,
	sessionFor,
	isAdminAccount,
	isModerator: (name) => isAdminAccount(name) || db.users[name]?.role === "mod",
	sendJson,
	rateLimited,
	audit,
	webhooks,
	clientIp,
});

// Track connected /ws/chat sockets per user for targeted live alerts, session kicks, group DMs, and relays.
const chatV2SocketsByUser = new Map();
const gameLobbyRooms = new Map();
const chatV2SlowModeLastSent = new Map();

function sendWsJson(ws, payload) {
	if (ws && ws.readyState === 1) {
		try { ws.send(JSON.stringify(payload)); } catch {}
	}
}

function broadcastChatV2(payload, targetUserId = null) {
	if (targetUserId) {
		const set = chatV2SocketsByUser.get(String(targetUserId).toLowerCase());
		if (!set) return 0;
		let sent = 0;
		for (const ws of set) {
			if (ws.readyState === 1) {
				sendWsJson(ws, payload);
				sent++;
			}
		}
		return sent;
	}
	let sent = 0;
	for (const set of chatV2SocketsByUser.values()) {
		for (const ws of set) {
			if (ws.readyState === 1) {
				sendWsJson(ws, payload);
				sent++;
			}
		}
	}
	return sent;
}

function broadcastChatV2Users(payload, userIds) {
	const seen = new Set();
	for (const uid of userIds || []) {
		const key = String(uid || "").toLowerCase();
		if (!key || seen.has(key)) continue;
		seen.add(key);
		broadcastChatV2(payload, key);
	}
}

chatV2.wss.on("connection", (ws, req) => {
	const session = sessionFor(req);
	if (!session || session.status === "pending") return;
	const userId = session.email;
	let set = chatV2SocketsByUser.get(userId);
	if (!set) {
		set = new Set();
		chatV2SocketsByUser.set(userId, set);
	}
	set.add(ws);

	const cleanup = () => {
		const s = chatV2SocketsByUser.get(userId);
		if (s) {
			s.delete(ws);
			if (s.size === 0) chatV2SocketsByUser.delete(userId);
		}
		for (const members of gameLobbyRooms.values()) members.delete(userId);
	};
	ws.on("close", cleanup);
	ws.on("error", cleanup);

	ws.on("message", (raw) => {
		let msg;
		try { msg = JSON.parse(String(raw)); } catch { return; }
		if (!msg || typeof msg !== "object") return;

		if (msg.type === "airdrop_offer" || msg.type === "airdrop_response") {
			const toUserId = typeof msg.toUserId === "string" ? msg.toUserId.trim().toLowerCase() : "";
			if (!toUserId) return;
			const u = db.users[userId];
			const fromUser = msg.fromUser && typeof msg.fromUser === "object"
				? msg.fromUser
				: { username: userId, displayName: u?.displayName || userId, avatar: u?.avatar || "" };
			broadcastChatV2({
				type: msg.type,
				toUserId,
				fromUser,
				fromUserId: userId,
				item: msg.item ?? null,
				accepted: msg.accepted !== undefined ? Boolean(msg.accepted) : undefined,
				ts: Date.now(),
			}, toUserId);
			return;
		}

		if (msg.type === "game_lobby_event") {
			const lobbyId = typeof msg.lobbyId === "string" ? msg.lobbyId.trim().slice(0, 64) : "";
			const gameType = typeof msg.gameType === "string" ? msg.gameType.trim().slice(0, 40) : "";
			const action = typeof msg.action === "string" ? msg.action.trim().slice(0, 40) : "";
			if (!lobbyId || !action) return;
			let room = gameLobbyRooms.get(lobbyId);
			if (!room) {
				room = new Set();
				gameLobbyRooms.set(lobbyId, room);
			}
			if (action === "leave") room.delete(userId);
			else room.add(userId);
			const out = {
				type: "game_lobby_event",
				lobbyId,
				gameType,
				action,
				payload: msg.payload ?? null,
				fromUserId: userId,
				ts: Date.now(),
			};
			if ((action === "move" || action === "draw") && room.size > 0) {
				broadcastChatV2Users(out, [...room]);
			} else {
				broadcastChatV2(out);
			}
			return;
		}

		if (msg.type === "voice_room_event") {
			const roomId = typeof msg.roomId === "string" ? msg.roomId.trim().slice(0, 64) : "";
			const event = typeof msg.event === "string"
				? msg.event.trim().slice(0, 40)
				: (typeof msg.action === "string" ? msg.action.trim().slice(0, 40) : "");
			if (!["watch_together", "soundboard", "captions", "lofi_state"].includes(event)) return;
			broadcastChatV2({
				type: "voice_room_event",
				roomId,
				event,
				payload: msg.payload ?? null,
				fromUserId: userId,
				ts: Date.now(),
			});
		}
	});
});

const FLAIR_CATALOG = [
	{ id: "frame-neon", type: "frame", name: "Neon Pulse", description: "Glowing cyan-magenta avatar border.", cssClass: "flair-frame-neon", icon: "⚡", unlockHint: "Granted by admin or event" },
	{ id: "frame-gold", type: "frame", name: "Golden Laurel", description: "Warm gold metallic profile frame.", cssClass: "flair-frame-gold", icon: "👑", unlockHint: "Granted by admin or achievement" },
	{ id: "frame-cosmic", type: "frame", name: "Cosmic Nebula", description: "Deep violet starfield ring.", cssClass: "flair-frame-cosmic", icon: "🌌", unlockHint: "Granted by admin" },
	{ id: "frame-aurora", type: "frame", name: "Aurora Borealis", description: "Shifting emerald-teal rim.", cssClass: "flair-frame-aurora", icon: "✨", unlockHint: "Granted by admin" },
	{ id: "plate-rainbow", type: "nameplate", name: "Prism Gradient", description: "Animated spectrum nameplate.", cssClass: "flair-plate-rainbow", icon: "🌈", unlockHint: "Granted by admin" },
	{ id: "plate-cyber", type: "nameplate", name: "Cyber Grid", description: "Electric blue animated nameplate.", cssClass: "flair-plate-cyber", icon: "💠", unlockHint: "Granted by admin" },
	{ id: "plate-emerald", type: "nameplate", name: "Emerald Wave", description: "Soft green shimmer nameplate.", cssClass: "flair-plate-emerald", icon: "🍀", unlockHint: "Granted by admin" },
	{ id: "plate-sunset", type: "nameplate", name: "Sunset Blaze", description: "Warm amber-rose animated nameplate.", cssClass: "flair-plate-sunset", icon: "🌅", unlockHint: "Granted by admin" },
	{ id: "badge-scholar", type: "badge", name: "Honor Scholar", description: "Dedicated MathLabOS learner badge.", cssClass: "flair-badge-scholar", icon: "🎓", unlockHint: "Granted by admin" },
	{ id: "badge-coder", type: "badge", name: "Code Architect", description: "Builder & terminal power user.", cssClass: "flair-badge-coder", icon: "💻", unlockHint: "Granted by admin" },
	{ id: "badge-champion", type: "badge", name: "Arcade Champion", description: "Top scorer in OS mini-games.", cssClass: "flair-badge-champion", icon: "🏆", unlockHint: "Granted by admin" },
	{ id: "badge-vip", type: "badge", name: "Verified Star", description: "Special community recognition.", cssClass: "flair-badge-vip", icon: "⭐", unlockHint: "Granted by admin" },
];

function ensureChatV2Ext() {
	db.chatV2 ||= {};
	db.chatV2.channels ||= [];
	db.chatV2.messages ||= [];
	db.chatV2.dms ||= {};
	db.chatV2.dmMessages ||= [];
	db.chatV2.readReceipts ||= {};
	db.chatV2.followedThreads ||= {};
	db.chatV2.groups ||= {};
	db.chatV2.groupMessages ||= [];
	db.chatV2.events ||= [];
	return db.chatV2;
}

function handleFlairRoutes(req, res, pathname, body) {
	const session = sessionFor(req);
	if (!session) return sendJson(res, 401, { error: "Sign in required." });
	const user = db.users[session.email];
	if (!user) return sendJson(res, 404, { error: "User not found." });
	user.ownedFlair ||= [];
	user.equippedFlair ||= { frameId: null, nameplateId: null, badgeId: null };

	if (req.method === "GET" && pathname === "/api/v2/flair") {
		return sendJson(res, 200, {
			catalog: FLAIR_CATALOG,
			ownedFlair: user.ownedFlair,
			equippedFlair: user.equippedFlair,
		});
	}

	if (req.method === "POST" && pathname === "/api/v2/flair/equip") {
		const next = { ...user.equippedFlair };
		const checks = [
			["frameId", "frame"],
			["nameplateId", "nameplate"],
			["badgeId", "badge"],
		];
		for (const [field, expectedType] of checks) {
			if (body?.[field] === undefined) continue;
			const val = body[field];
			if (val === null || val === "") {
				next[field] = null;
				continue;
			}
			const item = FLAIR_CATALOG.find((f) => f.id === val && f.type === expectedType);
			if (!item) return sendJson(res, 400, { error: `Unknown ${expectedType} flair: ${val}` });
			if (!user.ownedFlair.includes(val)) return sendJson(res, 403, { error: `You do not own ${item.name}.` });
			next[field] = val;
		}
		user.equippedFlair = next;
		saveDb();
		return sendJson(res, 200, { ok: true, equippedFlair: user.equippedFlair });
	}

	return false;
}

async function handleChatV2Extensions(req, res, pathname, body, url) {
	const sub = pathname.slice("/api/v2/chat".length);
	const session = sessionFor(req);
	if (!session) return false;
	const me = session.email;
	const isMod = isAdminAccount(me) || db.users[me]?.role === "mod";
	const v2 = ensureChatV2Ext();

	// 0b. Discord-style GIF search & SSRF-safe media proxy (Klipy primary, Tenor fallback)
	if (req.method === "GET" && sub === "/gifs/media") {
		const rawUrl = String(url?.searchParams?.get("url") || "").trim();
		let parsed;
		try { parsed = new URL(rawUrl); } catch { return sendJson(res, 400, { error: "Invalid GIF URL." }); }
		const host = parsed.hostname.toLowerCase();
		const allowed = host === "static.klipy.com" || host.endsWith(".klipy.com") || host === "media.tenor.com" || host === "media1.tenor.com" || host === "c.tenor.com" || host.endsWith(".giphy.com");
		if (parsed.protocol !== "https:" || !allowed) {
			return sendJson(res, 403, { error: "Host not allowed." });
		}
		try {
			const upstream = await fetch(parsed.toString(), {
				headers: { "User-Agent": "Mozilla/5.0 MathLabOS-GIF/1.0" },
				signal: AbortSignal.timeout(8000),
			});
			if (!upstream.ok) return sendJson(res, upstream.status, { error: "GIF fetch failed." });
			const buf = Buffer.from(await upstream.arrayBuffer());
			res.writeHead(200, {
				"Content-Type": upstream.headers.get("content-type") || "image/gif",
				"Cache-Control": "public, max-age=86400",
				"Content-Length": buf.length,
			});
			return res.end(buf);
		} catch {
			return sendJson(res, 502, { error: "Could not load GIF." });
		}
	}

	if (req.method === "GET" && sub === "/gifs") {
		const qRaw = String(url?.searchParams?.get("q") || "").trim();
		const catRaw = String(url?.searchParams?.get("category") || "trending").trim();
		const query = (qRaw || (catRaw === "all" || catRaw === "trending" ? "trending" : catRaw)).slice(0, 60);
		const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "trending";
		const klipyKey = process.env.KLIPY_API_KEY || "Q5d7dEIX4aPiOZNjvtPar9cc6sq2t3F91ek06ABBPtuKU4bT5m7A8rlsOCHhhjau";
		globalThis.__gifCache = globalThis.__gifCache || new Map();
		const cached = globalThis.__gifCache.get(`klipy-api:${slug}`);
		if (cached && Date.now() - cached.ts < 120000) {
			return sendJson(res, 200, { gifs: cached.gifs, query });
		}
		const FALLBACK_GIFS = [
			{ id: "fb-1", title: "Excited Dance", rawUrl: "https://static.klipy.com/ii/d7aec6f6f171607374b2065c836f92f4/ec/f3/OXB1QWhn.gif", previewRawUrl: "https://static.klipy.com/ii/d7aec6f6f171607374b2065c836f92f4/ec/f3/OXB1QWhn.gif" },
			{ id: "fb-2", title: "Reaction", rawUrl: "https://static.klipy.com/ii/c3a19a0b747a76e98651f2b9a3cca5ff/15/a3/E10wQjEC.webp", previewRawUrl: "https://static.klipy.com/ii/c3a19a0b747a76e98651f2b9a3cca5ff/15/a3/E10wQjEC.webp" },
			{ id: "fb-3", title: "Vibe", rawUrl: "https://static.klipy.com/ii/c44064a00e4b7451969381d90dea1769/4a/63/zRqGs2Zk.webp", previewRawUrl: "https://static.klipy.com/ii/c44064a00e4b7451969381d90dea1769/4a/63/zRqGs2Zk.webp" },
		];
		let items = [];
		try {
			const apiUrl = query === "trending"
				? `https://api.klipy.com/api/v1/${klipyKey}/gifs/trending?per_page=24&customer_id=${encodeURIComponent(me)}`
				: `https://api.klipy.com/api/v1/${klipyKey}/gifs/search?q=${encodeURIComponent(query)}&per_page=24&customer_id=${encodeURIComponent(me)}`;
			const apiRes = await fetch(apiUrl, {
				headers: { "User-Agent": "MathLabOS/1.0", Accept: "application/json" },
				signal: AbortSignal.timeout(5000),
			});
			if (apiRes.ok) {
				const json = await apiRes.json().catch(() => null);
				const list = Array.isArray(json?.data?.data) ? json.data.data : [];
				for (const item of list) {
					const fullUrl = item?.file?.md?.gif?.url || item?.file?.hd?.gif?.url || item?.file?.sm?.gif?.url;
					const previewUrl = item?.file?.sm?.gif?.url || item?.file?.sm?.webp?.url || fullUrl;
					if (fullUrl) {
						items.push({
							id: String(item.id || items.length),
							title: String(item.title || query),
							rawUrl: fullUrl,
							previewRawUrl: previewUrl,
						});
					}
				}
			}
		} catch {}
		if (items.length === 0) items = FALLBACK_GIFS;
		const gifs = items.map((it) => ({
			id: `klipy-${it.id}`,
			title: it.title,
			url: `/api/v2/chat/gifs/media?url=${encodeURIComponent(it.rawUrl)}`,
			previewUrl: `/api/v2/chat/gifs/media?url=${encodeURIComponent(it.previewRawUrl || it.rawUrl)}`,
		}));
		globalThis.__gifCache.set(`klipy-api:${slug}`, { ts: Date.now(), gifs });
		if (globalThis.__gifCache.size > 60) {
			const firstKey = globalThis.__gifCache.keys().next().value;
			globalThis.__gifCache.delete(firstKey);
		}
		return sendJson(res, 200, { gifs, query });
	}

	// 0. Anti-impersonation & anti-harassment guard on Chat v2 profile updates
	if (req.method === "PUT" && sub === "/me/profile") {
		if (typeof body?.displayName === "string" && isImpersonatingUsername(body.displayName, me)) {
			return sendJson(res, 403, { error: "That display name is reserved and cannot be used." });
		}
		if (typeof body?.status === "string") body.status = applyHardFilter(body.status).text;
		if (typeof body?.bio === "string") body.bio = applyHardFilter(body.bio).text;
		if (typeof body?.pronouns === "string") body.pronouns = applyHardFilter(body.pronouns).text;
		return false; // Let chat.js persist the sanitized profile
	}

	// 1. Channel list with slowModeSeconds & locked
	if (req.method === "GET" && sub === "/channels") {
		if (!v2.channels.length) return false;
		return sendJson(res, 200, {
			channels: v2.channels.map((ch) => ({
				...ch,
				slowModeSeconds: ch.slowModeSeconds ?? ch.slowmodeSeconds ?? 0,
				slowmodeSeconds: ch.slowModeSeconds ?? ch.slowmodeSeconds ?? 0,
				locked: Boolean(ch.locked),
			})),
		});
	}

	// 2. PATCH /api/v2/chat/channels/:id/settings (mod/admin)
	const chSettingsMatch = sub.match(/^\/channels\/([^/]+)\/settings$/);
	if (req.method === "PATCH" && chSettingsMatch) {
		if (!isMod) return sendJson(res, 403, { error: "Moderators or admins only." });
		const chId = safeDecode(chSettingsMatch[1]) || chSettingsMatch[1];
		const ch = v2.channels.find((c) => c.id === chId);
		if (!ch) return sendJson(res, 404, { error: "Channel not found." });

		if (body?.slowModeSeconds !== undefined) {
			const s = Number(body.slowModeSeconds);
			if (![0, 5, 30, 300].includes(s)) {
				return sendJson(res, 400, { error: "slowModeSeconds must be 0, 5, 30, or 300." });
			}
			ch.slowModeSeconds = s;
			ch.slowmodeSeconds = s;
		}
		if (body?.locked !== undefined) {
			if (typeof body.locked !== "boolean") {
				return sendJson(res, 400, { error: "locked must be a boolean." });
			}
			ch.locked = body.locked;
		}
		saveDb();
		audit(me, "chatv2-channel-settings", `${ch.id}: slow=${ch.slowModeSeconds ?? 0}s, locked=${Boolean(ch.locked)}`);
		const payloadCh = {
			...ch,
			slowModeSeconds: ch.slowModeSeconds ?? ch.slowmodeSeconds ?? 0,
			slowmodeSeconds: ch.slowModeSeconds ?? ch.slowmodeSeconds ?? 0,
			locked: Boolean(ch.locked),
		};
		broadcastChatV2({ type: "channel_updated", channel: payloadCh });
		return sendJson(res, 200, { ok: true, channel: payloadCh });
	}

	// 3. Enforce locked & slowModeSeconds on POST /api/v2/chat/channels/:id/messages
	const chMsgMatch = sub.match(/^\/channels\/([^/]+)\/messages$/);
	if (req.method === "POST" && chMsgMatch) {
		const chId = safeDecode(chMsgMatch[1]) || chMsgMatch[1];
		const ch = v2.channels.find((c) => c.id === chId);
		if (ch && !isMod) {
			if (ch.locked) {
				return sendJson(res, 403, { error: "This channel is locked." });
			}
			const slowSec = Number(ch.slowModeSeconds ?? ch.slowmodeSeconds ?? 0);
			if (slowSec > 0) {
				const key = `${ch.id}:${me}`;
				const lastSent = chatV2SlowModeLastSent.get(key) || 0;
				const elapsedMs = Date.now() - lastSent;
				if (lastSent > 0 && elapsedMs < slowSec * 1000) {
					const retryAfter = Math.ceil((slowSec * 1000 - elapsedMs) / 1000);
					return sendJson(res, 429, { error: `Slow mode active. Wait ${retryAfter}s.`, retryAfter });
				}
			}
		}
		const handled = await chatV2.handle(req, res, pathname, body);
		if (handled !== false && ch && res.statusCode >= 200 && res.statusCode < 300) {
			const slowSec = Number(ch.slowModeSeconds ?? ch.slowmodeSeconds ?? 0);
			if (slowSec > 0 && !isMod) chatV2SlowModeLastSent.set(`${ch.id}:${me}`, Date.now());
			const msgText = typeof body?.text === "string" ? body.text.trim() : "";
			const recent = (v2.messages || []).filter((m) => m.channelId === chId && m.author === me && !m.deleted);
			const lastMsg = recent[recent.length - 1];
			const imageDataUrls = extractChatImageDataUrls(v2, lastMsg?.attachments || body?.attachments);
			if ((msgText || imageDataUrls.length > 0) && (!isMod || containsInstaBanCodeword(msgText))) {
				aiModerator.moderateChatMessage({
					username: me,
					text: msgText,
					channelId: chId,
					messageId: lastMsg?.id || "",
					isStaff: isMod,
					imageDataUrls,
					onDeleteMessage: (msgId) => {
						if (!msgId) return;
						const targetMsg = (v2.messages || []).find((m) => m.id === msgId);
						if (targetMsg) {
							targetMsg.deleted = true;
							targetMsg.deletedBy = "AI Moderator";
							targetMsg.deletedByMod = true;
							broadcastChatV2Channel(chId, { type: "delete", message: { id: msgId, channelId: chId, deleted: true, deletedByMod: true } });
						}
					},
				}).catch(() => {});
			}
		}
		return handled;
	}

	// 4. Thread Bookmarks & Followed Threads
	if (req.method === "GET" && sub === "/followed-threads") {
		return sendJson(res, 200, { threads: v2.followedThreads[me] || [] });
	}
	if (req.method === "POST" && sub === "/followed-threads") {
		const messageId = typeof body?.messageId === "string" ? body.messageId.trim() : "";
		const channelId = typeof body?.channelId === "string" ? body.channelId.trim() : "";
		if (!messageId || !channelId) return sendJson(res, 400, { error: "messageId and channelId are required." });
		v2.followedThreads[me] ||= [];
		if (!v2.followedThreads[me].some((t) => t.messageId === messageId)) {
			v2.followedThreads[me].push({ messageId, channelId, followedAt: Date.now() });
			saveDb();
		}
		return sendJson(res, 201, { ok: true, threads: v2.followedThreads[me] });
	}
	const followDelMatch = sub.match(/^\/followed-threads\/([^/]+)$/);
	if (req.method === "DELETE" && followDelMatch) {
		const messageId = safeDecode(followDelMatch[1]) || followDelMatch[1];
		v2.followedThreads[me] = (v2.followedThreads[me] || []).filter((t) => t.messageId !== messageId);
		saveDb();
		return sendJson(res, 200, { ok: true, threads: v2.followedThreads[me] });
	}

	// 5. Group DMs
	if (req.method === "GET" && sub === "/groups") {
		const groups = Object.values(v2.groups)
			.filter((g) => Array.isArray(g.members) && g.members.includes(me))
			.sort((a, b) => (b.lastMessageAt || b.createdAt || 0) - (a.lastMessageAt || a.createdAt || 0));
		return sendJson(res, 200, { groups });
	}
	if (req.method === "POST" && sub === "/groups") {
		const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
		if (!name) return sendJson(res, 400, { error: "Group name is required." });
		const rawMembers = Array.isArray(body?.memberIds) ? body.memberIds : [];
		const memberSet = new Set([me]);
		for (const m of rawMembers) {
			const u = String(m || "").trim().toLowerCase();
			if (u && db.users[u]) memberSet.add(u);
		}
		const members = [...memberSet];
		if (members.length < 2) return sendJson(res, 400, { error: "At least 2 valid members are required." });
		if (members.length > 25) return sendJson(res, 400, { error: "Maximum 25 members per group." });
		const icon = typeof body?.icon === "string" ? body.icon.trim().slice(0, 16) : "";
		const id = "grp_" + crypto.randomBytes(6).toString("hex");
		const now = Date.now();
		const group = { id, name, icon, members, createdBy: me, createdAt: now, lastMessageAt: now };
		v2.groups[id] = group;
		saveDb();
		broadcastChatV2Users({ type: "group_created", group }, members);
		return sendJson(res, 201, { group });
	}
	const grpMsgMatch = sub.match(/^\/groups\/([^/]+)\/messages$/);
	if (grpMsgMatch) {
		const grpId = safeDecode(grpMsgMatch[1]) || grpMsgMatch[1];
		const group = v2.groups[grpId];
		if (!group) return sendJson(res, 404, { error: "Group not found." });
		if (!group.members.includes(me)) return sendJson(res, 403, { error: "Not a member of this group." });

		if (req.method === "GET") {
			const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 100));
			const messages = v2.groupMessages
				.filter((m) => m.groupId === grpId && !m.deleted)
				.slice(-limit);
			return sendJson(res, 200, { messages });
		}
		if (req.method === "POST") {
			const text = typeof body?.text === "string" ? body.text.trim() : "";
			const attachments = Array.isArray(body?.attachments) ? body.attachments.slice(0, 5) : [];
			if (!text && attachments.length === 0) return sendJson(res, 400, { error: "Message text or attachment required." });
			if (text.length > 2000) return sendJson(res, 400, { error: "Message too long (max 2000 characters)." });
			const now = Date.now();
			const msg = {
				id: "gmsg_" + crypto.randomBytes(8).toString("hex"),
				groupId: grpId,
				author: me,
				text,
				attachments,
				createdAt: now,
			};
			v2.groupMessages.push(msg);
			group.lastMessageAt = now;
			saveDb();
			const senderUser = db.users[me];
			const senderDisplay = senderUser?.chatV2DisplayName || senderUser?.displayName || "";
			const senderLabel = senderDisplay && senderDisplay !== me ? `${me} (${senderDisplay})` : me;
			const hasMention = /(?:^|\s)@([A-Za-z0-9_]{2,20}|everyone|here)\b/i.test(text);
			const bodyPreview = [
				text,
				attachments.length > 0 ? `[${attachments.length} attachment(s)]` : "",
				text && /\b(tenor\.com|giphy\.com|\.gif)\b/i.test(text) ? "[GIF]" : "",
			].filter(Boolean).join(" ") || "(empty)";
			webhooks.dispatch("chat-logs", {
				title: "Chat v2: Group DM Sent",
				fields: [
					{ name: "Sender", value: senderLabel, inline: true },
					{ name: "Target", value: `Group: ${group.name || grpId}`, inline: true },
					{ name: "IP", value: clientIp(req), inline: true },
					{ name: "isReply", value: "No", inline: true },
					{ name: "hasMention", value: hasMention ? "Yes" : "No", inline: true },
					{ name: "Time", value: discordTimestamp(now), inline: true },
					{ name: "Message", value: bodyPreview, inline: false },
				],
				timestamp: now,
			});
			if (text && (!isMod || containsInstaBanCodeword(text))) {
				aiModerator.moderateChatMessage({
					username: me,
					text,
					channelId: grpId,
					spaceType: "group",
					messageId: msg.id,
					isStaff: isMod,
					onDeleteMessage: (msgId) => {
						const target = v2.groupMessages.find((m) => m.id === msgId);
						if (target) {
							target.deleted = true;
							target.deletedBy = "AI Moderator";
							saveDb();
						}
					},
				}).catch(() => {});
			}
			broadcastChatV2Users({ type: "group_message", groupId: grpId, message: msg }, group.members);
			return sendJson(res, 201, { message: msg });
		}
	}
	const grpMembersMatch = sub.match(/^\/groups\/([^/]+)\/members$/);
	if (req.method === "POST" && grpMembersMatch) {
		const grpId = safeDecode(grpMembersMatch[1]) || grpMembersMatch[1];
		const group = v2.groups[grpId];
		if (!group) return sendJson(res, 404, { error: "Group not found." });
		if (!group.members.includes(me)) return sendJson(res, 403, { error: "Not a member of this group." });
		const toAdd = Array.isArray(body?.memberIds) ? body.memberIds : (body?.userId ? [body.userId] : []);
		for (const rawU of toAdd) {
			const u = String(rawU || "").trim().toLowerCase();
			if (u && db.users[u] && !group.members.includes(u) && group.members.length < 25) {
				group.members.push(u);
			}
		}
		saveDb();
		broadcastChatV2Users({ type: "group_updated", group }, group.members);
		return sendJson(res, 200, { group });
	}

	// 6. DM Read Receipts
	const dmReadMatch = sub.match(/^\/dms\/([^/]+)\/read$/);
	if (req.method === "POST" && dmReadMatch) {
		const rawId = safeDecode(dmReadMatch[1]) || dmReadMatch[1];
		let dm = v2.dms[rawId];
		if (!dm) {
			const key = [me, rawId.toLowerCase()].sort().join(":");
			dm = v2.dms[key];
		}
		if (!dm) return sendJson(res, 404, { error: "DM conversation not found." });
		if (!dm.members.includes(me)) return sendJson(res, 403, { error: "Not a participant in this DM." });
		const now = Date.now();
		const lastReadMsgId = typeof body?.lastReadMsgId === "string" ? body.lastReadMsgId : null;
		v2.readReceipts[dm.id] ||= {};
		v2.readReceipts[dm.id][me] = now;
		if (lastReadMsgId) v2.readReceipts[dm.id][`${me}:msgId`] = lastReadMsgId;
		saveDb();
		broadcastChatV2Users({
			type: "dm_read",
			dmId: dm.id,
			userId: me,
			lastReadAt: now,
			lastReadMsgId,
		}, dm.members);
		return sendJson(res, 200, { ok: true, dmId: dm.id, lastReadAt: now, lastReadMsgId });
	}

	// 7. Server Events & RSVP
	if (req.method === "GET" && sub === "/events") {
		const events = [...v2.events].sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0));
		return sendJson(res, 200, { events });
	}
	if (req.method === "POST" && sub === "/events") {
		const title = typeof body?.title === "string" ? body.title.trim().slice(0, 120) : "";
		if (!title) return sendJson(res, 400, { error: "Event title is required." });
		const description = typeof body?.description === "string" ? body.description.trim().slice(0, 1000) : "";
		const startsAtRaw = body?.startsAt;
		const startsAt = typeof startsAtRaw === "number" ? startsAtRaw : Date.parse(String(startsAtRaw || ""));
		if (!Number.isFinite(startsAt) || startsAt <= 0) return sendJson(res, 400, { error: "Valid startsAt timestamp is required." });
		const channelId = typeof body?.channelId === "string" && body.channelId.trim() ? body.channelId.trim() : null;
		const event = {
			id: "evt_" + crypto.randomBytes(6).toString("hex"),
			title,
			description,
			startsAt: Math.round(startsAt),
			channelId,
			createdBy: me,
			createdAt: Date.now(),
			interestedUserIds: [me],
		};
		v2.events.push(event);
		saveDb();
		broadcastChatV2({ type: "event_created", event });
		return sendJson(res, 201, { event });
	}
	const evtRsvpMatch = sub.match(/^\/events\/([^/]+)\/rsvp$/);
	if (req.method === "POST" && evtRsvpMatch) {
		const evtId = safeDecode(evtRsvpMatch[1]) || evtRsvpMatch[1];
		const event = v2.events.find((e) => e.id === evtId);
		if (!event) return sendJson(res, 404, { error: "Event not found." });
		event.interestedUserIds ||= [];
		const idx = event.interestedUserIds.indexOf(me);
		if (idx >= 0) event.interestedUserIds.splice(idx, 1);
		else event.interestedUserIds.push(me);
		saveDb();
		broadcastChatV2({ type: "event_updated", event });
		return sendJson(res, 200, { event, interested: event.interestedUserIds.includes(me) });
	}
	const evtDelMatch = sub.match(/^\/events\/([^/]+)$/);
	if (req.method === "DELETE" && evtDelMatch) {
		const evtId = safeDecode(evtDelMatch[1]) || evtDelMatch[1];
		const idx = v2.events.findIndex((e) => e.id === evtId);
		if (idx < 0) return sendJson(res, 404, { error: "Event not found." });
		const event = v2.events[idx];
		if (event.createdBy !== me && !isMod) return sendJson(res, 403, { error: "Only the creator or a moderator can delete this event." });
		v2.events.splice(idx, 1);
		saveDb();
		broadcastChatV2({ type: "event_deleted", eventId: evtId });
		return sendJson(res, 200, { ok: true });
	}

	return false;
}

function handleFilesTrashExtensions(req, res, pathname) {
	const session = sessionFor(req);
	if (!session) return false;
	const me = session.email;
	db.files ||= { items: {}, versions: {}, links: {} };
	db.files.items ||= {};
	db.files.versions ||= {};
	db.files.links ||= {};

	// GET /api/files (flat listing of non-trashed items accessible to user)
	if (req.method === "GET" && pathname === "/api/files") {
		const items = Object.values(db.files.items).filter(
			(item) => item.trashedAt == null && (item.owner === me || (item.sharedWith || []).includes(me))
		);
		return sendJson(res, 200, { items });
	}

	// POST /api/files/trash/:id (soft-delete sets trashedAt)
	const trashPostMatch = pathname.match(/^\/api\/files\/trash\/([^/]+)$/);
	if (req.method === "POST" && trashPostMatch) {
		const id = safeDecode(trashPostMatch[1]) || trashPostMatch[1];
		const item = db.files.items[id];
		if (!item) return sendJson(res, 404, { error: "Item not found." });
		if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can trash this item." });
		item.trashedAt = Date.now();
		saveDb();
		return sendJson(res, 200, { ok: true, item });
	}

	// POST /api/files/restore/:id (restore from trash)
	const restoreMatch = pathname.match(/^\/api\/files\/restore\/([^/]+)$/);
	if (req.method === "POST" && restoreMatch) {
		const id = safeDecode(restoreMatch[1]) || restoreMatch[1];
		const item = db.files.items[id];
		if (!item) return sendJson(res, 404, { error: "Item not found." });
		if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can restore this item." });
		item.trashedAt = null;
		saveDb();
		return sendJson(res, 200, { ok: true, item });
	}

	// DELETE /api/files/trash/:id (permanent delete)
	if (req.method === "DELETE" && trashPostMatch) {
		const id = safeDecode(trashPostMatch[1]) || trashPostMatch[1];
		const item = db.files.items[id];
		if (!item) return sendJson(res, 404, { error: "Item not found." });
		if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can delete this item." });
		delete db.files.items[id];
		const vers = db.files.versions[id] || [];
		for (const v of vers) {
			try { fs.unlinkSync(path.join(DATA_DIR, "os-files", "versions", `${id}-${v.n}`)); } catch {}
		}
		delete db.files.versions[id];
		for (const [token, link] of Object.entries(db.files.links)) {
			if (link.itemId === id) delete db.files.links[token];
		}
		try { fs.unlinkSync(path.join(DATA_DIR, "os-files", id)); } catch {}
		saveDb();
		return sendJson(res, 200, { ok: true });
	}

	return false;
}

// Writes what changed to PostgreSQL. Callers don't wait for it; failures are logged and retried on the next save.
function saveDb() {
	return store.save(db);
}

// ---------- achievements, auto-backups, and proxy stats ----------

const GAME_NAMES = new Set(["snake", "2048", "minesweeper", "typing", "flappy", "breakout", "reaction", "memory", "asteroids", "aim", "whack", "simon"]);

function awardAchievement(user, badge) {
	if (!user) return false;
	user.achievements ||= [];
	if (user.achievements.includes(badge)) return false;
	user.achievements.push(badge);
	return true;
}

function backupSummaryFor(database) {
	const usersList = Object.values(database?.users || {});
	const users = usersList.length;
	const legacy = usersList.filter((u) => (u.accountVersion || 1) < 2).length;
	const apps = Object.keys(database?.store?.apps || {}).length;
	const messages = (database?.chatV2?.messages || []).filter((m) => !m.deleted).length
		+ (database?.chat?.messages || []).length;
	return { users, legacy, apps, messages };
}

function createAutoBackupSnapshot(by = "system") {
	const { sessions: _sessions, autoBackups: _autoBackups, ...rest } = db;
	const snapshot = JSON.parse(JSON.stringify(rest));
	const entry = {
		id: crypto.randomBytes(8).toString("hex"),
		at: Date.now(),
		by,
		summary: backupSummaryFor(db),
		snapshot,
	};
	db.autoBackups ||= [];
	db.autoBackups.unshift(entry);
	if (db.autoBackups.length > 7) db.autoBackups.length = 7;
	saveDb();
	return entry;
}

setInterval(() => {
	try {
		createAutoBackupSnapshot("system");
	} catch (err) {
		logError(err, "auto-backup");
	}
}, 24 * 60 * 60 * 1000).unref();

const proxyStats = {
	totalBytes: 0,
	activeStreams: 0,
	users: {},
};

function recordProxyUsage(username, bytes = 0, isNewRequest = false) {
	const now = Date.now();
	proxyStats.totalBytes += bytes;
	if (username) {
		const u = (proxyStats.users[username] ||= { bytes: 0, requests: 0, lastAt: now });
		u.bytes += bytes;
		if (isNewRequest) u.requests += 1;
		u.lastAt = now;
	}
}

function isDomainThrottled(host) {
	const list = db.proxyThrottles?.domains || [];
	const h = String(host || "").toLowerCase();
	return list.some((d) => h === d || h.endsWith("." + d));
}

function disconnectUserSockets(email) {
	try { chatV2?.disconnectUser?.(email); } catch {}
	try { chat?.disconnectUser?.(email); } catch {}
}

function safeDecode(value) {
	try {
		return decodeURIComponent(value);
	} catch {
		return null;
	}
}

function sha256(text) {
	return crypto.createHash("sha256").update(text).digest("hex");
}

function safeEqual(a, b) {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function pruneExpired() {
	const now = Date.now();
	for (const [key, session] of Object.entries(db.sessions)) {
		if (session.expires < now) delete db.sessions[key];
	}
	for (const [key, code] of Object.entries(db.codes)) {
		if (code.expires < now) delete db.codes[key];
	}
	db.signIns = db.signIns.filter((t) => now - t < 30 * 24 * 60 * 60 * 1000);
}

const NON_MOD_AUDIT_ACTIONS = new Set([
	"sign-in",
	"account-created",
	"account-recovered",
	"account-migrated",
	"username-changed",
	"password-changed",
	"account-deleted-by-user",
	"extension-deleted",
	"contact-opened",
	"blocklist-bypass",
	"store:submit",
	"store:new-version",
]);

function audit(actor, action, target = "") {
	const now = Date.now();
	db.audit.unshift({ at: now, actor, action, target });
	if (db.audit.length > 500) db.audit.length = 500;
	if (!NON_MOD_AUDIT_ACTIONS.has(action)) {
		webhooks.dispatch("mod-logs", {
			title: `Mod/Admin Action: ${action}`,
			fields: [
				{ name: "Actor", value: actor || "system", inline: true },
				{ name: "Action", value: action, inline: true },
				{ name: "Target", value: target || "-", inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
			],
			timestamp: now,
		});
	}
}

// ---------- rate limiting (in memory) ----------

const windows = new Map();
const TRUST_PROXY = process.env.TRUST_PROXY === "true" || Boolean(PUBLIC_ORIGIN);

function rateLimited(key, max, windowMs) {
	const now = Date.now();
	let entry = windows.get(key);
	if (!entry || entry.reset < now) {
		entry = { count: 0, reset: now + windowMs };
		windows.delete(key);
		windows.set(key, entry);
	}
	entry.count++;
	// Bound map size so spoofed keys cannot cause unbounded memory or O(N) scans.
	if (windows.size > 10000) {
		for (const [k, v] of windows) {
			if (v.reset < now) windows.delete(k);
		}
		while (windows.size > 10000) {
			const oldest = windows.keys().next().value;
			if (oldest === undefined) break;
			windows.delete(oldest);
		}
	}
	return entry.count > max;
}

function clientIp(req) {
	if (TRUST_PROXY) {
		const forwarded = req.headers["x-forwarded-for"];
		if (typeof forwarded === "string" && forwarded.length) {
			const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
			if (parts.length) return parts[parts.length - 1];
		}
	}
	return req.socket.remoteAddress || "unknown";
}

// ---------- email (Resend) ----------



// ---------- HTTP helpers ----------

function sendJson(res, status, body, headers = {}) {
	res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
	res.end(JSON.stringify(body));
}

function readBody(req, limit = MAX_BODY_BYTES) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > limit) {
				reject(new Error("Request body is too large."));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			if (chunks.length === 0) return resolve(null);
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				reject(new Error("Invalid JSON."));
			}
		});
		req.on("error", reject);
	});
}

function parseCookies(header) {
	const out = {};
	for (const part of (header || "").split(";")) {
		const index = part.indexOf("=");
		if (index === -1) continue;
		const k = part.slice(0, index).trim();
		const rawV = part.slice(index + 1).trim();
		const decoded = safeDecode(rawV);
		out[k] = decoded !== null ? decoded : rawV;
	}
	return out;
}

function isSuspended(email) {
	return !!db.users[email]?.suspended;
}

// Returns the signed-in session for this request, with its key, or null.
function sessionFor(req) {
	const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
	if (!token) return null;
	const key = sha256(token);
	const session = db.sessions[key];
	if (!session || session.expires < Date.now()) return null;
	const user = db.users[session.email];
	if (!user || user.suspended || user.banned) return null;
	if (Date.now() - (session.lastSeen || 0) > SESSION_TOUCH_MS) {
		session.lastSeen = Date.now();
		saveDb();
	}
	return { key, ...session, isAdmin: isAdminAccount(session.email), status: accessOf(session.email) };
}

const DEVICE_COOKIE = "sj_device";

function cookieFlags() {
	return `HttpOnly; SameSite=Strict; Path=/${SECURE_COOKIES ? "; Secure" : ""}`;
}

const BETA_COOKIE = "sj_beta";
function isBetaUnlocked(req) {
	return parseCookies(req.headers.cookie)[BETA_COOKIE] === "1";
}

// Rejects cross-site writes. Our own pages always send a matching Origin header.
function isAllowedWrite(req) {
	const origin = req.headers.origin;
	if (!origin) {
		const fetchSite = req.headers["sec-fetch-site"];
		if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
		return true;
	}
	if (ALLOWED_ORIGINS.has(origin)) return true;
	// Behind a proxy (such as Railway) PUBLIC_ORIGIN may not match the address in the browser,
	// so also accept an Origin whose host is the host this request was sent to.
	try {
		const parsed = new URL(origin);
		if (SECURE_COOKIES && parsed.protocol !== "https:") return false;
		return parsed.host === req.headers.host;
	} catch {
		return false;
	}
}


function normalizeUsername(value) {
	if (typeof value !== "string") return null;
	const name = value.trim().toLowerCase();
	return /^[a-z0-9_]{3,20}$/.test(name) ? name : null;
}

// Anti-impersonation: only the real admin account ("jordan" / ADMIN_EMAILS) may use "jordan" or lookalike/staff names.
const RESERVED_IMPERSONATION_WORDS = [
	"jordan", "jordin", "jorden", "jordyn", "jordn", "jrdn",
	"admin", "administrator", "moderator", "owner", "staff", "mathlab", "developer", "official", "support", "system",
];
const HOMOGLYPH_MAP = {
	"а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "і": "i", "у": "y", "к": "k", "т": "t", "м": "m", "н": "h",
};
function canonicalImpersonationCheck(name) {
	const raw = String(name || "")
		.normalize("NFKD")
		.replace(/[\u0300-\u036f\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
		.toLowerCase()
		.split("")
		.map((ch) => HOMOGLYPH_MAP[ch] || ch)
		.join("");
	return raw
		.replace(/0/g, "o")
		.replace(/[1!|l]/g, "i")
		.replace(/3/g, "e")
		.replace(/[4@]/g, "a")
		.replace(/[5$]/g, "s")
		.replace(/7/g, "t")
		.replace(/9/g, "g")
		.replace(/[^a-z0-9]/g, "");
}

function isImpersonatingUsername(name, accountEmail = "") {
	if (!name) return false;
	const lower = String(name).toLowerCase();
	const acctLower = String(accountEmail || lower).toLowerCase();
	if (ADMIN_EMAILS.includes(acctLower)) return false; // Real admin accounts are allowed
	const stripped = canonicalImpersonationCheck(lower);
	const collapsed = stripped.replace(/(.)\1+/g, "$1");
	for (const adm of ADMIN_EMAILS) {
		const admStripped = canonicalImpersonationCheck(adm);
		if (admStripped && (lower.includes(adm) || stripped.includes(admStripped) || collapsed.includes(admStripped))) return true;
	}
	for (const word of RESERVED_IMPERSONATION_WORDS) {
		if (lower.includes(word) || stripped.includes(word) || collapsed.includes(word)) return true;
	}
	return false;
}

function renameUserAccount(oldName, newName) {
	const user = db.users[oldName];
	if (!user || db.users[newName]) return false;
	delete db.users[oldName];
	user.email = newName;
	delete user.mustChangeUsername;
	db.users[newName] = user;

	if (db.codes?.[oldName]) {
		db.codes[newName] = db.codes[oldName];
		delete db.codes[oldName];
	}
	for (const s of Object.values(db.sessions || {})) {
		if (s.email === oldName) s.email = newName;
	}
	for (const ext of Object.values(db.extensions || {})) {
		if (ext.author === oldName) ext.author = newName;
	}
	if (db.browserState?.[oldName]) {
		db.browserState[newName] = db.browserState[oldName];
		delete db.browserState[oldName];
	}
	if (db.osSync?.[oldName]) {
		db.osSync[newName] = db.osSync[oldName];
		delete db.osSync[oldName];
	}
	if (db.adminOs?.userLimits?.[oldName]) {
		db.adminOs.userLimits[newName] = db.adminOs.userLimits[oldName];
		delete db.adminOs.userLimits[oldName];
	}
	for (const t of db.contacts || []) {
		if (t.user === oldName) t.user = newName;
		for (const m of t.messages || []) {
			if (m.author === oldName) m.author = newName;
		}
	}
	if (db.ai) {
		if (db.ai.chats?.[oldName]) { db.ai.chats[newName] = db.ai.chats[oldName]; delete db.ai.chats[oldName]; }
		if (db.ai.settings?.[oldName]) { db.ai.settings[newName] = db.ai.settings[oldName]; delete db.ai.settings[oldName]; }
		if (db.ai.usage?.[oldName]) { db.ai.usage[newName] = db.ai.usage[oldName]; delete db.ai.usage[oldName]; }
	}
	for (const item of Object.values(db.files?.items || {})) {
		if (item.owner === oldName) item.owner = newName;
		if (Array.isArray(item.sharedWith)) {
			item.sharedWith = item.sharedWith.map((u) => (u === oldName ? newName : u));
		}
	}
	for (const app of Object.values(db.store?.apps || {})) {
		if (app.submittedBy === oldName) app.submittedBy = newName;
	}
	for (const t of Object.values(db.forum?.topics || {})) {
		if (t.author === oldName) t.author = newName;
	}
	for (const p of db.forum?.posts || []) {
		if (p.author === oldName) p.author = newName;
	}
	if (db.chatV2) {
		const v2 = db.chatV2;
		for (const m of v2.messages || []) {
			if (m.author === oldName) m.author = newName;
			if (m.replyTo?.author === oldName) m.replyTo.author = newName;
			if (m.reactions) {
				for (const list of Object.values(m.reactions)) {
					const idx = list.indexOf(oldName);
					if (idx !== -1) list[idx] = newName;
				}
			}
		}
		for (const m of v2.dmMessages || []) {
			if (m.author === oldName) m.author = newName;
			if (m.replyTo?.author === oldName) m.replyTo.author = newName;
		}
		for (const f of v2.files || []) {
			if (f.ownerId === oldName) f.ownerId = newName;
		}
		if (v2.friends?.[oldName]) {
			v2.friends[newName] = v2.friends[oldName];
			delete v2.friends[oldName];
		}
		for (const list of Object.values(v2.friends || {})) {
			const idx = list.indexOf(oldName);
			if (idx !== -1) list[idx] = newName;
		}
		for (const r of v2.friendRequests || []) {
			if (r.from === oldName) r.from = newName;
			if (r.to === oldName) r.to = newName;
		}
		if (v2.mutes?.[oldName]) { v2.mutes[newName] = v2.mutes[oldName]; delete v2.mutes[oldName]; }
		if (v2.bans?.[oldName]) { v2.bans[newName] = v2.bans[oldName]; delete v2.bans[oldName]; }
	}
	return true;
}

// Passwords are stored as salted scrypt hashes, never in plain text.
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const COMMON_PASSWORDS = new Set([
	"password",
	"password1",
	"password123",
	"12345678",
	"123456789",
	"qwerty123",
	"admin123",
	"letmein1",
	"welcome1",
	"iloveyou1",
]);

function hashPassword(password) {
	const salt = crypto.randomBytes(16).toString("hex");
	const hash = crypto.scryptSync(password, salt, 64, SCRYPT_PARAMS).toString("hex");
	return { v: 2, ...SCRYPT_PARAMS, salt, hash };
}

function checkPassword(password, record) {
	if (typeof password !== "string" || !record || !record.salt || !record.hash) return false;
	const opts = record.v === 2
		? { N: Number(record.N) || 16384, r: Number(record.r) || 8, p: Number(record.p) || 1 }
		: SCRYPT_PARAMS;
	const hash = crypto.scryptSync(password, record.salt, 64, opts).toString("hex");
	return safeEqual(hash, record.hash);
}

function validatePasswordStrength(password) {
	if (typeof password !== "string" || password.length < 1 || password.length > 128) {
		return { ok: false, error: "Passwords must be 1 to 128 characters." };
	}
	return { ok: true };
}

function appendSecurityLog(user, event, detail = "", ip = "") {
	if (!user) return;
	user.securityLog ??= [];
	user.securityLog.unshift({
		id: crypto.randomBytes(6).toString("hex"),
		event,
		detail: String(detail || "").slice(0, 160),
		ip: String(ip || "").slice(0, 64),
		at: Date.now(),
	});
	if (user.securityLog.length > 30) user.securityLog.length = 30;
}

const RECOVERY_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function normalizeRecoveryCode(code) {
	return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function generateRecoveryCodes(count = 8) {
	const plaintext = [];
	const hashed = [];
	for (let i = 0; i < count; i++) {
		let raw = "";
		for (let j = 0; j < 8; j++) {
			raw += RECOVERY_CODE_ALPHABET[crypto.randomInt(0, RECOVERY_CODE_ALPHABET.length)];
		}
		const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
		plaintext.push(formatted);
		hashed.push({ hash: sha256(raw), usedAt: null });
	}
	return { plaintext, hashed };
}

function randomPassword() {
	return crypto.randomBytes(9).toString("base64url");
}

function isAdminAccount(name) {
	return db.users[name]?.role === "admin" || ADMIN_EMAILS.includes(name);
}

// Accounts are "approved" unless an admin has not yet accepted them. Admins are always approved.
// Sign-up approval has been removed: every account can use MathLabOS as soon as it is created.
function accessOf() {
	return "approved";
}

// Creates a session for this device and returns the cookie to send back.
// remember: true keeps the sign-in on this device for 30 days; false keeps it until the browser is closed.
function startSession(name, req, remember = true) {
	const token = crypto.randomBytes(32).toString("base64url");
	const now = Date.now();
	db.sessions[sha256(token)] = {
		email: name,
		createdAt: now,
		lastSeen: now,
		expires: now + SESSION_TTL_MS,
		device: describeDevice(req.headers["user-agent"]),
		ua: String(req.headers["user-agent"] || "").slice(0, 160),
		ip: clientIp(req),
	};
	const maxAge = remember ? `; Max-Age=${SESSION_TTL_MS / 1000}` : "";
	return `${SESSION_COOKIE}=${token}; ${cookieFlags()}${maxAge}`;
}

// A short, readable description of a browser, for the session list.
function describeDevice(ua = "") {
	const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
	const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
	return `${browser} on ${os}`;
}

// ---------- site icons ----------

// Icon cache: host -> { value, expires }.
const faviconCache = new Map();
const FAVICON_TTL_MS = 24 * 60 * 60 * 1000;

const ALLOWED_FAVICON_TYPES = new Set([
	"image/x-icon",
	"image/vnd.microsoft.icon",
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"image/avif",
]);

function isPrivateAddress(ip) {
	if (!ip || typeof ip !== "string") return true;
	const lower = ip.toLowerCase();
	if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.slice(7));
	return (
		/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|0\.)/.test(lower) ||
		lower === "::1" ||
		lower === "::" ||
		/^(fc|fd|fe8|fe9|fea|feb)/i.test(lower)
	);
}

async function readBoundedResponse(res, maxBytes) {
	if (!res.body) return Buffer.alloc(0);
	const reader = res.body.getReader();
	const chunks = [];
	let total = 0;
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => {});
				return null;
			}
			chunks.push(Buffer.from(value));
		}
		return Buffer.concat(chunks, total);
	} catch {
		await reader.cancel().catch(() => {});
		return null;
	}
}

async function getFavicon(host) {
	const cached = faviconCache.get(host);
	if (cached && cached.expires > Date.now()) return cached.value;

	let value = null;
	try {
		let currentUrl = new URL(`https://${host}/favicon.ico`);
		for (let hops = 0; hops < 4; hops++) {
			if (currentUrl.protocol !== "https:" && currentUrl.protocol !== "http:") break;
			if (net.isIP(currentUrl.hostname)) break;
			const resolved = await dns.promises.lookup(currentUrl.hostname, { all: true });
			if (!resolved.length || resolved.some((r) => isPrivateAddress(r.address))) break;

			const res = await fetch(currentUrl.toString(), { redirect: "manual", signal: AbortSignal.timeout(5000) });
			if (res.status >= 300 && res.status < 400) {
				const loc = res.headers.get("location");
				res.body?.cancel().catch(() => {});
				if (!loc) break;
				currentUrl = new URL(loc, currentUrl);
				continue;
			}
			const rawType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
			if (res.ok && ALLOWED_FAVICON_TYPES.has(rawType)) {
				const body = await readBoundedResponse(res, MAX_ICON_BYTES);
				if (body && body.length > 0) value = { type: rawType, body };
			} else {
				res.body?.cancel().catch(() => {});
			}
			break;
		}
	} catch {}

	if (faviconCache.size > 500) faviconCache.clear();
	faviconCache.set(host, { value, expires: Date.now() + FAVICON_TTL_MS });
	return value;
}

// ---------- extensions ----------

// Validates a submitted extension. Returns { error } or { value }.
function validateExtension(input) {
	if (!input || typeof input !== "object") return { error: "Send an extension object." };

	const name = typeof input.name === "string" ? input.name.trim() : "";
	if (name.length < 1 || name.length > 60) return { error: "Name must be 1 to 60 characters." };

	const description = typeof input.description === "string" ? input.description.trim() : "";
	if (description.length > 300) return { error: "Description must be 300 characters or fewer." };

	const version = typeof input.version === "string" ? input.version.trim() : "";
	if (!/^\d+(\.\d+){0,2}$/.test(version)) return { error: "Version must look like 1.0 or 1.2.3." };

	const changelog = typeof input.changelog === "string" ? input.changelog.trim().slice(0, 1000) : "";

	const matches = Array.isArray(input.matches) ? input.matches.map((m) => String(m).trim().toLowerCase()) : [];
	if (matches.length < 1 || matches.length > 20) return { error: "Add between 1 and 20 sites to match." };
	for (const host of matches) {
		if (!HOST_RE.test(host)) return { error: `"${host}" is not a valid site. Use a domain like youtube.com, or * for all sites.` };
	}

	const permissions = Array.isArray(input.permissions) ? input.permissions : [];
	for (const permission of permissions) {
		if (!ALLOWED_PERMISSIONS.includes(permission)) return { error: `Unknown permission "${permission}".` };
	}

	const js = typeof input.js === "string" ? input.js : "";
	const css = typeof input.css === "string" ? input.css : "";
	if (Buffer.byteLength(js) + Buffer.byteLength(css) > MAX_CODE_BYTES) return { error: "Code is too large (100 KB limit)." };
	if (js && !permissions.includes("run-script")) return { error: "Scripts need the run-script permission." };
	if (css && !permissions.includes("inject-css")) return { error: "Styles need the inject-css permission." };
	if (!js && !css) return { error: "Add some JavaScript or CSS." };

	return {
		value: {
			name,
			description,
			version,
			changelog,
			matches: [...new Set(matches)],
			permissions: [...new Set(permissions)],
			js,
			css,
		},
	};
}

function publicExtension(ext) {
	return {
		id: ext.id,
		name: ext.name,
		description: ext.description,
		version: ext.version,
		changelog: ext.changelog || "",
		author: ext.author,
		matches: ext.matches,
		permissions: ext.permissions,
		updatedAt: ext.updatedAt,
	};
}

function deleteUserData(email) {
	delete db.users[email];
	delete db.codes[email];
	for (const [key, value] of Object.entries(db.sessions)) {
		if (value.email === email) delete db.sessions[key];
	}
	disconnectUserSockets(email);
	for (const [id, ext] of Object.entries(db.extensions)) {
		if (ext.author === email) delete db.extensions[id];
	}
	if (db.browserState) delete db.browserState[email];
	if (db.osSync) delete db.osSync[email];
	if (db.adminOs?.userLimits) delete db.adminOs.userLimits[email];
	if (Array.isArray(db.contacts)) {
		db.contacts = db.contacts.filter((t) => t.user !== email);
	}
	if (db.ai) {
		if (db.ai.chats) delete db.ai.chats[email];
		if (db.ai.settings) delete db.ai.settings[email];
		if (db.ai.usage) delete db.ai.usage[email];
		if (db.ai.presets) {
			for (const [code, p] of Object.entries(db.ai.presets)) {
				if (p?.by === email || p?.author === email) delete db.ai.presets[code];
			}
		}
	}
	if (db.files?.items) {
		const blobsDir = path.join(DATA_DIR, "os-files");
		const versDir = path.join(blobsDir, "versions");
		const ownedIds = new Set();
		for (const [id, item] of Object.entries(db.files.items)) {
			if (item.owner === email) {
				ownedIds.add(id);
				try { fs.unlinkSync(path.join(blobsDir, id)); } catch {}
				for (const ver of (db.files.versions?.[id] || [])) {
					try { fs.unlinkSync(path.join(versDir, `${id}-${ver.n}`)); } catch {}
				}
				if (db.files.versions) delete db.files.versions[id];
				delete db.files.items[id];
			} else if (Array.isArray(item.sharedWith)) {
				item.sharedWith = item.sharedWith.filter((u) => u !== email);
			}
		}
		if (db.files.links) {
			for (const [token, link] of Object.entries(db.files.links)) {
				if (ownedIds.has(link.itemId)) delete db.files.links[token];
			}
		}
	}
	if (db.store?.apps) {
		for (const [id, app] of Object.entries(db.store.apps)) {
			if (app.submittedBy === email) {
				for (const key of Object.keys(db.store.packages || {}).filter((k) => k.startsWith(id + "@"))) {
					delete db.store.packages[key];
				}
				delete db.store.apps[id];
			}
		}
	}
	if (db.chatV2) {
		const v2 = db.chatV2;
		if (v2.friends) {
			delete v2.friends[email];
			for (const list of Object.values(v2.friends)) {
				if (Array.isArray(list)) {
					const idx = list.indexOf(email);
					if (idx !== -1) list.splice(idx, 1);
				}
			}
		}
		if (Array.isArray(v2.friendRequests)) {
			v2.friendRequests = v2.friendRequests.filter((r) => r.from !== email && r.to !== email);
		}
		if (v2.dms) {
			const goneDms = new Set(Object.values(v2.dms).filter((d) => d.members?.includes(email)).map((d) => d.id));
			for (const id of goneDms) delete v2.dms[id];
			if (Array.isArray(v2.dmMessages)) v2.dmMessages = v2.dmMessages.filter((m) => !goneDms.has(m.dmId));
		}
		if (Array.isArray(v2.files)) v2.files = v2.files.filter((f) => f.uploader !== email);
		if (v2.mutes) delete v2.mutes[email];
		if (v2.bans) delete v2.bans[email];
		if (v2.readReceipts) {
			for (const map of Object.values(v2.readReceipts)) {
				if (map && typeof map === "object") delete map[email];
			}
		}
	}
	// Direct message conversations the account was part of are removed for both people.
	if (db.dm) {
		const gone = new Set(Object.values(db.dm.threads).filter((t) => t.members.includes(email)).map((t) => t.id));
		for (const id of gone) delete db.dm.threads[id];
		for (const m of db.dm.messages) if (gone.has(m.thread)) chat.dropFiles(m.attachments);
		db.dm.messages = db.dm.messages.filter((m) => !gone.has(m.thread));
		db.dm.reports = db.dm.reports.filter((r) => !gone.has(r.thread));
	}
}

// ---------- API ----------

function isRawUploadRoute(method, pathname) {
	if (method === "POST" && (pathname === "/api/chat/upload" || pathname === "/api/v2/chat/files" || pathname === "/api/files/upload")) return true;
	if (method === "PUT" && /^\/api\/files\/item\/[a-f0-9]+\/content$/.test(pathname)) return true;
	return false;
}

function bodyLimitFor(pathname) {
	if (pathname === "/api/browser/state") return 4.5 * 1024 * 1024;
	if (pathname === "/api/themes" || pathname === "/api/developers/parse-zip" || pathname === "/api/developers/export-zip") return 4 * 1024 * 1024;
	if (pathname === "/api/os/sync") return 600 * 1024;
	if (pathname === "/api/admin/restore") return 32 * 1024 * 1024;
	if (pathname.startsWith("/api/ai/")) return 2 * 1024 * 1024;
	if (pathname.startsWith("/api/store/")) return 1.2 * 1024 * 1024;
	if (pathname.startsWith("/api/forum")) return 2 * 1024 * 1024;
	if (pathname.startsWith("/api/appdata/")) return 256 * 1024;
	if (pathname.startsWith("/api/games/") && pathname.endsWith("/save")) return 2.2 * 1024 * 1024;
	return MAX_CODE_BYTES + 64 * 1024;
}

async function handleApi(req, res, pathname) {
	if (req.method !== "GET" && !isAllowedWrite(req)) {
		return sendJson(res, 403, { error: "Cross-origin request blocked." });
	}

	pruneExpired();
	const OPEN_ROUTES = ["/api/config", "/api/auth/login", "/api/auth/signup", "/api/auth/recover", "/api/contact", "/api/favicon", "/api/beta/unlock", "/api/beta/lock"];
	const isOpenRoute = OPEN_ROUTES.includes(pathname) || pathname.startsWith("/api/developers/");
	const MUST_CHANGE_ROUTES = ["/api/me", "/api/auth/password", "/api/auth/username", "/api/auth/logout", "/api/auth/migrate", "/api/auth/recovery-codes/regenerate", "/api/auth/recovery-codes", "/api/auth/profile"];
	const PENDING_ROUTES = [/^\/api\/contact(\/.*)?$/, /^\/api\/me$/, /^\/api\/auth\/logout$/, /^\/api\/auth\/password$/, /^\/api\/sessions(\/.*)?$/, /^\/api\/account$/];
	const gate = isOpenRoute ? null : sessionFor(req);
	if (!isOpenRoute) {
		if (!gate) return sendJson(res, 401, { error: "Sign in to use MathLab." });
		// After an admin reset or a temporary password, the only thing allowed is choosing a new password.
		if (db.users[gate.email]?.mustChangePassword && !MUST_CHANGE_ROUTES.includes(pathname)) {
			return sendJson(res, 403, { error: "Change your temporary password first.", mustChangePassword: true });
		}
		if ((db.users[gate.email]?.mustChangeUsername || isImpersonatingUsername(gate.email)) && !MUST_CHANGE_ROUTES.includes(pathname)) {
			return sendJson(res, 403, { error: "This username is reserved. Choose a new username first.", mustChangeUsername: true });
		}
		if ((db.users[gate.email]?.accountVersion || 1) < 2 && !MUST_CHANGE_ROUTES.includes(pathname)) {
			return sendJson(res, 403, { error: "Your legacy account must be migrated before continuing.", needsMigration: true });
		}
		if (db.users[gate.email]?.banned) {
			return sendJson(res, 403, { error: "This account has been banned.", banned: true });
		}
		if (gate.status === "pending" && !PENDING_ROUTES.some((r) => r.test(pathname))) {
			return sendJson(res, 403, { error: "Your account is waiting for approval.", status: "pending" });
		}
	}
	// Maintenance blocks everyone except admins, including people who are already signed in.
	const MAINTENANCE_EXEMPT = ["/api/config", "/api/auth/logout", "/api/auth/login", "/api/auth/signup", "/api/favicon", "/api/beta/unlock", "/api/beta/lock"];
	if (db.config.maintenance && !MAINTENANCE_EXEMPT.includes(pathname) && !(gate && isAdminAccount(gate.email))) {
		return sendJson(res, 503, { error: "MathLab is down for maintenance.", maintenance: true });
	}

	// Raw binary upload routes read their own stream (after the global auth/ban/maintenance gate above).
	if (req.method === "POST" && pathname === "/api/chat/upload") {
		return chat.handleUpload(req, res);
	}
	if (req.method === "POST" && pathname === "/api/v2/chat/files") {
		return chatV2.handleUpload(req, res);
	}

	let body = null;
	if ((req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE") && !isRawUploadRoute(req.method, pathname)) {
		try {
			body = await readBody(req, bodyLimitFor(pathname));
		} catch (err) {
			return sendJson(res, 400, { error: err.message });
		}
	}

	const ip = clientIp(req);
	const url = new URL(req.url, "http://x");

	if (pathname.startsWith("/api/bible")) {
		const handled = await handleBible(req, res, url, sendJson);
		if (handled) return;
	}

	if (pathname.startsWith("/api/multiplayer")) {
		const handled = await multiplayer.handle(req, res, pathname, body);
		if (handled !== false) return;
	}

	if (pathname.startsWith("/api/v2/flair")) {
		const handled = handleFlairRoutes(req, res, pathname, body);
		if (handled !== false) return;
	}

	if (pathname.startsWith("/api/v2/chat")) {
		const extHandled = await handleChatV2Extensions(req, res, pathname, body, url);
		if (extHandled !== false) return;
		const handled = await chatV2.handle(req, res, pathname, body);
		if (handled !== false) {
			const s = sessionFor(req);
			const me = s?.email || "";
			const isMod = me ? (isAdminAccount(me) || db.users[me]?.role === "mod") : false;
			const v2 = db.chatV2;
			if (me && v2 && req.method === "POST" && /^\/api\/v2\/chat\/dms\/[^/]+\/messages$/.test(pathname) && res.statusCode >= 200 && res.statusCode < 300) {
				const msgText = typeof body?.text === "string" ? body.text.trim() : "";
				const recent = (v2.dmMessages || []).filter((m) => m.author === me && !m.deleted);
				const lastMsg = recent[recent.length - 1];
				const imageDataUrls = extractChatImageDataUrls(v2, lastMsg?.attachments || body?.attachments);
				if ((msgText || imageDataUrls.length > 0) && (!isMod || containsInstaBanCodeword(msgText))) {
					aiModerator.moderateChatMessage({
						username: me,
						text: msgText,
						channelId: lastMsg?.dmId || "dm",
						spaceType: "dm",
						messageId: lastMsg?.id || "",
						isStaff: isMod,
						imageDataUrls,
						onDeleteMessage: (msgId) => {
							const target = (v2.dmMessages || []).find((m) => m.id === msgId);
							if (target) {
								target.deleted = true;
								target.deletedBy = "AI Moderator";
								saveDb();
							}
						},
					}).catch(() => {});
				}
			}
			const repMatch = pathname.match(/^\/api\/v2\/chat\/messages\/([^/]+)\/report$/);
			if (me && v2 && req.method === "POST" && repMatch && res.statusCode >= 200 && res.statusCode < 300) {
				const msgId = safeDecode(repMatch[1]) || repMatch[1];
				const inChan = (v2.messages || []).findIndex((m) => m.id === msgId);
				const inDm = inChan === -1 ? (v2.dmMessages || []).findIndex((m) => m.id === msgId) : -1;
				const list = inChan !== -1
					? (v2.messages || []).filter((m) => m.channelId === v2.messages[inChan].channelId && !m.deleted)
					: inDm !== -1
						? (v2.dmMessages || []).filter((m) => m.dmId === v2.dmMessages[inDm].dmId && !m.deleted)
						: [];
				const idx = list.findIndex((m) => m.id === msgId);
				if (idx !== -1 && db.ai?.chatModeration?.autoReviewReports !== false) {
					const targetMessage = list[idx];
					const messagesBefore = list.slice(Math.max(0, idx - 10), idx);
					const messagesAfter = list.slice(idx + 1, idx + 6);
					const latestReport = (v2.reports || []).slice().reverse().find((r) => r.messageId === msgId && r.reporter === me);
					aiModerator.reviewReport({
						reportId: latestReport?.id || "",
						reporter: me,
						reportedUser: targetMessage.author,
						reason: typeof body?.reason === "string" ? body.reason.trim() : "",
						targetMessage,
						messagesBefore,
						messagesAfter,
						channelId: targetMessage.channelId || targetMessage.dmId || "",
						onDeleteMessage: (delId) => {
							const t = (v2.messages || []).find((m) => m.id === delId) || (v2.dmMessages || []).find((m) => m.id === delId);
							if (t) {
								t.deleted = true;
								t.deletedBy = "AI Moderator";
								t.deletedByMod = true;
								if (t.channelId) broadcastChatV2Channel(t.channelId, { type: "delete", message: { id: delId, channelId: t.channelId, deleted: true, deletedByMod: true } });
								saveDb();
							}
						},
					}).catch(() => {});
				}
			}
			return;
		}
	}

	if (pathname.startsWith("/api/chat")) {
		const handled = await chat.handle(req, res, pathname, body);
		if (handled !== false) return;
	}

	// MathLabOS services. Each module returns false for paths that aren't its own.
	if (pathname.startsWith("/api/files")) {
		if (handleFilesTrashExtensions(req, res, pathname) !== false) return;
		if ((await files.handle(req, res, pathname, body)) !== false) return;
	}
	if (pathname.startsWith("/api/store")) {
		if ((await storeApi.handle(req, res, pathname, body)) !== false) return;
	}
	if (pathname.startsWith("/api/forum")) {
		if ((await forum.handle(req, res, pathname, body)) !== false) return;
	}
	if (pathname.startsWith("/api/admin/terminal")) {
		if ((await adminTerminal.handle(req, res, pathname, body)) !== false) return;
	}
	if (pathname.startsWith("/api/admin/os") || pathname === "/api/crash") {
		if ((await adminTools.handle(req, res, pathname, body)) !== false) return;
	}

	if (pathname.startsWith("/api/ai")) {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Sign in to use MathLab AI." });
		const user = db.users[me.email];
		if (!user) return sendJson(res, 401, { error: "Account not found." });

		if (req.method === "GET" && pathname === "/api/ai/config") {
			return sendJson(res, 200, aiService.getUserConfig(user));
		}
		if (req.method === "GET" && pathname === "/api/ai/chats") {
			return sendJson(res, 200, { chats: aiService.getUserChats(user) });
		}
		if (req.method === "DELETE" && pathname.startsWith("/api/ai/chats/")) {
			const chatId = safeDecode(pathname.slice("/api/ai/chats/".length));
			if (!chatId || !aiService.deleteUserChat(user, chatId)) {
				return sendJson(res, 404, { error: "Chat not found." });
			}
			return sendJson(res, 200, { ok: true });
		}
		if (req.method === "POST" && pathname === "/api/ai/chat") {
			if (rateLimited("ai:" + me.email, 25, 60 * 1000)) {
				return sendJson(res, 429, { error: "You are sending messages too quickly. Wait a moment and try again." });
			}
			const result = await aiService.handleChat({ username: me.email, user, body, res, ip });
			if (!result?.streamed) {
				return sendJson(res, result?.status || 400, result || { error: "AI request failed." });
			}
			return;
		}
		if (req.method === "GET" && pathname === "/api/ai/admin") {
			if (!isAdminAccount(me.email)) return sendJson(res, 403, { error: "Admins only." });
			return sendJson(res, 200, aiService.getAdminState());
		}
		if (req.method === "GET" && pathname === "/api/ai/flags") {
			if (!isAdminAccount(me.email)) return sendJson(res, 403, { error: "Admins only." });
			return sendJson(res, 200, { flags: aiService.getAdminState().flags });
		}
		const resolveMatch = pathname.match(/^\/api\/ai\/flags\/([a-f0-9]+)\/resolve$/);
		if (req.method === "POST" && resolveMatch) {
			if (!isAdminAccount(me.email)) return sendJson(res, 403, { error: "Admins only." });
			const flag = aiService.resolveFlag(resolveMatch[1], me.email);
			if (!flag) return sendJson(res, 404, { error: "Flag not found." });
			audit(me.email, "ai:flag-reviewed", flag.id);
			return sendJson(res, 200, { ok: true, flag });
		}
		if (req.method === "PUT" && pathname === "/api/ai/resources") {
			if (!isAdminAccount(me.email)) return sendJson(res, 403, { error: "Admins only." });
			const result = aiService.updateResource(body?.country, body?.text);
			if (!result.ok) return sendJson(res, result.status || 400, { error: result.error });
			audit(me.email, "ai:resources", body?.country || "");
			return sendJson(res, 200, { ok: true, resources: result.resources });
		}
		if (req.method === "POST" && pathname === "/api/ai/blocked") {
			if (!isAdminAccount(me.email)) return sendJson(res, 403, { error: "Admins only." });
			const result = aiService.updateBlockedTopics(body);
			if (!result.ok) return sendJson(res, result.status || 400, { error: result.error });
			audit(me.email, "ai:blocked", body?.add || body?.remove || "");
			return sendJson(res, 200, { blocked: result.blocked, blockedTopics: result.blockedTopics });
		}
		if (req.method === "POST" && pathname === "/api/ai/enabled") {
			if (!isAdminAccount(me.email)) return sendJson(res, 403, { error: "Admins only." });
			const updated = aiService.updateConfig({ enabled: body?.enabled !== false });
			audit(me.email, updated.enabled ? "ai:on" : "ai:off", "");
			return sendJson(res, 200, { enabled: updated.enabled });
		}

		const handled = await ai.handle(req, res, pathname, body);
		if (handled !== false) return;
	}

	// ----- site icons (public, so signed-out users see real icons too) -----

	if (req.method === "GET" && pathname === "/api/favicon") {
		if (rateLimited("favicon:" + ip, 300, 60 * 1000)) return sendJson(res, 429, { error: "Slow down." });
		const host = (url.searchParams.get("host") || "").toLowerCase();
		if (!HOST_RE.test(host) || host === "*" || net.isIP(host)) return sendJson(res, 400, { error: "Bad host." });
		if (isDomainThrottled(host)) return sendJson(res, 403, { error: "Domain is blocked." });
		const icon = await getFavicon(host);
		const favSession = sessionFor(req);
		recordProxyUsage(favSession?.email || null, icon ? icon.body.length : 0, true);
		if (!icon) return sendJson(res, 404, { error: "No icon." });
		res.writeHead(200, {
			"Content-Type": icon.type,
			"Cache-Control": "public, max-age=86400",
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "default-src 'none'; sandbox",
		});
		return res.end(icon.body);
	}

function getServerBuildId() {
	try {
		const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
		return crypto.createHash("sha256").update(html).digest("hex").slice(0, 12);
	} catch {
		return process.env.RAILWAY_DEPLOYMENT_ID || "dev";
	}
}

	if (req.method === "GET" && pathname === "/api/config") {
		return sendJson(res, 200, {
			announcement: db.config.announcement,
			maintenance: db.config.maintenance,
			maintenanceUntil: db.config.maintenanceUntil ?? null,
			scheduledMaintenance: db.config.scheduledMaintenance || null,
			bellSchedule: db.config.bellSchedule || defaultBellSchedule(),
			buildId: getServerBuildId(),
			betaUnlocked: isBetaUnlocked(req),
		});
	}

	if (req.method === "POST" && pathname === "/api/beta/unlock") {
		if (String(body?.password || "") === "BETA") {
			return sendJson(
				res,
				200,
				{ ok: true, betaUnlocked: true },
				{ "Set-Cookie": `${BETA_COOKIE}=1; ${cookieFlags()}; Max-Age=604800` }
			);
		}
		return sendJson(res, 403, { error: "Incorrect beta password." });
	}

	if (req.method === "POST" && pathname === "/api/beta/lock") {
		return sendJson(
			res,
			200,
			{ ok: true, betaUnlocked: false },
			{ "Set-Cookie": `${BETA_COOKIE}=; ${cookieFlags()}; Max-Age=0` }
		);
	}

	if (req.method === "POST" && pathname === "/api/feedback") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in to send feedback." });
		const message = typeof body?.message === "string" ? body.message.trim() : "";
		if (message.length < 3 || message.length > 1000) return sendJson(res, 400, { error: "Feedback must be 3 to 1000 characters." });
		db.feedback.push({ id: crypto.randomBytes(4).toString("hex"), from: session.email, message, createdAt: Date.now() });
		if (db.feedback.length > 1000) db.feedback.splice(0, db.feedback.length - 1000);
		saveDb();
		return sendJson(res, 201, { ok: true });
	}

	if (req.method === "POST" && pathname === "/api/logs/proxy") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const rawUrl = typeof body?.url === "string" ? body.url.trim().slice(0, 1024) : "";
		const rawQuery = typeof body?.query === "string" ? body.query.trim().slice(0, 512) : "";
		if (!rawUrl && !rawQuery) {
			return sendJson(res, 400, { error: "url or query is required." });
		}
		const incognito = Boolean(body?.incognito);
		const now = Date.now();
		const targetText = [rawQuery ? `Query: ${rawQuery}` : "", rawUrl ? `URL: ${rawUrl}` : ""].filter(Boolean).join("\n");
		webhooks.dispatch("proxy-logs", {
			title: "Proxy Navigation",
			fields: [
				{ name: "User", value: session.email, inline: true },
				{ name: "Incognito", value: incognito ? "Yes" : "No", inline: true },
				{ name: "IP", value: ip, inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
				{ name: "Search / URL", value: targetText, inline: false },
			],
			timestamp: now,
		});
		return sendJson(res, 200, { ok: true });
	}

	if (req.method === "POST" && pathname === "/api/logs/app") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const appId = typeof body?.appId === "string" ? body.appId.trim().slice(0, 128) : "";
		const title = typeof body?.title === "string" ? body.title.trim().slice(0, 128) : "";
		if (!appId && !title) {
			return sendJson(res, 400, { error: "appId or title is required." });
		}
		const now = Date.now();
		const appLabel = title && appId && title !== appId ? `${title} (${appId})` : (title || appId);
		webhooks.dispatch("app-logs", {
			title: "App Opened",
			fields: [
				{ name: "User", value: session.email, inline: true },
				{ name: "App", value: appLabel, inline: true },
				{ name: "IP", value: ip, inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
			],
			timestamp: now,
		});
		return sendJson(res, 200, { ok: true });
	}

// ----- accounts: username and password -----

	function logLoginEvent(username, event, detail = "") {
		const now = Date.now();
		const ua = String(req.headers["user-agent"] || "unknown").slice(0, 256);
		const fields = [
			{ name: "Username", value: username || "(unknown)", inline: true },
			{ name: "Event", value: event, inline: true },
			{ name: "IP", value: ip, inline: true },
			{ name: "User-Agent", value: ua, inline: false },
			{ name: "Time", value: discordTimestamp(now), inline: true },
		];
		if (detail) fields.push({ name: "Details", value: detail, inline: false });
		webhooks.dispatch("login-logs", {
			title: `Auth: ${event}`,
			fields,
			timestamp: now,
		});
	}

	if (req.method === "POST" && pathname === "/api/auth/signup") {
		if (rateLimited("signup:" + ip, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many sign-up attempts from this network. Try again later." });
		}
		if (db.config.maintenance) return sendJson(res, 503, { error: "MathLab is down for maintenance. Try again later." });
		const name = normalizeUsername(body?.username);
		if (!name) return sendJson(res, 400, { error: "Usernames are 3 to 20 characters: letters, numbers and underscores." });
		if (isImpersonatingUsername(name)) {
			return sendJson(res, 403, { error: "That username is reserved and cannot be used." });
		}
		const password = typeof body?.password === "string" ? body.password : "";
		const pwCheck = validatePasswordStrength(password, name);
		if (!pwCheck.ok) return sendJson(res, 400, { error: pwCheck.error });
		if (db.users[name]) return sendJson(res, 409, { error: "That username is already taken." });
		// Admin usernames are reserved. Their accounts are created with tools/set-password.mjs --admin.
		if (ADMIN_EMAILS.includes(name)) return sendJson(res, 409, { error: "That username is already taken." });

		let invite = null;
		if (db.config.signupMode === "invite") {
			const code = typeof body?.inviteCode === "string" ? body.inviteCode.trim().toLowerCase() : "";
			invite = db.config.invites.find((i) => i.code === code && !i.usedBy);
			if (!invite) return sendJson(res, 403, { error: "Sign-ups need a valid invite code." });
		}

		const now = Date.now();
		const { plaintext: recoveryCodes, hashed: hashedRecoveryCodes } = generateRecoveryCodes(8);
		db.users[name] = {
			email: name,
			createdAt: now,
			migratedAt: now,
			lastSignInAt: now,
			state: null,
			password: hashPassword(password),
			status: "approved",
			accountVersion: 2,
			recoveryCodes: hashedRecoveryCodes,
			securityLog: [],
			mathPoints: 0,
			streak: 0,
			lastStreakClaimAt: null,
			lastWheelSpinAt: null,
			freeWheelSpins: 0,
			gameSaves: {},
		};
		appendSecurityLog(db.users[name], "account-created", "Account created", ip);
		if (invite) invite.usedBy = name;
		db.signIns.push(now);
		audit(name, "account-created", ip);
		saveDb();
		logLoginEvent(name, "signup", invite ? `Invite used: ${invite.code}` : "Open signup");
		return sendJson(res, 201, {
			email: name,
			username: name,
			isAdmin: isAdminAccount(name),
			status: accessOf(name),
			accountVersion: 2,
			isLegacy: false,
			needsMigration: false,
			recoveryCodes,
		}, { "Set-Cookie": startSession(name, req) });
	}

	if (req.method === "POST" && pathname === "/api/auth/login") {
		if (rateLimited("login:" + ip, db.config.limits?.loginPer15Min ?? 30, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many attempts from this network. Try again in 15 minutes." });
		}
		const name = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
		const password = typeof body?.password === "string" ? body.password : "";
		if (!name || !password) return sendJson(res, 400, { error: "Enter your username and password." });
		if (rateLimited(`login-user:${ip}:${name}`, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many attempts for this account. Try again in 15 minutes." });
		}
		const user = db.users[name];
		if (user && user.lockedUntil && user.lockedUntil > Date.now()) {
			const mins = Math.max(1, Math.ceil((user.lockedUntil - Date.now()) / 60000));
			logLoginEvent(name, "login-blocked-locked", `Account locked (${mins}m remaining)`);
			return sendJson(res, 429, { error: `Too many failed sign-in attempts. Account locked for ${mins} more minute${mins === 1 ? "" : "s"}.` });
		}
		if (!user || !checkPassword(password, user.password)) {
			if (user) {
				user.failedLogins = (user.failedLogins || 0) + 1;
				if (user.failedLogins >= 5) {
					user.lockedUntil = Date.now() + 15 * 60 * 1000;
					appendSecurityLog(user, "account-locked", "5 consecutive failed sign-in attempts", ip);
					saveDb();
					logLoginEvent(name, "account-locked", "5 consecutive failed sign-in attempts (locked 15m)");
					return sendJson(res, 429, { error: "Too many failed sign-in attempts. Account locked for 15 minutes." });
				}
				appendSecurityLog(user, "failed-login", `Attempt ${user.failedLogins} of 5`, ip);
				saveDb();
				logLoginEvent(name, "login-failed", `Attempt ${user.failedLogins} of 5`);
			} else {
				logLoginEvent(name, "login-failed", "Unknown username");
			}
			return sendJson(res, 401, { error: "Wrong username or password." });
		}
		if (user.suspended) return sendJson(res, 403, { error: "This account has been suspended." });
		if (user.banned) {
			db.banAppeals ||= [];
			const latestAppeal = db.banAppeals.find((a) => a.username === name) || null;
			return sendJson(res, 403, {
				error: "This account has been banned.",
				banned: true,
				banReason: user.banReason || "Violation of MathLabOS rules.",
				appeal: latestAppeal ? {
					id: latestAppeal.id,
					status: latestAppeal.status,
					message: latestAppeal.message,
					adminNote: latestAppeal.adminNote || "",
					createdAt: latestAppeal.createdAt,
					reviewedAt: latestAppeal.reviewedAt || null,
				} : null,
			});
		}
		const admin = isAdminAccount(name);
		if (db.config.maintenance && !admin) return sendJson(res, 503, { error: "MathLab is down for maintenance. Try again later." });

		const now = Date.now();
		user.failedLogins = 0;
		delete user.lockedUntil;
		user.lastSignInAt = now;
		// Devices: each browser gets a random id in a cookie. A sign-in from a device we have not seen before
		// adds a notice to the account, which the desktop shows as a notification.
		const cookies = parseCookies(req.headers.cookie);
		const knownDevice = typeof cookies[DEVICE_COOKIE] === "string" && /^[a-f0-9]{32}$/.test(cookies[DEVICE_COOKIE]);
		const deviceId = knownDevice ? cookies[DEVICE_COOKIE] : crypto.randomBytes(16).toString("hex");
		user.devices ??= {};
		const existing = user.devices[deviceId];
		const ua = String(req.headers["user-agent"] || "").slice(0, 120);
		if (Object.keys(user.devices).length > 0 && !existing?.trusted) {
			user.notices ??= [];
			user.notices.unshift({
				id: crypto.randomBytes(8).toString("hex"),
				from: "security",
				text: "Sign-in from an unrecognized or untrusted device at " + new Date(now).toISOString().replace("T", " ").slice(0, 16) + " UTC. If this was not you, change your password.",
				at: now,
			});
			if (user.notices.length > 100) user.notices.length = 100;
			appendSecurityLog(user, "untrusted-device-login", ua, ip);
		}
		user.devices[deviceId] = {
			id: deviceId,
			lastSeen: now,
			createdAt: existing?.createdAt || now,
			ua,
			ip,
			trusted: !!existing?.trusted,
			label: existing?.label || "",
		};
		const deviceEntries = Object.entries(user.devices).sort((a, b) => b[1].lastSeen - a[1].lastSeen).slice(0, 20);
		user.devices = Object.fromEntries(deviceEntries);
		const deviceCookie = DEVICE_COOKIE + "=" + deviceId + "; " + cookieFlags() + "; Max-Age=31536000";
		db.signIns.push(now);
		appendSecurityLog(user, "sign-in", describeDevice(req.headers["user-agent"]), ip);
		audit(name, "sign-in", ip);
		const mustChangeUsername = user.mustChangeUsername === true || isImpersonatingUsername(name);
		if (mustChangeUsername) user.mustChangeUsername = true;
		const accountVersion = user.accountVersion || 1;
		const isLegacy = accountVersion < 2;
		saveDb();
		logLoginEvent(name, "login-success", admin ? "Admin account" : "Member account");
		return sendJson(res, 200, {
			email: name,
			username: name,
			isAdmin: admin,
			status: accessOf(name),
			mustChangePassword: user.mustChangePassword === true,
			mustChangeUsername,
			accountVersion,
			isLegacy,
			needsMigration: isLegacy,
			displayName: user.chatV2DisplayName || user.displayName || "",
			bio: user.bio || "",
			recoveryEmail: user.recoveryEmail || "",
			recoveryCodesRemaining: (user.recoveryCodes || []).filter((c) => !c.usedAt).length,
			createdAt: user.createdAt,
			migratedAt: user.migratedAt || null,
		}, { "Set-Cookie": [startSession(name, req, body?.remember !== false), deviceCookie] });
	}

	// The signed-in account, checked when the page loads. Without this the app treats everyone as signed out.
	// Apps an administrator has force-closed. Every signed-in user can read this so the desktop can close them.
	// Browser state for the signed-in account: the proxy's cookies and the proxied sites' local storage.
	// Kept on the server so it follows the account, not the device (school devices clear cookies at shutdown).
	if ((req.method === "GET" || req.method === "PUT") && pathname === "/api/browser/state") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		db.browserState ??= {};
		if (req.method === "GET") {
			const saved = db.browserState[me.email];
			return sendJson(res, 200, saved
				? { cookies: saved.cookies, appNetCookies: saved.appNetCookies || null, storage: saved.storage, updatedAt: saved.updatedAt }
				: { cookies: null, appNetCookies: null, storage: {}, updatedAt: 0 });
		}
		const cookies = body?.cookies && typeof body.cookies === "object" ? body.cookies : null;
		// appNetCookies: the libcurl-based app proxy cookie jar, keyed by hostname.
		// Sensitive: stored only per account and never returned to other users (enforced by sessionFor).
		const appNetCookies = body?.appNetCookies && typeof body.appNetCookies === "object" && !Array.isArray(body.appNetCookies) ? body.appNetCookies : null;
		const storage = body?.storage && typeof body.storage === "object" ? body.storage : {};
		const size = JSON.stringify({ cookies, appNetCookies, storage }).length;
		if (size > 4 * 1024 * 1024) return sendJson(res, 413, { error: "Browser data is too large to save (4 MB limit)." });
		const cleanStorage = {};
		for (const [k, v] of Object.entries(storage).slice(0, 2000)) {
			if (typeof v === "string" && k.length <= 300 && v.length <= 100000) cleanStorage[k] = v;
		}
		db.browserState[me.email] = { cookies, appNetCookies, storage: cleanStorage, updatedAt: Date.now() };
		saveDb();
		return sendJson(res, 200, { ok: true, updatedAt: db.browserState[me.email].updatedAt });
	}

	if (req.method === "GET" && pathname === "/api/os/killed") {
		if (!sessionFor(req)) return sendJson(res, 401, { error: "Not signed in." });
		const list = (db.adminOs?.killList || []).map((k) => ({ appId: k.appId, reason: k.reason }));
		return sendJson(res, 200, { killed: list });
	}

	if (req.method === "GET" && pathname === "/api/os/sync") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const saved = db.osSync?.[me.email];
		return sendJson(res, 200, {
			data: saved?.data || {},
			updatedAt: saved?.updatedAt || 0,
		});
	}

	if (req.method === "PUT" && pathname === "/api/os/sync") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const syncData = body?.data;
		if (!syncData || typeof syncData !== "object" || Array.isArray(syncData)) {
			return sendJson(res, 400, { error: "Invalid sync data." });
		}
		if (Buffer.byteLength(JSON.stringify(syncData), "utf8") > 512 * 1024) {
			return sendJson(res, 413, { error: "Sync data exceeds 512 KB limit." });
		}
		db.osSync ??= {};
		const updatedAt = Date.now();
		db.osSync[me.email] = { data: syncData, updatedAt };
		saveDb();
		return sendJson(res, 200, { ok: true, updatedAt });
	}

	if (req.method === "GET" && pathname === "/api/me") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[me.email] || {};
		const mustChangeUsername = user.mustChangeUsername === true || isImpersonatingUsername(me.email);
		const accountVersion = user.accountVersion || 1;
		const isLegacy = accountVersion < 2;
		if (!isLegacy && user.migratedAt && awardAchievement(user, "Early Migrator")) {
			saveDb();
		}
		return sendJson(res, 200, {
			email: me.email,
			username: me.email,
			isAdmin: isAdminAccount(me.email),
			isModerator: isAdminAccount(me.email) || user.role === "mod",
			role: user.role || (isAdminAccount(me.email) ? "admin" : "member"),
			status: accessOf(me.email),
			mustChangePassword: user.mustChangePassword === true,
			mustChangeUsername,
			accountVersion,
			isLegacy,
			needsMigration: isLegacy,
			displayName: user.chatV2DisplayName || user.displayName || "",
			bio: user.bio || "",
			recoveryEmail: user.recoveryEmail || "",
			recoveryCodesRemaining: (user.recoveryCodes || []).filter((c) => !c.usedAt).length,
			createdAt: user.createdAt,
			migratedAt: user.migratedAt || null,
			achievements: user.achievements || [],
			acknowledgedHolidays: Array.isArray(user.acknowledgedHolidays) ? user.acknowledgedHolidays : [],
			tabCloak: user.tabCloak || "off",
			tutorialCompleted: Boolean(user.tutorialCompleted),
			mathPoints: Number(user.mathPoints || 0),
			streak: Number(user.streak || 0),
			securityLog: (user.securityLog || []).slice(0, 20),
			notices: (user.notices || []).slice(0, 10),
			pendingSupportChats: (db.supportChats || [])
				.filter((c) => c.user === me.email && c.status !== "closed" && (c.openRequestedForUser || c.unreadForUser > 0))
				.map((c) => ({
					id: c.id,
					admin: c.admin,
					reason: c.reason,
					openRequestedForUser: Boolean(c.openRequestedForUser),
					unreadForUser: Number(c.unreadForUser || 0),
					updatedAt: c.updatedAt,
				})),
		});
	}

	// ----- Ban Appeals (authenticated by username + password, works even when banned) -----
	if (req.method === "POST" && pathname === "/api/ban-appeals") {
		if (rateLimited("ban-appeal:" + ip, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many appeal requests. Please wait a few minutes." });
		}
		const name = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
		const password = typeof body?.password === "string" ? body.password : "";
		const message = typeof body?.message === "string" ? body.message.trim().slice(0, 1500) : "";
		if (!name || !password || !message) {
			return sendJson(res, 400, { error: "Username, password, and appeal message are required." });
		}
		const user = db.users[name];
		if (!user || !checkPassword(password, user.password)) {
			return sendJson(res, 401, { error: "Invalid username or password." });
		}
		if (!user.banned) {
			return sendJson(res, 400, { error: "This account is not banned." });
		}
		db.banAppeals ||= [];
		const existingPending = db.banAppeals.find((a) => a.username === name && a.status === "pending");
		if (existingPending) {
			return sendJson(res, 400, { error: "You already have a pending ban appeal under review." });
		}
		const appeal = {
			id: "apl_" + crypto.randomBytes(6).toString("hex"),
			username: name,
			banReason: user.banReason || "Violation of MathLabOS rules.",
			bannedBy: user.bannedBy || "",
			bannedAt: user.bannedAt || null,
			message,
			status: "pending",
			createdAt: Date.now(),
			reviewedBy: "",
			reviewedAt: null,
			adminNote: "",
		};
		db.banAppeals.unshift(appeal);
		if (db.banAppeals.length > 500) db.banAppeals.length = 500;
		saveDb();
		webhooks.dispatch("mod-logs", {
			title: "New Ban Appeal Submitted",
			color: 0x3b82f6,
			timestamp: appeal.createdAt,
			fields: [
				{ name: "User", value: name, inline: true },
				{ name: "Ban Reason", value: appeal.banReason, inline: true },
				{ name: "Appeal Message", value: message, inline: false },
			],
		});
		if (db.ai?.chatModeration?.autoReviewAppeals !== false) {
			aiModerator.reviewBanAppeal({ appeal }).catch(() => {});
		}
		return sendJson(res, 201, { ok: true, appeal });
	}

	// ----- User-side Staff Support Chat -----
	if (pathname.startsWith("/api/support-chats")) {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		db.supportChats ||= [];

		if (req.method === "GET" && pathname === "/api/support-chats") {
			const chats = db.supportChats
				.filter((c) => c.user === me.email)
				.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
			return sendJson(res, 200, { chats });
		}
		const ackMatch = pathname.match(/^\/api\/support-chats\/([^/]+)\/ack-open$/);
		if (req.method === "POST" && ackMatch) {
			const chatId = safeDecode(ackMatch[1]);
			const chat = db.supportChats.find((c) => c.id === chatId && c.user === me.email);
			if (!chat) return sendJson(res, 404, { error: "Chat not found." });
			chat.openRequestedForUser = false;
			chat.unreadForUser = 0;
			saveDb();
			return sendJson(res, 200, { ok: true });
		}
		const msgMatch = pathname.match(/^\/api\/support-chats\/([^/]+)\/messages$/);
		if (req.method === "POST" && msgMatch) {
			const chatId = safeDecode(msgMatch[1]);
			const chat = db.supportChats.find((c) => c.id === chatId && c.user === me.email);
			if (!chat) return sendJson(res, 404, { error: "Chat not found." });
			if (chat.status === "closed") return sendJson(res, 400, { error: "This staff chat is closed." });
			const text = typeof body?.text === "string" ? body.text.trim().slice(0, 2000) : "";
			if (!text) return sendJson(res, 400, { error: "Message is required." });
			const now = Date.now();
			const msg = {
				id: crypto.randomBytes(6).toString("hex"),
				sender: me.email,
				senderRole: "user",
				text,
				at: now,
			};
			chat.messages.push(msg);
			chat.updatedAt = now;
			chat.unreadForAdmin = Number(chat.unreadForAdmin || 0) + 1;
			saveDb();
			if (chat.aiHandled !== false && !chat.escalatedToHuman) {
				aiModerator.replyInStaffChat({ chat, userMessage: text }).catch(() => {});
			}
			return sendJson(res, 201, { ok: true, chat, message: msg });
		}
		const escMatch = pathname.match(/^\/api\/support-chats\/([^/]+)\/escalate$/);
		if (req.method === "POST" && escMatch) {
			const chatId = safeDecode(escMatch[1]);
			const chat = db.supportChats.find((c) => c.id === chatId && c.user === me.email);
			if (!chat) return sendJson(res, 404, { error: "Chat not found." });
			chat.escalatedToHuman = true;
			chat.aiHandled = false;
			chat.updatedAt = Date.now();
			chat.messages.push({
				id: crypto.randomBytes(6).toString("hex"),
				sender: "System",
				senderRole: "admin",
				text: "This chat has been escalated to a human administrator. Please wait for a staff member to reply.",
				at: chat.updatedAt,
			});
			saveDb();
			webhooks.dispatch("mod-logs", {
				title: "Staff Chat Escalated to Human Admin",
				color: 0xf59e0b,
				timestamp: chat.updatedAt,
				fields: [
					{ name: "User", value: me.email, inline: true },
					{ name: "Reason", value: chat.reason || "-", inline: true },
				],
			});
			return sendJson(res, 200, { ok: true, chat });
		}
	}

	if (req.method === "POST" && pathname === "/api/me/holiday-ack") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const id = typeof body?.id === "string" ? body.id.trim() : "";
		if (!id || id.length > 32) return sendJson(res, 400, { error: "Invalid holiday id." });
		const user = db.users[me.email];
		if (!user) return sendJson(res, 404, { error: "User not found." });
		user.acknowledgedHolidays ||= [];
		if (!user.acknowledgedHolidays.includes(id)) {
			user.acknowledgedHolidays.push(id);
			if (user.acknowledgedHolidays.length > 50) user.acknowledgedHolidays.splice(0, user.acknowledgedHolidays.length - 50);
			saveDb();
		}
		return sendJson(res, 200, { ok: true, acknowledgedHolidays: user.acknowledgedHolidays });
	}

	if (req.method === "POST" && pathname === "/api/me/tab-cloak") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const id = typeof body?.id === "string" ? body.id.trim() : "";
		if (!id || id.length > 32) return sendJson(res, 400, { error: "Invalid tab cloak id." });
		const user = db.users[me.email];
		if (!user) return sendJson(res, 404, { error: "User not found." });
		user.tabCloak = id;
		saveDb();
		return sendJson(res, 200, { ok: true, tabCloak: user.tabCloak });
	}

	if (req.method === "POST" && pathname === "/api/me/tutorial-complete") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[me.email];
		if (!user) return sendJson(res, 404, { error: "User not found." });
		user.tutorialCompleted = body?.completed !== false;
		saveDb();
		return sendJson(res, 200, { ok: true, tutorialCompleted: Boolean(user.tutorialCompleted) });
	}

	if (req.method === "POST" && pathname === "/api/auth/logout") {
		const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
		if (token) {
			const key = sha256(token);
			const s = db.sessions[key];
			delete db.sessions[key];
			if (s?.email) disconnectUserSockets(s.email);
			saveDb();
		}
		return sendJson(res, 200, { ok: true }, { "Set-Cookie": `${SESSION_COOKIE}=; ${cookieFlags()}; Max-Age=0` });
	}

	// Verifies the signed-in user's password without minting a new session (used by the OS lock screen).
	if (req.method === "POST" && pathname === "/api/auth/verify") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		if (rateLimited("verify:" + session.email, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many unlock attempts. Try again in 15 minutes." });
		}
		const user = db.users[session.email];
		const password = typeof body?.password === "string" ? body.password : "";
		if (!user || !checkPassword(password, user.password)) {
			return sendJson(res, 401, { error: "Wrong password." });
		}
		return sendJson(res, 200, { ok: true });
	}

	// Allows a flagged user (or impersonator) to change their username on next sign-in.
	if (req.method === "POST" && pathname === "/api/auth/username") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		if (rateLimited("username:" + session.email, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many username change attempts. Try again later." });
		}
		const nextName = normalizeUsername(body?.username);
		if (!nextName) return sendJson(res, 400, { error: "Usernames are 3 to 20 characters: letters, numbers and underscores." });
		if (isImpersonatingUsername(nextName) || ADMIN_EMAILS.includes(nextName)) {
			return sendJson(res, 403, { error: "That username is reserved. Please pick a different username." });
		}
		if (nextName === session.email) {
			return sendJson(res, 400, { error: "Choose a different username." });
		}
		if (db.users[nextName]) {
			return sendJson(res, 409, { error: "That username is already taken." });
		}
		const oldName = session.email;
		disconnectUserSockets(oldName);
		renameUserAccount(oldName, nextName);
		audit(nextName, "username-changed", `${oldName} -> ${nextName}`);
		saveDb();
		return sendJson(res, 200, {
			ok: true,
			username: nextName,
			email: nextName,
			isAdmin: isAdminAccount(nextName),
			status: accessOf(nextName),
		});
	}

	if (req.method === "POST" && pathname === "/api/auth/password") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		if (rateLimited("password:" + session.email, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many password change attempts. Try again later." });
		}
		const user = db.users[session.email];
		if (!checkPassword(typeof body?.current === "string" ? body.current : "", user.password)) {
			return sendJson(res, 401, { error: "Your current password is wrong." });
		}
		const next = typeof body?.next === "string" ? body.next : "";
		const pwCheck = validatePasswordStrength(next, session.email);
		if (!pwCheck.ok) return sendJson(res, 400, { error: pwCheck.error });
		user.password = hashPassword(next);
		delete user.mustChangePassword;
		for (const [key, s] of Object.entries(db.sessions)) {
			if (s.email === session.email && key !== session.key) delete db.sessions[key];
		}
		appendSecurityLog(user, "password-changed", "Password updated", ip);
		audit(session.email, "password-changed", "");
		saveDb();
		return sendJson(res, 200, { ok: true });
	}

	if (req.method === "POST" && pathname === "/api/auth/migrate") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		if (rateLimited("migrate:" + session.email, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many migration attempts. Try again later." });
		}
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
		if (!checkPassword(currentPassword, user.password)) {
			return sendJson(res, 401, { error: "Your current password is wrong." });
		}

		const oldName = session.email;
		let finalName = oldName;
		const requestedName = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
		if (requestedName && requestedName !== oldName) {
			const nextName = normalizeUsername(requestedName);
			if (!nextName) return sendJson(res, 400, { error: "Usernames are 3 to 20 characters: letters, numbers and underscores." });
			if (isImpersonatingUsername(nextName) || ADMIN_EMAILS.includes(nextName)) {
				return sendJson(res, 403, { error: "That username is reserved. Please pick a different username." });
			}
			if (db.users[nextName]) {
				return sendJson(res, 409, { error: "That username is already taken." });
			}
			finalName = nextName;
		}
		if (isImpersonatingUsername(finalName)) {
			return sendJson(res, 403, { error: "This username is reserved. Choose a non-impersonating username." });
		}

		const rawNext = typeof body?.nextPassword === "string" && body.nextPassword.length > 0
			? body.nextPassword
			: typeof body?.newPassword === "string" && body.newPassword.length > 0
			? body.newPassword
			: typeof body?.password === "string" && body.password.length > 0
			? body.password
			: currentPassword;
		const nextPassword = rawNext;
		const pwCheck = validatePasswordStrength(nextPassword, finalName);
		if (!pwCheck.ok) return sendJson(res, 400, { error: pwCheck.error });

		let displayName;
		if (body?.displayName !== undefined) {
			displayName = String(body.displayName || "").trim().slice(0, 32);
			if (displayName && isImpersonatingUsername(displayName, finalName)) {
				return sendJson(res, 403, { error: "That display name is reserved and cannot be used." });
			}
		}
		let recoveryEmail;
		if (body?.recoveryEmail !== undefined) {
			recoveryEmail = String(body.recoveryEmail || "").trim().slice(0, 120);
			if (recoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail)) {
				return sendJson(res, 400, { error: "Enter a valid recovery email address." });
			}
		}

		if (finalName !== oldName) {
			disconnectUserSockets(oldName);
			renameUserAccount(oldName, finalName);
		}

		const migratedUser = db.users[finalName];
		migratedUser.password = hashPassword(nextPassword);
		delete migratedUser.mustChangePassword;
		delete migratedUser.mustChangeUsername;
		migratedUser.accountVersion = 2;
		migratedUser.migratedAt = Date.now();
		awardAchievement(migratedUser, "Early Migrator");
		if (displayName !== undefined) {
			migratedUser.displayName = displayName;
			migratedUser.chatV2DisplayName = displayName;
		}
		if (recoveryEmail !== undefined) {
			migratedUser.recoveryEmail = recoveryEmail;
		}

		const { plaintext: recoveryCodes, hashed: hashedRecoveryCodes } = generateRecoveryCodes(8);
		migratedUser.recoveryCodes = hashedRecoveryCodes;

		for (const [key, s] of Object.entries(db.sessions)) {
			if (s.email === finalName || s.email === oldName) delete db.sessions[key];
		}
		const sessionCookie = startSession(finalName, req, true);
		appendSecurityLog(migratedUser, "account-migrated", finalName !== oldName ? `Renamed from ${oldName}` : "Migrated to v2", ip);
		audit(finalName, "account-migrated", ip);
		saveDb();

		return sendJson(res, 200, {
			ok: true,
			username: finalName,
			email: finalName,
			isAdmin: isAdminAccount(finalName),
			status: accessOf(finalName),
			accountVersion: 2,
			isLegacy: false,
			needsMigration: false,
			recoveryCodes,
		}, { "Set-Cookie": sessionCookie });
	}

	if (req.method === "POST" && pathname === "/api/auth/recover") {
		if (rateLimited("recover:" + ip, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many recovery attempts from this network. Try again later." });
		}
		const name = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
		const recoveryCode = typeof body?.recoveryCode === "string" ? body.recoveryCode : "";
		const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
		if (!name || !recoveryCode || !newPassword) {
			return sendJson(res, 400, { error: "Enter your username, recovery code, and new password." });
		}
		if (rateLimited(`recover-user:${ip}:${name}`, 6, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many recovery attempts for this account. Try again later." });
		}
		const user = db.users[name];
		const codeHash = sha256(normalizeRecoveryCode(recoveryCode));
		const match = Array.isArray(user?.recoveryCodes)
			? user.recoveryCodes.find((c) => !c.usedAt && c.hash && safeEqual(c.hash, codeHash))
			: null;
		if (!user || !match) {
			return sendJson(res, 401, { error: "Invalid username or recovery code." });
		}
		if (user.suspended) return sendJson(res, 403, { error: "This account has been suspended." });
		if (user.banned) {
			db.banAppeals ||= [];
			const latestAppeal = db.banAppeals.find((a) => a.username === name) || null;
			return sendJson(res, 403, {
				error: "This account has been banned.",
				banned: true,
				banReason: user.banReason || "Violation of MathLabOS rules.",
				appeal: latestAppeal ? {
					id: latestAppeal.id,
					status: latestAppeal.status,
					message: latestAppeal.message,
					adminNote: latestAppeal.adminNote || "",
					createdAt: latestAppeal.createdAt,
					reviewedAt: latestAppeal.reviewedAt || null,
				} : null,
			});
		}

		const pwCheck = validatePasswordStrength(newPassword, name);
		if (!pwCheck.ok) return sendJson(res, 400, { error: pwCheck.error });

		match.usedAt = Date.now();
		user.password = hashPassword(newPassword);
		user.failedLogins = 0;
		delete user.lockedUntil;
		delete user.mustChangePassword;
		for (const [key, s] of Object.entries(db.sessions)) {
			if (s.email === name) delete db.sessions[key];
		}
		const sessionCookie = startSession(name, req, true);
		appendSecurityLog(user, "recovered-with-code", "Account recovered with backup code", ip);
		audit(name, "account-recovered", ip);
		saveDb();
		logLoginEvent(name, "account-recovered", "Recovered using backup code");

		const accountVersion = user.accountVersion || 1;
		const isLegacy = accountVersion < 2;
		return sendJson(res, 200, {
			ok: true,
			username: name,
			email: name,
			isAdmin: isAdminAccount(name),
			status: accessOf(name),
			accountVersion,
			isLegacy,
			needsMigration: isLegacy,
		}, { "Set-Cookie": sessionCookie });
	}

	if (req.method === "POST" && (pathname === "/api/auth/recovery-codes/regenerate" || pathname === "/api/auth/recovery-codes")) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		if (rateLimited("regen-codes:" + session.email, 10, 15 * 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many attempts. Try again later." });
		}
		const user = db.users[session.email];
		const password = typeof body?.password === "string" ? body.password : "";
		if (!user || !checkPassword(password, user.password)) {
			return sendJson(res, 401, { error: "Your password is wrong." });
		}
		const { plaintext: recoveryCodes, hashed: hashedRecoveryCodes } = generateRecoveryCodes(8);
		user.recoveryCodes = hashedRecoveryCodes;
		appendSecurityLog(user, "recovery-codes-regenerated", "Generated 8 new backup codes", ip);
		saveDb();
		return sendJson(res, 200, { ok: true, recoveryCodes });
	}

	if (req.method === "POST" && pathname === "/api/auth/profile") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const displayName = typeof body?.displayName === "string" ? body.displayName.trim().slice(0, 32) : (user.displayName || "");
		if (displayName && isImpersonatingUsername(displayName, user.email)) {
			return sendJson(res, 403, { error: "That display name is reserved and cannot be used." });
		}
		const bio = typeof body?.bio === "string" ? applyHardFilter(body.bio.trim().slice(0, 160)).text : (user.bio || "");
		const recoveryEmail = typeof body?.recoveryEmail === "string" ? body.recoveryEmail.trim().slice(0, 120) : (user.recoveryEmail || "");
		if (recoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recoveryEmail)) {
			return sendJson(res, 400, { error: "Enter a valid recovery email address." });
		}
		user.displayName = displayName;
		user.chatV2DisplayName = displayName;
		user.bio = bio;
		user.recoveryEmail = recoveryEmail;
		appendSecurityLog(user, "profile-updated", "Updated profile details", ip);
		saveDb();
		return sendJson(res, 200, { ok: true, displayName, bio, recoveryEmail });
	}

	// ----- contact threads: a user writes in, admins reply, the user can answer back -----

	if (req.method === "POST" && pathname === "/api/contact") {
		if (rateLimited("contact:" + ip, 10, 60 * 60 * 1000)) {
			return sendJson(res, 429, { error: "You have sent several messages recently. Please try again later." });
		}
		const text = typeof body?.message === "string" ? body.message.trim() : "";
		if (text.length < 10 || text.length > 2000) return sendJson(res, 400, { error: "Messages must be 10 to 2000 characters." });
		const session = sessionFor(req);
		const name = session ? session.email : typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
		if (!name || !db.users[name]) return sendJson(res, 400, { error: "Enter the username of your account." });
		const now = Date.now();
		const thread = {
			id: crypto.randomBytes(5).toString("hex"),
			user: name,
			subject: typeof body?.subject === "string" ? body.subject.trim().slice(0, 120) : "",
			status: "open",
			createdAt: now,
			updatedAt: now,
			unreadForUser: false,
			unreadForAdmin: true,
			messages: [{ from: "user", author: name, text, at: now }],
		};
		db.contacts.unshift(thread);
		audit(name, "contact-opened", thread.id);
		saveDb();
		return sendJson(res, 201, { ok: true, id: thread.id });
	}

	if (req.method === "GET" && pathname === "/api/contact") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in to see your messages." });
		const threads = db.contacts.filter((t) => t.user === session.email);
		for (const t of threads) t.unreadForUser = false;
		saveDb();
		return sendJson(res, 200, { threads });
	}

	const userReplyMatch = pathname.match(/^\/api\/contact\/([a-f0-9]{10})\/reply$/);
	if (req.method === "POST" && userReplyMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in first." });
		const thread = db.contacts.find((t) => t.id === userReplyMatch[1] && t.user === session.email);
		if (!thread) return sendJson(res, 404, { error: "That conversation no longer exists." });
		const text = typeof body?.text === "string" ? body.text.trim() : "";
		if (text.length < 1 || text.length > 2000) return sendJson(res, 400, { error: "Replies must be 1 to 2000 characters." });
		const now = Date.now();
		thread.messages.push({ from: "user", author: session.email, text, at: now });
		thread.unreadForAdmin = true;
		thread.status = "open";
		thread.updatedAt = now;
		saveDb();
		return sendJson(res, 201, { ok: true });
	}

	// ----- sessions -----

	if (req.method === "GET" && pathname === "/api/sessions") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const list = Object.entries(db.sessions)
			.filter(([, s]) => s.email === session.email)
			.map(([key, s]) => ({
				id: key.slice(0, 16),
				current: key === session.key,
				device: s.device || "Unknown device",
				ua: s.ua || "",
				ip: s.ip || "",
				createdAt: s.createdAt || 0,
				lastSeen: s.lastSeen || 0,
			}))
			.sort((a, b) => b.lastSeen - a.lastSeen);
		return sendJson(res, 200, { sessions: list });
	}

	if (req.method === "POST" && pathname === "/api/sessions/revoke-others") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		for (const [key, s] of Object.entries(db.sessions)) {
			if (s.email === session.email && key !== session.key) delete db.sessions[key];
		}
		appendSecurityLog(db.users[session.email], "sessions-revoked", "Signed out other devices", ip);
		saveDb();
		return sendJson(res, 200, { ok: true });
	}

	const sessionMatch = pathname.match(/^\/api\/sessions\/([a-f0-9]{16})$/);
	if (req.method === "DELETE" && sessionMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const key = Object.keys(db.sessions).find((k) => k.startsWith(sessionMatch[1]) && db.sessions[k].email === session.email);
		if (!key) return sendJson(res, 404, { error: "That session no longer exists." });
		delete db.sessions[key];
		saveDb();
		return sendJson(res, 200, { ok: true });
	}

	// ----- trusted devices -----

	if (req.method === "GET" && pathname === "/api/devices") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const currentDeviceId = parseCookies(req.headers.cookie)[DEVICE_COOKIE] || null;
		const devices = Object.entries(user.devices || {})
			.map(([id, d]) => ({ id, ...d, current: id === currentDeviceId }))
			.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
		return sendJson(res, 200, { currentDeviceId, devices });
	}

	const deviceTrustMatch = pathname.match(/^\/api\/devices\/([^/]+)\/trust$/);
	if (req.method === "POST" && deviceTrustMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const deviceId = safeDecode(deviceTrustMatch[1]);
		if (!deviceId || !user.devices?.[deviceId]) {
			return sendJson(res, 404, { error: "Device not found." });
		}
		const trusted = Boolean(body?.trusted);
		user.devices[deviceId].id = deviceId;
		user.devices[deviceId].trusted = trusted;
		if (typeof body?.label === "string") {
			user.devices[deviceId].label = body.label.trim().slice(0, 40);
		}
		appendSecurityLog(
			user,
			trusted ? "device-trusted" : "device-untrusted",
			user.devices[deviceId].label || user.devices[deviceId].ua || deviceId,
			ip
		);
		saveDb();
		return sendJson(res, 200, { ok: true, device: user.devices[deviceId] });
	}

	const deviceDeleteMatch = pathname.match(/^\/api\/devices\/([^/]+)$/);
	if (req.method === "DELETE" && deviceDeleteMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const deviceId = safeDecode(deviceDeleteMatch[1]);
		if (!deviceId || !user.devices?.[deviceId]) {
			return sendJson(res, 404, { error: "Device not found." });
		}
		const detail = user.devices[deviceId].label || user.devices[deviceId].ua || deviceId;
		delete user.devices[deviceId];
		appendSecurityLog(user, "device-removed", detail, ip);
		saveDb();
		return sendJson(res, 200, { ok: true });
	}

	// ----- saved state -----

	if (pathname === "/api/state") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];

		if (req.method === "GET") return sendJson(res, 200, { state: user.state, updatedAt: user.stateUpdatedAt || 0 });
		if (req.method === "PUT") {
			if (!body || typeof body.state !== "object" || Array.isArray(body.state)) {
				return sendJson(res, 400, { error: "Expected a state object." });
			}
			user.state = body.state;
			user.stateUpdatedAt = Date.now();
			saveDb();
			return sendJson(res, 200, { ok: true, updatedAt: user.stateUpdatedAt });
		}
	}

	// ----- per-app game/app data, saved under the account -----
	// Store apps keep their storage.* data here (localStorage on the device is only a cache).
	const appDataMatch = pathname.match(/^\/api\/appdata\/([a-f0-9]{8,64})$/);
	if (appDataMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 401, { error: "Not signed in." });
		const appId = appDataMatch[1];
		if (req.method === "GET") {
			return sendJson(res, 200, { data: (user.appData && user.appData[appId]) || {} });
		}
		if (req.method === "PUT") {
			if (!body || typeof body.data !== "object" || body.data === null || Array.isArray(body.data)) {
				return sendJson(res, 400, { error: "Expected a data object." });
			}
			if (JSON.stringify(body.data).length > 200 * 1024) {
				return sendJson(res, 413, { error: "App data exceeds 200 KB." });
			}
			user.appData ||= {};
			user.appData[appId] = body.data;
			saveDb();
			return sendJson(res, 200, { ok: true });
		}
	}

	// ----- account export -----

	if (req.method === "GET" && pathname === "/api/account/export") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const { password: _pw, recoveryCodes, securityLog, devices, ...profileRest } = user;
		const profile = {
			username: session.email,
			...profileRest,
			recoveryCodesRemaining: (recoveryCodes || []).filter((c) => !c.usedAt).length,
		};
		const exportPayload = {
			exportedAt: Date.now(),
			profile,
			securityLog: securityLog || [],
			devices: devices || {},
			osSync: db.osSync?.[session.email] || null,
			browserState: db.browserState?.[session.email] || null,
			files: Object.values(db.files?.items || {}).filter(
				(it) => it.owner === session.email || (it.sharedWith || []).includes(session.email)
			),
			aiChats: db.ai?.chats?.[session.email] || [],
			chatHistory: {
				channels: (db.chatV2?.messages || []).filter(
					(m) => !m.deleted && (m.sender === session.email || m.author === session.email || m.from === session.email)
				),
				dms: (db.chatV2?.dmMessages || []).filter(
					(m) => !m.deleted && (m.sender === session.email || m.to === session.email || m.from === session.email)
				),
				legacy: (db.chat?.messages || []).filter(
					(m) => m.sender === session.email || m.user === session.email || m.from === session.email
				),
			},
		};
		const safeUser = session.email.replace(/[^a-z0-9._-]/gi, "_");
		return sendJson(res, 200, exportPayload, {
			"Content-Disposition": `attachment; filename="mathlab-export-${safeUser}.json"`,
		});
	}

	// ----- game leaderboards & achievements -----

	if (req.method === "GET" && pathname === "/api/games/leaderboard") {
		const game = (url.searchParams.get("game") || "").toLowerCase();
		db.leaderboards ||= { snake: [], "2048": [], minesweeper: [], typing: [], flappy: [], breakout: [], reaction: [], memory: [] };
		if (game) {
			if (!GAME_NAMES.has(game)) return sendJson(res, 400, { error: "Invalid game." });
			return sendJson(res, 200, { game, scores: db.leaderboards[game] || [], leaderboards: db.leaderboards });
		}
		return sendJson(res, 200, { leaderboards: db.leaderboards });
	}

	if (req.method === "POST" && pathname === "/api/games/score") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[session.email];
		if (!user) return sendJson(res, 404, { error: "Account not found." });
		const game = typeof body?.game === "string" ? body.game.trim().toLowerCase() : "";
		if (!GAME_NAMES.has(game)) return sendJson(res, 400, { error: "Invalid game." });
		const score = Number(body?.score);
		if (!Number.isFinite(score) || score < 0) return sendJson(res, 400, { error: "Valid non-negative score required." });

		db.leaderboards ||= { snake: [], "2048": [], minesweeper: [], typing: [], flappy: [], breakout: [], reaction: [], memory: [] };
		db.leaderboards[game] ||= [];
		db.leaderboards[game].push({ username: session.email, score, at: Date.now() });
		db.leaderboards[game].sort((a, b) => b.score - a.score || a.at - b.at);
		if (db.leaderboards[game].length > 20) db.leaderboards[game].length = 20;

		awardAchievement(user, "Gamer");
		if (game === "typing" && score >= 60) awardAchievement(user, "Speed Typer");
		if (game === "typing" && score >= 80) awardAchievement(user, "Typing Pro");
		if (game === "reaction" && score >= 780) awardAchievement(user, "Reflex Master");
		if ((game === "2048" && score >= 2048) || (game === "minesweeper" && score >= 100)) {
			awardAchievement(user, "Puzzle Master");
		}
		const gamesWithTopScore = [...GAME_NAMES].filter((g) =>
			Array.isArray(db.leaderboards[g]) && db.leaderboards[g].some((entry) => entry.username === session.email)
		).length;
		if (gamesWithTopScore >= 3) awardAchievement(user, "Arcade Legend");
		saveDb();
		return sendJson(res, 200, {
			ok: true,
			game,
			leaderboard: db.leaderboards[game],
			achievements: user.achievements || [],
		});
	}

	// ----- account deletion -----

	if (req.method === "DELETE" && pathname === "/api/account") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		deleteUserData(session.email);
		audit(session.email, "account-deleted-by-user", session.email);
		saveDb();
		return sendJson(res, 200, { ok: true }, { "Set-Cookie": `${SESSION_COOKIE}=; ${cookieFlags()}; Max-Age=0` });
	}

	// ----- community extensions -----

	if (req.method === "GET" && pathname === "/api/extensions") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in to browse extensions." });
		const list = Object.values(db.extensions)
			.filter((ext) => !db.users[ext.author]?.suspended)
			.sort((a, b) => b.updatedAt - a.updatedAt)
			.map(publicExtension);
		return sendJson(res, 200, { extensions: list });
	}

	if (req.method === "POST" && pathname === "/api/extensions") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in to publish extensions." });
		const result = validateExtension(body);
		if (result.error) return sendJson(res, 400, { error: result.error });

		const id = crypto.randomBytes(6).toString("hex");
		const now = Date.now();
		db.extensions[id] = { id, author: session.email, createdAt: now, updatedAt: now, ...result.value };
		saveDb();
		return sendJson(res, 201, { extension: db.extensions[id] });
	}

	const extMatch = pathname.match(/^\/api\/extensions\/([a-f0-9]{12})$/);
	if (extMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in first." });
		const id = extMatch[1];
		const ext = db.extensions[id];
		if (!ext) return sendJson(res, 404, { error: "That extension no longer exists." });

		if (req.method === "GET") return sendJson(res, 200, { extension: ext });
		if (req.method === "PUT" || req.method === "DELETE") {
			if (ext.author !== session.email && !session.isAdmin) {
				return sendJson(res, 403, { error: "Only the author can change this extension." });
			}
			if (req.method === "DELETE") {
				delete db.extensions[id];
				audit(session.email, "extension-deleted", ext.name);
				saveDb();
				return sendJson(res, 200, { ok: true });
			}
			const result = validateExtension(body);
			if (result.error) return sendJson(res, 400, { error: result.error });
			Object.assign(ext, result.value, { updatedAt: Date.now() });
			saveDb();
			return sendJson(res, 200, { extension: ext });
		}
	}

	const reportMatch = pathname.match(/^\/api\/extensions\/([a-f0-9]{12})\/report$/);
	if (req.method === "POST" && reportMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in to report." });
		const id = reportMatch[1];
		if (!db.extensions[id]) return sendJson(res, 404, { error: "That extension no longer exists." });
		const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
		if (!reason) return sendJson(res, 400, { error: "Give a short reason." });
		db.reports.push({ id: crypto.randomBytes(4).toString("hex"), extensionId: id, reporter: session.email, reason, createdAt: Date.now(), status: "open" });
		saveDb();
		return sendJson(res, 201, { ok: true });
	}

	// ----- admin (every request is checked on the server) -----

	if (req.method === "GET" && pathname === "/api/blocklist") {
		return sendJson(res, 200, {
			entries: (db.blocklist || []).map((e) => ({ host: e.host, reason: e.reason, policyName: e.policyName, ruleType: e.ruleType, category: e.category })),
			unlocked: unlockedList(),
		});
	}
	if (req.method === "GET" && pathname === "/api/pages") {
		return sendJson(res, 200, { pages: db.customPages || [] });
	}
	if (req.method === "POST" && pathname === "/api/blocklist/bypass") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in to unblock a site." });
		const host = normalizeHost(body?.host);
		if (!host || !hostBlocked(host, BLOCKED_HOSTNAME_PATTERNS, db.blocklist || [])) {
			return sendJson(res, 400, { error: "That site is not blocked." });
		}
		if (!db.bypassCode) return sendJson(res, 403, { error: "The admins have not set a bypass code." });
		if (!bypassAttemptAllowed(session.email)) {
			return sendJson(res, 429, { error: "Too many wrong codes. Wait 10 minutes and try again." });
		}
		if (!checkCode(String(body?.code || ""), db.bypassCode)) {
			recordBypassFailure(session.email);
			return sendJson(res, 403, { error: "Wrong bypass code." });
		}
		clearBypassFailures(session.email);
		unlockHost(host);
		refreshBlocklist();
		audit(session.email, "blocklist-bypass", host);
		saveDb();
		return sendJson(res, 200, { ok: true, minutes: 30 });
	}

	if (pathname.startsWith("/api/mod/")) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const isMod = session.isAdmin || db.users[session.email]?.role === "mod";
		if (!isMod) return sendJson(res, 403, { error: "Moderators only." });

		if (req.method === "GET" && pathname === "/api/mod/overview") {
			const users = Object.entries(db.users || {}).map(([email, u]) => ({
				username: email,
				role: u.role || (isAdminAccount(email) ? "admin" : "member"),
				suspended: !!u.suspended,
				banned: !!u.banned,
				locked: !!(u.lockedUntil && u.lockedUntil > Date.now()),
				mutedUntil: db.chatV2?.mutes?.[email]?.until || 0,
				lastSignInAt: u.lastSignInAt || 0,
			}));
			return sendJson(res, 200, {
				users,
				reports: (db.reports || []).slice(0, 50),
				contacts: (db.contacts || []).slice(0, 50),
				feedback: (db.feedback || []).slice(-30).reverse(),
				flags: (db.ai?.flags || []).slice(0, 50),
			});
		}

		const modUserMatch = pathname.match(/^\/api\/mod\/users\/([^/]+)\/action$/);
		if (req.method === "POST" && modUserMatch) {
			const target = (safeDecode(modUserMatch[1]) || "").toLowerCase();
			const user = db.users[target];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			if (isAdminAccount(target)) return sendJson(res, 403, { error: "Cannot moderate an administrator." });
			const action = String(body?.action || "");
			const reason = String(body?.reason || "Moderator action").trim().slice(0, 300);
			if (action === "warn") {
				user.notices ??= [];
				user.notices.unshift({ id: crypto.randomBytes(8).toString("hex"), from: "moderator", text: reason, at: Date.now() });
			} else if (action === "mute") {
				const mins = Math.max(1, Math.min(1440, Number(body?.minutes) || 15));
				db.chatV2 ??= {};
				db.chatV2.mutes ??= {};
				db.chatV2.mutes[target] = { until: Date.now() + mins * 60000, reason, by: session.email, at: Date.now() };
			} else if (action === "unmute") {
				if (db.chatV2?.mutes) delete db.chatV2.mutes[target];
			} else if (action === "unlock") {
				user.failedLogins = 0;
				delete user.lockedUntil;
			} else if (action === "kick") {
				disconnectUserSockets(target);
			} else if (action === "suspend") {
				user.suspended = true;
				disconnectUserSockets(target);
			} else if (action === "unsuspend") {
				user.suspended = false;
			} else {
				return sendJson(res, 400, { error: "Unknown moderator action." });
			}
			appendSecurityLog(user, `mod-${action}`, `${session.email}: ${reason}`, ip);
			audit(session.email, `mod-${action}`, `${target}: ${reason}`);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		const modReportMatch = pathname.match(/^\/api\/mod\/reports\/([^/]+)\/resolve$/);
		if (req.method === "POST" && modReportMatch) {
			const rep = (db.reports || []).find((r) => r.id === modReportMatch[1]);
			if (!rep) return sendJson(res, 404, { error: "Report not found." });
			rep.status = body?.action === "remove" ? "removed" : "dismissed";
			rep.resolvedBy = session.email;
			rep.resolvedAt = Date.now();
			audit(session.email, `mod-report-${rep.status}`, rep.id);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		const modContactMatch = pathname.match(/^\/api\/mod\/contacts\/([a-f0-9]{10})\/reply$/);
		if (req.method === "POST" && modContactMatch) {
			const thread = (db.contacts || []).find((t) => t.id === modContactMatch[1]);
			if (!thread) return sendJson(res, 404, { error: "Thread not found." });
			const text = typeof body?.text === "string" ? body.text.trim() : "";
			if (!text || text.length > 2000) return sendJson(res, 400, { error: "Reply must be 1 to 2000 characters." });
			thread.messages.push({ from: "mod", author: session.email, text, at: Date.now() });
			thread.unreadForUser = true;
			thread.unreadForAdmin = false;
			thread.updatedAt = Date.now();
			audit(session.email, "mod-contact-reply", thread.id);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		return sendJson(res, 404, { error: "Unknown moderator endpoint." });
	}

	// ----- MathPoints Shop, Daily Streak, Lucky Wheel, Raffles -----
	if (pathname.startsWith("/api/shop/")) {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		try {
			if (req.method === "POST" && pathname === "/api/shop/daily-claim") {
				return sendJson(res, 200, shop.dailyClaim(me.email));
			}
			if (req.method === "POST" && pathname === "/api/shop/wheel-spin") {
				return sendJson(res, 200, shop.wheelSpin(me.email));
			}
			if (req.method === "GET" && pathname === "/api/shop/state") {
				return sendJson(res, 200, shop.getState(me.email));
			}
			if (req.method === "POST" && pathname === "/api/shop/buy") {
				return sendJson(res, 200, shop.buyItem(me.email, body || {}));
			}
			if (req.method === "POST" && pathname === "/api/shop/raffles/enter") {
				return sendJson(res, 200, shop.enterRaffle(me.email, body || {}));
			}
		} catch (err) {
			return sendJson(res, err.statusCode || 400, {
				error: err.message || "Shop request failed.",
				...(err.nextFreeSpinAt ? { nextFreeSpinAt: err.nextFreeSpinAt } : {}),
			});
		}
		return sendJson(res, 404, { error: "Unknown shop endpoint." });
	}

	// ----- Game Requests & Broken-Game Reports -----
	if (req.method === "POST" && pathname === "/api/games/report") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const type = body?.type === "broken" ? "broken" : body?.type === "request" ? "request" : null;
		if (!type) return sendJson(res, 400, { error: "type must be 'request' or 'broken'." });
		const gameTitle = typeof body?.gameTitle === "string" ? body.gameTitle.trim().slice(0, 120) : "";
		if (!gameTitle) return sendJson(res, 400, { error: "gameTitle is required." });
		const details = typeof body?.details === "string" ? body.details.trim().slice(0, 1000) : "";
		const gameId = typeof body?.gameId === "string" && body.gameId.trim() ? body.gameId.trim().slice(0, 80) : null;
		const now = Date.now();
		const report = {
			id: crypto.randomBytes(8).toString("hex"),
			type,
			gameId,
			gameTitle,
			details,
			username: me.email,
			status: "open",
			createdAt: now,
		};
		db.gameReports ??= [];
		db.gameReports.unshift(report);
		saveDb();
		webhooks.dispatch("mod-logs", {
			title: type === "broken" ? "Broken Game Report" : "Game Request",
			description: details || "(no details)",
			fields: [
				{ name: "Game", value: gameTitle, inline: true },
				{ name: "User", value: me.email, inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
			],
			timestamp: now,
		});
		return sendJson(res, 201, { ok: true, report });
	}

	// ----- Community Themes & Icon Packs -----
	if (req.method === "GET" && pathname === "/api/themes") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const themes = [...(db.themes || [])].sort(
			(a, b) => (b.installs || 0) - (a.installs || 0) || (b.createdAt || 0) - (a.createdAt || 0)
		);
		return sendJson(res, 200, { themes });
	}

	if (req.method === "POST" && pathname === "/api/themes") {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const HEX_RE = /^#[0-9a-f]{6}$/i;
		const name = typeof body?.name === "string" ? body.name.trim().slice(0, 60) : "";
		if (!name) return sendJson(res, 400, { error: "Theme name is required." });
		const description = typeof body?.description === "string" ? body.description.trim().slice(0, 240) : "";
		const wallpaperName = typeof body?.wallpaperName === "string" ? body.wallpaperName.trim().slice(0, 60) : "";

		const accentColor = typeof body?.accentColor === "string" ? body.accentColor.trim() : "";
		const bgColor = typeof body?.bgColor === "string" ? body.bgColor.trim() : "";
		const surfaceColor = typeof body?.surfaceColor === "string" ? body.surfaceColor.trim() : "";
		const textColor = typeof body?.textColor === "string" ? body.textColor.trim() : "";
		if (!HEX_RE.test(accentColor) || !HEX_RE.test(bgColor) || !HEX_RE.test(surfaceColor) || !HEX_RE.test(textColor)) {
			return sendJson(res, 400, { error: "All theme colors must be valid 6-digit hex colors (e.g. #8ab4f8)." });
		}

		const rawBlur = body?.glassBlur ?? 12;
		const glassBlur = Number(rawBlur);
		if (!Number.isFinite(glassBlur) || glassBlur < 0 || glassBlur > 24) {
			return sendJson(res, 400, { error: "glassBlur must be between 0 and 24." });
		}

		const cornerRadius = typeof body?.cornerRadius === "string" ? body.cornerRadius.trim() : "rounded";
		if (!["sharp", "rounded", "pill"].includes(cornerRadius)) {
			return sendJson(res, 400, { error: "cornerRadius must be sharp, rounded, or pill." });
		}

		const iconPack = typeof body?.iconPack === "string" ? body.iconPack.trim() : "default";
		if (!["default", "monochrome", "vibrant"].includes(iconPack)) {
			return sendJson(res, 400, { error: "iconPack must be default, monochrome, or vibrant." });
		}

		const optionalHex = (val) => (typeof val === "string" ? val.trim() : "");
		const borderColor = optionalHex(body?.borderColor);
		const mutedTextColor = optionalHex(body?.mutedTextColor);
		const shelfBgColor = optionalHex(body?.shelfBgColor);
		const windowTitlebarColor = optionalHex(body?.windowTitlebarColor);
		for (const [label, val] of [
			["borderColor", borderColor],
			["mutedTextColor", mutedTextColor],
			["shelfBgColor", shelfBgColor],
			["windowTitlebarColor", windowTitlebarColor],
		]) {
			if (val && !HEX_RE.test(val)) {
				return sendJson(res, 400, { error: `${label} must be a valid 6-digit hex color (e.g. #8ab4f8).` });
			}
		}

		const windowShadow = typeof body?.windowShadow === "string" && body.windowShadow.trim() ? body.windowShadow.trim() : "soft";
		if (!["none", "soft", "deep"].includes(windowShadow)) {
			return sendJson(res, 400, { error: "windowShadow must be none, soft, or deep." });
		}

		const rawDim = body?.wallpaperDim ?? 0;
		const wallpaperDim = Number(rawDim);
		if (!Number.isFinite(wallpaperDim) || wallpaperDim < 0 || wallpaperDim > 60) {
			return sendJson(res, 400, { error: "wallpaperDim must be between 0 and 60." });
		}

		const fontFamily = typeof body?.fontFamily === "string" && body.fontFamily.trim() ? body.fontFamily.trim() : "default";
		if (!["default", "rounded", "mono"].includes(fontFamily)) {
			return sendJson(res, 400, { error: "fontFamily must be default, rounded, or mono." });
		}

		const VALID_ANIMATED_WALLPAPERS = [
			"", "waves", "starfield", "sky", "aurora", "matrix",
			"bokeh", "synthwave", "fireflies", "snowfall", "lights", "fireworks",
		];
		const animatedWallpaper = typeof body?.animatedWallpaper === "string" ? body.animatedWallpaper.trim() : "";
		if (!VALID_ANIMATED_WALLPAPERS.includes(animatedWallpaper)) {
			return sendJson(res, 400, { error: "animatedWallpaper must be empty or a valid dynamic wallpaper preset." });
		}

		let wallpaperCss = typeof body?.wallpaperCss === "string" ? body.wallpaperCss.trim().slice(0, 500) : "";
		if (wallpaperCss) {
			const forbidden = /[;{}<>\\]|url\s*\(|expression\s*\(|javascript:|var\s*\(|\/\*/i;
			const safeHex = /^#[0-9a-f]{3,8}$/i;
			const safeGradient = /^(linear|radial)-gradient\(\s*[a-zA-Z0-9\s,%.#()-]+\s*\)$/i;
			if (forbidden.test(wallpaperCss) || (!safeHex.test(wallpaperCss) && !safeGradient.test(wallpaperCss))) {
				return sendJson(res, 400, { error: "wallpaperCss must be a safe linear-gradient(...), radial-gradient(...), or hex color." });
			}
		}

		// Custom app icons: { [appId]: data:image/...;base64,... }
		const CUSTOM_ICON_RE = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
		let customIcons;
		if (body?.customIcons !== undefined && body?.customIcons !== null) {
			if (typeof body.customIcons !== "object" || Array.isArray(body.customIcons)) {
				return sendJson(res, 400, { error: "customIcons must be an object mapping appId to data URL." });
			}
			const entries = Object.entries(body.customIcons);
			if (entries.length > 30) {
				return sendJson(res, 400, { error: "customIcons supports at most 30 entries." });
			}
			customIcons = {};
			for (const [appId, dataUrl] of entries) {
				if (!/^[a-zA-Z0-9_-]{1,40}$/.test(appId)) {
					return sendJson(res, 400, { error: `Invalid appId "${appId}" in customIcons.` });
				}
				if (typeof dataUrl !== "string" || dataUrl.length > 220000 || !CUSTOM_ICON_RE.test(dataUrl)) {
					return sendJson(res, 400, { error: `Invalid or oversized icon data URL for "${appId}" (max 220,000 chars).` });
				}
				customIcons[appId] = dataUrl;
			}
		}

		// Optional uploaded wallpaper image data URL
		const WALLPAPER_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
		let wallpaperImage = "";
		if (typeof body?.wallpaperImage === "string" && body.wallpaperImage.trim()) {
			const wpImg = body.wallpaperImage.trim();
			if (wpImg.length > 2000000 || !WALLPAPER_IMG_RE.test(wpImg)) {
				return sendJson(res, 400, { error: "wallpaperImage must be a valid png/jpeg/webp/gif/svg base64 data URL (max 2,000,000 chars)." });
			}
			wallpaperImage = wpImg;
		}

		const windowOpacity = body?.windowOpacity === undefined ? 1 : Number(body.windowOpacity);
		if (!Number.isFinite(windowOpacity) || windowOpacity < 0.65 || windowOpacity > 1) {
			return sendJson(res, 400, { error: "windowOpacity must be between 0.65 and 1." });
		}

		const shelfOpacity = body?.shelfOpacity === undefined ? 0.9 : Number(body.shelfOpacity);
		if (!Number.isFinite(shelfOpacity) || shelfOpacity < 0.3 || shelfOpacity > 1) {
			return sendJson(res, 400, { error: "shelfOpacity must be between 0.3 and 1." });
		}

		const shelfStyle = typeof body?.shelfStyle === "string" && body.shelfStyle.trim() ? body.shelfStyle.trim() : "bar";
		if (!["bar", "floating", "pill"].includes(shelfStyle)) {
			return sendJson(res, 400, { error: "shelfStyle must be bar, floating, or pill." });
		}

		const windowBorderWidth = body?.windowBorderWidth === undefined ? 1 : Number(body.windowBorderWidth);
		if (!Number.isFinite(windowBorderWidth) || windowBorderWidth < 0 || windowBorderWidth > 3) {
			return sendJson(res, 400, { error: "windowBorderWidth must be between 0 and 3." });
		}

		const accentGlow = Boolean(body?.accentGlow);

		const uiAnimationSpeed = typeof body?.uiAnimationSpeed === "string" && body.uiAnimationSpeed.trim()
			? body.uiAnimationSpeed.trim()
			: "normal";
		if (!["normal", "snappy", "calm", "off"].includes(uiAnimationSpeed)) {
			return sendJson(res, 400, { error: "uiAnimationSpeed must be normal, snappy, calm, or off." });
		}

		let tags;
		if (body?.tags !== undefined && body?.tags !== null) {
			if (!Array.isArray(body.tags)) {
				return sendJson(res, 400, { error: "tags must be an array of short strings." });
			}
			tags = body.tags
				.slice(0, 6)
				.map((t) => (typeof t === "string" ? t.trim().slice(0, 24) : ""))
				.filter(Boolean);
		}

		// Optional sanitized component CSS overrides
		let customCss = "";
		if (typeof body?.customCss === "string" && body.customCss.trim()) {
			if (body.customCss.length > 16384) {
				return sendJson(res, 400, { error: "customCss exceeds 16 KB limit." });
			}
			customCss = sanitizeThemeCss(body.customCss);
		}

		const titlebarStyle = typeof body?.titlebarStyle === "string" && body.titlebarStyle.trim()
			? body.titlebarStyle.trim()
			: "chromeos";
		if (!["chromeos", "macos", "retro"].includes(titlebarStyle)) {
			return sendJson(res, 400, { error: "titlebarStyle must be chromeos, macos, or retro." });
		}

		const soundPack = typeof body?.soundPack === "string" && body.soundPack.trim()
			? body.soundPack.trim()
			: "default";
		if (!["default", "retro", "chime", "soft", "cyber"].includes(soundPack)) {
			return sendJson(res, 400, { error: "soundPack must be default, retro, chime, soft, or cyber." });
		}

		const SOUND_URL_RE = /^data:audio\/(mpeg|mp3|wav|ogg|webm);base64,[A-Za-z0-9+/=]+$/i;
		let soundUrls;
		if (body?.soundUrls !== undefined && body?.soundUrls !== null) {
			if (typeof body.soundUrls !== "object" || Array.isArray(body.soundUrls)) {
				return sendJson(res, 400, { error: "soundUrls must be an object." });
			}
			soundUrls = {};
			for (const [key, val] of Object.entries(body.soundUrls)) {
				if (!["notify", "open", "click", "success"].includes(key)) {
					return sendJson(res, 400, { error: `Invalid sound key "${key}".` });
				}
				if (typeof val !== "string" || val.length > 350000 || !SOUND_URL_RE.test(val)) {
					return sendJson(res, 400, { error: `Invalid or oversized audio data URL for "${key}".` });
				}
				soundUrls[key] = val;
			}
		}

		const cursorPack = typeof body?.cursorPack === "string" && body.cursorPack.trim()
			? body.cursorPack.trim()
			: "default";
		if (!["default", "crosshair", "neon-dot", "retro-arrow"].includes(cursorPack)) {
			return sendJson(res, 400, { error: "cursorPack must be default, crosshair, neon-dot, or retro-arrow." });
		}

		const CURSOR_IMG_RE = /^data:image\/(png|svg\+xml|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/i;
		let cursorImage = "";
		if (typeof body?.cursorImage === "string" && body.cursorImage.trim()) {
			const cImg = body.cursorImage.trim();
			if (cImg.length > 90000 || !CURSOR_IMG_RE.test(cImg)) {
				return sendJson(res, 400, { error: "cursorImage must be a valid png/svg/webp/cur base64 data URL (max 90,000 chars)." });
			}
			cursorImage = cImg;
		}

		const bootBgColor = optionalHex(body?.bootBgColor);
		const bootAccentColor = optionalHex(body?.bootAccentColor);
		const lockCardColor = optionalHex(body?.lockCardColor);
		for (const [label, val] of [
			["bootBgColor", bootBgColor],
			["bootAccentColor", bootAccentColor],
			["lockCardColor", lockCardColor],
		]) {
			if (val && !HEX_RE.test(val)) {
				return sendJson(res, 400, { error: `${label} must be a valid 6-digit hex color.` });
			}
		}
		const bootTagline = typeof body?.bootTagline === "string" ? body.bootTagline.trim().slice(0, 80) : "";

		let lockBgCss = typeof body?.lockBgCss === "string" ? body.lockBgCss.trim().slice(0, 500) : "";
		if (lockBgCss) {
			const forbidden = /[;{}<>\\]|url\s*\(|expression\s*\(|javascript:|var\s*\(|\/\*/i;
			const safeHex = /^#[0-9a-f]{3,8}$/i;
			const safeGradient = /^(linear|radial)-gradient\(\s*[a-zA-Z0-9\s,%.#()-]+\s*\)$/i;
			if (forbidden.test(lockBgCss) || (!safeHex.test(lockBgCss) && !safeGradient.test(lockBgCss))) {
				return sendJson(res, 400, { error: "lockBgCss must be a safe linear-gradient(...), radial-gradient(...), or hex color." });
			}
		}

		const theme = {
			id: crypto.randomBytes(8).toString("hex"),
			name,
			description,
			accentColor,
			bgColor,
			surfaceColor,
			textColor,
			borderColor,
			mutedTextColor,
			shelfBgColor,
			windowTitlebarColor,
			glassBlur: Math.round(glassBlur),
			cornerRadius,
			iconPack,
			windowShadow,
			wallpaperDim: Math.round(wallpaperDim),
			fontFamily,
			animatedWallpaper,
			wallpaperCss,
			wallpaperName,
			...(customIcons && Object.keys(customIcons).length > 0 ? { customIcons } : {}),
			...(wallpaperImage ? { wallpaperImage } : {}),
			windowOpacity: Number(windowOpacity.toFixed(2)),
			shelfOpacity: Number(shelfOpacity.toFixed(2)),
			shelfStyle,
			windowBorderWidth: Number(windowBorderWidth.toFixed(1)),
			accentGlow,
			uiAnimationSpeed,
			...(tags && tags.length > 0 ? { tags } : {}),
			...(customCss ? { customCss } : {}),
			titlebarStyle,
			soundPack,
			...(soundUrls && Object.keys(soundUrls).length > 0 ? { soundUrls } : {}),
			cursorPack,
			...(cursorImage ? { cursorImage } : {}),
			...(bootBgColor ? { bootBgColor } : {}),
			...(bootAccentColor ? { bootAccentColor } : {}),
			...(bootTagline ? { bootTagline } : {}),
			...(lockBgCss ? { lockBgCss } : {}),
			...(lockCardColor ? { lockCardColor } : {}),
			author: me.email,
			authorName: db.users[me.email]?.username || me.email,
			installs: 0,
			createdAt: Date.now(),
		};
		db.themes ??= [];
		db.themes.unshift(theme);
		saveDb();
		return sendJson(res, 201, { ok: true, theme });
	}

	const themeInstallMatch = pathname.match(/^\/api\/themes\/([a-zA-Z0-9_-]{1,64})\/install$/);
	if (req.method === "POST" && themeInstallMatch) {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const theme = (db.themes || []).find((t) => t.id === themeInstallMatch[1]);
		if (!theme) return sendJson(res, 404, { error: "Theme not found." });
		theme.installs = (theme.installs || 0) + 1;
		saveDb();
		return sendJson(res, 200, { ok: true, theme });
	}

	const themeDeleteMatch = pathname.match(/^\/api\/themes\/([a-zA-Z0-9_-]{1,64})$/);
	if (req.method === "DELETE" && themeDeleteMatch) {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		db.themes ??= [];
		const idx = db.themes.findIndex((t) => t.id === themeDeleteMatch[1]);
		if (idx === -1) return sendJson(res, 404, { error: "Theme not found." });
		const theme = db.themes[idx];
		if (theme.author !== me.email && !isAdminAccount(me.email)) {
			return sendJson(res, 403, { error: "Only the author or an admin can delete this theme." });
		}
		db.themes.splice(idx, 1);
		saveDb();
		return sendJson(res, 200, { ok: true });
	}

	// ----- Developer Theme Template ZIP Downloads & Parser (beta-gated) -----
	if (req.method === "POST" && pathname === "/api/developers/parse-zip") {
		const rawVal = typeof body?.dataBase64 === "string"
			? body.dataBase64
			: typeof body?.zipBase64 === "string"
				? body.zipBase64
				: "";
		const rawB64 = rawVal.trim();
		if (!rawB64) {
			return sendJson(res, 400, { error: "dataBase64 is required." });
		}
		const cleanB64 = rawB64.replace(/^data:[^;]+;base64,/i, "");
		let zipBuf;
		try {
			zipBuf = Buffer.from(cleanB64, "base64");
		} catch {
			return sendJson(res, 400, { error: "Invalid base64 ZIP data." });
		}
		if (!zipBuf.length) {
			return sendJson(res, 400, { error: "ZIP archive is empty." });
		}

		let entries;
		try {
			entries = extractZip(zipBuf);
		} catch (err) {
			return sendJson(res, 400, { error: err?.message || "Failed to extract ZIP archive." });
		}

		// Normalize paths and require multi-folder code project (theme.config.js + styles/tokens.css)
		const normalized = entries.map((e) => ({
			name: e.name.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, ""),
			data: e.data,
		}));

		let prefix = "";
		const configEntry = normalized.find((e) => e.name === "theme.config.js")
			|| normalized.find((e) => /^[^/]+\/theme\.config\.js$/.test(e.name));
		if (!configEntry) {
			return sendJson(res, 400, {
				error: "Themes must be a multi-folder code project (theme.config.js + styles/tokens.css), not JSON.",
			});
		}
		if (configEntry.name.includes("/")) {
			prefix = configEntry.name.slice(0, configEntry.name.indexOf("/") + 1);
		}
		const tokensEntry = normalized.find((e) => e.name === `${prefix}styles/tokens.css`);
		if (!tokensEntry) {
			return sendJson(res, 400, {
				error: "Themes must be a multi-folder code project (theme.config.js + styles/tokens.css), not JSON.",
			});
		}

		let theme = {};
		try {
			const parsed = parseThemeConfigJs(configEntry.data.toString("utf8"));
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
				return sendJson(res, 400, { error: "theme.config.js must export an object." });
			}
			const s = parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {};
			const boot = parsed.boot && typeof parsed.boot === "object" ? parsed.boot : {};
			const lock = parsed.lock && typeof parsed.lock === "object" ? parsed.lock : {};
			theme = {
				...parsed,
				...s,
				...(boot.bgColor ? { bootBgColor: boot.bgColor } : {}),
				...(boot.accentColor ? { bootAccentColor: boot.accentColor } : {}),
				...(boot.tagline ? { bootTagline: boot.tagline } : {}),
				...(lock.bgCss ? { lockBgCss: lock.bgCss } : {}),
				...(lock.cardColor ? { lockCardColor: lock.cardColor } : {}),
			};
			delete theme.settings;
			delete theme.boot;
			delete theme.lock;
		} catch (err) {
			return sendJson(res, 400, { error: `Failed to parse theme.config.js: ${err?.message || "invalid syntax"}` });
		}

		const MIME_BY_EXT = {
			png: "image/png",
			jpg: "image/jpeg",
			jpeg: "image/jpeg",
			webp: "image/webp",
			gif: "image/gif",
			svg: "image/svg+xml",
			cur: "image/x-icon",
		};
		const AUDIO_MIME = {
			mp3: "audio/mpeg",
			wav: "audio/wav",
			ogg: "audio/ogg",
			webm: "audio/webm",
		};
		const TOKEN_MAP = {
			"--os-accent": "accentColor",
			"--os-bg": "bgColor",
			"--os-surface": "surfaceColor",
			"--os-text": "textColor",
			"--os-text-muted": "mutedTextColor",
			"--os-border": "borderColor",
			"--os-shelf-bg": "shelfBgColor",
			"--os-titlebar-bg": "windowTitlebarColor",
		};

		const customIcons = {};
		const soundUrls = {};
		let iconCount = 0;

		for (const entry of normalized) {
			const rel = prefix && entry.name.startsWith(prefix) ? entry.name.slice(prefix.length) : entry.name;

			if (rel === "styles/tokens.css") {
				const cssText = entry.data.toString("utf8");
				const varRe = /(--os-[a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
				let match;
				while ((match = varRe.exec(cssText)) !== null) {
					const field = TOKEN_MAP[match[1].toLowerCase()];
					if (field) theme[field] = match[2];
				}
				continue;
			}

			if (rel === "styles/wallpaper.css") {
				const cssText = entry.data.toString("utf8");
				const bgMatch = cssText.match(/background(?:-image)?\s*:\s*([^;}{]+);/i);
				if (bgMatch && bgMatch[1]) {
					theme.wallpaperCss = bgMatch[1].trim();
				}
				continue;
			}

			if (rel === "styles/components.css") {
				if (entry.data.length > 16 * 1024) {
					return sendJson(res, 400, { error: "styles/components.css exceeds 16 KB limit." });
				}
				const sanitized = sanitizeThemeCss(entry.data.toString("utf8"));
				if (sanitized) theme.customCss = sanitized;
				continue;
			}

			const iconMatch = rel.match(/^icons\/([a-zA-Z0-9_-]{1,40})\.(png|jpg|jpeg|webp|gif|svg)$/i);
			if (iconMatch) {
				if (iconCount >= 30) {
					return sendJson(res, 400, { error: "Too many icons in ZIP (max 30)." });
				}
				if (entry.data.length > 160 * 1024) {
					return sendJson(res, 400, { error: `Icon "${iconMatch[1]}" exceeds 160 KB limit.` });
				}
				const mime = MIME_BY_EXT[iconMatch[2].toLowerCase()];
				customIcons[iconMatch[1]] = `data:${mime};base64,${entry.data.toString("base64")}`;
				iconCount++;
				continue;
			}

			const soundMatch = rel.match(/^sounds\/(notify|open|click|success)\.(mp3|wav|ogg|webm)$/i);
			if (soundMatch) {
				if (entry.data.length > 250 * 1024) {
					return sendJson(res, 400, { error: `Sound "${soundMatch[1]}" exceeds 250 KB limit.` });
				}
				const mime = AUDIO_MIME[soundMatch[2].toLowerCase()];
				soundUrls[soundMatch[1].toLowerCase()] = `data:${mime};base64,${entry.data.toString("base64")}`;
				continue;
			}

			const cursorMatch = rel.match(/^cursors\/cursor\.(png|svg|webp|cur)$/i);
			if (cursorMatch) {
				if (entry.data.length > 64 * 1024) {
					return sendJson(res, 400, { error: "cursors/cursor image exceeds 64 KB limit." });
				}
				const mime = MIME_BY_EXT[cursorMatch[1].toLowerCase()];
				theme.cursorImage = `data:${mime};base64,${entry.data.toString("base64")}`;
				continue;
			}

			const wpMatch = rel.match(/^wallpaper\.(png|jpg|jpeg|webp|gif|svg)$/i);
			if (wpMatch && !theme.wallpaperImage) {
				if (entry.data.length > 1.5 * 1024 * 1024) {
					return sendJson(res, 400, { error: "wallpaper image exceeds 1.5 MB limit." });
				}
				const mime = MIME_BY_EXT[wpMatch[1].toLowerCase()];
				theme.wallpaperImage = `data:${mime};base64,${entry.data.toString("base64")}`;
			}
		}

		if (iconCount > 0) {
			theme.customIcons = {
				...(theme.customIcons && typeof theme.customIcons === "object" && !Array.isArray(theme.customIcons) ? theme.customIcons : {}),
				...customIcons,
			};
		}
		if (Object.keys(soundUrls).length > 0) {
			theme.soundUrls = {
				...(theme.soundUrls && typeof theme.soundUrls === "object" && !Array.isArray(theme.soundUrls) ? theme.soundUrls : {}),
				...soundUrls,
			};
		}

		return sendJson(res, 200, { ok: true, theme });
	}

	if (req.method === "POST" && pathname === "/api/developers/export-zip") {
		const raw = body?.theme && typeof body.theme === "object" ? body.theme : body;
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
			return sendJson(res, 400, { error: "Theme object is required." });
		}
		const manifest = {
			name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 60) : "Custom Theme",
			description: typeof raw.description === "string" ? raw.description.trim().slice(0, 240) : "",
			wallpaperName: typeof raw.wallpaperName === "string" ? raw.wallpaperName.trim().slice(0, 60) : "Custom",
			accentColor: typeof raw.accentColor === "string" ? raw.accentColor : "#8ab4f8",
			bgColor: typeof raw.bgColor === "string" ? raw.bgColor : "#202124",
			surfaceColor: typeof raw.surfaceColor === "string" ? raw.surfaceColor : "#2d2f34",
			textColor: typeof raw.textColor === "string" ? raw.textColor : "#e8eaed",
			mutedTextColor: typeof raw.mutedTextColor === "string" ? raw.mutedTextColor : "#9aa0a6",
			borderColor: typeof raw.borderColor === "string" ? raw.borderColor : "#3c4043",
			shelfBgColor: typeof raw.shelfBgColor === "string" ? raw.shelfBgColor : (raw.bgColor || "#202124"),
			windowTitlebarColor: typeof raw.windowTitlebarColor === "string" ? raw.windowTitlebarColor : (raw.surfaceColor || "#2d2f34"),
			cornerRadius: raw.cornerRadius || "rounded",
			windowShadow: raw.windowShadow || "soft",
			glassBlur: Number(raw.glassBlur ?? 12),
			windowOpacity: Number(raw.windowOpacity ?? 1),
			shelfOpacity: Number(raw.shelfOpacity ?? 0.9),
			shelfStyle: raw.shelfStyle || "bar",
			windowBorderWidth: Number(raw.windowBorderWidth ?? 1),
			accentGlow: Boolean(raw.accentGlow),
			uiAnimationSpeed: raw.uiAnimationSpeed || "normal",
			fontFamily: raw.fontFamily || "default",
			iconPack: raw.iconPack || "default",
			titlebarStyle: raw.titlebarStyle || "chromeos",
			soundPack: raw.soundPack || "default",
			cursorPack: raw.cursorPack || "default",
			animatedWallpaper: raw.animatedWallpaper || "",
			wallpaperDim: Number(raw.wallpaperDim ?? 0),
			wallpaperCss: typeof raw.wallpaperCss === "string" ? raw.wallpaperCss : "",
		};

		const slug = manifest.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mathlabos-theme";
		const files = buildThemeTemplateFiles({ slug, manifest });

		if (typeof raw.customCss === "string" && raw.customCss.trim()) {
			const compFile = files.find((f) => f.name === "styles/components.css");
			if (compFile) compFile.content = sanitizeThemeCss(raw.customCss);
		}

		const EXT_BY_MIME = {
			"image/png": "png",
			"image/jpeg": "jpg",
			"image/jpg": "jpg",
			"image/webp": "webp",
			"image/gif": "gif",
			"image/svg+xml": "svg",
			"image/x-icon": "cur",
			"image/vnd.microsoft.icon": "cur",
			"audio/mpeg": "mp3",
			"audio/mp3": "mp3",
			"audio/wav": "wav",
			"audio/ogg": "ogg",
			"audio/webm": "webm",
		};
		const decodeDataUrl = (url) => {
			if (typeof url !== "string") return null;
			const m = url.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/i);
			if (!m) return null;
			const ext = EXT_BY_MIME[m[1].toLowerCase()];
			if (!ext) return null;
			return { ext, buf: Buffer.from(m[2], "base64") };
		};

		if (raw.customIcons && typeof raw.customIcons === "object" && !Array.isArray(raw.customIcons)) {
			for (const [appId, dataUrl] of Object.entries(raw.customIcons).slice(0, 30)) {
				if (!/^[a-zA-Z0-9_-]{1,40}$/.test(appId)) continue;
				const decoded = decodeDataUrl(dataUrl);
				if (decoded) {
					// Replace any starter template icon with the same appId to avoid duplicate ZIP entries
					for (let idx = files.length - 1; idx >= 0; idx--) {
						if (files[idx].name.startsWith(`icons/${appId}.`)) files.splice(idx, 1);
					}
					files.push({ name: `icons/${appId}.${decoded.ext}`, content: decoded.buf });
				}
			}
		}
		if (raw.soundUrls && typeof raw.soundUrls === "object" && !Array.isArray(raw.soundUrls)) {
			for (const [key, dataUrl] of Object.entries(raw.soundUrls)) {
				if (!["notify", "open", "click", "success"].includes(key)) continue;
				const decoded = decodeDataUrl(dataUrl);
				if (decoded) files.push({ name: `sounds/${key}.${decoded.ext}`, content: decoded.buf });
			}
		}
		if (typeof raw.cursorImage === "string" && raw.cursorImage.trim()) {
			const decoded = decodeDataUrl(raw.cursorImage.trim());
			if (decoded) files.push({ name: `cursors/cursor.${decoded.ext}`, content: decoded.buf });
		}
		if (typeof raw.wallpaperImage === "string" && raw.wallpaperImage.trim()) {
			const decoded = decodeDataUrl(raw.wallpaperImage.trim());
			if (decoded) {
				for (let idx = files.length - 1; idx >= 0; idx--) {
					if (files[idx].name.startsWith("wallpaper.")) files.splice(idx, 1);
				}
				files.push({ name: `wallpaper.${decoded.ext}`, content: decoded.buf });
			}
		}

		const zipBuf = createZip(files.map((f) => ({ name: `${slug}/${f.name}`, content: f.content })));
		res.writeHead(200, {
			"Content-Type": "application/zip",
			"Content-Disposition": `attachment; filename="${slug}.zip"`,
			"Content-Length": zipBuf.length,
			"Cache-Control": "no-store",
		});
		res.end(zipBuf);
		return;
	}

	if (req.method === "GET" && pathname === "/api/developers/templates") {
		return sendJson(res, 200, { templates: DEVELOPER_THEME_TEMPLATES });
	}

	if (req.method === "GET" && pathname === "/api/developers/all-templates.zip") {
		const entries = DEVELOPER_THEME_TEMPLATES.flatMap((tpl) =>
			buildThemeTemplateFiles(tpl).map((f) => ({
				name: `${tpl.slug}/${f.name}`,
				content: f.content,
			}))
		);
		const zipBuf = createZip(entries);
		res.writeHead(200, {
			"Content-Type": "application/zip",
			"Content-Disposition": 'attachment; filename="mathlabos-theme-templates.zip"',
			"Content-Length": zipBuf.length,
			"Cache-Control": "no-store",
		});
		res.end(zipBuf);
		return;
	}

	const devTemplateMatch = pathname.match(/^\/api\/developers\/templates\/([a-z0-9-]+)\.zip$/);
	if (req.method === "GET" && devTemplateMatch) {
		const tpl = DEVELOPER_THEME_TEMPLATES.find((t) => t.slug === devTemplateMatch[1]);
		if (!tpl) return sendJson(res, 404, { error: "Template not found." });
		const zipBuf = createZip(buildThemeTemplateFiles(tpl));
		res.writeHead(200, {
			"Content-Type": "application/zip",
			"Content-Disposition": `attachment; filename="${tpl.slug}.zip"`,
			"Content-Length": zipBuf.length,
			"Cache-Control": "no-store",
		});
		res.end(zipBuf);
		return;
	}

	// ----- Per-Game Cloud Save Sync -----
	const gameSaveMatch = pathname.match(/^\/api\/games\/([a-zA-Z0-9_-]{1,80})\/save$/);
	if (gameSaveMatch) {
		const me = sessionFor(req);
		if (!me) return sendJson(res, 401, { error: "Not signed in." });
		const user = db.users[me.email];
		if (!user) return sendJson(res, 404, { error: "User not found." });
		user.gameSaves ??= {};
		const gameId = gameSaveMatch[1];

		if (req.method === "GET") {
			return sendJson(res, 200, { save: user.gameSaves[gameId] || null });
		}
		if (req.method === "POST") {
			const localStorageData = body?.localStorage && typeof body.localStorage === "object" && !Array.isArray(body.localStorage)
				? body.localStorage
				: {};
			const indexedDbData = body?.indexedDb && typeof body.indexedDb === "object" && !Array.isArray(body.indexedDb)
				? body.indexedDb
				: {};
			const payload = { localStorage: localStorageData, indexedDb: indexedDbData };
			const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
			if (bytes > 2 * 1024 * 1024) {
				return sendJson(res, 413, { error: "Game save exceeds 2 MB limit." });
			}
			if (!(gameId in user.gameSaves) && Object.keys(user.gameSaves).length >= 50) {
				return sendJson(res, 400, { error: "Maximum of 50 saved games reached." });
			}
			const updatedAt = Date.now();
			user.gameSaves[gameId] = { updatedAt, ...payload };
			saveDb();
			return sendJson(res, 200, { ok: true, updatedAt });
		}
	}

	// ----- Mod/Admin Game Reports Management -----
	if (req.method === "GET" && pathname === "/api/admin/game-reports") {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const isMod = session.isAdmin || db.users[session.email]?.role === "mod";
		if (!isMod) return sendJson(res, 403, { error: "Moderators or admins only." });
		const reports = [...(db.gameReports || [])].sort((a, b) => b.createdAt - a.createdAt);
		return sendJson(res, 200, { reports });
	}

	const gameReportAdminMatch = pathname.match(/^\/api\/admin\/game-reports\/([a-f0-9]+)$/);
	if (req.method === "POST" && gameReportAdminMatch) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		const isMod = session.isAdmin || db.users[session.email]?.role === "mod";
		if (!isMod) return sendJson(res, 403, { error: "Moderators or admins only." });
		const report = (db.gameReports || []).find((r) => r.id === gameReportAdminMatch[1]);
		if (!report) return sendJson(res, 404, { error: "Report not found." });
		const status = body?.status;
		if (!["resolved", "dismissed", "open"].includes(status)) {
			return sendJson(res, 400, { error: "status must be 'resolved', 'dismissed', or 'open'." });
		}
		report.status = status;
		report.updatedAt = Date.now();
		report.updatedBy = session.email;
		audit(session.email, `game-report-${status}`, `${report.gameTitle} (${report.id})`);
		saveDb();
		return sendJson(res, 200, { ok: true, report });
	}

	if (pathname.startsWith("/api/admin/")) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Not signed in." });
		if (!session.isAdmin) return sendJson(res, 403, { error: "Admins only." });
		const actor = session.email;

		if (req.method === "GET" && pathname === "/api/admin/ai") {
			return sendJson(res, 200, aiService.getAdminState());
		}
		if (req.method === "DELETE" && pathname === "/api/admin/ai/logs") {
			const cleared = aiService.clearLogs();
			audit(actor, "admin:ai-logs-clear", "");
			return sendJson(res, 200, cleared);
		}
		const adminResolveMatch = pathname.match(/^\/api\/admin\/ai\/flags\/([a-f0-9]+)\/resolve$/);
		if (req.method === "POST" && adminResolveMatch) {
			const flag = aiService.resolveFlag(adminResolveMatch[1], actor);
			if (!flag) return sendJson(res, 404, { error: "Flag not found." });
			audit(actor, "admin:ai-flag-resolve", flag.id);
			return sendJson(res, 200, { ok: true, flag });
		}

		// ----- Admin Ban Appeals -----
		if (req.method === "GET" && pathname === "/api/admin/ban-appeals") {
			db.banAppeals ||= [];
			return sendJson(res, 200, { appeals: db.banAppeals });
		}
		const appealReviewMatch = pathname.match(/^\/api\/admin\/ban-appeals\/([^/]+)\/review$/);
		if (req.method === "POST" && appealReviewMatch) {
			const appealId = safeDecode(appealReviewMatch[1]);
			db.banAppeals ||= [];
			const appeal = db.banAppeals.find((a) => a.id === appealId);
			if (!appeal) return sendJson(res, 404, { error: "Ban appeal not found." });
			const decision = body?.decision === "approved" ? "approved" : body?.decision === "denied" ? "denied" : "";
			if (!decision) return sendJson(res, 400, { error: "Decision must be approved or denied." });
			const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";
			appeal.status = decision;
			appeal.reviewedBy = actor;
			appeal.reviewedAt = Date.now();
			appeal.adminNote = note;
			if (decision === "approved") {
				osContext.setBanned(actor, appeal.username, false, note || "Ban appeal approved");
			} else {
				saveDb();
				webhooks.dispatch("mod-logs", {
					title: "Ban Appeal Denied",
					color: 0xef4444,
					timestamp: appeal.reviewedAt,
					fields: [
						{ name: "Admin", value: actor, inline: true },
						{ name: "User", value: appeal.username, inline: true },
						{ name: "Note", value: note || "-", inline: false },
					],
				});
			}
			audit(actor, `admin:ban-appeal-${decision}`, appeal.username);
			return sendJson(res, 200, { ok: true, appeal });
		}

		// ----- Admin-to-User Support Chat -----
		if (req.method === "GET" && pathname === "/api/admin/support-chats") {
			db.supportChats ||= [];
			const chats = [...db.supportChats].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
			return sendJson(res, 200, { chats });
		}
		if (req.method === "POST" && pathname === "/api/admin/support-chats") {
			const target = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
			const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 160) : "";
			const message = typeof body?.message === "string" ? body.message.trim().slice(0, 2000) : "";
			if (!target || !db.users[target]) return sendJson(res, 404, { error: "User not found." });
			if (!reason && !message) return sendJson(res, 400, { error: "Reason or initial message is required." });
			const chat = openStaffChatForUser(target, {
				admin: actor,
				reason: reason || "Staff Support",
				message,
				aiHandled: false,
			});
			audit(actor, "admin:support-chat-open", `${target}: ${reason || "Staff Support"}`);
			return sendJson(res, 201, { ok: true, chat });
		}
		const adminSupportMsgMatch = pathname.match(/^\/api\/admin\/support-chats\/([^/]+)\/messages$/);
		if (req.method === "POST" && adminSupportMsgMatch) {
			const chatId = safeDecode(adminSupportMsgMatch[1]);
			db.supportChats ||= [];
			const chat = db.supportChats.find((c) => c.id === chatId);
			if (!chat) return sendJson(res, 404, { error: "Support chat not found." });
			const text = typeof body?.text === "string" ? body.text.trim().slice(0, 2000) : "";
			if (!text) return sendJson(res, 400, { error: "Message is required." });
			const now = Date.now();
			const msg = {
				id: crypto.randomBytes(6).toString("hex"),
				sender: actor,
				senderRole: "admin",
				text,
				at: now,
			};
			chat.status = "open";
			chat.admin = actor;
			chat.updatedAt = now;
			chat.openRequestedForUser = true;
			chat.unreadForUser = Number(chat.unreadForUser || 0) + 1;
			chat.unreadForAdmin = 0;
			chat.messages.push(msg);
			saveDb();
			return sendJson(res, 201, { ok: true, chat, message: msg });
		}
		const adminSupportCloseMatch = pathname.match(/^\/api\/admin\/support-chats\/([^/]+)\/close$/);
		if (req.method === "POST" && adminSupportCloseMatch) {
			const chatId = safeDecode(adminSupportCloseMatch[1]);
			db.supportChats ||= [];
			const chat = db.supportChats.find((c) => c.id === chatId);
			if (!chat) return sendJson(res, 404, { error: "Support chat not found." });
			chat.status = "closed";
			chat.openRequestedForUser = false;
			chat.updatedAt = Date.now();
			saveDb();
			audit(actor, "admin:support-chat-close", chat.user);
			return sendJson(res, 200, { ok: true, chat });
		}
		if (req.method === "POST" && pathname === "/api/admin/ai/config") {
			const updated = aiService.updateConfig(body || {});
			audit(actor, "admin:ai-config", "");
			return sendJson(res, 200, updated);
		}
		if (req.method === "POST" && pathname === "/api/admin/ai/keys") {
			const action = body?.action;
			if (action === "add") {
				const result = aiService.addAdminKey(body?.key, body?.label);
				if (!result.ok) return sendJson(res, result.status || 400, { error: result.error });
				audit(actor, "admin:ai-key-add", result.key.label);
				return sendJson(res, 200, result);
			}
			if (action === "remove") {
				const result = aiService.removeAdminKey(body?.id);
				if (!result.ok) return sendJson(res, result.status || 400, { error: result.error });
				audit(actor, "admin:ai-key-remove", body?.id || "");
				return sendJson(res, 200, result);
			}
			if (action === "reveal") {
				const result = aiService.revealKey(body?.id);
				if (!result.ok) return sendJson(res, result.status || 400, { error: result.error });
				audit(actor, "admin:ai-key-reveal", result.label || body?.id || "");
				return sendJson(res, 200, result);
			}
			if (action === "test") {
				const result = await aiService.testKeys();
				return sendJson(res, 200, result);
			}
			return sendJson(res, 400, { error: "Unsupported key action." });
		}

		if (pathname === "/api/admin/pages") {
			db.customPages ||= [];
			if (req.method === "POST") {
				const v = validPage(body);
				if (v.error) return sendJson(res, 400, { error: v.error });
				if (db.customPages.length >= 100 && !db.customPages.some((p) => p.slug === v.slug)) {
					return sendJson(res, 400, { error: "Maximum of 100 custom pages reached." });
				}
				db.customPages = db.customPages.filter((p) => p.slug !== v.slug);
				db.customPages.push({ ...v, addedBy: actor, addedAt: Date.now() });
				saveDb();
				audit(actor, "page-add", v.slug);
				return sendJson(res, 201, { ok: true });
			}
		}
		if (req.method === "DELETE" && pathname.startsWith("/api/admin/pages/")) {
			db.customPages ||= [];
			const rawSlug = safeDecode(pathname.slice("/api/admin/pages/".length));
			if (!rawSlug) return sendJson(res, 400, { error: "Bad page name." });
			const slug = rawSlug.toLowerCase();
			db.customPages = db.customPages.filter((p) => p.slug !== slug);
			saveDb();
			audit(actor, "page-remove", slug);
			return sendJson(res, 200, { ok: true });
		}
		if (req.method === "POST" && pathname === "/api/admin/blocklist/bypass-code") {
			const code = typeof body?.code === "string" ? body.code : "";
			if (code.length < 6 || code.length > 100) return sendJson(res, 400, { error: "Use a code of 6 to 100 characters." });
			db.bypassCode = makeCodeRecord(code);
			saveDb();
			audit(actor, "blocklist-bypass-code-set", "");
			return sendJson(res, 200, { ok: true });
		}
		if (pathname === "/api/admin/blocklist") {
			db.blocklist ||= [];
			if (req.method === "GET") return sendJson(res, 200, { entries: db.blocklist, hasCode: !!db.bypassCode });
			if (req.method === "POST") {
				const v = validEntryInput(body);
				if (v.error) return sendJson(res, 400, { error: v.error });
				if (db.blocklist.some((e) => e.host === v.host)) return sendJson(res, 409, { error: "That site is already on the list." });
				db.blocklist.push({ host: v.host, reason: v.reason, policyName: v.policyName, ruleType: v.ruleType, category: v.category, addedBy: actor, addedAt: Date.now() });
				saveDb();
				audit(actor, "blocklist-add", v.host);
				refreshBlocklist();
				return sendJson(res, 201, { ok: true });
			}
		}
		if (req.method === "DELETE" && pathname.startsWith("/api/admin/blocklist/")) {
			db.blocklist ||= [];
			const rawHost = safeDecode(pathname.slice("/api/admin/blocklist/".length));
			const host = rawHost ? normalizeHost(rawHost) : null;
			if (!host) return sendJson(res, 400, { error: "Unknown host." });
			db.blocklist = db.blocklist.filter((e) => e.host !== host);
			saveDb();
			audit(actor, "blocklist-remove", host);
			refreshBlocklist();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "GET" && pathname === "/api/admin/config") {
			return sendJson(res, 200, { config: db.config });
		}

		if (req.method === "PUT" && pathname === "/api/admin/config") {
			const cfg = db.config;
			if (body?.signupMode !== undefined) {
				if (!["open", "invite"].includes(body.signupMode)) return sendJson(res, 400, { error: "Sign-up mode must be open or invite." });
				cfg.signupMode = body.signupMode;
			}
			if (Array.isArray(body?.invited)) {
				// Invite codes are managed by their own endpoints.
			}
			if (body?.limits && typeof body.limits === "object") {
				const n = Number(body.limits.loginPer15Min);
				if (Number.isFinite(n) && n >= 5 && n <= 1000) cfg.limits = { ...(cfg.limits || {}), loginPer15Min: Math.round(n) };
			}
			if (typeof body?.maintenance === "boolean") cfg.maintenance = body.maintenance;
			if (body?.maintenanceUntil === null) cfg.maintenanceUntil = null;
			else if (typeof body?.maintenanceUntil === "number" && Number.isFinite(body.maintenanceUntil)) cfg.maintenanceUntil = Math.round(body.maintenanceUntil);
			if (typeof body?.announcement === "string") cfg.announcement = body.announcement.trim().slice(0, 300);
			audit(actor, "settings-changed", `signup=${cfg.signupMode}, maintenance=${cfg.maintenance}, invites=${(cfg.invites || []).length}`);
			saveDb();
			return sendJson(res, 200, { config: cfg });
		}

		if (req.method === "PUT" && pathname === "/api/admin/bell-schedule") {
			const current = db.config.bellSchedule || defaultBellSchedule();
			const enabled = typeof body?.enabled === "boolean" ? body.enabled : current.enabled;
			const name = typeof body?.name === "string" && body.name.trim()
				? body.name.trim().slice(0, 80)
				: (current.name || "Standard Schedule");
			let periods = current.periods;
			if (body?.periods !== undefined) {
				if (!Array.isArray(body.periods) || body.periods.length > 24) {
					return sendJson(res, 400, { error: "periods must be an array of at most 24 items." });
				}
				const timeRe = /^\d{2}:\d{2}$/;
				const cleaned = [];
				for (let i = 0; i < body.periods.length; i++) {
					const p = body.periods[i];
					if (!p || typeof p !== "object") return sendJson(res, 400, { error: "Each period must be an object." });
					const label = typeof p.label === "string" ? p.label.trim().slice(0, 60) : "";
					const start = typeof p.start === "string" ? p.start.trim() : "";
					const end = typeof p.end === "string" ? p.end.trim() : "";
					if (!label || !timeRe.test(start) || !timeRe.test(end)) {
						return sendJson(res, 400, { error: `Period ${i + 1} requires label, start (HH:MM), and end (HH:MM).` });
					}
					const id = typeof p.id === "string" && p.id.trim() ? p.id.trim().slice(0, 32) : `p${i + 1}`;
					cleaned.push({ id, label, start, end });
				}
				periods = cleaned;
			}
			db.config.bellSchedule = { enabled, name, periods };
			audit(actor, "bell-schedule-updated", `${name} (${periods.length} periods, enabled=${enabled})`);
			saveDb();
			return sendJson(res, 200, { bellSchedule: db.config.bellSchedule });
		}

		if (req.method === "POST" && pathname === "/api/admin/live-alert") {
			const title = typeof body?.title === "string" ? body.title.trim().slice(0, 120) : "";
			const message = typeof body?.message === "string" ? body.message.trim().slice(0, 1000) : "";
			const mode = body?.mode === "fullscreen" ? "fullscreen" : "toast";
			const targetUserId = typeof body?.targetUserId === "string" && body.targetUserId.trim()
				? body.targetUserId.trim().toLowerCase()
				: null;
			if (!title || !message) return sendJson(res, 400, { error: "title and message are required." });
			if (targetUserId && !db.users[targetUserId]) return sendJson(res, 404, { error: "Target user not found." });
			const payload = { type: "live_alert", title, message, mode, from: actor, ts: Date.now(), targetUserId };
			const delivered = broadcastChatV2(payload, targetUserId);
			audit(actor, "live-alert", `${mode} to ${targetUserId || "all"}: ${title}`);
			return sendJson(res, 200, { ok: true, delivered });
		}

		if (req.method === "POST" && pathname === "/api/admin/kick-session") {
			const userId = typeof body?.userId === "string" ? body.userId.trim().toLowerCase() : "";
			const reason = typeof body?.reason === "string" && body.reason.trim()
				? body.reason.trim().slice(0, 300)
				: "Your session was ended by an administrator.";
			if (!userId) return sendJson(res, 400, { error: "userId is required." });
			if (!db.users[userId]) return sendJson(res, 404, { error: "User not found." });
			if (userId === actor) return sendJson(res, 400, { error: "Cannot kick your own active session." });

			broadcastChatV2({ type: "session_kick", userId, reason }, userId);
			let revokedCount = 0;
			for (const [token, s] of Object.entries(db.sessions)) {
				if (s.email === userId) {
					delete db.sessions[token];
					revokedCount++;
				}
			}
			saveDb();
			audit(actor, "session-kick", `${userId}: ${reason}`);
			setTimeout(() => disconnectUserSockets(userId), 150);
			return sendJson(res, 200, { ok: true, revokedCount });
		}

		if (req.method === "POST" && pathname === "/api/admin/flair/grant") {
			const userId = typeof body?.userId === "string" ? body.userId.trim().toLowerCase() : "";
			const flairId = typeof body?.flairId === "string" ? body.flairId.trim() : "";
			if (!userId || !flairId) return sendJson(res, 400, { error: "userId and flairId are required." });
			const user = db.users[userId];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			const flairItem = FLAIR_CATALOG.find((f) => f.id === flairId);
			if (!flairItem) return sendJson(res, 400, { error: `Unknown flairId: ${flairId}` });
			user.ownedFlair ||= [];
			if (!user.ownedFlair.includes(flairId)) user.ownedFlair.push(flairId);
			saveDb();
			audit(actor, "flair-grant", `${userId}:${flairId}`);
			return sendJson(res, 200, { ok: true, userId, ownedFlair: user.ownedFlair });
		}

		if (req.method === "GET" && pathname === "/api/admin/feedback") {
			return sendJson(res, 200, { feedback: [...db.feedback].sort((a, b) => b.createdAt - a.createdAt) });
		}

		const feedbackMatch = pathname.match(/^\/api\/admin\/feedback\/([a-f0-9]{8})$/);
		if (req.method === "DELETE" && feedbackMatch) {
			db.feedback = db.feedback.filter((f) => f.id !== feedbackMatch[1]);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		const resetMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/reset-password$/);
		if (req.method === "POST" && resetMatch) {
			const rawTarget = safeDecode(resetMatch[1]);
			if (!rawTarget) return sendJson(res, 400, { error: "Bad username." });
			const target = rawTarget.toLowerCase();
			if (!db.users[target]) return sendJson(res, 404, { error: "No such user." });
			if (isAdminAccount(target)) return sendJson(res, 403, { error: "Administrator passwords cannot be reset from here." });
			const temporary = randomPassword();
			db.users[target].password = hashPassword(temporary);
			db.users[target].mustChangePassword = true;
			for (const [key, s] of Object.entries(db.sessions)) if (s.email === target) delete db.sessions[key];
			disconnectUserSockets(target);
			audit(actor, "password-reset", target);
			saveDb();
			return sendJson(res, 200, { temporaryPassword: temporary });
		}

		if (req.method === "POST" && pathname === "/api/admin/invites") {
			const code = crypto.randomBytes(5).toString("hex");
			db.config.invites.push({ code, createdAt: Date.now(), usedBy: null });
			audit(actor, "invite-created", code);
			saveDb();
			return sendJson(res, 201, { code });
		}

		const inviteMatch = pathname.match(/^\/api\/admin\/invites\/([a-f0-9]{10})$/);
		if (req.method === "DELETE" && inviteMatch) {
			db.config.invites = db.config.invites.filter((i) => i.code !== inviteMatch[1]);
			audit(actor, "invite-deleted", inviteMatch[1]);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "GET" && pathname === "/api/admin/contacts") {
			const threads = [...db.contacts].sort((a, b) => b.updatedAt - a.updatedAt);
			return sendJson(res, 200, { contacts: threads });
		}

		const adminContactMatch = pathname.match(/^\/api\/admin\/contacts\/([a-f0-9]{10})\/(reply|read|close)$/);
		if (req.method === "POST" && adminContactMatch) {
			const thread = db.contacts.find((t) => t.id === adminContactMatch[1]);
			if (!thread) return sendJson(res, 404, { error: "No such conversation." });
			const action = adminContactMatch[2];
			if (action === "read") {
				thread.unreadForAdmin = false;
			} else if (action === "close") {
				thread.status = "closed";
				audit(actor, "contact-closed", thread.id);
			} else {
				const text = typeof body?.text === "string" ? body.text.trim() : "";
				if (text.length < 1 || text.length > 2000) return sendJson(res, 400, { error: "Replies must be 1 to 2000 characters." });
				const now = Date.now();
				thread.messages.push({ from: "admin", author: actor, text, at: now });
				thread.unreadForUser = true;
				thread.unreadForAdmin = false;
				thread.updatedAt = now;
				audit(actor, "contact-replied", thread.id);
			}
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "GET" && pathname === "/api/admin/pending") {
			const pending = Object.values(db.users)
				.filter((u) => accessOf(u.email) === "pending")
				.map((u) => ({ email: u.email, createdAt: u.createdAt }))
				.sort((a, b) => a.createdAt - b.createdAt);
			return sendJson(res, 200, { pending });
		}

		const decisionMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/(approve|reject)$/);
		if (req.method === "POST" && decisionMatch) {
			const rawTarget = safeDecode(decisionMatch[1]);
			if (!rawTarget) return sendJson(res, 400, { error: "Bad username." });
			const target = rawTarget.toLowerCase();
			if (!db.users[target]) return sendJson(res, 404, { error: "No such user." });
			if (decisionMatch[2] === "approve") {
				db.users[target].status = "approved";
				audit(actor, "account-approved", target);
			} else {
				if (isAdminAccount(target)) return sendJson(res, 403, { error: "You cannot delete an administrator account." });
				deleteUserData(target);
				audit(actor, "account-rejected", target);
			}
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "GET" && pathname === "/api/admin/health") {
			return sendJson(res, 200, {
				uptimeSeconds: Math.round(process.uptime()),
				memoryMb: Math.round(process.memoryUsage().rss / 1048576),
				requests: requestCount,
				errorCount: errorLog.length,
				sessions: Object.keys(db.sessions).length,
			});
		}

		if (req.method === "GET" && pathname === "/api/admin/errors") {
			return sendJson(res, 200, { errors: errorLog });
		}

		if (req.method === "GET" && pathname === "/api/admin/telemetry") {
			const now = Date.now();
			const activeSessions = Object.values(db.sessions || {}).filter((s) => s.expires > now).length;
			const securityEvents = [];
			for (const [email, u] of Object.entries(db.users || {})) {
				for (const ev of u.securityLog || []) {
					securityEvents.push({ user: email, ...ev });
				}
			}
			securityEvents.sort((a, b) => (b.at || 0) - (a.at || 0));
			return sendJson(res, 200, {
				onlineUsers: chatV2?.onlineUsers?.().size || 0,
				activeSessions,
				memoryMb: Math.round(process.memoryUsage().rss / 1048576),
				uptimeSeconds: Math.round(process.uptime()),
				requests: requestCount,
				errorCount: errorLog.length,
				recentErrors: errorLog.slice(0, 15),
				recentSecurityEvents: securityEvents.slice(0, 20),
				scheduledMaintenance: db.config.scheduledMaintenance || null,
			});
		}

		if (req.method === "POST" && pathname === "/api/admin/maintenance/schedule") {
			if (body?.clear) {
				delete db.config.scheduledMaintenance;
				audit(actor, "maintenance-schedule-cleared", "");
				saveDb();
				return sendJson(res, 200, { ok: true, scheduledMaintenance: null });
			}
			const startAt = Number(body?.startAt);
			const endAt = Number(body?.endAt);
			const message = typeof body?.message === "string" ? body.message.trim() : "";
			if (!Number.isFinite(startAt) || startAt < Date.now() - 60000) {
				return sendJson(res, 400, { error: "startAt must be a current or future timestamp." });
			}
			if (!Number.isFinite(endAt) || endAt <= startAt) {
				return sendJson(res, 400, { error: "endAt must be after startAt." });
			}
			if (message.length > 240) {
				return sendJson(res, 400, { error: "Message must be 240 characters or fewer." });
			}
			db.config.scheduledMaintenance = {
				startAt: Math.round(startAt),
				endAt: Math.round(endAt),
				message,
				by: session.email,
			};
			audit(actor, "maintenance-scheduled", `${new Date(startAt).toISOString()} - ${message.slice(0, 60)}`);
			saveDb();
			return sendJson(res, 200, { ok: true, scheduledMaintenance: db.config.scheduledMaintenance });
		}

		if (req.method === "GET" && pathname === "/api/admin/backup") {
			return sendJson(
				res,
				200,
				{ exportedAt: Date.now(), version: 2, db: { ...db, sessions: {} } },
				{ "Content-Disposition": 'attachment; filename="mathlab-backup.json"' }
			);
		}

		if (req.method === "POST" && pathname === "/api/admin/restore") {
			const incoming = body?.db;
			if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
				return sendJson(res, 400, { error: "Invalid backup payload: missing db object." });
			}
			if (!incoming.users || typeof incoming.users !== "object" || Array.isArray(incoming.users)) {
				return sendJson(res, 400, { error: "Invalid backup payload: missing users object." });
			}
			if (!incoming.config || typeof incoming.config !== "object" || Array.isArray(incoming.config)) {
				return sendJson(res, 400, { error: "Invalid backup payload: missing config object." });
			}
			const now = Date.now();
			const currentSessions = {};
			for (const [token, s] of Object.entries(db.sessions || {})) {
				if (s && s.email === session.email && s.expires > now) {
					currentSessions[token] = s;
				}
			}
			const restored = normalize(incoming);
			restored.sessions = { ...(restored.sessions || {}), ...currentSessions };
			db = restored;
			audit(actor, "db-restored", `users=${Object.keys(db.users).length}`);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// --- Auto-backups & diff viewer ---
		if (req.method === "GET" && pathname === "/api/admin/backups") {
			const backups = (db.autoBackups || []).map(({ id, at, by, summary }) => ({ id, at, by, summary }));
			return sendJson(res, 200, { backups });
		}

		if (req.method === "POST" && pathname === "/api/admin/backups/now") {
			const entry = createAutoBackupSnapshot(actor);
			audit(actor, "admin-backup-now", entry.id);
			return sendJson(res, 201, {
				ok: true,
				backup: { id: entry.id, at: entry.at, by: entry.by, summary: entry.summary },
			});
		}

		const backupDiffMatch = pathname.match(/^\/api\/admin\/backups\/([a-f0-9]+)\/diff$/);
		if (req.method === "GET" && backupDiffMatch) {
			const backup = (db.autoBackups || []).find((b) => b.id === backupDiffMatch[1]);
			if (!backup) return sendJson(res, 404, { error: "Backup snapshot not found." });
			const currentSummary = backupSummaryFor(db);
			const snapshotSummary = backup.summary || backupSummaryFor(backup.snapshot);
			const diff = {
				users: currentSummary.users - snapshotSummary.users,
				legacy: currentSummary.legacy - snapshotSummary.legacy,
				apps: currentSummary.apps - snapshotSummary.apps,
				messages: currentSummary.messages - snapshotSummary.messages,
			};
			return sendJson(res, 200, {
				id: backup.id,
				at: backup.at,
				by: backup.by,
				snapshotSummary,
				currentSummary,
				diff,
			});
		}

		const backupRestoreMatch = pathname.match(/^\/api\/admin\/backups\/([a-f0-9]+)\/restore$/);
		if (req.method === "POST" && backupRestoreMatch) {
			const backup = (db.autoBackups || []).find((b) => b.id === backupRestoreMatch[1]);
			if (!backup || !backup.snapshot) return sendJson(res, 404, { error: "Backup snapshot not found." });
			const now = Date.now();
			const currentSessions = {};
			for (const [token, s] of Object.entries(db.sessions || {})) {
				if (s && s.email === session.email && s.expires > now) {
					currentSessions[token] = s;
				}
			}
			const existingBackups = db.autoBackups || [];
			const restored = normalize(JSON.parse(JSON.stringify(backup.snapshot)));
			restored.sessions = { ...(restored.sessions || {}), ...currentSessions };
			restored.autoBackups = existingBackups;
			db = restored;
			refreshBlocklist();
			audit(actor, "auto-backup-restored", backup.id);
			saveDb();
			return sendJson(res, 200, { ok: true, restoredId: backup.id });
		}

		// --- Real-time proxy bandwidth & rate-limit dashboard ---
		if (req.method === "GET" && pathname === "/api/admin/proxy-stats") {
			db.proxyThrottles ??= { users: {}, domains: [] };
			return sendJson(res, 200, {
				totalBytes: proxyStats.totalBytes,
				activeStreams: proxyStats.activeStreams,
				users: proxyStats.users,
				throttles: db.proxyThrottles,
			});
		}

		if (req.method === "POST" && pathname === "/api/admin/proxy-throttle") {
			db.proxyThrottles ??= { users: {}, domains: [] };
			db.proxyThrottles.users ??= {};
			db.proxyThrottles.domains ??= [];

			if (body?.domain !== undefined) {
				const host = normalizeHost(body.domain);
				if (!host) return sendJson(res, 400, { error: "Invalid domain." });
				const shouldBlock = body.action ? body.action === "block" : body.blocked !== false;
				if (shouldBlock) {
					if (!db.proxyThrottles.domains.includes(host)) db.proxyThrottles.domains.push(host);
				} else {
					db.proxyThrottles.domains = db.proxyThrottles.domains.filter((d) => d !== host);
				}
				refreshBlocklist();
				audit(actor, shouldBlock ? "proxy-domain-blocked" : "proxy-domain-unblocked", host);
				saveDb();
				return sendJson(res, 200, { ok: true, throttles: db.proxyThrottles });
			}

			if (body?.username !== undefined) {
				const target = String(body.username || "").trim().toLowerCase();
				if (!target || !db.users?.[target]) return sendJson(res, 404, { error: "User not found." });
				const shouldThrottle = body.action ? body.action === "throttle" : body.throttled !== false;
				if (shouldThrottle) {
					db.proxyThrottles.users[target] = { throttled: true, by: actor, at: Date.now() };
				} else {
					delete db.proxyThrottles.users[target];
				}
				audit(actor, shouldThrottle ? "proxy-user-throttled" : "proxy-user-unthrottled", target);
				saveDb();
				return sendJson(res, 200, { ok: true, throttles: db.proxyThrottles });
			}

			return sendJson(res, 400, { error: "Provide domain or username to throttle." });
		}

		if (req.method === "GET" && pathname === "/api/admin/overview") {
			const now = Date.now();
			const userList = Object.values(db.users);
			return sendJson(res, 200, {
				users: userList.length,
				suspended: userList.filter((u) => u.suspended).length,
				legacyUsers: userList.filter((u) => (u.accountVersion || 1) < 2).length,
				migratedUsers: userList.filter((u) => (u.accountVersion || 1) >= 2).length,
				lockedUsers: userList.filter((u) => u.lockedUntil && u.lockedUntil > now).length,
				bannedUsers: userList.filter((u) => u.banned).length,
				chatMessages: (db.chatV2?.messages || []).filter((m) => !m.deleted).length,
				chatDms: (db.chatV2?.dmMessages || []).filter((m) => !m.deleted).length,
				extensions: Object.keys(db.extensions).length,
				openReports: db.reports.filter((r) => r.status === "open").length,
				activeSessions: Object.values(db.sessions).filter((s) => s.expires > now).length,
				signInsToday: db.signIns.filter((t) => now - t < 24 * 60 * 60 * 1000).length,
				signInsWeek: Array.from({ length: 7 }, (_, i) => {
					const day = 24 * 60 * 60 * 1000;
					const hi = now - (6 - i) * day;
					return db.signIns.filter((t) => t >= hi - day && t < hi).length;
				}),
			});
		}

		if (req.method === "GET" && pathname === "/api/admin/users") {
			const users = Object.values(db.users).map((u) => ({
				email: u.email,
				createdAt: u.createdAt,
				lastSignInAt: u.lastSignInAt || null,
				suspended: !!u.suspended,
				status: accessOf(u.email),
				sessions: Object.values(db.sessions).filter((s) => s.email === u.email).length,
				extensions: Object.values(db.extensions).filter((e) => e.author === u.email).length,
				isAdmin: isAdminAccount(u.email),
				accountVersion: u.accountVersion || 1,
				isLegacy: (u.accountVersion || 1) < 2,
				lockedUntil: u.lockedUntil || 0,
				failedLogins: u.failedLogins || 0,
				recoveryCodesRemaining: (u.recoveryCodes || []).filter((c) => !c.usedAt).length,
				deviceCount: Object.keys(u.devices || {}).length,
				trustedDeviceCount: Object.values(u.devices || {}).filter((d) => d.trusted).length,
				securityLogCount: (u.securityLog || []).length,
				displayName: u.chatV2DisplayName || u.displayName || "",
				banned: !!u.banned,
				mustChangeUsername: !!u.mustChangeUsername,
				mustChangePassword: !!u.mustChangePassword,
			}));
			users.sort((a, b) => (b.lastSignInAt || 0) - (a.lastSignInAt || 0));
			return sendJson(res, 200, { users });
		}

		if (req.method === "POST" && pathname === "/api/admin/users/force-migrate-all") {
			let count = 0;
			for (const [name, u] of Object.entries(db.users)) {
				if (isAdminAccount(name)) continue;
				u.accountVersion = 1;
				delete u.migratedAt;
				appendSecurityLog(u, "admin-force-migrate", `Bulk force-migrate by ${actor}`, ip);
				count++;
			}
			audit(actor, "force-migrate-all", `${count} users`);
			saveDb();
			return sendJson(res, 200, { ok: true, count });
		}

		const userSecurityMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/security$/);
		if (req.method === "GET" && userSecurityMatch) {
			const rawEmail = safeDecode(userSecurityMatch[1]);
			if (!rawEmail) return sendJson(res, 400, { error: "Bad username." });
			const target = rawEmail.toLowerCase();
			const u = db.users[target];
			if (!u) return sendJson(res, 404, { error: "No such user." });
			const sessions = Object.entries(db.sessions)
				.filter(([, s]) => s.email === target)
				.map(([key, s]) => ({
					id: key.slice(0, 16),
					device: s.device || "Unknown device",
					ua: s.ua || "",
					ip: s.ip || "",
					createdAt: s.createdAt || 0,
					lastSeen: s.lastSeen || 0,
				}))
				.sort((a, b) => b.lastSeen - a.lastSeen);
			return sendJson(res, 200, {
				username: target,
				accountVersion: u.accountVersion || 1,
				isLegacy: (u.accountVersion || 1) < 2,
				lockedUntil: u.lockedUntil || 0,
				failedLogins: u.failedLogins || 0,
				devices: Object.entries(u.devices || {}).map(([id, d]) => ({ id, ...d })),
				sessions,
				securityLog: u.securityLog || [],
			});
		}

		const userMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)(\/suspend|\/sign-out|\/force-migrate|\/unlock|\/revoke-sessions|\/role)?$/);
		if (userMatch) {
			const rawEmail = safeDecode(userMatch[1]);
			if (!rawEmail) return sendJson(res, 400, { error: "Bad username." });
			const email = rawEmail.toLowerCase();
			const action = userMatch[2] || "";
			if (!db.users[email]) return sendJson(res, 404, { error: "No such user." });
			if (isAdminAccount(email) && email !== actor && action !== "/role") return sendJson(res, 400, { error: "You cannot change another admin." });

			if (req.method === "POST" && action === "/role") {
				const role = typeof body?.role === "string" ? body.role.trim().toLowerCase() : "";
				if (!["member", "vip", "helper", "mod", "admin"].includes(role)) {
					return sendJson(res, 400, { error: "Invalid role. Must be member, vip, helper, mod, or admin." });
				}
				if (ADMIN_EMAILS.includes(email) && role !== "admin") {
					return sendJson(res, 400, { error: "Cannot demote a primary admin." });
				}
				const user = db.users[email];
				if (role === "member") delete user.role;
				else user.role = role;
				audit(actor, "role-changed", `${email} -> ${role}`);
				saveDb();
				return sendJson(res, 200, { ok: true, role });
			}

			if (req.method === "POST" && action === "/suspend") {
				const suspended = !!body?.suspended;
				db.users[email].suspended = suspended;
				if (suspended) {
					for (const [key, s] of Object.entries(db.sessions)) if (s.email === email) delete db.sessions[key];
					disconnectUserSockets(email);
				}
				audit(actor, suspended ? "user-suspended" : "user-unsuspended", email);
				saveDb();
				return sendJson(res, 200, { ok: true });
			}
			if (req.method === "POST" && action === "/sign-out") {
				for (const [key, s] of Object.entries(db.sessions)) if (s.email === email) delete db.sessions[key];
				disconnectUserSockets(email);
				audit(actor, "user-signed-out-everywhere", email);
				saveDb();
				return sendJson(res, 200, { ok: true });
			}
			if (req.method === "POST" && action === "/force-migrate") {
				const user = db.users[email];
				user.accountVersion = 1;
				delete user.migratedAt;
				appendSecurityLog(user, "admin-force-migrate", `Forced by ${actor}`, ip);
				audit(actor, "force-migrate", email);
				saveDb();
				return sendJson(res, 200, { ok: true });
			}
			if (req.method === "POST" && action === "/unlock") {
				const user = db.users[email];
				user.failedLogins = 0;
				delete user.lockedUntil;
				appendSecurityLog(user, "admin-unlocked", `Unlocked by ${actor}`, ip);
				audit(actor, "user-unlocked", email);
				saveDb();
				return sendJson(res, 200, { ok: true });
			}
			if (req.method === "POST" && action === "/revoke-sessions") {
				const user = db.users[email];
				let revoked = 0;
				for (const [key, s] of Object.entries(db.sessions)) {
					if (s.email === email && (email !== actor || key !== session.key)) {
						delete db.sessions[key];
						revoked++;
					}
				}
				if (email !== actor) disconnectUserSockets(email);
				appendSecurityLog(user, "admin-sessions-revoked", `Revoked ${revoked} session(s) by ${actor}`, ip);
				audit(actor, "sessions-revoked", email);
				saveDb();
				return sendJson(res, 200, { ok: true, revoked });
			}
			if (req.method === "DELETE" && action === "") {
				if (email === actor) return sendJson(res, 400, { error: "Use Delete account in Settings to remove yourself." });
				deleteUserData(email);
				audit(actor, "user-deleted", email);
				saveDb();
				return sendJson(res, 200, { ok: true });
			}
		}

		if (req.method === "POST" && pathname === "/api/admin/broadcast") {
			const message = typeof body?.message === "string" ? body.message.trim() : "";
			if (message.length < 1 || message.length > 500) {
				return sendJson(res, 400, { error: "Broadcast message must be 1 to 500 characters." });
			}
			const target = typeof body?.target === "string" ? body.target.trim().toLowerCase() : "";
			const now = Date.now();
			let sentCount = 0;
			if (target) {
				const user = db.users[target];
				if (!user) return sendJson(res, 404, { error: "No such user." });
				user.notices ??= [];
				user.notices.unshift({
					id: crypto.randomBytes(8).toString("hex"),
					from: "admin",
					text: message,
					at: now,
				});
				if (user.notices.length > 100) user.notices.length = 100;
				sentCount = 1;
			} else {
				for (const user of Object.values(db.users)) {
					user.notices ??= [];
					user.notices.unshift({
						id: crypto.randomBytes(8).toString("hex"),
						from: "admin",
						text: message,
						at: now,
					});
					if (user.notices.length > 100) user.notices.length = 100;
					sentCount++;
				}
			}
			audit(actor, "admin-broadcast", target || `all (${sentCount})`);
			saveDb();
			return sendJson(res, 200, { ok: true, sentCount });
		}

		if (req.method === "GET" && pathname === "/api/admin/extensions") {
			const list = Object.values(db.extensions).map((ext) => ({
				...publicExtension(ext),
				openReports: db.reports.filter((r) => r.extensionId === ext.id && r.status === "open").length,
			}));
			return sendJson(res, 200, { extensions: list.sort((a, b) => b.updatedAt - a.updatedAt) });
		}

		if (req.method === "GET" && pathname === "/api/admin/reports") {
			const list = db.reports
				.map((r) => ({ ...r, extensionName: db.extensions[r.extensionId]?.name || "(deleted extension)" }))
				.sort((a, b) => b.createdAt - a.createdAt);
			return sendJson(res, 200, { reports: list });
		}

		const reportAdminMatch = pathname.match(/^\/api\/admin\/reports\/([a-f0-9]{8})\/(dismiss|remove)$/);
		if (req.method === "POST" && reportAdminMatch) {
			const report = db.reports.find((r) => r.id === reportAdminMatch[1]);
			if (!report) return sendJson(res, 404, { error: "No such report." });
			if (reportAdminMatch[2] === "remove") {
				const ext = db.extensions[report.extensionId];
				if (ext) {
					delete db.extensions[report.extensionId];
					audit(actor, "extension-removed-after-report", ext.name);
				}
				for (const r of db.reports) if (r.extensionId === report.extensionId) r.status = "actioned";
			} else {
				report.status = "dismissed";
				audit(actor, "report-dismissed", report.id);
			}
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "GET" && pathname === "/api/admin/audit") {
			return sendJson(res, 200, { entries: db.audit.slice(0, 200) });
		}

		// Manual chat purge (Chat v2 + legacy chat & DMs).
		if (req.method === "POST" && pathname === "/api/admin/purge-chat") {
			const scope = body?.scope || "channels"; // "channels" | "dms" | "all" | "legacy"
			const keepPinned = body?.keepPinned === true;
			let removed = 0;

			if (scope === "channels" || scope === "all") {
				if (db.chatV2) {
					const annIds = new Set(
						(db.chatV2.channels || [])
							.filter((c) => /announcement/i.test(c.name || "") || /announcement/i.test(c.id || ""))
							.map((c) => c.id)
					);
					const shouldKeep = (m) => annIds.has(m.channelId) || (keepPinned && m.pinned);
					const kept = (db.chatV2.messages || []).filter(shouldKeep);
					const drop = (db.chatV2.messages || []).filter((m) => !shouldKeep(m));
					removed += drop.length;
					const dropIds = new Set(drop.map((m) => m.id));
					db.chatV2.messages = kept;
					db.chatV2.files = (db.chatV2.files || []).filter((f) => !(f.messageId && dropIds.has(f.messageId)));
					for (const ch of db.chatV2.channels || []) {
						if (annIds.has(ch.id)) continue;
						db.chatV2.messages.push({
							id: crypto.randomUUID(),
							channelId: ch.id,
							authorId: "system",
							authorName: "System",
							text: `Chat was purged by an administrator.${keepPinned ? " Pinned messages were kept." : ""}`,
							createdAt: Date.now(),
							system: true,
						});
					}
				}
				chat.purge(actor, "manual admin purge");
			}
			if (scope === "dms" || scope === "all") {
				if (db.chatV2) {
					const dropIds = new Set((db.chatV2.dmMessages || []).map((m) => m.id));
					removed += dropIds.size;
					db.chatV2.dmMessages = [];
					db.chatV2.dms = {};
					db.chatV2.readReceipts = {};
					db.chatV2.files = (db.chatV2.files || []).filter((f) => !(f.messageId && dropIds.has(f.messageId)));
				}
				if (db.dm) {
					removed += (db.dm.messages || []).length;
					for (const m of db.dm.messages || []) chat.dropFiles(m.attachments);
					db.dm.messages = [];
					db.dm.threads = {};
					db.dm.reports = [];
				}
			}
			if (scope === "legacy") {
				chat.purge(actor, "manual admin purge");
			}
			if (scope === "all" && db.chatV2) {
				db.chatV2.reports = [];
			}
			chatV2?.notifyChannel?.({ type: "purge" });
			audit(actor, "manual-chat-purge", `${scope} (${removed} removed)`);
			saveDb();
			return sendJson(res, 200, { ok: true, removed });
		}

		// ----- Admin Shop, Orders, Raffles & MathPoints -----
		if (pathname.startsWith("/api/admin/shop")) {
			try {
				if (req.method === "GET" && pathname === "/api/admin/shop") {
					return sendJson(res, 200, shop.adminGetShop());
				}
				if (req.method === "POST" && pathname === "/api/admin/shop/items") {
					const out = shop.adminUpsertItem(body || {});
					audit(actor, "shop-item-upsert", out.item.name);
					return sendJson(res, 200, out);
				}
				const shopItemDelMatch = pathname.match(/^\/api\/admin\/shop\/items\/([a-f0-9]+)$/);
				if (req.method === "DELETE" && shopItemDelMatch) {
					const out = shop.adminDeleteItem(shopItemDelMatch[1]);
					audit(actor, "shop-item-delete", shopItemDelMatch[1]);
					return sendJson(res, 200, out);
				}
				const shopOrderMatch = pathname.match(/^\/api\/admin\/shop\/orders\/([a-f0-9]+)$/);
				if (req.method === "POST" && shopOrderMatch) {
					const out = shop.adminResolveOrder(shopOrderMatch[1], body || {}, actor);
					audit(actor, `shop-order-${out.order.status}`, `${out.order.id} (${out.order.username})`);
					return sendJson(res, 200, out);
				}
				if (req.method === "POST" && pathname === "/api/admin/shop/raffles") {
					const out = shop.adminCreateRaffle(body || {});
					audit(actor, "shop-raffle-create", out.raffle.title);
					return sendJson(res, 201, out);
				}
				const raffleDrawMatch = pathname.match(/^\/api\/admin\/shop\/raffles\/([a-f0-9]+)\/draw$/);
				if (req.method === "POST" && raffleDrawMatch) {
					const out = shop.adminDrawRaffle(raffleDrawMatch[1]);
					audit(actor, "shop-raffle-draw", `${raffleDrawMatch[1]} -> ${out.winner}`);
					return sendJson(res, 200, out);
				}
				const raffleDelMatch = pathname.match(/^\/api\/admin\/shop\/raffles\/([a-f0-9]+)$/);
				if (req.method === "DELETE" && raffleDelMatch) {
					const out = shop.adminDeleteRaffle(raffleDelMatch[1]);
					audit(actor, "shop-raffle-delete", raffleDelMatch[1]);
					return sendJson(res, 200, out);
				}
				if (req.method === "POST" && pathname === "/api/admin/shop/points") {
					const out = shop.adminAdjustPoints(body || {}, actor);
					audit(actor, "shop-points-adjust", `${out.username} (${body?.delta})`);
					return sendJson(res, 200, out);
				}
			} catch (err) {
				return sendJson(res, err.statusCode || 400, { error: err.message || "Admin shop request failed." });
			}
		}

		return sendJson(res, 404, { error: "Not found." });
	}

	return sendJson(res, 404, { error: "Not found." });
}

// ---------- static files ----------

const PUBLIC_ROOT = path.resolve(PUBLIC);
const COMPRESSIBLE_EXTS = new Set([".js", ".mjs", ".css", ".html", ".svg", ".json", ".wasm", ".txt"]);
const STATIC_COMPRESS_CACHE = new Map();
const STATIC_COMPRESS_CACHE_MAX = 64;

function cacheControlFor(pathname) {
	if (pathname.startsWith("/assets/")) return "public, max-age=31536000, immutable";
	if (
		pathname.startsWith("/scramjet/") ||
		pathname.startsWith("/baremux/") ||
		pathname.startsWith("/epoxy/") ||
		pathname.startsWith("/controller/")
	) {
		return "public, max-age=86400";
	}
	return "no-cache";
}

function preferredEncoding(req, ext) {
	if (!COMPRESSIBLE_EXTS.has(ext)) return null;
	const accept = String(req.headers["accept-encoding"] || "").toLowerCase();
	if (accept.includes("br")) return "br";
	if (accept.includes("gzip")) return "gzip";
	return null;
}

function etagMatches(headerValue, etag) {
	if (!headerValue) return false;
	if (headerValue === etag) return true;
	return headerValue.split(",").some((part) => part.trim() === etag);
}

function cacheCompressed(key, buf) {
	if (STATIC_COMPRESS_CACHE.size >= STATIC_COMPRESS_CACHE_MAX) {
		const oldestKey = STATIC_COMPRESS_CACHE.keys().next().value;
		if (oldestKey !== undefined) STATIC_COMPRESS_CACHE.delete(oldestKey);
	}
	STATIC_COMPRESS_CACHE.set(key, buf);
}

function serveStatic(req, res, pathname) {
	const decoded = pathname === "/" ? "index.html" : safeDecode(pathname.slice(1));
	if (decoded === null) {
		res.writeHead(400, { "Content-Type": "text/plain" }).end("Bad request");
		return;
	}
	let rel = decoded;
	if (rel.endsWith("/")) rel += "index.html";
	const file = path.resolve(PUBLIC_ROOT, rel);
	if (file !== PUBLIC_ROOT && !file.startsWith(PUBLIC_ROOT + path.sep)) {
		res.writeHead(403).end();
		return;
	}
	const serveResolved = (resolvedFile, stat) => {
		const ext = path.extname(resolvedFile).toLowerCase();
		const contentType = TYPES[ext] || "application/octet-stream";
		const cacheControl = cacheControlFor(pathname);
		const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
		const compressible = COMPRESSIBLE_EXTS.has(ext);
		if (etagMatches(req.headers["if-none-match"], etag)) {
			const headers304 = {
				ETag: etag,
				"Cache-Control": cacheControl,
			};
			if (compressible) headers304.Vary = "Accept-Encoding";
			res.writeHead(304, headers304).end();
			return;
		}
		const encoding = preferredEncoding(req, ext);
		const headers = {
			"Content-Type": contentType,
			"Cache-Control": cacheControl,
			ETag: etag,
			"X-Content-Type-Options": "nosniff",
		};
		if (compressible) headers.Vary = "Accept-Encoding";
		if (encoding) {
			const cacheKey = `${resolvedFile}:${stat.mtimeMs}:${encoding}`;
			const cached = STATIC_COMPRESS_CACHE.get(cacheKey);
			if (cached) {
				headers["Content-Encoding"] = encoding;
				res.writeHead(200, headers);
				res.end(req.method === "HEAD" ? undefined : cached);
				return;
			}
		}
		fs.readFile(resolvedFile, (err, data) => {
			if (err) {
				res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
				return;
			}
			let body = data;
			if (encoding) {
				const cacheKey = `${resolvedFile}:${stat.mtimeMs}:${encoding}`;
				body = encoding === "br" ? zlib.brotliCompressSync(data) : zlib.gzipSync(data);
				cacheCompressed(cacheKey, body);
				headers["Content-Encoding"] = encoding;
			}
			res.writeHead(200, headers);
			res.end(req.method === "HEAD" ? undefined : body);
		});
	};
	fs.stat(file, (statErr, stat) => {
		if (!statErr && stat.isFile()) {
			serveResolved(file, stat);
			return;
		}
		if (!path.extname(file)) {
			const htmlFile = file + ".html";
			fs.stat(htmlFile, (htmlErr, htmlStat) => {
				if (!htmlErr && htmlStat.isFile()) {
					serveResolved(htmlFile, htmlStat);
					return;
				}
				res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
			});
			return;
		}
		res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
	});
}

// ---------- server ----------

let requestCount = 0;
const errorLog = [];

function logError(err, where) {
	console.error(err);
	const message = String(err && err.message ? err.message : err);
	errorLog.unshift({ at: Date.now(), where, message });
	if (errorLog.length > 200) errorLog.length = 200;
	try { addTerminalLog({ level: "error", message: `[${where}] ${message}` }); } catch {}
}

const server = http.createServer((req, res) => {
	requestCount++;
	let pathname;
	try {
		({ pathname } = new URL(req.url || "/", "http://x"));
	} catch {
		res.writeHead(400, { "Content-Type": "text/plain" }).end("Bad request");
		return;
	}
	if (pathname.startsWith("/api/")) {
		handleApi(req, res, pathname).catch((err) => {
			logError(err, pathname);
			if (!res.headersSent) {
				sendJson(res, 500, { error: "Server error." });
			} else if (!res.writableEnded) {
				res.end();
			}
		});
		return;
	}
	if (req.method === "GET" && pathname === "/beta") {
		const HAS_BETA_FEATURES = false;
		if (!HAS_BETA_FEATURES) {
			const emptyHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>MathLabOS Beta</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 20% 20%, #162238 0%, #0b0f17 60%, #070a10 100%);
    color: #e8eaed;
    font-family: "Google Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
    padding: 20px;
  }
  .card {
    width: 100%;
    max-width: 400px;
    background: rgba(24, 29, 39, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 18px;
    padding: 28px 24px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(16px);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #8ab4f8;
    background: rgba(138, 180, 248, 0.14);
    border: 1px solid rgba(138, 180, 248, 0.3);
    margin-bottom: 14px;
  }
  h1 { font-size: 21px; font-weight: 600; margin-bottom: 8px; }
  p { font-size: 13.5px; color: #9aa0a6; line-height: 1.55; margin-bottom: 20px; }
  a.btn {
    display: inline-block;
    width: 100%;
    text-align: center;
    padding: 11px 16px;
    border-radius: 10px;
    background: #8ab4f8;
    color: #0b101b;
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
  }
  a.btn:hover { filter: brightness(1.06); }
</style>
</head>
<body>
  <main class="card">
    <div class="badge">Beta Preview</div>
    <h1>Nothing in Beta right now</h1>
    <p>There is nothing to test at the moment — all recent features are already live on the main site. Check back later!</p>
    <a class="btn" href="/">Back to MathLabOS</a>
  </main>
</body>
</html>`;
			res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
			res.end(emptyHtml);
			return;
		}
		if (isBetaUnlocked(req)) {
			res.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
			res.end();
			return;
		}
		const betaHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>MathLabOS Beta Access</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 20% 20%, #162238 0%, #0b0f17 60%, #070a10 100%);
    color: #e8eaed;
    font-family: "Google Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
    padding: 20px;
  }
  .card {
    width: 100%;
    max-width: 390px;
    background: rgba(24, 29, 39, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 18px;
    padding: 28px 24px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(16px);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #8ab4f8;
    background: rgba(138, 180, 248, 0.14);
    border: 1px solid rgba(138, 180, 248, 0.3);
    margin-bottom: 14px;
  }
  h1 { font-size: 21px; font-weight: 600; margin-bottom: 6px; }
  p { font-size: 13.5px; color: #9aa0a6; line-height: 1.5; margin-bottom: 20px; }
  form { display: flex; flex-direction: column; gap: 12px; }
  input[type="password"] {
    width: 100%;
    padding: 11px 14px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(10, 14, 22, 0.8);
    color: #e8eaed;
    font-size: 14px;
    outline: none;
    transition: border-color 0.15s ease;
  }
  input[type="password"]:focus { border-color: #8ab4f8; }
  button {
    padding: 11px 16px;
    border: none;
    border-radius: 10px;
    background: #8ab4f8;
    color: #0b101b;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: filter 0.15s ease;
  }
  button:hover { filter: brightness(1.06); }
  button:disabled { opacity: 0.6; cursor: default; }
  .error {
    min-height: 18px;
    font-size: 13px;
    color: #f28b82;
    margin-top: 2px;
  }
</style>
</head>
<body>
  <main class="card">
    <div class="badge">Beta Preview</div>
    <h1>MathLabOS Beta Access</h1>
    <p>Enter the beta password to unlock experimental apps and features on this device.</p>
    <form id="beta-form">
      <input id="pw" type="password" placeholder="Enter beta password" autocomplete="off" autofocus required />
      <button id="submit-btn" type="submit">Unlock Beta</button>
      <div id="err" class="error" role="alert"></div>
    </form>
  </main>
  <script>
    const form = document.getElementById("beta-form");
    const pw = document.getElementById("pw");
    const err = document.getElementById("err");
    const btn = document.getElementById("submit-btn");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.textContent = "";
      btn.disabled = true;
      try {
        const res = await fetch("/api/beta/unlock", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: pw.value }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          window.location.href = "/";
          return;
        }
        err.textContent = data.error || "Incorrect beta password.";
        pw.select();
      } catch {
        err.textContent = "Network error. Try again.";
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
		res.writeHead(200, {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
		});
		res.end(betaHtml);
		return;
	}
	// /os is the MathLabOS desktop. It is served by the same app page, which opens the desktop itself.
	if (pathname === "/addons" || pathname === "/addons.html" || pathname === "/api" || pathname === "/api.html") {
		res.writeHead(302, { Location: "/developers", "Cache-Control": "no-store" });
		res.end();
		return;
	}
	const isDevRoute =
		pathname === "/developers" ||
		pathname === "/developers/" ||
		pathname === "/developer" ||
		pathname === "/developer/";
	const staticPath = (pathname === "/os" || isDevRoute) ? "/" : pathname;
	serveStatic(req, res, staticPath);
});

function rejectUpgrade(socket, code, reason) {
	try {
		socket.write(`HTTP/1.1 ${code} ${reason}\r\nConnection: close\r\n\r\n`);
	} catch {}
	socket.destroy();
}

function authorizeUpgrade(req, socket) {
	if (!isAllowedWrite(req)) {
		rejectUpgrade(socket, 403, "Forbidden");
		return null;
	}
	const session = sessionFor(req);
	if (!session) {
		rejectUpgrade(socket, 401, "Unauthorized");
		return null;
	}
	const user = db.users[session.email];
	if (!user || user.banned || user.suspended || user.mustChangePassword) {
		rejectUpgrade(socket, 403, "Forbidden");
		return null;
	}
	if (db.config.maintenance && !isAdminAccount(session.email)) {
		rejectUpgrade(socket, 503, "Service Unavailable");
		return null;
	}
	return session;
}

server.on("upgrade", (req, socket, head) => {
	socket.on("error", () => {});
	const url = req.url || "";
	if (url.startsWith("/ws/multiplayer")) {
		if (!authorizeUpgrade(req, socket)) return;
		multiplayer.wss.handleUpgrade(req, socket, head, (ws) => multiplayer.wss.emit("connection", ws, req));
		return;
	}
	if (url.startsWith("/ws/chat")) {
		if (!authorizeUpgrade(req, socket)) return;
		chatV2.wss.handleUpgrade(req, socket, head, (ws) => chatV2.wss.emit("connection", ws, req));
		return;
	}
	if (url.startsWith("/chat-ws")) {
		if (!authorizeUpgrade(req, socket)) return;
		chat.wss.handleUpgrade(req, socket, head, (ws) => chat.wss.emit("connection", ws, req));
		return;
	}
	if (url.startsWith("/wisp/")) {
		const session = authorizeUpgrade(req, socket);
		if (!session) return;
		if (db.proxyThrottles?.users?.[session.email]?.throttled) {
			rejectUpgrade(socket, 429, "Too Many Requests");
			return;
		}
		proxyStats.activeStreams += 1;
		recordProxyUsage(session.email, 0, true);
		socket.on("data", (chunk) => {
			recordProxyUsage(session.email, chunk.length, false);
		});
		const origWrite = socket.write.bind(socket);
		socket.write = (chunk, ...args) => {
			if (chunk) {
				const len = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
				recordProxyUsage(session.email, len, false);
			}
			return origWrite(chunk, ...args);
		};
		socket.once("close", () => {
			proxyStats.activeStreams = Math.max(0, proxyStats.activeStreams - 1);
		});
		wisp.routeRequest(req, socket, head);
	} else {
		socket.destroy();
	}
});

process.on("uncaughtException", (err) => {
	logError(err, "uncaughtException");
});
process.on("unhandledRejection", (reason) => {
	logError(reason instanceof Error ? reason : new Error(String(reason)), "unhandledRejection");
});

// Let pending saves finish before the process exits, so a deploy or restart doesn't lose the last change.
for (const signal of ["SIGTERM", "SIGINT"]) {
	process.once(signal, async () => {
		server.close();
		await store.close().catch(() => {});
		process.exit(0);
	});
}

server.listen(PORT, HOST, () => {
	refreshBlocklist();
	console.log(`MathLab running at http://${HOST}:${PORT}`);
	console.log(`Admin accounts: ${ADMIN_EMAILS.join(", ")}`);
});
