// Discord Webhook dispatcher, config manager, and embed formatter.
// Config is persisted in db.webhooks via saveDb(); no .env variables are used.

export const WEBHOOK_CHANNELS = Object.freeze([
	"login-logs",
	"chat-logs",
	"mod-logs",
	"proxy-logs",
	"app-logs",
	"ai-logs",
	"ai-mod-logs",
]);

export const CHANNEL_META = Object.freeze({
	"login-logs": { label: "Login Logs", color: 0x3b82f6 },
	"chat-logs": { label: "Chat Logs", color: 0x22c55e },
	"mod-logs": { label: "Mod Logs", color: 0xef4444 },
	"proxy-logs": { label: "Proxy Logs", color: 0xa855f7 },
	"app-logs": { label: "App Logs", color: 0xf59e0b },
	"ai-logs": { label: "AI Logs", color: 0xec4899 },
	"ai-mod-logs": { label: "AI Mod Logs", color: 0xf43f5e },
});

const MAX_DESCRIPTION_LEN = 4096;
const MAX_FIELD_NAME_LEN = 256;
const MAX_FIELD_VALUE_LEN = 1024;
const MAX_TITLE_LEN = 256;
const MAX_FOOTER_LEN = 2048;
const MAX_FIELDS = 25;
const DEFAULT_MAX_QUEUE = 200;
const DEFAULT_TIMEOUT_MS = 5000;
const MAX_429_RETRIES = 3;

export function isValidChannel(channel) {
	return typeof channel === "string" && WEBHOOK_CHANNELS.includes(channel);
}

/** Validate a Discord or HTTPS webhook URL. */
export function validateWebhookUrl(rawUrl) {
	if (typeof rawUrl !== "string") return { ok: false, error: "Webhook URL must be a string." };
	const trimmed = rawUrl.trim();
	if (!trimmed || trimmed.length > 2048) {
		return { ok: false, error: "Webhook URL must be between 1 and 2048 characters." };
	}
	let parsed;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { ok: false, error: "Invalid URL format." };
	}
	if (parsed.protocol !== "https:") {
		return { ok: false, error: "Webhook URL must use https://." };
	}
	if (!parsed.hostname) {
		return { ok: false, error: "Webhook URL must include a valid hostname." };
	}
	return { ok: true, url: parsed.toString() };
}

/** Mask a webhook URL for safe display in Admin Terminal. */
export function maskWebhookUrl(url) {
	if (!url || typeof url !== "string") return "(not set)";
	const trimmed = url.trim();
	if (!trimmed) return "(not set)";
	try {
		const u = new URL(trimmed);
		const parts = u.pathname.split("/").filter(Boolean);
		if (parts.length >= 2) {
			const last = parts[parts.length - 1];
			const tail = last.length > 4 ? last.slice(-4) : last;
			return `${u.origin}/${parts.slice(0, -1).join("/")}/...${tail}`;
		}
		return `${u.origin}/...`;
	} catch {
		return "(invalid url)";
	}
}

/** Truncate text safely to at most `max` characters. */
export function truncate(value, max) {
	const str = value === undefined || value === null ? "" : String(value);
	if (max <= 0) return "";
	if (str.length <= max) return str;
	if (max === 1) return "…";
	return str.slice(0, max - 1) + "…";
}

/** Format a millisecond timestamp as a Discord dynamic timestamp. */
export function discordTimestamp(ts = Date.now()) {
	const ms = Number.isFinite(Number(ts)) ? Number(ts) : Date.now();
	return `<t:${Math.floor(ms / 1000)}:F>`;
}

