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

/** Apply the hard word filter. Returns { text, filtered }. */
export function filterText(text) {
	return applyHardFilter(text);
}

/** Append a chat-v2 audit entry. */
export function writeAudit(v2, { by, action, target, detail }) {
	v2.auditLog.unshift({ id: newId(), at: Date.now(), by, action, target: target || "", detail: detail || "" });
	if (v2.auditLog.length > 1000) v2.auditLog.length = 1000;
}
