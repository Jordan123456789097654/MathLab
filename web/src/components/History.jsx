import { useState } from "react";
import { Icon } from "./Icons.jsx";
import { MAX_HISTORY } from "../lib/state.js";

const RANGES = [
	{ key: "hour", label: "Last hour", ms: 60 * 60 * 1000 },
	{ key: "day", label: "Last 24 hours", ms: 24 * 60 * 60 * 1000 },
	{ key: "week", label: "Last 7 days", ms: 7 * 24 * 60 * 60 * 1000 },
	{ key: "all", label: "All time", ms: Infinity },
];

// Human label for a day group: Today, Yesterday, or the full date.
function dayLabel(time) {
	const d = new Date(time);
	const today = new Date();
	const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const same = (a, b) => a.toDateString() === b.toDateString();
	if (same(d, today)) return "Today";
	if (same(d, yesterday)) return "Yesterday";
	return d.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}

// Reads history from a JSON array (or {history: [...]}), or a CSV with url, title and time columns.
// Only http and https addresses are kept.
export function parseHistoryFile(text) {
	const isUrl = (u) => typeof u === "string" && /^https?:\/\//i.test(u);
	const toTime = (t) => {
		if (typeof t === "number") return t > 1e12 ? t : t * 1000;
		const parsed = Date.parse(t);
		return Number.isNaN(parsed) ? Date.now() : parsed;
	};
	const trimmed = text.trim();
	let rows;
	if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
		const data = JSON.parse(trimmed);
		const list = Array.isArray(data) ? data : Array.isArray(data.history) ? data.history : [];
		rows = list.map((h) => ({ url: h.url, title: h.title, time: h.time ?? h.visitTime ?? h.lastVisitTime }));
	} else {
		const lines = trimmed.split(/\r?\n/).filter(Boolean).map(splitCsv);
		if (lines.length === 0) return [];
		const header = lines[0].map((c) => c.trim().toLowerCase());
		const hasHeader = header.includes("url");
		const col = (name, fallback) => (hasHeader && header.indexOf(name) !== -1 ? header.indexOf(name) : fallback);
		const body = hasHeader ? lines.slice(1) : lines;
		rows = body.map((cells) => ({ url: cells[col("url", 0)], title: cells[col("title", 1)], time: cells[col("time", 2)] }));
	}
	return rows.filter((r) => isUrl(r.url)).map((r) => ({ url: r.url, title: r.title || r.url, time: toTime(r.time) }));
}

// One CSV line into its cells, with quoted fields.
function splitCsv(line) {
	const out = [];
	let cell = "";
	let quoted = false;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (quoted) {
			if (ch === '"') {
				if (line[i + 1] === '"') {
					cell += '"';
					i++;
				} else quoted = false;
			} else cell += ch;
		} else if (ch === '"') quoted = true;
		else if (ch === ",") {
			out.push(cell);
			cell = "";
		} else cell += ch;
	}
	out.push(cell);
	return out;
}

// Browsing history, grouped by day, with search, per-entry delete and clear by range.
export default function History({ state, onChange, onOpen }) {
	const [query, setQuery] = useState("");
	const [range, setRange] = useState("all");
	const [notice, setNotice] = useState("");

	function importFile(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (!file) return;
		file
			.text()
			.then((text) => {
				const items = parseHistoryFile(text);
				if (items.length === 0) {
					setNotice("No history entries found in that file.");
					return;
				}
				onChange((draft) => {
					const seen = new Set(draft.history.map((h) => h.url + "|" + h.time));
					for (const item of items) {
						const key = item.url + "|" + item.time;
						if (!seen.has(key)) {
							seen.add(key);
							draft.history.push(item);
						}
					}
					draft.history.sort((a, b) => b.time - a.time);
					draft.history.length = Math.min(draft.history.length, MAX_HISTORY);
				});
				setNotice(`Imported ${items.length} entries.`);
			})
			.catch((err) => setNotice("Could not read that file: " + err.message));
	}
	const q = query.trim().toLowerCase();

	const items = state.history.filter(
		(item) => !q || (item.title || "").toLowerCase().includes(q) || item.url.toLowerCase().includes(q)
	);

	// Group the (already newest-first) items by day.
	const groups = [];
	for (const item of items.slice(0, 1000)) {
		const label = dayLabel(item.time);
		const last = groups[groups.length - 1];
		if (last && last.label === label) last.items.push(item);
		else groups.push({ label, items: [item] });
	}

	function clearRange() {
		const selected = RANGES.find((r) => r.key === range);
		const message = selected.key === "all" ? "Clear all browsing history?" : `Clear history from the ${selected.label.toLowerCase()}?`;
		if (!confirm(message)) return;
		const cutoff = Date.now() - selected.ms;
		onChange((draft) => {
			draft.history = selected.ms === Infinity ? [] : draft.history.filter((item) => item.time < cutoff);
		});
	}

	return (
		<div className="internal-body">
			<div className="row-tools">
				<input className="search-field" type="text" placeholder="Search history" value={query} onChange={(e) => setQuery(e.target.value)} />
				<label className="button file-button">
					Import history (.json, .csv)
					<input type="file" accept=".json,.csv,application/json,text/csv" onChange={importFile} hidden />
				</label>
				{notice && <span className="muted">{notice}</span>}
				<span className="spacer-flex" />
				<select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Time range to clear">
					{RANGES.map((r) => (
						<option key={r.key} value={r.key}>
							{r.label}
						</option>
					))}
				</select>
				<button className="button danger" onClick={clearRange}>
					Clear browsing data
				</button>
			</div>

			{items.length === 0 && (
				<p className="empty-note">{state.history.length ? "No matches." : "No history yet. Pages you visit appear here."}</p>
			)}

			{groups.map((group) => (
				<section key={group.label} className="internal-section">
					<h2>{group.label}</h2>
					{group.items.map((item, idx) => (
						<div key={`${item.time}|${item.url}|${idx}`} className="list-row">
							<span className="when">{new Date(item.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
							<button className="what history-open" onClick={() => onOpen(item.url)}>
								<span>{item.title || item.url}</span>
								<small>{item.url}</small>
							</button>
							<button
								className="icon-btn"
								title="Remove from history"
								onClick={() => onChange((draft) => (draft.history = draft.history.filter((x) => x !== item)))}
							>
								<Icon name="trash" size={16} />
							</button>
						</div>
					))}
				</section>
			))}
		</div>
	);
}
