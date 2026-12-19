// A verse of the day for the desktop. The same verse shows for everyone on the same date,
// or users can pick from 50 presets or enter their own custom verse.
// Text comes from bible-api.com (King James Version, public domain) and is cached locally.
import { useEffect, useState } from "react";

// 50 well-known Bible verse presets.
export const VERSE_PRESETS = [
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

const VERSE_CFG_KEY = "mathlabos-verse-config-v1";

function loadVerseConfig() {
	try {
		const raw = JSON.parse(localStorage.getItem(VERSE_CFG_KEY) || "{}");
		return {
			mode: raw.mode === "preset" || raw.mode === "custom" ? raw.mode : "daily",
			presetRef: VERSE_PRESETS.includes(raw.presetRef) ? raw.presetRef : VERSE_PRESETS[0],
			customRef: typeof raw.customRef === "string" ? raw.customRef : "",
			customText: typeof raw.customText === "string" ? raw.customText : "",
		};
	} catch {
		return { mode: "daily", presetRef: VERSE_PRESETS[0], customRef: "", customText: "" };
	}
}

function saveVerseConfig(cfg) {
	try {
		localStorage.setItem(VERSE_CFG_KEY, JSON.stringify(cfg));
	} catch {}
}

function dayOfYear(date) {
	const start = new Date(date.getFullYear(), 0, 0);
	return Math.floor((date - start) / 86400000);
}

export function verseForToday(date = new Date()) {
	return VERSE_PRESETS[dayOfYear(date) % VERSE_PRESETS.length];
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
	const [cfg, setCfg] = useState(loadVerseConfig);
	const [configOpen, setConfigOpen] = useState(false);

	const activeReference = cfg.mode === "custom"
		? (cfg.customRef.trim() || "Custom Verse")
		: cfg.mode === "preset"
			? cfg.presetRef
			: verseForToday();

	const cacheKey = cfg.mode === "daily"
		? "mathlabos-verse-" + new Date().toISOString().slice(0, 10)
		: "mathlabos-verse-ref-" + activeReference.toLowerCase().replace(/\s+/g, "_");

	const [text, setText] = useState(() => {
		if (cfg.mode === "custom" && cfg.customText.trim()) return cfg.customText.trim();
		try {
			return localStorage.getItem(cacheKey) || "";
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
		if (cfg.mode === "custom" && cfg.customText.trim()) {
			setText(cfg.customText.trim());
			return;
		}
		try {
			const cached = localStorage.getItem(cacheKey);
			if (cached) {
				setText(cached);
				return;
			}
		} catch {}
		setText("");
	}, [cacheKey, cfg.mode, cfg.customText]);

	useEffect(() => {
		if (!visible || text) return;
		if (cfg.mode === "custom" && !cfg.customRef.trim()) return;
		let live = true;
		fetch("https://bible-api.com/" + encodeURIComponent(activeReference) + "?translation=kjv")
			.then((r) => (r.ok ? r.json() : Promise.reject(new Error("verse"))))
			.then((d) => {
				const body = String(d.text || "").replace(/\s+/g, " ").trim();
				if (!body) return;
				if (live) setText(body);
				try {
					localStorage.setItem(cacheKey, body);
				} catch {
					/* storage full: show the verse without caching it */
				}
			})
			.catch(() => {});
		return () => {
			live = false;
		};
	}, [activeReference, cacheKey, cfg.mode, cfg.customRef, text, visible]);

	function updateCfg(patch) {
		const next = { ...cfg, ...patch };
		setCfg(next);
		saveVerseConfig(next);
	}

	if (visible === false) return null;

	return (
		<aside className="os-daily-verse" aria-label="Verse of the day">
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<div className="os-daily-verse-label">Verse of the day</div>
				<button
					type="button"
					className="os-widget-pill"
					style={{ fontSize: 10, padding: "2px 7px" }}
					onClick={() => setConfigOpen((v) => !v)}
					title="Configure Verse of the Day (50 presets or custom)"
				>
					{configOpen ? "Done" : "Config"}
				</button>
			</div>
			<p className="os-daily-verse-text">{text || (cfg.mode === "custom" ? "Enter a verse reference or custom text in Config." : "Loading verse…")}</p>
			<div className="os-daily-verse-ref">{activeReference}{cfg.mode === "custom" && cfg.customText.trim() ? "" : " (KJV)"}</div>

			{configOpen && (
				<div className="os-daily-verse-config">
					<div className="os-daily-verse-modes">
						<button
							type="button"
							className={`os-widget-pill${cfg.mode === "daily" ? " is-active" : ""}`}
							onClick={() => updateCfg({ mode: "daily" })}
						>
							Daily Auto
						</button>
						<button
							type="button"
							className={`os-widget-pill${cfg.mode === "preset" ? " is-active" : ""}`}
							onClick={() => updateCfg({ mode: "preset" })}
						>
							50 Presets
						</button>
						<button
							type="button"
							className={`os-widget-pill${cfg.mode === "custom" ? " is-active" : ""}`}
							onClick={() => updateCfg({ mode: "custom" })}
						>
							Custom
						</button>
					</div>

					{cfg.mode === "preset" && (
						<select
							className="os-widget-bell-input"
							value={cfg.presetRef}
							onChange={(e) => updateCfg({ presetRef: e.target.value })}
							aria-label="Choose a Bible verse preset"
						>
							{VERSE_PRESETS.map((v, idx) => (
								<option key={v} value={v}>
									{idx + 1}. {v}
								</option>
							))}
						</select>
					)}

					{cfg.mode === "custom" && (
						<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
							<input
								type="text"
								className="os-widget-bell-input"
								value={cfg.customRef}
								onChange={(e) => updateCfg({ customRef: e.target.value })}
								placeholder="Reference (e.g. Psalm 23:1)"
								maxLength={60}
							/>
							<textarea
								className="os-widget-bell-input"
								rows={2}
								value={cfg.customText}
								onChange={(e) => updateCfg({ customText: e.target.value })}
								placeholder="Optional custom text (leave blank to fetch KJV by reference)"
								maxLength={320}
								style={{ resize: "vertical" }}
							/>
						</div>
					)}
				</div>
			)}
		</aside>
	);
}
