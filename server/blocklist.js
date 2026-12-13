// Admin-managed blocklist. The built-in list stays enforced; admins add hosts on top of it.
// A host blocks itself and all of its subdomains.

const HOST_RE = /^(?=.{1,253}$)([a-z0-9-]+\.)+[a-z]{2,63}$/;

// Turns admin input into a bare host ("https://Example.com/x" -> "example.com"). Returns null if invalid.
export function normalizeHost(input) {
	let s = String(input || "").trim().toLowerCase();
	s = s.replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
	if (s.startsWith("www.")) s = s.slice(4);
	return HOST_RE.test(s) ? s : null;
}

function escapeRe(s) {
	const special = ".*+?^${}()|[]\/";
	return s.split("").map((c) => (special.includes(c) ? "\\" + c : c)).join("");
}

// Patterns for the Wisp server's hostname_blacklist (each has a .test(hostname) method).
export function buildPatterns(builtIn, entries) {
	const extra = (entries || []).map((e) => new RegExp("(^|\\.)" + escapeRe(e.host) + "$", "i"));
	return [...builtIn, ...extra];
}

export function validEntryInput(body) {
	const host = normalizeHost(body?.host);
	if (!host) return { error: "Enter a domain such as example.com (no http:// or paths)." };
	const reason = String(body?.reason || "").trim().slice(0, 120) || "This site is blocked by the MathLab administrators.";
	return { host, reason };
}
