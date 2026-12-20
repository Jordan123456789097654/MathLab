// Admin OS tools: storage overview, user account inspection, app kill-list,
// crash reports, and access log.
//
// Route prefix : /api/admin/os/*
// Also handles : POST /api/crash  (any signed-in user, rate-limited)
//
// Security (per SERVICES.md / CONTRACT.md):
//   - Every /api/admin/os/* route verifies isAdminAccount server-side.
//   - POST /api/crash requires a valid, non-pending session and is rate-limited.
//   - Sensitive actions (delete file, set limit, open account, kill app) require
//     a non-empty reason ≤ 300 characters.
//   - Each sensitive action writes an access record and an in-app notice to the
//     target user's db.users[name].notices array.
//   - Crash reports are pruned after 7 days; access log entries after 90 days.
//   - Strings are validated and capped; path characters rejected.
//   - Passwords, tokens, and file contents are never read or logged.
//
// db keys  (add to SHAPE in db.js):
//   adminOs.crashReports  list  { id, account, appId, code, message, stack, at }
//   adminOs.accessLog     list  { id, admin, target, action, reason, at }
//   adminOs.killList      list  { id, appId, reason, killedBy, at }
//   adminOs.userLimits    map   username -> { bytes, reason, setBy, at }
//
// User notices live in db.users[name].notices  (array; not in SHAPE, owned by users map).

import crypto from "node:crypto";
import { discordTimestamp } from "./lib/webhooks.js";

const REASON_MAX = 300;
const CRASH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ACCESS_LOG_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const CRASH_RATE_MAX = 10;
const CRASH_RATE_WINDOW_MS = 60_000;
const STACK_MAX = 2000;
const ACCESS_LOG_MAX = 20_000;
const CRASH_LOG_MAX = 5_000;
const NOTICE_MAX = 100;
const APPID_MAX = 60;

// Reject names that contain path-traversal or control characters.
function safeDecode(v) {
	try { return decodeURIComponent(v); } catch { return ""; }
}
function badName(v) {
	if (typeof v !== "string" || v.length === 0 || v.length > 100) return true;
	if (v.includes("..") || v.includes("/") || v.includes("\\") || v.includes(":")) return true;
	if (/[\x00-\x1f]/.test(v)) return true;
	return false;
}

function badAppId(v) {
	if (typeof v !== "string" || v.length === 0 || v.length > APPID_MAX) return true;
	if (/[\x00-\x1f/\\]/.test(v)) return true;
	return false;
}

function validateReason(r) {
	if (typeof r !== "string" || r.trim().length === 0) return "A non-empty reason is required.";
	if (r.length > REASON_MAX) return `Reason must be ${REASON_MAX} characters or fewer.`;
	return null;
}

