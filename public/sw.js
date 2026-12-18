try {
	importScripts("/controller/controller.sw.js");
} catch (err) {
	console.error("[sw] failed to load controller.sw.js:", err);
}

const SCRAMJET_PREFIX = "/scramjet/";
const SCRAMJET_STATIC_RE = /^\/scramjet\/(scramjet\.[^/]+|[^/]+\.(js|mjs|wasm|css|map))$/i;

self.addEventListener("install", () => {
	self.skipWaiting();
});

self.addEventListener("activate", (e) => {
	e.waitUntil(self.clients.claim());
});

// On cold SW wake-up, Scramjet's in-memory controller list can be empty until a client re-registers.
// Gently poke open clients to revive and wait briefly before letting /scramjet/ fail with a clean retry page.
async function waitForController(e, maxWaitMs = 1500) {
	if (typeof $scramjetController === "undefined") return false;
	if ($scramjetController.shouldRoute(e)) return true;
	try {
		const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
		for (const c of list) c.postMessage({ $controller$swrevive: true });
	} catch {}
	const deadline = Date.now() + maxWaitMs;
	while (Date.now() < deadline) {
		await new Promise((r) => setTimeout(r, 60));
		if ($scramjetController.shouldRoute(e)) return true;
	}
	return $scramjetController.shouldRoute(e);
}

addEventListener("fetch", (e) => {
	if (typeof $scramjetController === "undefined") return;
	const url = new URL(e.request.url);
	if (url.origin !== self.location.origin) return;
	if (SCRAMJET_STATIC_RE.test(url.pathname)) return;

	if ($scramjetController.shouldRoute(e)) {
		e.respondWith($scramjetController.route(e));
		return;
	}

	if (url.pathname.startsWith(SCRAMJET_PREFIX)) {
		e.respondWith((async () => {
			const ready = await waitForController(e);
			if (ready) return $scramjetController.route(e);
			return new Response(
				"<!doctype html><meta charset=utf-8><title>Proxy waking up</title><style>body{font:14px/1.5 system-ui;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0}button{padding:8px 16px;border-radius:8px;border:0;background:#4c8df6;color:#fff;cursor:pointer}</style><div style='text-align:center'><h3>Proxy worker is waking up…</h3><p>Click reload to continue.</p><button onclick='location.reload()'>Reload</button></div>",
				{ status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
			);
		})());
	}
});
