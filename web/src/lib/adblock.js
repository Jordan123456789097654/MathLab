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

/**
 * Returns true if the given URL belongs to a known ad or tracker domain.
 */
export function isAdOrTrackerUrl(url) {
	if (!url || typeof url !== "string") return false;
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
		const host = parsed.hostname.toLowerCase();
		return AD_TRACKER_HOSTS.some((blocked) => host === blocked || host.endsWith("." + blocked));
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
