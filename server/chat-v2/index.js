// server/chat-v2/index.js
// Chat v2: channels, messages, DMs, friends, files, profiles, moderation.
// Implements the contract in docs/chat-v2-contract.md.
import crypto from "node:crypto";
import dns from "node:dns/promises";
import { data, newId, dmKey, publicUser, publicFile, publicMessage, renderMarkdown, DEFAULT_CHANNELS } from "./store.js";
import { isMuted, isBanned, filterText, writeAudit, ALLOWED_REACTIONS, checkSpamAndAbuse } from "./moderation.js";
import { setCustomFilterConfig } from "../../chat-filter.js";
import { MEMBER_MAX, VOICE_MAX, ALLOWED_MIME, kindOf, readRaw } from "./files.js";
import { createRealtime } from "./realtime.js";
import { discordTimestamp } from "../../lib/webhooks.js";

const BASE = "/api/v2/chat";
const TEXT_MAX = 2000;
const SEARCH_MAX = 200;
const STATUS_PRESETS = new Set(["online", "in_class", "studying", "dnd"]);

// Weekly purge: Georgia UTC+4, Sunday 03:00.
const PURGE_TZ_OFFSET_MS = 4 * 60 * 60 * 1000;
const EMBED_MAX_BYTES = 128 * 1024;
const EMBED_TIMEOUT_MS = 2500;

function isBlockedIp(ip) {
	if (!ip || typeof ip !== "string") return true;
	const lower = ip.toLowerCase();
	if (lower.startsWith("::ffff:")) return isBlockedIp(lower.slice(7));
	// IPv4
	const m = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
	if (m) {
		const [a, b] = [Number(m[1]), Number(m[2])];
		if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
		if (a === 169 && b === 254) return true;
		if (a === 172 && b >= 16 && b <= 31) return true;
		if (a === 192 && b === 168) return true;
		if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
		return false;
	}
	// IPv6
	if (lower === "::" || lower === "::1") return true;
	if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
	return false;
}