/** Build a Discord Webhook JSON payload with safe embed truncation. */
export function buildEmbedPayload(channel, opts = {}) {
	const meta = CHANNEL_META[channel] || { label: String(channel || "Logs"), color: 0x64748b };
	const ts = Number.isFinite(Number(opts.timestamp)) ? Number(opts.timestamp) : Date.now();
	const embed = {
		title: truncate(opts.title || meta.label, MAX_TITLE_LEN),
		color: Number.isInteger(opts.color) ? opts.color : meta.color,
		timestamp: new Date(ts).toISOString(),
		footer: { text: truncate(opts.footer || "MathLabOS", MAX_FOOTER_LEN) },
	};
	if (opts.description !== undefined && opts.description !== null && opts.description !== "") {
		embed.description = truncate(opts.description, MAX_DESCRIPTION_LEN);
	}
	if (Array.isArray(opts.fields) && opts.fields.length > 0) {
		embed.fields = opts.fields.slice(0, MAX_FIELDS).map((f) => ({
			name: truncate(f?.name || "-", MAX_FIELD_NAME_LEN) || "-",
			value: truncate(f?.value === undefined || f?.value === null || f?.value === "" ? "-" : f.value, MAX_FIELD_VALUE_LEN) || "-",
			inline: Boolean(f?.inline),
		}));
	}
	return {
		username: truncate(`MathLabOS · ${meta.label}`, 80),
		embeds: [embed],
	};
}

function defaultSleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseRetryAfterMs(res) {
	let ms = 0;
	try {
		const hdr = res.headers?.get?.("retry-after");
		if (hdr !== null && hdr !== undefined && hdr !== "") {
			const n = Number(hdr);
			if (Number.isFinite(n) && n > 0) ms = n * 1000;
		}
	} catch {}
	try {
		const data = await res.json();
		if (typeof data?.retry_after === "number" && Number.isFinite(data.retry_after) && data.retry_after > 0) {
			ms = data.retry_after * 1000;
		}
	} catch {}
	if (!ms || ms < 50) ms = 1000;
	return Math.min(ms, 30000);
}

/**
 * Create a Discord webhook dispatcher & config helper backed by db.webhooks.
 */
