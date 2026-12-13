// A verse of the day for the desktop. The same verse shows for everyone on the same date.
// Text comes from bible-api.com (King James Version, public domain). The verse for each day
// is cached on this device so the page does not refetch it on every load.
import { useEffect, useState } from "react";

// A fixed list of well-known verses. The day of the year picks one.
const VERSES = [
	"John 3:16", "Psalm 23:1", "Philippians 4:13", "Proverbs 3:5", "Romans 8:28",
	"Isaiah 40:31", "Joshua 1:9", "Psalm 46:1", "Matthew 11:28", "Jeremiah 29:11",
	"Psalm 119:105", "Romans 12:2", "Galatians 5:22", "Ephesians 2:8", "Colossians 3:23",
	"1 Corinthians 13:4", "Psalm 118:24", "Micah 6:8", "Matthew 6:34", "Proverbs 16:3",
	"Hebrews 11:1", "2 Timothy 1:7", "Lamentations 3:22", "Psalm 37:4", "James 1:5",
	"Matthew 5:16", "Deuteronomy 31:6", "Psalm 27:1", "1 Peter 5:7", "Romans 15:13",
];

function dayOfYear(date) {
	const start = new Date(date.getFullYear(), 0, 0);
	return Math.floor((date - start) / 86400000);
}

export function verseForToday(date = new Date()) {
	return VERSES[dayOfYear(date) % VERSES.length];
}

export default function DailyVerse() {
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
		if (text) return;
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
	}, [reference, key, text]);

	return (
		<aside className="os-daily-verse" aria-label="Verse of the day">
			<div className="os-daily-verse-label">Verse of the day</div>
			<p className="os-daily-verse-text">{text || "Loading today's verse…"}</p>
			<div className="os-daily-verse-ref">{reference} (KJV)</div>
		</aside>
	);
}
