// Ad-blocking selectors applied to proxied app pages.
// Keep selectors conservative — target ad networks and standard ad wrappers only.
// Edit this file to add or remove rules; each selector is passed to querySelectorAll.

export const AD_SELECTORS = [
	// Google Ads (AdSense / GDN)
	"ins.adsbygoogle",
	".adsbygoogle",
	'iframe[src*="googlesyndication.com"]',
	'iframe[src*="doubleclick.net"]',
	'iframe[src*="adservice.google.com"]',
	'[id^="google_ads_"]',
	'[id*="google-ad"]',
	'[class*="google-ad"]',
	'[data-ad-slot]',
	'[data-ad-unit]',
	'[data-adunit]',
	// GPT / DFP
	'[id^="div-gpt-ad"]',
	".dfp-ad",
	// Amazon Ads
	'iframe[src*="amazon-adsystem.com"]',
	// Yahoo Ads
	'iframe[src*="ads.yahoo.com"]',
	// Generic ad container patterns (class/id substrings)
	'[id*="adunit"]',
	'[id*="ad-unit"]',
	'[class*="adunit"]',
	'[class*="ad-unit"]',
	'[id*="adSlot"]',
	'[class*="adSlot"]',
	'[id*="ad-slot"]',
	'[class*="ad-slot"]',
	'[id*="adBanner"]',
	'[class*="adBanner"]',
	'[id*="ad-banner"]',
	'[class*="ad-banner"]',
	'[id*="adWrapper"]',
	'[class*="adWrapper"]',
	'[id*="ad-wrapper"]',
	'[class*="ad-wrapper"]',
	'[id*="adContainer"]',
	'[class*="adContainer"]',
	'[id*="ad-container"]',
	'[class*="ad-container"]',
	// Outbrain / Taboola
	'div[id*="taboola"]',
	'div[class*="taboola"]',
	'[data-widget-id*="outbrain"]',
	'div[id*="outbrain"]',
	// Sponsored content labels
	'[class*="sponsored-ad"]',
	'[id*="sponsored-ad"]',
];

// How long to wait (ms) before sweeping after a DOM mutation.
export const ADBLOCK_THROTTLE_MS = 400;
