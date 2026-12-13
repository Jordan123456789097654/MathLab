// Bible — a reader for public domain Bible translations, loaded from bible-api.com.
// Versions here are public domain (KJV, WEB, BBE). Copyrighted translations are not included.
import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/Icons.jsx";
import "./bible.css";

// kjv and nkjv come from api.bible (through our server). web and bbe come from bible-api.com (free, no key).
export const BIBLE_VERSIONS = [
	{ id: "nkjv", name: "New King James Version (NKJV)", source: "api" },
	{ id: "kjv", name: "King James Version, 400th Anniversary (KJV)", source: "api" },
	{ id: "web", name: "World English Bible (WEB)", source: "free" },
	{ id: "bbe", name: "Bible in Basic English (BBE)", source: "free" },
];

// Book name, number of chapters, in canonical order.
export const BIBLE_BOOKS = [
	["Genesis", 50], ["Exodus", 40], ["Leviticus", 27], ["Numbers", 36], ["Deuteronomy", 34],
	["Joshua", 24], ["Judges", 21], ["Ruth", 4], ["1 Samuel", 31], ["2 Samuel", 24],
	["1 Kings", 22], ["2 Kings", 25], ["1 Chronicles", 29], ["2 Chronicles", 36], ["Ezra", 10],
	["Nehemiah", 13], ["Esther", 10], ["Job", 42], ["Psalms", 150], ["Proverbs", 31],
	["Ecclesiastes", 12], ["Song of Solomon", 8], ["Isaiah", 66], ["Jeremiah", 52], ["Lamentations", 5],
	["Ezekiel", 48], ["Daniel", 12], ["Hosea", 14], ["Joel", 3], ["Amos", 9],
	["Obadiah", 1], ["Jonah", 4], ["Micah", 7], ["Nahum", 3], ["Habakkuk", 3],
	["Zephaniah", 3], ["Haggai", 2], ["Zechariah", 14], ["Malachi", 4], ["Matthew", 28],
	["Mark", 16], ["Luke", 24], ["John", 21], ["Acts", 28], ["Romans", 16],
	["1 Corinthians", 16], ["2 Corinthians", 13], ["Galatians", 6], ["Ephesians", 6], ["Philippians", 4],
	["Colossians", 4], ["1 Thessalonians", 5], ["2 Thessalonians", 3], ["1 Timothy", 6], ["2 Timothy", 4],
	["Titus", 3], ["Philemon", 1], ["Hebrews", 13], ["James", 5], ["1 Peter", 5],
	["2 Peter", 3], ["1 John", 5], ["2 John", 1], ["3 John", 1], ["Jude", 1], ["Revelation", 22],
];

const STORE_KEY = "mathlabos-bible-v1";
const PLAN_DAYS = 365;

function loadStore() {
	try {
		return JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
	} catch {
		return {};
	}
}

function saveStore(next) {
	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(next));
	} catch {
		/* storage full or blocked: keep working without saving */
	}
}

// Parses "John 3:16", "john 3", "1 cor 13:4-7" into { book, chapter }. Returns null if unknown.
export function parseReference(input) {
	const text = String(input || "").trim().toLowerCase().replace(/\s+/g, " ");
	const m = text.match(/^(\d?\s?[a-z .]+?)\s+(\d+)(?::\d+(?:-\d+)?)?$/);
	if (!m) return null;
	const want = m[1].replace(/\s+/g, " ").trim();
	const book = BIBLE_BOOKS.find(([name]) => name.toLowerCase() === want || name.toLowerCase().replace(/\s/g, "") === want.replace(/\s/g, ""));
	if (!book) return null;
	const chapter = Number(m[2]);
	if (chapter < 1 || chapter > book[1]) return null;
	return { book: book[0], chapter };
}

// Reading plan: spreads the whole Bible across PLAN_DAYS, one chunk of chapters per day.
export function planForDay(day) {
	const chapters = [];
	for (const [name, count] of BIBLE_BOOKS) for (let c = 1; c <= count; c++) chapters.push({ book: name, chapter: c });
	const perDay = Math.ceil(chapters.length / PLAN_DAYS);
	return chapters.slice((day - 1) * perDay, day * perDay);
}

async function fetchChapter(book, chapter, version) {
	const source = BIBLE_VERSIONS.find((v) => v.id === version)?.source;
	if (source === "api") {
		const res = await fetch(`/api/bible/chapter?version=${version}&book=${encodeURIComponent(book)}&chapter=${chapter}`);
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data.error || "Could not load that chapter.");
		return data.verses || [];
	}
	const res = await fetch(`https://bible-api.com/${encodeURIComponent(book + " " + chapter)}?translation=${version}`);
	if (!res.ok) throw new Error("Could not load that chapter. Check your connection and try again.");
	const data = await res.json();
	return (data.verses || []).map((v) => ({ verse: v.verse, text: String(v.text || "").trim() }));
}

