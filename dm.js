// Direct messages between two accounts. Same rules and moderation as the global chat:
// the word filter applies, mutes and bans apply, five reports hide a message until a moderator
// reviews it, and moderators can delete a reported message or dismiss the report.
// Moderators can only see a direct message that has been reported.
import crypto from "node:crypto";

const TEXT_MAX = 2000;
const REPORTS_TO_HIDE = 5;
const MESSAGE_LIMIT = 300;

export function createDm(ctx) {
	const { getDb, saveDb, sessionFor, isModerator, accessOf, rateLimited, sendJson, notify, filterText, mutedUntil, isBanned, audit, claimDmFiles, dropFiles } = ctx;

	function data() {
		const db = getDb();
		db.dm ||= { threads: {}, messages: [], reports: [] };
		return db.dm;
	}

	const newId = (bytes = 6) => crypto.randomBytes(bytes).toString("hex");

	// What a viewer is allowed to see of a direct message.
	function publicMessage(m, viewer, mod) {
		if (m.deleted) {
			return { id: m.id, thread: m.thread, deleted: true, deletedBy: m.deletedBy, author: m.author, createdAt: m.createdAt, editedAt: null, replyTo: null, reactions: {}, attachments: [] };
		}
		if (m.hidden && !mod) {
			return { id: m.id, thread: m.thread, hidden: true, author: m.author, createdAt: m.createdAt, editedAt: null, replyTo: null, reactions: {}, attachments: [] };
		}
		return {
			id: m.id,
			thread: m.thread,
			author: m.author,
			text: m.text,
			createdAt: m.createdAt,
			editedAt: m.editedAt,
			replyTo: m.replyTo,
			reactions: m.reactions || {},
			attachments: m.attachments || [],
			hidden: !!m.hidden,
			mine: viewer === m.author,
		};
	}

	function threadWith(me, other) {
		const members = [me, other].sort();
		return Object.values(data().threads).find((t) => t.members[0] === members[0] && t.members[1] === members[1]);
	}

	// Returns the thread if the viewer is one of its two people.
	function memberThread(id, me) {
		const thread = data().threads[id];
		return thread && thread.members.includes(me) ? thread : null;
	}

	// Used by chat.js to decide whether a direct-message file can be read.
	function isMember(threadId, user) {
		const thread = data().threads[threadId];
		return !!thread && thread.members.includes(user);
	}

	// A conversation has unread messages for someone if the last message came from the other person
	// after they last opened it.
	function isUnread(thread, me) {
		return !!thread.lastMessageBy && thread.lastMessageBy !== me && (thread.lastMessageAt || 0) > ((thread.readAt || {})[me] || 0);
	}

	// True when either account has blocked the other. Blocks are stored on each account as a list of usernames.
	function blockedEither(a, b) {
		const users = getDb().users;
		return !!(users[a]?.blocked?.includes(b) || users[b]?.blocked?.includes(a));
	}

	function notifyBoth(thread, payload) {
		for (const who of thread.members) notify(who, payload);
	}

	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith("/api/dm")) return false;
		const session = sessionFor(req);
		const me = session ? session.email : null;
		if (!me) return sendJson(res, 401, { error: "Sign in to use direct messages." });
		const mod = isModerator(me);

		// Block or unblock another account. Blocked accounts cannot start or continue a conversation with you.
		if (req.method === "POST" && pathname === "/api/dm/block") {
			const other = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
			if (!other || other === me || !getDb().users[other]) return sendJson(res, 400, { error: "No such account." });
			const user = getDb().users[me];
			user.blocked ||= [];
			if (body?.blocked) {
				if (!user.blocked.includes(other)) user.blocked.push(other);
			} else {
				user.blocked = user.blocked.filter((x) => x !== other);
			}
			saveDb();
			return sendJson(res, 200, { ok: true, blocked: !!body?.blocked });
		}
		const d = data();

		// Your conversations, newest first.
		if (req.method === "GET" && pathname === "/api/dm") {
			const threads = Object.values(d.threads)
				.filter((t) => t.members.includes(me))
				.sort((a, b) => (b.lastMessageAt || b.createdAt) - (a.lastMessageAt || a.createdAt))
				.map((t) => ({ id: t.id, with: t.members.find((x) => x !== me), lastMessageAt: t.lastMessageAt || t.createdAt, unread: isUnread(t, me), blocked: blockedEither(me, t.members.find((x) => x !== me)) }));
			return sendJson(res, 200, { threads });
		}

		// Start (or open) a conversation with another approved account.
		if (req.method === "POST" && pathname === "/api/dm") {
			const other = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
			if (!other || other === me) return sendJson(res, 400, { error: "Choose another account to message." });
			if (!getDb().users[other]) return sendJson(res, 404, { error: "No account has that username." });
			if (blockedEither(me, other)) return sendJson(res, 403, { error: "You can’t message this account." });
			if (accessOf(other) === "pending") return sendJson(res, 403, { error: "That account is waiting for approval." });
			let thread = threadWith(me, other);
			if (!thread) {
				thread = { id: newId(6), members: [me, other].sort(), createdAt: Date.now(), lastMessageAt: 0, lastMessageBy: null, readAt: {} };
				d.threads[thread.id] = thread;
				saveDb();
			}
			return sendJson(res, 200, { thread: { id: thread.id, with: other } });
		}

		// One conversation's messages.
		const threadMatch = pathname.match(/^\/api\/dm\/([a-f0-9]{12})$/);
		if (threadMatch && req.method === "GET") {
			const thread = memberThread(threadMatch[1], me);
			if (!thread) return sendJson(res, 404, { error: "That conversation was not found." });
			const messages = d.messages
				.filter((m) => m.thread === thread.id)
				.slice(-MESSAGE_LIMIT)
				.map((m) => publicMessage(m, me, mod));
			// Opening a conversation marks it as read for this account.
			thread.readAt ||= {};
			if (isUnread(thread, me)) {
				thread.readAt[me] = Date.now();
				saveDb();
			}
			const other = thread.members.find((x) => x !== me);
			return sendJson(res, 200, { thread: { id: thread.id, with: other, blocked: !!getDb().users[me]?.blocked?.includes(other), blockedBy: !!getDb().users[other]?.blocked?.includes(me) }, messages, me, isMod: mod });
		}

		// Send a message.
		if (threadMatch && req.method === "POST") {
			const thread = memberThread(threadMatch[1], me);
			if (!thread) return sendJson(res, 404, { error: "That conversation was not found." });
			if (isBanned(me)) return sendJson(res, 403, { error: "You are banned from messages." });
			if (blockedEither(me, thread.members.find((x) => x !== me))) return sendJson(res, 403, { error: "You can’t message this account." });
			const until = mutedUntil(me);
			if (until) return sendJson(res, 403, { error: "You are muted until " + new Date(until).toLocaleTimeString() + "." });
			if (rateLimited("dm:" + me, 5, 10 * 1000)) return sendJson(res, 429, { error: "You are sending messages too quickly." });
			const raw = typeof body?.text === "string" ? body.text.trim() : "";
			const hasFiles = Array.isArray(body?.attachments) && body.attachments.length > 0;
			if ((raw.length < 1 && !hasFiles) || raw.length > TEXT_MAX) return sendJson(res, 400, { error: `Messages must be 1 to ${TEXT_MAX} characters, or include a file.` });

			let replyTo = null;
			if (body?.replyTo) {
				const target = d.messages.find((m) => m.id === body.replyTo && m.thread === thread.id && !m.deleted);
				if (target) replyTo = { id: target.id, author: target.author, text: (target.text || "").slice(0, 120) };
			}
			const now = Date.now();
			const id = newId(6);
			const attachments = claimDmFiles(body?.attachments, me, thread.id, id);
			const message = { id, thread: thread.id, author: me, text: raw ? filterText(raw) : "", createdAt: now, editedAt: null, replyTo, reactions: {}, attachments, deleted: false, hidden: false };
			d.messages.push(message);
			thread.lastMessageAt = now;
			thread.lastMessageBy = me;
			thread.readAt ||= {};
			thread.readAt[me] = now;
			saveDb();
			notifyBoth(thread, { type: "dm", threadId: thread.id, message: publicMessage(message, null, false) });
			return sendJson(res, 201, { message: publicMessage(message, me, false) });
		}

		// Edit, delete, react and report a message.
		const msgMatch = pathname.match(/^\/api\/dm\/message\/([a-f0-9]{12})(\/react|\/report)?$/);
		if (msgMatch) {
			const message = d.messages.find((m) => m.id === msgMatch[1]);
			if (!message) return sendJson(res, 404, { error: "That message no longer exists." });
			const thread = memberThread(message.thread, me);
			if (!thread) return sendJson(res, 404, { error: "That message no longer exists." });
			const action = msgMatch[2];

			if (!action && req.method === "PUT") {
				if (isBanned(me)) return sendJson(res, 403, { error: "You are banned from chat." });
				if (mutedUntil(me)) return sendJson(res, 403, { error: "You are muted." });
				if (message.author !== me) return sendJson(res, 403, { error: "You can only edit your own messages." });
				if (message.deleted) return sendJson(res, 400, { error: "This message was deleted." });
				const raw = typeof body?.text === "string" ? body.text.trim() : "";
				if (raw.length < 1 || raw.length > TEXT_MAX) return sendJson(res, 400, { error: `Messages must be 1 to ${TEXT_MAX} characters.` });
				message.text = filterText(raw);
				message.editedAt = Date.now();
				saveDb();
				notifyBoth(thread, { type: "dm-edit", threadId: thread.id, message: publicMessage(message, null, false) });
				return sendJson(res, 200, { message: publicMessage(message, me, mod) });
			}

			if (!action && req.method === "DELETE") {
				if (message.author !== me) return sendJson(res, 403, { error: "You can only delete your own messages. Moderators act on reports." });
				message.deleted = true;
				message.deletedBy = "author";
				message.text = "";
				dropFiles(message.attachments);
				message.attachments = [];
				saveDb();
				notifyBoth(thread, { type: "dm-delete", threadId: thread.id, id: message.id, deletedBy: "author" });
				return sendJson(res, 200, { ok: true });
			}

			if (action === "/react" && req.method === "POST") {
				if (isBanned(me)) return sendJson(res, 403, { error: "You are banned from chat." });
				if (mutedUntil(me)) return sendJson(res, 403, { error: "You are muted." });
				const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";
				if (!emoji || emoji.length > 16) return sendJson(res, 400, { error: "Choose an emoji." });
				if (message.deleted) return sendJson(res, 400, { error: "This message was deleted." });
				const list = (message.reactions[emoji] ||= []);
				const i = list.indexOf(me);
				if (i === -1) list.push(me);
				else list.splice(i, 1);
				if (list.length === 0) delete message.reactions[emoji];
				saveDb();
				notifyBoth(thread, { type: "dm-reactions", threadId: thread.id, id: message.id, reactions: message.reactions });
				return sendJson(res, 200, { reactions: message.reactions });
			}

			if (action === "/report" && req.method === "POST") {
				if (message.author === me) return sendJson(res, 400, { error: "You cannot report your own message." });
				if (rateLimited("dm-report:" + me, 10, 60 * 60 * 1000)) return sendJson(res, 429, { error: "You have sent many reports. Try again later." });
				const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
				if (!reason) return sendJson(res, 400, { error: "Give a short reason." });
				if (d.reports.some((r) => r.messageId === message.id && r.reporter === me && r.status === "open")) {
					return sendJson(res, 200, { ok: true, already: true });
				}
				d.reports.push({ id: newId(4), messageId: message.id, thread: thread.id, reporter: me, reason, createdAt: Date.now(), status: "open" });
				saveDb();
				return sendJson(res, 201, { ok: true });
			}
		}

		// Search your conversations. Same filters as the chat: from:name, has:image|video|voice|file, before:YYYY-MM-DD, after:YYYY-MM-DD.
		if (req.method === "GET" && pathname === "/api/dm/search") {
			const q = (new URL(req.url, "http://x").searchParams.get("q") || "").trim().slice(0, 200);
			const filters = { from: null, has: null, before: null, after: null };
			const words = [];
			for (const token of q.split(/\s+/).filter(Boolean)) {
				const m = token.match(/^(from|has|before|after):(.+)$/i);
				if (m) filters[m[1].toLowerCase()] = m[2].toLowerCase();
				else words.push(token.toLowerCase());
			}
			const text = words.join(" ");
			const day = (value) => {
				const t = Date.parse(value + "T00:00:00Z");
				return Number.isNaN(t) ? null : t;
			};
			const before = filters.before ? day(filters.before) : null;
			const after = filters.after ? day(filters.after) : null;
			const results = d.messages
				.filter((m) => {
					const thread = d.threads[m.thread];
					if (!thread || !thread.members.includes(me) || m.deleted) return false;
					if (filters.from && m.author.toLowerCase() !== filters.from) return false;
					if (filters.has) {
						const kinds = (m.attachments || []).map((a) => (a.kind === "document" ? "file" : a.kind));
						if (!kinds.includes(filters.has)) return false;
					}
					if (before && m.createdAt >= before + 86400000) return false;
					if (after && m.createdAt < after) return false;
					if (text && !(m.text || "").toLowerCase().includes(text)) return false;
					return true;
				})
				.sort((a, b) => b.createdAt - a.createdAt)
				.slice(0, 50)
				.map((m) => publicMessage(m, me, mod));
			return sendJson(res, 200, { results });
		}

		// Moderators: reported direct messages.
		if (req.method === "GET" && pathname === "/api/dm/reports") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const reports = d.reports
				.filter((r) => r.status === "open")
				.map((r) => {
					const m = d.messages.find((x) => x.id === r.messageId);
					return { ...r, message: m ? { id: m.id, author: m.author, text: m.text, deleted: !!m.deleted } : null };
				})
				.sort((a, b) => b.createdAt - a.createdAt);
			return sendJson(res, 200, { reports });
		}

		const resolveMatch = pathname.match(/^\/api\/dm\/reports\/([a-f0-9]{8})\/(dismiss|delete)$/);
		if (resolveMatch && req.method === "POST") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const report = d.reports.find((r) => r.id === resolveMatch[1]);
			if (!report) return sendJson(res, 404, { error: "No such report." });
			const message = d.messages.find((m) => m.id === report.messageId);
			const status = resolveMatch[2] === "delete" ? "actioned" : "dismissed";
			for (const r of d.reports) if (r.messageId === report.messageId && r.status === "open") r.status = status;
			if (message) {
				if (resolveMatch[2] === "delete") {
					message.deleted = true;
					message.deletedBy = "moderator";
					message.text = "";
					message.hidden = false;
					dropFiles(message.attachments);
					message.attachments = [];
					const thread = d.threads[message.thread];
					if (thread) notifyBoth(thread, { type: "dm-delete", threadId: thread.id, id: message.id, deletedBy: "moderator" });
				} else {
					message.hidden = false;
					const thread = d.threads[message.thread];
					if (thread) notifyBoth(thread, { type: "dm-unhide", threadId: thread.id, id: message.id });
				}
			}
			audit(me, "dm-report-" + resolveMatch[2], report.messageId);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		return sendJson(res, 404, { error: "Not found." });
	}

	return { handle, isMember };
}
