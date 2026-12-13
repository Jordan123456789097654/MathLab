import { useEffect, useMemo, useRef, useState } from "react";
import { api, timeAgo } from "../lib/api.js";
import { Icon } from "./Icons.jsx";

const QUICK_EMOJI = ["👍", "❤️", "😂", "😮", "😢", "🎉"];
const EMOJI_PICKER = [
	"😀","😁","😂","🤣","😊","😍","🥰","😎","🤔","🙄",
	"😮","😢","😡","🥳","😴","🤯","😬","😱","💀","🫡",
	"👍","👎","❤️","🔥","✅","❌","🎉","🚀","💯","⭐",
	"🙌","👀","😭","🫶","🤝","😤","🤩","😌","🙏","🎊",
];
const PRESENCE = [
	["online", "Online", "#23a55a"],
	["idle", "Idle", "#f0b232"],
	["dnd", "Do not disturb", "#f23f43"],
	["offline", "Invisible", "#80848e"],
];
const VOICE_SECONDS = 120;

// Escapes everything first, then adds only our own tags. Links are limited to http and https.
export function renderMarkdown(text) {
	const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	const inline = (s) =>
		s
			.replace(/`([^`]+)`/g, "<code>$1</code>")
			.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
			.replace(/\*([^*]+)\*/g, "<em>$1</em>")
			.replace(/~~([^~]+)~~/g, "<s>$1</s>")
			.replace(/\|\|([^|]+)\|\|/g, '<span class="spoiler">$1</span>')
			.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noreferrer noopener">$1</a>')
			.replace(/@([a-z0-9_.]{3,40})/gi, '<span class="mention">@$1</span>');

	const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

	function block(lines) {
		const out = [];
		let i = 0;
		while (i < lines.length) {
			const line = lines[i];
			if (/^\|.*\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
				const head = cells(line);
				i += 2;
				const rows = [];
				while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) {
					rows.push(cells(lines[i]));
					i++;
				}
				out.push(
					"<table><thead><tr>" +
						head.map((c) => `<th>${inline(c)}</th>`).join("") +
						"</tr></thead><tbody>" +
						rows.map((r) => "<tr>" + r.map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>").join("") +
						"</tbody></table>"
				);
				continue;
			}
			if (/^[-*] /.test(line)) {
				const items = [];
				while (i < lines.length && /^[-*] /.test(lines[i])) items.push(lines[i++].slice(2));
				out.push("<ul>" + items.map((t) => `<li>${inline(t)}</li>`).join("") + "</ul>");
				continue;
			}
			if (/^\d+\. /.test(line)) {
				const items = [];
				while (i < lines.length && /^\d+\. /.test(lines[i])) items.push(lines[i++].replace(/^\d+\. /, ""));
				out.push("<ol>" + items.map((t) => `<li>${inline(t)}</li>`).join("") + "</ol>");
				continue;
			}
			if (line.startsWith("### ")) out.push(`<h3>${inline(line.slice(4))}</h3>`);
			else if (line.startsWith("## ")) out.push(`<h2>${inline(line.slice(3))}</h2>`);
			else if (line.startsWith("# ")) out.push(`<h1>${inline(line.slice(2))}</h1>`);
			else if (line.startsWith("-# ")) out.push(`<div class="subtext">${inline(line.slice(3))}</div>`);
			else if (line.startsWith("&gt; ")) out.push(`<blockquote>${inline(line.slice(5))}</blockquote>`);
			else out.push(`<div>${inline(line) || "&nbsp;"}</div>`);
			i++;
		}
		return out.join("");
	}

	return esc(text)
		.split(/```/)
		.map((part, i) => (i % 2 === 1 ? `<pre class="codeblock"><code>${part.replace(/^\w*\n/, "")}</code></pre>` : block(part.split("\n"))))
		.join("");
}

