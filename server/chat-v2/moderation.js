// server/chat-v2/moderation.js
// Mute / ban enforcement, word filter, audit log, reaction validation.
import { applyHardFilter } from "../../chat-filter.js";
import { newId } from "./store.js";

export const ALLOWED_REACTIONS = new Set([
	"👍","👎","❤️","😂","😮","😢","🎉","🔥","🙌","👀",
	"✅","❌","🤔","😍","😭","🤣","😱","😬","🤯","💀",
	"🎊","🚀","💯","⭐","😄","😆","😅","😊","😉","😎",
	"🥳","🫡","🫶","🙏","😤","🤩","😌","😡","😴","🤝",
	"😀","😁","🙄",
]);

/** True if the user is currently muted (timed). */
export function isMuted(v2, userId) {
	const m = v2.mutes[userId];
	if (!m || !m.until) return false;
	return m.until > Date.now();
}

/** True if the user is banned (timed or permanent). */
export function isBanned(v2, userId) {
	const b = v2.bans[userId];
	if (!b) return false;
	if (b.until === null) return true; // permanent
	return b.until > Date.now();
}

/** Apply the hard word filter. Returns { text, filtered, count }. */
export function filterText(text) {
	return applyHardFilter(text);
}

// Per-store, per-user recent message tracker for duplicate/flood spam & repeat-harassment auto-mute.
const spamTrackers = new WeakMap();

function getTracker(v2) {
	let map = spamTrackers.get(v2);
	if (!map) {
		map = new Map();
		spamTrackers.set(v2, map);
	}
	return map;
}

/**
 * Checks for duplicate/flood spam, unreadable/zalgo spam, and repeat harassment.
 * Accepts optional automod config { spamThreshold, burstLimit, autoMuteMinutes }.
 * Returns { block: string | null, autoMuted: boolean }.
 */
export function checkSpamAndAbuse(v2, userId, rawText, wasFiltered, isAdmin = false, automod = null) {
	if (isAdmin) return { block: null, autoMuted: false };
	const raw = String(rawText || "");
	const combiningCount = (raw.match(/[\u0300-\u036F\u0483-\u0489\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g) || []).length;
	if (/(.)\1{24,}/u.test(raw) || combiningCount >= 15) {
		return { block: "Spam / unreadable characters detected.", autoMuted: false };
	}

	const spamThreshold = Number.isFinite(Number(automod?.spamThreshold)) && Number(automod.spamThreshold) >= 2
		? Number(automod.spamThreshold)
		: 3;
	const burstLimit = Number.isFinite(Number(automod?.burstLimit)) && Number(automod.burstLimit) >= 2
		? Number(automod.burstLimit)
		: 6;
	const hasCustomMute = Number.isFinite(Number(automod?.autoMuteMinutes)) && Number(automod.autoMuteMinutes) >= 1;
	const autoMuteMinutes = hasCustomMute ? Number(automod.autoMuteMinutes) : 5;
	const burstMuteMinutes = hasCustomMute ? autoMuteMinutes : 3;

	const now = Date.now();
	const tracker = getTracker(v2);
	let rec = tracker.get(userId);
	if (!rec) {
		rec = { recent: [], filteredTimes: [], burstTimes: [] };
		tracker.set(userId, rec);
	}
	rec.recent = rec.recent.filter((x) => now - x.at < 30_000);
	rec.filteredTimes = rec.filteredTimes.filter((t) => now - t < 120_000);
	rec.burstTimes = (rec.burstTimes || []).filter((t) => now - t < 6_000);

	rec.burstTimes.push(now);
	if (rec.burstTimes.length >= burstLimit + 2) {
		v2.mutes[userId] = { until: now + burstMuteMinutes * 60_000 };
		writeAudit(v2, { by: "system", action: "auto-mute", target: userId, detail: `${burstMuteMinutes} min (rapid message flooding)` });
		return { block: `You were auto-muted for ${burstMuteMinutes} minutes for flooding.`, autoMuted: true };
	}
	if (rec.burstTimes.length >= burstLimit) {
		return { block: "You are sending messages too fast. Slow down.", autoMuted: false };
	}

	const norm = raw.toLowerCase().replace(/\s+/g, " ").trim();
	if (norm) {
		const dupCount = rec.recent.filter((x) => x.norm === norm).length;
		rec.recent.push({ norm, at: now });
		if (dupCount >= spamThreshold) {
			v2.mutes[userId] = { until: now + autoMuteMinutes * 60_000 };
			writeAudit(v2, { by: "system", action: "auto-mute", target: userId, detail: `${autoMuteMinutes} min (spamming identical messages)` });
			return { block: `You were auto-muted for ${autoMuteMinutes} minutes for spamming.`, autoMuted: true };
		}
		if (dupCount >= Math.max(1, spamThreshold - 1)) {
			return { block: "Stop repeating the same message.", autoMuted: false };
		}
	}

	if (wasFiltered) {
		rec.filteredTimes.push(now);
		if (rec.filteredTimes.length >= 3) {
			v2.mutes[userId] = { until: now + 10 * 60_000 };
			writeAudit(v2, { by: "system", action: "auto-mute", target: userId, detail: "10 min (repeated harassment/profanity)" });
			return { block: "You were auto-muted for 10 minutes for repeated profanity or harassment.", autoMuted: true };
		}
	}

	if (tracker.size > 2000) tracker.clear();
	return { block: null, autoMuted: false };
}

/** Append a chat-v2 audit entry. */
export function writeAudit(v2, { by, action, target, detail }) {
	v2.auditLog.unshift({ id: newId(), at: Date.now(), by, action, target: target || "", detail: detail || "" });
	if (v2.auditLog.length > 1000) v2.auditLog.length = 1000;
}
