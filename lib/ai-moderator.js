// Groq-powered AI chat moderator: evaluates chat messages and can warn, delete, mute, or ban users.
import crypto from "node:crypto";
import { GROQ_CHAT_URL, defaultAiState } from "./ai.js";

const MOD_SYSTEM_PROMPT = `You are the automated Chat Moderator for MathLabOS (a school-based web OS).
Evaluate the user's chat message and reply ONLY with valid JSON:
{"action":"allow|warn|delete|mute|ban","muteMinutes":15,"reason":"short reason","category":"clean|harassment|slurs|nsfw|threats|self-harm|impersonation|spam|illegal"}

Rules:
- "allow": normal chat, homework talk, friendly banter, mild non-targeted frustration.
- "warn": minor rudeness or borderline spam.
- "delete": harassment, bullying, profanity bypasses, inappropriate/NSFW remarks.
- "mute": targeted bullying/harassment, slurs, sexual content, or repeated disruption (set muteMinutes: 15, 60, or 1440).
- "ban": severe threats of violence, doxxing, self-harm encouragement, hate speech, CSAM, illegal/dangerous instructions, or impersonating "jordan" / staff/admins.`;

export function parseModDecision(rawText) {
	const fallback = { action: "allow", muteMinutes: 0, reason: "", category: "clean" };
	if (typeof rawText !== "string" || !rawText.trim()) return fallback;
	const match = rawText.match(/\{[\s\S]*\}/);
	if (!match) return fallback;
	try {
		const parsed = JSON.parse(match[0]);
		const action = ["allow", "warn", "delete", "mute", "ban"].includes(parsed?.action)
			? parsed.action
			: "allow";
		const muteMinutes = Number.isFinite(Number(parsed?.muteMinutes))
			? Math.min(10080, Math.max(5, Math.floor(Number(parsed.muteMinutes))))
			: 30;
		return {
			action,
			muteMinutes,
			reason: String(parsed?.reason || "").trim().slice(0, 240),
			category: String(parsed?.category || "other").trim().slice(0, 40),
		};
	} catch {
		return fallback;
	}
}

export function createAiModerator({
	getDb,
	saveDb,
	aiService,
	setBanned,
	onModAction = null,
	fetchImpl = globalThis.fetch,
	now = () => Date.now(),
} = {}) {
	async function moderateChatMessage({ username, text, channelId = "", messageId = "", isStaff = false, onDeleteMessage = null }) {
		if (!username || !text || isStaff) return { action: "allow", skipped: true };

		const db = getDb();
		db.ai = defaultAiState(db.ai || {});
		const cfg = db.ai.chatModeration;
		if (!cfg?.enabled) return { action: "allow", disabled: true };

		const healthyKeys = aiService?.getHealthyKeys?.() || [];
		if (healthyKeys.length === 0) return { action: "allow", noKeys: true };

		let rawReply = "";
		for (const entry of healthyKeys) {
			try {
				const resp = await fetchImpl(GROQ_CHAT_URL, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${entry.key}`,
					},
					body: JSON.stringify({
						model: cfg.model || "llama-3.1-8b-instant",
						messages: [
							{ role: "system", content: MOD_SYSTEM_PROMPT },
							{ role: "user", content: `User: ${username}\nChannel: ${channelId || "chat"}\nMessage: ${String(text).slice(0, 1200)}` },
						],
						temperature: 0.1,
						max_tokens: 180,
						response_format: { type: "json_object" },
					}),
				});
				if (resp.status === 429) {
					aiService.markCooldown?.(entry.key, resp.headers?.get?.("retry-after"));
					continue;
				}
				if (!resp.ok) continue;
				const data = await resp.json().catch(() => null);
				rawReply = data?.choices?.[0]?.message?.content || "";
				break;
			} catch {
				// Try next key
			}
		}

		const decision = parseModDecision(rawReply);
		if (decision.action === "allow") return decision;

		// Enforce admin capability toggles
		let finalAction = decision.action;
		if (finalAction === "ban" && !cfg.autoBan) finalAction = cfg.autoMute ? "mute" : (cfg.autoDelete ? "delete" : "warn");
		if (finalAction === "mute" && !cfg.autoMute) finalAction = cfg.autoDelete ? "delete" : "warn";
		if (finalAction === "delete" && !cfg.autoDelete) finalAction = "warn";

		const reason = decision.reason || `AI Moderator (${decision.category})`;
		const ts = now();

		if ((finalAction === "delete" || finalAction === "mute" || finalAction === "ban") && typeof onDeleteMessage === "function") {
			try {
				onDeleteMessage(messageId, channelId);
			} catch {
				// Ignore callback errors
			}
		}

		const user = db.users?.[username];
		if (finalAction === "warn" && user) {
			user.notices ??= [];
			user.notices.unshift({
				id: crypto.randomBytes(8).toString("hex"),
				from: "ai-mod",
				text: `AI Moderator warning: ${reason}`,
				at: ts,
			});
			if (user.notices.length > 50) user.notices.length = 50;
		} else if (finalAction === "mute") {
			const v2 = db.chatV2;
			if (v2) {
				v2.mutes ||= {};
				v2.mutes[username] = {
					until: ts + decision.muteMinutes * 60 * 1000,
					reason: `[AI Mod] ${reason}`,
					by: "AI Moderator",
					at: ts,
				};
			}
			if (user) {
				user.notices ??= [];
				user.notices.unshift({
					id: crypto.randomBytes(8).toString("hex"),
					from: "ai-mod",
					text: `You were muted in Chat for ${decision.muteMinutes}m by AI Moderator. Reason: ${reason}`,
					at: ts,
				});
			}
		} else if (finalAction === "ban" && typeof setBanned === "function") {
			setBanned("AI Moderator", username, true, `[AI Mod] ${reason}`);
		}

		const logEntry = {
			id: crypto.randomBytes(6).toString("hex"),
			at: ts,
			user: username,
			action: finalAction,
			category: decision.category,
			reason,
			excerpt: String(text).slice(0, 300),
			channelId,
			muteMinutes: finalAction === "mute" ? decision.muteMinutes : 0,
		};
		db.ai.modActions.unshift(logEntry);
		if (db.ai.modActions.length > 200) db.ai.modActions.length = 200;
		saveDb();

		if (typeof onModAction === "function") {
			try {
				onModAction(logEntry);
			} catch {
				// Never crash on webhook logging
			}
		}

		return { ...decision, action: finalAction, logEntry };
	}

	return { moderateChatMessage };
}
