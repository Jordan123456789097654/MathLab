import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { PERMISSION_TEXT } from "../lib/extensions.js";

// Starter templates, so people can see how an extension is written.
const TEMPLATES = {
	blank: { name: "Blank", description: "", matches: "", permissions: [], js: "", css: "" },
	dark: {
		name: "Dark page (CSS only)",
		description: "Inverts a page's colours so it is easier to read at night.",
		matches: "example.com",
		permissions: ["inject-css"],
		js: "",
		css: "html { filter: invert(1) hue-rotate(180deg); }\nimg, video { filter: invert(1) hue-rotate(180deg); }",
	},
	logger: {
		name: "Page logger (JavaScript)",
		description: "Writes a message to the console each time the page loads.",
		matches: "example.com",
		permissions: ["run-script"],
		js: "sj.log('Loaded on', location.hostname);",
		css: "",
	},
	visits: {
		name: "Visit counter (storage)",
		description: "Counts how many times you have opened this site, and keeps the count in your account.",
		matches: "example.com",
		permissions: ["run-script", "storage"],
		js: "const n = (sj.storage.get('visits') || 0) + 1;\nsj.storage.set('visits', n);\nsj.log('Visits to this site:', n);",
		css: "",
	},
};

export default function Extensions({ state, account, change, onSignIn }) {
	const [community, setCommunity] = useState([]);
	const [error, setError] = useState("");
	const [editing, setEditing] = useState(null);
	const [settingsText, setSettingsText] = useState("");

	// Publish form fields.
	const formRef = useRef(null);
	const [form, setForm] = useState(TEMPLATES.blank);
	const [template, setTemplate] = useState("blank");
	const [editingId, setEditingId] = useState(null);
	const [formStatus, setFormStatus] = useState("");

	const installed = Object.values(state.installed);

	function loadCommunity() {
		if (!account) return;
		api("GET", "/api/extensions")
			.then((d) => setCommunity(d.extensions))
			.catch((e) => setError(e.message));
	}

	useEffect(loadCommunity, [account]);

	async function install(summary) {
		try {
			const { extension } = await api("GET", `/api/extensions/${summary.id}`);
			const details = extension.permissions.map((p) => "- " + (PERMISSION_TEXT[p] ?? p)).join("\n");
			const ok = confirm(
				`Install "${extension.name}" v${extension.version} by ${extension.author}?\n\nIt will be able to:\n${details || "- do nothing extra"}\n\nRuns on: ${extension.matches.join(", ")}`
			);
			if (!ok) return;
			change((s) => {
				const previous = s.installed[extension.id];
				s.installed[extension.id] = {
					id: extension.id,
					name: extension.name,
					author: extension.author,
					version: extension.version,
					matches: extension.matches,
					permissions: extension.permissions,
					js: extension.js,
					css: extension.css,
					enabled: previous ? previous.enabled : true,
					settings: previous?.settings ?? {},
					installedAt: Date.now(),
				};
			});
		} catch (err) {
			alert(err.message);
		}
	}

	function remove(ext) {
		if (!confirm(`Remove "${ext.name}"?`)) return;
		change((s) => {
			delete s.installed[ext.id];
			if (s.extensionData) delete s.extensionData[ext.id];
		});
	}

	function openSettings(ext) {
		setEditing(ext.id);
		setSettingsText(JSON.stringify(ext.settings ?? {}, null, 2));
	}

	function saveSettings(ext) {
		let parsed;
		try {
			parsed = JSON.parse(settingsText || "{}");
		} catch (err) {
			alert("Settings must be valid JSON: " + err.message);
			return;
		}
		change((s) => (s.installed[ext.id].settings = parsed));
		setEditing(null);
	}

	function applyTemplate(key) {
		setTemplate(key);
		setForm(TEMPLATES[key]);
		setEditingId(null);
		setFormStatus("");
	}

	async function editMine(summary) {
		try {
			const { extension } = await api("GET", `/api/extensions/${summary.id}`);
			setEditingId(extension.id);
			setForm({
				name: extension.name,
				description: extension.description,
				matches: extension.matches.join(", "),
				permissions: extension.permissions,
				js: extension.js,
				css: extension.css,
				version: extension.version,
				changelog: extension.changelog ?? "",
			});
			formRef.current?.scrollIntoView({ behavior: "smooth" });
		} catch (err) {
			alert(err.message);
		}
	}

	async function publish(event) {
		event.preventDefault();
		setFormStatus("");
		const body = {
			name: form.name ?? "",
			version: form.version ?? "1.0",
			description: form.description ?? "",
			changelog: form.changelog ?? "",
			matches: String(form.matches ?? "").split(",").map((m) => m.trim()).filter(Boolean),
			permissions: form.permissions ?? [],
			js: form.js ?? "",
			css: form.css ?? "",
		};
		try {
			if (editingId) await api("PUT", `/api/extensions/${editingId}`, body);
			else await api("POST", "/api/extensions", body);
			setFormStatus(editingId ? "Saved." : "Published.");
			setEditingId(null);
			setForm(TEMPLATES.blank);
			setTemplate("blank");
			loadCommunity();
		} catch (err) {
			setFormStatus(err.message);
		}
	}

	function togglePermission(key) {
		const list = form.permissions ?? [];
		setForm({ ...form, permissions: list.includes(key) ? list.filter((p) => p !== key) : [...list, key] });
	}

	if (!account) {
		return (
			<div className="internal-body">
				<section className="internal-section">
					<h2>Extensions</h2>
					<div className="setting">
						<div>
							<div className="label">Sign in to use extensions</div>
							<div className="hint">Community extensions are shared with signed-in users.</div>
						</div>
						<button className="button" onClick={onSignIn}>Sign in</button>
					</div>
				</section>
			</div>
		);
	}

	return (
		<div className="internal-body">
			<section className="internal-section">
				<h2>Installed ({installed.length})</h2>
				{installed.length === 0 && <p className="empty-note">Nothing installed yet. Install something from the community list below.</p>}
				{installed.map((ext) => {
					const latest = community.find((c) => c.id === ext.id);
					const updateAvailable = latest && latest.version !== ext.version;
					return (
						<div key={ext.id} className="ext-card">
							<div className="list-row ext-row">
								<span className="when">v{ext.version}</span>
								<span className="what">
									<span>
										{ext.name}
										{updateAvailable && <span className="pill update-pill">Update to v{latest.version}</span>}
									</span>
									<small>by {ext.author} · runs on {ext.matches.join(", ")} · {ext.permissions.map((p) => PERMISSION_TEXT[p] ?? p).join("; ")}</small>
								</span>
								<span className="row-actions">
									<button className="button" onClick={() => change((s) => (s.installed[ext.id].enabled = !ext.enabled))}>
										{ext.enabled ? "Turn off" : "Turn on"}
									</button>
									<button className="button" onClick={() => (editing === ext.id ? setEditing(null) : openSettings(ext))}>
										Settings
									</button>
									{updateAvailable && (
										<button className="button" onClick={() => install(latest)}>
											Update
										</button>
									)}
									<button className="button danger" onClick={() => remove(ext)}>
										Remove
									</button>
								</span>
							</div>
							{editing === ext.id && (
								<div className="ext-settings">
									<p className="muted">Settings are passed to the extension as <code>sj.settings</code>. Enter JSON.</p>
									<textarea rows={6} value={settingsText} onChange={(e) => setSettingsText(e.target.value)} spellCheck={false} />
									<div className="row">
										<button className="button" onClick={() => setEditing(null)}>Cancel</button>
										<button className="primary" onClick={() => saveSettings(ext)}>Save settings</button>
									</div>
								</div>
							)}
						</div>
					);
				})}
			</section>

			<section className="internal-section">
				<h2>Community</h2>
				{error && <p className="empty-note error">{error}</p>}
				{community.length === 0 && !error && <p className="empty-note">No extensions published yet.</p>}
				{community.map((ext) => {
					const installedCopy = state.installed[ext.id];
					const label = !installedCopy ? "Install" : installedCopy.version !== ext.version ? "Update" : "Installed";
					const mine = account?.toLowerCase() === ext.author?.toLowerCase();
					return (
						<div key={ext.id} className="list-row ext-row">
							<span className="when">v{ext.version}</span>
							<span className="what">
								<span>{ext.name}</span>
								<small>{ext.description || "No description"} · by {ext.author} · runs on {ext.matches.join(", ")}</small>
								{ext.changelog && <small className="changelog">Changelog: {ext.changelog}</small>}
							</span>
							<span className="row-actions">
								<button className="button" disabled={label === "Installed"} onClick={() => install(ext)}>
									{label}
								</button>
								{mine && (
									<button className="button" onClick={() => editMine(ext)}>
										Edit
									</button>
								)}
								{!mine && (
									<button
										className="button"
										onClick={() => {
											const reason = prompt(`Why are you reporting "${ext.name}"?`);
											if (!reason) return;
											api("POST", `/api/extensions/${ext.id}/report`, { reason })
												.then(() => alert("Thanks, the report was sent."))
												.catch((e) => alert(e.message));
										}}
									>
										Report
									</button>
								)}
								{mine && (
									<button
										className="button danger"
										onClick={() => {
											if (!confirm(`Delete "${ext.name}" for everyone?`)) return;
											api("DELETE", `/api/extensions/${ext.id}`).then(loadCommunity).catch((e) => alert(e.message));
										}}
									>
										Delete
									</button>
								)}
							</span>
						</div>
					);
				})}
			</section>

			<section ref={formRef} className="internal-section">
				<h2>{editingId ? "Edit your extension" : "Publish an extension"}</h2>
				<form className="ext-form" onSubmit={publish}>
					<div className="setting">
						<div className="label">Start from a template</div>
						<select value={template} onChange={(e) => applyTemplate(e.target.value)} disabled={!!editingId}>
							{Object.entries(TEMPLATES).map(([key, t]) => (
								<option key={key} value={key}>
									{t.name}
								</option>
							))}
						</select>
					</div>
					<label>Name<input type="text" value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
					<label>Version<input type="text" value={form.version ?? "1.0"} onChange={(e) => setForm({ ...form, version: e.target.value })} placeholder="1.0" /></label>
					<label>Description<input type="text" value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
					<label>Sites (comma separated, or * for all)<input type="text" value={form.matches ?? ""} onChange={(e) => setForm({ ...form, matches: e.target.value })} placeholder="youtube.com, reddit.com" required /></label>
					<div className="checks">
						{Object.entries(PERMISSION_TEXT).map(([key, text]) => (
							<label key={key} className="check">
								<input type="checkbox" checked={(form.permissions ?? []).includes(key)} onChange={() => togglePermission(key)} /> {text}
							</label>
						))}
					</div>
					<label>JavaScript (needs run-script)<textarea rows={6} value={form.js ?? ""} onChange={(e) => setForm({ ...form, js: e.target.value })} spellCheck={false} /></label>
					<label>CSS (needs inject-css)<textarea rows={4} value={form.css ?? ""} onChange={(e) => setForm({ ...form, css: e.target.value })} spellCheck={false} /></label>
					<label>Changelog<textarea rows={2} value={form.changelog ?? ""} onChange={(e) => setForm({ ...form, changelog: e.target.value })} /></label>
					<div className="row">
						{editingId && (
							<button type="button" className="button" onClick={() => applyTemplate("blank")}>
								Cancel edit
							</button>
						)}
						<button type="submit" className="primary">{editingId ? "Save changes" : "Publish"}</button>
					</div>
					{formStatus && <p className="muted">{formStatus}</p>}
				</form>
			</section>
		</div>
	);
}
