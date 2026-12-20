// Saved browser state. Uses the same storage key as the classic version, so data carries over.
import { api } from "./api.js";

export const LOCAL_KEY = "scramjet-state-v1";
export const MAX_HISTORY = 2000;

export const SEARCH_ENGINES = {
	ddg: { name: "DuckDuckGo", template: "https://duckduckgo.com/?q=%s" },
	brave: { name: "Brave Search", template: "https://search.brave.com/search?q=%s" },
	google: { name: "Google", template: "https://www.google.com/search?q=%s" },
	startpage: { name: "Startpage", template: "https://www.startpage.com/sp/search?query=%s" },
	bing: { name: "Bing", template: "https://www.bing.com/search?q=%s" },
};

export const ACCENTS = {
	blue: { name: "Blue", accent: "#8ab4f8", primary: "#1a73e8" },
	green: { name: "Green", accent: "#81c995", primary: "#188038" },
	purple: { name: "Purple", accent: "#c58af9", primary: "#8430ce" },
	red: { name: "Red", accent: "#f28b82", primary: "#c5221f" },
};

export const DNS_PROVIDERS = {
	system: { name: "System Default", url: "" },
	cloudflare: { name: "Cloudflare (1.1.1.1)", url: "https://cloudflare-dns.com/dns-query" },
	quad9: { name: "Quad9 (9.9.9.9)", url: "https://dns.quad9.net/dns-query" },
	adguard: { name: "AdGuard DNS", url: "https://dns.adguard-dns.com/dns-query" },
};

export const DEFAULT_WORKSPACES = [
	{ id: "default", name: "Default", tabs: [] },
	{ id: "school", name: "School", tabs: [] },
	{ id: "research", name: "Research", tabs: [] },
	{ id: "gaming", name: "Gaming", tabs: [] },
];

export const DEFAULT_SETTINGS = {
	searchEngine: "ddg",
	newTabStyle: "opium",
	hibernateMinutes: 0,
	forceDark: false,
	compactTabs: false,
	homepage: "",
	showBookmarksBar: true,
	showHomeButton: true,
	onStartup: "session",
	accent: "blue",
	theme: "system",
	saveHistory: true,
	rememberTabs: true,
	searchSuggestions: true,
	adBlock: true,
	dnsProvider: "cloudflare",
	customBlockDomains: [],
	customAdBlockDomains: [],
};

export function defaultState() {
	return {
		settings: { ...DEFAULT_SETTINGS, customBlockDomains: [], customAdBlockDomains: [] },
		bookmarks: [],
		history: [],
		session: [],
		workspaces: DEFAULT_WORKSPACES.map((w) => ({ ...w, tabs: [] })),
		activeWorkspace: "default",
		installed: {},
		extensionData: {},
		zoom: {},
	};
}

function normalizeWorkspaces(rawWorkspaces) {
	if (!Array.isArray(rawWorkspaces) || rawWorkspaces.length === 0) {
		return DEFAULT_WORKSPACES.map((w) => ({ ...w, tabs: [] }));
	}
	const seen = new Set();
	const out = [];
	for (const w of rawWorkspaces) {
		if (!w || typeof w !== "object" || !w.id) continue;
		const id = String(w.id);
		if (seen.has(id)) continue;
		seen.add(id);
		out.push({
			id,
			name: String(w.name || id),
			tabs: Array.isArray(w.tabs) ? w.tabs : [],
		});
	}
	return out.length > 0 ? out : DEFAULT_WORKSPACES.map((w) => ({ ...w, tabs: [] }));
}

export function mergeState(raw) {
	const base = defaultState();
	if (!raw || typeof raw !== "object") return base;
	const obj = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
	const rawSettings = obj(raw.settings);
	const normalizeDomains = (arr) =>
		Array.isArray(arr) ? arr.map((d) => String(d).trim().toLowerCase()).filter(Boolean) : [];
	const customAdBlockDomains = normalizeDomains(
		rawSettings.customAdBlockDomains ?? rawSettings.customBlockDomains
	);
	const customBlockDomains = normalizeDomains(
		rawSettings.customBlockDomains ?? rawSettings.customAdBlockDomains
	);
	const settings = {
		...base.settings,
		...rawSettings,
		searchEngine: rawSettings.searchEngine === "duckduckgo" ? "ddg" : (rawSettings.searchEngine || base.settings.searchEngine),
		customBlockDomains,
		customAdBlockDomains,
	};
	const workspaces = normalizeWorkspaces(raw.workspaces);
	const activeWorkspace =
		typeof raw.activeWorkspace === "string" && workspaces.some((w) => w.id === raw.activeWorkspace)
			? raw.activeWorkspace
			: workspaces[0].id;
	return {
		settings,
		bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
		history: Array.isArray(raw.history) ? raw.history.slice(0, MAX_HISTORY) : [],
		session: Array.isArray(raw.session) ? raw.session : [],
		workspaces,
		activeWorkspace,
		installed: obj(raw.installed),
		extensionData: obj(raw.extensionData),
		zoom: obj(raw.zoom),
	};
}

