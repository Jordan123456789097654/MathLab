// OS file system: items, folders, versioning, trash, sharing, and expiring share links.
// Route prefix: /api/files
// Data keys: files.items (map), files.versions (map), files.links (map)
// Blobs on disk: dataDir/os-files/<id>
// Version blobs: dataDir/os-files/versions/<id>-<n>
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const FILES_POOL_BYTES = parseInt(process.env.FILES_POOL_BYTES ?? "", 10) || 5 * 1024 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = parseInt(process.env.FILES_MAX_FILE_BYTES ?? "", 10) || 100 * 1024 * 1024; // 100 MB per file
const TRASH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_VERSIONS = 5;
const NAME_MAX = 255;
const SAFE_MIME_RE = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/;

function cleanMime(raw, fallback = "application/octet-stream") {
	const m = String(raw || "").split(";")[0].trim().toLowerCase();
	return SAFE_MIME_RE.test(m) ? m : fallback;
}

function safeDispositionName(name) {
	return String(name || "file").replace(/["\\;\r\n]/g, "_");
}

// Reject / \ : and control characters in names. Also rejects bare ".."
function validName(name) {
	if (typeof name !== "string") return false;
	const n = name.trim();
	if (!n || n.length > NAME_MAX) return false;
	if (n === "..") return false;
	// path characters and control characters
	if (/[/\\:]/.test(n)) return false;
	// eslint-disable-next-line no-control-regex
	if (/[\x00-\x1f\x7f]/.test(n)) return false;
	return true;
}

export function createFiles(ctx) {
	const { getDb, saveDb, sessionFor, sendJson, audit, dataDir, rateLimited } = ctx;

	function blobsDir() {
		const d = path.join(dataDir, "os-files");
		fs.mkdirSync(d, { recursive: true });
		return d;
	}

	function versDir() {
		const d = path.join(dataDir, "os-files", "versions");
		fs.mkdirSync(d, { recursive: true });
		return d;
	}

	function data() {
		const db = getDb();
		db.files ||= { items: {}, versions: {}, links: {} };
		db.files.items ||= {};
		db.files.versions ||= {};
		db.files.links ||= {};
		return db.files;
	}

	// Sum sizes of all file items and their archived versions across the pool (or for one user).
	function usedBytes(owner = null) {
		const f = data();
		let total = 0;
		for (const item of Object.values(f.items)) {
			if (owner && item.owner !== owner) continue;
			if (item.type === "file") {
				total += item.size || 0;
				for (const ver of (f.versions[item.id] || [])) total += ver.size || 0;
			}
		}
		return total;
	}

	function userLimitFor(me) {
		const lim = getDb().adminOs?.userLimits?.[me]?.bytes;
		return typeof lim === "number" && Number.isFinite(lim) && lim >= 0 ? lim : null;
	}

	function accessLevel(f, item, me) {
		if (!item || !me) return null;
		if (item.owner === me) return "owner";
		let best = null;
		if ((item.sharedWith || []).includes(me)) {
			best = item.sharedPermissions?.[me] === "edit" ? "edit" : "view";
		}
		if (best === "edit") return "edit";
		let cur = item.parent;
		const seen = new Set();
		while (cur != null && !seen.has(cur)) {
			seen.add(cur);
			const parent = f.items[cur];
			if (!parent || parent.trashedAt != null) break;
			if (parent.owner === me) return "owner";
			if ((parent.sharedWith || []).includes(me)) {
				const perm = parent.sharedPermissions?.[me] === "edit" ? "edit" : "view";
				if (perm === "edit") return "edit";
				best = "view";
			}
			cur = parent.parent;
		}
		return best;
	}

	function canAccess(item, me) {
		return accessLevel(data(), item, me) !== null;
	}

	function canEdit(item, me) {
		const lvl = accessLevel(data(), item, me);
		return lvl === "owner" || lvl === "edit";
	}

	function isDescendant(f, possibleChildId, ancestorId) {
		let cur = possibleChildId;
		const seen = new Set();
		while (cur != null) {
			if (cur === ancestorId) return true;
			if (seen.has(cur)) return true;
			seen.add(cur);
			cur = f.items[cur]?.parent ?? null;
		}
		return false;
	}

	// Recursively delete an item (and all children if folder), all blobs, versions, and share links.
	function deletePermanently(item, f) {
		if (!item || !f.items[item.id]) return;
		if (item.type === "folder") {
			for (const child of Object.values(f.items)) {
				if (child.parent === item.id) deletePermanently(child, f);
			}
		}
		if (item.type === "file") {
			try { fs.unlinkSync(path.join(blobsDir(), item.id)); } catch {}
			for (const ver of (f.versions[item.id] || [])) {
				try { fs.unlinkSync(path.join(versDir(), `${item.id}-${ver.n}`)); } catch {}
			}
			delete f.versions[item.id];
		}
		for (const [token, link] of Object.entries(f.links)) {
			if (link.itemId === item.id) delete f.links[token];
		}
		delete f.items[item.id];
	}

	// Delete oldest trashed files owned by `owner` until `needed` new bytes fit. Never deletes other users' trash.
	function freeTrash(needed, owner) {
		const f = data();
		const trashed = Object.values(f.items)
			.filter((it) => it.owner === owner && it.type === "file" && it.trashedAt != null)
			.sort((a, b) => a.trashedAt - b.trashedAt);
		let freed = false;
		const userLimit = userLimitFor(owner);
		for (const item of trashed) {
			const poolOk = usedBytes() + needed <= FILES_POOL_BYTES;
			const userOk = userLimit === null || usedBytes(owner) + needed <= userLimit;
			if (poolOk && userOk) break;
			deletePermanently(item, f);
			freed = true;
		}
		if (freed) saveDb();
	}

	function checkQuota(needed, owner) {
		if (needed <= 0) return null;
		const userLimit = userLimitFor(owner);
		const exceedsUser = () => userLimit !== null && usedBytes(owner) + needed > userLimit;
		const exceedsPool = () => usedBytes() + needed > FILES_POOL_BYTES;
		if (exceedsUser() || exceedsPool()) {
			freeTrash(needed, owner);
			if (exceedsUser()) return "Your personal storage limit is full. Delete some files and try again.";
			if (exceedsPool()) return "Storage pool is full. Delete some files and try again.";
		}
		return null;
	}

	// Hourly: purge items trashed more than 7 days ago and expired links.
	function purgeExpiredTrash() {
		const f = data();
		const cutoff = Date.now() - TRASH_TTL_MS;
		let changed = false;
		for (const item of Object.values(f.items)) {
			if (item.trashedAt != null && item.trashedAt < cutoff) {
				deletePermanently(item, f);
				changed = true;
			}
		}
		const now = Date.now();
		for (const [token, link] of Object.entries(f.links)) {
			if (link.expiresAt < now) {
				delete f.links[token];
				changed = true;
			}
		}
		if (changed) saveDb();
	}
	setInterval(purgeExpiredTrash, 60 * 60 * 1000).unref();

	// Trim version list for an item to at most MAX_VERSIONS, deleting old blobs.
	function trimVersions(itemId, f) {
		const list = f.versions[itemId];
		if (!list) return;
		while (list.length > MAX_VERSIONS) {
			const removed = list.shift();
			try { fs.unlinkSync(path.join(versDir(), `${itemId}-${removed.n}`)); } catch {}
		}
	}

	// Stream raw request body directly to a temp file on disk, enforcing per-file limit without buffering in RAM.
	async function streamBodyToTempFile(req, limit = MAX_SINGLE_FILE_BYTES) {
		const tmpPath = path.join(blobsDir(), `.tmp-${crypto.randomBytes(12).toString("hex")}`);
		const out = fs.createWriteStream(tmpPath);
		let size = 0;
		try {
			for await (const chunk of req) {
				size += chunk.length;
				if (size > limit) {
					req.destroy();
					throw Object.assign(new Error(`File exceeds the ${Math.round(limit / (1024 * 1024))} MB limit.`), { code: "TOO_LARGE" });
				}
				if (!out.write(chunk)) {
					await new Promise((resolve, reject) => {
						out.once("drain", resolve);
						out.once("error", reject);
					});
				}
			}
			await new Promise((resolve, reject) => {
				out.end((err) => (err ? reject(err) : resolve()));
			});
			return { tmpPath, size };
		} catch (err) {
			try { out.destroy(); } catch {}
			try { fs.unlinkSync(tmpPath); } catch {}
			throw err;
		}
	}

	function streamBlob(res, item) {
		const filePath = path.join(blobsDir(), item.id);
		let stat;
		try { stat = fs.statSync(filePath); } catch {
			return sendJson(res, 404, { error: "File data not found." });
		}
		res.writeHead(200, {
			"Content-Type": cleanMime(item.mime),
			"Content-Length": stat.size,
			"Content-Disposition": `attachment; filename="${safeDispositionName(item.name)}"`,
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "private, max-age=3600",
		});
		const rs = fs.createReadStream(filePath);
		rs.on("error", () => { if (!res.writableEnded) res.end(); });
		rs.pipe(res);
		return true;
	}

	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith("/api/files")) return false;

		const session = sessionFor(req);
		const me = session ? session.email : null;

		// Writes are rate-limited per account, so one account cannot flood the file store.
		if (req.method !== "GET" && me && rateLimited("files-write:" + me, 120, 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many file operations. Try again in a minute." });
		}

		// ── GET /api/files/link/:token ──────────────────────────────────────────
		// Requires sign-in; no other account checks (the link IS the access grant).
		const linkTokenMatch = pathname.match(/^\/api\/files\/link\/([A-Za-z0-9_-]+)$/);
		if (req.method === "GET" && linkTokenMatch) {
			if (!me) return sendJson(res, 401, { error: "Sign in to access shared links." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Your account is pending approval." });
			const f = data();
			const link = f.links[linkTokenMatch[1]];
			if (!link || link.expiresAt < Date.now()) {
				if (link) { delete f.links[linkTokenMatch[1]]; saveDb(); }
				return sendJson(res, 404, { error: "Link not found or expired." });
			}
			const item = f.items[link.itemId];
			if (!item || item.trashedAt != null || item.type !== "file") return sendJson(res, 404, { error: "File not found." });
			return streamBlob(res, item);
		}

		// All remaining routes require a valid, non-pending session.
		if (!me) return sendJson(res, 401, { error: "Sign in to use files." });
		if (session.status === "pending") return sendJson(res, 403, { error: "Your account is pending approval." });

		// ── GET /api/files/shared/:token ────────────────────────────────────────
		const sharedTokenMatch = pathname.match(/^\/api\/files\/shared\/([A-Za-z0-9_-]+)$/);
		if (req.method === "GET" && sharedTokenMatch) {
			const f = data();
			const token = sharedTokenMatch[1];
			const item = Object.values(f.items).find((it) => it.shareToken === token && it.trashedAt == null);
			if (!item) return sendJson(res, 404, { error: "Shared item not found." });
			if (item.type === "file") return streamBlob(res, item);
			const items = Object.values(f.items).filter((c) => c.parent === item.id && c.trashedAt == null);
			return sendJson(res, 200, { item, items });
		}

		// ── GET /api/files/shared-with-me ───────────────────────────────────────
		if (req.method === "GET" && pathname === "/api/files/shared-with-me") {
			const f = data();
			const items = Object.values(f.items)
				.filter((item) => item.trashedAt == null && item.owner !== me && (item.sharedWith || []).includes(me))
				.map((item) => ({
					...item,
					permission: item.sharedPermissions?.[me] === "edit" ? "edit" : "view",
				}));
			return sendJson(res, 200, { items });
		}

		// ── GET /api/files/usage ────────────────────────────────────────────────
		if (req.method === "GET" && pathname === "/api/files/usage") {
			const limit = userLimitFor(me);
			return sendJson(res, 200, {
				used: limit !== null ? usedBytes(me) : usedBytes(),
				pool: limit !== null ? limit : FILES_POOL_BYTES,
				userUsed: usedBytes(me),
				userLimit: limit,
				poolUsed: usedBytes(),
				poolTotal: FILES_POOL_BYTES,
			});
		}

		// ── GET /api/files/list?folder=<id|root> ───────────────────────────────
		if (req.method === "GET" && pathname === "/api/files/list") {
			const url = new URL(req.url, "http://x");
			const folder = url.searchParams.get("folder") || "root";
			const parentId = folder === "root" ? null : folder;
			const f = data();
			if (parentId != null) {
				const parentItem = f.items[parentId];
				if (!parentItem || parentItem.type !== "folder" || !canAccess(parentItem, me)) {
					return sendJson(res, 404, { error: "Folder not found." });
				}
			}
			const items = Object.values(f.items).filter((item) => {
				if (item.trashedAt != null) return false;
				if (!canAccess(item, me)) return false;
				return item.parent === parentId;
			});
			return sendJson(res, 200, { folder, items });
		}

		// ── GET /api/files/trash ────────────────────────────────────────────────
		if (req.method === "GET" && pathname === "/api/files/trash") {
			const items = Object.values(data().items).filter(
				(item) => item.owner === me && item.trashedAt != null
			);
			return sendJson(res, 200, { items });
		}

		// ── POST /api/files/trash/empty ─────────────────────────────────────────
		if (req.method === "POST" && pathname === "/api/files/trash/empty") {
			const f = data();
			const toDelete = Object.values(f.items).filter(
				(item) => item.owner === me && item.trashedAt != null
			);
			for (const item of toDelete) deletePermanently(item, f);
			saveDb();
			return sendJson(res, 200, { ok: true, deleted: toDelete.length });
		}

		// ── POST /api/files/folder ──────────────────────────────────────────────
		if (req.method === "POST" && pathname === "/api/files/folder") {
			const rawName = typeof body?.name === "string" ? body.name.trim() : "";
			if (!validName(rawName)) {
				return sendJson(res, 400, { error: "Invalid folder name. Names must not contain / \\ : or control characters." });
			}
			const parentParam = body?.parent ?? null;
			const parentId = parentParam == null || parentParam === "root" ? null : String(parentParam);
			const f = data();
			if (parentId != null) {
				const parentItem = f.items[parentId];
				if (!parentItem || parentItem.type !== "folder" || parentItem.trashedAt != null || !canAccess(parentItem, me)) {
					return sendJson(res, 404, { error: "Parent folder not found." });
				}
				if (!canEdit(parentItem, me)) {
					return sendJson(res, 403, { error: "You do not have edit permission in this folder." });
				}
			}
			const id = crypto.randomBytes(12).toString("hex");
			const now = Date.now();
			const item = {
				id, owner: me, name: rawName, type: "folder",
				parent: parentId, mime: null, size: 0,
				createdAt: now, modifiedAt: now, trashedAt: null, sharedWith: [],
			};
			f.items[id] = item;
			saveDb();
			return sendJson(res, 201, { item });
		}

		// ── POST /api/files/upload?parent=<id|root>&name=<name> ────────────────
		// Raw body upload. The server must not have pre-consumed the body.
		if (req.method === "POST" && pathname === "/api/files/upload") {
			const url = new URL(req.url, "http://x");
			const parentParam = url.searchParams.get("parent") || "root";
			const parentId = parentParam === "root" ? null : parentParam;
			// searchParams.get already percent-decodes once; do not double-decode (filenames with '%' would crash).
			const rawName = (url.searchParams.get("name") || "file").trim();
			if (!validName(rawName)) return sendJson(res, 400, { error: "Invalid file name." });
			const mime = cleanMime(req.headers["content-type"]);
			const f = data();
			if (parentId != null) {
				const parentItem = f.items[parentId];
				if (!parentItem || parentItem.type !== "folder" || parentItem.trashedAt != null || !canAccess(parentItem, me)) {
					return sendJson(res, 404, { error: "Parent folder not found." });
				}
				if (!canEdit(parentItem, me)) {
					return sendJson(res, 403, { error: "You do not have edit permission in this folder." });
				}
			}
			// Pre-flight quota check using declared Content-Length.
			const declared = Number(req.headers["content-length"] || 0);
			if (declared > MAX_SINGLE_FILE_BYTES) {
				return sendJson(res, 413, { error: `File exceeds the ${Math.round(MAX_SINGLE_FILE_BYTES / (1024 * 1024))} MB limit.` });
			}
			if (declared > 0) {
				const qErr = checkQuota(declared, me);
				if (qErr) return sendJson(res, 507, { error: qErr });
			}
			let tmpPath, size;
			try {
				const result = await streamBodyToTempFile(req, MAX_SINGLE_FILE_BYTES);
				tmpPath = result.tmpPath; size = result.size;
			} catch (err) {
				return sendJson(res, err?.code === "TOO_LARGE" ? 413 : 400, { error: err?.message || "Upload was interrupted." });
			}
			const qErr = checkQuota(size, me);
			if (qErr) {
				try { fs.unlinkSync(tmpPath); } catch {}
				return sendJson(res, 507, { error: qErr });
			}
			const id = crypto.randomBytes(12).toString("hex");
			const now = Date.now();
			fs.renameSync(tmpPath, path.join(blobsDir(), id));
			const item = {
				id, owner: me, name: rawName, type: "file",
				parent: parentId, mime, size,
				createdAt: now, modifiedAt: now, trashedAt: null, sharedWith: [],
			};
			f.items[id] = item;
			saveDb();
			return sendJson(res, 201, { item });
		}

		// ── Routes on /api/files/item/:id[/...] ─────────────────────────────────
		const itemMatch = pathname.match(/^\/api\/files\/item\/([a-f0-9]+)(\/.*)?$/);
		if (itemMatch) {
			const itemId = itemMatch[1];
			const sub = itemMatch[2] || "";
			const f = data();
			const item = f.items[itemId];

			// GET /api/files/item/:id  →  download raw bytes
			if (req.method === "GET" && sub === "") {
				if (!item || item.trashedAt != null) return sendJson(res, 404, { error: "File not found." });
				if (!canAccess(item, me)) return sendJson(res, 403, { error: "Access denied." });
				if (item.type !== "file") return sendJson(res, 400, { error: "This item is a folder." });
				return streamBlob(res, item);
			}

			// PUT /api/files/item/:id  →  rename or move
			if (req.method === "PUT" && sub === "") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (!canEdit(item, me)) return sendJson(res, 403, { error: "Only the owner or an editor can rename or move this item." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash first." });
				if (body?.name !== undefined) {
					const n = String(body.name).trim();
					if (!validName(n)) return sendJson(res, 400, { error: "Invalid name." });
					item.name = n;
				}
				if (body?.parent !== undefined) {
					const newParentId = body.parent == null || body.parent === "root" ? null : String(body.parent);
					if (newParentId != null) {
						const parentItem = f.items[newParentId];
						if (!parentItem || parentItem.type !== "folder" || parentItem.trashedAt != null || !canAccess(parentItem, me)) {
							return sendJson(res, 404, { error: "Target folder not found." });
						}
						if (!canEdit(parentItem, me)) {
							return sendJson(res, 403, { error: "You do not have edit permission in the target folder." });
						}
						if (item.type === "folder" && isDescendant(f, newParentId, item.id)) {
							return sendJson(res, 400, { error: "Cannot move a folder into itself or one of its subfolders." });
						}
					}
					item.parent = newParentId;
				}
				item.modifiedAt = Date.now();
				saveDb();
				return sendJson(res, 200, { item });
			}

			// PUT /api/files/item/:id/content  →  overwrite content, archiving the old blob
			if (req.method === "PUT" && sub === "/content") {
				if (!item) return sendJson(res, 404, { error: "File not found." });
				if (!canEdit(item, me)) return sendJson(res, 403, { error: "Only the owner or an editor can overwrite this file." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash first." });
				if (item.type !== "file") return sendJson(res, 400, { error: "Only files can have their content replaced." });
				let tmpPath, size;
				try {
					const result = await streamBodyToTempFile(req, MAX_SINGLE_FILE_BYTES);
					tmpPath = result.tmpPath; size = result.size;
				} catch (err) {
					return sendJson(res, err?.code === "TOO_LARGE" ? 413 : 400, { error: err?.message || "Upload was interrupted." });
				}
				// Quota check: archiving old blob + writing new blob adds `size` bytes until trimVersions runs.
				const qErr = checkQuota(size, me);
				if (qErr) {
					try { fs.unlinkSync(tmpPath); } catch {}
					return sendJson(res, 507, { error: qErr });
				}
				// Archive the current blob as a new version.
				f.versions[itemId] ||= [];
				const vList = f.versions[itemId];
				const vNum = vList.length > 0 ? vList[vList.length - 1].n + 1 : 1;
				try {
					fs.mkdirSync(versDir(), { recursive: true });
					fs.renameSync(path.join(blobsDir(), itemId), path.join(versDir(), `${itemId}-${vNum}`));
					vList.push({ n: vNum, size: item.size, mime: item.mime, createdAt: item.modifiedAt });
					trimVersions(itemId, f);
				} catch {
					// If the old blob doesn't exist, skip versioning silently.
				}
				// Atomically install the new blob.
				fs.renameSync(tmpPath, path.join(blobsDir(), itemId));
				const newMime = cleanMime(req.headers["content-type"], item.mime || "application/octet-stream");
				item.size = size;
				item.mime = newMime;
				item.modifiedAt = Date.now();
				saveDb();
				return sendJson(res, 200, { item });
			}

			// GET /api/files/item/:id/versions  →  list version records
			if (req.method === "GET" && sub === "/versions") {
				if (!item) return sendJson(res, 404, { error: "File not found." });
				if (!canAccess(item, me)) return sendJson(res, 403, { error: "Access denied." });
				const versions = f.versions[itemId] || [];
				return sendJson(res, 200, { versions });
			}

			// POST /api/files/item/:id/versions/:v/restore
			const restoreVerMatch = sub.match(/^\/versions\/(\d+)\/restore$/);
			if (req.method === "POST" && restoreVerMatch) {
				if (!item) return sendJson(res, 404, { error: "File not found." });
				if (!canEdit(item, me)) return sendJson(res, 403, { error: "Only the owner or an editor can restore versions." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the file from trash first." });
				if (item.type !== "file") return sendJson(res, 400, { error: "Only files have versions." });
				const vNum = parseInt(restoreVerMatch[1], 10);
				f.versions[itemId] ||= [];
				const vList = f.versions[itemId];
				const ver = vList.find((v) => v.n === vNum);
				if (!ver) return sendJson(res, 404, { error: "Version not found." });
				const verPath = path.join(versDir(), `${itemId}-${vNum}`);
				if (!fs.existsSync(verPath)) return sendJson(res, 404, { error: "Version file is missing." });
				const qErr = checkQuota(ver.size || 0, me);
				if (qErr) return sendJson(res, 507, { error: qErr });
				// Copy target version to a temp file first so a failure never destroys the live blob.
				const tmpRestore = path.join(blobsDir(), `.restore-${crypto.randomBytes(8).toString("hex")}`);
				try {
					fs.copyFileSync(verPath, tmpRestore);
				} catch {
					try { fs.unlinkSync(tmpRestore); } catch {}
					return sendJson(res, 500, { error: "Failed to restore version." });
				}
				const newVNum = vList.length > 0 ? vList[vList.length - 1].n + 1 : 1;
				try {
					fs.mkdirSync(versDir(), { recursive: true });
					fs.renameSync(path.join(blobsDir(), itemId), path.join(versDir(), `${itemId}-${newVNum}`));
					vList.push({ n: newVNum, size: item.size, mime: item.mime, createdAt: item.modifiedAt });
				} catch {}
				fs.renameSync(tmpRestore, path.join(blobsDir(), itemId));
				item.size = ver.size;
				item.mime = ver.mime;
				item.modifiedAt = Date.now();
				trimVersions(itemId, f);
				saveDb();
				return sendJson(res, 200, { item });
			}

			// DELETE /api/files/item/:id  →  move to trash
			if (req.method === "DELETE" && sub === "") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can delete this item." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Item is already in trash." });
				item.trashedAt = Date.now();
				saveDb();
				return sendJson(res, 200, { ok: true });
			}

			// POST /api/files/item/:id/restore  →  restore from trash
			if (req.method === "POST" && sub === "/restore") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can restore this item." });
				if (item.trashedAt == null) return sendJson(res, 400, { error: "Item is not in trash." });
				item.trashedAt = null;
				saveDb();
				return sendJson(res, 200, { item });
			}

			// POST /api/files/item/:id/share  →  add/update username in sharedWith with permission ("view"|"edit")
			if (req.method === "POST" && sub === "/share") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can share this item." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash before sharing." });
				const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
				if (!username) return sendJson(res, 400, { error: "Provide a username to share with." });
				if (username === me) return sendJson(res, 400, { error: "You already own this item." });
				const permission = body?.permission === undefined ? "view" : body.permission;
				if (permission !== "view" && permission !== "edit") {
					return sendJson(res, 400, { error: "Permission must be 'view' or 'edit'." });
				}
				const db = getDb();
				if (!db.users?.[username]) return sendJson(res, 404, { error: "No account has that username." });
				item.sharedWith ||= [];
				if (!item.sharedWith.includes(username)) item.sharedWith.push(username);
				item.sharedPermissions ||= {};
				item.sharedPermissions[username] = permission;
				// Notify via direct message if the DM module has provided the helper.
				if (typeof ctx.sendDirectNotice === "function") {
					try { ctx.sendDirectNotice(username, `${me} shared "${item.name}" (${permission}) with you.`); } catch {}
				}
				audit(me, "file-shared", `${item.id} with ${username} (${permission})`);
				saveDb();
				return sendJson(res, 200, { ok: true, sharedWith: item.sharedWith, sharedPermissions: item.sharedPermissions });
			}

			// DELETE /api/files/item/:id/share/:username  →  remove collaborator
			const unshareMatch = sub.match(/^\/share\/([^/]+)$/);
			if (req.method === "DELETE" && unshareMatch) {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can manage sharing for this item." });
				let target = "";
				try {
					target = decodeURIComponent(unshareMatch[1]).trim().toLowerCase();
				} catch {
					return sendJson(res, 400, { error: "Invalid username." });
				}
				if (!target) return sendJson(res, 400, { error: "Invalid username." });
				item.sharedWith = (item.sharedWith || []).filter((u) => u !== target);
				if (item.sharedPermissions) delete item.sharedPermissions[target];
				audit(me, "file-unshared", `${item.id} from ${target}`);
				saveDb();
				return sendJson(res, 200, { ok: true, sharedWith: item.sharedWith, sharedPermissions: item.sharedPermissions || {} });
			}

			// POST /api/files/item/:id/share-link  →  create persistent shareToken on item
			if (req.method === "POST" && sub === "/share-link") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can create a share link." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash before creating a share link." });
				item.shareToken = crypto.randomBytes(24).toString("hex");
				saveDb();
				return sendJson(res, 201, { token: item.shareToken, url: `/api/files/shared/${item.shareToken}` });
			}

			// POST /api/files/item/:id/link  →  create an expiring share link
			if (req.method === "POST" && sub === "/link") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				// Only the owner can create share links, so access is never handed on without the owner's say.
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can create a share link." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash before creating a link." });
				if (item.type !== "file") return sendJson(res, 400, { error: "Only files can have share links." });
				const token = crypto.randomBytes(24).toString("hex");
				const f = data();
				f.links[token] = { token, itemId: item.id, createdBy: me, createdAt: Date.now(), expiresAt: Date.now() + LINK_TTL_MS };
				saveDb();
				return sendJson(res, 201, { url: `/api/files/link/${token}` });
			}

			// No route matched under /api/files/item/:id
			return false;
		}

		// No route matched.
		return false;
	}

	return { handle };
}
