import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyHardFilter } from "../../chat-filter.js";
import { checkSpamAndAbuse, isMuted } from "../../server/chat-v2/moderation.js";
import { normalizeHost, buildPatterns } from "../../server/blocklist.js";

describe("chat-filter harassment phrases", () => {
	it("masks 'suck me' and spaced/obfuscated variants", () => {
		const a = applyHardFilter("hey suck me");
		assert.equal(a.filtered, true);
		assert.ok(!a.text.toLowerCase().includes("suck me"));

		const b = applyHardFilter("s u c k  m e");
		assert.equal(b.filtered, true);
		assert.ok(b.text.includes("*"));
	});

	it("masks 'kys' and 'stfu'", () => {
		const a = applyHardFilter("kys");
		assert.equal(a.filtered, true);
		assert.equal(a.text, "***");

		const b = applyHardFilter("stfu loser");
		assert.equal(b.filtered, true);
		assert.ok(b.text.startsWith("****"));
	});

	it("masks zero-width and invisible character bypasses", () => {
		const a = applyHardFilter("s\u200buck me");
		assert.equal(a.filtered, true);
		assert.ok(!a.text.toLowerCase().includes("suck"));
		assert.ok(a.text.includes("*"));

		const b = applyHardFilter("k\u200bys");
		assert.equal(b.filtered, true);
		assert.equal(b.text, "****");

		const c = applyHardFilter("f\u2060u\uFEFFc\u034Fk");
		assert.equal(c.filtered, true);
		assert.ok(!c.text.includes("f"));
	});

	it("masks additional harassment, self-harm, and sexual phrases without false positives", () => {
		for (const phrase of ["kill yourself", "send nudes", "stfu", "sybau", "drink bleach", "dox you"]) {
			const res = applyHardFilter(`hey ${phrase} now`);
			assert.equal(res.filtered, true, `expected "${phrase}" to be filtered`);
			assert.ok(!res.text.toLowerCase().includes(phrase));
		}

		for (const clean of ["class", "bass", "assassin", "hello", "pass"]) {
			const res = applyHardFilter(`testing ${clean} word`);
			assert.equal(res.filtered, false, `expected "${clean}" not to be filtered`);
			assert.equal(res.text, `testing ${clean} word`);
		}
	});
});

describe("chat-v2 checkSpamAndAbuse", () => {
	it("blocks duplicate spam and auto-mutes on 4th identical message", () => {
		const v2 = { mutes: {}, auditLog: [] };
		const u = "spammer-" + Math.random().toString(36).slice(2);

		assert.equal(checkSpamAndAbuse(v2, u, "hello world", false, false).block, null);
		assert.equal(checkSpamAndAbuse(v2, u, "hello world", false, false).block, null);

		const warn = checkSpamAndAbuse(v2, u, "hello world", false, false);
		assert.ok(warn.block);
		assert.equal(warn.autoMuted, false);
		assert.equal(isMuted(v2, u), false);

		const muted = checkSpamAndAbuse(v2, u, "hello world", false, false);
		assert.ok(muted.block);
		assert.equal(muted.autoMuted, true);
		assert.equal(isMuted(v2, u), true);
		assert.equal(v2.auditLog[0].action, "auto-mute");
	});

	it("auto-mutes after 3 filtered messages", () => {
		const v2 = { mutes: {}, auditLog: [] };
		const u = "harasser-" + Math.random().toString(36).slice(2);

		assert.equal(checkSpamAndAbuse(v2, u, "msg1", true, false).autoMuted, false);
		assert.equal(checkSpamAndAbuse(v2, u, "msg2", true, false).autoMuted, false);
		const res = checkSpamAndAbuse(v2, u, "msg3", true, false);
		assert.equal(res.autoMuted, true);
		assert.ok(res.block);
		assert.equal(isMuted(v2, u), true);
	});

	it("exempts admins from spam/abuse auto-mute", () => {
		const v2 = { mutes: {}, auditLog: [] };
		for (let i = 0; i < 5; i++) {
			const res = checkSpamAndAbuse(v2, "jordan", "same text", true, true);
			assert.equal(res.block, null);
			assert.equal(res.autoMuted, false);
		}
		assert.equal(isMuted(v2, "jordan"), false);
	});

	it("blocks rapid burst flooding on 6th message and auto-mutes on 8th", () => {
		const v2 = { mutes: {}, auditLog: [] };
		const u = "flooder-" + Math.random().toString(36).slice(2);

		for (let i = 1; i <= 5; i++) {
			const res = checkSpamAndAbuse(v2, u, `unique message ${i}`, false, false);
			assert.equal(res.block, null);
			assert.equal(res.autoMuted, false);
		}

		const warn6 = checkSpamAndAbuse(v2, u, "unique message 6", false, false);
		assert.equal(warn6.block, "You are sending messages too fast. Slow down.");
		assert.equal(warn6.autoMuted, false);
		assert.equal(isMuted(v2, u), false);

		const warn7 = checkSpamAndAbuse(v2, u, "unique message 7", false, false);
		assert.equal(warn7.block, "You are sending messages too fast. Slow down.");
		assert.equal(warn7.autoMuted, false);
		assert.equal(isMuted(v2, u), false);

		const muted8 = checkSpamAndAbuse(v2, u, "unique message 8", false, false);
		assert.ok(muted8.block);
		assert.equal(muted8.autoMuted, true);
		assert.equal(isMuted(v2, u), true);
		assert.equal(v2.auditLog[0].action, "auto-mute");
	});

	it("blocks excessive repeated characters and zalgo combining marks", () => {
		const v2 = { mutes: {}, auditLog: [] };
		const u = "zalgo-" + Math.random().toString(36).slice(2);

		const rep = checkSpamAndAbuse(v2, u, "a".repeat(25), false, false);
		assert.equal(rep.block, "Spam / unreadable characters detected.");
		assert.equal(rep.autoMuted, false);

		const zalgo = checkSpamAndAbuse(v2, u, "h" + "\u0301".repeat(15) + "i", false, false);
		assert.equal(zalgo.block, "Spam / unreadable characters detected.");
		assert.equal(zalgo.autoMuted, false);
	});
});

describe("blocklist normalization and punycode", () => {
	it("normalizes trailing dots and accepts punycode TLDs/labels", () => {
		assert.equal(normalizeHost("https://Blocked.COM./path"), "blocked.com");
		assert.equal(normalizeHost("xn--bcher-kva.example"), "xn--bcher-kva.example");
		assert.equal(normalizeHost("example.xn--p1ai."), "example.xn--p1ai");
	});

	it("matches hostnames with trailing dots against built patterns", () => {
		const patterns = buildPatterns([], [{ host: "blocked.com" }]);
		assert.equal(patterns.some((p) => p.test("blocked.com.")), true);
		assert.equal(patterns.some((p) => p.test("sub.blocked.com.")), true);
		assert.equal(patterns.some((p) => p.test("notblocked.com.")), false);
	});
});
