// chat-filter.js
// Hardcoded word filter for community chat.
// Edit BLOCKED_WORDS to add or remove words (lowercase, base form only).
// Leetspeak and repeated-letter variants are matched automatically.

// ----- word list (edit here) -----
export const BLOCKED_WORDS = [
	// Profanity
	"ass",
	"asshole",
	"bastard",
	"bitch",
	"bollocks",
	"bullshit",
	"cock",
	"crap",
	"cunt",
	"dick",
	"dipshit",
	"douchebag",
	"fuck",
	"fucker",
	"fucking",
	"motherfucker",
	"piss",
	"prick",
	"pussy",
	"shit",
	"shithead",
	"slut",
	"twat",
	"wank",
	"whore",
	// Slurs
	"chink",
	"dyke",
	"fag",
	"faggot",
	"gook",
	"kike",
	"nigga",
	"nigger",
	"raghead",
	"retard",
	"spic",
	"tranny",
	"wetback",
];

// Map single letters to character classes that also match common leet substitutions.
const LEET_MAP = {
	a: "[a@4]",
	e: "[e3]",
	i: "[i1!]",
	o: "[o0]",
	s: "[s$5]",
};

// Build a regex pattern for a word that is:
//   - whole-word        (lookbehind/lookahead excludes adjacent alphanumerics)
//   - leet-tolerant     (substitutions for a/e/i/o/s)
//   - repeated-letter tolerant  (each character class is quantified with +)
//
// The returned pattern string is intended to be used with the /gi flags.
function wordToPattern(word) {
	const body = word
		.split("")
		.map((c) => {
			const leet = LEET_MAP[c.toLowerCase()];
			const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			return (leet || escaped) + "+";
		})
		.join("");
	// Use lookbehind/lookahead instead of \b so the boundary works with
	// leet characters that are not \w characters (e.g. @, $, !).
	return "(?<![a-zA-Z0-9])" + body + "(?![a-zA-Z0-9])";
}

// Compile once at module load; each entry has { word, re }.
export const FILTER_PATTERNS = BLOCKED_WORDS.map((w) => ({
	word: w,
	re: new RegExp(wordToPattern(w), "gi"),
}));

/**
 * Apply the hardcoded word filter to `text`.
 *
 * Returns:
 *   { text, filtered, count }
 *
 *   text     – sanitised string; each matched span is replaced by asterisks
 *              of the same length, preserving punctuation and spacing
 *   filtered – true if at least one word was masked
 *   count    – number of individual matches that were replaced
 *
 * Logging: only the count is logged, never the matched words or the original text.
 */
export function applyHardFilter(text) {
	if (typeof text !== "string" || text.length === 0) {
		return { text: text ?? "", filtered: false, count: 0 };
	}
	let out = text;
	let count = 0;
	for (const { re } of FILTER_PATTERNS) {
		re.lastIndex = 0; // reset stateful flag on each global regex
		out = out.replace(re, (match) => {
			count++;
			return "*".repeat(match.length);
		});
	}
	if (count > 0) {
		console.log(`[chat-filter] masked ${count} word(s) in message`);
	}
	return { text: out, filtered: count > 0, count };
}
