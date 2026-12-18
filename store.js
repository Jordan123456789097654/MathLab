// App store service.
// Routes: /api/store/*
// Data: store.apps (map id -> app record)
// Packages on disk: dataDir/store/<id>/<version>.json  (max 512 KB each)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FEATURED_YES_NAMES = new Set([
	"1v1.lol", "slope", "retro bowl", "minecraft", "bitlife", "drive mad",
	"subway surfers", "geometry dash", "cookie clicker", "run 3", "among us", "basketball stars",
]);

function loadYesGamesCatalog() {
	try {
		const p = path.join(__dirname, "server", "data", "yes-games.json");
		if (!fs.existsSync(p)) return { list: [], byId: new Map() };
		const raw = JSON.parse(fs.readFileSync(p, "utf8"));
		if (!Array.isArray(raw)) return { list: [], byId: new Map() };
		const list = [];
		const byId = new Map();
		for (const g of raw) {
			if (!g?.id || !g?.name || !g?.author || !g?.file) continue;
			const gameUrl = `https://cdn.jsdelivr.net/gh/${g.author}@main/${g.file}`;
			const record = {
				id: g.id,
				name: g.name,
				developer: g.source === "ckv" ? "CKV Arcade" : "UGS Arcade",
				category: "Games",
				summary: `Play ${g.name} right inside MathLabOS.`,
				description: `${g.name} imported from the Yes/UGS game library. Runs directly inside MathLabOS.`,
				icon: g.cover || "",
				screenshots: [],
				version: "1.0.0",
				versions: [{ version: "1.0.0", createdAt: 1734500000000, packageId: "1.0.0", changelog: "Initial import" }],
				status: "approved",
				featured: FEATURED_YES_NAMES.has(g.name.toLowerCase()),
				privacy: { usesCamera: false, usesMic: false, usesFiles: false, usesNotifications: false },
				createdAt: 1734500000000,
				_gameUrl: gameUrl,
			};
			list.push(record);
			byId.set(g.id, record);
		}
		return { list, byId };
	} catch {
		return { list: [], byId: new Map() };
	}
}

const YES_CATALOG = loadYesGamesCatalog();

