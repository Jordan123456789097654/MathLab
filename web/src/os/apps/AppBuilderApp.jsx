// App Builder: a project editor for apps made of HTML, CSS and JavaScript.
// A project can be saved on this device (it appears in the launcher) or submitted to the store.
// Saved projects use the same package format the store uses ("mathlabos-app-2").
import { useEffect, useState } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import { api } from "../../lib/api.js";
import "./appbuilder.css";

const KEY = "mathlabos-sideload-v1";
const MAX_LOCAL_BYTES = 300 * 1024;
const FORMAT = "mathlabos-app-2";
const CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];
const VALID_VERSION = /^[A-Za-z0-9._-]{1,40}$/;
const TABS = [
	{ key: "html", label: "HTML" },
	{ key: "css", label: "CSS" },
	{ key: "js", label: "JavaScript" },
];

const STARTER = {
	html: `<h1>Hello from my app</h1>
<p>Count: <span id="count">0</span></p>
<button id="add">Add one</button>`,
	css: `body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; color: #111; background: #fff; }
h1 { margin: 0 0 8px; }
button { font: inherit; padding: 8px 14px; border: none; border-radius: 8px; background: #4f7cf7; color: #fff; cursor: pointer; }`,
	js: `document.getElementById("add").addEventListener("click", () => {
  const count = document.getElementById("count");
  count.textContent = Number(count.textContent) + 1;
});`,
};

const STUB_SJ = "<script>window.sj={storage:{get:function(){return Promise.resolve(null)},set:function(){return Promise.resolve(true)},remove:function(){return Promise.resolve(true)}},"
	+ "files:{pick:function(){return Promise.reject(new Error('Files work when the app runs in the desktop'))}},"
	+ "notify:function(){return Promise.resolve(true)},window:{close:function(){}}};</script>";

function readMap() {
	try {
		return JSON.parse(localStorage.getItem(KEY) || "{}");
	} catch {
		return {};
	}
}

function projectsOf(map) {
	return Object.values(map)
		.filter((r) => r && (r.kind === "project" || r.kind === "html"))
		.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function newId() {
	return "project-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function permissionsFrom(files, notify) {
	const list = [];
	if (files) list.push("files-pick");
	if (notify) list.push("notifications");
	return list;
}

function packageFrom(code, permissions) {
	return JSON.stringify({ format: FORMAT, html: code.html, css: code.css, js: code.js, permissions });
}

// Preview: the same page the desktop builds, minus the desktop bridge (which only exists inside the desktop).
function previewDoc(code) {
	const html = code.html && code.html.trim() ? code.html : "<body></body>";
	const head = "<style>" + code.css.replace(/<\/style/gi, "<\\/style") + "</style>" + STUB_SJ;
	const withHead = /<head[^>]*>/i.test(html)
		? html.replace(/<head[^>]*>/i, (m) => m + head)
		: "<!DOCTYPE html><html><head>" + head + "</head><body>" + html + "</body></html>";
	const js = code.js.replace(/<\/script/gi, "<\\/script");
	return /<\/body\s*>/i.test(withHead)
		? withHead.replace(/<\/body\s*>/i, () => "<script>" + js + "</script></body>")
		: withHead + "<script>" + js + "</script>";
}

// Reads an image, scales it to 128 x 128, and returns it as a PNG data URL (or JPEG if PNG is too big).
function readIcon(file) {
	return new Promise((resolve, reject) => {
		if (!file) return reject(new Error("No file chosen."));
		if (!/^image\/(png|jpeg)$/.test(file.type)) return reject(new Error("The icon must be a PNG or JPEG image."));
		const img = new Image();
		img.onload = () => {
			const canvas = document.createElement("canvas");
			canvas.width = 128;
			canvas.height = 128;
			const ctx = canvas.getContext("2d");
			const side = Math.min(img.width, img.height);
			ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 128, 128);
			let url = canvas.toDataURL("image/png");
			if (url.length > 60000) url = canvas.toDataURL("image/jpeg", 0.85);
			if (url.length > 60000) return reject(new Error("That icon is too large even after shrinking it."));
			resolve(url);
		};
		img.onerror = () => reject(new Error("Could not read that image."));
		img.src = URL.createObjectURL(file);
	});
}

