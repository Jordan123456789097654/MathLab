// Bible text from api.bible. The key is read from the BIBLE_API_KEY environment variable and is never sent to the browser.
// GET /api/bible/chapter?version=nkjv|kjv&book=John&chapter=3
const API = "https://rest.api.bible/v1";

// Book name and USFM code, in canonical order (the same order the app uses).
const BOOKS = [
	["Genesis", "GEN"], ["Exodus", "EXO"], ["Leviticus", "LEV"], ["Numbers", "NUM"], ["Deuteronomy", "DEU"],
	["Joshua", "JOS"], ["Judges", "JDG"], ["Ruth", "RUT"], ["1 Samuel", "1SA"], ["2 Samuel", "2SA"],
	["1 Kings", "1KI"], ["2 Kings", "2KI"], ["1 Chronicles", "1CH"], ["2 Chronicles", "2CH"], ["Ezra", "EZR"],
	["Nehemiah", "NEH"], ["Esther", "EST"], ["Job", "JOB"], ["Psalms", "PSA"], ["Proverbs", "PRO"],
	["Ecclesiastes", "ECC"], ["Song of Solomon", "SNG"], ["Isaiah", "ISA"], ["Jeremiah", "JER"], ["Lamentations", "LAM"],
	["Ezekiel", "EZK"], ["Daniel", "DAN"], ["Hosea", "HOS"], ["Joel", "JOL"], ["Amos", "AMO"],
	["Obadiah", "OBA"], ["Jonah", "JON"], ["Micah", "MIC"], ["Nahum", "NAM"], ["Habakkuk", "HAB"],
	["Zephaniah", "ZEP"], ["Haggai", "HAG"], ["Zechariah", "ZEC"], ["Malachi", "MAL"], ["Matthew", "MAT"],
	["Mark", "MRK"], ["Luke", "LUK"], ["John", "JHN"], ["Acts", "ACT"], ["Romans", "ROM"],
	["1 Corinthians", "1CO"], ["2 Corinthians", "2CO"], ["Galatians", "GAL"], ["Ephesians", "EPH"], ["Philippians", "PHP"],
	["Colossians", "COL"], ["1 Thessalonians", "1TH"], ["2 Thessalonians", "2TH"], ["1 Timothy", "1TI"], ["2 Timothy", "2TI"],
	["Titus", "TIT"], ["Philemon", "PHM"], ["Hebrews", "HEB"], ["James", "JAS"], ["1 Peter", "1PE"],
	["2 Peter", "2PE"], ["1 John", "1JN"], ["2 John", "2JN"], ["3 John", "3JN"], ["Jude", "JUD"], ["Revelation", "REV"],
];

// Which api.bible Bible each version id means. The id is matched against the Bible names api.bible returns.
const VERSIONS = {
	nkjv: (name) => /new king james/i.test(name),
	kjv: (name) => /king james/i.test(name) && /(400|anniversary)/i.test(name),
};

let bibleCache = null; // { list: [...], at }
const cache = new Map(); // "bibleId|chapterId" -> { verses, at }
const CACHE_MS = 24 * 60 * 60 * 1000;

async function apiGet(path, key) {
	const res = await fetch(API + path, { headers: { "api-key": key, accept: "application/json" } });
	if (!res.ok) throw new Error("api.bible returned " + res.status);
	return res.json();
}

async function bibleIdFor(version, key) {
	if (!bibleCache || Date.now() - bibleCache.at > CACHE_MS) {
		const data = await apiGet("/bibles", key);
		bibleCache = { list: data.data || [], at: Date.now() };
	}
	const match = bibleCache.list.find((b) => VERSIONS[version](b.name || ""));
	if (!match) console.error("[bible] no api.bible Bible matched", version, "- names on this key:", bibleCache.list.map((b) => b.name).join(" | "));
	return match ? match.id : null;
}

// api.bible returns chapter text with verse numbers inline ("1 In the beginning... 2 And the earth...").
// Split it by walking the verse numbers in order, so a number inside the text is not mistaken for a verse.
export function splitVerses(content) {
	// Accept "1 In the...", "[1] In the..." and "1 In the...", then walk the numbers in order.
	const text = " " + String(content || "").replace(/\s+/g, " ").replace(/\[(\d{1,3})\]/g, " $1 ").trim();
	const verses = [];
	let expected = 1;
	let current = null;
	for (const tok of text.split(/(\s\d{1,3}\s)/)) {
		const m = tok.match(/^\s(\d{1,3})\s$/);
		if (m && Number(m[1]) === expected) {
			if (current) verses.push(current);
			current = { verse: expected, text: "" };
			expected += 1;
		} else if (current) {
			current.text += tok;
		}
	}
	if (current) verses.push(current);
	if (verses.length === 0 && text.trim()) return [{ verse: 0, text: text.trim() }]; // could not split: show the whole text
	return verses.map((v) => ({ verse: v.verse, text: v.text.trim() }));
}

export async function handle(req, res, url, sendJson) {
	if (req.method !== "GET" || url.pathname !== "/api/bible/chapter") return false;
	const key = process.env.BIBLE_API_KEY;
	if (!key) return sendJson(res, 503, { error: "Bible text is not set up on this server yet." }), true;

	const version = String(url.searchParams.get("version") || "");
	const bookName = String(url.searchParams.get("book") || "");
	const chapter = Number(url.searchParams.get("chapter") || 0);
	if (!VERSIONS[version]) return sendJson(res, 400, { error: "Unknown Bible version." }), true;
	const book = BOOKS.find(([name]) => name === bookName);
	if (!book || !(chapter >= 1 && chapter <= 150)) return sendJson(res, 400, { error: "Unknown passage." }), true;

	try {
		const bibleId = await bibleIdFor(version, key);
		if (!bibleId) return sendJson(res, 404, { error: "That Bible is not on this api.bible plan." }), true;
		const chapterId = book[1] + "." + chapter;
		const cacheKey = bibleId + "|" + chapterId;
		const hit = cache.get(cacheKey);
		if (hit && Date.now() - hit.at < CACHE_MS) return sendJson(res, 200, { verses: hit.verses }), true;

		const data = await apiGet(`/bibles/${bibleId}/chapters/${chapterId}?content-type=text&include-verse-numbers=true&include-titles=false&include-notes=false`, key);
		const verses = splitVerses(data.data?.content);
		cache.set(cacheKey, { verses, at: Date.now() });
		return sendJson(res, 200, { verses }), true;
	} catch {
		return sendJson(res, 502, { error: "Could not load that chapter from api.bible." }), true;
	}
}
