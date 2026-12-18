// Forum server module: /api/forum
// Data keys: forum.topics (map id->topic), forum.posts (list), forum.reports (list)
import crypto from "node:crypto";

const CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];
const TITLE_MAX = 200;
const TEXT_MAX = 2000;
const IMAGES_MAX = 4;
const IMAGE_DATA_URL_MAX = 400 * 1024; // ~300 KB raw per image
const REPORTS_TO_HIDE = 5;
const POSTS_PER_MIN = 5;

function newId() {
	return crypto.randomBytes(8).toString("hex");
}

function safeString(s, max) {
	if (typeof s !== "string") return null;
	const t = s.trim();
	if (!t || t.length > max) return null;
	return t;
}

// Accepts data URIs for images or file IDs; checks ownership for file IDs.
function validateImages(images, ownerEmail, db) {
	if (!images) return [];
	if (!Array.isArray(images)) return null;
	if (images.length > IMAGES_MAX) return null;
	for (const img of images) {
		if (typeof img !== "string") return null;
		if (img.startsWith("data:")) {
			if (img.length > IMAGE_DATA_URL_MAX) return null;
			const semi = img.indexOf(";base64,");
			if (semi === -1) return null;
			const mime = img.slice(5, semi);
			if (!["image/png", "image/jpeg", "image/gif", "image/webp"].includes(mime)) return null;
			const b64 = img.slice(semi + 8);
			if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
		} else if (/^[a-f0-9]{8,64}$/.test(img)) {
			// File ID – check ownership and that it is an image.
			const fileItem = (db.files?.items || {})[img];
			if (fileItem) {
				if (fileItem.owner !== ownerEmail) return null;
				if (!fileItem.mime?.startsWith("image/")) return null;
			} else {
				// Fall back to chat upload files.
				const chatFile = (db.chat?.files || []).find((f) => f.id === img);
				if (!chatFile) return null;
				const fileOwner = chatFile.user || chatFile.owner;
				if (fileOwner !== ownerEmail) return null;
				if (!chatFile.mime?.startsWith("image/")) return null;
			}
		} else {
			return null;
		}
	}
	return images;
}

