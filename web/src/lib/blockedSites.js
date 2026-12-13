// Sites MathLab refuses to load through its proxy. Used by the server (Wisp hostname blacklist)
// and by the app-side proxy (appNet.js). Plain ES module, no browser-only code, so both can import it.
//
// A pattern matches the site's own domain and any subdomain, under any top-level domain.
// Example: "pornhub" matches pornhub.com, www.pornhub.com, and pornhub.net.
const BLOCKED_NAMES = [
	"pornhub",
	"xvideos",
	"xnxx",
	"xhamster",
	"redtube",
	"youporn",
	"spankbang",
	"eporner",
	"tube8",
	"porntrex",
	"hqporner",
	"tnaflix",
	"beeg",
	"motherless",
	"brazzers",
	"onlyfans",
	"chaturbate",
	"stripchat",
	"livejasmin",
	"rule34",
];

export const BLOCKED_HOSTNAME_PATTERNS = BLOCKED_NAMES.map(
	(name) => new RegExp("(^|\\.)" + name + "\\.[a-z0-9.-]+$", "i"),
);

export function isBlockedHostname(hostname) {
	const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
	if (!host) return false;
	if (BLOCKED_HOSTNAME_PATTERNS.some((re) => re.test(host))) return true;
	return adminEntries.some((e) => host === e.host || host.endsWith("." + e.host));
}

// Hosts the admins added (from /api/blocklist), with the reason to show. Refreshed every five minutes.
let adminEntries = [];
// Why a host is blocked: which rule matched and the reason to show.
export function blockInfo(hostname) {
	const host = String(hostname || "").toLowerCase();
	const hit = adminEntries.find((e) => host === e.host || host.endsWith("." + e.host));
	if (hit) return { rule: "Admin blocklist", reason: hit.reason };
	if (BLOCKED_HOSTNAME_PATTERNS.some((re) => re.test(host))) return { rule: "Built-in blocklist", reason: "Adult content" };
	return { rule: "Blocklist", reason: "This site is blocked by the MathLab administrators." };
}
export function setAdminBlocklist(entries) {
	adminEntries = Array.isArray(entries) ? entries : [];
}
export async function refreshBlocklist() {
	try {
		const res = await fetch("/api/blocklist");
		if (!res.ok) return;
		const data = await res.json();
		setAdminBlocklist(data.entries || []);
	} catch {
		/* keep the last list */
	}
}
if (typeof window !== "undefined") {
	refreshBlocklist();
	setInterval(refreshBlocklist, 5 * 60 * 1000);
}
