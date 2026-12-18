// Pure cookie jar logic — no browser-only imports, so it can be tested in Node.js.
// A jar is a Map: hostname → Map("path|name" → { name, value, path, domain, hostOnly, secure, expires }).

// Parses one Set-Cookie header value into its parts.
export function parseSetCookie(value) {
	const parts = value.split(";").map((p) => p.trim());
	const eq = parts[0].indexOf("=");
	if (eq < 0) return null;
	const cookie = {
		name: parts[0].slice(0, eq).trim(),
		value: parts[0].slice(eq + 1).trim(),
		path: "/",
		domain: null,
		hostOnly: true,
		secure: false,
		expires: null,
	};
	for (const attr of parts.slice(1)) {
		const i = attr.indexOf("=");
		const key = (i < 0 ? attr : attr.slice(0, i)).trim().toLowerCase();
		const val = i < 0 ? "" : attr.slice(i + 1).trim();
		if (key === "path" && val) cookie.path = val.startsWith("/") ? val : "/";
		else if (key === "domain" && val) {
			const dom = val.replace(/^\.+/, "").toLowerCase();
			if (dom) {
				cookie.domain = dom;
				cookie.hostOnly = false;
			}
		} else if (key === "secure") cookie.secure = true;
		else if (key === "max-age" && /^-?\d+$/.test(val)) {
			const secs = Number(val);
			cookie.expires = secs <= 0 ? 0 : Date.now() + secs * 1000;
		} else if (key === "expires" && cookie.expires === null) {
			const t = Date.parse(val);
			if (!Number.isNaN(t)) cookie.expires = t;
		}
	}
	return cookie.name ? cookie : null;
}

function domainMatches(host, domain) {
	return host === domain || host.endsWith("." + domain);
}

// RFC 6265 section 5.1.4 path-match: /app matches /app and /app/foo, not /apple.
function pathMatches(requestPath, cookiePath) {
	const req = requestPath || "/";
	const cp = cookiePath || "/";
	if (req === cp) return true;
	if (!req.startsWith(cp)) return false;
	return cp.endsWith("/") || req[cp.length] === "/";
}

// Stores cookies from rawHeaders (array of [name, value] pairs) into jar for hostname.
// Returns true if the jar was mutated.
export function storeCookies(jar, hostname, rawHeaders, isSecure = true) {
	const host = String(hostname || "").toLowerCase();
	if (!host) return false;
	let mutated = false;
	const now = Date.now();
	for (const [k, v] of rawHeaders) {
		if (k.toLowerCase() !== "set-cookie") continue;
		const c = parseSetCookie(String(v));
		if (!c) continue;
		if (c.secure && !isSecure) continue;
		if (c.domain && !domainMatches(host, c.domain)) continue;
		const storeHost = c.domain || host;
		if (!jar.has(storeHost)) jar.set(storeHost, new Map());
		const hostJar = jar.get(storeHost);
		const key = c.path + "|" + c.name;
		// Max-Age<=0 or a past Expires date deletes the stored entry.
		if (c.expires !== null && c.expires <= now) {
			if (hostJar.delete(key)) mutated = true;
		} else {
			hostJar.set(key, c);
			mutated = true;
		}
	}
	return mutated;
}

// Returns a Cookie header string for hostname / requestPath, pruning expired cookies.
export function getCookieHeader(jar, hostname, requestPath, isSecure = true) {
	const host = String(hostname || "").toLowerCase();
	if (!host) return null;
	const now = Date.now();
	const pairs = [];
	const labels = host.split(".");
	for (let i = 0; i < labels.length; i++) {
		const candidate = labels.slice(i).join(".");
		const hostJar = jar.get(candidate);
		if (!hostJar) continue;
		for (const [key, c] of hostJar) {
			if (c.expires !== null && c.expires <= now) {
				hostJar.delete(key);
				continue;
			}
			if (c.hostOnly && candidate !== host) continue;
			if (c.secure && !isSecure) continue;
			if (!pathMatches(requestPath, c.path)) continue;
			pairs.push(c.name + "=" + c.value);
		}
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
			cookies.push({
				name: c.name,
				value: c.value,
				path: c.path,
				domain: c.domain ?? null,
				hostOnly: c.hostOnly !== false,
				secure: !!c.secure,
				expires: c.expires,
			});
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
			hostJar.set(key, {
				name: String(c.name),
				value: String(c.value ?? ""),
				path,
				domain: c.domain ?? null,
				hostOnly: c.hostOnly !== false,
				secure: !!c.secure,
				expires: c.expires ?? null,
			});
		}
		if (hostJar.size) jar.set(host.toLowerCase(), hostJar);
	}
}