function Passage({ version, book, chapter, highlights, bookmarks, onToggleHighlight, onToggleBookmark }) {
	const [verses, setVerses] = useState(null);
	const [error, setError] = useState("");
	useEffect(() => {
		let live = true;
		setVerses(null);
		setError("");
		fetchChapter(book, chapter, version)
			.then((v) => live && setVerses(v))
			.catch((e) => live && setError(e.message));
		return () => {
			live = false;
		};
	}, [book, chapter, version]);

	if (error) return <div className="bible-error">{error}</div>;
	if (!verses) return <div className="bible-loading">Loading {book} {chapter}…</div>;
	return (
		<div className="bible-passage">
			{verses.map((v) => {
				const key = `${book} ${chapter}:${v.verse}`;
				const marked = bookmarks.includes(key);
				const highlighted = highlights.includes(key);
				return (
					<p key={key} className={"bible-verse" + (highlighted ? " hl" : "")}>
						<sup className="bible-num">{v.verse}</sup>
						{v.text}
						<span className="bible-tools">
							<button type="button" className="bible-mini" aria-pressed={highlighted} onClick={() => onToggleHighlight(key)} title="Highlight">✎</button>
							<button type="button" className="bible-mini" aria-pressed={marked} onClick={() => onToggleBookmark(key)} title="Bookmark">{marked ? "★" : "☆"}</button>
						</span>
					</p>
				);
			})}
		</div>
	);
}

