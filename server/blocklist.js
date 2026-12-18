// Admin-managed blocklist. The built-in list stays enforced; admins add hosts on top of it.
// A host blocks itself and all of its subdomains. A bypass code, set by admins, unblocks a
// site for everyone for a short time.
import crypto from "node:crypto";

const HOST_RE = /^(?=.{1,253}$)([a-z0-9-]+\.)+([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;
export const BYPASS_MINUTES = 30;

// Turns admin input into a bare host ("https://Example.com/x" -> "example.com"). Returns null if invalid.
export function normalizeHost(input) {
	let s = String(input || "").trim().toLowerCase();
	s = s.replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "").replace(/\.+$/, "");
	if (s.startsWith("www.")) s = s.slice(4);
	return HOST_RE.test(s) ? s : null;
}

function cleanHostname(h) {
	return String(h || "").trim().toLowerCase().replace(/\.+$/, "");
}

function escapeRe(s) {
	const special = ".*+?^${}()|[]\\/";
	return s.split("").map((c) => (special.includes(c) ? "\\" + c : c)).join("");
}

function isUnder(host, parent) {
	const h = cleanHostname(host);
	const p = cleanHostname(parent);
	if (!h || !p) return false;
	return h === p || h.endsWith("." + p);
}

// Unblocks, keyed by host. The wrapper below checks these on every Wisp connection.
const unlocks = new Map();

export function unlockHost(host, now = Date.now()) {
	const h = cleanHostname(host);
	if (h) unlocks.set(h, now + BYPASS_MINUTES * 60000);
}

export function isUnlocked(hostname, now = Date.now()) {
	const clean = cleanHostname(hostname);
	for (const [host, until] of unlocks) {
		if (until <= now) {
			unlocks.delete(host);
			continue;
		}
		if (clean && isUnder(clean, host)) return true;
	}
	return false;
}

export function unlockedList(now = Date.now()) {
	isUnlocked("", now);
	return [...unlocks].map(([host, until]) => ({ host, until }));
}

// Patterns for the Wisp server's hostname_blacklist. Each has a test(hostname) method, which
// the Wisp server calls on every connection, so unlocks take effect at once.
export function buildPatterns(builtIn, entries) {
	const extra = (entries || []).map((e) => new RegExp("(^|\\.)" + escapeRe(cleanHostname(e.host)) + "$", "i"));
	return [...builtIn, ...extra].map((re) => ({
		test: (h) => {
			const clean = cleanHostname(h);
			return !isUnlocked(clean) && re.test(clean);
		},
	}));
}

// Whether a host is on either list (ignores unlocks).
export function hostBlocked(host, builtIn, entries) {
	const clean = cleanHostname(host);
	return builtIn.some((re) => re.test(clean)) || (entries || []).some((e) => isUnder(clean, e.host));
}

export function validEntryInput(body) {
	const host = normalizeHost(body?.host);
	if (!host) return { error: "Enter a domain such as example.com (no http:// or paths)." };
	const reason = String(body?.reason || "").trim().slice(0, 120) || "This site is blocked by the MathLab administrators.";
	const clip = (v, fallback) => String(v || "").trim().slice(0, 80) || fallback;
	return {
		host,
		reason,
		policyName: clip(body?.policyName, "MathLab blocklist"),
		ruleType: clip(body?.ruleType, "Standard filtering"),
		category: clip(body?.category, ""),
	};
}

// ---- bypass code: stored as a salted scrypt hash, never in plain text ----

export function makeCodeRecord(code) {
	const salt = crypto.randomBytes(16).toString("hex");
	return { salt, hash: crypto.scryptSync(code, salt, 32).toString("hex") };
}

export function checkCode(code, record) {
	if (!record || typeof code !== "string" || typeof record.salt !== "string" || typeof record.hash !== "string") return false;
	const a = crypto.scryptSync(code, record.salt, 32);
	const b = Buffer.from(record.hash, "hex");
	return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Wrong-code limit per signed-in account: 5 wrong codes in 10 minutes.
const failures = new Map();
const MAX_FAILS = 5;
const WINDOW_MS = 10 * 60000;

function pruneFailures(now) {
	if (failures.size <= 500) return;
	for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
}

export function bypassAttemptAllowed(email, now = Date.now()) {
	const f = failures.get(email);
	if (!f || f.resetAt <= now) {
		if (f) failures.delete(email);
		return true;
	}
	return f.count < MAX_FAILS;
}

export function recordBypassFailure(email, now = Date.now()) {
	pruneFailures(now);
	const f = failures.get(email);
	if (!f || f.resetAt <= now) failures.set(email, { count: 1, resetAt: now + WINDOW_MS });
	else f.count += 1;
}

export function clearBypassFailures(email) {
	failures.delete(email);
}
