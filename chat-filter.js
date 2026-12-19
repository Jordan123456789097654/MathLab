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
// Harassment & sexual spam phrases (matched across spaces/punctuation, e.g. "suck me", "s.u.c.k m.e", "kys").
export const HARASSMENT_PHRASES = [
	// Self-harm / suicide encouragement
	"kill yourself",
	"kill urself",
	"kys",
	"kms",
	"kill myself",
	"end my life",
	"cut yourself",
	"self harm",
	"neck yourself",
	"end yourself",
	"hang yourself",
	"off yourself",
	"go die",
	"hope you die",
	"drink bleach",
	"commit suicide",
	// Sexual harassment / explicit
	"suck me",
	"suck my",
	"suck a",
	"suck it",
	"suck on",
	"blow me",
	"eat my",
	"lick my",
	"kiss my",
	"ride my",
	"touch you",
	"touch me",
	"deez nuts",
	"deepthroat",
	"send nudes",
	"show boobs",
	"show tits",
	"show pussy",
	"show dick",
	"rape",
	"rapist",
	"rape you",
	"molest",
	"groomer",
	"pedophile",
	"pedo",
	"cum",
	"jizz",
	"dildo",
	"penis",
	"vagina",
	"porn",
	"hentai",
	"jerk off",
	"jack off",
	// Threats / violence / doxxing
	"kill you",
	"shoot you",
	"stab you",
	"beat you up",
	"doxx",
	"dox you",
	"swat you",
	// Bullying / abusive insults / slurs
	"ugly ass",
	"fat ass",
	"bitch ass",
	"dumbass",
	"motherfucker",
	"son of a bitch",
	"piece of shit",
	"shut the fuck up",
	"stfu",
	"sybau",
	"gtfo",
	"faggot",
	"fag",
	"retard",
	"retarded",
	"nigger",
	"nigga",
	"niga",
	"whore",
	"slut",
	"thot",
	"weirdo",
	"nobody likes you",
	"everyone hates you",
	"ur ugly",
	"youre ugly",
	"you're ugly",
];

// Invisible zero-width, directional, soft-hyphen, and combining obfuscation characters.
const OBFUSCATION_CHAR_RE = /[\u00AD\u0300-\u036F\u034F\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;
const CHAR_HOMOGLYPHS = {
	"а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "і": "i", "у": "y", "к": "k", "т": "t", "м": "m", "н": "h",
	"А": "A", "Е": "E", "О": "O", "Р": "P", "С": "C", "Х": "X", "І": "I", "У": "Y", "К": "K", "Т": "T", "М": "M", "Н": "H",
};

function stripObfuscationWithMap(str) {
	let clean = "";
	const indexMap = [];
	for (let i = 0; i < str.length; i++) {
		const ch = str[i];
		if (!OBFUSCATION_CHAR_RE.test(ch)) {
			clean += CHAR_HOMOGLYPHS[ch] || ch;
			indexMap.push(i);
		}
	}
	return { clean, indexMap };
}

function phraseToPattern(phrase) {
	const words = phrase.trim().split(/\s+/);
	const body = words
		.map((w) =>
			w.split("").map((c) => {
				const leet = LEET_MAP[c.toLowerCase()];
				const escaped = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				return (leet || escaped) + "+";
			}).join("[\\s._\\-*]*")
		)
		.join("[\\s._\\-*]+");
	return "(?<![a-zA-Z0-9])" + body + "(?![a-zA-Z0-9])";
}

export const HARASSMENT_PATTERNS = HARASSMENT_PHRASES.map((p) => ({
	phrase: p,
	re: new RegExp(phraseToPattern(p), "gi"),
}));

let customPatterns = [];

/**
 * Dynamically configure custom auto-mod phrases and regexes (max 50 entries each).
 * Invalid regexes are safely ignored.
 */
export function setCustomFilterConfig({ phrases = [], regexes = [] } = {}) {
	const next = [];
	if (Array.isArray(phrases)) {
		for (const raw of phrases.slice(0, 50)) {
			if (typeof raw !== "string") continue;
			const p = raw.trim();
			if (!p) continue;
			try {
				next.push({ phrase: p, re: new RegExp(phraseToPattern(p), "gi") });
			} catch {
				// Ignore invalid phrase pattern
			}
		}
	}
	if (Array.isArray(regexes)) {
		for (const raw of regexes.slice(0, 50)) {
			if (typeof raw !== "string") continue;
			const r = raw.trim();
			if (!r || r.length > 200) continue;
			try {
				next.push({ regex: r, re: new RegExp(r, "gi") });
			} catch {
				// Ignore invalid custom regex
			}
		}
	}
	customPatterns = next.slice(0, 50);
}

export function applyHardFilter(text) {
	if (typeof text !== "string" || text.length === 0) {
		return { text: text ?? "", filtered: false, count: 0 };
	}
	const outChars = text.split("");
	const { clean, indexMap } = stripObfuscationWithMap(text);
	const cleanChars = clean.split("");
	let currentClean = clean;
	let count = 0;

	for (const { re } of [...FILTER_PATTERNS, ...HARASSMENT_PATTERNS, ...customPatterns]) {
		re.lastIndex = 0; // reset stateful flag on each global regex
		let matched = false;
		let m;
		while ((m = re.exec(currentClean)) !== null) {
			if (m[0].length === 0) {
				re.lastIndex++;
				continue;
			}
			count++;
			matched = true;
			const cStart = m.index;
			const cEnd = cStart + m[0].length;
			const oStart = indexMap[cStart];
			const oEnd = indexMap[cEnd - 1] + 1;
			for (let i = cStart; i < cEnd; i++) cleanChars[i] = "*";
			for (let i = oStart; i < oEnd; i++) outChars[i] = "*";
		}
		if (matched) {
			currentClean = cleanChars.join("");
		}
	}

	if (count > 0) {
		console.log(`[chat-filter] masked ${count} word(s) in message`);
	}
	return { text: outChars.join(""), filtered: count > 0, count };
}