export function createAdminTools(ctx) {
	const { getDb, saveDb, sessionFor, isAdminAccount, rateLimited, sendJson, webhooks } = ctx;

	// Lazily initialise the adminOs sub-tree.
	function data() {
		const db = getDb();
		db.adminOs ??= {};
		db.adminOs.crashReports ??= [];
		db.adminOs.accessLog ??= [];
		db.adminOs.killList ??= [];
		db.adminOs.userLimits ??= {};
		return db.adminOs;
	}

	// Remove stale crash reports (7 days) and access log entries (90 days).
	function purge() {
		const d = data();
		const now = Date.now();
		d.crashReports = d.crashReports.filter((r) => now - r.at < CRASH_TTL_MS);
		d.accessLog = d.accessLog.filter((r) => now - r.at < ACCESS_LOG_TTL_MS);
	}

	// Write an access record and push an in-app notice to the target user.
	function writeAccess(admin, target, action, reason) {
		const db = getDb();
		const d = data();
		const id = crypto.randomBytes(8).toString("hex");
		const now = Date.now();
		d.accessLog.unshift({ id, admin, target, action, reason, at: now });
		if (d.accessLog.length > ACCESS_LOG_MAX) d.accessLog.length = ACCESS_LOG_MAX;
		webhooks?.dispatch("mod-logs", {
			title: `Admin OS: ${action}`,
			fields: [
				{ name: "Admin", value: admin, inline: true },
				{ name: "Target", value: target || "(system)", inline: true },
				{ name: "Action", value: action, inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
				{ name: "Reason", value: reason || "-", inline: false },
			],
			timestamp: now,
		});

		// Notify the target user (if they have an account record).
		if (db.users[target]) {
			db.users[target].notices ??= [];
			db.users[target].notices.unshift({
				id: crypto.randomBytes(8).toString("hex"),
				from: "admin",
				text: `An administrator performed the action "${action}" on your account. Reason: ${reason}`,
				at: Date.now(),
			});
			if (db.users[target].notices.length > NOTICE_MAX) {
				db.users[target].notices.length = NOTICE_MAX;
			}
		}
		saveDb();
	}

	function handle(req, res, pathname, body) {
		const { method } = req;

		// ── POST /api/crash ─────────────────────────────────────────────────────
		// Any signed-in (non-pending) user may submit a crash report.
		if (method === "POST" && pathname === "/api/crash") {
			const session = sessionFor(req);
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Account pending approval." });
			if (rateLimited(`crash:${session.email}`, CRASH_RATE_MAX, CRASH_RATE_WINDOW_MS)) {
				return sendJson(res, 429, { error: "Too many crash reports. Try again in a minute." });
			}
			const appId = typeof body?.appId === "string" ? body.appId.slice(0, APPID_MAX) : "";
			const code = typeof body?.code === "string" ? body.code.slice(0, 40) : "";
			const message = typeof body?.message === "string" ? body.message.slice(0, 500) : "";
			const stack = typeof body?.stack === "string" ? body.stack.slice(0, STACK_MAX) : "";
			const id = crypto.randomBytes(8).toString("hex");
			const d = data();
			d.crashReports.unshift({ id, account: session.email, appId, code, message, stack, at: Date.now() });
			if (d.crashReports.length > CRASH_LOG_MAX) d.crashReports.length = CRASH_LOG_MAX;
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// All other routes handled here are under /api/admin/os.
		if (!pathname.startsWith("/api/admin/os")) return false;

		// ── Admin auth check ────────────────────────────────────────────────────
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in required." });
		if (session.status === "pending") return sendJson(res, 403, { error: "Account pending approval." });
		if (!isAdminAccount(session.email)) return sendJson(res, 403, { error: "Admin access required." });

		purge();

		const db = getDb();

		// ── GET /api/admin/os/storage ────────────────────────────────────────────
		if (method === "GET" && pathname === "/api/admin/os/storage") {
			const items = db.files?.items || {};
			const usage = {};
			for (const item of Object.values(items)) {
				if (item.owner && item.type === "file" && !item.trashedAt) {
					usage[item.owner] = (usage[item.owner] || 0) + (item.size || 0);
				}
			}
			return sendJson(res, 200, { storage: usage });
		}

		// ── GET /api/admin/os/crashes ────────────────────────────────────────────
		if (method === "GET" && pathname === "/api/admin/os/crashes") {
			return sendJson(res, 200, { crashes: data().crashReports });
		}

		// ── GET /api/admin/os/users ──────────────────────────────────────────────
		// Every account, with what an admin needs to manage it. Contents of files are never included.
		if (method === "GET" && pathname === "/api/admin/os/users") {
			const now = Date.now();
			const storage = {};
			for (const item of Object.values(db.files?.items || {})) {
				if (item.owner && item.type === "file" && !item.trashedAt) {
					storage[item.owner] = (storage[item.owner] || 0) + (item.size || 0);
				}
			}
			const sessions = {};
			for (const s of Object.values(db.sessions || {})) {
				if (s.expires > now) sessions[s.email] = (sessions[s.email] || 0) + 1;
			}
			const limits = data().userLimits || {};
			const users = Object.entries(db.users)
				.map(([name, u]) => ({
					username: name,
					role: isAdminAccount(name) ? "admin" : u.role === "mod" ? "moderator" : "user",
					siteRole: u.siteRole || (isAdminAccount(name) ? "admin" : u.role === "mod" ? "mod" : "member"),
					accountVersion: u.accountVersion || 1,
					isLegacy: (u.accountVersion || 1) < 2,
					migratedAt: u.migratedAt || null,
					lockedUntil: u.lockedUntil || 0,
					suspended: !!u.suspended,
					banned: !!u.banned,
					chatMuted: (u.chatMutedUntil || 0) > now,
					chatBanned: !!u.chatBanned,
					createdAt: u.createdAt || null,
					lastSignInAt: u.lastSignInAt || null,
					sessions: sessions[name] || 0,
					storageBytes: storage[name] || 0,
					storageLimit: limits[name]?.bytes ?? null,
				}))
				.sort((a, b) => a.username.localeCompare(b.username));
			return sendJson(res, 200, { users });
		}

		// ── POST /api/admin/os/users/:name/action ────────────────────────────────
		// suspend, unsuspend, sign-out, reset-password, make-mod, remove-mod, delete.
		// Every action needs a reason, is written to the access log, and tells the user.
		const actionMatch = pathname.match(/^\/api\/admin\/os\/users\/([^/]+)\/action$/);
		if (method === "POST" && actionMatch) {
			const target = safeDecode(actionMatch[1]).toLowerCase();
			if (badName(target)) return sendJson(res, 400, { error: "Bad username." });
			const user = db.users[target];
			if (!user) return sendJson(res, 404, { error: "No such user." });
			const reason = body?.reason;
			const why = validateReason(reason);
			if (why) return sendJson(res, 400, { error: why });
			const action = body?.action;
			const ACTIONS = ["suspend", "unsuspend", "ban", "unban", "sign-out", "reset-password", "make-mod", "remove-mod", "delete"];
			if (!ACTIONS.includes(action)) return sendJson(res, 400, { error: "Unknown action." });
			// Administrator accounts are never modified from here (including password resets).
			if (isAdminAccount(target)) {
				return sendJson(res, 403, { error: "Administrator accounts cannot be changed from here." });
			}
			const dropSessions = () => {
				for (const [key, s] of Object.entries(db.sessions)) if (s.email === target) delete db.sessions[key];
				try { ctx.disconnectUser?.(target); } catch {}
			};
			let result = {};
			if (action === "delete") {
				ctx.deleteAccount(target);
				writeAccess(session.email, target, action, reason.trim());
				return sendJson(res, 200, { ok: true });
			}
			if (action === "suspend") { user.suspended = true; dropSessions(); }
			if (action === "ban") { user.banned = true; dropSessions(); }
			if (action === "unban") user.banned = false;
			if (action === "unsuspend") user.suspended = false;
			if (action === "sign-out") dropSessions();
			if (action === "make-mod") user.role = "mod";
			if (action === "remove-mod") user.role = "user";
			if (action === "reset-password") {
				result.temporaryPassword = ctx.resetPassword(target);
				dropSessions();
			}
			writeAccess(session.email, target, action, reason.trim());
			return sendJson(res, 200, { ok: true, ...result });
		}

		// ── GET /api/admin/os/access-log ─────────────────────────────────────────
		if (method === "GET" && pathname === "/api/admin/os/access-log") {
			return sendJson(res, 200, { log: data().accessLog });
		}

		// ── GET /api/admin/os/kill-list ──────────────────────────────────────────
		if (method === "GET" && pathname === "/api/admin/os/kill-list") {
			return sendJson(res, 200, { killList: data().killList });
		}

		// ── DELETE /api/admin/os/users/:name/files/:id ───────────────────────────
		const delFile = pathname.match(/^\/api\/admin\/os\/users\/([^/]+)\/files\/([^/]+)$/);
		if (method === "DELETE" && delFile) {
			const targetName = safeDecode(delFile[1]).toLowerCase();
			const fileId = safeDecode(delFile[2]);
			if (badName(targetName) || badName(fileId)) return sendJson(res, 400, { error: "Invalid name." });
			const reasonErr = validateReason(body?.reason);
			if (reasonErr) return sendJson(res, 400, { error: reasonErr });
			const items = db.files?.items;
			if (!items?.[fileId]) return sendJson(res, 404, { error: "File not found." });
			if (items[fileId].owner !== targetName) {
				return sendJson(res, 403, { error: "File does not belong to that user." });
			}
			items[fileId].trashedAt = Date.now();
			writeAccess(session.email, targetName, `delete-file:${fileId}`, body.reason.trim());
			return sendJson(res, 200, { ok: true });
		}

		// ── PUT /api/admin/os/users/:name/limit ──────────────────────────────────
		const setLimit = pathname.match(/^\/api\/admin\/os\/users\/([^/]+)\/limit$/);
		if (method === "PUT" && setLimit) {
			const targetName = safeDecode(setLimit[1]).toLowerCase();
			if (badName(targetName)) return sendJson(res, 400, { error: "Invalid name." });
			if (!db.users[targetName]) return sendJson(res, 404, { error: "User not found." });
			const reasonErr = validateReason(body?.reason);
			if (reasonErr) return sendJson(res, 400, { error: reasonErr });
			const bytes = Number(body?.bytes);
			if (!Number.isFinite(bytes) || !Number.isInteger(bytes) || bytes < 0) {
				return sendJson(res, 400, { error: "bytes must be a non-negative integer." });
			}
			const d = data();
			d.userLimits[targetName] = { bytes, reason: body.reason.trim(), setBy: session.email, at: Date.now() };
			writeAccess(session.email, targetName, "set-storage-limit", body.reason.trim());
			return sendJson(res, 200, { ok: true, bytes });
		}

		// ── POST /api/admin/os/users/:name/open ──────────────────────────────────
		// Read-only view: file names and sizes only, never contents.
		const openAccount = pathname.match(/^\/api\/admin\/os\/users\/([^/]+)\/open$/);
		if (method === "POST" && openAccount) {
			const targetName = safeDecode(openAccount[1]).toLowerCase();
			if (badName(targetName)) return sendJson(res, 400, { error: "Invalid name." });
			const reasonErr = validateReason(body?.reason);
			if (reasonErr) return sendJson(res, 400, { error: reasonErr });
			if (!db.users[targetName]) return sendJson(res, 404, { error: "User not found." });
			const items = db.files?.items || {};
			const files = Object.values(items)
				.filter((f) => f.owner === targetName && !f.trashedAt)
				.map((f) => ({
					id: f.id,
					name: f.name,
					size: f.size || 0,
					type: f.type,
					mime: f.mime || null,
					modifiedAt: f.modifiedAt || null,
				}));
			writeAccess(session.email, targetName, "open-account", body.reason.trim());
			return sendJson(res, 200, { files });
		}

		// ── POST /api/admin/os/apps/:appId/kill ──────────────────────────────────
		const killApp = pathname.match(/^\/api\/admin\/os\/apps\/([^/]+)\/kill$/);
		if (method === "POST" && killApp) {
			const appId = safeDecode(killApp[1]);
			if (badAppId(appId)) return sendJson(res, 400, { error: "Invalid app id." });
			const reasonErr = validateReason(body?.reason);
			if (reasonErr) return sendJson(res, 400, { error: reasonErr });
			const d = data();
			const id = crypto.randomBytes(8).toString("hex");
			d.killList = d.killList.filter((k) => k.appId !== appId);
			d.killList.push({ id, appId, reason: body.reason.trim(), killedBy: session.email, at: Date.now() });
			if (d.killList.length > 200) d.killList.splice(0, d.killList.length - 200);
			writeAccess(session.email, "(system)", `kill-app:${appId}`, body.reason.trim());
			return sendJson(res, 200, { ok: true });
		}

		return false;
	}

	return { handle };
}
