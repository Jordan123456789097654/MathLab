// Keeps the browser's proxy cookies and the proxied sites' local storage with the account, not the device.
// School devices clear cookies and site data at shutdown, so the state is saved on the server and restored after sign-in.
import { api } from "./api.js";
import { appNetCookieJar, setCookieChangeCallback } from "./appNet.js";

const SAVE_EVERY_MS = 20 * 1000;
const COOKIE_DEBOUNCE_MS = 1000;

// The proxy stores a site's localStorage in this browser as "host@key". Those keys are the only ones synced.
function isProxyStorageKey(key) {
	return key.includes("@") && !key.startsWith("mathlabos");
}

function captureStorage() {
	const out = {};
	try {
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key && isProxyStorageKey(key)) out[key] = localStorage.getItem(key) ?? "";
		}
	} catch {}
	return out;
}

function clearProxyStorage() {
	try {
		const keys = [];
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key && isProxyStorageKey(key)) keys.push(key);
		}
		keys.forEach((k) => localStorage.removeItem(k));
	} catch {}
}

// Replaces this device's proxy cookies and site storage with the account's saved copy.
export async function restoreBrowserState(controller) {
	const saved = await api("GET", "/api/browser/state");
	controller.cookieJar.clear();
	if (saved.cookies) controller.cookieJar.load(saved.cookies);
	// Restore the appNet (libcurl) cookie jar as well.
	appNetCookieJar.load(saved.appNetCookies || null);
	clearProxyStorage();
	for (const [k, v] of Object.entries(saved.storage || {})) {
		try {
			localStorage.setItem(k, v);
		} catch {}
	}
	return saved.updatedAt || 0;
}

// Saves the account's browser state now and then, and when the page is left. Returns a function that stops it.
export function startBrowserSync(controller) {
	let last = "";
	let stopped = false;
	let debounceTimer = null;

	async function save({ keepalive = false, force = false } = {}) {
		if (stopped && !force) return;
		const body = {
			cookies: controller.cookieJar.dump(),
			appNetCookies: appNetCookieJar.dump(),
			storage: captureStorage(),
		};
		const text = JSON.stringify(body);
		if (text === last) return;
		try {
			const res = await fetch("/api/browser/state", {
				method: "PUT",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: text,
				keepalive,
			});
			if (res.ok) last = text;
		} catch {}
	}

	// Debounced save triggered by cookie jar changes (e.g. right after a login redirect).
	function onCookieChange() {
		if (stopped) return;
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => save(), COOKIE_DEBOUNCE_MS);
	}

	setCookieChangeCallback(onCookieChange);

	const timer = setInterval(() => save(), SAVE_EVERY_MS);
	const onVisibility = () => {
		if (document.visibilityState === "hidden") save({ keepalive: true });
	};
	const onPageHide = () => {
		save({ keepalive: true });
	};
	document.addEventListener("visibilitychange", onVisibility);
	window.addEventListener("pagehide", onPageHide);

	return () => {
		stopped = true;
		clearTimeout(debounceTimer);
		setCookieChangeCallback(null);
		clearInterval(timer);
		document.removeEventListener("visibilitychange", onVisibility);
		window.removeEventListener("pagehide", onPageHide);
		return save({ keepalive: true, force: true });
	};
}

// Removes this device's proxy cookies and site storage on sign-out, so the next person gets none of them.
export function clearBrowserState(controller) {
	try {
		controller?.cookieJar?.clear();
	} catch {}
	appNetCookieJar.clear();
	clearProxyStorage();
	try {
		localStorage.removeItem("mathlabos-browser-downloads-v1");
	} catch {}
}
