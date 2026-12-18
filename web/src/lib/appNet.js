// Network access for apps: a request an app makes is sent through the same wisp proxy the browser uses,
// so apps can reach websites that block direct browser requests (no CORS limits).
import LibcurlClient from "@mercuryworkshop/libcurl-transport";
import { isBlockedHostname } from "./blockedSites.js";
import { storeCookies, getCookieHeader, dumpJar, loadJar } from "./cookiejar.js";

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024; // 64 MB per response (Unity game builds are large)
const MAX_BODY_CHARS = 1024 * 1024; // 1 MB per request body
const FETCH_TIMEOUT_MS = 30 * 1000; // 30 s — prevents a stalled server from blocking the queue forever
const MAX_REDIRECTS = 10;

let client = null;
let starting = null;

function getClient() {
	if (!client) {
		const wisp = (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host + "/wisp/";
		client = new LibcurlClient({ wisp });
	}
	return client;
}

async function readyClient() {
	const c = getClient();
	if (c.ready) return c;
	if (!starting) {
		starting = c.init().catch((err) => {
			starting = null;
			throw err;
		});
	}
	await starting;
	return c;
}

// ---------- cookie jar ----------
// Stores name=value pairs keyed by hostname, using path/expiry matching.
// The jar itself is a Map: hostname → Map("path|name" → cookie object).
const _jar = new Map();

// Called whenever the jar is modified; registered externally (e.g. by browserSync) for debounced saves.
let _onCookieChange = null;

export function setCookieChangeCallback(fn) {
	_onCookieChange = typeof fn === "function" ? fn : null;
}

function _notifyChange() {
	if (_onCookieChange) _onCookieChange();
}

// Public controller used by browserSync to persist the jar with the account.
export const appNetCookieJar = {
	/** Serializes the jar to a plain object (expired cookies are pruned). */
	dump() {
		return dumpJar(_jar);
	},
	/** Replaces the jar contents from a previously dumped plain object. */
	load(data) {
		loadJar(_jar, data);
	},
	/** Empties the in-memory jar (called on sign-out so the next user gets a clean slate). */
	clear() {
		_jar.clear();
	},
};
// ----------------------------------------------------

/**
 * Makes one request through the proxy. Returns a plain object the app side can rebuild as a Response.
 * Only http and https addresses are allowed, and responses are capped at 64 MB.
 */
// One request at a time: concurrent requests on one proxy client got their responses mixed up.
let queue = Promise.resolve();
export function proxyFetch(args) {
	const run = queue.then(() => proxyFetchOne(args));
	queue = run.catch(() => {});
	return run;
}

// Wraps the actual fetch with a hard timeout so a stalled server cannot block the queue forever.
async function proxyFetchOne(args) {
	let timerId;
	const timer = new Promise((_, reject) => {
		timerId = setTimeout(() => {
			// Reset the shared client so a late response cannot bleed into the next queued request.
			client = null;
			starting = null;
			reject(new Error("Request timed out after 30 s"));
		}, FETCH_TIMEOUT_MS);
	});
	try {
		return await Promise.race([proxyFetchInner(args), timer]);
	} finally {
		clearTimeout(timerId);
	}
}

// GET and HEAD are safe to repeat, so a network error on them gets one more try after a short pause.
// Timeouts and bad input are not retried.
async function proxyFetchInner(args) {
	const verb = String(args.method || "GET").toUpperCase();
	try {
		return await proxyFetchAttempt(args);
	} catch (err) {
		const retryable = (verb === "GET" || verb === "HEAD") && err && err.name !== "TimeoutError" && !String(err.message).startsWith("Request timed out");
		const networkError = err && /network|could not connect|connection/i.test(String(err.message));
		if (!retryable || !networkError) throw err;
		await new Promise((r) => setTimeout(r, 500));
		return proxyFetchAttempt(args);
	}
}

async function proxyFetchAttempt({ url, method = "GET", headers = {}, body = null, _redirects = 0 }) {
	let target;
	try {
		target = new URL(String(url));
	} catch {
		throw new Error("That address is not valid.");
	}
	if (target.protocol !== "http:" && target.protocol !== "https:") {
		throw new Error("Only http and https addresses can be loaded.");
	}
	if (isBlockedHostname(target.hostname)) {
		throw new Error("This site is blocked in MathLab.");
	}
	const verb = String(method || "GET").toUpperCase();
	if (!METHODS.has(verb)) throw new Error("Method not allowed: " + verb);
	if (typeof body === "string" && body.length > MAX_BODY_CHARS) {
		throw new Error("Request body is larger than 1 MB.");
	}

	const isSecure = target.protocol === "https:";
	const raw = Object.entries(headers || {}).map(([k, v]) => [String(k), String(v)]);

	// Inject stored cookies for this hostname if the app did not supply a Cookie header.
	const hasCookieHeader = raw.some(([k]) => k.toLowerCase() === "cookie");
	if (!hasCookieHeader) {
		const cookieStr = getCookieHeader(_jar, target.hostname, target.pathname || "/", isSecure);
		if (cookieStr) raw.push(["Cookie", cookieStr]);
	}

	const c = await readyClient();
	const res = await c.request(target, verb, body, raw, undefined);

	// Store any cookies from the response before merging headers.
	// storeCookies is called here (before the redirect check) so login-redirect cookies are captured.
	if (storeCookies(_jar, target.hostname, res.headers || [], isSecure)) {
		_notifyChange();
	}

	// Follow redirects. libcurl-transport passes redirect:"manual" to its underlying session.fetch,
	// so 3xx responses are returned as-is and must be followed here.
	// (Evidence: node_modules/@mercuryworkshop/libcurl-transport/dist/index.js line ~6480)
	const isRedirect = res.status >= 300 && res.status < 400;
	if (isRedirect) {
		const locHeader = (res.headers || []).find(([k]) => k.toLowerCase() === "location");
		const loc = locHeader ? locHeader[1] : null;
		if (loc) {
			if (_redirects >= MAX_REDIRECTS) throw new Error("Too many redirects (stopped after " + MAX_REDIRECTS + ").");
			const nextParsed = new URL(loc, target.href);
			// 303 always becomes GET; 301/302 also become GET for POST (standard browser behavior).
			const nextMethod = (res.status === 303 || ((res.status === 301 || res.status === 302) && verb === "POST")) ? "GET" : verb;
			const nextBody = nextMethod !== verb ? null : body;
			const crossOrigin = nextParsed.origin !== target.origin;
			const nextHeaders = {};
			for (const [k, v] of Object.entries(headers || {})) {
				const lower = k.toLowerCase();
				if (nextMethod !== verb && (lower === "content-length" || lower === "content-type")) continue;
				if (crossOrigin && (lower === "authorization" || lower === "cookie")) continue;
				nextHeaders[k] = v;
			}
			return proxyFetchAttempt({ url: nextParsed.href, method: nextMethod, headers: nextHeaders, body: nextBody, _redirects: _redirects + 1 });
		}
	}

	// Read the body, streaming with a hard size cap before buffering.
	let buffer = new ArrayBuffer(0);
	if (res.body && verb !== "HEAD") {
		if (typeof res.body.getReader === "function") {
			const reader = res.body.getReader();
			const chunks = [];
			let total = 0;
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				total += value.byteLength;
				if (total > MAX_RESPONSE_BYTES) {
					try { await reader.cancel(); } catch {}
					throw new Error("Response is larger than 64 MB.");
				}
				chunks.push(value);
			}
			const merged = new Uint8Array(total);
			let offset = 0;
			for (const chunk of chunks) {
				merged.set(chunk, offset);
				offset += chunk.byteLength;
			}
			buffer = merged.buffer;
		} else {
			buffer = await new Response(res.body).arrayBuffer();
			if (buffer.byteLength > MAX_RESPONSE_BYTES) throw new Error("Response is larger than 64 MB.");
		}
	}

	const outHeaders = {};
	for (const [k, v] of res.headers || []) {
		outHeaders[k] = outHeaders[k] ? outHeaders[k] + ", " + v : v;
	}
	return { status: res.status, statusText: res.statusText || "", headers: outHeaders, buffer, url: target.href };
}
