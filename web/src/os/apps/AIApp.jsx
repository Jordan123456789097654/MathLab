// AI Friend: chats in named conversations, streamed replies with a stop button, photos, customization and presets.
// Chats are saved on the server for your account. Photos are only sent for the reply and are not kept.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import "./aiApp.css";

const MAX_PHOTO_SIDE = 1024;

// Shown under "Coming soon". Keep this list in step with what is actually built.
const COMING_SOON = [
	{ title: "Voice conversations", text: "Talk to your friend and hear replies read aloud." },
	{ title: "Memory you control", text: "Save facts the friend should remember, and view or delete them any time." },
	{ title: "Study mode", text: "Step-by-step help with maths and homework that asks questions back before giving answers." },
	{ title: "File help", text: "Ask about documents from your Files app, not only photos." },
	{ title: "Daily check-in", text: "An optional short hello each day, which you can turn off." },
];
const MAX_AVATAR_SIDE = 96;
const FORMALITY_LABELS = ["Very casual", "Casual", "Friendly", "Polite", "Very formal"];
const DISCLAIMER = "The AI Friend is an AI, not a person, a doctor or a counsellor. Its replies can be wrong.";

// Shrinks an image to fit a square limit. Returns a data URL.
function shrink(file, side, accept, quality) {
	return new Promise((resolve, reject) => {
		if (!file) return reject(new Error("No file chosen."));
		if (!accept.test(file.type)) return reject(new Error("That file type is not supported."));
		const img = new Image();
		img.onload = () => {
			const scale = Math.min(1, side / Math.max(img.width, img.height));
			const canvas = document.createElement("canvas");
			canvas.width = Math.round(img.width * scale);
			canvas.height = Math.round(img.height * scale);
			canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
			resolve(canvas.toDataURL(quality ? "image/jpeg" : "image/png", quality));
		};
		img.onerror = () => reject(new Error("Could not read that image."));
		img.src = URL.createObjectURL(file);
	});
}

