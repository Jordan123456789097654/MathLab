// Keeps installed store apps up to date. On desktop start, each installed app is checked against the store;
// if a newer approved version exists, the device records it and the app runs that version next time it opens.
import { api } from "../../lib/api.js";

const INSTALLED_KEY = "mathlabos-installed-v1";

function readInstalled() {
	try {
		return JSON.parse(localStorage.getItem(INSTALLED_KEY) || "{}");
	} catch {
		return {};
	}
}

export async function autoUpdateInstalledApps() {
	const installed = readInstalled();
	const ids = Object.keys(installed);
	if (ids.length === 0) return 0;
	let updated = 0;
	for (const id of ids) {
		try {
			const res = await api("GET", "/api/store/apps/" + encodeURIComponent(id));
			const app = res && res.app;
			if (!app || app.status !== "approved") continue;
			const current = readInstalled();
			const copy = current[id];
			if (!copy || copy.version === app.version) continue;
			copy.version = app.version;
			copy.name = app.name;
			copy.updatedAt = Date.now();
			localStorage.setItem(INSTALLED_KEY, JSON.stringify(current));
			updated++;
		} catch {
			// Not reachable, not approved any more, or not signed in: keep the installed copy as it is.
		}
	}
	return updated;
}
