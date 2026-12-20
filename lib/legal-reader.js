// Reads, strips, caches, and searches the live MathLabOS legal HTML documents.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");

const LEGAL_DOCS = Object.freeze({
	terms: { file: "terms.html", title: "Terms of Service", route: "/terms" },
	privacy: { file: "privacy.html", title: "Privacy Policy", route: "/privacy" },
	cookies: { file: "cookies.html", title: "Cookie Policy", route: "/cookies" },
	"acceptable-use": { file: "acceptable-use.html", title: "Acceptable Use Policy", route: "/acceptable-use" },
});

const DOC_ALIASES = Object.freeze({
	terms: "terms",
	tos: "terms",
	privacy: "privacy",
	cookies: "cookies",
	cookie: "cookies",
	"acceptable-use": "acceptable-use",
	acceptable_use: "acceptable-use",
	aup: "acceptable-use",
});

const STOPWORDS = new Set([
	"the", "and", "for", "are", "you", "your", "with", "that", "this", "what",
	"how", "can", "does", "about", "from", "have", "not", "but", "they", "will",
	"all", "any", "was", "were", "been", "has", "had", "into", "more", "who",
	"why", "when", "where", "which", "there", "their", "could", "would", "should",
	"please", "tell", "explain", "know", "does", "mathlab", "mathlabos",
]);

const NAMED_ENTITIES = Object.freeze({
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	ndash: "–",
	mdash: "—",
	lsquo: "‘",
	rsquo: "’",
	ldquo: "“",
	rdquo: "”",
	rarr: "→",
	larr: "←",
	bull: "•",
	hellip: "…",
	copy: "©",
	reg: "®",
	trade: "™",
});

const docCache = new Map();

function decodeHtmlEntities(str) {
	return String(str || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (full, entity) => {
		const lower = entity.toLowerCase();
		if (lower.startsWith("#x")) {
			const code = Number.parseInt(lower.slice(2), 16);
			return Number.isFinite(code) ? String.fromCodePoint(code) : full;
		}
		if (lower.startsWith("#")) {
			const code = Number.parseInt(lower.slice(1), 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : full;
		}
		return NAMED_ENTITIES[lower] ?? full;
	});
}

function htmlToPlainText(html) {
	let cleaned = String(html || "");
	cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, " ");
	cleaned = cleaned.replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
	cleaned = cleaned.replace(/<br\s*\/?>/gi, "\n");
	cleaned = cleaned.replace(/<\/(p|div|section|article|h1|h2|h3|h4|h5|h6|tr|table|ul|ol|blockquote|figcaption|caption)>/gi, "\n");
	cleaned = cleaned.replace(/<li\b[^>]*>/gi, "\n- ");
	cleaned = cleaned.replace(/<\/(td|th)>/gi, " | ");
	cleaned = cleaned.replace(/<[^>]+>/g, "");
	cleaned = decodeHtmlEntities(cleaned);
	cleaned = cleaned
		.replace(/\r/g, "")
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n[ \t]+/g, "\n")
		.replace(/[ \t]{2,}/g, " ")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	return cleaned;
}

function parseLegalHtml(docKey, meta, rawHtml) {
	const mainMatch = rawHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)
		|| rawHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
	const bodyHtml = mainMatch ? mainMatch[1] : rawHtml;

	// Split on <h2> tags so each major clause/section is searchable individually.
	const h2Regex = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
	const matches = [];
	let m;
	while ((m = h2Regex.exec(bodyHtml)) !== null) {
		matches.push({ index: m.index, end: h2Regex.lastIndex, headingHtml: m[1] });
	}

	const sections = [];
	if (matches.length === 0) {
		const text = htmlToPlainText(bodyHtml);
		if (text) {
			sections.push({
				docName: docKey,
				docTitle: meta.title,
				route: meta.route,
				heading: meta.title,
				text,
			});
		}
	} else {
		const introText = htmlToPlainText(bodyHtml.slice(0, matches[0].index));
		if (introText) {
			sections.push({
				docName: docKey,
				docTitle: meta.title,
				route: meta.route,
				heading: "Overview",
				text: introText,
			});
		}
		for (let i = 0; i < matches.length; i++) {
			const start = matches[i].end;
			const end = i + 1 < matches.length ? matches[i + 1].index : bodyHtml.length;
			const heading = htmlToPlainText(matches[i].headingHtml).replace(/\n+/g, " ").trim() || `Section ${i + 1}`;
			const text = htmlToPlainText(bodyHtml.slice(start, end));
			if (text) {
				sections.push({
					docName: docKey,
					docTitle: meta.title,
					route: meta.route,
					heading,
					text,
				});
			}
		}
	}

	const fullText = sections
		.map((s) => `## ${s.heading}\n${s.text}`)
		.join("\n\n");

	return { fullText, sections };
}

