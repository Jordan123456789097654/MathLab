// Custom cursor packs and CSS injection for MathLabOS themes.

const SHELL_KEY = "mathlabos-shell-v1";
const STYLE_ID = "mathlab-theme-cursor";

export const CURSOR_PRESETS = ["default", "crosshair", "neon-dot", "retro-arrow"];

function readCustomTheme() {
	try {
		const shell = JSON.parse(localStorage.getItem(SHELL_KEY) ?? "{}") || {};
		return shell.customTheme && typeof shell.customTheme === "object" ? shell.customTheme : null;
	} catch {
		return null;
	}
}

function sanitizeImageDataUrl(url) {
	if (typeof url !== "string") return null;
	const trimmed = url.trim();
	if (!trimmed.startsWith("data:image/")) return null;
	// Strip characters that could break out of CSS url("...")
	if (/["\\\n\r]/.test(trimmed)) return null;
	return trimmed;
}

function sanitizeColor(color, fallback) {
	if (typeof color !== "string") return fallback;
	const trimmed = color.trim();
	if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
	if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/.test(trimmed)) return trimmed;
	return fallback;
}

function svgDataUri(svg) {
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getPresetCursors(preset, accentColor) {
	const accent = sanitizeColor(accentColor, "#22d3ee");

	switch (preset) {
		case "crosshair": {
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="#000" stroke-opacity="0.55" stroke-width="2.5"/><circle cx="12" cy="12" r="7" fill="none" stroke="${accent}" stroke-width="1.5"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="#000" stroke-opacity="0.55" stroke-width="2.5" stroke-linecap="round"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><circle cx="12" cy="12" r="1.5" fill="${accent}"/></svg>`;
			const uri = svgDataUri(svg);
			return {
				defaultCursor: `url("${uri}") 12 12, crosshair`,
				pointerCursor: `url("${uri}") 12 12, pointer`,
			};
		}
		case "neon-dot": {
			const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.95"/><stop offset="45%" stop-color="${accent}" stop-opacity="0.45"/><stop offset="100%" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><circle cx="12" cy="12" r="10" fill="url(#g)"/><circle cx="12" cy="12" r="4" fill="${accent}" stroke="#ffffff" stroke-width="1.4"/></svg>`;
			const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.75"/><circle cx="12" cy="12" r="4.5" fill="#ffffff" stroke="${accent}" stroke-width="1.8"/></svg>`;
			return {
				defaultCursor: `url("${svgDataUri(defaultSvg)}") 12 12, auto`,
				pointerCursor: `url("${svgDataUri(pointerSvg)}") 12 12, pointer`,
			};
		}
		case "retro-arrow": {
			const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" shape-rendering="crispEdges"><path d="M2 2h2v2h2v2h2v2h2v2h2v2h2v2h-5v4h-2v-3H9v-2H7v3H5v-2H2V2z" fill="#000"/><path d="M3 3h1v2h2v2h2v2h2v2h2v2h-4v3H8v-3H6v-2H4v2H3V3z" fill="#fff"/></svg>`;
			const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" shape-rendering="crispEdges"><path d="M2 2h2v2h2v2h2v2h2v2h2v2h2v2h-5v4h-2v-3H9v-2H7v3H5v-2H2V2z" fill="#000"/><path d="M3 3h1v2h2v2h2v2h2v2h2v2h-4v3H8v-3H6v-2H4v2H3V3z" fill="${accent}"/></svg>`;
			return {
				defaultCursor: `url("${svgDataUri(defaultSvg)}") 2 2, auto`,
				pointerCursor: `url("${svgDataUri(pointerSvg)}") 2 2, pointer`,
			};
		}
		case "default":
		default:
			return null;
	}
}

/**
 * Build scoped CSS for `.os-root` applying either a custom uploaded cursor
 * image (`customTheme.cursorImage`) or a preset cursor pack.
 */
export function buildCursorCss(customTheme) {
	if (!customTheme || typeof customTheme !== "object") return "";

	const customImg = sanitizeImageDataUrl(customTheme.cursorImage);
	let cursors = null;

	if (customImg) {
		cursors = {
			defaultCursor: `url("${customImg}") 4 4, auto`,
			pointerCursor: `url("${customImg}") 4 4, pointer`,
		};
	} else {
		const preset = customTheme.cursorPack || customTheme.cursorPreset || customTheme.cursor || "default";
		cursors = getPresetCursors(preset, customTheme.accentColor);
	}

	if (!cursors) return "";

	return [
		`.os-root {`,
		`  --os-cursor: ${cursors.defaultCursor};`,
		`  --os-cursor-pointer: ${cursors.pointerCursor};`,
		`  cursor: var(--os-cursor);`,
		`}`,
		`.os-root button,`,
		`.os-root a,`,
		`.os-root [role="button"],`,
		`.os-root select,`,
		`.os-root label[for],`,
		`.os-root summary {`,
		`  cursor: var(--os-cursor-pointer);`,
		`}`,
	].join("\n");
}

/**
 * Apply custom theme cursor CSS into `<style id="mathlab-theme-cursor">`.
 * If `customTheme` is omitted, reads it from `mathlabos-shell-v1`.
 */
export function applyThemeCursor(customTheme) {
	if (typeof document === "undefined") return "";
	const theme = customTheme === undefined ? readCustomTheme() : customTheme;
	const css = buildCursorCss(theme);

	let styleEl = document.getElementById(STYLE_ID);
	if (!styleEl) {
		if (!css) return "";
		styleEl = document.createElement("style");
		styleEl.id = STYLE_ID;
		document.head.appendChild(styleEl);
	}
	styleEl.textContent = css;
	return css;
}
