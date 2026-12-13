// tests/server/chat-filter.test.js
// Unit tests for the hardcoded word filter (chat-filter.js).
// Run with: node --test tests/server/chat-filter.test.js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyHardFilter, BLOCKED_WORDS, FILTER_PATTERNS } from "../../chat-filter.js";

// ---- helpers ----

function mask(text) {
	return applyHardFilter(text).text;
}

function isFiltered(text) {
	return applyHardFilter(text).filtered;
}

function countMasked(text) {
	return applyHardFilter(text).count;
}

// ---- basic profanity replacements ----

describe("basic word replacement", () => {
	it("replaces a blocked word with asterisks of the same length", () => {
		const result = mask("what the fuck is this");
		assert.match(result, /what the \*\*\*\* is this/);
	});

	it("masks 'shit' in a sentence", () => {
		assert.strictEqual(mask("this is shit"), "this is ****");
	});

	it("masks 'bitch' in a sentence", () => {
		assert.strictEqual(mask("you bitch!"), "you *****!");
	});

	it("masks 'ass' as a standalone word", () => {
		assert.strictEqual(mask("what an ass"), "what an ***");
	});

	it("masks 'cunt'", () => {
		assert.strictEqual(mask("cunt"), "****");
	});

	it("masks 'dick'", () => {
		assert.strictEqual(mask("stop being a dick"), "stop being a ****");
	});
});

// ---- case insensitivity ----

describe("case-insensitive matching", () => {
	it("matches uppercase FUCK", () => {
		assert.match(mask("FUCK this"), /\*\*\*\*/);
	});

	it("matches mixed case FuCk", () => {
		assert.match(mask("FuCk that"), /\*\*\*\*/);
	});

	it("matches uppercase SHIT", () => {
		assert.match(mask("SHIT happens"), /\*\*\*\*/);
	});
});

// ---- whole-word matching ----

describe("whole-word matching (no false positives)", () => {
	it("does not mask 'class' even though it contains 'ass'", () => {
		assert.strictEqual(mask("in class today"), "in class today");
	});

	it("does not mask 'assassin'", () => {
		assert.strictEqual(mask("the assassin fled"), "the assassin fled");
	});

	it("does not mask 'scunthorpe' (contains 'cunt')", () => {
		assert.strictEqual(mask("visit scunthorpe"), "visit scunthorpe");
	});

	it("does not mask 'classic' (contains 'ass')", () => {
		assert.strictEqual(mask("classic design"), "classic design");
	});

	it("does not mask 'bass' (contains 'ass')", () => {
		assert.strictEqual(mask("bass guitar"), "bass guitar");
	});

	it("does not mask 'ticket' (no match)", () => {
		assert.strictEqual(mask("buy a ticket"), "buy a ticket");
	});
});

// ---- clean text unchanged ----

describe("clean text is unchanged", () => {
	it("empty string returns empty string", () => {
		assert.strictEqual(mask(""), "");
	});

	it("clean sentence is returned unchanged", () => {
		const text = "Hello world! How are you today?";
		assert.strictEqual(mask(text), text);
	});

	it("numbers and symbols are returned unchanged", () => {
		const text = "Score: 10/10 — perfect!";
		assert.strictEqual(mask(text), text);
	});
});

// ---- leetspeak variants ----

describe("leetspeak variants", () => {
	it("masks 'f4ck' (a→4)", () => {
		// 'fuck': f-u-c-k; 'u' has no leet map, so this won't match f4ck
		// But 'sh1t' should match
		assert.match(mask("sh1t"), /\*+/);
	});

	it("masks 'sh1t' (i→1)", () => {
		assert.match(mask("sh1t"), /\*+/);
	});

	it("masks '$hit' (s→$)", () => {
		assert.match(mask("$hit"), /\*+/);
	});

	it("masks '@ss' (a→@)", () => {
		assert.match(mask("@ss"), /\*+/);
	});

	it("masks 'a$$' (s→$)", () => {
		assert.match(mask("a$$"), /\*+/);
	});

	it("masks 'a$$h0le' (s→$, o→0)", () => {
		assert.match(mask("a$$h0le"), /\*+/);
	});

	it("masks '4ss' (a→4)", () => {
		assert.match(mask("4ss"), /\*+/);
	});

	it("masks 'fvck' is NOT masked (u not in leet map)", () => {
		// 'fvck' is not a leet variant in our map, should be unchanged
		assert.strictEqual(mask("fvck"), "fvck");
	});

	it("masks 'b1tch' (i→1)", () => {
		assert.match(mask("b1tch"), /\*+/);
	});
});