export default function BibleApp({ windowId, props, defaultVersion = "kjv" }) {
	const initial = props?.version || defaultVersion;
	const [version, setVersion] = useState(initial);
	const [compare, setCompare] = useState("");
	const [book, setBook] = useState("John");
	const [chapter, setChapter] = useState(3);
	const [query, setQuery] = useState("");
	const [notice, setNotice] = useState("");
	const [tab, setTab] = useState("read");
	const [store, setStore] = useState(loadStore);

	const highlights = store.highlights || [];
	const bookmarks = store.bookmarks || [];
	const progress = store.progress || [];
	const planDay = store.planDay || 1;

	function update(patch) {
		setStore((prev) => {
			const next = { ...prev, ...patch };
			saveStore(next);
			return next;
		});
	}

	function toggle(list, key) {
		return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
	}

	function go(e) {
		e?.preventDefault();
		const ref = parseReference(query);
		if (!ref) {
			setNotice("That reference was not found. Try something like \"John 3:16\" or \"Psalm 23\".");
			return;
		}
		setNotice("");
		setBook(ref.book);
		setChapter(ref.chapter);
		setTab("read");
		setQuery("");
	}

	function move(step) {
		const idx = BIBLE_BOOKS.findIndex(([n]) => n === book);
		const max = BIBLE_BOOKS[idx][1];
		let nextChapter = chapter + step;
		let nextIdx = idx;
		if (nextChapter < 1) {
			nextIdx = idx - 1;
			if (nextIdx < 0) return;
			nextChapter = BIBLE_BOOKS[nextIdx][1];
		} else if (nextChapter > max) {
			nextIdx = idx + 1;
			if (nextIdx >= BIBLE_BOOKS.length) return;
			nextChapter = 1;
		}
		setBook(BIBLE_BOOKS[nextIdx][0]);
		setChapter(nextChapter);
	}

	function markRead() {
		const key = `${book} ${chapter}`;
		if (!progress.includes(key)) update({ progress: [...progress, key] });
	}

	const day = useMemo(() => planForDay(planDay), [planDay]);
	const bookIndex = BIBLE_BOOKS.findIndex(([n]) => n === book);
	const versionName = BIBLE_VERSIONS.find((v) => v.id === version)?.name || version;

	return (
		<div className="bible-app">
			<header className="bible-top">
				<div className="bible-title"><Icon name="book" size={18} /> Bible</div>
				<form className="bible-search" onSubmit={go}>
					<Icon name="search" size={16} />
					<input
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Go to a passage, e.g. John 3:16"
						aria-label="Go to a passage"
					/>
				</form>
				<select className="bible-select" value={version} onChange={(e) => setVersion(e.target.value)} aria-label="Translation">
					{BIBLE_VERSIONS.map((v) => <option key={v.id} value={v.id}>{v.id.toUpperCase()}</option>)}
				</select>
				<select className="bible-select" value={compare} onChange={(e) => setCompare(e.target.value)} aria-label="Compare with">
					<option value="">No comparison</option>
					{BIBLE_VERSIONS.filter((v) => v.id !== version).map((v) => <option key={v.id} value={v.id}>Compare {v.id.toUpperCase()}</option>)}
				</select>
			</header>

			<nav className="bible-tabs" role="tablist">
				{[["read", "Read"], ["bookmarks", "Bookmarks"], ["plan", "Reading plan"]].map(([id, label]) => (
					<button key={id} type="button" role="tab" aria-selected={tab === id} className={"bible-tab" + (tab === id ? " on" : "")} onClick={() => setTab(id)}>{label}</button>
				))}
			</nav>

			{notice && <div className="bible-notice" role="alert">{notice}</div>}

			{tab === "read" && (
				<>
					<div className="bible-bar">
						<button type="button" className="bible-btn" onClick={() => move(-1)} aria-label="Previous chapter">‹</button>
						<select className="bible-select" value={book} onChange={(e) => { setBook(e.target.value); setChapter(1); }} aria-label="Book">
							{BIBLE_BOOKS.map(([name]) => <option key={name} value={name}>{name}</option>)}
						</select>
						<select className="bible-select" value={chapter} onChange={(e) => setChapter(Number(e.target.value))} aria-label="Chapter">
							{Array.from({ length: BIBLE_BOOKS[bookIndex][1] }, (_, i) => i + 1).map((c) => <option key={c} value={c}>{c}</option>)}
						</select>
						<button type="button" className="bible-btn" onClick={() => move(1)} aria-label="Next chapter">›</button>
						<button type="button" className="bible-btn ghost" onClick={markRead}>
							{progress.includes(`${book} ${chapter}`) ? "Read ✓" : "Mark as read"}
						</button>
					</div>
					<div className={"bible-columns" + (compare ? " two" : "")}>
						<section className="bible-col">
							<div className="bible-col-head">{versionName}</div>
							<Passage version={version} book={book} chapter={chapter} highlights={highlights} bookmarks={bookmarks}
								onToggleHighlight={(k) => update({ highlights: toggle(highlights, k) })}
								onToggleBookmark={(k) => update({ bookmarks: toggle(bookmarks, k) })} />
						</section>
						{compare && (
							<section className="bible-col">
								<div className="bible-col-head">{BIBLE_VERSIONS.find((v) => v.id === compare)?.name}</div>
								<Passage version={compare} book={book} chapter={chapter} highlights={[]} bookmarks={[]}
									onToggleHighlight={() => {}} onToggleBookmark={() => {}} />
							</section>
						)}
					</div>
				</>
			)}

			{tab === "bookmarks" && (
				<div className="bible-list">
					{bookmarks.length === 0 && <p className="bible-empty">No bookmarks yet. Star a verse while reading to save it here.</p>}
					{bookmarks.map((key) => (
						<div key={key} className="bible-row">
							<button type="button" className="bible-link" onClick={() => {
								const ref = parseReference(key.replace(/:\d+$/, ""));
								if (ref) { setBook(ref.book); setChapter(ref.chapter); setTab("read"); }
							}}>{key}</button>
							<button type="button" className="bible-btn ghost" onClick={() => update({ bookmarks: bookmarks.filter((k) => k !== key) })}>Remove</button>
						</div>
					))}
				</div>
			)}

			{tab === "plan" && (
				<div className="bible-list">
					<p className="bible-empty">Day {planDay} of {PLAN_DAYS}. Chapters for today:</p>
					{day.map(({ book: b, chapter: c }) => (
						<div key={`${b}${c}`} className="bible-row">
							<button type="button" className="bible-link" onClick={() => { setBook(b); setChapter(c); setTab("read"); }}>{b} {c}</button>
							<span className="bible-muted">{progress.includes(`${b} ${c}`) ? "Read" : "To read"}</span>
						</div>
					))}
					<div className="bible-bar">
						<button type="button" className="bible-btn" onClick={() => update({ planDay: Math.max(1, planDay - 1) })}>Previous day</button>
						<button type="button" className="bible-btn" onClick={() => update({ planDay: Math.min(PLAN_DAYS, planDay + 1) })}>Next day</button>
					</div>
					<p className="bible-muted">Chapters read: {progress.length}</p>
				</div>
			)}
		</div>
	);
}

// One app per translation, as requested. Each opens the same reader preset to that version.
export function BibleNKJVApp(props) { return <BibleApp {...props} defaultVersion="nkjv" />; }
export function BibleKJVApp(props) { return <BibleApp {...props} defaultVersion="kjv" />; }
export function BibleWEBApp(props) { return <BibleApp {...props} defaultVersion="web" />; }
export function BibleBBEApp(props) { return <BibleApp {...props} defaultVersion="bbe" />; }
