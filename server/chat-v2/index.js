// server/chat-v2/index.js
// Chat v2: channels, messages, DMs, friends, files, profiles, moderation.
// Implements the contract in docs/chat-v2-contract.md.
import crypto from "node:crypto";
import { data, newId, dmKey, publicUser, publicFile, publicMessage, renderMarkdown, DEFAULT_CHANNELS } from "./store.js";
import { isMuted, isBanned, filterText, writeAudit, ALLOWED_REACTIONS } from "./moderation.js";
import { MEMBER_MAX, VOICE_MAX, ALLOWED_MIME, kindOf, readRaw } from "./files.js";
import { createRealtime } from "./realtime.js";

const BASE = "/api/v2/chat";
const TEXT_MAX = 2000;
const SEARCH_MAX = 200;

// Weekly purge: Georgia UTC+4, Sunday 03:00.
const PURGE_TZ_OFFSET_MS = 4 * 60 * 60 * 1000;

export function createChatV2(ctx) {
	const { getDb, saveDb, sessionFor, isAdminAccount, isModerator, sendJson, rateLimited, audit } = ctx;
	const { wss, notify, notifyChannel, notifyDm, onlineUsers } = createRealtime({ sessionFor, getDb });

	// ---- helpers ----

	function v2() { return data(getDb); }
	function db() { return getDb(); }

	/** Human-readable role string for a user. */
	function roleOf(name) {
		const u = db().users?.[name];
		if (!u) return "member";
		if (u.role === "admin") return "admin";
		if (isAdminAccount(name)) return "owner";
		if (u.role === "mod") return "moderator";
		return "member";
	}

	/** Build a publicUser with the correct role and online state. */
	function userShape(name) {
		const u = publicUser(db(), name, onlineUsers());
		u.role = roleOf(name);
		return u;
	}

	/** Build a public message, resolving files and user shapes. */
	function msgShape(msg) {
		return publicMessage(msg, v2().files, db(), onlineUsers(), null);
	}

	/**
	 * True if `name` can post in `channel` (checks postMode and mute/ban).
	 * Pass null for channel to skip the channel check (DMs).
	 */
	function canPost(name, channel) {
		if (isBanned(v2(), name)) return false;
		if (isMuted(v2(), name)) return false;
		if (channel && channel.postMode === "admins" && !isAdminAccount(name)) return false;
		return true;
	}

	/** True if `name` is friends with `other`. */
	function areFriends(name, other) {
		return (v2().friends[name] || []).includes(other);
	}

	// ---- channel messages ----

	function getChannelMessages(channelId, before, limit) {
		const lim = Math.min(limit || 50, 50);
		let msgs = v2().messages.filter((m) => m.channelId === channelId);
		if (before) {
			const idx = msgs.findIndex((m) => m.id === before);
			if (idx !== -1) msgs = msgs.slice(0, idx);
		}
		return msgs.slice(-lim);
	}

	function getDmMessages(dmId, before, limit) {
		const lim = Math.min(limit || 50, 50);
		let msgs = v2().dmMessages.filter((m) => m.dmId === dmId);
		if (before) {
			const idx = msgs.findIndex((m) => m.id === before);
			if (idx !== -1) msgs = msgs.slice(0, idx);
		}
		return msgs.slice(-lim);
	}

	// ---- weekly purge ----

	function checkWeeklyPurge() {
		const shifted = new Date(Date.now() + PURGE_TZ_OFFSET_MS);
		if (shifted.getUTCDay() !== 0 || shifted.getUTCHours() !== 3) return;
		const weekId = shifted.toISOString().slice(0, 10);
		const store = v2();
		if (store.lastPurgeWeek === weekId) return;
		store.lastPurgeWeek = weekId;

		const kept = store.messages.filter((m) => m.pinned);
		const removed = store.messages.filter((m) => !m.pinned);

		// Drop files belonging to removed messages.
		const removedIds = new Set(removed.map((m) => m.id));
		store.files = store.files.filter((f) => {
			if (f.messageId && removedIds.has(f.messageId)) return false;
			return true;
		});
		store.messages = kept;

		writeAudit(store, { by: "system", action: "weekly-purge", detail: `${removed.length} messages removed` });
		audit("system", "chat-v2-weekly-purge", `${removed.length} messages removed`);
		saveDb();
		notifyChannel({ type: "purge" });
	}
	setInterval(checkWeeklyPurge, 60 * 1000).unref();

	// ---- file upload (called before JSON body parsing) ----

	async function handleUpload(req, res) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in first." });
		const me = session.email;

		const mime = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
		const kind = kindOf(mime);
		if (!kind) return sendJson(res, 415, { error: "File type not allowed." });

		const isVoice = kind === "voice";
		const isAdmin = isAdminAccount(me);

		// Size limits.
		let sizeLimit;
		if (isAdmin) {
			sizeLimit = isVoice ? VOICE_MAX * 4 : Infinity; // admins unlimited; Infinity signals no cap
		} else {
			sizeLimit = isVoice ? VOICE_MAX : MEMBER_MAX;
		}

		let data;
		try {
			data = await readRaw(req, sizeLimit === Infinity ? MEMBER_MAX * 100 : sizeLimit);
		} catch (err) {
			return sendJson(res, 413, { error: err.message });
		}

		const name = (req.headers["x-file-name"] || "file").slice(0, 200).replace(/[^\w.\-]/g, "_");
		const store = v2();
		const id = newId();
		store.files.push({
			id,
			name,
			mime,
			kind,
			size: data.length,
			data: data.toString("base64"),
			ownerId: me,
			messageId: null,
			dmId: null,
		});
		saveDb();
		return sendJson(res, 201, { file: { id, name, mime, kind, size: data.length } });
	}

	// ---- HTTP router ----

	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith(BASE)) return false;

		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in first." });
		const me = session.email;
		const mod = isModerator(me);
		const admin = isAdminAccount(me);

		// Strip query string for route matching; keep full req.url for URLSearchParams.
		const path = (pathname.slice(BASE.length) || "/").split("?")[0];
		const url = new URL(req.url, "http://x");
		const store = v2();

		// ----- GET /channels -----
		if (req.method === "GET" && path === "/channels") {
			return sendJson(res, 200, { channels: store.channels });
		}

		// ----- POST /channels -----
		if (req.method === "POST" && path === "/channels") {
			if (!admin) return sendJson(res, 403, { error: "Only admins can create channels." });
			const name = typeof body?.name === "string" ? body.name.trim() : "";
			if (!name || name.length > 50) return sendJson(res, 400, { error: "Channel name required (max 50 chars)." });
			if (store.channels.find((c) => c.name === name)) return sendJson(res, 409, { error: "Channel name already in use." });
			const postMode = body?.postMode === "admins" ? "admins" : "all";
			const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 200) : "";
			const ch = { id: newId(), name, topic, postMode };
			store.channels.push(ch);
			writeAudit(store, { by: me, action: "channel-created", target: ch.id, detail: name });
			saveDb();
			return sendJson(res, 201, { channel: ch });
		}

		// ----- GET /channels/:id/messages -----
		const chMsgMatch = path.match(/^\/channels\/([^/]+)\/messages$/);
		if (req.method === "GET" && chMsgMatch) {
			const ch = store.channels.find((c) => c.id === chMsgMatch[1]);
			if (!ch) return sendJson(res, 404, { error: "Channel not found." });
			const before = url.searchParams.get("before") || null;
			const limit = Number(url.searchParams.get("limit")) || 50;
			const msgs = getChannelMessages(ch.id, before, limit).map(msgShape);
			return sendJson(res, 200, { messages: msgs });
		}

		// ----- POST /channels/:id/messages -----
		if (req.method === "POST" && chMsgMatch) {
			const ch = store.channels.find((c) => c.id === chMsgMatch[1]);
			if (!ch) return sendJson(res, 404, { error: "Channel not found." });
			if (!canPost(me, ch)) {
				if (isBanned(store, me)) return sendJson(res, 403, { error: "You are banned from chat." });
				if (isMuted(store, me)) return sendJson(res, 403, { error: "You are muted." });
				return sendJson(res, 403, { error: "You cannot post in this channel." });
			}
			if (rateLimited("chatv2:" + me, 5, 10 * 1000)) return sendJson(res, 429, { error: "Slow down." });
			const rawText = typeof body?.text === "string" ? body.text.trim() : "";
			const hasFiles = Array.isArray(body?.attachments) && body.attachments.length > 0;
			if (!rawText && !hasFiles) return sendJson(res, 400, { error: "Message text or attachment required." });
			if (rawText.length > TEXT_MAX) return sendJson(res, 400, { error: `Message too long (max ${TEXT_MAX} characters).` });

			const { text: filteredText, filtered } = filterText(rawText);
			const html = renderMarkdown(filteredText);

			let replyTo = null;
			if (body?.replyTo) {
				const target = store.messages.find((m) => m.id === body.replyTo && !m.deleted);
				if (target) replyTo = { id: target.id, author: target.author, text: (target.text || "").slice(0, 120) };
			}

			// Attach files (must be owned by sender, not yet claimed).
			const attachments = [];
			if (hasFiles) {
				for (const fid of body.attachments.slice(0, 10)) {
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && !x.messageId);
					if (f) { f.messageId = "pending"; attachments.push(fid); }
				}
			}

			const msg = {
				id: newId(),
				channelId: ch.id,
				author: me,
				text: filteredText,
				html,
				replyTo,
				attachments,
				reactions: {},
				pinned: false,
				editedAt: null,
				createdAt: Date.now(),
				filtered,
				deleted: false,
			};
			store.messages.push(msg);
			// Claim files.
			for (const fid of attachments) {
				const f = store.files.find((x) => x.id === fid);
				if (f) f.messageId = msg.id;
			}
			saveDb();
			const pub = msgShape(msg);
			notifyChannel({ type: "message", message: pub });
			return sendJson(res, 201, { message: pub });
		}

		// ----- PUT /messages/:id -----
		const msgIdMatch = path.match(/^\/messages\/([^/]+)$/);
		if (req.method === "PUT" && msgIdMatch) {
			const msg = store.messages.find((m) => m.id === msgIdMatch[1]) ||
			            store.dmMessages.find((m) => m.id === msgIdMatch[1]);
			if (!msg || msg.deleted) return sendJson(res, 404, { error: "Message not found." });
			if (msg.author !== me) return sendJson(res, 403, { error: "Only the author can edit this message." });
			const rawText = typeof body?.text === "string" ? body.text.trim() : "";
			if (!rawText || rawText.length > TEXT_MAX) return sendJson(res, 400, { error: `Message must be 1–${TEXT_MAX} characters.` });
			const { text: filteredText, filtered } = filterText(rawText);
			msg.text = filteredText;
			msg.html = renderMarkdown(filteredText);
			msg.editedAt = Date.now();
			msg.filtered = filtered;
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "edit", message: pub });
			else if (msg.dmId) {
				const dm = store.dms[msg.dmId];
				if (dm) notifyDm({ type: "edit", message: pub }, dm.members[0], dm.members[1]);
			}
			return sendJson(res, 200, { message: pub });
		}

		// ----- DELETE /messages/:id -----
		if (req.method === "DELETE" && msgIdMatch) {
			const isInChannel = store.messages.findIndex((m) => m.id === msgIdMatch[1]);
			const isInDm = store.dmMessages.findIndex((m) => m.id === msgIdMatch[1]);
			const msgArr = isInChannel !== -1 ? store.messages : (isInDm !== -1 ? store.dmMessages : null);
			const idx = isInChannel !== -1 ? isInChannel : isInDm;
			if (!msgArr || idx === -1) return sendJson(res, 404, { error: "Message not found." });
			const msg = msgArr[idx];
			if (msg.deleted) return sendJson(res, 404, { error: "Message not found." });
			if (msg.author !== me && !mod) return sendJson(res, 403, { error: "Not allowed." });
			msg.deleted = true;
			msg.deletedBy = me;
			// Release files.
			for (const fid of msg.attachments || []) {
				const f = store.files.find((x) => x.id === fid);
				if (f) store.files.splice(store.files.indexOf(f), 1);
			}
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "delete", message: pub });
			else if (msg.dmId) {
				const dm = store.dms[msg.dmId];
				if (dm) notifyDm({ type: "delete", message: pub }, dm.members[0], dm.members[1]);
			}
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /messages/:id/reactions -----
		const reactionMatch = path.match(/^\/messages\/([^/]+)\/reactions$/);
		if (req.method === "POST" && reactionMatch) {
			const msg = store.messages.find((m) => m.id === reactionMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === reactionMatch[1] && !m.deleted);
			if (!msg) return sendJson(res, 404, { error: "Message not found." });
			const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";
			if (!ALLOWED_REACTIONS.has(emoji)) return sendJson(res, 400, { error: "Emoji not allowed." });
			msg.reactions ||= {};
			msg.reactions[emoji] ||= [];
			if (!msg.reactions[emoji].includes(me)) msg.reactions[emoji].push(me);
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "reaction", message: pub });
			return sendJson(res, 200, { message: pub });
		}

		// ----- DELETE /messages/:id/reactions/:emoji -----
		const reactionDelMatch = path.match(/^\/messages\/([^/]+)\/reactions\/(.+)$/);
		if (req.method === "DELETE" && reactionDelMatch) {
			const msg = store.messages.find((m) => m.id === reactionDelMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === reactionDelMatch[1] && !m.deleted);
			if (!msg) return sendJson(res, 404, { error: "Message not found." });
			const emoji = decodeURIComponent(reactionDelMatch[2]);
			if (msg.reactions?.[emoji]) {
				msg.reactions[emoji] = msg.reactions[emoji].filter((u) => u !== me);
				if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
			}
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "reaction", message: pub });
			return sendJson(res, 200, { message: pub });
		}

		// ----- POST /messages/:id/pin -----
		const pinMatch = path.match(/^\/messages\/([^/]+)\/pin$/);
		if (req.method === "POST" && pinMatch) {
			const msg = store.messages.find((m) => m.id === pinMatch[1] && !m.deleted);
			if (!msg) return sendJson(res, 404, { error: "Message not found." });
			if (msg.author !== me && !mod) return sendJson(res, 403, { error: "Not allowed." });
			msg.pinned = true;
			saveDb();
			notifyChannel({ type: "pin", message: msgShape(msg) });
			return sendJson(res, 200, { ok: true });
		}

		// ----- DELETE /messages/:id/pin -----
		if (req.method === "DELETE" && pinMatch) {
			const msg = store.messages.find((m) => m.id === pinMatch[1] && !m.deleted);
			if (!msg) return sendJson(res, 404, { error: "Message not found." });
			if (msg.author !== me && !mod) return sendJson(res, 403, { error: "Not allowed." });
			msg.pinned = false;
			saveDb();
			notifyChannel({ type: "pin", message: msgShape(msg) });
			return sendJson(res, 200, { ok: true });
		}

		// ----- GET /search -----
		if (req.method === "GET" && path === "/search") {
			const q = url.searchParams.get("q") || "";
			if (q.length > SEARCH_MAX) return sendJson(res, 400, { error: "Query too long (max 200 chars)." });
			if (!q.trim()) return sendJson(res, 200, { results: [] });
			const ql = q.toLowerCase();
			const channelIds = new Set(store.channels.map((c) => c.id));
			// Channel messages the caller can read (all public channels).
			const chResults = store.messages
				.filter((m) => !m.deleted && m.channelId && channelIds.has(m.channelId) && m.text.toLowerCase().includes(ql))
				.slice(-50)
				.map(msgShape);
			// DM messages the caller participates in.
			const dmResults = store.dmMessages
				.filter((m) => !m.deleted && m.text.toLowerCase().includes(ql) && (() => {
					const dm = store.dms[m.dmId];
					return dm && dm.members.includes(me);
				})())
				.slice(-50)
				.map(msgShape);
			const channelId = url.searchParams.get("channel");
			const results = [...chResults, ...dmResults]
				.filter((m) => !channelId || m.channelId === channelId)
				.slice(0, 50);
			return sendJson(res, 200, { results });
		}

		// ----- GET /friends -----
		if (req.method === "GET" && path === "/friends") {
			const myFriends = (store.friends[me] || []).map((id) => userShape(id));
			const incoming = store.friendRequests
				.filter((r) => r.to === me)
				.map((r) => ({ id: r.id, from: userShape(r.from), createdAt: r.createdAt }));
			const outgoing = store.friendRequests
				.filter((r) => r.from === me)
				.map((r) => ({ id: r.id, to: userShape(r.to), createdAt: r.createdAt }));
			return sendJson(res, 200, { friends: myFriends, requests: { incoming, outgoing } });
		}

		// ----- POST /friends/requests -----
		if (req.method === "POST" && path === "/friends/requests") {
			const targetId = typeof body?.userId === "string" ? body.userId.trim() : "";
			if (!targetId || targetId === me) return sendJson(res, 400, { error: "Invalid user." });
			if (!db().users?.[targetId]) return sendJson(res, 404, { error: "User not found." });
			if (areFriends(me, targetId)) return sendJson(res, 409, { error: "Already friends." });
			if (store.friendRequests.find((r) => r.from === me && r.to === targetId)) {
				return sendJson(res, 409, { error: "Request already sent." });
			}
			const req2 = { id: newId(), from: me, to: targetId, createdAt: Date.now() };
			store.friendRequests.push(req2);
			saveDb();
			return sendJson(res, 201, { request: { id: req2.id, to: userShape(targetId), createdAt: req2.createdAt } });
		}

		// ----- POST /friends/requests/:id/accept -----
		const frAcceptMatch = path.match(/^\/friends\/requests\/([^/]+)\/(accept|decline)$/);
		if (req.method === "POST" && frAcceptMatch) {
			const reqObj = store.friendRequests.find((r) => r.id === frAcceptMatch[1] && r.to === me);
			if (!reqObj) return sendJson(res, 404, { error: "Request not found." });
			store.friendRequests = store.friendRequests.filter((r) => r.id !== frAcceptMatch[1]);
			if (frAcceptMatch[2] === "accept") {
				store.friends[me] = [...new Set([...(store.friends[me] || []), reqObj.from])];
				store.friends[reqObj.from] = [...new Set([...(store.friends[reqObj.from] || []), me])];
			}
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- DELETE /friends/:userId -----
		const unfriendMatch = path.match(/^\/friends\/([^/]+)$/);
		if (req.method === "DELETE" && unfriendMatch) {
			const other = unfriendMatch[1];
			store.friends[me] = (store.friends[me] || []).filter((u) => u !== other);
			store.friends[other] = (store.friends[other] || []).filter((u) => u !== me);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- GET /dms -----
		if (req.method === "GET" && path === "/dms") {
			const myDms = Object.values(store.dms)
				.filter((d) => d.members.includes(me))
				.map((d) => {
					const other = d.members.find((x) => x !== me);
					const rr = store.readReceipts[d.id] || {};
					const lastReadAt = rr[me] || 0;
					const unread = d.lastMessageAt > lastReadAt;
					return { id: d.id, with: userShape(other), lastMessageAt: d.lastMessageAt, unread };
				})
				.sort((a, b) => b.lastMessageAt - a.lastMessageAt);
			return sendJson(res, 200, { dms: myDms });
		}

		// ----- GET /dms/:userId/messages -----
		const dmMsgMatch = path.match(/^\/dms\/([^/]+)\/messages$/);
		if (req.method === "GET" && dmMsgMatch) {
			const other = dmMsgMatch[1];
			if (!areFriends(me, other)) return sendJson(res, 403, { error: "Not friends." });
			const key = dmKey(me, other);
			const before = url.searchParams.get("before") || null;
			const limit = Number(url.searchParams.get("limit")) || 50;
			const msgs = getDmMessages(key, before, limit).map(msgShape);
			return sendJson(res, 200, { messages: msgs });
		}

		// ----- POST /dms/:userId/messages -----
		if (req.method === "POST" && dmMsgMatch) {
			const other = dmMsgMatch[1];
			if (!areFriends(me, other)) return sendJson(res, 403, { error: "Not friends." });
			if (!canPost(me, null)) {
				if (isBanned(store, me)) return sendJson(res, 403, { error: "You are banned from chat." });
				return sendJson(res, 403, { error: "You are muted." });
			}
			if (rateLimited("chatv2dm:" + me, 5, 10 * 1000)) return sendJson(res, 429, { error: "Slow down." });
			const rawText = typeof body?.text === "string" ? body.text.trim() : "";
			const hasFiles = Array.isArray(body?.attachments) && body.attachments.length > 0;
			if (!rawText && !hasFiles) return sendJson(res, 400, { error: "Message text or attachment required." });
			if (rawText.length > TEXT_MAX) return sendJson(res, 400, { error: `Message too long (max ${TEXT_MAX} characters).` });

			const { text: filteredText, filtered } = filterText(rawText);
			const html = renderMarkdown(filteredText);
			const key = dmKey(me, other);

			// Ensure DM thread exists.
			if (!store.dms[key]) {
				store.dms[key] = { id: key, members: [me, other], createdAt: Date.now(), lastMessageAt: Date.now() };
			}

			let replyTo = null;
			if (body?.replyTo) {
				const target = store.dmMessages.find((m) => m.id === body.replyTo && m.dmId === key && !m.deleted);
				if (target) replyTo = { id: target.id, author: target.author, text: (target.text || "").slice(0, 120) };
			}

			const attachments = [];
			if (hasFiles) {
				for (const fid of body.attachments.slice(0, 10)) {
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && !x.messageId);
					if (f) { f.dmId = key; f.messageId = "pending"; attachments.push(fid); }
				}
			}

			const msg = {
				id: newId(),
				dmId: key,
				author: me,
				text: filteredText,
				html,
				replyTo,
				attachments,
				reactions: {},
				pinned: false,
				editedAt: null,
				createdAt: Date.now(),
				filtered,
				deleted: false,
			};
			store.dmMessages.push(msg);
			store.dms[key].lastMessageAt = msg.createdAt;
			for (const fid of attachments) {
				const f = store.files.find((x) => x.id === fid);
				if (f) f.messageId = msg.id;
			}
			saveDb();
			const pub = msgShape(msg);
			notifyDm({ type: "message", message: pub }, me, other);
			return sendJson(res, 201, { message: pub });
		}

		// ----- POST /dms/:userId/read -----
		const dmReadMatch = path.match(/^\/dms\/([^/]+)\/read$/);
		if (req.method === "POST" && dmReadMatch) {
			const other = dmReadMatch[1];
			const key = dmKey(me, other);
			if (!store.dms[key]) return sendJson(res, 404, { error: "DM not found." });
			store.readReceipts[key] ||= {};
			store.readReceipts[key][me] = Date.now();
			// Find last message id.
			const msgs = store.dmMessages.filter((m) => m.dmId === key && !m.deleted);
			const lastId = msgs.length ? msgs[msgs.length - 1].id : null;
			saveDb();
			notifyDm({ type: "read", dmId: key, userId: me, messageId: lastId }, me, other);
			return sendJson(res, 200, { ok: true });
		}

		// ----- GET /files/:id -----
		const fileMatch = path.match(/^\/files\/([^/]+)$/);
		if (req.method === "GET" && fileMatch) {
			const f = store.files.find((x) => x.id === fileMatch[1]);
			if (!f) return sendJson(res, 404, { error: "File not found." });

			// Access check: file must be attached to a message/DM the caller can see,
			// OR be in use as a profile avatar (accessible to any authenticated user).
			if (f.ownerId !== me && !mod) {
				const isAvatar = Object.values(db().users || {}).some((u) => u.chatV2AvatarFileId === f.id);
				if (!isAvatar) {
					// Check channel message access (all authenticated users can see public channels).
					const channelMsg = f.messageId ? store.messages.find((m) => m.id === f.messageId) : null;
					const dmMsg = f.messageId ? store.dmMessages.find((m) => m.id === f.messageId) : null;
					if (!channelMsg && !dmMsg && !f.messageId) {
						// File not yet attached — only owner can access.
						return sendJson(res, 403, { error: "Access denied." });
					}
					if (dmMsg) {
						const dm = store.dms[dmMsg.dmId];
						if (!dm || !dm.members.includes(me)) return sendJson(res, 403, { error: "Access denied." });
					}
					if (!channelMsg && !dmMsg && f.messageId) return sendJson(res, 403, { error: "Access denied." });
				}
			}

			const buf = Buffer.from(f.data, "base64");
			res.writeHead(200, {
				"Content-Type": f.mime,
				"Content-Length": buf.length,
				"Content-Disposition": `inline; filename="${f.name.replace(/"/g, "")}"`,
				"X-Content-Type-Options": "nosniff",
				"Cache-Control": "private, max-age=3600",
			});
			return res.end(buf);
		}

		// ----- GET /users/:id -----
		const userMatch = path.match(/^\/users\/([^/]+)$/);
		if (req.method === "GET" && userMatch) {
			const target = userMatch[1];
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			return sendJson(res, 200, { user: userShape(target) });
		}

		// ----- GET /me/profile and /users/me: the signed-in user, with role -----
		if (req.method === "GET" && (path === "/me/profile" || path === "/users/me")) {
			if (!db().users?.[me]) return sendJson(res, 404, { error: "User not found." });
			return sendJson(res, 200, { user: userShape(me) });
		}

		// ----- PUT /me/profile -----
		if (req.method === "PUT" && path === "/me/profile") {
			const user = db().users?.[me];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			if (typeof body?.displayName === "string") {
				const v = body.displayName.trim();
				if (v.length > 32) return sendJson(res, 400, { error: "displayName max 32 characters." });
				user.chatV2DisplayName = v;
			}
			if (typeof body?.status === "string") {
				const v = body.status.trim();
				if (v.length > 80) return sendJson(res, 400, { error: "status max 80 characters." });
				user.chatV2Status = v;
			}
			if (typeof body?.pronouns === "string") {
				const v = body.pronouns.trim();
				if (v.length > 20) return sendJson(res, 400, { error: "pronouns max 20 characters." });
				user.chatV2Pronouns = v;
			}
			if (body?.avatarFileId !== undefined) {
				const fid = body.avatarFileId;
				if (fid === null) {
					user.chatV2AvatarFileId = null;
				} else {
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && x.kind === "image");
					if (!f) return sendJson(res, 404, { error: "Image file not found." });
					user.chatV2AvatarFileId = fid;
				}
			}
			saveDb();
			return sendJson(res, 200, { user: userShape(me) });
		}

		// ----- POST /messages/:id/report -----
		const reportMatch = path.match(/^\/messages\/([^/]+)\/report$/);
		if (req.method === "POST" && reportMatch) {
			const msg = store.messages.find((m) => m.id === reportMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === reportMatch[1] && !m.deleted);
			if (!msg) return sendJson(res, 404, { error: "Message not found." });
			const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
			if (!reason) return sendJson(res, 400, { error: "Provide a reason." });
			const report = { id: newId(), messageId: msg.id, reporter: me, reason, createdAt: Date.now(), status: "open" };
			store.reports.push(report);
			saveDb();
			return sendJson(res, 201, { report: { id: report.id } });
		}

		// ----- GET /mod/reports -----
		if (req.method === "GET" && path === "/mod/reports") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const reports = store.reports
				.filter((r) => r.status === "open")
				.map((r) => ({
					...r,
					message: msgShape(
						store.messages.find((m) => m.id === r.messageId) ||
						store.dmMessages.find((m) => m.id === r.messageId)
					),
				}));
			return sendJson(res, 200, { reports });
		}

		// ----- POST /mod/reports/:id/resolve -----
		const modReportMatch = path.match(/^\/mod\/reports\/([^/]+)\/resolve$/);
		if (req.method === "POST" && modReportMatch) {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const report = store.reports.find((r) => r.id === modReportMatch[1]);
			if (!report) return sendJson(res, 404, { error: "Report not found." });
			const action = body?.action;
			if (!["dismiss", "delete", "mute"].includes(action)) return sendJson(res, 400, { error: "action must be dismiss, delete, or mute." });
			report.status = "resolved";
			report.resolvedBy = me;
			report.resolvedAt = Date.now();
			report.resolution = action;
			if (action === "delete") {
				const msg = store.messages.find((m) => m.id === report.messageId) ||
				            store.dmMessages.find((m) => m.id === report.messageId);
				if (msg) { msg.deleted = true; msg.deletedBy = me; }
			}
			if (action === "mute") {
				const msg = store.messages.find((m) => m.id === report.messageId) ||
				            store.dmMessages.find((m) => m.id === report.messageId);
				if (msg) {
					const minutes = Number(body?.minutes) || 30;
					store.mutes[msg.author] = { until: Date.now() + minutes * 60 * 1000 };
					writeAudit(store, { by: me, action: "mute", target: msg.author, detail: `${minutes} min via report ${report.id}` });
				}
			}
			writeAudit(store, { by: me, action: `report-${action}`, target: report.messageId });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /mod/users/:id/mute -----
		const muteMatch = path.match(/^\/mod\/users\/([^/]+)\/mute$/);
		if (req.method === "POST" && muteMatch) {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const target = muteMatch[1];
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			const minutes = Number(body?.minutes);
			if (!Number.isFinite(minutes) || minutes <= 0) return sendJson(res, 400, { error: "minutes required (positive number)." });
			store.mutes[target] = { until: Date.now() + minutes * 60 * 1000 };
			writeAudit(store, { by: me, action: "mute", target, detail: `${minutes} min` });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /mod/users/:id/ban -----
		const banMatch = path.match(/^\/mod\/users\/([^/]+)\/ban$/);
		if (req.method === "POST" && banMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const target = banMatch[1];
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			const minutes = body?.minutes;
			const until = minutes === null || minutes === undefined
				? null
				: Date.now() + Number(minutes) * 60 * 1000;
			store.bans[target] = { until };
			writeAudit(store, { by: me, action: "ban", target, detail: until === null ? "permanent" : `${minutes} min` });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- GET /admin/audit -----
		if (req.method === "GET" && path === "/admin/audit") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			return sendJson(res, 200, { entries: store.auditLog.slice(0, 200) });
		}

		return false;
	}

	return { handle, wss, handleUpload };
}