export function createForum(ctx) {
	const { getDb, saveDb, sessionFor, isModerator, rateLimited, sendJson, audit } = ctx;

	function forum() {
		const db = getDb();
		db.forum ||= {};
		db.forum.topics ||= {};
		db.forum.posts ||= [];
		db.forum.reports ||= [];
		return db.forum;
	}

	function handle(req, res, pathname, body) {
		if (!pathname.startsWith("/api/forum")) return false;

		const seg = pathname.slice("/api/forum".length);
		const session = sessionFor(req);

		// GET /api/forum/categories
		if (req.method === "GET" && seg === "/categories") {
			return sendJson(res, 200, { categories: CATEGORIES });
		}

		// GET /api/forum/topics[?category=]
		if (req.method === "GET" && seg === "/topics") {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Account pending." });
			const params = new URL("http://x" + req.url).searchParams;
			const category = params.get("category");
			const f = forum();
			const mod = isModerator(session.email);
			let topics = Object.values(f.topics);
			if (category) topics = topics.filter((t) => t.category === category);
			if (!mod) topics = topics.filter((t) => !t.hidden);
			topics.sort((a, b) => (b.lastPostAt || b.createdAt) - (a.lastPostAt || a.createdAt));
			const withCount = topics.map((t) => ({
				...t,
				replyCount: f.posts.filter((p) => p.topic === t.id && !p.deleted).length,
			}));
			return sendJson(res, 200, { topics: withCount, isMod: mod });
		}

		// GET /api/forum/topics/:id
		const topicIdMatch = seg.match(/^\/topics\/([a-f0-9]{8,64})$/);
		if (req.method === "GET" && topicIdMatch) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Account pending." });
			const f = forum();
			const topic = f.topics[topicIdMatch[1]];
			if (!topic) return sendJson(res, 404, { error: "Topic not found." });
			const mod = isModerator(session.email);
			if (topic.hidden && !mod) return sendJson(res, 404, { error: "Topic not found." });
			let posts = f.posts.filter((p) => p.topic === topic.id);
			if (!mod) {
				posts = posts
					.filter((p) => !p.deleted)
					.map((p) => (p.hidden ? { ...p, text: "[hidden by moderator]", images: [] } : p));
			}
			return sendJson(res, 200, { topic, posts, isMod: mod });
		}

		function isMuted(email) {
			const db = getDb();
			const now = Date.now();
			const u = db.users?.[email];
			if ((u?.chatMutedUntil || 0) > now) return true;
			const v2Mute = db.chatV2?.mutes?.[email];
			if (v2Mute && v2Mute.until > now) return true;
			return false;
		}

		// POST /api/forum/topics  – create a new topic
		if (req.method === "POST" && seg === "/topics") {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Account pending." });
			if (isMuted(session.email)) return sendJson(res, 403, { error: "You are currently muted and cannot post." });
			if (rateLimited("forum-post:" + session.email, POSTS_PER_MIN, 60_000)) {
				return sendJson(res, 429, { error: "Too many posts. Please wait a minute." });
			}
			if (!body) return sendJson(res, 400, { error: "Body required." });
			const { category, title, text, images } = body;
			if (!CATEGORIES.includes(category)) return sendJson(res, 400, { error: "Invalid category." });
			const cleanTitle = safeString(title, TITLE_MAX);
			if (!cleanTitle) return sendJson(res, 400, { error: "Title must be 1–200 characters." });
			const cleanText = safeString(text, TEXT_MAX);
			if (!cleanText) return sendJson(res, 400, { error: "Text must be 1–2000 characters." });
			const db = getDb();
			const imgs = validateImages(images, session.email, db);
			if (imgs === null) return sendJson(res, 400, { error: "Invalid images. Max 4 images you own." });
			const f = forum();
			const id = newId();
			const now = Date.now();
			const topic = { id, category, title: cleanTitle, author: session.email, createdAt: now, lastPostAt: now, locked: false, hidden: false };
			f.topics[id] = topic;
			const post = { id: newId(), topic: id, author: session.email, text: cleanText, images: imgs, createdAt: now, editedAt: null, hidden: false, deleted: false };
			f.posts.push(post);
			saveDb();
			return sendJson(res, 201, { topic, post });
		}

		// POST /api/forum/topics/:id/posts  – reply
		const topicPostsMatch = seg.match(/^\/topics\/([a-f0-9]{8,64})\/posts$/);
		if (req.method === "POST" && topicPostsMatch) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Account pending." });
			if (isMuted(session.email)) return sendJson(res, 403, { error: "You are currently muted and cannot reply." });
			if (rateLimited("forum-post:" + session.email, POSTS_PER_MIN, 60_000)) {
				return sendJson(res, 429, { error: "Too many posts. Please wait a minute." });
			}
			const f = forum();
			const topic = f.topics[topicPostsMatch[1]];
			if (!topic) return sendJson(res, 404, { error: "Topic not found." });
			const mod = isModerator(session.email);
			if (topic.hidden && !mod) return sendJson(res, 404, { error: "Topic not found." });
			if (topic.locked && !mod) return sendJson(res, 403, { error: "This topic is locked." });
			if (!body) return sendJson(res, 400, { error: "Body required." });
			const { text, images } = body;
			const cleanText = safeString(text, TEXT_MAX);
			if (!cleanText) return sendJson(res, 400, { error: "Text must be 1–2000 characters." });
			const db = getDb();
			const imgs = validateImages(images, session.email, db);
			if (imgs === null) return sendJson(res, 400, { error: "Invalid images." });
			const now = Date.now();
			const post = { id: newId(), topic: topic.id, author: session.email, text: cleanText, images: imgs, createdAt: now, editedAt: null, hidden: false, deleted: false };
			f.posts.push(post);
			topic.lastPostAt = now;
			saveDb();
			return sendJson(res, 201, { post });
		}

		// POST /api/forum/posts/:id/report
		const reportMatch = seg.match(/^\/posts\/([a-f0-9]{8,64})\/report$/);
		if (req.method === "POST" && reportMatch) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (session.status === "pending") return sendJson(res, 403, { error: "Account pending." });
			if (rateLimited("forum-report:" + session.email, 10, 10 * 60_000)) {
				return sendJson(res, 429, { error: "Too many reports. Please wait." });
			}
			const f = forum();
			const post = f.posts.find((p) => p.id === reportMatch[1]);
			const topic = post ? f.topics[post.topic] : null;
			if (!post || post.deleted || (topic?.hidden && !isModerator(session.email))) {
				return sendJson(res, 404, { error: "Post not found." });
			}
			const reason = typeof body?.reason === "string" ? body.reason.slice(0, 500).trim() : "";
			const alreadyReported = f.reports.some((r) => r.postId === post.id && r.reporter === session.email && r.status !== "dismissed");
			if (alreadyReported) return sendJson(res, 409, { error: "You have already reported this post." });
			f.reports.push({ id: newId(), postId: post.id, reporter: session.email, reason, status: "open", createdAt: Date.now() });
			const distinctCount = new Set(f.reports.filter((r) => r.postId === post.id && r.status !== "dismissed").map((r) => r.reporter)).size;
			if (distinctCount >= REPORTS_TO_HIDE && !post.hidden) post.hidden = true;
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// Moderator: POST /api/forum/posts/:id/(hide|unhide|delete)
		const modPostMatch = seg.match(/^\/posts\/([a-f0-9]{8,64})\/(hide|unhide|delete)$/);
		if (req.method === "POST" && modPostMatch) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isModerator(session.email)) return sendJson(res, 403, { error: "Moderator access required." });
			const f = forum();
			const post = f.posts.find((p) => p.id === modPostMatch[1]);
			if (!post) return sendJson(res, 404, { error: "Post not found." });
			const action = modPostMatch[2];
			if (action === "hide") { post.hidden = true; audit(session.email, "forum:hide-post", post.id); }
			else if (action === "unhide") {
				post.hidden = false;
				for (const r of f.reports) if (r.postId === post.id) r.status = "dismissed";
				audit(session.email, "forum:unhide-post", post.id);
			}
			else if (action === "delete") { post.deleted = true; post.hidden = true; audit(session.email, "forum:delete-post", post.id); }
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// Moderator: POST /api/forum/topics/:id/(lock|unlock|hide|unhide|delete)
		const modTopicMatch = seg.match(/^\/topics\/([a-f0-9]{8,64})\/(lock|unlock|hide|unhide|delete)$/);
		if (req.method === "POST" && modTopicMatch) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isModerator(session.email)) return sendJson(res, 403, { error: "Moderator access required." });
			const f = forum();
			const topic = f.topics[modTopicMatch[1]];
			if (!topic) return sendJson(res, 404, { error: "Topic not found." });
			const action = modTopicMatch[2];
			if (action === "lock") { topic.locked = true; audit(session.email, "forum:lock-topic", topic.id); }
			else if (action === "unlock") { topic.locked = false; audit(session.email, "forum:unlock-topic", topic.id); }
			else if (action === "hide") { topic.hidden = true; audit(session.email, "forum:hide-topic", topic.id); }
			else if (action === "unhide") { topic.hidden = false; audit(session.email, "forum:unhide-topic", topic.id); }
			else if (action === "delete") { topic.hidden = true; topic.locked = true; audit(session.email, "forum:delete-topic", topic.id); }
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		// Moderator: POST /api/forum/users/:name/mute
		const muteMatch = seg.match(/^\/users\/([^/]+)\/mute$/);
		if (req.method === "POST" && muteMatch) {
			if (!session) return sendJson(res, 401, { error: "Sign in required." });
			if (!isModerator(session.email)) return sendJson(res, 403, { error: "Moderator access required." });
			let username = "";
			try { username = decodeURIComponent(muteMatch[1]).toLowerCase(); } catch { return sendJson(res, 400, { error: "Bad username." }); }
			if (ctx.isAdminAccount?.(username)) return sendJson(res, 403, { error: "Cannot mute an administrator." });
			if (!getDb().users?.[username]) return sendJson(res, 404, { error: "User not found." });
			const rawDuration = body?.durationMs;
			const durationMs = typeof rawDuration === "number" && Number.isFinite(rawDuration) && rawDuration > 0
				? Math.min(rawDuration, 30 * 24 * 60 * 60 * 1000)
				: 24 * 60 * 60 * 1000;
			if (typeof ctx.muteUser === "function") {
				ctx.muteUser(username, durationMs);
			}
			audit(session.email, "forum:mute-user", username);
			saveDb();
			return sendJson(res, 200, { ok: true });
		}

		return false;
	}

	return { handle };
}