export default function AppBuilderApp() {
	const [projects, setProjects] = useState(() => projectsOf(readMap()));
	const [mine, setMine] = useState([]); // the signed-in developer's store submissions
	const [currentId, setCurrentId] = useState(null);
	const [storeId, setStoreId] = useState(null);
	const [tab, setTab] = useState("html");
	const [code, setCode] = useState(STARTER);
	const [preview, setPreview] = useState(() => previewDoc(STARTER));
	const [meta, setMeta] = useState({
		name: "My app",
		summary: "",
		description: "",
		developer: "",
		category: CATEGORIES[0],
		version: "1.0.0",
		changelog: "",
		icon: "",
		files: false,
		notify: false,
	});
	const [message, setMessage] = useState("");
	const [isError, setIsError] = useState(false);
	const [busy, setBusy] = useState(false);

	// Keep the preview in step with the code, without reloading on every keystroke.
	useEffect(() => {
		const t = setTimeout(() => setPreview(previewDoc(code)), 300);
		return () => clearTimeout(t);
	}, [code]);

	// Load the developer's store submissions so each project shows its store status.
	useEffect(() => {
		api("GET", "/api/store/mine")
			.then((res) => setMine(res.apps || []))
			.catch(() => setMine([]));
	}, []);

	function say(text, error = false) {
		setMessage(text);
		setIsError(error);
	}

	function setField(key, value) {
		setMeta((m) => ({ ...m, [key]: value }));
	}

	function startNew() {
		setCurrentId(null);
		setStoreId(null);
		setCode(STARTER);
		setMeta({ name: "My app", summary: "", description: "", developer: "", category: CATEGORIES[0], version: "1.0.0", changelog: "", icon: "", files: false, notify: false });
		say("New project. Write some code, then save it.");
	}

	function open(record) {
		setCurrentId(record.id);
		setStoreId(record.storeId || null);
		let project = { html: record.html || "", css: "", js: "", permissions: [] };
		if (record.kind === "project") {
			try {
				project = JSON.parse(record.packageContent || "{}");
			} catch {}
		}
		setCode({ html: project.html || "", css: project.css || "", js: project.js || "" });
		const perms = project.permissions || record.permissions || [];
		setMeta({
			name: record.name || "My app",
			summary: record.summary || "",
			description: record.description || "",
			developer: record.developer || "",
			category: record.category || CATEGORIES[0],
			version: record.version || "1.0.0",
			changelog: "",
			icon: record.icon || "",
			files: perms.includes("files-pick"),
			notify: perms.includes("notifications"),
		});
		say("Opened " + (record.name || "project") + ".");
	}

	function validate() {
		const name = meta.name.trim();
		if (!name || name.length > 100) return "Give the app a name (up to 100 characters).";
		if (!code.html.trim() && !code.js.trim()) return "Write some HTML or JavaScript first.";
		if (!VALID_VERSION.test(meta.version)) return "Version: letters, numbers, dots, dashes or underscores (up to 40 characters).";
		return null;
	}

	function save() {
		const problem = validate();
		if (problem) return say(problem, true);
		const map = readMap();
		const id = currentId || newId();
		const now = Date.now();
		const existing = map[id];
		const permissions = permissionsFrom(meta.files, meta.notify);
		const packageContent = packageFrom(code, permissions);
		map[id] = {
			id,
			name: meta.name.trim().slice(0, 100),
			kind: "project",
			summary: meta.summary.slice(0, 200),
			description: meta.description.slice(0, 4000),
			developer: meta.developer.slice(0, 100),
			category: meta.category,
			version: meta.version,
			icon: meta.icon,
			permissions,
			packageContent,
			storeId: storeId || existing?.storeId || null,
			createdAt: existing?.createdAt ?? now,
			updatedAt: now,
		};
		const text = JSON.stringify(map);
		if (text.length > MAX_LOCAL_BYTES) {
			return say("Your saved projects would use more than 300 KB. Delete one first.", true);
		}
		try {
			localStorage.setItem(KEY, text);
		} catch {
			return say("Could not save: this browser's storage is full.", true);
		}
		setCurrentId(id);
		setProjects(projectsOf(map));
		say("Saved on this device. Find \"" + meta.name.trim() + "\" in the launcher.");
		return id;
	}

	function remove() {
		if (!currentId) return;
		if (!window.confirm("Delete this project from this device? This cannot be undone.")) return;
		const map = readMap();
		delete map[currentId];
		try {
			localStorage.setItem(KEY, JSON.stringify(map));
		} catch {
			return say("Could not delete the project.", true);
		}
		setProjects(projectsOf(map));
		startNew();
		say("Deleted from this device. Store submissions are not affected.");
	}

	async function submit() {
		const problem = validate();
		if (problem) return say(problem, true);
		if (!meta.summary.trim()) return say("Add a short summary for the store (up to 200 characters).", true);
		if (!meta.description.trim()) return say("Add a description for the store.", true);
		if (!meta.developer.trim()) return say("Add your developer name.", true);
		if (!meta.icon) return say("Add an icon (PNG or JPEG) before submitting.", true);

		// Keep a copy on this device first, so the store link is never lost.
		const id = currentId || save();
		if (!id) return;
		const permissions = permissionsFrom(meta.files, meta.notify);
		const packageContent = packageFrom(code, permissions);
		const privacy = { usesFiles: meta.files, usesNotifications: meta.notify };
		setBusy(true);
		try {
			let result;
			if (storeId) {
				if (!meta.changelog.trim()) throw new Error("Describe what changed in this version.");
				result = await api("POST", "/api/store/apps/" + storeId + "/versions", {
					version: meta.version,
					changelog: meta.changelog.trim(),
					packageContent,
				});
				say("New version submitted. It will appear in the store once an admin approves it.");
			} else {
				result = await api("POST", "/api/store/apps", {
					name: meta.name.trim(),
					developer: meta.developer.trim(),
					category: meta.category,
					summary: meta.summary.trim(),
					description: meta.description.trim(),
					icon: meta.icon,
					screenshots: [],
					version: meta.version,
					changelog: "First version",
					privacy,
					packageContent,
				});
				setStoreId(result.app.id);
				say("Submitted. It will appear in the store once an admin approves it.");
			}
			const newStoreId = result.app?.id || storeId;
			// Remember the store link on the local copy.
			const map = readMap();
			if (map[id]) {
				map[id].storeId = newStoreId;
				localStorage.setItem(KEY, JSON.stringify(map));
				setProjects(projectsOf(map));
			}
			setStoreId(newStoreId);
			const refreshed = await api("GET", "/api/store/mine");
			setMine(refreshed.apps || []);
		} catch (err) {
			say(err.message, true);
		} finally {
			setBusy(false);
		}
	}

	async function onIcon(e) {
		const file = e.target.files?.[0];
		e.target.value = "";
		try {
			const url = await readIcon(file);
			setField("icon", url);
			say("Icon ready.");
		} catch (err) {
			say(err.message, true);
		}
	}

	function storeStatus(sid) {
		const app = mine.find((a) => a.id === sid);
		if (!app) return null;
		if (app.status === "approved") return "In the store";
		if (app.status === "pending") return "Waiting for approval";
		if (app.status === "rejected") return "Rejected";
		if (app.status === "removed") return "Removed from the store";
		return app.status;
	}

	const currentStatus = storeId ? storeStatus(storeId) : null;
	const currentApp = storeId ? mine.find((a) => a.id === storeId) : null;

	return (
		<div className="ab-root">
			<header className="ab-header">
				<span className="ab-icon"><Icon name="code" size={22} /></span>
				<span className="ab-title">App Builder</span>
				<span className="ab-count">{projects.length} {projects.length === 1 ? "project" : "projects"}</span>
			</header>

			<div className="ab-body">
				<aside className="ab-list" aria-label="Your projects">
					<button className="ab-btn ab-btn--primary" onClick={startNew}>New project</button>
					{projects.length === 0 && <p className="ab-empty">No projects yet.</p>}
					<ul className="ab-apps">
						{projects.map((r) => (
							<li key={r.id}>
								<button
									className={"ab-app" + (r.id === currentId ? " ab-app--active" : "")}
									onClick={() => open(r)}
									aria-current={r.id === currentId ? "true" : undefined}
								>
									{r.name}
								</button>
							</li>
						))}
					</ul>
				</aside>

				<section className="ab-editor" aria-label="Project editor">
					<div className="ab-row">
						<label className="ab-label" htmlFor="ab-name">Name</label>
						<input id="ab-name" className="ab-input" value={meta.name} maxLength={100} onChange={(e) => setField("name", e.target.value)} />
						<label className="ab-label" htmlFor="ab-version">Version</label>
						<input id="ab-version" className="ab-input ab-input--small" value={meta.version} maxLength={40} onChange={(e) => setField("version", e.target.value)} />
					</div>

					<div className="ab-tabs" role="tablist">
						{TABS.map((t) => (
							<button
								key={t.key}
								role="tab"
								aria-selected={tab === t.key}
								className={"ab-tab" + (tab === t.key ? " ab-tab--active" : "")}
								onClick={() => setTab(t.key)}
							>
								{t.label}
							</button>
						))}
					</div>
					<textarea
						className="ab-code"
						value={code[tab]}
						spellCheck={false}
						aria-label={TABS.find((t) => t.key === tab).label + " code"}
						onChange={(e) => setCode((c) => ({ ...c, [tab]: e.target.value }))}
						onKeyDown={(e) => {
							// Tab inserts two spaces instead of leaving the editor.
							if (e.key === "Tab") {
								e.preventDefault();
								const el = e.target;
								const { selectionStart: s, selectionEnd: end, value } = el;
								const next = value.slice(0, s) + "  " + value.slice(end);
								setCode((c) => ({ ...c, [tab]: next }));
								requestAnimationFrame(() => {
									el.selectionStart = el.selectionEnd = s + 2;
								});
							}
						}}
					/>

					<details className="ab-details">
						<summary>Store details</summary>
						<div className="ab-grid">
							<label className="ab-label" htmlFor="ab-summary">Summary</label>
							<input id="ab-summary" className="ab-input" value={meta.summary} maxLength={200} onChange={(e) => setField("summary", e.target.value)} />
							<label className="ab-label" htmlFor="ab-desc">Description</label>
							<textarea id="ab-desc" className="ab-textarea" value={meta.description} maxLength={4000} onChange={(e) => setField("description", e.target.value)} />
							<label className="ab-label" htmlFor="ab-dev">Developer</label>
							<input id="ab-dev" className="ab-input" value={meta.developer} maxLength={100} onChange={(e) => setField("developer", e.target.value)} />
							<label className="ab-label" htmlFor="ab-cat">Category</label>
							<select id="ab-cat" className="ab-input" value={meta.category} onChange={(e) => setField("category", e.target.value)}>
								{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
							</select>
							<label className="ab-label" htmlFor="ab-icon">Icon</label>
							<div className="ab-icon-row">
								{meta.icon && <img className="ab-icon-preview" src={meta.icon} alt="" width={40} height={40} />}
								<input id="ab-icon" type="file" accept="image/png,image/jpeg" onChange={onIcon} />
							</div>
							<span className="ab-label">Permissions</span>
							<div className="ab-checks">
								<label><input type="checkbox" checked={meta.files} onChange={(e) => setField("files", e.target.checked)} /> Open files the user picks</label>
								<label><input type="checkbox" checked={meta.notify} onChange={(e) => setField("notify", e.target.checked)} /> Show notifications</label>
							</div>
							{storeId && (
								<>
									<label className="ab-label" htmlFor="ab-changelog">What changed</label>
									<input id="ab-changelog" className="ab-input" value={meta.changelog} maxLength={500} onChange={(e) => setField("changelog", e.target.value)} />
								</>
							)}
						</div>
					</details>

					<div className="ab-footer">
						<span className={"ab-message" + (isError ? " ab-message--error" : "")} role="status">{message}</span>
						<div className="ab-actions">
							{currentId && <button className="ab-btn" onClick={remove}>Delete</button>}
							<button className="ab-btn" onClick={save} disabled={busy}>Save on this device</button>
							<button className="ab-btn ab-btn--primary" onClick={submit} disabled={busy}>
								{busy ? "Submitting…" : storeId ? "Submit new version" : "Submit to store"}
							</button>
						</div>
					</div>
					{storeId && (
						<p className="ab-store-status">
							Store status: <strong>{currentStatus || "Checking…"}</strong>
							{currentApp?.rejectionReason ? " — " + currentApp.rejectionReason : ""}
						</p>
					)}
				</section>

				<section className="ab-preview" aria-label="Live preview">
					<div className="ab-preview-label">Preview</div>
					<iframe className="ab-frame" title="App preview" sandbox="allow-scripts" srcDoc={preview} />
				</section>
			</div>
		</div>
	);
}
