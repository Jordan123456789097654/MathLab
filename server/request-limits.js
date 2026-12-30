// In-memory limits for a single server instance.
export function createRequestLimits({ trustProxy = false, maxKeys = 10_000 } = {}) {
	const windows = new Map();
	function rateLimited(key, max, windowMs) {
		const now = Date.now();
		let entry = windows.get(key);
		if (!entry || entry.reset < now) {
			entry = { count: 0, reset: now + windowMs };
			windows.delete(key);
			windows.set(key, entry);
		}
		entry.count++;
		if (windows.size > maxKeys) {
			for (const [k, v] of windows) if (v.reset < now) windows.delete(k);
			while (windows.size > maxKeys) windows.delete(windows.keys().next().value);
		}
		return entry.count > max;
	}
	function clientIp(req) {
		if (trustProxy && typeof req.headers["x-forwarded-for"] === "string") {
			const parts = req.headers["x-forwarded-for"].split(",").map((s) => s.trim()).filter(Boolean);
			if (parts.length) return parts[parts.length - 1];
		}
		return req.socket.remoteAddress || "unknown";
	}
	return { rateLimited, clientIp };
}
