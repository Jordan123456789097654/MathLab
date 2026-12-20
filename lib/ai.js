// Groq-powered AI service: key rotation with 429 cooldowns, model routing,
// daily usage limits, blocked-topic safety flags, SSE streaming, and per-user chat history.
import crypto from "node:crypto";

export const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";

export const GROQ_MODELS = [
	{ id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile", tag: "Flagship", vision: false },
	{ id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant", tag: "Fast", vision: false },
	{ id: "meta-llama/llama-4-scout-17b-16e-instruct", label: "Llama 4 Scout 17B", tag: "Vision / Screenshare", vision: true },
	{ id: "llama-3.2-90b-vision-preview", label: "Llama 3.2 90B Vision", tag: "Vision", vision: true },
	{ id: "deepseek-r1-distill-llama-70b", label: "DeepSeek R1 Distill 70B", tag: "Reasoning", vision: false },
	{ id: "qwen-qwq-32b", label: "Qwen QwQ 32B", tag: "Reasoning", vision: false },
	{ id: "gemma2-9b-it", label: "Gemma 2 9B", tag: "Compact", vision: false },
];

export const DEFAULT_AI_CONFIG = {
	enabled: true,
	defaultModel: "llama-3.3-70b-versatile",
	allowedModels: [
		"llama-3.3-70b-versatile",
		"llama-3.1-8b-instant",
		"meta-llama/llama-4-scout-17b-16e-instruct",
		"deepseek-r1-distill-llama-70b",
	],
	systemPrompt: "You are MathLab AI, a helpful, clear, and friendly assistant inside MathLabOS.",
	dailyLimit: 50,
	temperature: 0.7,
	maxTokens: 2048,
	allowScreenshare: true,
	allowImages: true,
	groqKeys: [],
	blockedTopics: [],
	flags: [],
	resources: {
		default: "If you or someone you know is struggling, call or text 988 (US/Canada) or visit findahelpline.com.",
	},
};

export const COUNTRIES = {
	default: "Other countries",
	US: "United States",
	GB: "United Kingdom",
	IE: "Ireland",
	CA: "Canada",
	AU: "Australia",
	NZ: "New Zealand",
};

const MAX_CHATS = 30;
const MAX_MESSAGES_PER_CHAT = 60;
const MAX_HISTORY_FOR_CONTEXT = 20;
const MAX_FLAGS = 500;
const MAX_BLOCKED_TOPICS = 100;
const MAX_IMAGE_CHARS = 2 * 1024 * 1024;
const DEFAULT_COOLDOWN_MS = 60 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 60 * 1000;

export function defaultAiState(existing = {}) {
	return {
		...existing,
		enabled: existing.enabled !== undefined ? Boolean(existing.enabled) : DEFAULT_AI_CONFIG.enabled,
		defaultModel: typeof existing.defaultModel === "string" && existing.defaultModel ? existing.defaultModel : DEFAULT_AI_CONFIG.defaultModel,
		allowedModels: Array.isArray(existing.allowedModels) ? existing.allowedModels : [...DEFAULT_AI_CONFIG.allowedModels],
		systemPrompt: typeof existing.systemPrompt === "string" ? existing.systemPrompt : DEFAULT_AI_CONFIG.systemPrompt,
		dailyLimit: Number.isFinite(Number(existing.dailyLimit)) && Number(existing.dailyLimit) > 0
			? Math.floor(Number(existing.dailyLimit))
			: DEFAULT_AI_CONFIG.dailyLimit,
		temperature: Number.isFinite(Number(existing.temperature))
			? Math.min(2, Math.max(0, Number(existing.temperature)))
			: DEFAULT_AI_CONFIG.temperature,
		maxTokens: Number.isFinite(Number(existing.maxTokens)) && Number(existing.maxTokens) > 0
			? Math.floor(Number(existing.maxTokens))
			: DEFAULT_AI_CONFIG.maxTokens,
		allowScreenshare: existing.allowScreenshare !== undefined ? Boolean(existing.allowScreenshare) : DEFAULT_AI_CONFIG.allowScreenshare,
		allowImages: existing.allowImages !== undefined ? Boolean(existing.allowImages) : DEFAULT_AI_CONFIG.allowImages,
		groqKeys: Array.isArray(existing.groqKeys) ? existing.groqKeys : [],
		blockedTopics: Array.isArray(existing.blockedTopics)
			? existing.blockedTopics
			: (Array.isArray(existing.blocked) ? existing.blocked : []),
		flags: Array.isArray(existing.flags) ? existing.flags : [],
		resources: existing.resources && typeof existing.resources === "object"
			? { ...DEFAULT_AI_CONFIG.resources, ...existing.resources }
			: { ...DEFAULT_AI_CONFIG.resources },
	};
}

export function maskKey(key) {
	if (typeof key !== "string" || !key) return "****";
	if (key.length <= 8) return "****";
	return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export function utcDay(now = Date.now()) {
	return new Date(now).toISOString().slice(0, 10);
}

export function isVisionModel(modelId) {
	const found = GROQ_MODELS.find((m) => m.id === modelId);
	if (found) return Boolean(found.vision);
	return /vision|scout|maverick/i.test(String(modelId || ""));
}

export function resolveModel(requestedModel, hasImage, aiConfig) {
	const allowed = Array.isArray(aiConfig.allowedModels) && aiConfig.allowedModels.length > 0
		? aiConfig.allowedModels
		: GROQ_MODELS.map((m) => m.id);
	let chosen = typeof requestedModel === "string" && allowed.includes(requestedModel)
		? requestedModel
		: (allowed.includes(aiConfig.defaultModel) ? aiConfig.defaultModel : allowed[0]);

	if (hasImage && !isVisionModel(chosen)) {
		const allowedVision = allowed.find((id) => isVisionModel(id));
		chosen = allowedVision || "meta-llama/llama-4-scout-17b-16e-instruct";
	}
	return chosen;
}

export function parseEnvKeys(env = process.env) {
	const raw = [env.GROQ_API_KEYS || "", env.GROQ_API_KEY || ""]
		.join(",")
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const seen = new Set();
	const out = [];
	for (const k of raw) {
		if (seen.has(k)) continue;
		seen.add(k);
		out.push(k);
	}
	return out;
}

export function createAiService({
	getDb,
	saveDb,
	fetchImpl = globalThis.fetch,
	env = process.env,
	now = () => Date.now(),
	cooldownMs = DEFAULT_COOLDOWN_MS,
} = {}) {
	// Map of raw key -> coolingUntil timestamp (ms).
	const cooldowns = new Map();

	function ensureAi() {
		const db = getDb();
		db.ai = defaultAiState(db.ai || {});
		return db.ai;
	}

	function getCooldown(key) {
		const until = cooldowns.get(key) || 0;
		if (until && until <= now()) {
			cooldowns.delete(key);
			return 0;
		}
		return until;
	}

	function markCooldown(key, retryAfterHeader) {
		let ms = cooldownMs;
		if (retryAfterHeader) {
			const sec = Number(retryAfterHeader);
			if (Number.isFinite(sec) && sec > 0) {
				ms = Math.max(1000, Math.floor(sec * 1000));
			}
		}
		cooldowns.set(key, now() + ms);
	}

	function getAllKeys() {
		const ai = ensureAi();
		const envKeys = parseEnvKeys(env).map((key, idx) => ({
			id: `env-${idx + 1}`,
			label: `Env Key ${idx + 1}`,
			key,
			source: "env",
			addedAt: null,
		}));
		const adminKeys = (ai.groqKeys || [])
			.filter((k) => k && typeof k.key === "string" && k.key.trim())
			.map((k) => ({
				id: k.id,
				label: k.label || "Admin Key",
				key: k.key.trim(),
				source: "admin",
				addedAt: k.addedAt || null,
			}));
		const seen = new Set();
		const merged = [];
		for (const entry of [...envKeys, ...adminKeys]) {
			if (seen.has(entry.key)) continue;
			seen.add(entry.key);
			merged.push({
				...entry,
				coolingUntil: getCooldown(entry.key) || null,
			});
		}
		return merged;
	}

	function getMaskedKeys() {
		return getAllKeys().map((entry, idx) => ({
			id: entry.id,
			number: idx + 1,
			label: entry.label,
			hint: maskKey(entry.key),
			source: entry.source,
			addedAt: entry.addedAt,
			coolingUntil: entry.coolingUntil,
		}));
	}

	function getHealthyKeys() {
		return getAllKeys().filter((entry) => !entry.coolingUntil);
	}

	function getUserUsage(user) {
		const today = utcDay(now());
		if (!user.aiUsage || typeof user.aiUsage !== "object" || user.aiUsage.day !== today) {
			user.aiUsage = { day: today, count: 0 };
		}
		return user.aiUsage;
	}

	function getRemainingForUser(user) {
		const ai = ensureAi();
		if (!user) return ai.dailyLimit;
		const usage = getUserUsage(user);
		return Math.max(0, ai.dailyLimit - usage.count);
	}

	function getUserConfig(user) {
		const ai = ensureAi();
		const keys = getAllKeys();
		return {
			enabled: ai.enabled,
			defaultModel: ai.defaultModel,
			allowedModels: ai.allowedModels,
			models: GROQ_MODELS,
			allowScreenshare: ai.allowScreenshare,
			allowImages: ai.allowImages,
			dailyLimit: ai.dailyLimit,
			remaining: getRemainingForUser(user),
			hasKeys: keys.length > 0,
		};
	}

	function getUserChats(user) {
		if (!user || !Array.isArray(user.aiChats)) return [];
		return user.aiChats.map((c) => ({
			id: c.id,
			title: c.title || "New Chat",
			model: c.model,
			createdAt: c.createdAt,
			updatedAt: c.updatedAt,
			messages: Array.isArray(c.messages) ? c.messages : [],
		}));
	}

	function deleteUserChat(user, chatId) {
		if (!user || !Array.isArray(user.aiChats)) return false;
		const before = user.aiChats.length;
		user.aiChats = user.aiChats.filter((c) => c.id !== chatId);
		if (user.aiChats.length !== before) {
			saveDb();
			return true;
		}
		return false;
	}

	function checkBlockedTopic(username, message) {
		const ai = ensureAi();
		const lower = String(message || "").toLowerCase();
		const matched = (ai.blockedTopics || []).find((topic) => {
			const needle = String(topic || "").trim().toLowerCase();
			return needle && lower.includes(needle);
		});
		if (!matched) return null;

		const flag = {
			id: crypto.randomBytes(6).toString("hex"),
			category: "Blocked topic",
			topic: matched,
			severity: "medium",
			user: username,
			excerpt: String(message || "").slice(0, 300),
			at: now(),
			resolved: false,
		};
		ai.flags.unshift(flag);
		if (ai.flags.length > MAX_FLAGS) ai.flags.length = MAX_FLAGS;
		saveDb();
		return flag;
	}

	function getAdminState() {
		const ai = ensureAi();
		const weekAgo = now() - 7 * 24 * 60 * 60 * 1000;
		const flags = ai.flags.slice(0, MAX_FLAGS);
		return {
			enabled: ai.enabled,
			defaultModel: ai.defaultModel,
			allowedModels: ai.allowedModels,
			systemPrompt: ai.systemPrompt,
			dailyLimit: ai.dailyLimit,
			temperature: ai.temperature,
			maxTokens: ai.maxTokens,
			allowScreenshare: ai.allowScreenshare,
			allowImages: ai.allowImages,
			keys: getMaskedKeys(),
			models: GROQ_MODELS,
			flags,
			flaggedThisWeek: flags.filter((f) => f.at >= weekAgo).length,
			openFlags: flags.filter((f) => !f.resolved).length,
			resources: ai.resources,
			countries: COUNTRIES,
			blockedTopics: ai.blockedTopics,
			blocked: ai.blockedTopics,
		};
	}

	function updateConfig(patch = {}) {
		const ai = ensureAi();
		if (patch.enabled !== undefined) ai.enabled = Boolean(patch.enabled);
		if (typeof patch.defaultModel === "string" && patch.defaultModel.trim()) {
			ai.defaultModel = patch.defaultModel.trim();
		}
		if (Array.isArray(patch.allowedModels)) {
			const valid = patch.allowedModels
				.filter((m) => typeof m === "string" && m.trim())
				.map((m) => m.trim());
			if (valid.length > 0) ai.allowedModels = [...new Set(valid)];
		}
		if (typeof patch.systemPrompt === "string") {
			ai.systemPrompt = patch.systemPrompt.slice(0, 4000);
		}
		if (patch.dailyLimit !== undefined) {
			const n = Number(patch.dailyLimit);
			if (Number.isFinite(n) && n >= 1 && n <= 10000) ai.dailyLimit = Math.floor(n);
		}
		if (patch.temperature !== undefined) {
			const t = Number(patch.temperature);
			if (Number.isFinite(t)) ai.temperature = Math.min(2, Math.max(0, t));
		}
		if (patch.maxTokens !== undefined) {
			const mt = Number(patch.maxTokens);
			if (Number.isFinite(mt) && mt >= 64 && mt <= 32768) ai.maxTokens = Math.floor(mt);
		}
		if (patch.allowScreenshare !== undefined) ai.allowScreenshare = Boolean(patch.allowScreenshare);
		if (patch.allowImages !== undefined) ai.allowImages = Boolean(patch.allowImages);
		if (Array.isArray(patch.blockedTopics)) {
			ai.blockedTopics = patch.blockedTopics
				.map((s) => String(s || "").trim().toLowerCase().slice(0, 80))
				.filter(Boolean)
				.slice(0, MAX_BLOCKED_TOPICS);
		}
		if (patch.resources && typeof patch.resources === "object") {
			ai.resources = { ...ai.resources, ...patch.resources };
		}
		saveDb();
		return getAdminState();
	}

	function addAdminKey(key, label = "") {
		const ai = ensureAi();
		const cleanKey = typeof key === "string" ? key.trim() : "";
		if (!cleanKey || cleanKey.length < 8) {
			return { ok: false, status: 400, error: "Invalid Groq API key." };
		}
		if (ai.groqKeys.some((k) => k.key === cleanKey)) {
			return { ok: false, status: 400, error: "That Groq API key is already added." };
		}
		const entry = {
			id: crypto.randomBytes(6).toString("hex"),
			label: (typeof label === "string" ? label.trim().slice(0, 40) : "") || `Key ${ai.groqKeys.length + 1}`,
			key: cleanKey,
			addedAt: now(),
		};
		ai.groqKeys.push(entry);
		saveDb();
		return { ok: true, key: { id: entry.id, label: entry.label, hint: maskKey(entry.key), source: "admin", addedAt: entry.addedAt }, keys: getMaskedKeys() };
	}

	function removeAdminKey(id) {
		const ai = ensureAi();
		const target = ai.groqKeys.find((k) => k.id === id);
		if (!target) {
			return { ok: false, status: 404, error: "Key not found." };
		}
		cooldowns.delete(target.key);
		ai.groqKeys = ai.groqKeys.filter((k) => k.id !== id);
		saveDb();
		return { ok: true, keys: getMaskedKeys() };
	}

	async function testKeys() {
		const keys = getAllKeys();
		const results = [];
		for (const entry of keys) {
			try {
				const resp = await fetchImpl(GROQ_MODELS_URL, {
					method: "GET",
					headers: { Authorization: `Bearer ${entry.key}` },
				});
				if (resp.status === 429) {
					markCooldown(entry.key, resp.headers?.get?.("retry-after"));
				}
				results.push({
					id: entry.id,
					label: entry.label,
					source: entry.source,
					hint: maskKey(entry.key),
					ok: resp.ok,
					status: resp.status,
					coolingUntil: getCooldown(entry.key) || null,
				});
			} catch (err) {
				results.push({
					id: entry.id,
					label: entry.label,
					source: entry.source,
					hint: maskKey(entry.key),
					ok: false,
					status: 0,
					error: err?.message || "Network error",
					coolingUntil: getCooldown(entry.key) || null,
				});
			}
		}
		return { results, keys: getMaskedKeys() };
	}

	function resolveFlag(flagId, resolvedBy) {
		const ai = ensureAi();
		const flag = ai.flags.find((f) => f.id === flagId);
		if (!flag) return null;
		flag.resolved = true;
		flag.resolvedBy = resolvedBy;
		flag.resolvedAt = now();
		saveDb();
		return flag;
	}

	function updateResource(country, text) {
		const ai = ensureAi();
		const cleanText = typeof text === "string" ? text.trim() : "";
		if (!COUNTRIES[country] || !cleanText || cleanText.length > 500) {
			return { ok: false, status: 400, error: "Choose a country and write up to 500 characters." };
		}
		ai.resources[country] = cleanText;
		saveDb();
		return { ok: true, resources: ai.resources };
	}

	function updateBlockedTopics({ add, remove } = {}) {
		const ai = ensureAi();
		const addStr = typeof add === "string" ? add.trim().toLowerCase().slice(0, 80) : "";
		const remStr = typeof remove === "string" ? remove.trim().toLowerCase() : "";
		if (addStr) {
			if (ai.blockedTopics.length >= MAX_BLOCKED_TOPICS) {
				return { ok: false, status: 400, error: "The blocked list is full (100 entries)." };
			}
			if (!ai.blockedTopics.includes(addStr)) ai.blockedTopics.push(addStr);
		}
		if (remStr) {
			ai.blockedTopics = ai.blockedTopics.filter((p) => p !== remStr);
		}
		saveDb();
		return { ok: true, blocked: ai.blockedTopics, blockedTopics: ai.blockedTopics };
	}

	function saveChatExchange(user, { chatId, model, userMessage, assistantReply, hasImage }) {
		user.aiChats ||= [];
		let chat = chatId ? user.aiChats.find((c) => c.id === chatId) : null;
		const ts = now();
		const storedUserContent = hasImage
			? (userMessage ? `${userMessage}\n[image attached]` : "[image attached]")
			: userMessage;

		if (!chat) {
			chat = {
				id: crypto.randomBytes(8).toString("hex"),
				title: (userMessage || "Image chat").slice(0, 48),
				model,
				createdAt: ts,
				updatedAt: ts,
				messages: [],
			};
			user.aiChats.unshift(chat);
			if (user.aiChats.length > MAX_CHATS) {
				user.aiChats.length = MAX_CHATS;
			}
		} else {
			chat.model = model;
			chat.updatedAt = ts;
			// Move active chat to top
			user.aiChats = [chat, ...user.aiChats.filter((c) => c.id !== chat.id)];
		}

		chat.messages.push(
			{ role: "user", content: storedUserContent, at: ts, hasImage: Boolean(hasImage) },
			{ role: "assistant", content: assistantReply, at: now(), model }
		);
		if (chat.messages.length > MAX_MESSAGES_PER_CHAT) {
			chat.messages = chat.messages.slice(-MAX_MESSAGES_PER_CHAT);
		}
		return chat;
	}

	async function handleChat({ username, user, body, res }) {
		const ai = ensureAi();
		if (!ai.enabled) {
			return { status: 503, error: "AI is currently disabled by an administrator." };
		}

		const message = typeof body?.message === "string" ? body.message.trim() : "";
		const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl.trim() : "";
		const chatId = typeof body?.chatId === "string" ? body.chatId.trim() : "";

		if (!message && !imageDataUrl) {
			return { status: 400, error: "Message or image is required." };
		}
		if (message.length > 8000) {
			return { status: 400, error: "Message is too long (max 8000 characters)." };
		}
		if (imageDataUrl) {
			if (!ai.allowImages && !ai.allowScreenshare) {
				return { status: 403, error: "Image and screenshare attachments are disabled." };
			}
			if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > MAX_IMAGE_CHARS) {
				return { status: 400, error: "Invalid or oversized image attachment." };
			}
		}

		// Daily limit check
		const usage = getUserUsage(user);
		if (usage.count >= ai.dailyLimit) {
			return { status: 429, error: "Daily AI message limit reached. Come back tomorrow.", remaining: 0 };
		}

		// Blocked topic check (before calling Groq; never saves image)
		if (message) {
			const flag = checkBlockedTopic(username, message);
			if (flag) {
				return {
					status: 400,
					error: "This message was blocked by safety filters.",
					blocked: true,
					resources: ai.resources?.default || DEFAULT_AI_CONFIG.resources.default,
				};
			}
		}

		const allKeys = getAllKeys();
		if (allKeys.length === 0) {
			return { status: 503, error: "No Groq API keys configured." };
		}

		const healthyKeys = getHealthyKeys();
		if (healthyKeys.length === 0) {
			return { status: 429, error: "All AI keys are temporarily rate-limited. Please try again shortly." };
		}

		const model = resolveModel(body?.model, Boolean(imageDataUrl), ai);
		const existingChat = chatId && Array.isArray(user.aiChats)
			? user.aiChats.find((c) => c.id === chatId)
			: null;
		const historyMessages = (existingChat?.messages || [])
			.slice(-MAX_HISTORY_FOR_CONTEXT)
			.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") }));

		const currentContent = imageDataUrl
			? [
				{ type: "text", text: message || "Please describe or help with this image." },
				{ type: "image_url", image_url: { url: imageDataUrl } },
			]
			: message;

		const payload = {
			model,
			messages: [
				{ role: "system", content: ai.systemPrompt || DEFAULT_AI_CONFIG.systemPrompt },
				...historyMessages,
				{ role: "user", content: currentContent },
			],
			temperature: ai.temperature,
			max_tokens: ai.maxTokens,
			stream: true,
		};

		let upstream = null;
		let lastError = "Failed to reach AI provider.";
		let lastStatus = 502;

		for (const entry of healthyKeys) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
			try {
				const resp = await fetchImpl(GROQ_CHAT_URL, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${entry.key}`,
					},
					body: JSON.stringify(payload),
					signal: controller.signal,
				});
				clearTimeout(timer);

				if (resp.status === 429) {
					markCooldown(entry.key, resp.headers?.get?.("retry-after"));
					lastStatus = 429;
					lastError = "AI rate limit reached. Please try again shortly.";
					continue;
				}
				if (!resp.ok) {
					const errText = await resp.text().catch(() => "");
					lastStatus = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
					lastError = `Groq error (${resp.status})${errText ? ": " + errText.slice(0, 200) : ""}`;
					continue;
				}
				upstream = resp;
				break;
			} catch (err) {
				clearTimeout(timer);
				lastStatus = 502;
				lastError = err?.message || "Upstream request failed.";
			}
		}

		if (!upstream || !upstream.body) {
			return { status: lastStatus, error: lastError };
		}

		// Begin SSE stream
		res.writeHead(200, {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-store",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no",
		});

		const sendSse = (obj) => {
			if (!res.writableEnded) {
				res.write(`data: ${JSON.stringify(obj)}\n\n`);
			}
		};

		let fullReply = "";
		const decoder = new TextDecoder();
		let buffer = "";

		try {
			for await (const chunk of upstream.body) {
				buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
				const lines = buffer.split(/\r?\n/);
				buffer = lines.pop() || "";

				for (const line of lines) {
					const trimmed = line.trim();
					if (!trimmed.startsWith("data:")) continue;
					const dataStr = trimmed.slice(5).trim();
					if (!dataStr || dataStr === "[DONE]") continue;
					try {
						const parsed = JSON.parse(dataStr);
						const delta = parsed?.choices?.[0]?.delta?.content;
						if (typeof delta === "string" && delta.length > 0) {
							fullReply += delta;
							sendSse({ delta });
						}
					} catch {
						// Ignore malformed SSE chunks
					}
				}
			}
		} catch (err) {
			sendSse({ error: err?.message || "Stream interrupted." });
			if (!res.writableEnded) res.end();
			return { streamed: true };
		}

		usage.count += 1;
		const remaining = Math.max(0, ai.dailyLimit - usage.count);
		const chat = saveChatExchange(user, {
			chatId,
			model,
			userMessage: message,
			assistantReply: fullReply,
			hasImage: Boolean(imageDataUrl),
		});
		saveDb();

		sendSse({ done: true, chatId: chat.id, model, remaining });
		if (!res.writableEnded) res.end();
		return { streamed: true };
	}

	return {
		getUserConfig,
		getUserChats,
		deleteUserChat,
		getAdminState,
		updateConfig,
		addAdminKey,
		removeAdminKey,
		testKeys,
		resolveFlag,
		updateResource,
		updateBlockedTopics,
		handleChat,
		// Exposed for testing
		getAllKeys,
		getHealthyKeys,
		markCooldown,
		checkBlockedTopic,
		getUserUsage,
		getRemainingForUser,
	};
}