export function loadState() {
	try {
		return mergeState(JSON.parse(localStorage.getItem(LOCAL_KEY)));
	} catch {
		return defaultState();
	}
}

// When signed in, changes are also pushed to the server after a short pause.
// Open tabs stay on each device; everything else (bookmarks, history, settings, extensions) syncs.
let syncAccount = null;
let pushTimer = null;
let onRemoteStamp = () => {};

export function setSyncAccount(email, onStamp = () => {}) {
	if (pushTimer !== null) {
		clearTimeout(pushTimer);
		pushTimer = null;
	}
	syncAccount = email;
	onRemoteStamp = onStamp;
}

export function hasPendingPush() {
	return pushTimer !== null;
}

export function syncable(state) {
	const { session, ...rest } = state;
	return rest;
}

// Sign-in: combine this device's data with the account's, so nothing from either side is lost.
export function mergeOnSignIn(local, remote) {
	const urls = new Set(remote.bookmarks.map((b) => b.url));
	const history = [...remote.history, ...local.history];
	const seen = new Set();
	const uniqueHistory = history
		.filter((h) => {
			const key = h.url + "|" + h.time;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.sort((a, b) => b.time - a.time)
		.slice(0, MAX_HISTORY);
	return {
		...remote,
		bookmarks: [...remote.bookmarks, ...local.bookmarks.filter((b) => !urls.has(b.url))],
		history: uniqueHistory,
		installed: { ...local.installed, ...remote.installed },
		extensionData: { ...local.extensionData, ...remote.extensionData },
		zoom: { ...local.zoom, ...remote.zoom },
		session: local.session,
	};
}

// Later pulls from the account: the newest saved copy wins, and this device keeps its open tabs.
export function applyRemote(remote, local) {
	return { ...remote, session: local.session };
}

export function saveState(state, { push = true } = {}) {
	try {
		localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
	} catch {}
	if (push && syncAccount) {
		const accountForPush = syncAccount;
		clearTimeout(pushTimer);
		pushTimer = setTimeout(() => {
			pushTimer = null;
			if (syncAccount !== accountForPush) return;
			api("PUT", "/api/state", { state: syncable(state) })
				.then((res) => {
					if (syncAccount === accountForPush) onRemoteStamp(res.updatedAt);
				})
				.catch(() => {});
		}, 800);
	}
}

const IPV4_RE = /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)(:\d+)?([/?#]\S*)?$/;
const DOMAIN_RE = /^(?:[\w-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i;
const LOCALHOST_RE = /^localhost(:\d+)?([/?#]\S*)?$/i;

export function toUrl(input, engineKey) {
	const value = input.trim();
	if (/^https?:\/\//i.test(value)) return value;
	if (LOCALHOST_RE.test(value) || IPV4_RE.test(value) || DOMAIN_RE.test(value)) return "https://" + value;
	const engine =
		engineKey === "duckduckgo"
			? SEARCH_ENGINES.ddg
			: engineKey === "wikipedia"
				? { template: "https://en.wikipedia.org/w/index.php?search=%s" }
				: (SEARCH_ENGINES[engineKey] ?? SEARCH_ENGINES.ddg);
	return engine.template.replace("%s", encodeURIComponent(value));
}

export function hostOf(url) {
	try {
		return new URL(url).hostname.toLowerCase();
	} catch {
		return "";
	}
}

// Applies the chosen theme: "light", "dark", "midnight", or "system" (follow the operating system).
export function applyTheme(theme) {
	const dark = theme === "dark" || theme === "midnight" || (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
	document.documentElement.dataset.theme = dark ? "dark" : "light";
	if (theme === "midnight") {
		document.documentElement.dataset.themeVariant = "midnight";
	} else {
		delete document.documentElement.dataset.themeVariant;
	}
}

// Applies both theme and accent color variables from settings.
export function applyAppearance(settings) {
	applyTheme(settings?.theme);
	const c = ACCENTS[settings?.accent] ?? ACCENTS.blue;
	document.documentElement.style.setProperty("--accent", c.accent);
	document.documentElement.style.setProperty("--primary", c.primary);
}
