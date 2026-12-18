// A verse of the day for the desktop. The same verse shows for everyone on the same date.
// Text comes from bible-api.com (King James Version, public domain). The verse for each day
// is cached on this device so the page does not refetch it on every load.
import { useEffect, useState } from "react";

// A fixed list of well-known verses. The day of the year picks one.
const VERSES = [
	"John 3:16", "Jeremiah 29:11", "Philippians 4:13", "Psalm 23:1", "Genesis 1:1",
	"Proverbs 3:5-6", "Romans 8:28", "Philippians 4:6-7", "Isaiah 41:10", "1 Corinthians 13:4-5",
	"Romans 3:23", "Romans 6:23", "John 14:6", "Joshua 1:9", "Isaiah 40:31",
	"Ephesians 2:8-9", "Romans 5:8", "Romans 12:2", "Matthew 6:33", "2 Corinthians 5:17",
	"Galatians 5:22-23", "2 Timothy 1:7", "1 Peter 5:7", "Hebrews 11:1", "Matthew 11:28",
	"1 John 1:9", "Psalm 46:1", "Psalm 119:105", "Deuteronomy 31:6", "Micah 6:8",
	"Isaiah 53:5", "2 Corinthians 5:21", "Galatians 2:20", "John 15:13", "1 Peter 2:24",
	"Mark 8:36", "Matthew 7:21", "James 4:14", "Hebrews 4:12", "Proverbs 14:12",
	"Galatians 6:7", "Matthew 10:28", "Romans 8:31", "Romans 8:38-39", "John 16:33",
	"1 Corinthians 16:13", "Ephesians 6:12", "Psalm 34:18", "2 Corinthians 4:17-18", "Revelation 21:4",
];

function dayOfYear(date) {
	const start = new Date(date.getFullYear(), 0, 0);
	return Math.floor((date - start) / 86400000);
}

export function verseForToday(date = new Date()) {
	return VERSES[dayOfYear(date) % VERSES.length];
}

function readShowDailyVerse() {
	try {
		const raw = localStorage.getItem("mathlabos-shell-v1");
		if (!raw) return true;
		const parsed = JSON.parse(raw);
		return parsed?.showDailyVerse !== false;
	} catch {
		return true;
	}
}

export default function DailyVerse() {
	const [visible, setVisible] = useState(readShowDailyVerse);
	const reference = verseForToday();
	const key = "mathlabos-verse-" + new Date().toISOString().slice(0, 10);
	const [text, setText] = useState(() => {
		try {
			return localStorage.getItem(key) || "";
		} catch {
			return "";
		}
	});

	useEffect(() => {
		function syncVisible() {
			setVisible(readShowDailyVerse());
		}
		window.addEventListener("mathlabos-shell", syncVisible);
		window.addEventListener("storage", syncVisible);
		return () => {
			window.removeEventListener("mathlabos-shell", syncVisible);
			window.removeEventListener("storage", syncVisible);
		};
	}, []);

	useEffect(() => {
		if (!visible || text) return;
		let live = true;
		fetch("https://bible-api.com/" + encodeURIComponent(reference) + "?translation=kjv")
			.then((r) => (r.ok ? r.json() : Promise.reject(new Error("verse"))))
			.then((d) => {
				const body = String(d.text || "").replace(/\s+/g, " ").trim();
				if (!body) return;
				if (live) setText(body);
				try {
					localStorage.setItem(key, body);
				} catch {
					/* storage full: show the verse without caching it */
				}
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	}, [reference, key, text, visible]);

	if (visible === false) return null;

	return (
		<aside className="os-daily-verse" aria-label="Verse of the day">
			<div className="os-daily-verse-label">Verse of the day</div>
			<p className="os-daily-verse-text">{text || "Loading today's verse…"}</p>
			<div className="os-daily-verse-ref">{reference} (KJV)</div>
		</aside>
	);
}
