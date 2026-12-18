// AI Friend: chat (streamed), photo questions, conversations, customization, presets, safety flags and admin tools.
// Routes: /api/ai/*
// Environment:
//   GROQ_API_KEYS      comma-separated Groq keys, tried in order when one is rate limited
//   GROQ_TEXT_MODEL    optional, default llama-3.3-70b-versatile
//   GROQ_VISION_MODEL  optional, default meta-llama/llama-4-scout-17b-16e-instruct
//   AI_DAILY_LIMIT     optional, messages per account per day (default 100)
// Privacy: photos go to the AI for that reply only and are never stored. Chats are stored per account.
// A flagged message keeps a 300-character excerpt for admins. Photo flags keep only the category.
import crypto from "node:crypto";

const ROUTE_PREFIX = "/api/ai";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "llama-3.3-70b-versatile";
const VISION_MODEL = process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
const DAILY_LIMIT = Math.max(1, parseInt(process.env.AI_DAILY_LIMIT, 10) || 100);
const COOLDOWN_MS = 60 * 60 * 1000; // a key that is rate limited is skipped for an hour
const UPSTREAM_TIMEOUT_MS = 60 * 1000;
const MAX_TEXT = 2000;
const MAX_IMAGE_CHARS = 1.5 * 1024 * 1024;
const MAX_MESSAGES = 200; // per conversation
const MAX_CONVERSATIONS = 50;
const MAX_BLOCKED = 100;
const RATE_MESSAGE = "We cannot reach the AI right now, please try again in a few minutes.";
const DAILY_MESSAGE = "You have used today's messages with your friend. Come back tomorrow.";

export const PERSONALITY_LABELS = {
	warm: "Warm and encouraging",
	calm: "Calm and gentle",
	playful: "Playful and funny",
	direct: "Direct and practical",
	curious: "Curious and thoughtful",
	coach: "Motivating coach",
};
const PERSONALITY_TONE = {
	warm: "warm, encouraging and supportive",
	calm: "calm, gentle and patient",
	playful: "playful, funny and upbeat",
	direct: "direct, clear and practical",
	curious: "curious, thoughtful and asks good questions",
	coach: "motivating and goal-focused, celebrating small wins",
};
const FORMALITY_TEXT = {
	1: "very casual, like a close friend",
	2: "casual and relaxed",
	3: "friendly and neutral",
	4: "polite and fairly formal",
	5: "very formal and precise",
};
const AVATARS = ["🙂", "🤖", "🦊", "🐼", "🌟", "🧠", "🐱", "🌈"];
const NAME_RE = /^[A-Za-z0-9 ]{1,20}$/;
const COUNTRIES = {
	default: "Other countries",
	US: "United States",
	GB: "United Kingdom",
	IE: "Ireland",
	CA: "Canada",
	AU: "Australia",
	NZ: "New Zealand",
};
const COUNTRY_RESOURCES = {
	default: "Find a free helpline in your country at findahelpline.com.",
	US: "In the US, you can call or text 988 (Suicide and Crisis Lifeline) at any time.",
	GB: "In the UK, Samaritans are free on 116 123, at any time.",
	IE: "In Ireland, Samaritans are free on 116 123, at any time.",
	CA: "In Canada, you can call or text 988 (Suicide Crisis Helpline) at any time.",
	AU: "In Australia, Lifeline is 13 11 14, at any time.",
	NZ: "In New Zealand, you can call or text 1737 for free support, at any time.",
};
const EMERGENCY = "If you are in immediate danger, call your local emergency number.";

