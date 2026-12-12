// Network access for apps: a request an app makes is sent through the same wisp proxy the browser uses,
// so apps can reach websites that block direct browser requests (no CORS limits).
import LibcurlClient from "@mercuryworkshop/libcurl-transport";

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024; // 64 MB per response (Unity game builds are large)
const MAX_BODY_CHARS = 1024 * 1024; // 1 MB per request body
const FETCH_TIMEOUT_MS = 30 * 1000; // 30 s — prevents a stalled server from blocking the queue forever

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

// ---------- simple per-hostname cookie jar ----------
// Stores name=value pairs keyed by hostname. No path/expiry/secure matching —
// good enough for session cookies set during a login flow.
const cookieJar = new Map(); // hostname → { name: value }

function storeCookies(hostname, rawHeaders) {
	// rawHeaders is the array of [name, value] pairs from the libcurl response,
	// BEFORE the merge step that would concatenate multiple Set-Cookie values.
	for (const [k, v] of rawHeaders) {
		if (k.toLowerCase() !== "set-cookie") continue;
		// A Set-Cookie value looks like: name=val; Path=/; HttpOnly; ...
		const semi = v.indexOf(";");
		const pair = semi >= 0 ? v.slice(0, semi) : v;
		const eq = pair.indexOf("=");
		if (eq < 0) continue;
		const name = pair.slice(0, eq).trim();
		const value = pair.slice(eq + 1).trim();
		if (!cookieJar.has(hostname)) cookieJar.set(hostname, {});
		cookieJar.get(hostname)[name] = value;
	}
}

function getCookieHeader(hostname) {
	const jar = cookieJar.get(hostname);
	if (!jar) return null;
	const entries = Object.entries(jar);
	if (!entries.length) return null;
	return entries.map(([n, v]) => n + "=" + v).join("; ");
}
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
	const timer = new Promise((_, reject) =>
		setTimeout(() => reject(new Error("Request timed out after 30 s")), FETCH_TIMEOUT_MS),
	);
	return Promise.race([proxyFetchInner(args), timer]);
}

async function proxyFetchInner({ url, method = "GET", headers = {}, body = null }) {
	let target;
	try {
		target = new URL(String(url));
	} catch {
		throw new Error("That address is not valid.");
	}
	if (target.protocol !== "http:" && target.protocol !== "https:") {
		throw new Error("Only http and https addresses can be loaded.");
	}
	const verb = String(method || "GET").toUpperCase();
	if (!METHODS.has(verb)) throw new Error("Method not allowed: " + verb);
	if (typeof body === "string" && body.length > MAX_BODY_CHARS) {
		throw new Error("Request body is larger than 1 MB.");
	}

	const raw = Object.entries(headers || {}).map(([k, v]) => [String(k), String(v)]);

	// Inject stored cookies for this hostname if the app did not supply a Cookie header.
	const hasCookieHeader = raw.some(([k]) => k.toLowerCase() === "cookie");
	if (!hasCookieHeader) {
		const cookieStr = getCookieHeader(target.hostname);
		if (cookieStr) raw.push(["Cookie", cookieStr]);
	}

	const c = await readyClient();
	const res = await c.request(target, verb, body, raw, undefined);

	// Store any cookies from the response before merging headers.
	storeCookies(target.hostname, res.headers || []);

	// Read the body, but stop at the size cap.
	let buffer = new ArrayBuffer(0);
	if (res.body && verb !== "HEAD") {
		buffer = await new Response(res.body).arrayBuffer();
		if (buffer.byteLength > MAX_RESPONSE_BYTES) throw new Error("Response is larger than 64 MB.");
	}

	const outHeaders = {};
	for (const [k, v] of res.headers || []) {
		outHeaders[k] = outHeaders[k] ? outHeaders[k] + ", " + v : v;
	}
	return { status: res.status, statusText: res.statusText || "", headers: outHeaders, buffer };
}