export function createWebhooks({
	getDb,
	saveDb,
	defaults = {},
	fetchImpl = (...args) => globalThis.fetch(...args),
	sleepImpl = defaultSleep,
	maxQueueSize = DEFAULT_MAX_QUEUE,
	timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
	const queues = new Map();
	for (const ch of WEBHOOK_CHANNELS) {
		queues.set(ch, { items: [], running: false });
	}

	function ensureConfig() {
		const db = getDb();
		db.webhooks ??= {};
		for (const ch of WEBHOOK_CHANNELS) {
			const cur = db.webhooks[ch];
			const defUrl = typeof defaults?.[ch] === "string" ? defaults[ch].trim() : "";
			if (!cur || typeof cur !== "object") {
				db.webhooks[ch] = defUrl ? { url: defUrl, enabled: true } : { url: "", enabled: false };
			} else if (!cur.url && !cur.cleared && defUrl) {
				db.webhooks[ch] = { url: defUrl, enabled: true };
			} else {
				db.webhooks[ch] = {
					url: typeof cur.url === "string" ? cur.url : "",
					enabled: Boolean(cur.enabled),
					...(cur.cleared ? { cleared: true } : {}),
				};
			}
		}
		return db.webhooks;
	}

	function getConfig() {
		const cfg = ensureConfig();
		const out = {};
		for (const ch of WEBHOOK_CHANNELS) {
			out[ch] = { ...cfg[ch] };
		}
		return out;
	}

	function setWebhook(channel, rawUrl) {
		if (!isValidChannel(channel)) {
			throw new Error(`Unknown channel "${channel}". Valid: ${WEBHOOK_CHANNELS.join(", ")}`);
		}
		const v = validateWebhookUrl(rawUrl);
		if (!v.ok) throw new Error(v.error);
		const cfg = ensureConfig();
		cfg[channel] = { url: v.url, enabled: true };
		saveDb?.();
		return { ...cfg[channel] };
	}

	function enableWebhook(channel, enabled) {
		if (!isValidChannel(channel)) {
			throw new Error(`Unknown channel "${channel}". Valid: ${WEBHOOK_CHANNELS.join(", ")}`);
		}
		const cfg = ensureConfig();
		if (enabled && !validateWebhookUrl(cfg[channel].url).ok) {
			throw new Error(`No valid URL configured for ${channel}. Run: webhook set ${channel} <url>`);
		}
		cfg[channel].enabled = Boolean(enabled);
		saveDb?.();
		return { ...cfg[channel] };
	}

	function clearWebhook(channel) {
		if (!isValidChannel(channel)) {
			throw new Error(`Unknown channel "${channel}". Valid: ${WEBHOOK_CHANNELS.join(", ")}`);
		}
		const cfg = ensureConfig();
		cfg[channel] = { url: "", enabled: false };
		saveDb?.();
		return { ...cfg[channel] };
	}

	async function postWithRetry(url, payload) {
		let attempt = 0;
		while (true) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), timeoutMs);
			let res;
			try {
				res = await fetchImpl(url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
					signal: controller.signal,
				});
			} finally {
				clearTimeout(timer);
			}
			if (res.status === 429 && attempt < MAX_429_RETRIES) {
				attempt += 1;
				const waitMs = await parseRetryAfterMs(res);
				await sleepImpl(waitMs);
				continue;
			}
			return res;
		}
	}

	async function drainQueue(channel) {
		const q = queues.get(channel);
		if (!q || q.running) return;
		q.running = true;
		try {
			while (q.items.length > 0) {
				const item = q.items.shift();
				try {
					const resp = await postWithRetry(item.url, item.payload);
					if (resp && !resp.ok) {
						const errTxt = await resp.text?.().catch(() => "") || "";
						console.error(`[webhook:${channel}] HTTP ${resp.status} ${errTxt.slice(0, 200)}`);
					}
				} catch (err) {
					console.error(`[webhook:${channel}]`, err?.message || err);
				}
			}
		} finally {
			q.running = false;
			if (q.items.length > 0) {
				drainQueue(channel).catch(() => {});
			}
		}
	}

	function dispatch(channel, embedOpts) {
		if (!isValidChannel(channel)) return false;
		const cfg = ensureConfig()[channel];
		if (!cfg || !cfg.enabled || !cfg.url) return false;
		const v = validateWebhookUrl(cfg.url);
		if (!v.ok) return false;
		const q = queues.get(channel);
		while (q.items.length >= maxQueueSize) {
			q.items.shift();
		}
		const payload = buildEmbedPayload(channel, embedOpts);
		q.items.push({ url: v.url, payload });
		if (!q.running) {
			drainQueue(channel).catch(() => {});
		}
		return true;
	}

	async function testChannel(channel) {
		if (!isValidChannel(channel)) {
			throw new Error(`Unknown channel "${channel}". Valid: ${WEBHOOK_CHANNELS.join(", ")}`);
		}
		const cfg = ensureConfig()[channel];
		const v = validateWebhookUrl(cfg?.url);
		if (!v.ok) {
			throw new Error(`No valid URL configured for ${channel}. Run: webhook set ${channel} <url>`);
		}
		const now = Date.now();
		const payload = buildEmbedPayload(channel, {
			title: `Webhook Test — ${CHANNEL_META[channel].label}`,
			description: `Test message from MathLabOS Admin Terminal at ${discordTimestamp(now)}.`,
			fields: [
				{ name: "Channel", value: channel, inline: true },
				{ name: "Enabled", value: cfg.enabled ? "Yes" : "No", inline: true },
				{ name: "Time", value: discordTimestamp(now), inline: true },
			],
			timestamp: now,
		});
		const res = await postWithRetry(v.url, payload);
		return { ok: res.ok, status: res.status };
	}

	function queueDepth(channel) {
		return queues.get(channel)?.items.length ?? 0;
	}

	async function flush(channel) {
		const targets = channel ? [channel] : WEBHOOK_CHANNELS;
		for (const ch of targets) {
			const q = queues.get(ch);
			if (!q) continue;
			while (q.running || q.items.length > 0) {
				await defaultSleep(5);
			}
		}
	}

	return {
		channels: WEBHOOK_CHANNELS,
		getConfig,
		setWebhook,
		enableWebhook,
		clearWebhook,
		dispatch,
		testChannel,
		queueDepth,
		flush,
	};
}
