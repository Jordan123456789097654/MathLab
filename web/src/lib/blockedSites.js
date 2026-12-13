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
	return BLOCKED_HOSTNAME_PATTERNS.some((re) => re.test(host));
}