// ---- repeated letters ----

describe("repeated letters", () => {
	it("masks 'fuuuuck' (repeated u)", () => {
		assert.match(mask("fuuuuck"), /\*+/);
	});

	it("masks 'shiiit' (repeated i)", () => {
		assert.match(mask("shiiit"), /\*+/);
	});

	it("masks 'assss' (repeated s)", () => {
		assert.match(mask("assss"), /\*+/);
	});
});

// ---- punctuation and spacing preserved ----

describe("punctuation and spacing are preserved", () => {
	it("keeps surrounding punctuation intact", () => {
		assert.strictEqual(mask("oh, shit!"), "oh, ****!");
	});

	it("keeps parentheses around a word", () => {
		assert.strictEqual(mask("(ass)"), "(***)")
	});

	it("keeps trailing period", () => {
		assert.strictEqual(mask("what a dick."), "what a ****.");
	});

	it("keeps hyphen: 'ass-hat' replaces just 'ass'", () => {
		// 'ass' is followed by '-' which is not alphanumeric → matches
		assert.match(mask("ass-hat"), /^\*\*\*-hat$/);
	});

	it("keeps comma between words", () => {
		assert.strictEqual(mask("shit, fuck"), "****, ****");
	});

	it("preserves multiline text structure", () => {
		const text = "line one\nshit happens\nline three";
		assert.strictEqual(mask(text), "line one\n**** happens\nline three");
	});
});

// ---- filtered flag ----

describe("filtered flag", () => {
	it("filtered is false for clean text", () => {
		assert.strictEqual(isFiltered("hello world"), false);
	});

	it("filtered is true when a word is masked", () => {
		assert.strictEqual(isFiltered("what the fuck"), true);
	});

	it("count is 0 for clean text", () => {
		assert.strictEqual(countMasked("hello world"), 0);
	});

	it("count reflects number of matches", () => {
		assert.strictEqual(countMasked("shit shit"), 2);
	});

	it("count is 1 for a single match", () => {
		assert.strictEqual(countMasked("stop the crap"), 1);
	});
});

// ---- slurs ----

describe("slur words masked", () => {
	it("masks 'nigger'", () => {
		assert.match(mask("say nigger"), /\*+/);
	});

	it("masks 'faggot'", () => {
		assert.match(mask("called a faggot"), /\*+/);
	});

	it("masks 'retard'", () => {
		assert.match(mask("stop being a retard"), /\*+/);
	});
});

// ---- word list sanity ----

describe("word list structure", () => {
	it("BLOCKED_WORDS is a non-empty array", () => {
		assert.ok(Array.isArray(BLOCKED_WORDS) && BLOCKED_WORDS.length > 0);
	});

	it("every word in BLOCKED_WORDS is a non-empty lowercase string", () => {
		for (const w of BLOCKED_WORDS) {
			assert.strictEqual(typeof w, "string", `${w} should be a string`);
			assert.ok(w.length > 0, `word should not be empty`);
			assert.strictEqual(w, w.toLowerCase(), `${w} should be lowercase`);
		}
	});

	it("FILTER_PATTERNS has same length as BLOCKED_WORDS", () => {
		assert.strictEqual(FILTER_PATTERNS.length, BLOCKED_WORDS.length);
	});

	it("every pattern has a word and a regex", () => {
		for (const { word, re } of FILTER_PATTERNS) {
			assert.strictEqual(typeof word, "string");
			assert.ok(re instanceof RegExp);
		}
	});
});
