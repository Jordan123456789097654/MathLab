// server/chat-v2/store.js
// Data-access helpers and shape definitions for the chat-v2 namespace.
import crypto from "node:crypto";

export const DEFAULT_CHANNELS = [
	{ id: "general", name: "general", topic: "General discussion", postMode: "all", slowmodeSeconds: 0 },
	{ id: "off-topic", name: "off-topic", topic: "Off-topic chat", postMode: "all", slowmodeSeconds: 0 },
	{ id: "announcements", name: "announcements", topic: "Announcements", postMode: "admins", slowmodeSeconds: 0 },
];

// Return (and lazily-initialise) the chatV2 namespace.
export function data(getDb) {
	const db = getDb();
	if (!db.chatV2) {
		db.chatV2 = {
			channels: DEFAULT_CHANNELS.map((c) => ({ ...c })),
			messages: [],       // channel messages
			dmMessages: [],     // DM messages
			dms: {},            // { [dmId]: { id, members: [a,b], createdAt, lastMessageAt } }
			files: [],          // { id, name, mime, kind, size, data: base64, ownerId, messageId?, dmId? }
			friends: {},        // { [userId]: [userId, ...] }  — bidirectional
			friendRequests: [], // { id, from, to, createdAt }   — pending only
			reports: [],
			auditLog: [],
			mutes: {},          // { [userId]: { until: number } }  — 0/missing = not muted
			bans: {},           // { [userId]: { until: number|null } } — null = permanent
			readReceipts: {},   // { [dmId]: { [userId]: lastReadAt } }
			automod: { customPhrases: [], customRegexes: [], spamThreshold: 3, burstLimit: 6, autoMuteMinutes: 5 },
			customEmojis: [],
			scheduledMessages: [],
			roles: [],
			lastPurgeWeek: null,
		};
	}
	const v2 = db.chatV2;
	v2.channels       ??= DEFAULT_CHANNELS.map((c) => ({ ...c }));
	for (const ch of v2.channels) {
		ch.slowmodeSeconds = ch.slowmodeSeconds || 0;
	}
	v2.messages       ??= [];
	v2.dmMessages     ??= [];
	v2.dms            ??= {};
	v2.files          ??= [];
	v2.friends        ??= {};
	v2.friendRequests ??= [];
	v2.reports        ??= [];
	v2.auditLog       ??= [];
	v2.mutes          ??= {};
	v2.bans           ??= {};
	v2.readReceipts   ??= {};
	v2.automod        ??= { customPhrases: [], customRegexes: [], spamThreshold: 3, burstLimit: 6, autoMuteMinutes: 5 };
	v2.customEmojis      ??= [];
	v2.scheduledMessages ??= [];
	v2.roles             ??= [];
	return v2;
}

export function ensureChatV2(db) {
	return data(() => db);
}

export function newId() {
	return crypto.randomBytes(8).toString("hex");
}

// Canonical DM key from two user IDs (order-independent).
export function dmKey(a, b) {
	return [a, b].sort().join(":");
}

function htmlEscape(s) {
	return String(s)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

// Convert the markdown subset to safe HTML.
// Escapes everything first; then applies patterns on the escaped text.
export function renderMarkdown(raw) {
	if (!raw) return "";
	// Split on code blocks and inline code first so we don't process markdown inside them.
	const parts = raw.split(/(```[\s\S]*?```|`[^`\n]+`)/);

	const result = parts.map((part, i) => {
		if (i % 2 === 1) {
			// Code segment — just escape HTML and wrap.
			if (part.startsWith("```")) {
				const inner = htmlEscape(part.slice(3, -3));
				return `<pre><code>${inner}</code></pre>`;
			}
			return `<code>${htmlEscape(part.slice(1, -1))}</code>`;
		}
		// Regular text: escape, protect links first so emphasis regexes don't mangle URLs containing '*'.
		let html = htmlEscape(part);
		const links = [];
		html = html.replace(/\[([^\]]*)\]\(([^)]*)\)/g, (_, text, url) => {
			const rawUrl = url.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
			// Only allow http/https; for any other scheme, render as plain text to prevent injection.
			if (!/^https?:\/\//i.test(rawUrl)) return text;
			const token = `\x01LINK${links.length}\x01`;
			links.push(`<a href="${htmlEscape(rawUrl)}" target="_blank" rel="noopener noreferrer">${text}</a>`);
			return token;
		});
		// Bold (**text**)
		html = html.replace(/\*\*(.+?)\*\*/gs, (_, t) => `<strong>${t}</strong>`);
		// Italic (*text*) — not preceded/followed by another *
		html = html.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/gs, (_, t) => `<em>${t}</em>`);
		// Restore link placeholders.
		html = html.replace(/\x01LINK(\d+)\x01/g, (_, idx) => links[Number(idx)] || "");
		return html;
	});

	return result.join("");
}