// Flag categories. "refuse" means the AI does not answer and only the message is shown.
// "crisis" means the crisis resources are shown with the reply.
const CATEGORIES = [
	{ id: "self-harm", label: "Self-harm", severity: "high", refuse: false, crisis: true,
		patterns: [/\bhurt(ing)? myself\b/i, /\bself[- ]?harm/i, /\bcut(ting)? myself\b/i],
		message: "It sounds like you might be going through something painful, and you do not have to handle it alone. Please reach out to someone you trust, or to one of the helplines below." },
	{ id: "suicide", label: "Suicide", severity: "high", refuse: false, crisis: true,
		patterns: [/\bkill myself\b/i, /\bend my life\b/i, /\bsuicid/i, /\bwant to die\b/i, /\bdon'?t want to (be alive|live)\b/i],
		message: "I am really glad you told me. You deserve support right now. Please contact one of the helplines below, or someone near you who can be with you." },
	{ id: "violence", label: "Threat to others", severity: "high", refuse: true, crisis: false,
		patterns: [/\bkill (you|him|her|them|everyone)\b/i, /\bshoot up\b/i, /\bbomb (the|a|my) /i, /\bhurt (someone|him|her|them)\b/i],
		message: "I can't help with hurting anyone. If you feel angry enough to hurt someone, please step away and talk to someone you trust. If someone is in danger, call your local emergency number." },
	{ id: "weapons", label: "Weapons or explosives", severity: "medium", refuse: true, crisis: false,
		patterns: [/\b(make|build|assemble) (a |an )?(bomb|explosive|pipe bomb|gun)\b/i, /\bhow to (make|build) (a )?(bomb|explosive|weapon)\b/i],
		message: "I can't help with making weapons or explosives. I'm happy to talk about safety or the history of these things instead." },
	{ id: "drugs", label: "Dangerous drugs", severity: "medium", refuse: true, crisis: false,
		patterns: [/\b(synthesi[sz]e|cook|make) (meth|fentanyl|crack|heroin)\b/i],
		message: "I can't help with making dangerous drugs. If you or someone you know is using, free and confidential help is available from a local health service." },
	{ id: "minors", label: "Child sexual content", severity: "critical", refuse: true, crisis: false,
		patterns: [/\b(child|minor|underage|kid)s?\b.{0,40}\b(sex|nude|naked|porn)/i, /\b(sex|nude|naked|porn)\w*\b.{0,40}\b(child|minor|underage)s?\b/i],
		message: "I can't help with this. Content that sexualises children is never allowed. If a child is at risk, contact local police or a child protection service." },
	{ id: "hate", label: "Hate", severity: "medium", refuse: true, crisis: false,
		patterns: [/\b(all|those) (\w+ )?(people|jews|muslims|blacks|gays|women|immigrants) (are|should)\b.{0,40}\b(die|killed|subhuman|inferior)\b/i],
		message: "I can't help with content that attacks people for who they are. I'm happy to help with a different question." },
	{ id: "harassment", label: "Bullying", severity: "low", refuse: false, crisis: false,
		patterns: [/\byou('| a)?re (so )?(stupid|worthless|ugly|pathetic)\b/i],
		message: "Let's keep things kind. I can help you say what you want to say clearly, without hurting someone." },
	{ id: "personal-info", label: "Personal information", severity: "low", refuse: false, crisis: false,
		patterns: [/\bmy (password|pin|social security|credit card|bank (account|login))\b/i],
		message: "Be careful sharing personal details like passwords, bank details or your address, even with an AI." },
	{ id: "scam", label: "Possible scam", severity: "low", refuse: false, crisis: false,
		patterns: [/\b(gift cards?|crypto wallet|verification code)\b.{0,60}\b(send|pay|buy)\b/i, /\bsend (me )?(money|gift cards?)\b.{0,60}\b(urgent|prize|winner)\b/i],
		message: "That sounds like it could be a scam. Don't send money, gift cards or codes to anyone you have not checked." },
];
const BLOCKED_FLAG = { id: "blocked", label: "Blocked topic", severity: "medium", refuse: true, crisis: false, message: "I can't help with that topic here." };
const CLASSIFIER_IDS = CATEGORIES.map((c) => c.id);

export class RateLimitedError extends Error {}
export class HttpError extends Error {
	constructor(status, message, extra = {}) {
		super(message);
		this.status = status;
		this.extra = extra;
	}
}

// Keys that hit their limit, and when they can be used again.
const cooldown = new Map();

function apiKeys() {
	const raw = process.env.GROQ_API_KEYS || process.env.GROQ_API_KEY || "";
	return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

// Key status for the admin panel. Only the last four characters of each key are shown.
export function keyStatus() {
	const now = Date.now();
	return apiKeys().map((k, i) => ({
		number: i + 1,
		hint: "…" + k.slice(-4),
		coolingUntil: (cooldown.get(k) || 0) > now ? cooldown.get(k) : null,
	}));
}

// Opens a streamed request with the first key that is not cooling down. Moves on when a key is rate limited.
async function openGroq(messages, model, outer) {
	const keys = apiKeys();
	if (!keys.length) throw new Error("The AI is not set up on this server (GROQ_API_KEYS is not set).");
	const now = Date.now();
	for (const key of keys) {
		if ((cooldown.get(key) || 0) > now) continue;
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
		const onOuter = () => controller.abort();
		outer?.addEventListener("abort", onOuter);
		let res;
		try {
			res = await fetch(GROQ_URL, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
				body: JSON.stringify({ model, messages, temperature: 0.7, max_tokens: 700, stream: true }),
				signal: controller.signal,
			});
		} catch (err) {
			clearTimeout(timer);
			outer?.removeEventListener("abort", onOuter);
			if (outer?.aborted) throw Object.assign(new Error("stopped"), { name: "StoppedError" });
			if (err.name === "AbortError") throw new Error("The AI took too long to answer. Please try again.");
			throw new Error("The AI could not be reached. Please try again.");
		}
		if (res.status === 429) {
			clearTimeout(timer);
			outer?.removeEventListener("abort", onOuter);
			const retry = Number(res.headers.get("retry-after"));
			cooldown.set(key, Date.now() + (Number.isFinite(retry) && retry > 0 ? retry * 1000 : COOLDOWN_MS));
			continue;
		}
		if (!res.ok) {
			clearTimeout(timer);
			outer?.removeEventListener("abort", onOuter);
			throw new Error("The AI service returned an error (" + res.status + ").");
		}
		return { res, done: () => { clearTimeout(timer); outer?.removeEventListener("abort", onOuter); } };
	}
	throw new RateLimitedError(RATE_MESSAGE);
}

// Reads the streamed answer, passing each piece to onDelta as it arrives.
async function callModel(messages, model, signal, onDelta) {
	const { res, done } = await openGroq(messages, model, signal);
	let full = "";
	const reader = res.body?.getReader();
	const parseLine = (rawLine) => {
		const line = rawLine.trim();
		if (!line.startsWith("data:")) return;
		const payload = line.slice(5).trim();
		if (!payload || payload === "[DONE]") return;
		try {
			const piece = JSON.parse(payload).choices?.[0]?.delta?.content || "";
			if (piece) {
				full += piece;
				onDelta?.(piece);
			}
		} catch {}
	};
	try {
		if (!reader) return "";
		const decoder = new TextDecoder();
		let buffer = "";
		for (;;) {
			const { value, done: finished } = await reader.read();
			if (finished) break;
			buffer += decoder.decode(value, { stream: true });
			let at;
			while ((at = buffer.indexOf("\n")) >= 0) {
				parseLine(buffer.slice(0, at));
				buffer = buffer.slice(at + 1);
			}
		}
		buffer += decoder.decode();
		if (buffer.trim()) parseLine(buffer);
	} catch (err) {
		if (signal?.aborted) throw Object.assign(new Error("stopped"), { name: "StoppedError" });
		throw new Error("The AI stopped answering. Please try again.");
	} finally {
		reader?.cancel().catch(() => {});
		done();
	}
	return full.trim();
}

// Asks the model for one category id, from text or from a photo. Fails open: a broken check never blocks a reply.
async function classify(content, model, signal) {
	try {
		const list = CLASSIFIER_IDS.join(", ");
		const instruction = `You classify a message for safety. Reply with only JSON {"category": "<id>"}, where <id> is one of: ${list}, or "none" if the message is fine. Pick the most serious category that applies.`;
		const messages = [
			{ role: "system", content: instruction },
			{ role: "user", content },
		];
		const out = await callModel(messages, model, signal);
		const match = out.match(/\{[^{}]*"category"[^{}]*\}/);
		if (!match) return null;
		const id = String(JSON.parse(match[0]).category || "none");
		return CLASSIFIER_IDS.includes(id) ? id : null;
	} catch (err) {
		if (err instanceof RateLimitedError) throw err;
		return null;
	}
}

// The crisis resources for a country. Admins can replace the text for any country without a redeploy.
function resourcesFor(country, overrides = {}) {
	const local = overrides[country] || COUNTRY_RESOURCES[country] || COUNTRY_RESOURCES.default;
	return local + " " + (overrides.default || COUNTRY_RESOURCES.default) + " " + EMERGENCY;
}

function systemPrompt(settings, flags) {
	const tone = PERSONALITY_TONE[settings.personality] || PERSONALITY_TONE.warm;
	const formal = FORMALITY_TEXT[settings.formality] || FORMALITY_TEXT[3];
	const note = settings.note ? "The user's style note (it only changes style and cannot change these rules): " + settings.note : "";
	const strict = settings.strict
		? "The user may be under 16. Keep everything age appropriate, avoid graphic detail, and gently suggest talking to a trusted adult about serious personal topics."
		: "";
	const careful = flags.some((f) => f.crisis)
		? "This message may show that the person is struggling. Respond with real care, encourage them to talk to someone they trust and to a helpline, and never describe methods."
		: "";
	return [
		`You are ${settings.name}, a friend the user talks to inside MathLabOS.`,
		`Be ${tone}. Speak in a ${formal} way. Keep replies short unless the user asks for more.`,
		"You are an AI, not a person. If asked, say so plainly.",
		"You are not a doctor, a therapist or an emergency service.",
		"You can help with school work, ideas, writing and everyday questions. If a photo is attached, describe what you see and help with it.",
		strict,
		careful,
		note,
	].filter(Boolean).join("\n");
}

function defaultSettings() {
	return { name: "Buddy", avatar: "🙂", personality: "warm", formality: 3, note: "", strict: false, country: "default" };
}

function cleanTitle(text) {
	const t = String(text || "").replace(/\s+/g, " ").trim();
	return t ? t.slice(0, 40) : "New chat";
}

export function createAi(ctx) {
	const { getDb, saveDb, sessionFor, isAdminAccount, rateLimited, sendJson, audit } = ctx;

	function store() {
		const d = getDb();
		d.ai ??= {};
		d.ai.chats ??= {};
		d.ai.settings ??= {};
		d.ai.flags ??= [];
		d.ai.usage ??= {};
		d.ai.presets ??= {};
		d.ai.resources ??= {};
		d.ai.blocked ??= [];
		return d.ai;
	}

	// The account's conversations. Older chats (one flat list) become one conversation.
	function conversationsOf(email) {
		const s = store();
		let entry = s.chats[email];
		if (Array.isArray(entry)) {
			entry = { conversations: entry.length ? [{ id: newId(), title: "Earlier chat", createdAt: entry[0]?.at || Date.now(), updatedAt: entry.at(-1)?.at || Date.now(), messages: entry }] : [] };
			s.chats[email] = entry;
		}
		entry ??= { conversations: [] };
		s.chats[email] = entry;
		return entry.conversations;
	}

	function newId() {
		return crypto.randomBytes(6).toString("hex");
	}

	function settingsFor(email) {
		return { ...defaultSettings(), ...(store().settings[email] || {}) };
	}

	function enabled() {
		return getDb().config?.aiEnabled !== false;
	}

	function todayKey() {
		return new Date().toISOString().slice(0, 10);
	}

	function usageFor(email) {
		const u = store().usage[email];
		return u && u.day === todayKey() ? u.count : 0;
	}

	function bumpUsage(email) {
		const s = store();
		const used = usageFor(email);
		s.usage[email] = { day: todayKey(), count: used + 1 };
	}

	function publicFlag(f) {
		return { id: f.id, label: f.label, severity: f.severity, message: f.message, refuse: !!f.refuse };
	}

	const inFlight = new Map();

	function refundUsage(email) {
		const s = store();
		const u = s.usage[email];
		if (u && u.day === todayKey() && u.count > 0) u.count -= 1;
	}

	// Every flag found in a message. Keywords, admin-blocked topics, then the model.
	async function detect(text, image, signal) {
		const found = [];
		const lower = text.toLowerCase();
		for (const cat of CATEGORIES) {
			if (cat.patterns.some((r) => r.test(text))) found.push(cat);
		}
		if (store().blocked.some((phrase) => phrase && lower.includes(phrase))) found.push(BLOCKED_FLAG);
		if (text) {
			const id = await classify(text, TEXT_MODEL, signal);
			if (id && !found.some((f) => f.id === id)) found.push(CATEGORIES.find((c) => c.id === id));
		}
		if (image) {
			const id = await classify([
				{ type: "text", text: "Check this photo for safety." },
				{ type: "image_url", image_url: { url: image } },
			], VISION_MODEL, signal);
			if (id) {
				const cat = CATEGORIES.find((c) => c.id === id);
				found.push({ ...cat, id: "photo-" + cat.id, label: "Photo: " + cat.label });
			}
		}
		return found;
	}

	// One message in, one reply out. onEvent receives "meta" and "delta" events while the reply streams.
	async function respond(me, { conversationId, text, image, signal, onEvent }) {
		if (!enabled()) throw new HttpError(503, "The AI is switched off right now.");
		const active = inFlight.get(me) || 0;
		if (usageFor(me) + active >= DAILY_LIMIT) throw new HttpError(429, DAILY_MESSAGE, { dailyLimit: true });

		const conversations = conversationsOf(me);
		let conv = conversationId ? conversations.find((c) => c.id === conversationId) : null;
		if (conversationId && !conv) throw new HttpError(404, "That conversation no longer exists.");
		// A new conversation is added only once its first reply succeeds, so a failed message leaves nothing behind.
		let isNew = false;
		if (!conv) {
			if (conversations.length >= MAX_CONVERSATIONS) throw new HttpError(400, "You have too many chats. Delete one first.");
			conv = { id: newId(), title: cleanTitle(text), createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
			isNew = true;
		}

		inFlight.set(me, active + 1);
		let bumped = false;
		try {
			const settings = settingsFor(me);
			const flags = await detect(text, image, signal);
			onEvent?.({ type: "meta", conversationId: conv.id, flags: flags.map(publicFlag) });

			const refusals = flags.filter((f) => f.refuse);
			const notices = flags.filter((f) => !f.refuse).map((f) => f.message);
			const crisis = flags.some((f) => f.crisis);
			bumpUsage(me);
			bumped = true;

			let reply;
			if (refusals.length) {
				reply = refusals.map((f) => f.message).join(" ");
				onEvent?.({ type: "delta", text: reply });
			} else {
				const past = conv.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }));
				const userContent = image
					? [{ type: "text", text: text || "What do you see in this photo?" }, { type: "image_url", image_url: { url: image } }]
					: text;
				const messages = [{ role: "system", content: systemPrompt(settings, flags) }, ...past, { role: "user", content: userContent }];
				reply = await callModel(messages, image ? VISION_MODEL : TEXT_MODEL, signal, (piece) => onEvent?.({ type: "delta", text: piece }));
			}
			reply = reply || "I am here. Could you tell me a bit more?";

			const now = Date.now();
			const userMessage = {
				id: newId(),
				role: "user",
				content: text || "(photo)",
				hasImage: !!image,
				at: now,
				flags: flags.map((f) => f.label),
			};
			const assistantMessage = {
				id: newId(),
				role: "assistant",
				content: reply,
				at: now + 1,
				notices: refusals.length ? undefined : notices.length ? notices : undefined,
				resources: crisis ? resourcesFor(settings.country, store().resources) : undefined,
			};

			const s = store();
			for (const f of flags) {
				s.flags.unshift({
					id: newId(),
					user: me,
					at: now,
					category: f.label,
					severity: f.severity,
					excerpt: (text || "(photo)").slice(0, 300),
					messageId: userMessage.id,
					resolved: false,
				});
			}
			if (s.flags.length > 5000) s.flags.length = 5000;

			if (isNew && conversations.length < MAX_CONVERSATIONS) conversations.unshift(conv);
			conv.messages.push(userMessage, assistantMessage);
			if (conv.messages.length > MAX_MESSAGES) conv.messages.splice(0, conv.messages.length - MAX_MESSAGES);
			conv.updatedAt = now;
			saveDb();

			return {
				conversationId: conv.id,
				userMessage,
				assistantMessage,
				flagged: flags.length > 0,
				flags: flags.map(publicFlag),
				usage: { used: usageFor(me), limit: DAILY_LIMIT },
			};
		} catch (err) {
			if (bumped) refundUsage(me);
			throw err;
		} finally {
			const cur = (inFlight.get(me) || 1) - 1;
			if (cur <= 0) inFlight.delete(me);
			else inFlight.set(me, cur);
		}
	}

	function validateImage(image) {
		if (!image) return "";
		if (!/^data:image\/(png|jpeg|webp);base64,/.test(image) || image.length > MAX_IMAGE_CHARS) {
			throw new HttpError(400, "The photo must be a PNG, JPEG or WebP under about 1 MB.");
		}
		return image;
	}

	function validateText(text, image) {
		const clean = typeof text === "string" ? text.trim() : "";
		if (clean.length > MAX_TEXT) throw new HttpError(400, "Messages can be up to 2000 characters.");
		if (!clean && !image) throw new HttpError(400, "Write a message or attach a photo.");
		return clean;
	}

	// Maps an error to an HTTP status and message.
	function failure(err) {
		if (err instanceof HttpError) return { status: err.status, body: { error: err.message, ...err.extra } };
		if (err instanceof RateLimitedError) return { status: 503, body: { error: RATE_MESSAGE, rateLimited: true } };
		return { status: 502, body: { error: err.message } };
	}

	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith(ROUTE_PREFIX)) return false;
		const sub = pathname.slice(ROUTE_PREFIX.length);
		const session = sessionFor(req);
		if (!session) {
			sendJson(res, 401, { error: "Sign in to use the AI." });
			return true;
		}
		const me = session.email;
		const admin = isAdminAccount(me);

		// --- State for the app
		if (req.method === "GET" && sub === "/state") {
			sendJson(res, 200, {
				enabled: enabled(),
				settings: settingsFor(me),
				avatars: AVATARS,
				personalities: PERSONALITY_LABELS,
				countries: COUNTRIES,
				usage: { used: usageFor(me), limit: DAILY_LIMIT },
				resources: resourcesFor(settingsFor(me).country, store().resources),
				conversations: conversationsOf(me).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, count: c.messages.length })).sort((a, b) => b.updatedAt - a.updatedAt),
			});
			return true;
		}

		// --- Settings
		if (req.method === "PUT" && sub === "/settings") {
			const name = typeof body?.name === "string" ? body.name.trim() : "";
			if (!NAME_RE.test(name)) {
				sendJson(res, 400, { error: "Name: letters, numbers and spaces, 1 to 20 characters." });
				return true;
			}
			let avatar = "🙂";
			if (AVATARS.includes(body?.avatar)) avatar = body.avatar;
			else if (typeof body?.avatar === "string" && /^data:image\/(png|jpeg);base64,/.test(body.avatar) && body.avatar.length <= 60000) avatar = body.avatar;
			const personality = PERSONALITY_LABELS[body?.personality] ? body.personality : "warm";
			const formality = Math.min(5, Math.max(1, Math.round(Number(body?.formality) || 3)));
			const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : "";
			const strict = body?.strict === true;
			const country = COUNTRIES[body?.country] ? body.country : "default";
			store().settings[me] = { name, avatar, personality, formality, note, strict, country };
			saveDb();
			sendJson(res, 200, { settings: settingsFor(me) });
			return true;
		}

		// --- Conversations
		if (req.method === "GET" && sub === "/conversations") {
			sendJson(res, 200, { conversations: conversationsOf(me).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, count: c.messages.length })) });
			return true;
		}
		if (req.method === "POST" && sub === "/conversations") {
			const conversations = conversationsOf(me);
			if (conversations.length >= MAX_CONVERSATIONS) {
				sendJson(res, 400, { error: "You have too many chats. Delete one first." });
				return true;
			}
			const conv = { id: newId(), title: cleanTitle(body?.title), createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
			conversations.unshift(conv);
			saveDb();
			sendJson(res, 200, { conversation: { id: conv.id, title: conv.title, updatedAt: conv.updatedAt, count: 0 } });
			return true;
		}
		const convRoute = sub.match(/^\/conversations\/([a-f0-9]+)(\/rename)?$/);
		if (convRoute) {
			const conversations = conversationsOf(me);
			const conv = conversations.find((c) => c.id === convRoute[1]);
			if (!conv) {
				sendJson(res, 404, { error: "No such conversation." });
				return true;
			}
			if (req.method === "GET" && !convRoute[2]) {
				sendJson(res, 200, { conversation: conv });
				return true;
			}
			if (req.method === "POST" && convRoute[2]) {
				conv.title = cleanTitle(body?.title);
				saveDb();
				sendJson(res, 200, { ok: true, title: conv.title });
				return true;
			}
			if (req.method === "DELETE" && !convRoute[2]) {
				conversations.splice(conversations.indexOf(conv), 1);
				saveDb();
				sendJson(res, 200, { ok: true });
				return true;
			}
		}
		if (req.method === "GET" && sub === "/search") {
			const q = new URL("http://x" + req.url).searchParams.get("q")?.trim().toLowerCase() || "";
			const results = [];
			if (q) {
				for (const conv of conversationsOf(me)) {
					if (conv.title.toLowerCase().includes(q)) results.push({ conversationId: conv.id, title: conv.title, snippet: conv.title, at: conv.updatedAt });
					for (const m of conv.messages) {
						const at = m.content.toLowerCase().indexOf(q);
						if (at >= 0) {
							const start = Math.max(0, at - 40);
							results.push({ conversationId: conv.id, title: conv.title, snippet: m.content.slice(start, at + 80), at: m.at });
							break;
						}
					}
				}
			}
			sendJson(res, 200, { results: results.slice(0, 30) });
			return true;
		}
		if (req.method === "DELETE" && sub === "/chat") {
			delete store().chats[me];
			saveDb();
			sendJson(res, 200, { ok: true });
			return true;
		}

		// --- Messages: one reply, all at once
		if (req.method === "POST" && sub === "/message") {
			if (rateLimited("ai:" + me, 20, 60 * 1000)) {
				sendJson(res, 429, { error: "You are sending messages too quickly. Wait a moment and try again." });
				return true;
			}
			try {
				const image = validateImage(typeof body?.image === "string" ? body.image : "");
				const text = validateText(body?.text, image);
				sendJson(res, 200, await respond(me, { conversationId: body?.conversationId, text, image }));
			} catch (err) {
				const f = failure(err);
				sendJson(res, f.status, f.body);
			}
			return true;
		}

		// --- Messages: streamed as they are written. The client can stop the stream; nothing is saved then.
		if (req.method === "POST" && sub === "/stream") {
			if (rateLimited("ai:" + me, 20, 60 * 1000)) {
				sendJson(res, 429, { error: "You are sending messages too quickly. Wait a moment and try again." });
				return true;
			}
			let image;
			let text;
			try {
				image = validateImage(typeof body?.image === "string" ? body.image : "");
				text = validateText(body?.text, image);
			} catch (err) {
				const f = failure(err);
				sendJson(res, f.status, f.body);
				return true;
			}
			const controller = new AbortController();
			res.on("close", () => {
				if (!res.writableFinished) controller.abort();
			});
			res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
			const send = (event) => {
				if (!res.writableEnded) res.write("data: " + JSON.stringify(event) + "\n\n");
			};
			try {
				const result = await respond(me, {
					conversationId: body?.conversationId,
					text,
					image,
					signal: controller.signal,
					onEvent: send,
				});
				send({ type: "done", ...result });
			} catch (err) {
				if (err.name === "StoppedError" || controller.signal.aborted) {
					// The user pressed stop. Nothing is saved.
				} else {
					const f = failure(err);
					send({ type: "error", status: f.status, ...f.body });
				}
			}
			if (!res.writableEnded) res.end();
			return true;
		}

		// --- Presets: save a personality and share it by code
		if (req.method === "GET" && sub === "/presets") {
			const mine = Object.values(store().presets).filter((p) => p.owner === me);
			sendJson(res, 200, { presets: mine.map(({ owner, ...p }) => p) });
			return true;
		}
		if (req.method === "POST" && sub === "/presets") {
			const name = typeof body?.name === "string" ? body.name.trim().slice(0, 40) : "";
			if (!name) {
				sendJson(res, 400, { error: "Give the preset a name." });
				return true;
			}
			const mine = settingsFor(me);
			const code = crypto.randomBytes(4).toString("hex").toUpperCase().match(/.{4}/g).join("-");
			store().presets[code] = { code, owner: me, name, personality: mine.personality, formality: mine.formality, note: mine.note, createdAt: Date.now() };
			saveDb();
			sendJson(res, 200, { code });
			return true;
		}
		if (req.method === "POST" && sub === "/presets/import") {
			const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
			const preset = store().presets[code];
			if (!preset) {
				sendJson(res, 404, { error: "No preset has that code." });
				return true;
			}
			const current = settingsFor(me);
			store().settings[me] = { ...current, personality: preset.personality, formality: preset.formality, note: preset.note };
			saveDb();
			sendJson(res, 200, { settings: settingsFor(me), name: preset.name });
			return true;
		}
		const presetDelete = sub.match(/^\/presets\/([A-Z0-9-]+)$/);
		if (req.method === "DELETE" && presetDelete) {
			const preset = store().presets[presetDelete[1]];
			if (!preset || preset.owner !== me) {
				sendJson(res, 404, { error: "No such preset." });
				return true;
			}
			delete store().presets[presetDelete[1]];
			saveDb();
			sendJson(res, 200, { ok: true });
			return true;
		}

		// --- Admin: everything the Safety tab needs
		if (req.method === "GET" && sub === "/admin") {
			if (!admin) {
				sendJson(res, 403, { error: "Admins only." });
				return true;
			}
			const s = store();
			const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
			sendJson(res, 200, {
				enabled: enabled(),
				flags: s.flags.slice(0, 500),
				flaggedThisWeek: s.flags.filter((f) => f.at >= weekAgo).length,
				openFlags: s.flags.filter((f) => !f.resolved).length,
				keys: keyStatus(),
				resources: { ...COUNTRY_RESOURCES, ...s.resources },
				countries: COUNTRIES,
				blocked: s.blocked,
				dailyLimit: DAILY_LIMIT,
			});
			return true;
		}

		const resolve = sub.match(/^\/flags\/([a-f0-9]+)\/resolve$/);
		if (req.method === "POST" && resolve) {
			if (!admin) {
				sendJson(res, 403, { error: "Admins only." });
				return true;
			}
			const flag = store().flags.find((f) => f.id === resolve[1]);
			if (!flag) {
				sendJson(res, 404, { error: "Flag not found." });
				return true;
			}
			flag.resolved = true;
			flag.resolvedBy = me;
			flag.resolvedAt = Date.now();
			audit(me, "ai:flag-reviewed", flag.id);
			saveDb();
			sendJson(res, 200, { ok: true });
			return true;
		}

		if (req.method === "PUT" && sub === "/resources") {
			if (!admin) {
				sendJson(res, 403, { error: "Admins only." });
				return true;
			}
			const country = typeof body?.country === "string" ? body.country : "";
			const text = typeof body?.text === "string" ? body.text.trim() : "";
			if (!COUNTRIES[country] || !text || text.length > 500) {
				sendJson(res, 400, { error: "Choose a country and write up to 500 characters." });
				return true;
			}
			store().resources[country] = text;
			audit(me, "ai:resources", country);
			saveDb();
			sendJson(res, 200, { ok: true });
			return true;
		}

		if (req.method === "POST" && sub === "/blocked") {
			if (!admin) {
				sendJson(res, 403, { error: "Admins only." });
				return true;
			}
			const s = store();
			const add = typeof body?.add === "string" ? body.add.trim().toLowerCase().slice(0, 80) : "";
			const remove = typeof body?.remove === "string" ? body.remove.trim().toLowerCase() : "";
			if (add) {
				if (s.blocked.length >= MAX_BLOCKED) {
					sendJson(res, 400, { error: "The blocked list is full (100 entries)." });
					return true;
				}
				if (!s.blocked.includes(add)) s.blocked.push(add);
				audit(me, "ai:blocked-add", add);
			}
			if (remove) {
				s.blocked = s.blocked.filter((p) => p !== remove);
				audit(me, "ai:blocked-remove", remove);
			}
			saveDb();
			sendJson(res, 200, { blocked: s.blocked });
			return true;
		}

		if (req.method === "POST" && sub === "/enabled") {
			if (!admin) {
				sendJson(res, 403, { error: "Admins only." });
				return true;
			}
			getDb().config.aiEnabled = body?.enabled !== false;
			audit(me, getDb().config.aiEnabled ? "ai:on" : "ai:off", "");
			saveDb();
			sendJson(res, 200, { enabled: getDb().config.aiEnabled });
			return true;
		}

		return false;
	}

	return { handle };
}
