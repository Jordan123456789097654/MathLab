// Built-in Ad & Tracker Blocker host list and helpers.

export const AD_TRACKER_HOSTS = [
	"doubleclick.net",
	"googlesyndication.com",
	"google-analytics.com",
	"googletagmanager.com",
	"adservice.google.com",
	"facebook.net",
	"connect.facebook.net",
	"ads.yahoo.com",
	"taboola.com",
	"outbrain.com",
	"scorecardresearch.com",
	"quantserve.com",
	"criteo.com",
	"adnxs.com",
	"pubmatic.com",
	"rubiconproject.com",
	"openx.net",
	"hotjar.com",
	"mixpanel.com",
	"segment.io",
	"amplitude.com",
];

let adBlockCount = 0;
let customBlockDomains = [];

function cleanDomainEntry(entry) {
	if (typeof entry !== "string") return "";
	let d = entry.trim().toLowerCase();
	if (!d || d.startsWith("#") || d.startsWith("!")) return "";
	// Support hosts-file format ("0.0.0.0 domain" or "127.0.0.1 domain") and AdBlock format ("||domain^")
	d = d.replace(/^(?:0\.0\.0\.0|127\.0\.0\.1)\s+/, "");
	d = d.replace(/^\|\|/, "").replace(/\^.*$/, "");
	d = d.replace(/^https?:\/\//, "").split(/[/?#]/)[0];
	d = d.replace(/:\d+$/, "").replace(/^\.+|\.+$/g, "");
	return d;
}

/**
 * Updates the active custom blocked domain list used by isAdOrTrackerUrl.
 */
export function setCustomBlockDomains(list) {
	if (!Array.isArray(list)) {
		customBlockDomains = [];
		return customBlockDomains;
	}
	const seen = new Set();
	const out = [];
	for (const item of list) {
		const cleaned = cleanDomainEntry(item);
		if (cleaned && !seen.has(cleaned)) {
			seen.add(cleaned);
			out.push(cleaned);
		}
	}
	customBlockDomains = out;
	return customBlockDomains;
}

/**
 * Returns the currently configured custom blocked domains.
 */
export function getCustomBlockDomains() {
	return customBlockDomains;
}

/**
 * Returns true if the given URL belongs to a known ad, tracker, or custom blocked domain.
 */
export function isAdOrTrackerUrl(url, extraDomains) {
	if (!url || typeof url !== "string") return false;
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
		const host = parsed.hostname.toLowerCase();
		const matches = (blocked) => host === blocked || host.endsWith("." + blocked);
		if (AD_TRACKER_HOSTS.some(matches)) return true;
		if (customBlockDomains.some(matches)) return true;
		if (Array.isArray(extraDomains) && extraDomains.length > 0) {
			return extraDomains.some((raw) => {
				const d = cleanDomainEntry(raw);
				return d ? matches(d) : false;
			});
		}
		return false;
	} catch {
		return false;
	}
}

/**
 * Increments the session blocked ad/tracker counter and returns the new total.
 */
export function recordAdBlocked(amount = 1) {
	adBlockCount += amount;
	return adBlockCount;
}

/**
 * Returns the number of ad/tracker requests blocked in this session.
 */
export function getAdBlockCount() {
	return adBlockCount;
}