function decodeHtmlEntities(str) {
	return String(str || "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&#x27;/g, "'")
		.trim();
}

function extractMeta(html, attrName, attrVal) {
	const re1 = new RegExp(`<meta[^>]+(?:${attrName})=["']${attrVal}["'][^>]+content=["']([^"']*)["']`, "i");
	const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:${attrName})=["']${attrVal}["']`, "i");
	const m = html.match(re1) || html.match(re2);
	return m ? decodeHtmlEntities(m[1]) : "";
}

export async function fetchLinkEmbed(urlStr) {
	let u;
	try {
		u = new URL(urlStr);
	} catch {
		return null;
	}
	if (u.protocol !== "https:") return null;
	try {
		const addrs = await dns.lookup(u.hostname, { all: true });
		if (!addrs || addrs.length === 0 || addrs.some((a) => isBlockedIp(a.address))) return null;
	} catch {
		return null;
	}

	const ac = new AbortController();
	const timer = setTimeout(() => ac.abort(), EMBED_TIMEOUT_MS);
	try {
		const res = await fetch(u.toString(), {
			redirect: "manual",
			signal: ac.signal,
			headers: { "User-Agent": "Mozilla/5.0 (compatible; ChatV2Bot/1.0)" },
		});
		if (!res.ok) return null;
		const ct = (res.headers.get("content-type") || "").toLowerCase();
		if (ct && !ct.includes("text/html") && !ct.includes("application/xhtml+xml")) return null;

		let html = "";
		if (res.body && typeof res.body.getReader === "function") {
			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let total = 0;
			while (total < EMBED_MAX_BYTES) {
				const { done, value } = await reader.read();
				if (done) break;
				total += value.byteLength;
				html += decoder.decode(value, { stream: true });
			}
			try { await reader.cancel(); } catch {}
		} else {
			html = (await res.text()).slice(0, EMBED_MAX_BYTES);
		}

		const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
		const title = (extractMeta(html, "property|name", "og:title") || (titleTag ? decodeHtmlEntities(titleTag[1]) : "")).slice(0, 200);
		const description = extractMeta(html, "property|name", "og:description").slice(0, 300);
		const rawImage = extractMeta(html, "property|name", "og:image");
		const image = /^https?:\/\//i.test(rawImage) ? rawImage.slice(0, 500) : "";
		const siteName = extractMeta(html, "property|name", "og:site_name").slice(0, 100);
		if (!title && !description && !image) return null;
		return { url: u.toString(), title, description, image, siteName };
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

function attachEmbedsAsync(msg, text, onUpdate) {
	if (!text) return;
	const matches = text.match(/https:\/\/[^\s<>"')]+/gi);
	if (!matches || matches.length === 0) return;
	const urls = [...new Set(matches)].slice(0, 2);
	Promise.all(urls.map((u) => fetchLinkEmbed(u).catch(() => null)))
		.then((results) => {
			const embeds = results.filter(Boolean);
			if (embeds.length > 0 && !msg.deleted) {
				msg.embeds = embeds;
				onUpdate(msg);
			}
		})
		.catch(() => {});
}

export function createChatV2(ctx) {
	const { getDb, saveDb, sessionFor, isAdminAccount, isModerator, sendJson, rateLimited, audit, webhooks, clientIp } = ctx;
	const { wss, notify, notifyChannel, notifyDm, onlineUsers, disconnectUser, getVoiceRoomsSnapshot, getWhiteboardStrokes } = createRealtime({
		sessionFor,
		getDb,
		getPublicUser: (id) => userShape(id),
	});

	function logModAudit(storeRef, entry) {
		writeAudit(storeRef, entry);
		if (!webhooks) return;
		const now = Date.now();
		const fields = [
			{ name: "Actor", value: entry.by || "system", inline: true },
			{ name: "Action", value: entry.action || "-", inline: true },
			{ name: "Target", value: entry.target || "-", inline: true },
			{ name: "Time", value: discordTimestamp(now), inline: true },
		];
		if (entry.detail) fields.push({ name: "Details", value: String(entry.detail), inline: false });
		webhooks.dispatch("mod-logs", {
			title: `Chat v2 Mod: ${entry.action}`,
			fields,
			timestamp: now,
		});
	}

	function extractMentions(text, mentionsEveryone) {
		const found = [];
		if (mentionsEveryone) found.push("@everyone/@here");
		const re = /(?:^|\s)@([A-Za-z0-9_]{2,20})/g;
		let m;
		while ((m = re.exec(String(text || ""))) !== null) {
			const tag = "@" + m[1];
			if (!found.includes(tag) && m[1].toLowerCase() !== "everyone" && m[1].toLowerCase() !== "here") {
				found.push(tag);
			}
			if (found.length >= 10) break;
		}
		return found;
	}

	function formatMessageBody(msg) {
		const parts = [];
		if (msg.text) parts.push(msg.text);
		if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
			parts.push(`[${msg.attachments.length} attachment(s)]`);
		}
		if (msg.poll?.question) {
			parts.push(`[Poll: ${msg.poll.question}]`);
		}
		if (msg.text && /\b(tenor\.com|giphy\.com|\.gif)\b/i.test(msg.text)) {
			parts.push("[GIF]");
		}
		return parts.join(" ") || "(empty)";
	}

	function logChatActivity({ action, actor, req, msg, targetLabel }) {
		if (!webhooks) return;
		const now = Date.now();
		const u = userShape(actor);
		const senderLabel = u.displayName && u.displayName !== actor ? `${actor} (${u.displayName})` : actor;
		const ip = clientIp ? clientIp(req) : (req?.socket?.remoteAddress || "unknown");
		const isReply = Boolean(msg.replyTo);
		const replyVal = isReply
			? `Yes → @${msg.replyTo.author || "unknown"}: ${String(msg.replyTo.text || "").slice(0, 80)}`
			: "No";
		const mentions = extractMentions(msg.text, msg.mentionsEveryone);
		const hasMention = mentions.length > 0;
		const mentionVal = hasMention ? `Yes (${mentions.join(", ")})` : "No";
		webhooks.dispatch("chat-logs", {
			title: `Chat v2: ${action}`,
			fields: [
				{ name: "Sender", value: senderLabel, inline: true },
				{ name: "Target", value: targetLabel, inline: true },
				{ name: "IP", value: ip, inline: true },
				{ name: "isReply", value: replyVal, inline: true },
				{ name: "hasMention", value: mentionVal, inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
				{ name: "Message", value: formatMessageBody(msg), inline: false },
			],
			timestamp: now,
		});
	}

	// ---- helpers ----

	const slowmodeTracker = new Map(); // `${channelId}:${userId}` -> lastSentAt

	function v2() { return data(getDb); }
	function db() { return getDb(); }

	// Initialize dynamic auto-mod filter config from store on startup.
	if (getDb()) {
		const initStore = v2();
		initStore.automod ??= { customPhrases: [], customRegexes: [], spamThreshold: 3, burstLimit: 6, autoMuteMinutes: 5 };
		setCustomFilterConfig({
			phrases: initStore.automod.customPhrases || [],
			regexes: initStore.automod.customRegexes || [],
		});
	}

	function safeDecode(v) {
		try { return decodeURIComponent(v); } catch { return null; }
	}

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
		if (["admin", "owner", "moderator"].includes(u.role) && !u.badges.includes("Staff")) {
			u.badges.unshift("Staff");
		}
		return u;
	}

	/** Build a public message, resolving files and user shapes. */
	function msgShape(msg) {
		if (!msg) return null;
		const overrides = { [msg.author]: roleOf(msg.author) };
		const pub = publicMessage(msg, v2().files, db(), onlineUsers(), overrides);
		if (pub && msg.deleted) {
			pub.deleted = true;
			pub.deletedByMod = Boolean(msg.deletedByMod || (msg.deletedBy && msg.deletedBy !== msg.author));
			pub.text = "";
			pub.html = "";
			pub.attachments = [];
			pub.reactions = {};
			pub.embeds = [];
			pub.poll = null;
		} else if (pub && !pub.deleted) {
			pub.threadCount = msg.channelId
				? v2().messages.filter((m) => !m.deleted && m.threadParentId === msg.id).length
				: 0;
		}
		return pub;
	}

	function canAccessMessage(store, msg, me) {
		if (!msg) return false;
		if (msg.channelId) return true;
		if (msg.dmId) {
			const dm = store.dms[msg.dmId];
			return !!(dm && dm.members.includes(me));
		}
		return false;
	}

	function isAvatarFile(fid) {
		return Object.values(db().users || {}).some((u) => u.chatV2AvatarFileId === fid || u.chatV2BannerFileId === fid);
	}

	function isEmojiFile(fid) {
		const url = `/api/v2/chat/files/${fid}`;
		return (
			(v2().customEmojis || []).some((e) => e.url === url) ||
			(v2().roles || []).some((r) => r.icon === url)
		);
	}

	/**
	 * True if `name` can post in `channel` (checks postMode, channel permissions, and mute/ban).
	 * Pass null for channel to skip the channel check (DMs).
	 */
	function canPost(name, channel) {
		if (isBanned(v2(), name)) return false;
		if (isMuted(v2(), name)) return false;
		if (channel) {
			if (channel.postMode === "admins" && !isAdminAccount(name)) return false;
			const perms = channel.permissions;
			if (perms && typeof perms === "object" && !isAdminAccount(name) && roleOf(name) !== "admin") {
				const u = db().users?.[name] || {};
				const userRoleIds = Array.isArray(u.chatV2Roles) ? u.chatV2Roles : [];
				if (Array.isArray(perms.allowedRoles) && perms.allowedRoles.length > 0) {
					const hasRole = userRoleIds.some((rid) => perms.allowedRoles.includes(rid)) || perms.allowedRoles.includes(roleOf(name));
					if (!hasRole) return false;
				}
				if (typeof perms.send === "boolean" && perms.send === false) {
					const roleAllowed = userRoleIds.some((rid) => {
						const r = (v2().roles || []).find((x) => x.id === rid);
						return r?.permissions?.manage || perms.roles?.[rid]?.send === true;
					});
					if (!roleAllowed) return false;
				}
				let explicitRoleGrant = false;
				let explicitRoleDeny = false;
				for (const rid of userRoleIds) {
					if (perms[rid]?.send === true) explicitRoleGrant = true;
					if (perms[rid]?.send === false) explicitRoleDeny = true;
				}
				if (!explicitRoleGrant) {
					if (explicitRoleDeny) return false;
					if (perms.everyone?.send === false || perms.member?.send === false) return false;
				}
			}
		}
		return true;
	}

	/** True if `name` is friends with `other`. */
	function areFriends(name, other) {
		return (v2().friends[name] || []).includes(other);
	}

	function getPrivacy(userId) {
		const u = db().users?.[userId];
		const p = u?.chatV2Privacy || {};
		return {
			dmPolicy: p.dmPolicy || "friends",
			friendPolicy: p.friendPolicy || "everyone",
		};
	}

	function getBlocked(userId) {
		const u = db().users?.[userId];
		return Array.isArray(u?.chatV2Blocked) ? u.chatV2Blocked : [];
	}

	function isBlockedEither(a, b) {
		return getBlocked(a).includes(b) || getBlocked(b).includes(a);
	}

	function canDm(sender, target) {
		if (!db().users?.[target]) return { ok: false, status: 404, error: "User not found." };
		if (isBlockedEither(sender, target)) return { ok: false, status: 403, error: "Cannot message this user." };
		const policy = getPrivacy(target).dmPolicy;
		if (policy === "nobody" || policy === "none") return { ok: false, status: 403, error: "This user does not accept direct messages." };
		if (policy !== "everyone" && !areFriends(sender, target)) return { ok: false, status: 403, error: "Not friends." };
		return { ok: true };
	}

	function isAllowedReaction(emoji, store) {
		if (!emoji) return false;
		if (ALLOWED_REACTIONS.has(emoji)) return true;
		const custom = store.customEmojis || [];
		if (/^:[a-z0-9_]{2,24}:$/.test(emoji)) {
			return custom.some((e) => `:${e.name}:` === emoji);
		}
		if (emoji.startsWith("emoji:")) {
			return custom.some((e) => `emoji:${e.id}` === emoji);
		}
		return false;
	}

	/** Resolve a username, @mention, email, or displayName to a canonical user key. */
	function resolveUserId(input) {
		if (typeof input !== "string") return null;
		const q = input.trim().replace(/^@+/, "").trim().toLowerCase();
		if (!q) return null;
		const users = db().users || {};
		if (users[q]) return q;
		for (const [id, u] of Object.entries(users)) {
			if (!u) continue;
			if (u.email?.toLowerCase() === q || u.chatV2DisplayName?.toLowerCase() === q) {
				return id;
			}
		}
		return null;
	}

	// ---- channel messages ----

	function getChannelMessages(channelId, before, limit) {
		const n = Number(limit);
		const lim = Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 50) : 50;
		let msgs = v2().messages.filter((m) => m.channelId === channelId);
		if (before) {
			const idx = msgs.findIndex((m) => m.id === before);
			if (idx !== -1) msgs = msgs.slice(0, idx);
		}
		return msgs.slice(-lim);
	}

	function getDmMessages(dmId, before, limit) {
		const n = Number(limit);
		const lim = Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 50) : 50;
		let msgs = v2().dmMessages.filter((m) => m.dmId === dmId);
		if (before) {
			const idx = msgs.findIndex((m) => m.id === before);
			if (idx !== -1) msgs = msgs.slice(0, idx);
		}
		return msgs.slice(-lim);
	}

	function deleteMessageAndFiles(store, msg, by) {
		msg.deleted = true;
		msg.deletedBy = by;
		msg.deletedByMod = (by === "AI Moderator") || (by !== msg.author && (isAdminAccount(by) || db().users?.[by]?.role === "mod" || db().users?.[by]?.role === "admin"));
		msg.pinned = false;
		for (const fid of msg.attachments || []) {
			if (isAvatarFile(fid)) continue;
			const idx = store.files.findIndex((x) => x.id === fid);
			if (idx !== -1) store.files.splice(idx, 1);
		}
		for (const r of store.reports) {
			if (r.messageId === msg.id && r.status === "open") {
				r.status = "resolved";
				r.resolvedBy = by;
				r.resolvedAt = Date.now();
				r.resolution = "delete";
			}
		}
		const pub = msgShape(msg);
		if (msg.channelId) notifyChannel({ type: "delete", message: pub });
		else if (msg.dmId) {
			const dm = store.dms[msg.dmId];
			if (dm) notifyDm({ type: "delete", message: pub }, dm.members[0], dm.members[1]);
		}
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

		logModAudit(store, { by: "system", action: "weekly-purge", detail: `${removed.length} messages removed` });
		audit("system", "chat-v2-weekly-purge", `${removed.length} messages removed`);
		saveDb();
		notifyChannel({ type: "purge" });
	}
	setInterval(checkWeeklyPurge, 60 * 1000).unref();

	// ---- scheduled messages & reminders ----

	function processScheduledMessages() {
		const store = v2();
		if (!Array.isArray(store.scheduledMessages) || store.scheduledMessages.length === 0) return;
		const now = Date.now();
		const due = store.scheduledMessages.filter((s) => s.sendAt <= now);
		if (due.length === 0) return;
		store.scheduledMessages = store.scheduledMessages.filter((s) => s.sendAt > now);

		for (const s of due) {
			if (s.isReminder) {
				notify({
					type: "reminder",
					reminder: {
						id: s.id,
						text: s.text,
						sendAt: s.sendAt,
						channelId: s.channelId || null,
						dmUserId: s.dmUserId || null,
						createdAt: s.createdAt,
					},
					notice: `Reminder: ${s.text}`,
				}, (u) => u === s.author);
				continue;
			}
			if (s.channelId) {
				const ch = store.channels.find((c) => c.id === s.channelId);
				if (!ch || !canPost(s.author, ch)) continue;
				const { text: filteredText, filtered } = filterText(s.text);
				const msg = {
					id: newId(),
					channelId: ch.id,
					author: s.author,
					text: filteredText,
					html: renderMarkdown(filteredText),
					replyTo: null,
					threadParentId: null,
					poll: null,
					attachments: [],
					reactions: {},
					pinned: false,
					editedAt: null,
					createdAt: now,
					filtered,
					deleted: false,
				};
				store.messages.push(msg);
				const pub = msgShape(msg);
				notifyChannel({ type: "message", message: pub });
			} else if (s.dmUserId) {
				if (!canPost(s.author, null) || !canDm(s.author, s.dmUserId).ok) continue;
				const { text: filteredText, filtered } = filterText(s.text);
				const key = dmKey(s.author, s.dmUserId);
				if (!store.dms[key]) {
					store.dms[key] = { id: key, members: [s.author, s.dmUserId], createdAt: now, lastMessageAt: now };
				}
				const msg = {
					id: newId(),
					dmId: key,
					author: s.author,
					text: filteredText,
					html: renderMarkdown(filteredText),
					replyTo: null,
					attachments: [],
					reactions: {},
					pinned: false,
					editedAt: null,
					createdAt: now,
					filtered,
					deleted: false,
				};
				store.dmMessages.push(msg);
				store.dms[key].lastMessageAt = now;
				store.readReceipts[key] ||= {};
				store.readReceipts[key][s.author] = now;
				const pub = msgShape(msg);
				notifyDm({ type: "message", message: pub }, s.author, s.dmUserId);
			}
		}
		saveDb();
	}
	setInterval(processScheduledMessages, 10 * 1000).unref();

	// ---- file upload (called before JSON body parsing) ----

	async function handleUpload(req, res) {
		const session = sessionFor(req);
		if (!session) return sendJson(res, 401, { error: "Sign in first." });
		const me = session.email;
		const store = v2();
		if (isBanned(store, me)) return sendJson(res, 403, { error: "You are banned from chat." });
		if (rateLimited("chatv2-upload:" + me, 20, 60 * 1000)) {
			return sendJson(res, 429, { error: "Too many uploads. Slow down." });
		}

		const mime = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
		const kind = kindOf(mime);
		if (!kind) return sendJson(res, 415, { error: "File type not allowed." });

		const isVoice = kind === "voice";
		const isAdmin = isAdminAccount(me);

		// Size limits (cap admin uploads at 100 MB to prevent OOM).
		const ADMIN_MAX = 100 * 1024 * 1024;
		const sizeLimit = isAdmin
			? (isVoice ? VOICE_MAX * 4 : ADMIN_MAX)
			: (isVoice ? VOICE_MAX : MEMBER_MAX);

		let dataBuf;
		try {
			dataBuf = await readRaw(req, sizeLimit);
		} catch (err) {
			return sendJson(res, 413, { error: err.message });
		}

		const rawHeaderName = String(req.headers["x-file-name"] || "file");
		const decodedName = safeDecode(rawHeaderName) ?? rawHeaderName;
		const name = decodedName.slice(0, 200).replace(/[^\w.\- ]/g, "_").trim() || "file";
		const id = newId();
		store.files.push({
			id,
			name,
			mime,
			kind,
			size: dataBuf.length,
			data: dataBuf.toString("base64"),
			ownerId: me,
			messageId: null,
			dmId: null,
			createdAt: Date.now(),
		});
		// Prune stale unclaimed non-avatar/non-emoji uploads older than 2 hours.
		const staleCutoff = Date.now() - 2 * 60 * 60 * 1000;
		store.files = store.files.filter((f) => f.messageId || !f.createdAt || f.createdAt >= staleCutoff || isAvatarFile(f.id) || isEmojiFile(f.id));
		saveDb();
		return sendJson(res, 201, { file: { id, name, mime, kind, size: dataBuf.length } });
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
			return sendJson(res, 200, { channels: store.channels.map((ch) => ({ ...ch, slowmodeSeconds: ch.slowmodeSeconds || 0 })) });
		}

		// ----- POST /channels -----
		if (req.method === "POST" && path === "/channels") {
			if (!admin) return sendJson(res, 403, { error: "Only admins can create channels." });
			const name = typeof body?.name === "string" ? body.name.trim() : "";
			if (!name || name.length > 50) return sendJson(res, 400, { error: "Channel name required (max 50 chars)." });
			if (store.channels.find((c) => c.name === name)) return sendJson(res, 409, { error: "Channel name already in use." });
			const postMode = body?.postMode === "admins" ? "admins" : "all";
			const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 200) : "";
			const ch = { id: newId(), name, topic, postMode, slowmodeSeconds: 0 };
			store.channels.push(ch);
			logModAudit(store, { by: me, action: "channel-created", target: ch.id, detail: name });
			saveDb();
			notifyChannel({ type: "channel-created", channel: ch });
			return sendJson(res, 201, { channel: ch });
		}

		// ----- PUT /channels/:id/slowmode -----
		const chSlowmodeMatch = path.match(/^\/channels\/([^/]+)\/slowmode$/);
		if (req.method === "PUT" && chSlowmodeMatch) {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators only." });
			const ch = store.channels.find((c) => c.id === chSlowmodeMatch[1]);
			if (!ch) return sendJson(res, 404, { error: "Channel not found." });
			const raw = body?.seconds !== undefined ? body.seconds : body?.slowmodeSeconds;
			const seconds = Number(raw);
			if (!Number.isFinite(seconds) || seconds < 0 || seconds > 120) {
				return sendJson(res, 400, { error: "slowmodeSeconds must be between 0 and 120." });
			}
			ch.slowmodeSeconds = Math.floor(seconds);
			logModAudit(store, { by: me, action: "channel-slowmode", target: ch.id, detail: `${ch.slowmodeSeconds}s` });
			saveDb();
			notifyChannel({ type: "channel-updated", channel: ch });
			return sendJson(res, 200, { ok: true, channel: ch });
		}

		// ----- GET /unread (lightweight unread summary for toolbar badges) -----
		if (req.method === "GET" && path === "/unread") {
			let unreadDms = 0;
			for (const d of Object.values(store.dms)) {
				if (!d.members.includes(me)) continue;
				const lastReadAt = store.readReceipts[d.id]?.[me] || 0;
				const count = store.dmMessages.filter((m) => m.dmId === d.id && !m.deleted && m.author !== me && m.createdAt > lastReadAt).length;
				unreadDms += count;
			}
			const pendingFriendRequests = store.friendRequests.filter((r) => r.to === me).length;
			const latestChannelMsg = store.messages.filter((m) => !m.deleted).at(-1);
			return sendJson(res, 200, {
				unreadDms,
				pendingFriendRequests,
				latestMessageAt: latestChannelMsg?.createdAt || 0,
			});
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
			const slowmode = ch.slowmodeSeconds || 0;
			if (slowmode > 0 && !mod && !admin) {
				const key = `${ch.id}:${me}`;
				const lastSentAt = slowmodeTracker.get(key) || 0;
				const elapsedSec = (Date.now() - lastSentAt) / 1000;
				if (lastSentAt > 0 && elapsedSec < slowmode) {
					const waitSec = Math.ceil(slowmode - elapsedSec);
					return sendJson(res, 429, { error: `Slowmode active. Wait ${waitSec} seconds.` });
				}
			}
			const rawText = typeof body?.text === "string" ? body.text.trim() : "";
			const hasFiles = Array.isArray(body?.attachments) && body.attachments.length > 0;
			const hasPoll = body?.poll !== undefined && body?.poll !== null;
			if (!rawText && !hasFiles && !hasPoll) return sendJson(res, 400, { error: "Message text, poll, or attachment required." });
			if (rawText.length > TEXT_MAX) return sendJson(res, 400, { error: `Message too long (max ${TEXT_MAX} characters).` });

			let threadParentId = null;
			if (body?.threadParentId !== undefined && body?.threadParentId !== null && body?.threadParentId !== "") {
				const parent = store.messages.find((m) => m.id === body.threadParentId && m.channelId === ch.id && !m.deleted);
				if (!parent) return sendJson(res, 404, { error: "Parent message not found." });
				threadParentId = parent.id;
			}

			let poll = null;
			if (hasPoll) {
				const rawQ = typeof body.poll?.question === "string" ? body.poll.question.trim() : "";
				const rawOpts = Array.isArray(body.poll?.options)
					? body.poll.options.map((o) => (typeof o === "string" ? o.trim().slice(0, 100) : "")).filter(Boolean)
					: [];
				if (!rawQ || rawQ.length > 200) return sendJson(res, 400, { error: "Poll question required (max 200 chars)." });
				if (rawOpts.length < 2 || rawOpts.length > 6) return sendJson(res, 400, { error: "Poll must have 2 to 6 options." });
				poll = {
					question: filterText(rawQ).text,
					options: rawOpts.map((t, i) => ({ id: "opt" + i, text: filterText(t).text, votes: [] })),
				};
			}

			const { text: filteredText, filtered } = filterText(rawText);
			const abuse = checkSpamAndAbuse(store, me, rawText, filtered, admin, store.automod);
			if (abuse.block) {
				if (abuse.autoMuted) saveDb();
				return sendJson(res, abuse.autoMuted ? 403 : 429, { error: abuse.block });
			}
			const html = renderMarkdown(filteredText);

			let replyTo = null;
			if (body?.replyTo) {
				const target = store.messages.find((m) => m.id === body.replyTo && m.channelId === ch.id && !m.deleted);
				if (target) replyTo = { id: target.id, author: target.author, text: (target.text || "").slice(0, 120) };
			}

			// Attach files (must be owned by sender, not yet claimed, and not an avatar).
			const attachments = [];
			if (hasFiles) {
				for (const fid of body.attachments.slice(0, 10)) {
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && !x.messageId && !isAvatarFile(x.id));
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
				threadParentId,
				poll,
				attachments,
				reactions: {},
				pinned: false,
				editedAt: null,
				createdAt: Date.now(),
				filtered,
				mentionsEveryone: (mod || admin) && /(?:^|\s)@(?:everyone|here)\b/i.test(filteredText),
				deleted: false,
			};
			store.messages.push(msg);
			if (slowmode > 0 && !mod && !admin) {
				slowmodeTracker.set(`${ch.id}:${me}`, Date.now());
			}
			// Claim files.
			for (const fid of attachments) {
				const f = store.files.find((x) => x.id === fid);
				if (f) f.messageId = msg.id;
			}
			saveDb();
			logChatActivity({
				action: "Message Sent",
				actor: me,
				req,
				msg,
				targetLabel: `#${ch.name || ch.id}`,
			});
			const pub = msgShape(msg);
			notifyChannel({ type: "message", message: pub });
			attachEmbedsAsync(msg, filteredText, (m) => {
				saveDb();
				notifyChannel({ type: "message-update", message: msgShape(m) });
			});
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
			let targetLabel = "Unknown";
			if (msg.channelId) {
				const ch = store.channels.find((c) => c.id === msg.channelId);
				targetLabel = `#${ch?.name || msg.channelId}`;
			} else if (msg.dmId) {
				const dm = store.dms[msg.dmId];
				const other = dm?.members?.find((m) => m !== me) || msg.dmId;
				targetLabel = `DM with @${other}`;
			}
			logChatActivity({ action: "Message Edited", actor: me, req, msg, targetLabel });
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
			if (msg.dmId && !canAccessMessage(store, msg, me)) return sendJson(res, 404, { error: "Message not found." });
			if (msg.author !== me && !(msg.channelId && mod)) return sendJson(res, 403, { error: "Not allowed." });
			const snapshot = { ...msg };
			deleteMessageAndFiles(store, msg, me);
			saveDb();
			let targetLabel = "Unknown";
			if (snapshot.channelId) {
				const ch = store.channels.find((c) => c.id === snapshot.channelId);
				targetLabel = `#${ch?.name || snapshot.channelId}`;
			} else if (snapshot.dmId) {
				const dm = store.dms[snapshot.dmId];
				const other = dm?.members?.find((m) => m !== me) || snapshot.dmId;
				targetLabel = `DM with @${other}`;
			}
			logChatActivity({ action: "Message Deleted", actor: me, req, msg: snapshot, targetLabel });
			if (snapshot.author !== me && snapshot.channelId && mod) {
				const now = Date.now();
				webhooks?.dispatch("mod-logs", {
					title: "Chat v2 Mod: Delete Message",
					fields: [
						{ name: "Moderator", value: me, inline: true },
						{ name: "Author", value: snapshot.author, inline: true },
						{ name: "Channel", value: targetLabel, inline: true },
						{ name: "Time", value: discordTimestamp(now), inline: true },
						{ name: "Content", value: formatMessageBody(snapshot), inline: false },
					],
					timestamp: now,
				});
			}
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /messages/:id/reactions (and /messages/:id/react, /dms/messages/:id/react) -----
		const reactionMatch = path.match(/^\/(?:dms\/)?messages\/([^/]+)\/(?:reactions|react)$/);
		if (req.method === "POST" && reactionMatch) {
			const msg = store.messages.find((m) => m.id === reactionMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === reactionMatch[1] && !m.deleted);
			if (!msg || !canAccessMessage(store, msg, me)) return sendJson(res, 404, { error: "Message not found." });
			if (isBanned(store, me) || isMuted(store, me)) return sendJson(res, 403, { error: "You cannot react right now." });
			const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";
			if (!isAllowedReaction(emoji, store)) return sendJson(res, 400, { error: "Emoji not allowed." });
			msg.reactions ||= {};
			msg.reactions[emoji] ||= [];
			if (!msg.reactions[emoji].includes(me)) msg.reactions[emoji].push(me);
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "reaction", message: pub });
			else if (msg.dmId) {
				const dm = store.dms[msg.dmId];
				if (dm) notifyDm({ type: "reaction", message: pub }, dm.members[0], dm.members[1]);
			}
			return sendJson(res, 200, { message: pub });
		}

		// ----- DELETE /messages/:id/reactions/:emoji -----
		const reactionDelMatch = path.match(/^\/messages\/([^/]+)\/reactions\/(.+)$/);
		if (req.method === "DELETE" && reactionDelMatch) {
			const msg = store.messages.find((m) => m.id === reactionDelMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === reactionDelMatch[1] && !m.deleted);
			if (!msg || !canAccessMessage(store, msg, me)) return sendJson(res, 404, { error: "Message not found." });
			const emoji = safeDecode(reactionDelMatch[2]);
			if (!emoji) return sendJson(res, 400, { error: "Bad emoji." });
			if (msg.reactions?.[emoji]) {
				msg.reactions[emoji] = msg.reactions[emoji].filter((u) => u !== me);
				if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
			}
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "reaction", message: pub });
			else if (msg.dmId) {
				const dm = store.dms[msg.dmId];
				if (dm) notifyDm({ type: "reaction", message: pub }, dm.members[0], dm.members[1]);
			}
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
			if (mod || msg.author !== me) {
				const ch = store.channels.find((c) => c.id === msg.channelId);
				const now = Date.now();
				webhooks?.dispatch("mod-logs", {
					title: "Chat v2 Mod: Pin Message",
					fields: [
						{ name: "Actor", value: me, inline: true },
						{ name: "Author", value: msg.author, inline: true },
						{ name: "Channel", value: `#${ch?.name || msg.channelId}`, inline: true },
						{ name: "Time", value: discordTimestamp(now), inline: true },
						{ name: "Message", value: formatMessageBody(msg), inline: false },
					],
					timestamp: now,
				});
			}
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /messages/:id/vote -----
		const voteMatch = path.match(/^\/messages\/([^/]+)\/vote$/);
		if (req.method === "POST" && voteMatch) {
			const msg = store.messages.find((m) => m.id === voteMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === voteMatch[1] && !m.deleted);
			if (!msg || !canAccessMessage(store, msg, me)) return sendJson(res, 404, { error: "Message not found." });
			if (isBanned(store, me) || isMuted(store, me)) return sendJson(res, 403, { error: "You cannot vote right now." });
			if (!msg.poll || !Array.isArray(msg.poll.options)) return sendJson(res, 400, { error: "Message has no poll." });
			const optionId = typeof body?.optionId === "string" ? body.optionId : "";
			const targetOpt = msg.poll.options.find((o) => o.id === optionId);
			if (!targetOpt) return sendJson(res, 400, { error: "Invalid poll option." });
			const alreadyVoted = Array.isArray(targetOpt.votes) && targetOpt.votes.includes(me);
			for (const opt of msg.poll.options) {
				opt.votes = Array.isArray(opt.votes) ? opt.votes.filter((u) => u !== me) : [];
			}
			if (!alreadyVoted) targetOpt.votes.push(me);
			saveDb();
			const pub = msgShape(msg);
			if (msg.channelId) notifyChannel({ type: "message-update", message: pub });
			else if (msg.dmId) {
				const dm = store.dms[msg.dmId];
				if (dm) notifyDm({ type: "message-update", message: pub }, dm.members[0], dm.members[1]);
			}
			return sendJson(res, 200, { message: pub });
		}

		// ----- GET /messages/:id/thread -----
		const threadMatch = path.match(/^\/messages\/([^/]+)\/thread$/);
		if (req.method === "GET" && threadMatch) {
			const parent = store.messages.find((m) => m.id === threadMatch[1] && !m.deleted);
			if (!parent || !canAccessMessage(store, parent, me)) return sendJson(res, 404, { error: "Message not found." });
			const replies = store.messages
				.filter((m) => !m.deleted && m.threadParentId === parent.id)
				.map(msgShape);
			return sendJson(res, 200, { parent: msgShape(parent), replies });
		}

		// ----- DELETE /messages/:id/pin -----
		if (req.method === "DELETE" && pinMatch) {
			const msg = store.messages.find((m) => m.id === pinMatch[1] && !m.deleted);
			if (!msg) return sendJson(res, 404, { error: "Message not found." });
			if (msg.author !== me && !mod) return sendJson(res, 403, { error: "Not allowed." });
			msg.pinned = false;
			saveDb();
			notifyChannel({ type: "pin", message: msgShape(msg) });
			if (mod || msg.author !== me) {
				const ch = store.channels.find((c) => c.id === msg.channelId);
				const now = Date.now();
				webhooks?.dispatch("mod-logs", {
					title: "Chat v2 Mod: Unpin Message",
					fields: [
						{ name: "Actor", value: me, inline: true },
						{ name: "Author", value: msg.author, inline: true },
						{ name: "Channel", value: `#${ch?.name || msg.channelId}`, inline: true },
						{ name: "Time", value: discordTimestamp(now), inline: true },
					],
					timestamp: now,
				});
			}
			return sendJson(res, 200, { ok: true });
		}

		// ----- GET /search -----
		if (req.method === "GET" && path === "/search") {
			const q = url.searchParams.get("q") || "";
			if (q.length > SEARCH_MAX) return sendJson(res, 400, { error: "Query too long (max 200 chars)." });
			if (!q.trim()) return sendJson(res, 200, { results: [] });
			const ql = q.toLowerCase();
			const channelId = url.searchParams.get("channel") || null;
			const channelIds = new Set(store.channels.map((c) => c.id));
			// Filter by channelId BEFORE slicing so quieter channels still return matches.
			const chResults = store.messages
				.filter((m) => !m.deleted && m.channelId && channelIds.has(m.channelId) && (!channelId || m.channelId === channelId) && (m.text || "").toLowerCase().includes(ql))
				.slice(-50)
				.map(msgShape);
			// DM messages the caller participates in (omitted when filtering to a specific channel).
			const dmResults = channelId ? [] : store.dmMessages
				.filter((m) => !m.deleted && (m.text || "").toLowerCase().includes(ql) && (() => {
					const dm = store.dms[m.dmId];
					return dm && dm.members.includes(me);
				})())
				.slice(-50)
				.map(msgShape);
			const results = [...chResults, ...dmResults]
				.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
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

		// ----- GET /members -----
		if (req.method === "GET" && path === "/members") {
			const online = onlineUsers();
			const members = Object.entries(db().users || {})
				.filter(([id, u]) => u && !u.suspended && !u.banned && !isBanned(store, id))
				.map(([id]) => userShape(id))
				.sort((a, b) => {
					const onlineDiff = (b.online ? 1 : 0) - (a.online ? 1 : 0);
					if (onlineDiff !== 0) return onlineDiff;
					return (a.displayName || a.name).localeCompare(b.displayName || b.name);
				})
				.slice(0, 200);
			return sendJson(res, 200, { members, onlineCount: members.filter((m) => m.online).length });
		}

		// ----- GET /users/search -----
		if (req.method === "GET" && path === "/users/search") {
			const q = (url.searchParams.get("q") || "").trim().replace(/^@+/, "").toLowerCase();
			const online = onlineUsers();
			const users = Object.entries(db().users || {})
				.filter(([id, u]) => {
					if (id === me || !u || u.suspended || u.banned || isBanned(store, id)) return false;
					if (isBlockedEither(me, id)) return false;
					if (!q) return true;
					return (
						id.toLowerCase().includes(q) ||
						(typeof u.email === "string" && u.email.toLowerCase().includes(q)) ||
						(typeof u.chatV2DisplayName === "string" && u.chatV2DisplayName.toLowerCase().includes(q))
					);
				})
				.sort(([aId, aUser], [bId, bUser]) => {
					const onlineDiff = (online.has(bId) ? 1 : 0) - (online.has(aId) ? 1 : 0);
					if (onlineDiff !== 0) return onlineDiff;
					const seenDiff = (bUser.lastSeenAt || bUser.createdAt || 0) - (aUser.lastSeenAt || aUser.createdAt || 0);
					if (seenDiff !== 0) return seenDiff;
					return aId.localeCompare(bId);
				})
				.slice(0, 15)
				.map(([id]) => ({
					...userShape(id),
					isFriend: areFriends(me, id),
					requestSent: store.friendRequests.some((r) => r.from === me && r.to === id),
					requestReceived: store.friendRequests.some((r) => r.from === id && r.to === me),
				}));
			return sendJson(res, 200, { users });
		}

		// ----- POST /friends/requests -----
		if (req.method === "POST" && path === "/friends/requests") {
			const rawTarget = typeof body?.userId === "string" ? body.userId : (typeof body?.username === "string" ? body.username : "");
			if (!rawTarget.trim()) return sendJson(res, 400, { error: "Enter a username." });
			const targetId = resolveUserId(rawTarget);
			if (!targetId) return sendJson(res, 404, { error: "User not found. Check their exact username." });
			if (targetId === me) return sendJson(res, 400, { error: "You cannot add yourself." });
			if (isBlockedEither(me, targetId)) return sendJson(res, 403, { error: "Cannot send friend request to this user." });
			const targetPrivacy = getPrivacy(targetId);
			if (targetPrivacy.friendPolicy === "nobody" || targetPrivacy.friendPolicy === "none") {
				return sendJson(res, 403, { error: "This user is not accepting friend requests." });
			}
			if (areFriends(me, targetId)) return sendJson(res, 409, { error: "Already friends." });
			if (store.friendRequests.find((r) => r.from === me && r.to === targetId)) {
				return sendJson(res, 409, { error: "Request already sent." });
			}
			// If the other user already sent a request to us, auto-accept so no duplicate requests linger.
			const reverse = store.friendRequests.find((r) => r.from === targetId && r.to === me);
			if (reverse) {
				store.friendRequests = store.friendRequests.filter((r) => !(r.from === targetId && r.to === me));
				store.friends[me] = [...new Set([...(store.friends[me] || []), targetId])];
				store.friends[targetId] = [...new Set([...(store.friends[targetId] || []), me])];
				saveDb();
				notifyDm({ type: "friend-update" }, me, targetId);
				return sendJson(res, 200, { accepted: true, friend: userShape(targetId) });
			}
			const req2 = { id: newId(), from: me, to: targetId, createdAt: Date.now() };
			store.friendRequests.push(req2);
			saveDb();
			notifyDm({ type: "friend-update" }, me, targetId);
			return sendJson(res, 201, { request: { id: req2.id, to: userShape(targetId), createdAt: req2.createdAt } });
		}

		// ----- POST /friends/requests/:id/accept -----
		const frAcceptMatch = path.match(/^\/friends\/requests\/([^/]+)\/(accept|decline)$/);
		if (req.method === "POST" && frAcceptMatch) {
			const reqObj = store.friendRequests.find((r) => r.id === frAcceptMatch[1] && r.to === me);
			if (!reqObj) return sendJson(res, 404, { error: "Request not found." });
			store.friendRequests = store.friendRequests.filter((r) => r.id !== frAcceptMatch[1] && !(r.from === me && r.to === reqObj.from));
			if (frAcceptMatch[2] === "accept") {
				store.friends[me] = [...new Set([...(store.friends[me] || []), reqObj.from])];
				store.friends[reqObj.from] = [...new Set([...(store.friends[reqObj.from] || []), me])];
			}
			saveDb();
			notifyDm({ type: "friend-update" }, me, reqObj.from);
			return sendJson(res, 200, { ok: true });
		}

		// ----- DELETE /friends/requests/:id -----
		const frDeleteMatch = path.match(/^\/friends\/requests\/([^/]+)$/);
		if (req.method === "DELETE" && frDeleteMatch) {
			const reqId = safeDecode(frDeleteMatch[1]);
			const reqObj = store.friendRequests.find((r) => r.id === reqId && (r.from === me || r.to === me));
			if (!reqObj) return sendJson(res, 404, { error: "Request not found." });
			store.friendRequests = store.friendRequests.filter((r) => r.id !== reqId);
			saveDb();
			notifyDm({ type: "friend-update" }, reqObj.from, reqObj.to);
			return sendJson(res, 200, { ok: true });
		}

		// ----- DELETE /friends/:userId -----
		const unfriendMatch = path.match(/^\/friends\/([^/]+)$/);
		if (req.method === "DELETE" && unfriendMatch) {
			const other = (safeDecode(unfriendMatch[1]) || "").toLowerCase();
			store.friends[me] = (store.friends[me] || []).filter((u) => u !== other);
			store.friends[other] = (store.friends[other] || []).filter((u) => u !== me);
			saveDb();
			notifyDm({ type: "friend-update" }, me, other);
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
					const unreadCount = store.dmMessages.filter((m) => m.dmId === d.id && !m.deleted && m.author !== me && m.createdAt > lastReadAt).length;
					let lastMsg = null;
					for (let i = store.dmMessages.length - 1; i >= 0; i--) {
						const m = store.dmMessages[i];
						if (m.dmId === d.id && !m.deleted) {
							lastMsg = m;
							break;
						}
					}
					const lastMessage = lastMsg
						? {
							id: lastMsg.id,
							text: (lastMsg.text || (lastMsg.attachments?.length ? "Sent an attachment" : "")).slice(0, 100),
							author: lastMsg.author,
							createdAt: lastMsg.createdAt,
						}
						: null;
					return { id: d.id, with: userShape(other), lastMessageAt: d.lastMessageAt, lastMessage, unread: unreadCount > 0, unreadCount };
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
			const dmCheck = canDm(me, other);
			if (!dmCheck.ok) return sendJson(res, dmCheck.status, { error: dmCheck.error });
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
			const abuse = checkSpamAndAbuse(store, me, rawText, filtered, admin, store.automod);
			if (abuse.block) {
				if (abuse.autoMuted) saveDb();
				return sendJson(res, abuse.autoMuted ? 403 : 429, { error: abuse.block });
			}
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
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && !x.messageId && !isAvatarFile(x.id));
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
				mentionsEveryone: (mod || admin) && /(?:^|\s)@(?:everyone|here)\b/i.test(filteredText),
				deleted: false,
			};
			store.dmMessages.push(msg);
			store.dms[key].lastMessageAt = msg.createdAt;
			store.readReceipts[key] ||= {};
			store.readReceipts[key][me] = msg.createdAt;
			for (const fid of attachments) {
				const f = store.files.find((x) => x.id === fid);
				if (f) f.messageId = msg.id;
			}
			saveDb();
			logChatActivity({
				action: "DM Sent",
				actor: me,
				req,
				msg,
				targetLabel: `DM with @${other}`,
			});
			const pub = msgShape(msg);
			notifyDm({ type: "message", message: pub }, me, other);
			attachEmbedsAsync(msg, filteredText, (m) => {
				saveDb();
				notifyDm({ type: "message-update", message: msgShape(m) }, me, other);
			});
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
				const isAvatar = isAvatarFile(f.id);
				if (!isAvatar && !isEmojiFile(f.id)) {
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

		// ----- GET /me/profile and /users/me (MUST match before /users/:id) -----
		if (req.method === "GET" && (path === "/me/profile" || path === "/users/me")) {
			if (!db().users?.[me]) return sendJson(res, 404, { error: "User not found." });
			return sendJson(res, 200, { user: userShape(me) });
		}

		// ----- GET /users/:id/profile -----
		const userProfileMatch = path.match(/^\/users\/([^/]+)\/profile$/);
		if (req.method === "GET" && userProfileMatch) {
			const target = (safeDecode(userProfileMatch[1]) || "").toLowerCase();
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			return sendJson(res, 200, { user: userShape(target) });
		}

		// ----- GET /users/:id -----
		const userMatch = path.match(/^\/users\/([^/]+)$/);
		if (req.method === "GET" && userMatch) {
			const target = (safeDecode(userMatch[1]) || "").toLowerCase();
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			return sendJson(res, 200, { user: userShape(target) });
		}

		// ----- PUT /me/profile and PUT /users/me -----
		if (req.method === "PUT" && (path === "/me/profile" || path === "/users/me")) {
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
			if (typeof body?.statusPreset === "string") {
				if (!STATUS_PRESETS.has(body.statusPreset)) {
					return sendJson(res, 400, { error: "statusPreset must be online, in_class, studying, or dnd." });
				}
				user.chatV2StatusPreset = body.statusPreset;
			}
			if (typeof body?.bio === "string") {
				const v = body.bio.trim();
				if (v.length > 160) return sendJson(res, 400, { error: "bio max 160 characters." });
				user.chatV2Bio = v;
			}
			if (typeof body?.bannerColor === "string") {
				const v = body.bannerColor.trim();
				if (!/^#[0-9a-fA-F]{6}$/.test(v)) return sendJson(res, 400, { error: "bannerColor must be a 6-digit hex color." });
				user.chatV2BannerColor = v;
			}
			if (typeof body?.pronouns === "string") {
				const v = body.pronouns.trim();
				if (v.length > 20) return sendJson(res, 400, { error: "pronouns max 20 characters." });
				user.chatV2Pronouns = v;
			}
			if (body?.avatarFileId !== undefined) {
				const fid = body.avatarFileId;
				const prevAvatar = user.chatV2AvatarFileId;
				if (fid === null) {
					user.chatV2AvatarFileId = null;
				} else {
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && x.kind === "image");
					if (!f) return sendJson(res, 404, { error: "Image file not found." });
					user.chatV2AvatarFileId = fid;
				}
				// Delete replaced orphan avatar file if not attached to any message or other user.
				if (prevAvatar && prevAvatar !== user.chatV2AvatarFileId) {
					const oldFile = store.files.find((x) => x.id === prevAvatar && !x.messageId);
					if (oldFile && !isAvatarFile(prevAvatar)) {
						store.files.splice(store.files.indexOf(oldFile), 1);
					}
				}
			}
			if (body?.bannerFileId !== undefined) {
				const fid = body.bannerFileId;
				const prevBanner = user.chatV2BannerFileId;
				if (fid === null) {
					user.chatV2BannerFileId = null;
				} else {
					const f = store.files.find((x) => x.id === fid && x.ownerId === me && x.kind === "image");
					if (!f) return sendJson(res, 404, { error: "Banner image file not found." });
					user.chatV2BannerFileId = fid;
				}
				if (prevBanner && prevBanner !== user.chatV2BannerFileId) {
					const oldFile = store.files.find((x) => x.id === prevBanner && !x.messageId);
					if (oldFile && !isAvatarFile(prevBanner)) {
						store.files.splice(store.files.indexOf(oldFile), 1);
					}
				}
			}
			saveDb();
			const updated = userShape(me);
			notifyChannel({ type: "member-updated", user: updated });
			return sendJson(res, 200, { user: updated });
		}

		// ----- POST /messages/:id/report -----
		const reportMatch = path.match(/^\/messages\/([^/]+)\/report$/);
		if (req.method === "POST" && reportMatch) {
			if (rateLimited("chatv2-report:" + me, 10, 10 * 60 * 1000)) {
				return sendJson(res, 429, { error: "Too many reports. Please wait." });
			}
			const msg = store.messages.find((m) => m.id === reportMatch[1] && !m.deleted) ||
			            store.dmMessages.find((m) => m.id === reportMatch[1] && !m.deleted);
			if (!msg || !canAccessMessage(store, msg, me)) return sendJson(res, 404, { error: "Message not found." });
			const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
			if (!reason) return sendJson(res, 400, { error: "Provide a reason." });
			if (store.reports.some((r) => r.messageId === msg.id && r.reporter === me && r.status === "open")) {
				return sendJson(res, 200, { ok: true, already: true });
			}
			const report = { id: newId(), messageId: msg.id, reporter: me, reason, createdAt: Date.now(), status: "open" };
			store.reports.push(report);
			saveDb();
			return sendJson(res, 201, { report: { id: report.id } });
		}

		// ----- GET /voice -----
		if (req.method === "GET" && path === "/voice") {
			return sendJson(res, 200, { rooms: getVoiceRoomsSnapshot() });
		}

		// ----- GET /mod/automod & PUT /mod/automod -----
		if (req.method === "GET" && path === "/mod/automod") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			return sendJson(res, 200, { automod: store.automod });
		}
		if (req.method === "PUT" && path === "/mod/automod") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const next = { ...store.automod };
			if (body?.customPhrases !== undefined) {
				if (!Array.isArray(body.customPhrases)) return sendJson(res, 400, { error: "customPhrases must be an array." });
				next.customPhrases = body.customPhrases
					.filter((x) => typeof x === "string")
					.map((x) => x.trim())
					.filter(Boolean)
					.slice(0, 50);
			}
			if (body?.customRegexes !== undefined) {
				if (!Array.isArray(body.customRegexes)) return sendJson(res, 400, { error: "customRegexes must be an array." });
				next.customRegexes = body.customRegexes
					.filter((x) => typeof x === "string")
					.map((x) => x.trim())
					.filter(Boolean)
					.slice(0, 50);
			}
			if (body?.spamThreshold !== undefined) {
				const n = Number(body.spamThreshold);
				if (!Number.isFinite(n) || n < 2 || n > 20) return sendJson(res, 400, { error: "spamThreshold must be 2–20." });
				next.spamThreshold = Math.floor(n);
			}
			if (body?.burstLimit !== undefined) {
				const n = Number(body.burstLimit);
				if (!Number.isFinite(n) || n < 2 || n > 50) return sendJson(res, 400, { error: "burstLimit must be 2–50." });
				next.burstLimit = Math.floor(n);
			}
			if (body?.autoMuteMinutes !== undefined) {
				const n = Number(body.autoMuteMinutes);
				if (!Number.isFinite(n) || n < 1 || n > 43200) return sendJson(res, 400, { error: "autoMuteMinutes must be 1–43200." });
				next.autoMuteMinutes = Math.floor(n);
			}
			store.automod = next;
			setCustomFilterConfig({ phrases: next.customPhrases, regexes: next.customRegexes });
			logModAudit(store, { by: me, action: "automod-updated", detail: `${next.customPhrases.length} phrases, ${next.customRegexes.length} regexes` });
			saveDb();
			return sendJson(res, 200, { automod: store.automod });
		}

		// ----- GET /mod/reports -----
		if (req.method === "GET" && path === "/mod/reports") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const reports = store.reports
				.filter((r) => r.status === "open")
				.map((r) => ({
					...r,
					reporterId: r.reporter,
					reporter: userShape(r.reporter),
					message: msgShape(
						store.messages.find((m) => m.id === r.messageId) ||
						store.dmMessages.find((m) => m.id === r.messageId)
					),
				}));
			return sendJson(res, 200, { reports });
		}

		// ----- GET /mod/punishments (active mutes & bans) -----
		if (req.method === "GET" && path === "/mod/punishments") {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const now = Date.now();
			const mutes = Object.entries(store.mutes || {})
				.filter(([, v]) => v && v.until > now)
				.map(([userId, v]) => ({ userId, user: userShape(userId), until: v.until }));
			const bans = Object.entries(store.bans || {})
				.filter(([, v]) => v && (v.until === null || v.until > now))
				.map(([userId, v]) => ({ userId, user: userShape(userId), until: v.until }));
			return sendJson(res, 200, { mutes, bans });
		}

		// ----- POST /mod/reports/:id/resolve -----
		const modReportMatch = path.match(/^\/mod\/reports\/([^/]+)\/resolve$/);
		if (req.method === "POST" && modReportMatch) {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const report = store.reports.find((r) => r.id === modReportMatch[1]);
			if (!report) return sendJson(res, 404, { error: "Report not found." });
			const action = body?.action;
			if (!["dismiss", "delete", "mute"].includes(action)) return sendJson(res, 400, { error: "action must be dismiss, delete, or mute." });
			const msg = store.messages.find((m) => m.id === report.messageId) ||
			            store.dmMessages.find((m) => m.id === report.messageId);
			if (action === "mute" && msg) {
				if (isAdminAccount(msg.author)) return sendJson(res, 403, { error: "Cannot mute an administrator." });
				const rawMin = body?.minutes === undefined ? 30 : Number(body.minutes);
				if (!Number.isFinite(rawMin) || rawMin <= 0 || rawMin > 43200) {
					return sendJson(res, 400, { error: "minutes must be a positive number (max 43200)." });
				}
				store.mutes[msg.author] = { until: Date.now() + rawMin * 60 * 1000 };
				logModAudit(store, { by: me, action: "mute", target: msg.author, detail: `${rawMin} min via report ${report.id}` });
			}
			report.status = "resolved";
			report.resolvedBy = me;
			report.resolvedAt = Date.now();
			report.resolution = action;
			if (action === "delete" && msg && !msg.deleted) {
				deleteMessageAndFiles(store, msg, me);
			}
			logModAudit(store, { by: me, action: `report-${action}`, target: report.messageId });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST & DELETE /mod/users/:id/mute -----
		const muteMatch = path.match(/^\/mod\/users\/([^/]+)\/mute$/);
		if (req.method === "POST" && muteMatch) {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const target = (safeDecode(muteMatch[1]) || "").toLowerCase();
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			if (isAdminAccount(target)) return sendJson(res, 403, { error: "Cannot mute an administrator." });
			const minutes = Number(body?.minutes);
			if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 43200) {
				return sendJson(res, 400, { error: "minutes required (positive number, max 43200)." });
			}
			store.mutes[target] = { until: Date.now() + minutes * 60 * 1000 };
			logModAudit(store, { by: me, action: "mute", target, detail: `${minutes} min` });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}
		if (req.method === "DELETE" && muteMatch) {
			if (!mod) return sendJson(res, 403, { error: "Moderators only." });
			const target = (safeDecode(muteMatch[1]) || "").toLowerCase();
			delete store.mutes[target];
			logModAudit(store, { by: me, action: "unmute", target });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST & DELETE /mod/users/:id/ban -----
		const banMatch = path.match(/^\/mod\/users\/([^/]+)\/ban$/);
		if (req.method === "POST" && banMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const target = (safeDecode(banMatch[1]) || "").toLowerCase();
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			if (isAdminAccount(target)) return sendJson(res, 403, { error: "Cannot ban an administrator." });
			const rawMin = body?.minutes;
			let until = null;
			if (rawMin !== null && rawMin !== undefined && rawMin !== "") {
				const minutes = Number(rawMin);
				if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 525600) {
					return sendJson(res, 400, { error: "minutes must be a positive number or null for permanent." });
				}
				until = Date.now() + minutes * 60 * 1000;
			}
			store.bans[target] = { until };
			logModAudit(store, { by: me, action: "ban", target, detail: until === null ? "permanent" : `${rawMin} min` });
			saveDb();
			disconnectUser(target);
			return sendJson(res, 200, { ok: true });
		}
		if (req.method === "DELETE" && banMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const target = (safeDecode(banMatch[1]) || "").toLowerCase();
			delete store.bans[target];
			logModAudit(store, { by: me, action: "unban", target });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /mod/kick -----
		if (req.method === "POST" && path === "/mod/kick") {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators only." });
			const target = typeof body?.userId === "string" ? body.userId.trim().toLowerCase() : "";
			if (!target) return sendJson(res, 400, { error: "userId required." });
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			if (isAdminAccount(target)) return sendJson(res, 403, { error: "Cannot kick an administrator." });
			const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 200) : "";
			disconnectUser(target);
			logModAudit(store, { by: me, action: "kick", target, detail: reason || undefined });
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- POST /mod/purge-user -----
		if (req.method === "POST" && path === "/mod/purge-user") {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators only." });
			const target = typeof body?.userId === "string" ? body.userId.trim().toLowerCase() : "";
			if (!target) return sendJson(res, 400, { error: "userId required." });
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			if (isAdminAccount(target)) return sendJson(res, 403, { error: "Cannot purge an administrator." });
			const channelId = typeof body?.channelId === "string" && body.channelId.trim() ? body.channelId.trim() : null;
			const matching = store.messages.filter((m) => !m.deleted && m.author === target && (!channelId || m.channelId === channelId));
			const toDelete = matching.slice(-100);
			for (const m of toDelete) {
				deleteMessageAndFiles(store, m, me);
			}
			const removed = toDelete.length;
			logModAudit(store, { by: me, action: "purge-user", target, detail: `${removed} message(s)${channelId ? ` in #${channelId}` : ""}` });
			saveDb();
			return sendJson(res, 200, { ok: true, removed });
		}

		// ----- GET /admin/audit -----
		if (req.method === "GET" && path === "/admin/audit") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			return sendJson(res, 200, { entries: store.auditLog.slice(0, 200) });
		}

		// ----- POST /admin/purge -----
		if (req.method === "POST" && path === "/admin/purge") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const scope = body?.scope || "channels"; // "channels" | "dms" | "all"
			const channelId = typeof body?.channelId === "string" ? body.channelId : null;
			const keepPinned = body?.keepPinned === true;
			let removedCount = 0;

			if (scope === "channels" || scope === "all") {
				const kept = [];
				const removedIds = new Set();
				for (const m of store.messages) {
					const matchesChannel = !channelId || m.channelId === channelId;
					if (matchesChannel && !(keepPinned && m.pinned)) {
						removedIds.add(m.id);
						removedCount += 1;
					} else {
						kept.push(m);
					}
				}
				store.messages = kept;
				store.files = store.files.filter((f) => !(f.messageId && removedIds.has(f.messageId)));
			}
			if (scope === "dms" || scope === "all") {
				const removedIds = new Set(store.dmMessages.map((m) => m.id));
				removedCount += removedIds.size;
				store.dmMessages = [];
				store.dms = {};
				store.readReceipts = {};
				store.files = store.files.filter((f) => !(f.messageId && removedIds.has(f.messageId)));
			}
			if (scope === "all") {
				store.reports = [];
			}
			logModAudit(store, { by: me, action: "manual-purge", detail: `${scope}${channelId ? "#" + channelId : ""} (${removedCount} messages)` });
			audit(me, "chat-v2-manual-purge", `${scope} (${removedCount})`);
			saveDb();
			notifyChannel({ type: "purge" });
			return sendJson(res, 200, { ok: true, removed: removedCount });
		}

		// ----- #5 Custom Chat Emojis & Stickers -----
		if (req.method === "GET" && path === "/emojis") {
			return sendJson(res, 200, { emojis: store.customEmojis || [] });
		}
		if (req.method === "POST" && path === "/emojis") {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators or admins only." });
			const name = typeof body?.name === "string" ? body.name.trim().toLowerCase() : "";
			if (!/^[a-z0-9_]{2,24}$/.test(name)) {
				return sendJson(res, 400, { error: "Emoji name must be 2–24 characters [a-z0-9_]." });
			}
			const urlStr = typeof body?.url === "string" ? body.url.trim() : "";
			const isValidEmojiUrl =
				urlStr.startsWith("https://") ||
				urlStr.startsWith("data:image/") ||
				/^\/api\/v2\/chat\/files\/[a-zA-Z0-9_-]+$/.test(urlStr);
			if (!urlStr || !isValidEmojiUrl) {
				return sendJson(res, 400, { error: "Emoji URL must start with https://, data:image/, or /api/v2/chat/files/." });
			}
			if (urlStr.length > 250 * 1024) {
				return sendJson(res, 400, { error: "Emoji URL/data exceeds 250KB limit." });
			}
			if ((store.customEmojis || []).length >= 100) {
				return sendJson(res, 400, { error: "Maximum 100 custom emojis/stickers reached." });
			}
			if ((store.customEmojis || []).some((e) => e.name === name)) {
				return sendJson(res, 409, { error: "Emoji name already exists." });
			}
			const type = body?.type === "sticker" ? "sticker" : "emoji";
			const emoji = { id: newId(), name, url: urlStr, type, createdBy: me, createdAt: Date.now() };
			store.customEmojis.push(emoji);
			logModAudit(store, { by: me, action: "emoji-created", target: emoji.id, detail: `${type}:${name}` });
			saveDb();
			notifyChannel({ type: "emojis-updated", emojis: store.customEmojis });
			return sendJson(res, 201, { emoji });
		}
		const emojiDelMatch = path.match(/^\/emojis\/([^/]+)$/);
		if (req.method === "DELETE" && emojiDelMatch) {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators or admins only." });
			const id = safeDecode(emojiDelMatch[1]);
			const idx = (store.customEmojis || []).findIndex((e) => e.id === id);
			if (idx === -1) return sendJson(res, 404, { error: "Emoji not found." });
			const [removed] = store.customEmojis.splice(idx, 1);
			logModAudit(store, { by: me, action: "emoji-deleted", target: id, detail: removed.name });
			saveDb();
			notifyChannel({ type: "emojis-updated", emojis: store.customEmojis });
			return sendJson(res, 200, { ok: true });
		}

		// ----- #6 Scheduled Chat Messages & Reminders -----
		if (req.method === "GET" && path === "/scheduled") {
			const scheduled = (store.scheduledMessages || [])
				.filter((s) => s.author === me)
				.sort((a, b) => a.sendAt - b.sendAt);
			return sendJson(res, 200, { scheduled });
		}
		if (req.method === "POST" && path === "/scheduled") {
			const rawText = typeof body?.text === "string" ? body.text.trim() : "";
			if (!rawText || rawText.length > TEXT_MAX) {
				return sendJson(res, 400, { error: `Message must be 1–${TEXT_MAX} characters.` });
			}
			const sendAt = Number(body?.sendAt);
			if (!Number.isFinite(sendAt) || sendAt <= Date.now()) {
				return sendJson(res, 400, { error: "sendAt must be a future timestamp." });
			}
			const isReminder = !!body?.isReminder;
			const channelId = typeof body?.channelId === "string" && body.channelId.trim() ? body.channelId.trim() : null;
			const dmUserId = typeof body?.dmUserId === "string" && body.dmUserId.trim() ? body.dmUserId.trim() : null;
			if (!isReminder) {
				if (!channelId && !dmUserId) {
					return sendJson(res, 400, { error: "channelId or dmUserId required." });
				}
				if (channelId) {
					const ch = store.channels.find((c) => c.id === channelId);
					if (!ch) return sendJson(res, 404, { error: "Channel not found." });
					if (!canPost(me, ch)) return sendJson(res, 403, { error: "You cannot post in this channel." });
				}
				if (dmUserId) {
					const dmCheck = canDm(me, dmUserId);
					if (!dmCheck.ok) return sendJson(res, dmCheck.status, { error: dmCheck.error });
				}
			}
			const ownCount = (store.scheduledMessages || []).filter((s) => s.author === me).length;
			if (ownCount >= 50) return sendJson(res, 400, { error: "Maximum 50 scheduled messages/reminders." });
			const item = {
				id: newId(),
				author: me,
				channelId,
				dmUserId,
				text: rawText,
				sendAt,
				isReminder,
				createdAt: Date.now(),
			};
			store.scheduledMessages.push(item);
			saveDb();
			return sendJson(res, 201, { scheduled: item });
		}
		const schedDelMatch = path.match(/^\/scheduled\/([^/]+)$/);
		if (req.method === "DELETE" && schedDelMatch) {
			const id = safeDecode(schedDelMatch[1]);
			const idx = (store.scheduledMessages || []).findIndex((s) => s.id === id);
			if (idx === -1) return sendJson(res, 404, { error: "Scheduled item not found." });
			if (store.scheduledMessages[idx].author !== me) return sendJson(res, 403, { error: "Not allowed." });
			store.scheduledMessages.splice(idx, 1);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// ----- #9 Collaborative Whiteboard / Study Canvas -----
		const wbMatch = path.match(/^\/whiteboard\/([^/]+)$/);
		if (req.method === "GET" && wbMatch) {
			const roomId = (safeDecode(wbMatch[1]) || "").trim().slice(0, 64);
			if (!roomId) return sendJson(res, 400, { error: "Invalid roomId." });
			return sendJson(res, 200, { roomId, strokes: getWhiteboardStrokes(roomId) });
		}

		// ----- #10 Role & Channel Permission Matrix -----
		if (req.method === "GET" && path === "/roles") {
			return sendJson(res, 200, { roles: store.roles || [] });
		}
		if (req.method === "POST" && path === "/roles") {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const name = typeof body?.name === "string" ? body.name.trim() : "";
			if (!name || name.length > 32) return sendJson(res, 400, { error: "Role name required (max 32 chars)." });
			const color = typeof body?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color.trim()) ? body.color.trim() : "#99aab5";
			const icon = typeof body?.icon === "string" ? body.icon.trim().slice(0, 128) : "";
			const position = Number.isFinite(Number(body?.position)) ? Number(body.position) : (store.roles || []).length;
			const p = body?.permissions && typeof body.permissions === "object" ? body.permissions : {};
			const role = {
				id: newId(),
				name,
				color,
				icon,
				position,
				hoist: !!body?.hoist,
				permissions: {
					send: p.send !== false,
					react: p.react !== false,
					voice: p.voice !== false,
					manage: !!p.manage,
				},
				createdAt: Date.now(),
			};
			store.roles.push(role);
			logModAudit(store, { by: me, action: "role-created", target: role.id, detail: name });
			saveDb();
			notifyChannel({ type: "roles-updated", roles: store.roles });
			return sendJson(res, 201, { role });
		}
		const roleIdMatch = path.match(/^\/roles\/([^/]+)$/);
		if (req.method === "PUT" && roleIdMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const id = safeDecode(roleIdMatch[1]);
			const role = (store.roles || []).find((r) => r.id === id);
			if (!role) return sendJson(res, 404, { error: "Role not found." });
			if (typeof body?.name === "string") {
				const name = body.name.trim();
				if (!name || name.length > 32) return sendJson(res, 400, { error: "Role name required (max 32 chars)." });
				role.name = name;
			}
			if (typeof body?.color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.color.trim())) {
				role.color = body.color.trim();
			}
			if (typeof body?.icon === "string") {
				role.icon = body.icon.trim().slice(0, 128);
			}
			if (Number.isFinite(Number(body?.position))) {
				role.position = Number(body.position);
			}
			if (typeof body?.hoist === "boolean") role.hoist = body.hoist;
			if (body?.permissions && typeof body.permissions === "object") {
				const p = body.permissions;
				role.permissions = {
					send: p.send !== undefined ? !!p.send : role.permissions.send,
					react: p.react !== undefined ? !!p.react : role.permissions.react,
					voice: p.voice !== undefined ? !!p.voice : role.permissions.voice,
					manage: p.manage !== undefined ? !!p.manage : role.permissions.manage,
				};
			}
			logModAudit(store, { by: me, action: "role-updated", target: role.id, detail: role.name });
			saveDb();
			notifyChannel({ type: "roles-updated", roles: store.roles });
			return sendJson(res, 200, { role });
		}
		if (req.method === "DELETE" && roleIdMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const id = safeDecode(roleIdMatch[1]);
			const idx = (store.roles || []).findIndex((r) => r.id === id);
			if (idx === -1) return sendJson(res, 404, { error: "Role not found." });
			const [removed] = store.roles.splice(idx, 1);
			for (const u of Object.values(db().users || {})) {
				if (Array.isArray(u?.chatV2Roles)) {
					u.chatV2Roles = u.chatV2Roles.filter((rid) => rid !== id);
				}
			}
			for (const ch of store.channels || []) {
				if (ch.permissions && typeof ch.permissions === "object") {
					delete ch.permissions[id];
					if (ch.permissions.roles) delete ch.permissions.roles[id];
					if (Array.isArray(ch.permissions.allowedRoles)) {
						ch.permissions.allowedRoles = ch.permissions.allowedRoles.filter((rid) => rid !== id);
					}
				}
			}
			logModAudit(store, { by: me, action: "role-deleted", target: id, detail: removed.name });
			saveDb();
			notifyChannel({ type: "roles-updated", roles: store.roles });
			return sendJson(res, 200, { ok: true });
		}
		const userRolesMatch = path.match(/^\/users\/([^/]+)\/roles$/);
		if (req.method === "POST" && userRolesMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const target = (safeDecode(userRolesMatch[1]) || "").toLowerCase();
			const user = db().users?.[target];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			const roleIds = Array.isArray(body?.roleIds)
				? [...new Set(body.roleIds.filter((rid) => typeof rid === "string" && (store.roles || []).some((r) => r.id === rid)))]
				: [];
			user.chatV2Roles = roleIds;
			logModAudit(store, { by: me, action: "user-roles-updated", target, detail: roleIds.join(",") });
			saveDb();
			const updated = userShape(target);
			notifyChannel({ type: "member-updated", user: updated });
			return sendJson(res, 200, { user: updated });
		}
		const roleMembersMatch = path.match(/^\/roles\/([^/]+)\/members$/);
		if (req.method === "POST" && roleMembersMatch) {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators only." });
			const roleId = safeDecode(roleMembersMatch[1]);
			const role = (store.roles || []).find((r) => r.id === roleId);
			if (!role) return sendJson(res, 404, { error: "Role not found." });
			if (!admin && (role.permissions?.manage || role.name?.toLowerCase() === "admin")) {
				return sendJson(res, 403, { error: "Only admins can assign this role." });
			}
			const target = typeof body?.userId === "string" ? body.userId.trim().toLowerCase() : "";
			if (!target) return sendJson(res, 400, { error: "userId required." });
			const user = db().users?.[target];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			user.chatV2Roles ??= [];
			if (!user.chatV2Roles.includes(role.id)) user.chatV2Roles.push(role.id);
			logModAudit(store, { by: me, action: "role-member-added", target, detail: role.id });
			saveDb();
			const updated = userShape(target);
			notifyChannel({ type: "member-updated", user: updated });
			return sendJson(res, 200, { ok: true, user: updated });
		}
		const roleMemberDelMatch = path.match(/^\/roles\/([^/]+)\/members\/([^/]+)$/);
		if (req.method === "DELETE" && roleMemberDelMatch) {
			if (!mod && !admin) return sendJson(res, 403, { error: "Moderators only." });
			const roleId = safeDecode(roleMemberDelMatch[1]);
			const role = (store.roles || []).find((r) => r.id === roleId);
			if (!role) return sendJson(res, 404, { error: "Role not found." });
			if (!admin && (role.permissions?.manage || role.name?.toLowerCase() === "admin")) {
				return sendJson(res, 403, { error: "Only admins can remove this role." });
			}
			const target = (safeDecode(roleMemberDelMatch[2]) || "").toLowerCase();
			const user = db().users?.[target];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			user.chatV2Roles = (user.chatV2Roles || []).filter((rid) => rid !== role.id);
			logModAudit(store, { by: me, action: "role-member-removed", target, detail: role.id });
			saveDb();
			const updated = userShape(target);
			notifyChannel({ type: "member-updated", user: updated });
			return sendJson(res, 200, { ok: true, user: updated });
		}
		const chPermsMatch = path.match(/^\/channels\/([^/]+)\/permissions$/);
		if (req.method === "PUT" && chPermsMatch) {
			if (!admin) return sendJson(res, 403, { error: "Admins only." });
			const ch = store.channels.find((c) => c.id === chPermsMatch[1]);
			if (!ch) return sendJson(res, 404, { error: "Channel not found." });
			ch.permissions = body?.permissions && typeof body.permissions === "object" ? body.permissions : {};
			logModAudit(store, { by: me, action: "channel-permissions-updated", target: ch.id });
			saveDb();
			notifyChannel({ type: "channel-updated", channel: ch });
			return sendJson(res, 200, { channel: ch });
		}

		// ----- #11 User-to-User Blocking & Privacy Controls -----
		if (req.method === "GET" && path === "/privacy") {
			const user = db().users?.[me];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			user.chatV2Blocked ??= [];
			user.chatV2Privacy ??= { dmPolicy: "friends", friendPolicy: "everyone" };
			return sendJson(res, 200, { privacy: user.chatV2Privacy, blocked: user.chatV2Blocked });
		}
		if (req.method === "PUT" && path === "/privacy") {
			const user = db().users?.[me];
			if (!user) return sendJson(res, 404, { error: "User not found." });
			user.chatV2Blocked ??= [];
			user.chatV2Privacy ??= { dmPolicy: "friends", friendPolicy: "everyone" };
			if (body?.dmPolicy !== undefined) {
				if (!["friends", "everyone", "nobody", "none"].includes(body.dmPolicy)) {
					return sendJson(res, 400, { error: "dmPolicy must be friends, everyone, or nobody." });
				}
				user.chatV2Privacy.dmPolicy = body.dmPolicy;
			}
			if (body?.friendPolicy !== undefined) {
				if (!["everyone", "nobody", "none"].includes(body.friendPolicy)) {
					return sendJson(res, 400, { error: "friendPolicy must be everyone or nobody." });
				}
				user.chatV2Privacy.friendPolicy = body.friendPolicy;
			}
			saveDb();
			return sendJson(res, 200, { privacy: user.chatV2Privacy, blocked: user.chatV2Blocked });
		}
		const blockMatch = path.match(/^\/blocks\/([^/]+)$/);
		if (req.method === "POST" && blockMatch) {
			const target = (safeDecode(blockMatch[1]) || "").toLowerCase();
			if (!target || target === me) return sendJson(res, 400, { error: "Cannot block yourself." });
			if (!db().users?.[target]) return sendJson(res, 404, { error: "User not found." });
			const user = db().users[me];
			user.chatV2Blocked ??= [];
			if (!user.chatV2Blocked.includes(target)) user.chatV2Blocked.push(target);
			store.friendRequests = store.friendRequests.filter((r) => !((r.from === me && r.to === target) || (r.from === target && r.to === me)));
			saveDb();
			return sendJson(res, 200, { ok: true, blocked: user.chatV2Blocked });
		}
		if (req.method === "DELETE" && blockMatch) {
			const target = (safeDecode(blockMatch[1]) || "").toLowerCase();
			const user = db().users?.[me];
			if (user && Array.isArray(user.chatV2Blocked)) {
				user.chatV2Blocked = user.chatV2Blocked.filter((x) => x !== target);
			}
			saveDb();
			return sendJson(res, 200, { ok: true, blocked: user?.chatV2Blocked || [] });
		}

		return false;
	}

	return { handle, wss, handleUpload, disconnectUser, notifyChannel };
}
