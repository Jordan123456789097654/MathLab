// Saved browser state. Uses the same storage key as the classic version, so data carries over.
import { api } from "./api.js";

export const LOCAL_KEY = "scramjet-state-v1";

export const SEARCH_ENGINES = {
	duckduckgo: { name: "DuckDuckGo", template: "https://duckduckgo.com/?q=%s" },
	bing: { name: "Bing", template: "https://www.bing.com/search?q=%s" },
	brave: { name: "Brave Search", template: "https://search.brave.com/search?q=%s" },
	wikipedia: { name: "Wikipedia", template: "https://en.wikipedia.org/w/index.php?search=%s" },
};

export const ACCENTS = {
	blue: { name: "Blue", accent: "#8ab4f8", primary: "#1a73e8" },
	green: { name: "Green", accent: "#81c995", primary: "#188038" },
	purple: { name: "Purple", accent: "#c58af9", primary: "#8430ce" },
	red: { name: "Red", accent: "#f28b82", primary: "#c5221f" },
};

export function defaultState() {
	return {
		settings: {
			searchEngine: "duckduckgo",
			homepage: "",
			showBookmarksBar: true,
			showHomeButton: true,
			onStartup: "session",
			accent: "blue",
			theme: "system",
			saveHistory: true,
			rememberTabs: true,
			searchSuggestions: true,
		},
		bookmarks: [],
		history: [],
		session: [],
		installed: {},
		extensionData: {},
		zoom: {},
	};
}

export function mergeState(raw) {
	const base = defaultState();
	if (!raw || typeof raw !== "object") return base;
	const obj = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
	return {
		settings: { ...base.settings, ...obj(raw.settings) },
		bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
		history: Array.isArray(raw.history) ? raw.history.slice(0, 2000) : [],
		session: Array.isArray(raw.session) ? raw.session : [],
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
		.slice(0, 2000);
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

export function saveState(state) {
	try {
		localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
	} catch {}
	if (syncAccount) {
		clearTimeout(pushTimer);
		pushTimer = setTimeout(() => {
			pushTimer = null;
			api("PUT", "/api/state", { state: syncable(state) })
				.then((res) => onRemoteStamp(res.updatedAt))
				.catch(() => {});
		}, 800);
	}
}

export function toUrl(input, engineKey) {
	const value = input.trim();
	if (/^https?:\/\//i.test(value)) return value;
	if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(value)) return "https://" + value;
	const engine = SEARCH_ENGINES[engineKey] ?? SEARCH_ENGINES.duckduckgo;
	return engine.template.replace("%s", encodeURIComponent(value));
}

export function hostOf(url) {
	try {
		return new URL(url).hostname.toLowerCase();
	} catch {
		return "";
	}
}

// Applies the chosen theme: "light", "dark", or "system" (follow the operating system).
export function applyTheme(theme) {
	const dark = theme === "dark" || (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
	document.documentElement.dataset.theme = dark ? "dark" : "light";
}
