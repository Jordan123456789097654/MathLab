// Keeps installed store apps up to date. On desktop start, each installed app is checked against the store;
// if a newer approved version exists, the device records it and the app runs that version next time it opens.
// Also uninstalls any app that no longer exists in the store or was seeded by NitroMath.
import { api } from "../../lib/api.js";

const INSTALLED_KEY = "mathlabos-installed-v1";
const NITROMATH_SUBMITTER = "nitromath-seed";

function readInstalled() {
	try {
		return JSON.parse(localStorage.getItem(INSTALLED_KEY) || "{}");
	} catch {
		return {};
	}
}

function uninstall(id) {
	const current = readInstalled();
	if (!current[id]) return;
	delete current[id];
	localStorage.setItem(INSTALLED_KEY, JSON.stringify(current));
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
			// Remove apps that are gone, not approved, or were seeded by NitroMath.
			if (!app || app.status !== "approved" || app.submittedBy === NITROMATH_SUBMITTER) {
				uninstall(id);
				continue;
			}
			const current = readInstalled();
			const copy = current[id];
			if (!copy || copy.version === app.version) continue;
			copy.version = app.version;
			copy.name = app.name;
			copy.updatedAt = Date.now();
			localStorage.setItem(INSTALLED_KEY, JSON.stringify(current));
			updated++;
		} catch (err) {
			// "App not found." means the app was deleted from the store: uninstall from this device.
			// Other errors (network failure, not signed in, etc.) leave the installed copy alone.
			if (err && err.message === "App not found.") uninstall(id);
		}
	}
	return updated;
}
