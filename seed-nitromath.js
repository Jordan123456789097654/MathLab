// Adds the NitroMath games to the app store on startup, if they aren't there yet.
// Source files: seed/nitromath/games/*.html and seed/nitromath/icons/*.png|jpg.
// Safe to run on every deploy: a game whose name is already in the store (in any status,
// including removed by an admin) is never added again.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const BLOCKED = ["document.cookie", "localStorage", "eval(", "new Function", "import("];
const PKG_MAX = 512 * 1024;
const VERSION = "1.0.0";
const SUBMITTER = "nitromath-seed";
const REMOVED_GAMES = ["granny 2"]; // lowercase names; the game files were deleted from seed/nitromath

const titleOf = (stem) => stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const cleanName = (s) => s.replace(/[/\\:.]|\.\./g, "").slice(0, 100).trim();

// Returns the number of games added. `store` is the store's data object (db.store).
export function seedNitroMathApps(db, dir) {
	const gamesDir = path.join(dir, "games");
	const iconDir = path.join(dir, "icons");
	if (!fs.existsSync(gamesDir)) return 0;

	db.store ||= { apps: {}, reviews: {} };
	db.store.apps ||= {};
	db.store.packages ||= {};
	const existing = new Set(Object.values(db.store.apps).map((a) => a.name.toLowerCase()));

	// Games taken out of the store on purpose. Their store entry is set to removed on every start.
	for (const name of REMOVED_GAMES) {
		const app = Object.values(db.store.apps).find((a) => a.name.toLowerCase() === name && a.submittedBy === SUBMITTER);
		if (app && app.status !== "removed") {
			app.status = "removed";
			app.featured = false;
			app.rejectionReason = "Removed: does not load.";
		}
	}

	let added = 0;
	const byName = new Map(Object.values(db.store.apps).map((a) => [a.name.toLowerCase(), a]));
	const seenThisRun = new Set();
	for (const f of fs.readdirSync(gamesDir).filter((x) => x.endsWith(".html")).sort()) {
		const stem = path.basename(f, ".html");
		const name = cleanName(titleOf(stem));
		if (!name || seenThisRun.has(name.toLowerCase())) continue;
		seenThisRun.add(name.toLowerCase());

		const html = fs.readFileSync(path.join(gamesDir, f), "utf8");
		if (Buffer.byteLength(html) > PKG_MAX - 4096) continue;
		if (BLOCKED.some((p) => html.includes(p))) continue;
		const packageContent = JSON.stringify({ format: "mathlabos-app-2", html, css: "", js: "", permissions: [] });

		const existing = byName.get(name.toLowerCase());
		if (existing) {
			// Already in the store. If this seeded game's code changed in the repo, publish it as a new version.
			// Apps an admin or developer submitted by hand are never touched.
			if (existing.submittedBy !== SUBMITTER) continue;
			const version = VERSION + "-" + crypto.createHash("sha256").update(packageContent).digest("hex").slice(0, 8);
			if (existing.version === version) continue;
			db.store.packages[existing.id + "@" + version] = packageContent;
			existing.version = version;
			existing.versions ||= [];
			existing.versions.push({ version, createdAt: Date.now(), packageId: version, changelog: "Updated from NitroMath" });
			existing.status = "approved";
			added++;
			continue;
		}

		const iconFile = ["png", "jpg"].map((e) => path.join(iconDir, stem + "." + e)).find((p) => fs.existsSync(p));
		if (!iconFile) continue;
		const mime = iconFile.endsWith(".png") ? "image/png" : "image/jpeg";
		const icon = `data:${mime};base64,` + fs.readFileSync(iconFile).toString("base64");

		const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
		const now = Date.now();
		const version = VERSION + "-" + crypto.createHash("sha256").update(packageContent).digest("hex").slice(0, 8);
		db.store.packages[id + "@" + version] = packageContent;
		const app = {
			id,
			name,
			developer: "NitroMath",
			category: "Games",
			summary: `${name}, a browser game from NitroMath.`.slice(0, 200),
			description: `${name} from NitroMath, added to the App Store.`,
			icon,
			screenshots: [],
			version,
			versions: [{ version, createdAt: now, packageId: version, changelog: "Initial import from NitroMath" }],
			status: "approved",
			privacy: { usesCamera: false, usesMic: false, usesFiles: false, usesNotifications: false },
			submittedBy: SUBMITTER,
			createdAt: now,
		};
		db.store.apps[id] = app;
		byName.set(name.toLowerCase(), app);
		added++;
	}
	return added;
}
