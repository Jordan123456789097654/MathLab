// Sites MathLab refuses to load through its proxy. Used by the server (Wisp hostname blacklist)
// and by the app-side proxy (appNet.js). Plain ES module, no browser-only code, so both can import it.
//
// A pattern matches the site's own domain and any subdomain, under any top-level domain.
// Example: "pornhub" matches pornhub.com, www.pornhub.com, and pornhub.net.
const BLOCKED_NAMES = [
	// Adult / Tube / NSFW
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
	"bangbros",
	"realitykings",
	"naughtyamerica",
	"vixen",
	"blacked",
	"tushy",
	"txxx",
	"hclips",
	"upornia",
	"sunporno",
	"vporn",
	"drtuber",
	"daftsex",
	"sxyprn",
	"thisvid",
	"xxxbunker",
	"pornone",
	"porn300",
	"fuq",
	"ixxx",
	"thumbzilla",
	"alohatube",
	"nuvid",
	"keezmovies",
	"extremetube",
	"spankwire",
	"youjizz",
	"empflix",
	"slutload",
	"xozilla",
	"fapster",
	"pornhat",
	"yespornplease",
	"missav",
	"javhd",
	"avgle",
	// Creator / Cam / Paywall NSFW
	"onlyfans",
	"fansly",
	"manyvids",
	"fapello",
	"coomer",
	"kemono",
	"chaturbate",
	"stripchat",
	"livejasmin",
	"camsoda",
	"bongacams",
	"myfreecams",
	"cam4",
	"jerkmate",
	"flirt4free",
	// Hentai / R34 / Booru NSFW
	"rule34",
	"nhentai",
	"hanime",
	"hentaihaven",
	"e-hentai",
	"exhentai",
	"gelbooru",
	"danbooru",
	"e621",
	"hitomi",
	"tsumino",
	"hentai2read",
	"fakku",
	// Shock / Gore
	"bestgore",
	"kaotic",
	"theync",
	"crazyshit",
	"seegore",
	"goregrish",
	"runthegauntlet",
	"efukt",
	"heavy-r",
];

export const BLOCKED_HOSTNAME_PATTERNS = BLOCKED_NAMES.map(
	(name) => new RegExp("(^|\\.)" + name + "\\.[a-z0-9.-]+$", "i"),
);

let unlocked = [];
function isUnlockedHere(host) {
	const now = Date.now();
	return unlocked.some((u) => u.until > now && (host === u.host || host.endsWith("." + u.host)));
}

export function isBlockedHostname(hostname) {
	const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
	if (!host) return false;
	if (isUnlockedHere(host)) return false;
	if (BLOCKED_HOSTNAME_PATTERNS.some((re) => re.test(host))) return true;
	return adminEntries.some((e) => host === e.host || host.endsWith("." + e.host));
}

// Hosts the admins added (from /api/blocklist), with the reason to show. Refreshed every five minutes.
let adminEntries = [];
// Why a host is blocked: which rule matched and the reason to show.
export function blockInfo(hostname) {
	const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
	const hit = adminEntries.find((e) => host === e.host || host.endsWith("." + e.host));
	if (hit) return { reason: hit.reason, policyName: hit.policyName || "MathLab blocklist", ruleType: hit.ruleType || "Standard filtering", category: hit.category || "" };
	if (BLOCKED_HOSTNAME_PATTERNS.some((re) => re.test(host))) return { reason: "Adult content", policyName: "Built-in blocklist", ruleType: "Standard filtering", category: "Adult content" };
	return { reason: "This site is blocked by the MathLab administrators.", policyName: "MathLab blocklist", ruleType: "Standard filtering", category: "" };
}
export function setAdminBlocklist(entries) {
	adminEntries = Array.isArray(entries) ? entries : [];
}
export async function refreshBlocklist() {
	try {
		const res = await fetch("/api/blocklist", { credentials: "same-origin" });
		if (!res.ok) return false;
		const data = await res.json();
		setAdminBlocklist(data.entries || []);
		unlocked = data.unlocked || [];
		return true;
	} catch {
		/* keep the last list */
		return false;
	}
}
if (typeof window !== "undefined") {
	refreshBlocklist();
	setInterval(refreshBlocklist, 5 * 60 * 1000);
}
