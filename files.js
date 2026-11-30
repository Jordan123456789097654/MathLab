// OS file system: items, folders, versioning, trash, sharing, and expiring share links.
// Route prefix: /api/files
// Data keys: files.items (map), files.versions (map), files.links (map)
// Blobs on disk: dataDir/os-files/<id>
// Version blobs: dataDir/os-files/versions/<id>-<n>
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const FILES_POOL_BYTES = parseInt(process.env.FILES_POOL_BYTES ?? "", 10) || 5 * 1024 * 1024 * 1024;
const TRASH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_VERSIONS = 5;
const NAME_MAX = 255;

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

	// Sum sizes of all non-trashed file items (the pool usage).
	function usedBytes() {
		return Object.values(data().items).reduce((sum, item) => {
			return item.type === "file" ? sum + (item.size || 0) : sum;
		}, 0);
	}

	function canAccess(item, me) {
		return item.owner === me || (item.sharedWith || []).includes(me);
	}

	// Delete a single item and all its blobs permanently (no saveDb call).
	function deletePermanently(item, f) {
		if (item.type === "file") {
			try { fs.unlinkSync(path.join(blobsDir(), item.id)); } catch {}
			for (const ver of (f.versions[item.id] || [])) {
				try { fs.unlinkSync(path.join(versDir(), `${item.id}-${ver.n}`)); } catch {}
			}
			delete f.versions[item.id];
		}
		delete f.items[item.id];
	}

	// Delete oldest trashed files until `needed` new bytes would fit in the pool.
	function freeTrash(needed) {
		const f = data();
		const trashed = Object.values(f.items)
			.filter((it) => it.type === "file" && it.trashedAt != null)
			.sort((a, b) => a.trashedAt - b.trashedAt);
		let freed = false;
		for (const item of trashed) {
			if (usedBytes() + needed <= FILES_POOL_BYTES) break;
			deletePermanently(item, f);
			freed = true;
		}
		if (freed) saveDb();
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

	// Stream raw request body into memory chunks, enforcing the pool limit on the fly.
	// Reads the body but never more than the whole pool, so a client cannot exhaust memory by streaming.
	async function readBody(req, limit = FILES_POOL_BYTES) {
		const chunks = [];
		let size = 0;
		for await (const chunk of req) {
			size += chunk.length;
			if (size > limit) {
				req.destroy();
				throw new Error("Upload is larger than the storage pool.");
			}
			chunks.push(chunk);
		}
		return { buf: Buffer.concat(chunks), size };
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
			if (!item || item.trashedAt != null) return sendJson(res, 404, { error: "File not found." });
			let bytes;
			try { bytes = fs.readFileSync(path.join(blobsDir(), item.id)); }
			catch { return sendJson(res, 404, { error: "File data not found." }); }
			res.writeHead(200, {
				"Content-Type": item.mime || "application/octet-stream",
				"Content-Length": bytes.length,
				"Content-Disposition": `attachment; filename="${item.name.replace(/"/g, "")}"`,
				"X-Content-Type-Options": "nosniff",
				"Cache-Control": "private, max-age=3600",
			});
			return res.end(bytes);
		}

		// All remaining routes require a valid, non-pending session.
		if (!me) return sendJson(res, 401, { error: "Sign in to use files." });
		if (session.status === "pending") return sendJson(res, 403, { error: "Your account is pending approval." });

		// ── GET /api/files/usage ────────────────────────────────────────────────
		if (req.method === "GET" && pathname === "/api/files/usage") {
			return sendJson(res, 200, { used: usedBytes(), pool: FILES_POOL_BYTES });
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
				if (!parentItem || parentItem.type !== "folder" || !canAccess(parentItem, me)) {
					return sendJson(res, 404, { error: "Parent folder not found." });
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
			const rawName = decodeURIComponent(url.searchParams.get("name") || "file").trim();
			if (!validName(rawName)) return sendJson(res, 400, { error: "Invalid file name." });
			const mime = String(req.headers["content-type"] || "application/octet-stream").split(";")[0].trim().toLowerCase();
			const f = data();
			if (parentId != null) {
				const parentItem = f.items[parentId];
				if (!parentItem || parentItem.type !== "folder" || !canAccess(parentItem, me)) {
					return sendJson(res, 404, { error: "Parent folder not found." });
				}
			}
			// Pre-flight pool check using declared Content-Length.
			const declared = Number(req.headers["content-length"] || 0);
			if (declared > 0 && usedBytes() + declared > FILES_POOL_BYTES) {
				freeTrash(declared);
				if (usedBytes() + declared > FILES_POOL_BYTES) {
					return sendJson(res, 507, { error: "Storage pool is full. Delete some files and try again." });
				}
			}
			let buf, size;
			try {
				const result = await readBody(req);
				buf = result.buf; size = result.size;
			} catch {
				return sendJson(res, 400, { error: "Upload was interrupted." });
			}
			// Final pool check after reading.
			if (usedBytes() + size > FILES_POOL_BYTES) {
				freeTrash(size);
				if (usedBytes() + size > FILES_POOL_BYTES) {
					return sendJson(res, 507, { error: "Storage pool is full. Delete some files and try again." });
				}
			}
			const id = crypto.randomBytes(12).toString("hex");
			const now = Date.now();
			fs.writeFileSync(path.join(blobsDir(), id), buf);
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
				let bytes;
				try { bytes = fs.readFileSync(path.join(blobsDir(), item.id)); }
				catch { return sendJson(res, 404, { error: "File data not found." }); }
				res.writeHead(200, {
					"Content-Type": item.mime || "application/octet-stream",
					"Content-Length": bytes.length,
					"Content-Disposition": `attachment; filename="${item.name.replace(/"/g, "")}"`,
					"X-Content-Type-Options": "nosniff",
					"Cache-Control": "private, max-age=3600",
				});
				return res.end(bytes);
			}

			// PUT /api/files/item/:id  →  rename or move
			if (req.method === "PUT" && sub === "") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can rename or move this item." });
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
						if (!parentItem || parentItem.type !== "folder" || !canAccess(parentItem, me)) {
							return sendJson(res, 404, { error: "Target folder not found." });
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
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can overwrite this file." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash first." });
				if (item.type !== "file") return sendJson(res, 400, { error: "Only files can have their content replaced." });
				let buf, size;
				try {
					const result = await readBody(req);
					buf = result.buf; size = result.size;
				} catch {
					return sendJson(res, 400, { error: "Upload was interrupted." });
				}
				// Pool check: delta between new and old size.
				const delta = size - (item.size || 0);
				if (delta > 0 && usedBytes() + delta > FILES_POOL_BYTES) {
					freeTrash(delta);
					if (usedBytes() + delta > FILES_POOL_BYTES) {
						return sendJson(res, 507, { error: "Storage pool is full." });
					}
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
				// Write the new blob.
				fs.writeFileSync(path.join(blobsDir(), itemId), buf);
				const newMime = String(req.headers["content-type"] || item.mime || "application/octet-stream").split(";")[0].trim().toLowerCase();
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
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can restore versions." });
				const vNum = parseInt(restoreVerMatch[1], 10);
				f.versions[itemId] ||= [];
				const vList = f.versions[itemId];
				const ver = vList.find((v) => v.n === vNum);
				if (!ver) return sendJson(res, 404, { error: "Version not found." });
				// Archive current blob as a new version entry.
				const newVNum = vList.length > 0 ? vList[vList.length - 1].n + 1 : 1;
				try {
					fs.mkdirSync(versDir(), { recursive: true });
					fs.renameSync(path.join(blobsDir(), itemId), path.join(versDir(), `${itemId}-${newVNum}`));
					vList.push({ n: newVNum, size: item.size, mime: item.mime, createdAt: item.modifiedAt });
				} catch {}
				// Copy the requested version blob back as the current blob.
				try {
					fs.copyFileSync(path.join(versDir(), `${itemId}-${vNum}`), path.join(blobsDir(), itemId));
				} catch {
					return sendJson(res, 500, { error: "Failed to restore version." });
				}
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

			// POST /api/files/item/:id/share  →  add username to sharedWith
			if (req.method === "POST" && sub === "/share") {
				if (!item) return sendJson(res, 404, { error: "Item not found." });
				if (item.owner !== me) return sendJson(res, 403, { error: "Only the owner can share this item." });
				if (item.trashedAt != null) return sendJson(res, 400, { error: "Restore the item from trash before sharing." });
				const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
				if (!username) return sendJson(res, 400, { error: "Provide a username to share with." });
				if (username === me) return sendJson(res, 400, { error: "You already own this item." });
				const db = getDb();
				if (!db.users?.[username]) return sendJson(res, 404, { error: "No account has that username." });
				item.sharedWith ||= [];
				if (!item.sharedWith.includes(username)) item.sharedWith.push(username);
				// Notify via direct message if the DM module has provided the helper.
				if (typeof ctx.sendDirectNotice === "function") {
					try { ctx.sendDirectNotice(username, `${me} shared "${item.name}" with you.`); } catch {}
				}
				audit(me, "file-shared", `${item.id} with ${username}`);
				saveDb();
				return sendJson(res, 200, { ok: true, sharedWith: item.sharedWith });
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
