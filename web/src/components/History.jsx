import { useState } from "react";
import { Icon } from "./Icons.jsx";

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

// Browsing history, grouped by day, with search, per-entry delete and clear by range.
export default function History({ state, onChange, onOpen }) {
	const [query, setQuery] = useState("");
	const [range, setRange] = useState("all");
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
					{group.items.map((item) => (
						<div key={item.time + item.url} className="list-row">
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
