// Apps that are locked with a COMING SOON label. A locked app cannot be opened from the launcher, the shelf or anywhere else.
// Add an app's id here to lock it, and remove the id to open it again.
export const COMING_SOON_APPS = new Set(["ai"]);

export function isComingSoon(appId) {
	return COMING_SOON_APPS.has(appId);
}
