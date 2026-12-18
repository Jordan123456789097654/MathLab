// Global chat: messages, replies, edits, deletes, reactions, mentions, reports, moderation,
// presence and typing (over a WebSocket), and the weekly purge.
//
// The main server passes in what this module needs (the database, sessions, and helpers),
// so this file stays separate from the account and admin code.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WebSocketServer } from "ws";
import { applyHardFilter } from "./chat-filter.js";

const MAX_MESSAGES = 2000;
const TEXT_MAX = 500;
const REPORTS_TO_HIDE = 5;
const ALLOWED_REACTIONS = new Set([
	"👍","👎","❤️","😂","😮","😢","🎉","🔥","🙌","👀",
	"✅","❌","🤔","😍","😭","🤣","😱","😬","🤯","💀",
	"🎊","🚀","💯","⭐","😄","😆","😅","😊","😉","😎",
	"🥳","🫡","🫶","🙏","😤","🤩","😌","😡","😴","🤝",
	"😀","😁","🙄","😡","🫡",
]);
const UPLOAD_MAX = 25 * 1024 * 1024;
const VOICE_MAX = 8 * 1024 * 1024; // two minutes of compressed audio is well under this
const STORAGE_CAP = 5 * 1024 * 1024 * 1024; // 5 GB for all uploads together
const ALLOWED_TYPES = {
	"image/png": "image",
	"image/jpeg": "image",
	"image/gif": "image",
	"image/webp": "image",
	"video/mp4": "video",
	"video/webm": "video",
	"video/quicktime": "video",
	"application/pdf": "document",
	"audio/webm": "voice",
	"audio/ogg": "voice",
	"audio/mp4": "voice",
};
const TIME_ZONE_OFFSET_MS = 4 * 60 * 60 * 1000; // Georgia (UTC+4, no daylight saving)
const PRESENCE = ["online", "idle", "dnd", "offline"];