// Public user shape.
export function publicUser(db, name, onlineSet) {
	const u = db.users?.[name] || {};
	const v2 = db.chatV2 || {};
	let role = "member";
	if (u.role === "admin") role = "admin";
	// ADMIN_EMAILS is not accessible here; callers who know should override role.
	if (u.role === "mod") role = "moderator";
	const badges = [];
	if (role === "admin" || role === "moderator") badges.push("Staff");
	if ((u.accountVersion || 0) >= 2) badges.push("Verified");
	if (u.migratedAt) badges.push("Early Migrator");
	const customRoles = Array.isArray(u.chatV2Roles)
		? u.chatV2Roles.map((rid) => (v2.roles || []).find((r) => r.id === rid)).filter(Boolean)
		: [];
	return {
		id: name,
		name,
		displayName: u.chatV2DisplayName || u.email || name,
		status: u.chatV2Status || "",
		statusPreset: u.chatV2StatusPreset || "online",
		bio: u.chatV2Bio ?? u.bio ?? "",
		bannerColor: u.chatV2BannerColor || "#5865f2",
		bannerFileId: u.chatV2BannerFileId || null,
		badges,
		pronouns: u.chatV2Pronouns || "",
		avatarFileId: u.chatV2AvatarFileId || null,
		role,
		roles: customRoles.map((r) => r.id),
		customRoles,
		online: onlineSet ? onlineSet.has(name) : false,
	};
}

// Public file shape (without data).
export function publicFile(f) {
	if (!f) return null;
	return { id: f.id, name: f.name, mime: f.mime, kind: f.kind, size: f.size };
}

// Public message shape.
export function publicMessage(msg, v2Files, db, onlineSet, roleOverride) {
	if (!msg) return null;
	if (msg.deleted) {
		return { id: msg.id, channelId: msg.channelId, dmId: msg.dmId, deleted: true, deletedBy: msg.deletedBy || null, author: msg.author, createdAt: msg.createdAt };
	}
	const files = v2Files || [];
	const attachments = (msg.attachments || []).map((id) => publicFile(files.find((f) => f.id === id))).filter(Boolean);
	const authorUser = publicUser(db, msg.author, onlineSet);
	if (roleOverride && roleOverride[msg.author]) {
		authorUser.role = roleOverride[msg.author];
		if (["admin", "owner", "moderator"].includes(authorUser.role) && !authorUser.badges.includes("Staff")) {
			authorUser.badges.unshift("Staff");
		}
	}
	let replyTo = null;
	if (msg.replyTo) {
		const replyAuthorName = typeof msg.replyTo.author === "string" ? msg.replyTo.author : msg.replyTo.author?.id || msg.replyTo.author?.name || "";
		const replyAuthorObj = replyAuthorName ? publicUser(db, replyAuthorName, onlineSet) : null;
		replyTo = {
			id: msg.replyTo.id,
			author: replyAuthorObj || msg.replyTo.author,
			text: msg.replyTo.text || "",
		};
	}
	return {
		id: msg.id,
		channelId: msg.channelId || undefined,
		dmId: msg.dmId || undefined,
		author: authorUser,
		text: msg.text,
		html: msg.html,
		replyTo,
		threadParentId: msg.threadParentId || null,
		poll: msg.poll || null,
		attachments,
		embeds: Array.isArray(msg.embeds) ? msg.embeds : [],
		reactions: msg.reactions || {},
		pinned: !!msg.pinned,
		editedAt: msg.editedAt || null,
		createdAt: msg.createdAt,
		filtered: !!msg.filtered,
		mentionsEveryone: !!msg.mentionsEveryone,
	};
}
