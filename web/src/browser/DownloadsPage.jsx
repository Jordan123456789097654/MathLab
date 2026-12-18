import { useEffect, useState } from "react";
import { Icon } from "../components/Icons.jsx";

const DOWNLOADS_KEY = "mathlabos-browser-downloads-v1";

function timeLabel(ts) {
	const d = new Date(ts);
	const today = new Date();
	if (d.toDateString() === today.toDateString())
		return "Today " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
	const yesterday = new Date(Date.now() - 86400000);
	if (d.toDateString() === yesterday.toDateString())
		return "Yesterday " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
	return (
		d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
		" " +
		d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
	);
}

function readEntries() {
	try {
		return JSON.parse(localStorage.getItem(DOWNLOADS_KEY) || "[]");
	} catch {
		return [];
	}
}

export default function DownloadsPage() {
	const [entries, setEntries] = useState(readEntries);

	function refresh() {
		setEntries(readEntries());
	}

	useEffect(() => {
		window.addEventListener("mathlab-downloads-changed", refresh);
		return () => window.removeEventListener("mathlab-downloads-changed", refresh);
	}, []);

	function clear() {
		if (!confirm("Clear all download history?")) return;
		localStorage.removeItem(DOWNLOADS_KEY);
		setEntries([]);
	}

	function remove(index) {
		const next = entries.filter((_, i) => i !== index);
		localStorage.setItem(DOWNLOADS_KEY, JSON.stringify(next));
		setEntries(next);
	}

	return (
		<div className="internal-body">
			<div className="row-tools">
				<span className="spacer-flex" />
				<button className="button" onClick={refresh}>Refresh</button>
				<button className="button danger" onClick={clear} disabled={entries.length === 0}>
					Clear downloads
				</button>
			</div>

			{entries.length === 0 && (
				<p className="empty-note">
					No downloads recorded yet. Files downloaded via links with a{" "}
					<code>download</code> attribute will appear here.
				</p>
			)}

			{entries.map((entry, i) => (
				<div key={entry.id || `${entry.time}-${entry.url}-${i}`} className="list-row downloads-entry">
					<span className="what">
						<span className="download-name">{entry.name || "Unknown file"}</span>
						<small className="download-url">{entry.url}</small>
					</span>
					<span className="download-time">{timeLabel(entry.time)}</span>
					<span className="row-actions">
						{entry.url && (
							<a className="icon-btn" href={entry.url} download={entry.name || "file"} target="_blank" rel="noreferrer" title="Open / Re-download">
								<Icon name="download" size={16} />
							</a>
						)}
						<button className="icon-btn" title="Remove from list" onClick={() => remove(i)}>
							<Icon name="trash" size={16} />
						</button>
					</span>
				</div>
			))}
		</div>
	);
}