function loadDoc(docName) {
	const normalized = DOC_ALIASES[String(docName || "").trim().toLowerCase()];
	if (!normalized || !LEGAL_DOCS[normalized]) return null;

	const meta = LEGAL_DOCS[normalized];
	const filePath = path.join(PUBLIC_DIR, meta.file);
	try {
		const stat = fs.statSync(filePath);
		const cached = docCache.get(normalized);
		if (cached && cached.mtimeMs === stat.mtimeMs) {
			return cached;
		}
		const rawHtml = fs.readFileSync(filePath, "utf8");
		const parsed = parseLegalHtml(normalized, meta, rawHtml);
		const entry = { mtimeMs: stat.mtimeMs, ...parsed };
		docCache.set(normalized, entry);
		return entry;
	} catch {
		return docCache.get(normalized) || null;
	}
}

/**
 * Returns the cached plain-text content of a legal document.
 * @param {"terms"|"privacy"|"cookies"|"acceptable-use"} docName
 * @returns {string}
 */
export function getLegalDocText(docName) {
	const loaded = loadDoc(docName);
	return loaded ? loaded.fullText : "";
}

function tokenizeQuery(query) {
	const words = String(query || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, " ")
		.split(/\s+/)
		.filter((w) => w.length >= 3 && !STOPWORDS.has(w));
	return [...new Set(words)];
}

function buildCompactSummary(maxChars) {
	const parts = [];
	for (const docKey of Object.keys(LEGAL_DOCS)) {
		const loaded = loadDoc(docKey);
		const meta = LEGAL_DOCS[docKey];
		if (!loaded) continue;
		const headings = loaded.sections
			.slice(0, 8)
			.map((s) => s.heading)
			.join("; ");
		parts.push(`[${meta.title} (${meta.route})]\nKey sections: ${headings}`);
	}
	return parts.join("\n\n").slice(0, maxChars);
}

/**
 * Searches all 4 legal documents for sections matching `query`,
 * returning formatted excerpts up to `maxChars`.
 * @param {string} query
 * @param {number} [maxChars=2200]
 * @returns {string}
 */
export function searchLegalDocs(query, maxChars = 2200) {
	const limit = Number.isFinite(Number(maxChars)) && Number(maxChars) > 100 ? Math.floor(Number(maxChars)) : 2200;
	const tokens = tokenizeQuery(query);
	if (tokens.length === 0) {
		return buildCompactSummary(limit);
	}

	const lowerQuery = String(query || "").toLowerCase();
	const scored = [];

	for (const docKey of Object.keys(LEGAL_DOCS)) {
		const loaded = loadDoc(docKey);
		if (!loaded) continue;
		const docBoost = (
			(docKey === "terms" && /\b(terms|tos|service|agreement|refund|compensation|liability)\b/.test(lowerQuery))
			|| (docKey === "privacy" && /\b(privacy|data|collect|personal|logs|retention|delete)\b/.test(lowerQuery))
			|| (docKey === "cookies" && /\b(cookie|cookies|localstorage|storage|session|sj_session)\b/.test(lowerQuery))
			|| (docKey === "acceptable-use" && /\b(acceptable|aup|rules|ban|mute|harass|proxy|scramjet|impersonat)\b/.test(lowerQuery))
		) ? 4 : 0;

		for (const section of loaded.sections) {
			const headingLower = section.heading.toLowerCase();
			const textLower = section.text.toLowerCase();
			let score = 0;
			let distinctHits = 0;

			for (const tok of tokens) {
				let hit = false;
				if (headingLower.includes(tok)) {
					score += 6;
					hit = true;
				}
				let count = 0;
				let idx = textLower.indexOf(tok);
				while (idx !== -1 && count < 5) {
					count += 1;
					idx = textLower.indexOf(tok, idx + tok.length);
				}
				if (count > 0) {
					score += count * 2;
					hit = true;
				}
				if (hit) distinctHits += 1;
			}

			if (distinctHits > 0) {
				score += docBoost + (distinctHits - 1) * 4;
				scored.push({ section, score, tokens });
			}
		}
	}

	if (scored.length === 0) {
		return buildCompactSummary(limit);
	}

	scored.sort((a, b) => b.score - a.score);

	const out = [];
	let used = 0;
	for (const { section } of scored.slice(0, 6)) {
		const header = `[${section.docTitle} (${section.route}) — ${section.heading}]`;
		// Find first matching keyword position to center the excerpt if section is long
		const text = section.text;
		let snippet = text;
		const maxSectionBody = Math.min(750, Math.max(220, limit - used - header.length - 10));
		if (text.length > maxSectionBody) {
			const lower = text.toLowerCase();
			let bestIdx = 0;
			for (const tok of tokens) {
				const pos = lower.indexOf(tok);
				if (pos !== -1) {
					bestIdx = Math.max(0, pos - 120);
					break;
				}
			}
			const slice = text.slice(bestIdx, bestIdx + maxSectionBody).trim();
			snippet = `${bestIdx > 0 ? "..." : ""}${slice}${bestIdx + maxSectionBody < text.length ? "..." : ""}`;
		}
		const block = `${header}\n${snippet}`;
		if (used > 0 && used + block.length + 2 > limit) break;
		out.push(block);
		used += block.length + 2;
		if (used >= limit - 120) break;
	}

	return out.join("\n\n").slice(0, limit);
}