function colorFor(name) {
	let hash = 0;
	for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function fileUrl(a) {
	return `/api/chat/files/${a.id}`;
}

function formatDateSep(ts) {
	const d = new Date(ts);
	const today = new Date();
	const yesterday = new Date(today);
	yesterday.setDate(yesterday.getDate() - 1);
	if (d.toDateString() === today.toDateString()) return "Today";
	if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
	return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

export default function Chat({ account, onSignIn }) {
	const [messages, setMessages] = useState([]);
	const [me, setMe] = useState(account);
	const [isMod, setIsMod] = useState(false);
	const [isAdmin, setIsAdmin] = useState(false);
	const [online, setOnline] = useState([]);
	const [visitors, setVisitors] = useState(0);
	const [typing, setTyping] = useState({});
	const [text, setText] = useState("");
	const [replyTo, setReplyTo] = useState(null);
	const [editing, setEditing] = useState(null);
	const [editText, setEditText] = useState("");
	const [error, setError] = useState("");
	const [connected, setConnected] = useState(false);
	const [mentionCount, setMentionCount] = useState(0);
	const [search, setSearch] = useState("");
	const [results, setResults] = useState(null);
	const [reports, setReports] = useState([]);
	const [panel, setPanel] = useState("online");
	const [adminWords, setAdminWords] = useState("");
	const [mod, setMod] = useState({ user: "", minutes: 10 });
	const [adminMod, setAdminMod] = useState("");
	const [pendingFiles, setPendingFiles] = useState([]);
	const [uploading, setUploading] = useState(false);
	const [recording, setRecording] = useState(null);
	const [showEmojiPicker, setShowEmojiPicker] = useState(false);

	const wsRef = useRef(null);
	const listRef = useRef(null);
	const fileRef = useRef(null);
	const textareaRef = useRef(null);
	const recorderRef = useRef(null);
	const recordTimer = useRef(null);
	const typingTimers = useRef({});
	const lastTypingSent = useRef(0);
	const atBottomRef = useRef(true);
	const lastReadSentRef = useRef(0);

	function load() {
		api("GET", "/api/chat")
			.then((d) => {
				setMessages(d.messages);
				setMe(d.me);
				setIsMod(d.isMod);
				setIsAdmin(d.isAdmin);
				setOnline(d.online);
				setVisitors(d.visitors);
				setMentionCount(d.mentionCount ?? 0);
				if (d.isMod) api("GET", "/api/chat/reports").then((r) => setReports(r.reports)).catch(() => {});
			})
			.catch((e) => setError(e.message));
	}

	useEffect(load, []);

	// Smart auto-scroll: track scroll position
	useEffect(() => {
		const el = listRef.current;
		if (!el) return;
		function onScroll() {
			atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
		}
		el.addEventListener("scroll", onScroll, { passive: true });
		return () => el.removeEventListener("scroll", onScroll);
	}, []);

	// Scroll when new messages arrive only if already at bottom
	useEffect(() => {
		if (results || !listRef.current) return;
		if (atBottomRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
	}, [messages.length]);

	// Scroll to bottom when clearing search
	useEffect(() => {
		if (results === null && listRef.current) {
			atBottomRef.current = true;
			listRef.current.scrollTop = listRef.current.scrollHeight;
		}
	}, [results]);

	// Mark as read (rate-limited to once per 5 s)
	useEffect(() => {
		if (!me) return;
		const now = Date.now();
		if (now - lastReadSentRef.current < 5000) return;
		lastReadSentRef.current = now;
		api("POST", "/api/chat/read").catch(() => {});
		setMentionCount(0);
		localStorage.setItem("chat-last-seen", String(now));
	}, [messages.length, me]);

	// Live updates over WebSocket, reconnecting if it drops.
	useEffect(() => {
		let closed = false;
		let retry = null;
		function connect() {
			const scheme = location.protocol === "https:" ? "wss" : "ws";
			const ws = new WebSocket(`${scheme}://${location.host}/chat-ws`);
			wsRef.current = ws;
			ws.onopen = () => setConnected(true);
			ws.onclose = () => {
				setConnected(false);
				if (!closed) retry = setTimeout(connect, 3000);
			};
			ws.onmessage = (event) => handle(JSON.parse(event.data));
		}
		connect();
		return () => {
			closed = true;
			clearTimeout(retry);
			wsRef.current?.close();
		};
	}, []);

	function handle(msg) {
		if (msg.type === "message") setMessages((list) => (list.some((m) => m.id === msg.message.id) ? list : [...list, msg.message]));
		if (msg.type === "edit") setMessages((list) => list.map((m) => (m.id === msg.message.id ? msg.message : m)));
		if (msg.type === "delete") setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, deleted: true, text: "", attachments: [], deletedBy: msg.deletedBy, pinned: false } : m)));
		if (msg.type === "reactions") setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, reactions: msg.reactions } : m)));
		if (msg.type === "pin") setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, pinned: msg.pinned } : m)));
		if (msg.type === "hide") setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, hidden: true } : m)));
		if (msg.type === "unhide") setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, hidden: false } : m)));
		if (msg.type === "presence") {
			setOnline(msg.online);
			setVisitors(msg.visitors);
		}
		if (msg.type === "typing" && msg.user) {
			setTyping((t) => ({ ...t, [msg.user]: Date.now() }));
			clearTimeout(typingTimers.current[msg.user]);
			typingTimers.current[msg.user] = setTimeout(
				() =>
					setTyping((t) => {
						const next = { ...t };
						delete next[msg.user];
						return next;
					}),
				4000
			);
		}
		if (msg.type === "purge") load();
	}

	const typingNames = Object.keys(typing).filter((u) => u !== me);

	async function uploadBlob(blob, name) {
		setUploading(true);
		setError("");
		try {
			const res = await fetch("/api/chat/upload", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": blob.type || "application/octet-stream", "X-File-Name": encodeURIComponent(name) },
				body: blob,
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error || "Upload failed.");
			setPendingFiles((list) => [...list, data.file]);
		} catch (err) {
			setError(err.message);
		} finally {
			setUploading(false);
		}
	}

	function onPickFile(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (file) uploadBlob(file, file.name);
	}

	async function startVoice() {
		if (!navigator.mediaDevices?.getUserMedia) return setError("Voice messages are not supported in this browser.");
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			const chunks = [];
			const recorder = new MediaRecorder(stream);
			recorderRef.current = recorder;
			recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
			recorder.onstop = () => {
				stream.getTracks().forEach((t) => t.stop());
				clearInterval(recordTimer.current);
				setRecording(null);
				const type = (recorder.mimeType || "audio/webm").split(";")[0];
				const blob = new Blob(chunks, { type });
				const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
				if (blob.size > 0) uploadBlob(blob, "voice-message." + ext);
			};
			recorder.start();
			let seconds = 0;
			setRecording({ seconds });
			recordTimer.current = setInterval(() => {
				seconds += 1;
				setRecording({ seconds });
				if (seconds >= VOICE_SECONDS) stopVoice();
			}, 1000);
		} catch {
			setError("Microphone permission is needed for voice messages.");
		}
	}

	function stopVoice() {
		if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
	}

	async function send(event) {
		event?.preventDefault();
		const value = text.trim();
		if (!value && pendingFiles.length === 0) return;
		setError("");
		setShowEmojiPicker(false);
		try {
			await api("POST", "/api/chat", { text: value, replyTo: replyTo?.id ?? null, attachments: pendingFiles.map((f) => f.id) });
			setText("");
			setReplyTo(null);
			setPendingFiles([]);
		} catch (err) {
			setError(err.message);
		}
	}

	function sendTyping() {
		const now = Date.now();
		if (now - lastTypingSent.current < 3000) return;
		lastTypingSent.current = now;
		if (wsRef.current?.readyState === 1 && me) wsRef.current.send(JSON.stringify({ type: "typing" }));
	}

	function setPresence(status) {
		if (wsRef.current?.readyState === 1) wsRef.current.send(JSON.stringify({ type: "presence", status }));
	}

	async function saveEdit(id) {
		try {
			await api("PUT", `/api/chat/${id}`, { text: editText });
			setEditing(null);
		} catch (err) {
			setError(err.message);
		}
	}

	async function react(id, emoji) {
		try {
			await api("POST", `/api/chat/${id}/react`, { emoji });
		} catch (err) {
			setError(err.message);
		}
	}

	async function remove(id) {
		if (!confirm("Delete this message?")) return;
		try {
			await api("DELETE", `/api/chat/${id}`);
		} catch (err) {
			setError(err.message);
		}
	}

	async function togglePin(id) {
		api("POST", `/api/chat/${id}/pin`).catch((e) => setError(e.message));
	}

	async function report(id) {
		const reason = prompt("Why are you reporting this message?");
		if (!reason) return;
		try {
			await api("POST", `/api/chat/${id}/report`, { reason });
			alert("Thanks. The message has been sent to the moderators.");
		} catch (err) {
			alert(err.message);
		}
	}

	async function runSearch(event) {
		event?.preventDefault();
		if (!search.trim()) {
			setResults(null);
			return;
		}
		try {
			const d = await api("GET", "/api/chat/search?q=" + encodeURIComponent(search));
			setResults(d.results);
		} catch (err) {
			setError(err.message);
		}
	}

	function insertEmoji(emoji) {
		const ta = textareaRef.current;
		if (ta) {
			const start = ta.selectionStart;
			const end = ta.selectionEnd;
			const next = text.slice(0, start) + emoji + text.slice(end);
			setText(next);
			setTimeout(() => {
				ta.selectionStart = ta.selectionEnd = start + [...emoji].length;
				ta.focus();
			}, 0);
		} else {
			setText((t) => t + emoji);
		}
		setShowEmojiPicker(false);
	}

	const pinned = useMemo(() => messages.filter((m) => m.pinned && !m.deleted), [messages]);

	// Build display list with date separators and grouping
	const displayMessages = useMemo(() => {
		const src = results ?? messages;
		if (results) return src.map((m) => ({ ...m, _dateSep: null, _grouped: false }));
		const out = [];
		let lastDate = null;
		let lastAuthor = null;
		let lastTime = 0;
		for (const m of src) {
			const d = new Date(m.createdAt).toDateString();
			const dateSep = d !== lastDate ? formatDateSep(m.createdAt) : null;
			const isGroupable = !m.system && !m.deleted && !m.hidden;
			const grouped = !dateSep && isGroupable && m.author === lastAuthor && m.createdAt - lastTime < 5 * 60 * 1000;
			if (isGroupable) {
				lastAuthor = m.author;
				lastTime = m.createdAt;
			}
			lastDate = d;
			out.push({ ...m, _dateSep: dateSep, _grouped: grouped });
		}
		return out;
	}, [messages, results]);

	return (
		<div className="chat" onClick={() => showEmojiPicker && setShowEmojiPicker(false)}>
			<div className="chat-main">
				<header className="chat-head">
					<span className="chat-title">
						<span className="hash">#</span> global
						{mentionCount > 0 && <span className="chat-mention-badge">{mentionCount}</span>}
					</span>
					<form className="chat-search" onSubmit={runSearch}>
						<input type="text" placeholder="Search (from:name, has:image, before:2026-01-01)" value={search} onChange={(e) => setSearch(e.target.value)} />
						{results && (
							<button type="button" className="text" onClick={() => { setResults(null); setSearch(""); }}>
								Clear
							</button>
						)}
					</form>
					<span className={"conn" + (connected ? " on" : "")}>{connected ? "● Live" : "○ Reconnecting"}</span>
				</header>

				{pinned.length > 0 && (
					<div className="chat-pinned">
						<Icon name="pin" size={14} /> {pinned.length} pinned: {(pinned[pinned.length - 1].text || "").slice(0, 80)}
					</div>
				)}

				<div className="chat-list" ref={listRef}>
					{displayMessages.map((m) => (
						<div key={m.id}>
							{m._dateSep && <div className="date-sep"><span>{m._dateSep}</span></div>}
							<Message
								m={m}
								me={me}
								isMod={isMod}
								editing={editing === m.id}
								grouped={m._grouped}
								editText={editText}
								setEditText={setEditText}
								onStartEdit={() => {
									setEditing(m.id);
									setEditText(m.text || "");
								}}
								onCancelEdit={() => setEditing(null)}
								onSaveEdit={() => saveEdit(m.id)}
								onReply={() => setReplyTo(m)}
								onReact={(emoji) => react(m.id, emoji)}
								onDelete={() => remove(m.id)}
								onPin={() => togglePin(m.id)}
								onReport={() => report(m.id)}
								onMute={() => {
									const minutes = prompt("Mute " + m.author + " for how many minutes? (0 unmutes)", "10");
									if (minutes === null) return;
									api("POST", "/api/chat/mute", { username: m.author, minutes: Number(minutes) }).catch((e) => alert(e.message));
								}}
							/>
						</div>
					))}
					{results && results.length === 0 && <p className="empty-note">No messages match.</p>}
					{!results && messages.length === 0 && <p className="empty-note">No messages yet. Say hello.</p>}
				</div>

				<div className="chat-typing">
					{typingNames.length > 0 && (
						<span>
							<span className="typing-dots"><span /><span /><span /></span>
							{" "}{typingNames.join(", ")} {typingNames.length > 1 ? "are" : "is"} typing…
						</span>
					)}
				</div>
				{error && (
					<p className="chat-error" onClick={() => setError("")}>
						{error}
					</p>
				)}

				{me ? (
					<form className="chat-composer" onSubmit={send}>
						{replyTo && (
							<div className="reply-bar">
								Replying to <strong>{replyTo.author}</strong>
								<button type="button" className="text" onClick={() => setReplyTo(null)}><Icon name="close" size={14} /></button>
							</div>
						)}
						{pendingFiles.length > 0 && (
							<div className="pending-files">
								{pendingFiles.map((f) => (
									<span key={f.id} className="pending-chip">
										{f.kind === "voice" ? <><Icon name="mic" size={14} /> Voice message</> : <><Icon name="attach" size={14} /> {f.name}</>}
										<button type="button" className="text" onClick={() => setPendingFiles((l) => l.filter((x) => x.id !== f.id))}><Icon name="close" size={14} /></button>
									</span>
								))}
							</div>
						)}
						<div className="composer-row" onClick={(e) => e.stopPropagation()}>
							{showEmojiPicker && (
								<div className="emoji-picker">
									<div className="emoji-grid">
										{EMOJI_PICKER.map((e) => (
											<button key={e} type="button" title={e} onClick={() => insertEmoji(e)}>
												{e}
											</button>
										))}
									</div>
								</div>
							)}
							<button
								type="button"
								className="icon-btn"
								title="Emoji"
								onClick={() => setShowEmojiPicker((v) => !v)}
								disabled={!!recording}
							>
								<Icon name="emoji" size={18} />
							</button>
							<button type="button" className="icon-btn" title="Attach a file (images, video, PDF)" onClick={() => fileRef.current?.click()} disabled={uploading || !!recording}><Icon name="attach" size={18} /></button>
							<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,application/pdf" onChange={onPickFile} hidden />
							<textarea
								ref={textareaRef}
								value={text}
								onChange={(e) => {
									setText(e.target.value);
									sendTyping();
								}}
								onKeyDown={(e) => {
									if (e.key === "Enter" && !e.shiftKey) {
										e.preventDefault();
										send();
									}
									if (e.key === "Escape") setShowEmojiPicker(false);
								}}
								placeholder={recording ? `Recording… ${recording.seconds}s / ${VOICE_SECONDS}s` : "Message #global  (Shift+Enter for new line)"}
								rows={1}
								maxLength={500}
								disabled={!!recording}
							/>
							{recording ? (
								<button type="button" className="button danger" onClick={stopVoice}>Stop and send</button>
							) : (
								<button type="button" className="icon-btn" title="Record a voice message (up to 2 minutes)" onClick={startVoice} disabled={uploading}><Icon name="mic" size={18} /></button>
							)}
							<button className="primary" type="submit" disabled={(!text.trim() && pendingFiles.length === 0) || uploading}>
								{uploading ? "Uploading…" : "Send"}
							</button>
						</div>
					</form>
				) : (
					<div className="chat-composer signed-out">
						<span>Sign in to post. </span>
						<button className="text" onClick={onSignIn}>Sign in</button>
					</div>
				)}
			</div>

			<aside className="chat-side">
				<div className="side-tabs">
					<button className={panel === "online" ? "active" : ""} onClick={() => setPanel("online")}>Online ({online.length})</button>
					{isMod && <button className={panel === "mod" ? "active" : ""} onClick={() => setPanel("mod")}>Mod ({reports.length})</button>}
					{isAdmin && <button className={panel === "admin" ? "active" : ""} onClick={() => setPanel("admin")}>Admin</button>}
				</div>

				{panel === "online" && (
					<div>
						{me && (
							<div className="presence-pick">
								<span>Your status</span>
								<select onChange={(e) => setPresence(e.target.value)} defaultValue="online">
									{PRESENCE.map(([key, label]) => (
										<option key={key} value={key}>{label}</option>
									))}
								</select>
							</div>
						)}
						{online.length === 0 && <p className="muted">Nobody is online.</p>}
						{online.map((o) => (
							<div key={o.user} className="member">
								<span className="avatar-dot" style={{ background: colorFor(o.user) }}>
									{o.user.charAt(0).toUpperCase()}
									<i style={{ background: PRESENCE.find((p) => p[0] === o.status)?.[2] }} />
								</span>
								<span>{o.user}</span>
							</div>
						))}
						<p className="muted">{visitors} other {visitors === 1 ? "person" : "people"} connected</p>
					</div>
				)}

				{panel === "mod" && isMod && (
					<div className="mod-panel">
						<h4>Reports waiting</h4>
						{reports.length === 0 && <p className="muted">Nothing to review.</p>}
						{reports.map((r) => (
							<div key={r.id} className="report">
								<div>
									<strong>{r.message ? r.message.author : "(removed)"}</strong>: {r.message?.deleted ? <em>deleted</em> : (r.message?.text || "").slice(0, 120)}
								</div>
								<small>Reason: {r.reason} · {timeAgo(r.createdAt)}</small>
								<div className="row-actions">
									<button className="button" onClick={() => api("POST", `/api/chat/reports/${r.id}/dismiss`).then(load)}>Dismiss</button>
									<button className="button danger" onClick={() => api("POST", `/api/chat/reports/${r.id}/delete`).then(load)}>Delete message</button>
								</div>
							</div>
						))}
						<h4>Mute or ban</h4>
						<div className="mod-row">
							<input placeholder="username" value={mod.user} onChange={(e) => setMod({ ...mod, user: e.target.value })} />
							<input type="number" min={0} value={mod.minutes} onChange={(e) => setMod({ ...mod, minutes: e.target.value })} />
							<button className="button" onClick={() => api("POST", "/api/chat/mute", { username: mod.user, minutes: Number(mod.minutes) }).then(() => alert("Done.")).catch((e) => alert(e.message))}>Mute (min)</button>
						</div>
						<div className="mod-row">
							<button className="button danger" onClick={() => api("POST", "/api/chat/ban", { username: mod.user, banned: true }).then(() => alert("Banned.")).catch((e) => alert(e.message))}>Ban</button>
							<button className="button" onClick={() => api("POST", "/api/chat/ban", { username: mod.user, banned: false }).then(() => alert("Unbanned.")).catch((e) => alert(e.message))}>Unban</button>
						</div>
					</div>
				)}

				{panel === "admin" && isAdmin && (
					<div className="mod-panel">
						<h4>Word filter</h4>
						<p className="muted">Words in this list appear as **** in messages. One per line.</p>
						<textarea rows={5} value={adminWords} onChange={(e) => setAdminWords(e.target.value)} />
						<button className="button" onClick={() => api("PUT", "/api/chat/filter", { words: adminWords.split(/\n/).map((w) => w.trim()).filter(Boolean) }).then(() => alert("Saved.")).catch((e) => alert(e.message))}>Save filter</button>
						<h4>Moderators</h4>
						<div className="mod-row">
							<input placeholder="username" value={adminMod} onChange={(e) => setAdminMod(e.target.value)} />
							<button className="button" onClick={() => api("POST", "/api/chat/mods", { username: adminMod, role: "mod" }).then(() => alert("Promoted.")).catch((e) => alert(e.message))}>Make mod</button>
							<button className="button" onClick={() => api("POST", "/api/chat/mods", { username: adminMod, role: "user" }).then(() => alert("Removed.")).catch((e) => alert(e.message))}>Remove</button>
						</div>
						<h4>Weekly purge</h4>
						<p className="muted">Runs every Sunday at 03:00 (Georgia time). Pinned messages are kept.</p>
						<button
							className="button danger"
							onClick={() => {
								const typed = prompt("This removes all chat messages except pinned ones. Type PURGE to continue.");
								if (typed === null) return;
								api("POST", "/api/chat/purge", { confirm: typed }).then(() => alert("Purged.")).catch((e) => alert(e.message));
							}}
						>
							Purge chat now
						</button>
					</div>
				)}
			</aside>
		</div>
	);
}

