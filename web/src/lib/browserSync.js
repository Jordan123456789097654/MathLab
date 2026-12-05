// Keeps the browser's proxy cookies and the proxied sites' local storage with the account, not the device.
// School devices clear cookies and site data at shutdown, so the state is saved on the server and restored after sign-in.
import { api } from "./api.js";

const SAVE_EVERY_MS = 20 * 1000;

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

	async function save({ keepalive = false } = {}) {
		if (stopped) return;
		const body = { cookies: controller.cookieJar.dump(), storage: captureStorage() };
		const text = JSON.stringify(body);
		if (text === last) return;
		last = text;
		try {
			await fetch("/api/browser/state", {
				method: "PUT",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: text,
				keepalive,
			});
		} catch {}
	}

	const timer = setInterval(() => save(), SAVE_EVERY_MS);
	const onHide = () => {
		if (document.visibilityState === "hidden") save({ keepalive: true });
	};
	document.addEventListener("visibilitychange", onHide);
	window.addEventListener("pagehide", onHide);

	return () => {
		clearInterval(timer);
		document.removeEventListener("visibilitychange", onHide);
		window.removeEventListener("pagehide", onHide);
		save({ keepalive: true });
		stopped = true;
	};
}

// Removes this device's proxy cookies and site storage on sign-out, so the next person gets none of them.
export function clearBrowserState(controller) {
	try {
		controller?.cookieJar?.clear();
	} catch {}
	clearProxyStorage();
}