function timeText(ts) {
	return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function dateText(ts) {
	return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

// Read a streamed response, one "data:" event at a time.
async function readEvents(response, onEvent) {
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		buffer += decoder.decode(value, { stream: true });
		let at;
		while ((at = buffer.indexOf("\n\n")) >= 0) {
			const chunk = buffer.slice(0, at);
			buffer = buffer.slice(at + 2);
			const line = chunk.split("\n").find((l) => l.startsWith("data: "));
			if (!line) continue;
			try {
				onEvent(JSON.parse(line.slice(6)));
			} catch {}
		}
	}
}

// ── Customize panel ───────────────────────────────────────────────────────────
function Customize({ settings, avatars, personalities, countries, presets, onSaved, onClose, onPresetsChanged }) {
	const [draft, setDraft] = useState(settings);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [saving, setSaving] = useState(false);
	const [presetName, setPresetName] = useState("");
	const [importCode, setImportCode] = useState("");
	const fileRef = useRef(null);

	async function save(e) {
		e.preventDefault();
		setSaving(true);
		setError("");
		try {
			const res = await api("PUT", "/api/ai/settings", draft);
			onSaved(res.settings);
		} catch (err) {
			setError(err.message);
		} finally {
			setSaving(false);
		}
	}

	async function uploadAvatar(e) {
		const file = e.target.files?.[0];
		e.target.value = "";
		try {
			const url = await shrink(file, MAX_AVATAR_SIDE, /^image\/(png|jpeg)$/, 0);
			setDraft((d) => ({ ...d, avatar: url }));
		} catch (err) {
			setError(err.message);
		}
	}

	async function sharePreset() {
		if (!presetName.trim()) return setError("Give the preset a name first.");
		setError("");
		try {
			// Save the current settings first, so the preset matches what is on screen.
			await api("PUT", "/api/ai/settings", draft);
			const res = await api("POST", "/api/ai/presets", { name: presetName.trim() });
			setNotice(`Preset saved. Share this code: ${res.code}`);
			setPresetName("");
			onPresetsChanged();
		} catch (err) {
			setError(err.message);
		}
	}

	async function importPreset() {
		setError("");
		try {
			const res = await api("POST", "/api/ai/presets/import", { code: importCode.trim() });
			setDraft(res.settings);
			setImportCode("");
			setNotice(`Loaded "${res.name}". Save to keep it.`);
		} catch (err) {
			setError(err.message);
		}
	}

	async function deletePreset(code) {
		try {
			await api("DELETE", "/api/ai/presets/" + encodeURIComponent(code));
			onPresetsChanged();
		} catch (err) {
			setError(err.message);
		}
	}

	const avatarIsImage = draft.avatar && draft.avatar.startsWith("data:");

	return (
		<form className="ai-settings" onSubmit={save}>
			<div className="ai-settings-head">
				<h2>Customize your friend</h2>
				<button type="button" className="ai-btn" onClick={onClose}>Back to chat</button>
			</div>

			<label className="ai-field">
				<span>Name</span>
				<input value={draft.name} maxLength={20} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
			</label>

			<div className="ai-field">
				<span>Avatar</span>
				<div className="ai-avatars" role="radiogroup" aria-label="Avatar">
					{avatars.map((a) => (
						<button key={a} type="button" role="radio" aria-checked={draft.avatar === a} className={"ai-avatar" + (draft.avatar === a ? " is-on" : "")} onClick={() => setDraft({ ...draft, avatar: a })}>
							{a}
						</button>
					))}
					<button type="button" className={"ai-avatar ai-avatar--upload" + (avatarIsImage ? " is-on" : "")} onClick={() => fileRef.current?.click()} aria-label="Upload a picture">
						{avatarIsImage ? <img src={draft.avatar} alt="" /> : "+"}
					</button>
					<input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={uploadAvatar} />
				</div>
			</div>

			<label className="ai-field">
				<span>Personality</span>
				<select value={draft.personality} onChange={(e) => setDraft({ ...draft, personality: e.target.value })}>
					{Object.entries(personalities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
				</select>
			</label>

			<label className="ai-field">
				<span>How formal: {FORMALITY_LABELS[draft.formality - 1]}</span>
				<input type="range" min={1} max={5} step={1} value={draft.formality} onChange={(e) => setDraft({ ...draft, formality: Number(e.target.value) })} />
			</label>

			<label className="ai-field">
				<span>Style note (optional, 300 characters)</span>
				<textarea rows={3} maxLength={300} value={draft.note} placeholder="For example: keep answers short, use simple words" onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
			</label>

			<label className="ai-check">
				<input type="checkbox" checked={draft.strict} onChange={(e) => setDraft({ ...draft, strict: e.target.checked })} />
				Stricter mode (for users under 16): age-appropriate and gentle
			</label>

			<label className="ai-field">
				<span>Your country (for crisis helplines)</span>
				<select value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })}>
					{Object.entries(countries).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
				</select>
			</label>

			<div className="ai-field">
				<span>Presets</span>
				<div className="ai-preset-row">
					<input placeholder="Preset name" maxLength={40} value={presetName} onChange={(e) => setPresetName(e.target.value)} aria-label="Preset name" />
					<button type="button" className="ai-btn" onClick={sharePreset}>Save and share</button>
				</div>
				<div className="ai-preset-row">
					<input placeholder="Paste a share code" value={importCode} onChange={(e) => setImportCode(e.target.value)} aria-label="Share code" />
					<button type="button" className="ai-btn" onClick={importPreset} disabled={!importCode.trim()}>Load</button>
				</div>
				{presets.length > 0 && (
					<ul className="ai-presets">
						{presets.map((p) => (
							<li key={p.code}>
								<span>{p.name}</span>
								<code>{p.code}</code>
								<button type="button" className="ai-link" onClick={() => deletePreset(p.code)}>Delete</button>
							</li>
						))}
					</ul>
				)}
			</div>

			{notice && <p className="ai-notice-ok" role="status">{notice}</p>}
			{error && <p className="ai-error" role="alert">{error}</p>}

			<div className="ai-settings-actions">
				<button type="submit" className="ai-btn ai-btn--primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
			</div>
		</form>
	);
}

// ── Main app ──────────────────────────────────────────────────────────────────
export default function AIApp() {
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [state, setState] = useState(null); // everything from /api/ai/state
	const [presets, setPresets] = useState([]);
	const [conversationId, setConversationId] = useState(null);
	const [messages, setMessages] = useState([]);
	const [search, setSearch] = useState("");
	const [results, setResults] = useState(null);
	const [text, setText] = useState("");
	const [photo, setPhoto] = useState(null);
	const [streaming, setStreaming] = useState(null); // { text, notices } while a reply is arriving
	const [notice, setNotice] = useState("");
	const [view, setView] = useState("chat"); // "chat" | "customize" | "help"
	const [sidebarOpen, setSidebarOpen] = useState(true);
	const listRef = useRef(null);
	const fileRef = useRef(null);
	const abortRef = useRef(null);

	const refreshState = useCallback(async () => {
		const res = await api("GET", "/api/ai/state");
		setState(res);
		return res;
	}, []);

	const refreshPresets = useCallback(() => {
		api("GET", "/api/ai/presets").then((r) => setPresets(r.presets || [])).catch(() => {});
	}, []);

	useEffect(() => {
		refreshState()
			.then(() => refreshPresets())
			.catch((err) => setLoadError(err.message))
			.finally(() => setLoading(false));
	}, [refreshState, refreshPresets]);

	useEffect(() => {
		if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
	}, [messages, streaming]);

	// Search across titles and messages. Empty search shows the list.
	useEffect(() => {
		const q = search.trim();
		if (!q) {
			setResults(null);
			return undefined;
		}
		const t = setTimeout(() => {
			api("GET", "/api/ai/search?q=" + encodeURIComponent(q))
				.then((r) => setResults(r.results || []))
				.catch(() => setResults([]));
		}, 250);
		return () => clearTimeout(t);
	}, [search]);

	async function openConversation(id) {
		setNotice("");
		setView("chat");
		setResults(null);
		setSearch("");
		try {
			const res = await api("GET", "/api/ai/conversations/" + encodeURIComponent(id));
			setConversationId(id);
			setMessages(res.conversation.messages || []);
		} catch (err) {
			setNotice(err.message);
		}
	}

	function newChat() {
		setConversationId(null);
		setMessages([]);
		setNotice("");
		setView("chat");
	}

	async function deleteConversation(id) {
		if (!window.confirm("Delete this chat? This cannot be undone.")) return;
		try {
			await api("DELETE", "/api/ai/conversations/" + encodeURIComponent(id));
			if (id === conversationId) newChat();
			await refreshState();
		} catch (err) {
			setNotice(err.message);
		}
	}

	async function renameConversation(id, current) {
		const title = window.prompt("Name for this chat:", current);
		if (!title || !title.trim()) return;
		try {
			await api("POST", "/api/ai/conversations/" + encodeURIComponent(id) + "/rename", { title: title.trim() });
			await refreshState();
		} catch (err) {
			setNotice(err.message);
		}
	}

	async function send(e) {
		e?.preventDefault();
		const clean = text.trim();
		if (streaming || (!clean && !photo)) return;
		setNotice("");
		const controller = new AbortController();
		abortRef.current = controller;
		const pendingUser = { id: "pending-" + Date.now(), role: "user", content: clean || "(photo)", hasImage: !!photo, at: Date.now() };
		setMessages((list) => [...list, pendingUser]);
		setStreaming({ text: "", notices: [], flags: [] });
		setText("");
		const sentPhoto = photo;
		setPhoto(null);

		let convId = conversationId;
		let finished = false;
		try {
			const response = await fetch("/api/ai/stream", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ conversationId, text: clean, image: sentPhoto || "" }),
				signal: controller.signal,
			});
			if (!response.ok || !response.body) {
				const data = await response.json().catch(() => ({}));
				throw Object.assign(new Error(data.error || "Could not send your message."), { rateLimited: data.rateLimited });
			}
			await readEvents(response, (event) => {
				if (event.type === "meta") {
					convId = event.conversationId;
					setStreaming((s) => ({ ...s, flags: event.flags || [] }));
				} else if (event.type === "delta") {
					setStreaming((s) => ({ ...s, text: s.text + event.text }));
				} else if (event.type === "done") {
					finished = true;
					setConversationId(event.conversationId);
					setMessages((list) => [...list.filter((m) => m.id !== pendingUser.id), event.userMessage, event.assistantMessage]);
					setStreaming(null);
					if (event.usage) setState((s) => (s ? { ...s, usage: event.usage } : s));
				} else if (event.type === "error") {
					throw Object.assign(new Error(event.error || "Something went wrong."), { rateLimited: event.rateLimited });
				}
			});
			if (!finished) throw new Error("The reply was cut short. Your message was not saved; try again.");
			refreshState().catch(() => {});
		} catch (err) {
			setMessages((list) => list.filter((m) => m.id !== pendingUser.id));
			setStreaming(null);
			if (err.name === "AbortError") {
				setText(clean);
				setPhoto(sentPhoto);
				setNotice("Stopped. Nothing was saved.");
			} else {
				setText(clean);
				setPhoto(sentPhoto);
				setNotice(err.message);
			}
		} finally {
			abortRef.current = null;
		}
	}

	function stop() {
		abortRef.current?.abort();
	}

	function onKey(e) {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			send();
		}
	}

	async function onPhoto(e) {
		const file = e.target.files?.[0];
		e.target.value = "";
		try {
			setPhoto(await shrink(file, MAX_PHOTO_SIDE, /^image\/(png|jpeg|webp)$/, 0.8));
		} catch (err) {
			setNotice(err.message);
		}
	}

	if (loading) return <div className="ai-root"><p className="ai-muted">Loading…</p></div>;
	if (loadError) return <div className="ai-root"><p className="ai-error">{loadError}</p></div>;

	const settings = state.settings;
	const busy = !!streaming;
	const conversations = state.conversations;

	return (
		<div className="ai-root">
			<header className="ai-header">
				<button className="ai-icon-btn" onClick={() => setSidebarOpen((o) => !o)} aria-label="Toggle chat list" title="Chats">☰</button>
				<span className="ai-avatar-badge" aria-hidden="true">
					{settings.avatar.startsWith("data:") ? <img src={settings.avatar} alt="" /> : settings.avatar}
				</span>
				<div className="ai-title">
					<strong>{settings.name}</strong>
					<span className="ai-muted">{state.personalities[settings.personality]}</span>
				</div>
				<div className="ai-header-actions">
					<button className="ai-help-btn" onClick={() => setView(view === "help" ? "chat" : "help")} aria-label="Get help now" title="Crisis helplines">
						Get help now
					</button>
					<button className="ai-icon-btn" onClick={() => setView(view === "soon" ? "chat" : "soon")} aria-label="Coming soon" title="Coming soon">✦</button>
					<button className="ai-icon-btn" onClick={() => setView(view === "customize" ? "chat" : "customize")} aria-label="Customize" title="Customize">✎</button>
				</div>
			</header>

			<p className="ai-disclaimer">{DISCLAIMER}</p>

			{view === "help" && (
				<div className="ai-help" role="region" aria-label="Crisis helplines">
					<strong>If you are struggling or in danger</strong>
					<p>{state.resources}</p>
					<button className="ai-btn" onClick={() => setView("chat")}>Back to chat</button>
				</div>
			)}

			{view === "soon" && (
				<div className="ai-soon" role="region" aria-label="Coming soon">
					<div className="ai-soon-head">
						<strong>Coming soon</strong>
						<button className="ai-btn" onClick={() => setView("chat")}>Back to chat</button>
					</div>
					<p className="ai-muted">These are planned for the AI Friend. Nothing here works yet.</p>
					<ul className="ai-soon-list">
						{COMING_SOON.map((item) => (
							<li key={item.title}>
								<span className="ai-soon-badge">Soon</span>
								<div>
									<strong>{item.title}</strong>
									<p className="ai-muted">{item.text}</p>
								</div>
							</li>
						))}
					</ul>
				</div>
			)}

			{view === "customize" ? (
				<Customize
					settings={settings}
					avatars={state.avatars}
					personalities={state.personalities}
					countries={state.countries}
					presets={presets}
					onSaved={(s) => {
						setState((st) => ({ ...st, settings: s }));
						setView("chat");
						refreshState().catch(() => {});
					}}
					onClose={() => setView("chat")}
					onPresetsChanged={refreshPresets}
				/>
			) : (
				<div className="ai-body">
					{sidebarOpen && (
						<aside className="ai-sidebar" aria-label="Chats">
							<button className="ai-btn ai-btn--primary ai-new" onClick={newChat}>New chat</button>
							<input className="ai-search" type="search" placeholder="Search chats" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search chats" />
							{results !== null ? (
								<ul className="ai-convs">
									{results.length === 0 && <li className="ai-muted">No matches.</li>}
									{results.map((r, i) => (
										<li key={r.conversationId + i}>
											<button className="ai-conv" onClick={() => openConversation(r.conversationId)}>
												<span className="ai-conv-title">{r.title}</span>
												<span className="ai-muted ai-snippet">{r.snippet}</span>
											</button>
										</li>
									))}
								</ul>
							) : (
								<ul className="ai-convs">
									{conversations.length === 0 && <li className="ai-muted">No chats yet.</li>}
									{conversations.map((c) => (
										<li key={c.id} className={"ai-conv-row" + (c.id === conversationId ? " is-on" : "")}>
											<button className="ai-conv" onClick={() => openConversation(c.id)}>
												<span className="ai-conv-title">{c.title}</span>
												<span className="ai-muted">{dateText(c.updatedAt)} · {c.count} messages</span>
											</button>
											<span className="ai-conv-actions">
												<button className="ai-link" onClick={() => renameConversation(c.id, c.title)} aria-label={"Rename " + c.title}>Rename</button>
												<button className="ai-link" onClick={() => deleteConversation(c.id)} aria-label={"Delete " + c.title}>Delete</button>
											</span>
										</li>
									))}
								</ul>
							)}
						</aside>
					)}

					<section className="ai-main">
						{!state.enabled && <p className="ai-banner">The AI is switched off right now. Your chats are still saved.</p>}

						<div className="ai-list" ref={listRef} role="log" aria-live="polite">
							{messages.length === 0 && !streaming && (
								<div className="ai-empty">
									<span className="ai-empty-avatar" aria-hidden="true">{settings.avatar.startsWith("data:") ? <img src={settings.avatar} alt="" /> : settings.avatar}</span>
									<p>Hi, I am {settings.name}. Ask me anything, or attach a photo and ask about it.</p>
								</div>
							)}
							{messages.map((m) => (
								<div key={m.id} className={"ai-msg ai-msg--" + m.role}>
									{m.role === "assistant" && <span className="ai-msg-avatar" aria-hidden="true">{settings.avatar.startsWith("data:") ? "" : settings.avatar}</span>}
									<div className="ai-bubble">
										{m.hasImage && <span className="ai-photo-tag">📷 Photo sent</span>}
										<p>{m.content}</p>
										{m.notices && m.notices.map((n, i) => <p key={i} className="ai-notice-note">{n}</p>)}
										{m.resources && (
											<div className="ai-resources" role="note">
												<strong>You do not have to handle this alone.</strong>
												<p>{m.resources}</p>
											</div>
										)}
										<span className="ai-time">{timeText(m.at)}</span>
									</div>
								</div>
							))}
							{streaming && (
								<div className="ai-msg ai-msg--assistant">
									<span className="ai-msg-avatar" aria-hidden="true">{settings.avatar.startsWith("data:") ? "" : settings.avatar}</span>
									<div className="ai-bubble" aria-label={settings.name + " is replying"}>
										{streaming.text ? <p>{streaming.text}</p> : <span className="ai-typing"><i /><i /><i /></span>}
									</div>
								</div>
							)}
						</div>

						{notice && <p className="ai-notice" role="alert">{notice}</p>}

						<form className="ai-composer" onSubmit={send}>
							{photo && (
								<div className="ai-photo-chip">
									<img src={photo} alt="Photo to send" />
									<button type="button" className="ai-icon-btn" onClick={() => setPhoto(null)} aria-label="Remove photo">✕</button>
								</div>
							)}
							<div className="ai-composer-row">
								<button type="button" className="ai-icon-btn" onClick={() => fileRef.current?.click()} aria-label="Attach a photo" title="Attach a photo" disabled={busy || !state.enabled}>📷</button>
								<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onPhoto} />
								<textarea className="ai-input" rows={1} value={text} placeholder={"Message " + settings.name + "…"} aria-label="Message" maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} disabled={busy || !state.enabled} />
								{busy ? (
									<button type="button" className="ai-btn" onClick={stop}>Stop</button>
								) : (
									<button type="submit" className="ai-btn ai-btn--primary" disabled={!state.enabled || (!text.trim() && !photo)}>Send</button>
								)}
							</div>
							<p className="ai-usage">Messages today: {state.usage.used} of {state.usage.limit}</p>
						</form>
					</section>
				</div>
			)}
		</div>
	);
}