export function Attachment({ a }) {
	if (a.kind === "image") return <img className="att-image" src={fileUrl(a)} alt={a.name} loading="lazy" />;
	if (a.kind === "video") return <video className="att-video" src={fileUrl(a)} controls preload="metadata" />;
	if (a.kind === "voice") return <audio className="att-voice" src={fileUrl(a)} controls preload="metadata" />;
	return (
		<a className="att-file" href={fileUrl(a)} target="_blank" rel="noreferrer noopener">
			<Icon name="file" size={14} /> {a.name} <span className="muted">({Math.round(a.size / 1024)} KB)</span>
		</a>
	);
}

function Message({ m, me, isMod, editing, grouped, editText, setEditText, onStartEdit, onCancelEdit, onSaveEdit, onReply, onReact, onDelete, onPin, onReport, onMute }) {
	const mine = me && m.author === me;

	if (m.system) {
		return (
			<div className="msg system">
				<span>{m.text}</span>
			</div>
		);
	}

	if (m.deleted) {
		return (
			<div className={`msg deleted${mine ? " mine" : ""}`}>
				<span className="avatar-dot" style={{ background: colorFor(m.author), visibility: mine ? "hidden" : "visible" }}>
					{m.author.charAt(0).toUpperCase()}
				</span>
				<div className="msg-body">
					<em>Message deleted {m.deletedBy === "moderator" ? "by a moderator" : "by the author"}.</em>
				</div>
			</div>
		);
	}

	if (m.hidden && !isMod) {
		return (
			<div className={`msg hidden-msg${mine ? " mine" : ""}`}>
				<span className="avatar-dot" style={{ background: colorFor(m.author), visibility: mine ? "hidden" : "visible" }}>
					{m.author.charAt(0).toUpperCase()}
				</span>
				<div className="msg-body">
					<em>This message is hidden while moderators review it.</em>
				</div>
			</div>
		);
	}

	const mentionsMe = me && (m.mentions || []).includes(me.toLowerCase());
	const cls = ["msg", mine && "mine", grouped && "grouped", m.pinned && "pinned", mentionsMe && "mentioned"].filter(Boolean).join(" ");

	return (
		<div className={cls}>
			<span
				className="avatar-dot"
				style={{ background: colorFor(m.author), visibility: (mine || grouped) ? "hidden" : "visible" }}
				title={m.author}
			>
				{m.author.charAt(0).toUpperCase()}
				{!mine && !grouped && <i style={{ background: PRESENCE.find((p) => p[0] === "online")?.[2] }} />}
			</span>
			<div className="msg-body">
				{!grouped && (
					<div className="msg-head">
						{!mine && <strong style={{ color: colorFor(m.author) }}>{m.author}</strong>}
						<span className="time">{new Date(m.createdAt).toLocaleString([], { hour: "2-digit", minute: "2-digit" })}</span>
						{m.editedAt && <span className="edited">(edited)</span>}
						{m.pinned && <span className="pin-tag"><Icon name="pin" size={14} /></span>}
						{m.hidden && <span className="hidden-tag">hidden (mods)</span>}
					</div>
				)}
				{grouped && (
					<span className="grouped-time">{new Date(m.createdAt).toLocaleString([], { hour: "2-digit", minute: "2-digit" })}</span>
				)}
				{m.replyTo && (
					<div className="reply-quote">
						↪ <strong>{m.replyTo.author}</strong>: {m.replyTo.text}
					</div>
				)}
				{editing ? (
					<div className="edit-box">
						<textarea
							value={editText}
							onChange={(e) => setEditText(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === "Enter" && !e.shiftKey) {
									e.preventDefault();
									onSaveEdit();
								}
								if (e.key === "Escape") onCancelEdit();
							}}
							autoFocus
							rows={2}
						/>
						<div className="subtext">Enter to save · Escape to cancel</div>
					</div>
				) : (
					m.text && (
						<div
							className="msg-text"
							onClick={(e) => {
								if (e.target.classList.contains("spoiler")) e.target.classList.toggle("shown");
							}}
							dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }}
						/>
					)
				)}
				{(m.attachments || []).length > 0 && (
					<div className="attachments">
						{m.attachments.map((a) => (
							<Attachment key={a.id} a={a} />
						))}
					</div>
				)}
				{Object.keys(m.reactions || {}).length > 0 && (
					<div className="reactions">
						{Object.entries(m.reactions).map(([emoji, users]) => (
							<button key={emoji} className={"reaction" + (me && users.includes(me) ? " mine" : "")} onClick={() => onReact(emoji)}>
								{emoji} {users.length}
							</button>
						))}
					</div>
				)}
			</div>
			<div className="msg-actions">
				{QUICK_EMOJI.map((e) => (
					<button key={e} title={"React " + e} onClick={() => onReact(e)}>{e}</button>
				))}
				{me && <button title="Reply" onClick={onReply}><Icon name="reply" size={16} /></button>}
				{mine && <button title="Edit" onClick={onStartEdit}><Icon name="pencil" size={16} /></button>}
				{(mine || isMod) && <button title="Delete" onClick={onDelete}><Icon name="trash" size={16} /></button>}
				{(mine || isMod) && <button title={m.pinned ? "Unpin" : "Pin"} onClick={onPin}><Icon name="pin" size={16} /></button>}
				{isMod && <button title="Mute author" onClick={onMute}><Icon name="mute" size={16} /></button>}
				<button title="Report" onClick={onReport}><Icon name="flag" size={16} /></button>
			</div>
		</div>
	);
}
