// App Builder: write HTML, see it live, and save it as an app that appears in the launcher.
// Saved apps live in the same store as sideloaded apps (mathlabos-sideload-v1) with kind "html".
// They run in a sandbox with scripts only, so they cannot reach the desktop's storage.
import { useEffect, useState } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import "./appbuilder.css";

const KEY = "mathlabos-sideload-v1";
const MAX_BYTES = 300 * 1024;
const PREVIEW_DELAY_MS = 300;

const STARTER = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #fff; color: #111; }
  h1 { margin: 0 0 8px; }
  button { font: inherit; padding: 8px 14px; border-radius: 8px; border: none; background: #4f7cf7; color: #fff; cursor: pointer; }
</style>
</head>
<body>
  <h1>Hello from my app</h1>
  <p>Count: <span id="count">0</span></p>
  <button onclick="count.textContent = Number(count.textContent) + 1">Add one</button>
</body>
</html>`;

function readMap() {
	try {
		return JSON.parse(localStorage.getItem(KEY) || "{}");
	} catch {
		return {};
	}
}

function htmlApps(map) {
	return Object.values(map)
		.filter((r) => r && r.kind === "html")
		.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function newId() {
	return "html-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export default function AppBuilderApp() {
	const [apps, setApps] = useState(() => htmlApps(readMap()));
	const [currentId, setCurrentId] = useState(null);
	const [name, setName] = useState("My app");
	const [html, setHtml] = useState(STARTER);
	const [preview, setPreview] = useState(STARTER);
	const [message, setMessage] = useState("");
	const [isError, setIsError] = useState(false);

	// The preview follows the code, but waits briefly so it does not reload on every keystroke.
	useEffect(() => {
		const t = setTimeout(() => setPreview(html), PREVIEW_DELAY_MS);
		return () => clearTimeout(t);
	}, [html]);

	function say(text, error = false) {
		setMessage(text);
		setIsError(error);
	}

	function startNew() {
		setCurrentId(null);
		setName("My app");
		setHtml(STARTER);
		say("New app. Write some HTML, then save it.");
	}

	function load(record) {
		setCurrentId(record.id);
		setName(record.name || "My app");
		setHtml(record.html || "");
		say("Opened " + (record.name || "app") + ".");
	}

	function save() {
		const cleanName = name.trim().slice(0, 60);
		if (!cleanName) return say("Give your app a name.", true);
		if (!html.trim()) return say("Add some HTML first.", true);

		const map = readMap();
		const id = currentId || newId();
		const now = Date.now();
		const existing = map[id];
		map[id] = {
			id,
			name: cleanName,
			kind: "html",
			html,
			version: "1.0",
			permissions: [],
			createdAt: existing?.createdAt ?? now,
			updatedAt: now,
		};

		const text = JSON.stringify(map);
		if (text.length > MAX_BYTES) {
			return say("Your apps would use more than 300 KB of storage. Delete an app first.", true);
		}
		try {
			localStorage.setItem(KEY, text);
		} catch {
			return say("Could not save: this browser's storage is full.", true);
		}
		setCurrentId(id);
		setApps(htmlApps(map));
		say("Saved. Open the launcher to find \"" + cleanName + "\".");
	}

	function remove() {
		if (!currentId) return;
		if (!window.confirm("Delete this app? This cannot be undone.")) return;
		const map = readMap();
		delete map[currentId];
		try {
			localStorage.setItem(KEY, JSON.stringify(map));
		} catch {
			return say("Could not delete the app.", true);
		}
		setApps(htmlApps(map));
		startNew();
		say("Deleted.");
	}

	return (
		<div className="ab-root">
			<header className="ab-header">
				<span className="ab-icon"><Icon name="code" size={22} /></span>
				<span className="ab-title">App Builder</span>
				<span className="ab-count">{apps.length} {apps.length === 1 ? "app" : "apps"}</span>
			</header>

			<div className="ab-body">
				<aside className="ab-list" aria-label="Your apps">
					<button className="ab-btn ab-btn--primary" onClick={startNew}>New app</button>
					{apps.length === 0 && <p className="ab-empty">No apps yet. Write some HTML and save it.</p>}
					<ul className="ab-apps">
						{apps.map((r) => (
							<li key={r.id}>
								<button
									className={"ab-app" + (r.id === currentId ? " ab-app--active" : "")}
									onClick={() => load(r)}
									aria-current={r.id === currentId ? "true" : undefined}
								>
									{r.name}
								</button>
							</li>
						))}
					</ul>
				</aside>

				<section className="ab-editor" aria-label="Code editor">
					<div className="ab-row">
						<label className="ab-label" htmlFor="ab-name">Name</label>
						<input
							id="ab-name"
							className="ab-input"
							value={name}
							maxLength={60}
							onChange={(e) => setName(e.target.value)}
						/>
					</div>
					<textarea
						className="ab-code"
						value={html}
						spellCheck={false}
						aria-label="HTML code"
						onChange={(e) => setHtml(e.target.value)}
						onKeyDown={(e) => {
							// Tab inserts two spaces instead of leaving the editor.
							if (e.key === "Tab") {
								e.preventDefault();
								const el = e.target;
								const { selectionStart: s, selectionEnd: end, value } = el;
								const next = value.slice(0, s) + "  " + value.slice(end);
								setHtml(next);
								requestAnimationFrame(() => {
									el.selectionStart = el.selectionEnd = s + 2;
								});
							}
						}}
					/>
					<div className="ab-footer">
						<span className={"ab-message" + (isError ? " ab-message--error" : "")} role="status">{message}</span>
						<div className="ab-actions">
							{currentId && (
								<button className="ab-btn" onClick={remove}>Delete</button>
							)}
							<button className="ab-btn ab-btn--primary" onClick={save}>Save app</button>
						</div>
					</div>
				</section>

				<section className="ab-preview" aria-label="Live preview">
					<div className="ab-preview-label">Preview</div>
					<iframe
						className="ab-frame"
						title="App preview"
						sandbox="allow-scripts"
						srcDoc={preview}
					/>
				</section>
			</div>
		</div>
	);
}
