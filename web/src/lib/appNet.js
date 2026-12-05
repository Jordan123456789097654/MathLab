// Network access for apps: a request an app makes is sent through the same wisp proxy the browser uses,
// so apps can reach websites that block direct browser requests (no CORS limits).
import LibcurlClient from "@mercuryworkshop/libcurl-transport";

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024; // 64 MB per response (Unity game builds are large)
const MAX_BODY_CHARS = 1024 * 1024; // 1 MB per request body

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

/**
 * Makes one request through the proxy. Returns a plain object the app side can rebuild as a Response.
 * Only http and https addresses are allowed, and responses are capped at 5 MB.
 */
// One request at a time: concurrent requests on one proxy client got their responses mixed up.
let queue = Promise.resolve();
export function proxyFetch(args) {
	const run = queue.then(() => proxyFetchOne(args));
	queue = run.catch(() => {});
	return run;
}

async function proxyFetchOne({ url, method = "GET", headers = {}, body = null }) {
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
	const c = await readyClient();
	const res = await c.request(target, verb, body, raw, undefined);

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
