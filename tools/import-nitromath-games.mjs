// Publishes the NitroMath games to the app store as "Games" apps.
//
// Step 1: python tools/nitromath-icons.py <NitroMath/public/games> <iconDir>
// Step 2: node tools/import-nitromath-games.mjs <NitroMath/public/games> <iconDir>
//
// Env:
//   SJ_BASE     site URL, default http://localhost:3000
//   SJ_SESSION  value of your sj_session cookie (a signed-in admin account)
//   DRY_RUN=1   build and validate only, send nothing
//
// Games with blocked code (localStorage, eval(, new Function, import() or
// over 500 KB are skipped and listed at the end. Apps are submitted and then approved.
import fs from "node:fs";
import path from "node:path";

const [gamesDir, iconDir] = process.argv.slice(2);
if (!gamesDir || !iconDir) {
	console.error("Usage: node tools/import-nitromath-games.mjs <games dir> <icon dir>");
	process.exit(1);
}
const BASE = process.env.SJ_BASE || "http://localhost:3000";
const SESSION = process.env.SJ_SESSION || "";
const DRY = process.env.DRY_RUN === "1";
const BLOCKED = ["document.cookie", "localStorage", "eval(", "new Function", "import("];
const PKG_MAX = 512 * 1024;
const VERSION = "1.0.0";

const titleOf = (stem) => stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const cleanName = (s) => s.replace(/[/\\:.]|\.\./g, "").slice(0, 100).trim();

const skipped = [];
const apps = [];
const seenNames = new Set();

for (const f of fs.readdirSync(gamesDir).filter((x) => x.endsWith(".html")).sort()) {
	const stem = path.basename(f, ".html");
	const name = cleanName(titleOf(stem));
	const html = fs.readFileSync(path.join(gamesDir, f), "utf8");
	const bytes = Buffer.byteLength(html);
	const hit = BLOCKED.find((p) => html.includes(p));
	if (bytes > PKG_MAX - 4096) { skipped.push(`${f}: too large (${Math.round(bytes / 1024)} KB)`); continue; }
	if (hit) { skipped.push(`${f}: blocked code (${hit})`); continue; }
	if (!name || seenNames.has(name.toLowerCase())) { skipped.push(`${f}: duplicate or empty name`); continue; }
	const iconFile = ["png", "jpg"].map((e) => path.join(iconDir, stem + "." + e)).find((p) => fs.existsSync(p));
	if (!iconFile) { skipped.push(`${f}: no icon`); continue; }
	seenNames.add(name.toLowerCase());
	const mime = iconFile.endsWith(".png") ? "image/png" : "image/jpeg";
	const icon = `data:${mime};base64,` + fs.readFileSync(iconFile).toString("base64");
	const packageContent = JSON.stringify({ format: "mathlabos-app-2", html, css: "", js: "", permissions: [] });
	apps.push({
		name,
		developer: "NitroMath",
		category: "Games",
		summary: `${name}, a browser game from NitroMath.`.slice(0, 200),
		description: `${name} from NitroMath, added to the App Store.`,
		icon,
		version: VERSION,
		changelog: "Initial import from NitroMath",
		privacy: {},
		packageContent,
	});
}

console.log(`Ready: ${apps.length} apps, ${skipped.length} skipped`);
for (const s of skipped) console.log("  skipped", s);
if (DRY || !SESSION) {
	console.log(DRY ? "Dry run, nothing sent." : "No SJ_SESSION set, nothing sent.");
	process.exit(0);
}

const headers = { "Content-Type": "application/json", Cookie: `sj_session=${SESSION}` };
let ok = 0;
for (const app of apps) {
	const res = await fetch(`${BASE}/api/store/apps`, { method: "POST", headers, body: JSON.stringify(app) });
	const body = await res.json().catch(() => ({}));
	if (!res.ok) { console.log("FAILED", app.name, res.status, body.error || ""); continue; }
	const id = body.app.id;
	const ap = await fetch(`${BASE}/api/store/apps/${id}/approve`, { method: "POST", headers, body: "{}" });
	if (!ap.ok) { console.log("submitted but not approved", app.name, ap.status); continue; }
	ok++;
}
console.log(`Published ${ok} of ${apps.length}.`);