function buildYesGamePackage(app) {
	const safeTitle = String(app.name || "Game").replace(/[<>&"]/g, "");
	const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#0b0d12;color:#e8eaed;font-family:system-ui,sans-serif;overflow:hidden}#loading{display:flex;align-items:center;justify-content:center;height:100%;font-size:14px}iframe{width:100%;height:100%;border:0;display:none}</style></head>
<body><div id="loading">Loading ${safeTitle}...</div><iframe id="g" sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-popups"></iframe><script>(async function(){var url=${JSON.stringify(app._gameUrl)};try{var res=await fetch(url);if(!res.ok)throw new Error("HTTP "+res.status);var html=await res.text();var f=document.getElementById("g");f.srcdoc=html;f.style.display="block";document.getElementById("loading").style.display="none";}catch(e){document.getElementById("loading").textContent="Failed to load game: "+e.message;}})();<\/script></body></html>`;
	return JSON.stringify({
		format: "mathlabos-app-2",
		name: app.name,
		version: app.version || "1.0.0",
		html,
		css: "",
		js: "",
	});
}

const PKG_MAX = 512 * 1024; // 512 KB
const ICON_MAX = 64 * 1024; // 64 KB icon (data URL encoded ~= raw * 4/3)
const SCREENSHOTS_MAX = 4;
const PERMISSIONS_CAP = 5;
const VALID_CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];
const VALID_STATUSES = ["pending", "approved", "rejected", "removed"];

// Patterns that are never allowed in package code
const BLOCKED_PATTERNS = [
	"document.cookie",
	"localStorage",
	"eval(",
	"new Function",
	"import(",
];

// Characters that must not appear in names
const BAD_NAME_RE = /[/\\:.]|\.\.|[\x00-\x1f]/;

function newId() {
	return crypto.randomBytes(8).toString("hex");
}

function data(getDb) {
	const db = getDb();
	db.store ||= { apps: {}, reviews: {} };
	db.store.apps ||= {};
	db.store.reviews ||= {};
	return db.store;
}

// Count how many permissions are requested
function countPermissions(privacy) {
	if (!privacy || typeof privacy !== "object") return 0;
	return ["usesCamera", "usesMic", "usesFiles", "usesNotifications"].filter((k) => !!privacy[k]).length;
}

// Validate and block bad code patterns
function checkPackageContent(text) {
	for (const pattern of BLOCKED_PATTERNS) {
		if (text.includes(pattern)) return { ok: false, reason: `Blocked pattern: ${pattern}` };
	}
	return { ok: true };
}

// Versions become file names, so only plain names are allowed: no slashes, no path tricks, no bare "." or "..".
const VALID_VERSION = /^(?!\.+$)[A-Za-z0-9._-]{1,40}$/;

function validateScreenshots(screenshots) {
	if (screenshots === undefined || screenshots === null) return [];
	if (!Array.isArray(screenshots) || screenshots.length > SCREENSHOTS_MAX) return null;
	for (const s of screenshots) {
		if (typeof s !== "string") return null;
		if (!s.startsWith("data:image/png;base64,") && !s.startsWith("data:image/jpeg;base64,") && !s.startsWith("data:image/webp;base64,")) return null;
		if (Buffer.byteLength(s, "utf8") > 300 * 1024) return null;
	}
	return screenshots;
}

// Packages live in the database (store.packages), not on disk: hosted disks are wiped on redeploy,
// which left approved apps with no code. Packages saved before this change are still read from disk.
function putPackage(store, appId, version, content) {
	if (!VALID_VERSION.test(version)) throw new Error("Invalid version.");
	store.packages ||= {};
	store.packages[appId + "@" + version] = content;
	return version;
}

function readPackage(store, dataDir, appId, version) {
	if (!VALID_VERSION.test(version)) return null;
	const inDb = store.packages && store.packages[appId + "@" + version];
	if (typeof inDb === "string") return inDb;
	const file = path.join(dataDir, "store", appId, version + ".json");
	if (!fs.existsSync(file)) return null;
	return fs.readFileSync(file, "utf8");
}

export function createStore(ctx) {
	const { getDb, saveDb, sessionFor, isAdminAccount, rateLimited, sendJson, audit, dataDir } = ctx;

	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith("/api/store")) return false;

		const session = sessionFor(req);

		// --- GET /api/store/games  (dedicated catalog for mathlab://games)
		if (req.method === "GET" && pathname === "/api/store/games") {
			const url = new URL("http://x" + req.url);
			const q = (url.searchParams.get("q") || "").toLowerCase().trim();
			const store = data(getDb);
			const removedCatalog = store.removedCatalogIds || {};
			let games = YES_CATALOG.list.filter((a) => !removedCatalog[a.id]);
			if (q) games = games.filter((a) => a.name.toLowerCase().includes(q));
			return sendJson(res, 200, {
				games: games.map((g) => ({
					id: g.id,
					name: g.name,
					developer: g.developer,
					icon: g.icon,
					featured: !!g.featured,
				})),
			});
		}

		// --- GET /api/store/apps?category=
		if (req.method === "GET" && pathname === "/api/store/apps") {
			const url = new URL("http://x" + req.url);
			const category = url.searchParams.get("category") || null;
			const q = (url.searchParams.get("q") || "").toLowerCase().trim();
			const store = data(getDb);
			let apps = Object.values(store.apps).filter((a) => a.status === "approved");
			if (category) apps = apps.filter((a) => a.category === category);
			if (q) apps = apps.filter((a) => a.name.toLowerCase().includes(q) || (a.summary || "").toLowerCase().includes(q));
			return sendJson(res, 200, { apps: apps.map(publicApp) });
		}

		// --- GET /api/store/updates?installed=id1:1.0,id2:1.1
		if (req.method === "GET" && pathname === "/api/store/updates") {
			const url = new URL("http://x" + req.url);
			const raw = url.searchParams.get("installed") || "";
			const store = data(getDb);
			const updates = [];
			for (const entry of raw.split(",")) {
				const trimmed = entry.trim();
				if (!trimmed) continue;
				const idx = trimmed.indexOf(":");
				if (idx <= 0) continue;
				const id = trimmed.slice(0, idx).trim();
				const installedVersion = trimmed.slice(idx + 1).trim();
				const app = store.apps[id];
				if (app && app.status === "approved" && app.version !== installedVersion) {
					updates.push({
						id: app.id,
						name: app.name,
						installedVersion,
						latestVersion: app.version,
					});
				}
			}
			return sendJson(res, 200, { updates });
		}

		// --- GET /api/store/mine  (the signed-in developer's own apps, any status)
		if (req.method === "GET" && pathname === "/api/store/mine") {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			const store = data(getDb);
			const mine = Object.values(store.apps).filter((a) => a.submittedBy === session.email);
			return sendJson(res, 200, { apps: mine.map(publicApp) });
		}

		// --- GET /api/store/submissions  (admin only)
		if (req.method === "GET" && pathname === "/api/store/submissions") {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isAdminAccount(session.email)) return sendJson(res, 403, { error: "Admins only." });
			const store = data(getDb);
			const pending = Object.values(store.apps).filter((a) => a.status === "pending");
			return sendJson(res, 200, { apps: pending });
		}

		// --- GET /api/store/apps/:id
		const matchApp = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)$/);
		if (req.method === "GET" && matchApp) {
			const store = data(getDb);
			const app = store.apps[matchApp[1]];
			if (!app) {
				const cat = YES_CATALOG.byId.get(matchApp[1]);
				if (cat && !(store.removedCatalogIds && store.removedCatalogIds[cat.id])) {
					const withRatings = { ...cat, ratings: (store.catalogRatings && store.catalogRatings[cat.id]) || {} };
					return sendJson(res, 200, { app: publicApp(withRatings) });
				}
				return sendJson(res, 404, { error: "App not found." });
			}
			const viewerIsAdmin = !!session && isAdminAccount(session.email);
			const viewerIsOwner = !!session && app.submittedBy === session.email;
			if (app.status !== "approved" && !viewerIsAdmin && !viewerIsOwner) {
				return sendJson(res, 404, { error: "App not found." });
			}
			return sendJson(res, 200, { app: viewerIsAdmin ? app : publicApp(app) });
		}

		// --- GET /api/store/apps/:id/package/:version  (approved, or admin/owner)
		const matchPkg = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/package\/([^\\/]+)$/);
		if (req.method === "GET" && matchPkg) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			const store = data(getDb);
			const app = store.apps[matchPkg[1]];
			if (!app) {
				const cat = YES_CATALOG.byId.get(matchPkg[1]);
				if (cat && !(store.removedCatalogIds && store.removedCatalogIds[cat.id])) {
					res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
					res.end(buildYesGamePackage(cat));
					return true;
				}
				return sendJson(res, 404, { error: "App not found." });
			}
			const viewerIsAdmin = isAdminAccount(session.email);
			const viewerIsOwner = app && app.submittedBy === session.email;
			if (!app || (app.status !== "approved" && !viewerIsAdmin && !viewerIsOwner)) return sendJson(res, 404, { error: "App not found." });
			const version = matchPkg[2];
			const hasVer = app.versions && app.versions.some((v) => v.version === version);
			if (!hasVer) return sendJson(res, 404, { error: "Version not found." });
			const content = readPackage(store, dataDir, app.id, version);
			if (!content) return sendJson(res, 404, { error: "Package file not found." });
			res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
			res.end(content);
			return true;
		}

		// --- POST /api/store/apps  (submit new app, any approved account)
		if (req.method === "POST" && pathname === "/api/store/apps") {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status !== "approved") return sendJson(res, 403, { error: "Account pending approval." });
			if (rateLimited("store-submit:" + session.email, 5, 60 * 60 * 1000)) {
				return sendJson(res, 429, { error: "Too many app submissions. Please try again later." });
			}
			if (!body) return sendJson(res, 400, { error: "Body required." });

			const { name, developer, category, summary, description, icon, screenshots, version, changelog, privacy, packageContent } = body;

			// Validate name
			if (!name || typeof name !== "string" || name.length < 1 || name.length > 100) return sendJson(res, 400, { error: "Name must be 1–100 characters." });
			if (BAD_NAME_RE.test(name)) return sendJson(res, 400, { error: "Name contains invalid characters." });
			if (!version || typeof version !== "string" || !VALID_VERSION.test(version)) return sendJson(res, 400, { error: "Version required: letters, numbers, dots, dashes or underscores (max 40 chars)." });
			if (!category || !VALID_CATEGORIES.includes(category)) return sendJson(res, 400, { error: `Category must be one of: ${VALID_CATEGORIES.join(", ")}.` });
			if (!summary || typeof summary !== "string" || summary.length > 200) return sendJson(res, 400, { error: "Summary required (max 200 chars)." });
			if (!description || typeof description !== "string" || description.length > 4000) return sendJson(res, 400, { error: "Description required (max 4000 chars)." });
			if (!developer || typeof developer !== "string" || developer.length > 100) return sendJson(res, 400, { error: "Developer name required (max 100 chars)." });

			// Icon validation (base64 is ~4/3 of raw bytes plus data URI prefix)
			if (!icon || typeof icon !== "string") return sendJson(res, 400, { error: "Icon required." });
			if (!icon.startsWith("data:image/png;base64,") && !icon.startsWith("data:image/jpeg;base64,")) return sendJson(res, 400, { error: "Icon must be a PNG or JPEG data URL." });
			if (Buffer.byteLength(icon, "utf8") > Math.ceil(ICON_MAX * 4 / 3) + 64) return sendJson(res, 400, { error: "Icon exceeds 64 KB." });

			// Screenshots
			const cleanScreenshots = validateScreenshots(screenshots);
			if (cleanScreenshots === null) return sendJson(res, 400, { error: `Max ${SCREENSHOTS_MAX} valid PNG/JPEG/WebP screenshots (under 300 KB each).` });

			// Privacy / permissions
			const permCount = countPermissions(privacy);
			if (permCount > PERMISSIONS_CAP) return sendJson(res, 400, { error: `Too many permissions (max ${PERMISSIONS_CAP}).` });

			// Duplicate name check (approved apps only)
			const store = data(getDb);
			const lowerName = name.toLowerCase();
			const dup = Object.values(store.apps).find(
				(a) => a.status === "approved" && a.name.toLowerCase() === lowerName
			);
			if (dup) return sendJson(res, 409, { error: "An approved app with that name already exists." });

			// Package content checks
			if (!packageContent || typeof packageContent !== "string") return sendJson(res, 400, { error: "packageContent required." });
			const pkgBytes = Buffer.byteLength(packageContent, "utf8");
			if (pkgBytes > PKG_MAX) return sendJson(res, 413, { error: `Package exceeds ${PKG_MAX / 1024} KB.` });
			try { JSON.parse(packageContent); } catch { return sendJson(res, 400, { error: "packageContent must be valid JSON." }); }
			const check = checkPackageContent(packageContent);
			if (!check.ok) return sendJson(res, 400, { error: check.reason });

			const cleanChangelog = typeof changelog === "string" ? changelog.trim().slice(0, 1000) : "";
			const id = newId();
			const now = Date.now();
			putPackage(store, id, version, packageContent);

			const app = {
				id,
				name,
				developer,
				category,
				summary,
				description,
				icon,
				screenshots: cleanScreenshots,
				version,
				versions: [{ version, createdAt: now, packageId: version, changelog: cleanChangelog }],
				status: "pending",
				privacy: {
					usesCamera: !!(privacy && privacy.usesCamera),
					usesMic: !!(privacy && privacy.usesMic),
					usesFiles: !!(privacy && privacy.usesFiles),
					usesNotifications: !!(privacy && privacy.usesNotifications),
				},
				submittedBy: session.email,
				createdAt: now,
			};

			store.apps[id] = app;
			saveDb();
			audit(session.email, "store:submit", id);
			return sendJson(res, 201, { app: publicApp(app) });
		}

		// --- POST /api/store/apps/:id/versions  (new version, any approved account that submitted)
		const matchVer = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/versions$/);
		if (req.method === "POST" && matchVer) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status !== "approved") return sendJson(res, 403, { error: "Account pending approval." });
			if (rateLimited("store-ver:" + session.email, 10, 60 * 60 * 1000)) {
				return sendJson(res, 429, { error: "Too many version uploads. Please try again later." });
			}
			if (!body) return sendJson(res, 400, { error: "Body required." });
			const store = data(getDb);
			const app = store.apps[matchVer[1]];
			if (!app) return sendJson(res, 404, { error: "App not found." });
			if (app.submittedBy !== session.email && !isAdminAccount(session.email)) return sendJson(res, 403, { error: "Not your app." });
			if (app.status === "removed" && !isAdminAccount(session.email)) return sendJson(res, 403, { error: "This app has been removed by an administrator." });

			const { version, changelog, packageContent } = body;
			if (!version || typeof version !== "string" || !VALID_VERSION.test(version)) return sendJson(res, 400, { error: "Version required: letters, numbers, dots, dashes or underscores (max 40 chars)." });
			if ((app.versions || []).some((v) => v.version === version)) return sendJson(res, 409, { error: "That version already exists. Choose a new version number." });
			if (!packageContent || typeof packageContent !== "string") return sendJson(res, 400, { error: "packageContent required." });
			const pkgBytes = Buffer.byteLength(packageContent, "utf8");
			if (pkgBytes > PKG_MAX) return sendJson(res, 413, { error: `Package exceeds ${PKG_MAX / 1024} KB.` });
			try { JSON.parse(packageContent); } catch { return sendJson(res, 400, { error: "packageContent must be valid JSON." }); }
			const check = checkPackageContent(packageContent);
			if (!check.ok) return sendJson(res, 400, { error: check.reason });

			const cleanChangelog = typeof changelog === "string" ? changelog.trim().slice(0, 1000) : "";
			putPackage(store, app.id, version, packageContent);
			app.versions ||= [];
			app.versions.push({ version, createdAt: Date.now(), packageId: version, changelog: cleanChangelog });
			// New version resets to pending
			app.version = version;
			app.status = "pending";
			saveDb();
			audit(session.email, "store:new-version", app.id + "@" + version);
			return sendJson(res, 200, { app: isAdminAccount(session.email) ? app : publicApp(app) });
		}

		// --- POST /api/store/apps/:id/approve  (admin)
		const matchApprove = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/approve$/);
		if (req.method === "POST" && matchApprove) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isAdminAccount(session.email)) return sendJson(res, 403, { error: "Admins only." });
			const store = data(getDb);
			const app = store.apps[matchApprove[1]];
			if (!app) return sendJson(res, 404, { error: "App not found." });
			app.status = "approved";
			saveDb();
			audit(session.email, "store:approve", app.id);
			return sendJson(res, 200, { app });
		}

		// --- POST /api/store/apps/:id/feature  (admin): show or hide an app in the featured row
		const matchFeature = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/feature$/);
		if (req.method === "POST" && matchFeature) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isAdminAccount(session.email)) return sendJson(res, 403, { error: "Admins only." });
			const store = data(getDb);
			const app = store.apps[matchFeature[1]];
			if (!app) return sendJson(res, 404, { error: "App not found." });
			app.featured = body?.featured === true;
			saveDb();
			audit(session.email, app.featured ? "store:feature" : "store:unfeature", app.id);
			return sendJson(res, 200, { app: publicApp(app) });
		}

		// --- POST /api/store/apps/:id/remove  (admin): take an app out of the store; installed copies keep working until reinstall
		const matchRemove = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/remove$/);
		if (req.method === "POST" && matchRemove) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isAdminAccount(session.email)) return sendJson(res, 403, { error: "Admins only." });
			const store = data(getDb);
			const app = store.apps[matchRemove[1]];
			if (!app) return sendJson(res, 404, { error: "App not found." });
			app.status = "removed";
			app.featured = false;
			app.rejectionReason = typeof body?.reason === "string" ? body.reason.slice(0, 500) : "";
			saveDb();
			audit(session.email, "store:remove", app.id);
			return sendJson(res, 200, { app: publicApp(app) });
		}

		// --- POST /api/store/apps/:id/rate  (authenticated)
		const matchRate = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/rate$/);
		if (req.method === "POST" && matchRate) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status !== "approved") return sendJson(res, 403, { error: "Account pending approval." });
			const store = data(getDb);
			const app = store.apps[matchRate[1]];
			const cat = !app ? YES_CATALOG.byId.get(matchRate[1]) : null;
			const isCatalog = !!(cat && !(store.removedCatalogIds && store.removedCatalogIds[cat.id]));
			if ((!app || app.status !== "approved") && !isCatalog) return sendJson(res, 404, { error: "App not found." });

			const rating = Number(body?.rating);
			if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
				return sendJson(res, 400, { error: "Rating must be an integer from 1 to 5." });
			}
			const rawReview = body?.review;
			if (rawReview !== undefined && typeof rawReview !== "string") {
				return sendJson(res, 400, { error: "Review must be a string." });
			}
			const review = typeof rawReview === "string" ? rawReview.trim() : "";
			if (review.length > 300) {
				return sendJson(res, 400, { error: "Review must be 300 characters or fewer." });
			}

			if (isCatalog) {
				store.catalogRatings ||= {};
				store.catalogRatings[cat.id] ||= {};
				store.catalogRatings[cat.id][session.email] = { rating, review, at: Date.now(), author: session.email };
				const { avgRating, ratingCount } = computeRatings({ ratings: store.catalogRatings[cat.id] });
				saveDb();
				return sendJson(res, 200, { ok: true, avgRating, ratingCount, ratings: store.catalogRatings[cat.id] });
			}

			app.ratings ||= {};
			app.ratings[session.email] = { rating, review, at: Date.now(), author: session.email };
			const { avgRating, ratingCount } = computeRatings(app);
			saveDb();
			return sendJson(res, 200, { ok: true, avgRating, ratingCount, ratings: app.ratings });
		}

		// --- POST /api/store/apps/:id/reject  (admin)
		const matchReject = pathname.match(/^\/api\/store\/apps\/([a-f0-9]+)\/reject$/);
		if (req.method === "POST" && matchReject) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isAdminAccount(session.email)) return sendJson(res, 403, { error: "Admins only." });
			const store = data(getDb);
			const app = store.apps[matchReject[1]];
			if (!app) return sendJson(res, 404, { error: "App not found." });
			const reason = body?.reason || "";
			app.status = "rejected";
			app.rejectionReason = typeof reason === "string" ? reason.slice(0, 500) : "";
			saveDb();
			audit(session.email, "store:reject", app.id);
			return sendJson(res, 200, { app });
		}

		return false;
	}

	return { handle };
}

function computeRatings(app) {
	const entries = Object.values(app.ratings || {});
	const ratingCount = entries.length;
	const avgRating = ratingCount > 0
		? Math.round((entries.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / ratingCount) * 10) / 10
		: 0;
	const reviews = entries
		.filter((r) => typeof r.review === "string" && r.review.length > 0)
		.sort((a, b) => (b.at || 0) - (a.at || 0))
		.slice(0, 20);
	return { avgRating, ratingCount, reviews };
}

// Strip internal fields before sending to clients
function publicApp(app) {
	const { submittedBy, ratings, _gameUrl, ...rest } = app;
	const { avgRating, ratingCount, reviews } = computeRatings(app);
	return { ...rest, avgRating, ratingCount, reviews };
}
