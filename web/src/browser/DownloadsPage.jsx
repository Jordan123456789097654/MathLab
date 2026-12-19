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

function writeEntries(next) {
	try {
		localStorage.setItem(DOWNLOADS_KEY, JSON.stringify(next));
		window.dispatchEvent(new Event("mathlab-downloads-changed"));
	} catch {}
}

export async function saveDownloadToFiles(entry) {
	const fileName = (entry?.name || "download.txt").replace(/[/\\:]/g, "_");
	let blob = null;
	let mime = "application/octet-stream";

	if (entry?.url) {
		try {
			const res = await fetch(entry.url);
			if (res.ok) {
				blob = await res.blob();
				mime = blob.type || mime;
			}
		} catch {
			// Cross-origin or non-fetchable URL: fall back to a .url / text reference
		}
	}

	if (!blob) {
		const content = entry?.url
			? `[InternetShortcut]\nURL=${entry.url}\nName=${entry.name || fileName}\n`
			: `Downloaded file: ${fileName}\n`;
		blob = new Blob([content], { type: "text/plain" });
		mime = "text/plain";
	}

	const uploadRes = await fetch(`/api/files/upload?parent=root&name=${encodeURIComponent(fileName)}`, {
		method: "POST",
		headers: { "Content-Type": mime },
		body: blob,
	});
	if (!uploadRes.ok) {
		let msg = `Upload failed (${uploadRes.status})`;
		try {
			const j = await uploadRes.json();
			if (j.error) msg = j.error;
		} catch {}
		throw new Error(msg);
	}
	return uploadRes.json();
}

export default function DownloadsPage() {
	const [entries, setEntries] = useState(readEntries);
	const [savingId, setSavingId] = useState(null);
	const [savedIds, setSavedIds] = useState({});
	const [saveErr, setSaveErr] = useState("");

	function refresh() {
		setEntries(readEntries());
	}

	useEffect(() => {
		window.addEventListener("mathlab-downloads-changed", refresh);
		window.addEventListener("storage", refresh);
		return () => {
			window.removeEventListener("mathlab-downloads-changed", refresh);
			window.removeEventListener("storage", refresh);
		};
	}, []);

	function clear() {
		if (!confirm("Clear all download history?")) return;
		localStorage.removeItem(DOWNLOADS_KEY);
		window.dispatchEvent(new Event("mathlab-downloads-changed"));
		setEntries([]);
	}

	function remove(index) {
		const next = entries.filter((_, i) => i !== index);
		writeEntries(next);
		setEntries(next);
	}

	function updateStatus(index, patch) {
		const next = entries.map((e, i) => (i === index ? { ...e, ...patch } : e));
		writeEntries(next);
		setEntries(next);
	}

	async function handleSaveToFiles(entry, key) {
		setSavingId(key);
		setSaveErr("");
		try {
			await saveDownloadToFiles(entry);
			setSavedIds((prev) => ({ ...prev, [key]: true }));
		} catch (e) {
			setSaveErr(e.message);
		} finally {
			setSavingId(null);
		}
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

			{saveErr && <p className="empty-note" style={{ color: "#f28b82" }}>{saveErr}</p>}

			{entries.length === 0 && (
				<p className="empty-note">
					No downloads recorded yet. Files downloaded via links with a{" "}
					<code>download</code> attribute will appear here.
				</p>
			)}

			{entries.map((entry, i) => {
				const key = entry.id || `${entry.time}-${entry.url}-${i}`;
				const status = entry.status || "completed";
				const progress = typeof entry.progress === "number" ? entry.progress : 100;
				return (
					<div key={key} className="list-row downloads-entry">
						<span className="what">
							<span className="download-name">
								{entry.name || "Unknown file"}
								{status !== "completed" && (
									<small className="download-status-pill"> ({status})</small>
								)}
							</span>
							<small className="download-url">{entry.url}</small>
							{(status === "downloading" || status === "paused") && (
								<div className="download-progress-track">
									<div className="download-progress-fill" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
								</div>
							)}
						</span>
						<span className="download-time">{timeLabel(entry.time)}</span>
						<span className="row-actions">
							{status === "downloading" && (
								<button className="button" onClick={() => updateStatus(i, { status: "paused" })} title="Pause">
									Pause
								</button>
							)}
							{status === "paused" && (
								<button className="button" onClick={() => updateStatus(i, { status: "downloading" })} title="Resume">
									Resume
								</button>
							)}
							{(status === "downloading" || status === "paused") && (
								<button className="button danger" onClick={() => updateStatus(i, { status: "cancelled" })} title="Cancel">
									Cancel
								</button>
							)}
							{status !== "cancelled" && (
								<button
									className="button"
									onClick={() => handleSaveToFiles(entry, key)}
									disabled={savingId === key}
									title="Save to FilesApp"
								>
									{savedIds[key] ? "Saved ✓" : savingId === key ? "Saving…" : "Save to Files"}
								</button>
							)}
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
				);
			})}
		</div>
	);
}
