// Pure cookie jar logic — no browser-only imports, so it can be tested in Node.js.
// A jar is a Map: hostname → Map("path|name" → { name, value, path, expires }).

// Parses one Set-Cookie header value into its parts.
export function parseSetCookie(value) {
	const parts = value.split(";").map((p) => p.trim());
	const eq = parts[0].indexOf("=");
	if (eq < 0) return null;
	const cookie = { name: parts[0].slice(0, eq).trim(), value: parts[0].slice(eq + 1).trim(), path: "/", expires: null };
	for (const attr of parts.slice(1)) {
		const i = attr.indexOf("=");
		const key = (i < 0 ? attr : attr.slice(0, i)).trim().toLowerCase();
		const val = i < 0 ? "" : attr.slice(i + 1).trim();
		if (key === "path" && val) cookie.path = val;
		if (key === "max-age") cookie.expires = Date.now() + Number(val) * 1000;
		if (key === "expires" && cookie.expires === null) {
			const t = Date.parse(val);
			if (!Number.isNaN(t)) cookie.expires = t;
		}
	}
	return cookie.name ? cookie : null;
}

// Stores cookies from rawHeaders (array of [name, value] pairs) into jar for hostname.
export function storeCookies(jar, hostname, rawHeaders) {
	for (const [k, v] of rawHeaders) {
		if (k.toLowerCase() !== "set-cookie") continue;
		const c = parseSetCookie(String(v));
		if (!c) continue;
		if (!jar.has(hostname)) jar.set(hostname, new Map());
		const hostJar = jar.get(hostname);
		const key = c.path + "|" + c.name;
		// Max-Age=0 or a past Expires date deletes the stored entry.
		if (c.expires !== null && c.expires <= Date.now()) hostJar.delete(key);
		else hostJar.set(key, c);
	}
}

// Returns a Cookie header string for hostname / requestPath, pruning expired cookies.
export function getCookieHeader(jar, hostname, requestPath) {
	const hostJar = jar.get(hostname);
	if (!hostJar) return null;
	const now = Date.now();
	const pairs = [];
	for (const [key, c] of hostJar) {
		if (c.expires !== null && c.expires <= now) {
			hostJar.delete(key);
			continue;
		}
		if (!requestPath.startsWith(c.path)) continue;
		pairs.push(c.name + "=" + c.value);
	}
	return pairs.length ? pairs.join("; ") : null;
}

// Serializes the jar to a plain JSON-serializable object, skipping expired cookies.
export function dumpJar(jar) {
	const out = {};
	const now = Date.now();
	for (const [host, hostJar] of jar) {
		const cookies = [];
		for (const [, c] of hostJar) {
			if (c.expires !== null && c.expires <= now) continue;
			cookies.push({ name: c.name, value: c.value, path: c.path, expires: c.expires });
		}
		if (cookies.length) out[host] = cookies;
	}
	return out;
}

// Loads a plain object (from dumpJar) into jar, discarding expired cookies.
export function loadJar(jar, data) {
	jar.clear();
	if (!data || typeof data !== "object") return;
	const now = Date.now();
	for (const [host, cookies] of Object.entries(data)) {
		if (!Array.isArray(cookies)) continue;
		const hostJar = new Map();
		for (const c of cookies) {
			if (!c || typeof c !== "object" || !c.name) continue;
			if (c.expires !== null && c.expires !== undefined && c.expires <= now) continue;
			const path = typeof c.path === "string" ? c.path : "/";
			const key = path + "|" + c.name;
			hostJar.set(key, { name: String(c.name), value: String(c.value ?? ""), path, expires: c.expires ?? null });
		}
		if (hostJar.size) jar.set(host, hostJar);
	}
}