export function createChat(ctx) {
	const { getDb, saveDb, sessionFor, isModerator, isAdminAccount, audit, rateLimited, sendJson, dataDir, dmMember } = ctx;
	const clients = new Set(); // { ws, user, status }
	const statusOf = new Map(); // user -> chosen presence (kept while the server runs)
	const wss = new WebSocketServer({ noServer: true });

	function data() {
		const db = getDb();
		db.chat ||= { messages: [], reports: [], filter: [], files: [], lastPurgeWeek: null };
		db.chat.files ||= [];
		return db.chat;
	}

	// ----- live connections -----

	function send(client, payload) {
		if (client.ws.readyState === 1) client.ws.send(JSON.stringify(payload));
	}

	function broadcast(payload) {
		for (const client of clients) send(client, payload);
	}

	function onlineList() {
		const seen = new Map();
		for (const c of clients) {
			if (!c.user) continue;
			const status = statusOf.get(c.user) ?? "online";
			if (status === "offline") continue;
			seen.set(c.user, status);
		}
		return [...seen.entries()].map(([user, status]) => ({ user, status }));
	}

	function presenceChanged() {
		broadcast({ type: "presence", online: onlineList(), visitors: [...clients].filter((c) => !c.user).length });
	}

	function disconnectUser(email) {
		let changed = false;
		for (const c of [...clients]) {
			if (c.user === email) {
				clients.delete(c);
				changed = true;
				try { c.ws.close(4403, "Session ended."); } catch {}
			}
		}
		if (changed) presenceChanged();
	}

	const heartbeat = setInterval(() => {
		let changed = false;
		for (const c of [...clients]) {
			if (!c.alive) {
				clients.delete(c);
				changed = true;
				try { c.ws.terminate(); } catch {}
				continue;
			}
			c.alive = false;
			try { c.ws.ping(); } catch {}
		}
		if (changed) presenceChanged();
	}, 30_000);
	heartbeat.unref();

	wss.on("connection", (ws, req) => {
		const session = sessionFor(req);
		if (!session || session.status === "pending") {
			ws.close(4401, "Sign in to join the chat.");
			return;
		}
		const client = { ws, user: session.email, alive: true };
		clients.add(client);
		let lastTyping = 0;

		ws.on("pong", () => { client.alive = true; });
		send(client, { type: "presence", online: onlineList(), visitors: [...clients].filter((c) => !c.user).length });

		ws.on("message", (raw) => {
			let msg;
			try {
				msg = JSON.parse(String(raw));
			} catch {
				return;
			}
			if (!msg || typeof msg !== "object") return;
			if (msg.type === "typing" && client.user && !chatMuted(client.user)) {
				const now = Date.now();
				if (now - lastTyping < 3000) return;
				lastTyping = now;
				broadcast({ type: "typing", user: client.user });
			}
			if (msg.type === "presence" && client.user && PRESENCE.includes(msg.status)) {
				statusOf.set(client.user, msg.status);
				presenceChanged();
			}
		});

		ws.on("close", () => {
			if (clients.delete(client)) presenceChanged();
		});

		ws.on("error", () => {
			if (clients.delete(client)) presenceChanged();
		});
	});

	// ----- helpers -----

	function chatMuted(user) {
		const until = getDb().users[user]?.chatMutedUntil ?? 0;
		return until > Date.now() ? until : 0;
	}

	function isBanned(user) {
		return !!getDb().users[user]?.chatBanned;
	}

	function mentionsIn(text) {
		const users = getDb().users;
		return [...new Set([...text.matchAll(/@([a-z0-9_.]{3,40})/gi)].map((m) => m[1].toLowerCase()).filter((u) => !!users[u]))];
	}

	function applyWordFilter(text) {
		const words = data().filter || [];
		let out = text;
		for (const word of words) {
			if (!word) continue;
			const pattern = new RegExp("\\b" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi");
			out = out.replace(pattern, (m) => "*".repeat(m.length));
		}
		return out;
	}

	// Apply both the admin-managed DB word list and the hardcoded profanity list.
	// Returns { text, filtered, count } matching applyHardFilter's signature.
	function filterMessage(raw) {
		return applyHardFilter(applyWordFilter(raw));
	}

	// What other people are allowed to see of a message.
	function publicMessage(m, viewer) {
		const mod = viewer && isModerator(viewer);
		if (m.deleted) {
			return { id: m.id, deleted: true, deletedBy: m.deletedBy, author: m.author, createdAt: m.createdAt, editedAt: null, pinned: false, replyTo: null, reactions: {} };
		}
		if (m.hidden && !mod) {
			return { id: m.id, hidden: true, author: m.author, createdAt: m.createdAt, editedAt: null, pinned: false, replyTo: null, reactions: {} };
		}
		return {
			id: m.id,
			author: m.author,
			text: m.text,
			createdAt: m.createdAt,
			editedAt: m.editedAt,
			replyTo: m.replyTo,
			reactions: m.reactions || {},
			pinned: !!m.pinned,
			mentions: m.mentions || [],
			attachments: m.attachments || [],
			system: !!m.system,
			hidden: !!m.hidden,
			filtered: !!m.filtered,
		};
	}

	function trimMessages() {
		const c = data();
		if (c.messages.length <= MAX_MESSAGES) return;
		const removable = c.messages.filter((m) => !m.pinned);
		const overflow = c.messages.length - MAX_MESSAGES;
		const drop = new Set(removable.slice(0, overflow).map((m) => m.id));
		c.messages = c.messages.filter((m) => !drop.has(m.id));
	}

	// ----- the weekly purge -----

	function purge(by, note) {
		const c = data();
		const kept = c.messages.filter((m) => m.pinned);
		for (const m of c.messages) if (!m.pinned) removeFilesOf(m);
		const removed = c.messages.length - kept.length;
		const notice = {
			id: crypto.randomBytes(6).toString("hex"),
			author: "MathLab",
			text: `The chat was purged${note ? " " + note : ""}. Pinned messages were kept.`,
			createdAt: Date.now(),
			editedAt: null,
			replyTo: null,
			reactions: {},
			pinned: false,
			system: true,
		};
		c.messages = [...kept, notice];
		c.reports = c.reports.filter((r) => r.status === "open" && kept.some((m) => m.id === r.messageId));
		audit(by, "chat-purged", `${removed} messages removed`);
		saveDb();
		broadcast({ type: "purge", notice: publicMessage(notice) });
		return removed;
	}

	function checkWeeklyPurge() {
		const shifted = new Date(Date.now() + TIME_ZONE_OFFSET_MS);
		if (shifted.getUTCDay() !== 0 || shifted.getUTCHours() !== 3) return;
		const weekId = shifted.toISOString().slice(0, 10);
		const c = data();
		if (c.lastPurgeWeek === weekId) return;
		c.lastPurgeWeek = weekId;
		purge("scheduler", "by the weekly purge");
	}
	setInterval(checkWeeklyPurge, 60 * 1000).unref();

	// ----- HTTP routes -----

	// Returns true when the request was for the chat.
	async function handle(req, res, pathname, body) {
		const url = new URL(req.url, "http://x");
		const session = sessionFor(req);
		const me = session ? session.email : null;
		const mod = me ? isModerator(me) : false;
		const admin = me ? isAdminAccount(me) : false;

		// Anyone can read the chat.
		if (req.method === "GET" && pathname === "/api/chat") {
			const c = data();
			return sendJson(res, 200, {
				messages: c.messages.slice(-300).map((m) => publicMessage(m, me)),
				me,
				isMod: mod,
				isAdmin: admin,
				online: onlineList(),
				visitors: [...clients].filter((x) => !x.user).length,
				lastReadAt: me ? (getDb().users[me]?.lastChatReadAt ?? 0) : 0,
				mentionCount: me ? (getDb().users[me]?.chatMentionCount ?? 0) : 0,
			});
		}

		if (req.method === "GET" && pathname.startsWith("/api/chat/files/")) {
			const file = data().files.find((f) => f.id === pathname.split("/").pop());
			if (!me || !file || (file.owner !== me && !file.messageId)) return sendJson(res, 404, { error: "That file is not available." });
			// A file sent in a direct message is only readable by the two people in that conversation.
			if (file.dmThread && !dmMember(file.dmThread, me)) return sendJson(res, 404, { error: "That file is not available." });
			let bytes;
			try {
				bytes = fs.readFileSync(path.join(dataDir, "uploads", file.id));
			} catch {
				return sendJson(res, 404, { error: "That file is not available." });
			}
			res.writeHead(200, {
				"Content-Type": file.mime,
				"Content-Length": bytes.length,
				"Content-Disposition": "inline; filename=\"" + file.name.replace(/"/g, "") + "\"",
				"X-Content-Type-Options": "nosniff",
				"Cache-Control": "private, max-age=3600",
			});
			return res.end(bytes);
		}

		if (req.method === "GET" && pathname === "/api/chat/search") {
			const q = url.searchParams.get("q") || "";
			if (q.length > 200) return sendJson(res, 400, { error: "Search query is too long (max 200 characters)." });
			return sendJson(res, 200, { results: searchMessages(q, me, mod).map((m) => publicMessage(m, me)) });
		}

		if (req.method === "POST" && pathname === "/api/chat") {
			if (!me) return sendJson(res, 401, { error: "Sign in to post in the chat." });
			if (isBanned(me)) return sendJson(res, 403, { error: "You are banned from the chat." });
			const until = chatMuted(me);
			if (until) return sendJson(res, 403, { error: "You are muted in the chat until " + new Date(until).toLocaleTimeString() + "." });
			if (rateLimited("chat:" + me, 5, 10 * 1000)) return sendJson(res, 429, { error: "You are sending messages too quickly." });
			const raw = typeof body?.text === "string" ? body.text.trim() : "";
			const hasFiles = Array.isArray(body?.attachments) && body.attachments.length > 0;
			if ((raw.length < 1 && !hasFiles) || raw.length > TEXT_MAX) return sendJson(res, 400, { error: `Messages must be 1 to ${TEXT_MAX} characters.` });
			const c = data();
			let replyTo = null;
			if (body?.replyTo) {
				const target = c.messages.find((m) => m.id === body.replyTo && !m.deleted);
				if (target) replyTo = { id: target.id, author: target.author, text: (target.text || "").slice(0, 120) };
			}
			const { text: filteredText, filtered } = filterMessage(raw);
			const message = {
				id: crypto.randomBytes(6).toString("hex"),
				author: me,
				text: filteredText,
				createdAt: Date.now(),
				editedAt: null,
				replyTo,
				reactions: {},
				pinned: false,
				deleted: false,
				hidden: false,
				filtered,
				mentions: mentionsIn(raw),
				attachments: [],
			};
			message.attachments = attachFiles(body?.attachments, me, message.id);
			c.messages.push(message);
			trimMessages();
			for (const mentioned of message.mentions) {
				if (mentioned !== me) {
					const u = getDb().users[mentioned];
					if (u) u.chatMentionCount = (u.chatMentionCount || 0) + 1;
				}
			}
			saveDb();
			broadcast({ type: "message", message: publicMessage(message) });
			return sendJson(res, 201, { message: publicMessage(message, me) });
		}

		const idMatch = pathname.match(/^\/api\/chat\/([a-f0-9]{12})(\/react|\/pin|\/report)?$/);
		if (idMatch) {
			const id = idMatch[1];
			const action = idMatch[2] || "";
			const c = data();
			const message = c.messages.find((m) => m.id === id);
			if (!message) return sendJson(res, 404, { error: "That message no longer exists." });

			if (req.method === "PUT" && action === "") {
				if (!me || message.author !== me) return sendJson(res, 403, { error: "You can only edit your own messages." });
				if (message.deleted) return sendJson(res, 400, { error: "This message was deleted." });
				const raw = typeof body?.text === "string" ? body.text.trim() : "";
				if (raw.length < 1 || raw.length > TEXT_MAX) return sendJson(res, 400, { error: `Messages must be 1 to ${TEXT_MAX} characters.` });
				const prevMentions = new Set(message.mentions || []);
				const { text: filteredText, filtered } = filterMessage(raw);
				message.text = filteredText;
				message.filtered = filtered;
				const newMentions = mentionsIn(raw);
				message.mentions = newMentions;
				message.editedAt = Date.now();
				for (const mentioned of newMentions) {
					if (!prevMentions.has(mentioned) && mentioned !== me) {
						const u = getDb().users[mentioned];
						if (u) u.chatMentionCount = (u.chatMentionCount || 0) + 1;
					}
				}
				saveDb();
				broadcast({ type: "edit", message: publicMessage(message) });
				return sendJson(res, 200, { message: publicMessage(message, me) });
			}

			if (req.method === "DELETE" && action === "") {
				if (!me) return sendJson(res, 401, { error: "Sign in first." });
				const mine = message.author === me;
				if (!mine && !mod) return sendJson(res, 403, { error: "Only moderators can delete other people's messages." });
				message.deleted = true;
				message.deletedBy = mine ? "author" : "moderator";
				message.text = "";
				message.pinned = false;
				removeFilesOf(message);
				if (!mine) audit(me, "chat-message-deleted", message.author);
				saveDb();
				broadcast({ type: "delete", id, deletedBy: message.deletedBy });
				return sendJson(res, 200, { ok: true });
			}

			if (req.method === "POST" && action === "/react") {
				const who = me || visitorId(req);
				const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";
				if (!ALLOWED_REACTIONS.has(emoji)) return sendJson(res, 400, { error: "Pick an allowed reaction emoji." });
				const list = (message.reactions[emoji] ||= []);
				const i = list.indexOf(who);
				if (i === -1) list.push(who);
				else list.splice(i, 1);
				if (list.length === 0) delete message.reactions[emoji];
				saveDb();
				broadcast({ type: "reactions", id, reactions: message.reactions });
				return sendJson(res, 200, { reactions: message.reactions });
			}

			if (req.method === "POST" && action === "/pin") {
				if (!me) return sendJson(res, 401, { error: "Sign in first." });
				if (message.author !== me && !mod) return sendJson(res, 403, { error: "Only the author or a moderator can pin this message." });
				message.pinned = !message.pinned;
				audit(me, message.pinned ? "chat-pinned" : "chat-unpinned", id);
				saveDb();
				broadcast({ type: "pin", id, pinned: message.pinned });
				return sendJson(res, 200, { pinned: message.pinned });
			}

			if (req.method === "POST" && action === "/report") {
				// Visitors can report too. They are identified by their network address.
				const reporter = me || "visitor:" + crypto.createHash("sha256").update(clientKey(req)).digest("hex").slice(0, 12);
				if (rateLimited("chat-report:" + reporter, 10, 60 * 60 * 1000)) return sendJson(res, 429, { error: "You have sent many reports. Try again later." });
				const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
				if (!reason) return sendJson(res, 400, { error: "Give a short reason." });
				if (c.reports.some((r) => r.messageId === id && r.reporter === reporter && r.status === "open")) {
					return sendJson(res, 200, { ok: true, already: true });
				}
				c.reports.push({ id: crypto.randomBytes(4).toString("hex"), messageId: id, reporter, reason, createdAt: Date.now(), status: "open" });
				const distinct = new Set(c.reports.filter((r) => r.messageId === id && r.status === "open").map((r) => r.reporter)).size;
				if (distinct >= REPORTS_TO_HIDE && !message.hidden) {
					message.hidden = true;
					broadcast({ type: "hide", id });
				}
				saveDb();
				return sendJson(res, 201, { ok: true });
			}
		}

		if (req.method === "GET" && pathname === "/api/chat/reports") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const c = data();
			const reports = c.reports
				.filter((r) => r.status === "open")
				.map((r) => {
					const m = c.messages.find((x) => x.id === r.messageId);
					return { ...r, message: m ? { id: m.id, author: m.author, text: m.text, deleted: !!m.deleted } : null };
				})
				.sort((a, b) => b.createdAt - a.createdAt);
			return sendJson(res, 200, { reports });
		}

		const resolveMatch = pathname.match(/^\/api\/chat\/reports\/([a-f0-9]{8})\/(dismiss|delete)$/);
		if (req.method === "POST" && resolveMatch) {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const c = data();
			const report = c.reports.find((r) => r.id === resolveMatch[1]);
			if (!report) return sendJson(res, 404, { error: "No such report." });
			const messageId = report.messageId;
			for (const r of c.reports) if (r.messageId === messageId && r.status === "open") r.status = resolveMatch[2] === "delete" ? "actioned" : "dismissed";
			const message = c.messages.find((m) => m.id === messageId);
			if (message) {
				if (resolveMatch[2] === "delete") {
					message.deleted = true;
					message.deletedBy = "moderator";
					message.text = "";
					message.pinned = false;
					removeFilesOf(message);
					broadcast({ type: "delete", id: messageId, deletedBy: "moderator" });
				} else {
					message.hidden = false;
					broadcast({ type: "unhide", id: messageId });
				}
			}
			audit(me, "chat-report-" + resolveMatch[2], messageId);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "POST" && pathname === "/api/chat/mute") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const target = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
			const user = getDb().users[target];
			if (!user) return sendJson(res, 404, { error: "No such user." });
			if (isAdminAccount(target)) return sendJson(res, 400, { error: "You cannot mute an admin." });
			const minutes = Math.max(0, Math.min(10080, Number(body?.minutes) || 0));
			user.chatMutedUntil = minutes > 0 ? Date.now() + minutes * 60 * 1000 : 0;
			audit(me, minutes > 0 ? "chat-muted" : "chat-unmuted", target + (minutes ? " for " + minutes + " min" : ""));
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "POST" && pathname === "/api/chat/ban") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const target = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
			const user = getDb().users[target];
			if (!user) return sendJson(res, 404, { error: "No such user." });
			if (isAdminAccount(target)) return sendJson(res, 400, { error: "You cannot ban an admin." });
			user.chatBanned = !!body?.banned;
			audit(me, user.chatBanned ? "chat-banned" : "chat-unbanned", target);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "POST" && pathname === "/api/chat/mods") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const target = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
			const user = getDb().users[target];
			if (!user) return sendJson(res, 404, { error: "No such user." });
			if (isAdminAccount(target)) return sendJson(res, 400, { error: "Admins already have moderator powers." });
			user.role = body?.role === "mod" ? "mod" : "user";
			audit(me, "chat-role-set", target + " -> " + user.role);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "PUT" && pathname === "/api/chat/filter") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const words = Array.isArray(body?.words) ? body.words.map((w) => String(w).trim()).filter((w) => w && w.length <= 40).slice(0, 300) : [];
			data().filter = words;
			audit(me, "chat-filter-updated", words.length + " words");
			saveDb();
			return sendJson(res, 200, { ok: true, count: words.length });
		}

		if (req.method === "POST" && pathname === "/api/chat/purge") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			if (body?.confirm !== "PURGE") return sendJson(res, 400, { error: "Type PURGE to confirm." });
			const removed = purge(me, "by an admin");
			return sendJson(res, 200, { ok: true, removed });
		}

		if (req.method === "POST" && pathname === "/api/chat/read") {
			if (!me) return sendJson(res, 401, { error: "Sign in first." });
			const user = getDb().users[me];
			if (user) {
				user.lastChatReadAt = Date.now();
				user.chatMentionCount = 0;
				saveDb();
			}
			return sendJson(res, 200, { ok: true });
		}

		return false;
	}

	function visitorId(req) {
		return "visitor:" + crypto.createHash("sha256").update(clientKey(req)).digest("hex").slice(0, 12);
	}

	// ----- uploads -----

	function uploadsFolder() {
		const folder = path.join(dataDir, "uploads");
		fs.mkdirSync(folder, { recursive: true });
		return folder;
	}

	function usedBytes() {
		return data().files.reduce((sum, f) => sum + f.size, 0);
	}

	// Receives one file as the raw request body. Only approved accounts may upload.
	async function handleUpload(req, res) {
		const session = sessionFor(req);
		if (!session || session.status === "pending") return sendJson(res, 403, { error: "Sign in with an approved account to upload." });
		if (isBanned(session.email)) return sendJson(res, 403, { error: "You are banned from the chat." });
		const mime = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
		const kind = ALLOWED_TYPES[mime];
		if (!kind) return sendJson(res, 415, { error: "That file type is not allowed." });
		const limit = kind === "voice" ? VOICE_MAX : UPLOAD_MAX;
		const declared = Number(req.headers["content-length"] || 0);
		if (declared > limit) return sendJson(res, 413, { error: kind === "voice" ? "Voice messages are limited to two minutes." : "Files can be up to 25 MB." });

		const chunks = [];
		let size = 0;
		try {
			for await (const chunk of req) {
				size += chunk.length;
				if (size > limit) {
					req.destroy();
					return sendJson(res, 413, { error: kind === "voice" ? "Voice messages are limited to two minutes." : "Files can be up to 25 MB." });
				}
				chunks.push(chunk);
			}
		} catch {
			return sendJson(res, 400, { error: "The upload was interrupted." });
		}
		if (usedBytes() + size > STORAGE_CAP) return sendJson(res, 507, { error: "Upload storage is full. Ask an admin to purge old files." });

		const name = decodeURIComponent(String(req.headers["x-file-name"] || "file")).replace(/[^\w.\- ]/g, "_").slice(0, 120) || "file";
		const id = crypto.randomBytes(8).toString("hex");
		fs.writeFileSync(path.join(uploadsFolder(), id), Buffer.concat(chunks));
		const meta = { id, name, mime, kind, size, owner: session.email, createdAt: Date.now(), messageId: null };
		data().files.push(meta);
		saveDb();
		return sendJson(res, 201, { file: publicFile(meta) });
	}

	function publicFile(f) {
		return { id: f.id, name: f.name, mime: f.mime, kind: f.kind, size: f.size };
	}

	// Attaches uploads the sender owns to a new message. Returns what the message will show.
	function attachFiles(ids, owner, messageId) {
		if (!Array.isArray(ids)) return [];
		const out = [];
		for (const id of ids.slice(0, 4)) {
			const f = data().files.find((x) => x.id === id && x.owner === owner && !x.messageId);
			if (!f) continue;
			f.messageId = messageId;
			out.push(publicFile(f));
		}
		return out;
	}

	// Attaches uploads the sender owns to a direct message. The file is tied to that conversation.
	function claimDmFiles(ids, owner, threadId, messageId) {
		if (!Array.isArray(ids)) return [];
		const out = [];
		for (const id of ids.slice(0, 4)) {
			const f = data().files.find((x) => x.id === id && x.owner === owner && !x.messageId);
			if (!f) continue;
			f.messageId = messageId;
			f.dmThread = threadId;
			out.push(publicFile(f));
		}
		return out;
	}

	// Deletes files from disk and from the file list. Used by direct messages.
	function dropFiles(list) {
		const c = data();
		for (const att of list || []) {
			c.files = c.files.filter((f) => f.id !== att.id);
			try {
				fs.unlinkSync(path.join(dataDir, "uploads", att.id));
			} catch {}
		}
	}

	// Deletes a message's files from disk and from the file list.
	function removeFilesOf(message) {
		const c = data();
		for (const att of message.attachments || []) {
			c.files = c.files.filter((f) => f.id !== att.id);
			try {
				fs.unlinkSync(path.join(dataDir, "uploads", att.id));
			} catch {}
		}
		message.attachments = [];
	}

	function clientKey(req) {
		return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown");
	}

	function searchMessages(q, me, mod) {
		const filters = { from: null, has: null, in: null, before: null, after: null };
		let text = q.replace(/\b(from|has|in|before|after):(\S+)/gi, (_, key, value) => {
			filters[key.toLowerCase()] = value.toLowerCase();
			return "";
		});
		text = text.trim().toLowerCase();
		return data().messages.filter((m) => {
			if (m.deleted || m.hidden) return false;
			if (filters.from && m.author.toLowerCase() !== filters.from.replace(/^@/, "")) return false;
			if (text && !(m.text || "").toLowerCase().includes(text)) return false;
			if (filters.has && !(m.attachments || []).some((a) => filters.has === "file" || a.kind === filters.has)) return false;
			if (filters.in === "reply" && !m.replyTo) return false;
			if (filters.in === "pinned" && !m.pinned) return false;
			if (filters.before && m.createdAt >= Date.parse(filters.before)) return false;
			if (filters.after && m.createdAt <= Date.parse(filters.after)) return false;
			return true;
		}).slice(-100).reverse();
	}

	// Used by direct messages: they share the word filter, the mutes and bans, and live connections.
	function notify(user, payload) {
		for (const c of clients) if (c.user === user) send(c, payload);
	}

	return {
		handle,
		handleUpload,
		wss,
		purge: (by, note) => purge(by, note),
		notify,
		claimDmFiles,
		dropFiles,
		filterText: (text) => filterMessage(text).text,
		mutedUntil: chatMuted,
		isBanned,
		disconnectUser,
	};
}
