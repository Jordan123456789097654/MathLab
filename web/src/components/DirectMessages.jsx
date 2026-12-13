import { useEffect, useRef, useState } from "react";
import { api, timeAgo } from "../lib/api.js";
import { renderMarkdown, Attachment } from "./Chat.jsx";
import { Icon } from "./Icons.jsx";

const QUICK_EMOJI = ["👍", "❤️", "😂", "😮"];
const VOICE_SECONDS = 120;

function colorFor(name) {
	let hash = 0;
	for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

// Direct messages: a list of conversations, one open conversation, and a box to start a new one.
// Uses the same word filter, mutes, bans and reports as the global chat.
export default function DirectMessages({ account }) {
	const [threads, setThreads] = useState([]);
	const [openId, setOpenId] = useState(null);
	const [conversation, setConversation] = useState(null); // { thread, messages, me, isMod }
	const [newName, setNewName] = useState("");
	const [text, setText] = useState("");
	const [replyTo, setReplyTo] = useState(null);
	const [editing, setEditing] = useState(null);
	const [editText, setEditText] = useState("");
	const [reports, setReports] = useState(null);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [results, setResults] = useState(null);

	async function runSearch(event) {
		event?.preventDefault();
		if (!query.trim()) {
			setResults(null);
			return;
		}
		try {
			const d = await api("GET", "/api/dm/search?q=" + encodeURIComponent(query));
			setResults(d.results);
		} catch (err) {
			setError(err.message);
		}
	}

	// Blocks or unblocks the other person in the open conversation.
	async function toggleBlock(blocked) {
		if (!conversation) return;
		try {
			await api("POST", "/api/dm/block", { username: conversation.thread.with, blocked });
			setConversation((c) => (c ? { ...c, thread: { ...c.thread, blocked } } : c));
			loadThreads();
		} catch (err) {
			setError(err.message);
		}
	}
	const [pendingFiles, setPendingFiles] = useState([]);
	const [uploading, setUploading] = useState(false);
	const [recording, setRecording] = useState(null); // { seconds }
	const listRef = useRef(null);
	const wsRef = useRef(null);
	const openRef = useRef(null);
	const fileRef = useRef(null);
	const recorderRef = useRef(null);
	const recordTimer = useRef(null);

	function loadThreads() {
		api("GET", "/api/dm")
			.then((d) => setThreads(d.threads))
			.catch((e) => setError(e.message));
	}

	function loadConversation(id) {
		if (!id) return;
		api("GET", `/api/dm/${id}`)
			.then((d) => setConversation(d))
			.catch((e) => setError(e.message));
	}

	useEffect(loadThreads, []);

	useEffect(() => {
		openRef.current = openId;
		setConversation(null);
		setPendingFiles([]);
		loadConversation(openId);
	}, [openId]);

	// Moderators see the reported direct messages here.
	useEffect(() => {
		if (!conversation?.isMod) return;
		api("GET", "/api/dm/reports")
			.then((d) => setReports(d.reports))
			.catch(() => {});
	}, [conversation?.isMod]);

	// Live updates. Each event is for a conversation this account is part of.
	useEffect(() => {
		let closed = false;
		let retry = null;
		function connect() {
			const scheme = location.protocol === "https:" ? "wss" : "ws";
			const ws = new WebSocket(`${scheme}://${location.host}/chat-ws`);
			wsRef.current = ws;
			ws.onclose = () => {
				if (!closed) retry = setTimeout(connect, 3000);
			};
			ws.onmessage = (event) => {
				const msg = JSON.parse(event.data);
				if (msg.type === "dm") {
					loadThreads();
					setConversation((c) => (c && c.thread.id === msg.threadId && !c.messages.some((m) => m.id === msg.message.id) ? { ...c, messages: [...c.messages, msg.message] } : c));
					// The open conversation is read as soon as a message arrives in it.
					if (msg.threadId === openRef.current) api("GET", `/api/dm/${msg.threadId}`).catch(() => {});
				}
				if (msg.type === "dm-edit" || msg.type === "dm-hide" || msg.type === "dm-unhide" || msg.type === "dm-delete" || msg.type === "dm-reactions") {
					setConversation((c) => (c && c.thread.id === msg.threadId ? applyEvent(c, msg) : c));
				}
			};
		}
		connect();
		return () => {
			closed = true;
			clearTimeout(retry);
			wsRef.current?.close();
		};
	}, []);

	useEffect(() => {
		if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
	}, [conversation?.messages?.length]);

	function applyEvent(c, msg) {
		const messages = c.messages.map((m) => {
			if (m.id !== msg.id && m.id !== msg.message?.id) return m;
			if (msg.type === "dm-edit") return msg.message;
			if (msg.type === "dm-delete") return { ...m, deleted: true, text: "", deletedBy: msg.deletedBy, reactions: {} };
			if (msg.type === "dm-reactions") return { ...m, reactions: msg.reactions };
			if (msg.type === "dm-hide") return { ...m, hidden: true };
			if (msg.type === "dm-unhide") return { ...m, hidden: false };
			return m;
		});
		return { ...c, messages };
	}

	async function startWith(event) {
		event.preventDefault();
		setError("");
		try {
			const d = await api("POST", "/api/dm", { username: newName });
			setNewName("");
			loadThreads();
			setOpenId(d.thread.id);
		} catch (err) {
			setError(err.message);
		}
	}

	async function send(event) {
		event?.preventDefault();
		const value = text.trim();
		if ((!value && pendingFiles.length === 0) || !openId) return;
		setError("");
		try {
			const d = await api("POST", `/api/dm/${openId}`, {
				text: value,
				replyTo: replyTo?.id ?? null,
				attachments: pendingFiles.map((f) => f.id),
			});
			setConversation((c) => (c && !c.messages.some((m) => m.id === d.message.id) ? { ...c, messages: [...c.messages, d.message] } : c));
			setText("");
			setReplyTo(null);
			setPendingFiles([]);
			loadThreads();
		} catch (err) {
			setError(err.message);
		}
	}

	// Uploads one file or voice recording through the same upload endpoint as the chat.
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

	async function saveEdit(id) {
		try {
			await api("PUT", `/api/dm/message/${id}`, { text: editText });
			setEditing(null);
		} catch (err) {
			setError(err.message);
		}
	}

	async function act(fn) {
		try {
			await fn();
		} catch (err) {
			setError(err.message);
		}
	}

	async function report(id) {
		const reason = prompt("Why are you reporting this message?");
		if (!reason) return;
		act(async () => {
			await api("POST", `/api/dm/message/${id}/report`, { reason });
			alert("Thanks. The message has been sent to the moderators.");
		});
	}

	const me = conversation?.me ?? account;

	return (
		<div className="dm">
			<aside className="dm-list">
				<form className="dm-search" onSubmit={runSearch}>
					<input placeholder="Search messages (from:name, has:image, before:2026-01-01)" value={query} onChange={(e) => setQuery(e.target.value)} />
					{results && (
						<button type="button" className="text" onClick={() => { setResults(null); setQuery(""); }}>
							Clear
						</button>
					)}
				</form>
				{results && (
					<div className="dm-results">
						{results.length === 0 && <p className="muted">No messages match.</p>}
						{results.map((r) => (
							<button key={r.id} className="dm-result" onClick={() => setOpenId(r.thread)}>
								<strong>{r.author}</strong>
								<small className="muted">{new Date(r.createdAt).toLocaleDateString()}</small>
								<span>{(r.text || "").slice(0, 100) || (r.attachments?.length ? "(file)" : "")}</span>
							</button>
						))}
					</div>
				)}
				<form className="dm-new" onSubmit={startWith}>
					<input placeholder="Username to message" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={20} />
					<button className="button" disabled={!newName.trim()}>Message</button>
				</form>
				{threads.length === 0 && <p className="muted">No conversations yet.</p>}
				{threads.map((t) => (
					<button key={t.id} className={"dm-thread" + (t.id === openId ? " active" : "") + (t.unread ? " unread" : "")} onClick={() => setOpenId(t.id)}>
						<span className="avatar-dot" style={{ background: colorFor(t.with) }}>{t.with.charAt(0).toUpperCase()}</span>
						<span>
							<strong>{t.with}</strong>
							<small className="muted">{timeAgo(t.lastMessageAt)}</small>
						</span>
						{t.unread && <span className="unread-dot" title="New messages" />}
						{t.blocked && <small className="muted">Blocked</small>}
					</button>
				))}
			</aside>

			<section className="dm-main">
				{!openId && <p className="empty-note">Choose a conversation, or message someone by username.</p>}
				{openId && conversation && (
					<>
						<header className="chat-head">
							<span className="chat-title">{conversation.thread.with}</span>
							{conversation.thread.blocked ? (
								<button className="text" onClick={() => toggleBlock(false)}>Unblock</button>
							) : (
								<button className="text" onClick={() => toggleBlock(true)}>Block</button>
							)}
						</header>
						{(conversation.thread.blocked || conversation.thread.blockedBy) && (
							<p className="muted dm-notice">
								{conversation.thread.blocked ? "You have blocked this account. Unblock it to send messages." : "You can’t message this account."}
							</p>
						)}

						{conversation.isMod && reports && reports.length > 0 && (
							<div className="mod-panel">
								<h4>Reported direct messages</h4>
								{reports.map((r) => (
									<div key={r.id} className="report">
										<div>
											<strong>{r.message ? r.message.author : "(removed)"}</strong>: {r.message?.deleted ? <em>deleted</em> : (r.message?.text || "").slice(0, 160)}
										</div>
										<small>Reason: {r.reason}</small>
										<div className="row-actions">
											<button className="button" onClick={() => act(() => api("POST", `/api/dm/reports/${r.id}/dismiss`).then(() => setReports(reports.filter((x) => x.messageId !== r.messageId))))}>Dismiss</button>
											<button className="button danger" onClick={() => act(() => api("POST", `/api/dm/reports/${r.id}/delete`).then(() => setReports(reports.filter((x) => x.messageId !== r.messageId))))}>Delete message</button>
										</div>
									</div>
								))}
							</div>
						)}

						<div className="chat-list" ref={listRef}>
							{conversation.messages.length === 0 && <p className="empty-note">No messages yet. Say hello.</p>}
							{conversation.messages.map((m) => {
								const mine = m.author === me;
								if (m.deleted) {
									return (
										<div key={m.id} className="msg deleted">
											<div className="msg-body">
												<em>Message deleted {m.deletedBy === "moderator" ? "by a moderator" : "by the author"}.</em>
											</div>
										</div>
									);
								}
								if (m.hidden && !conversation.isMod) {
									return (
										<div key={m.id} className="msg hidden-msg">
											<div className="msg-body">
												<em>This message is hidden while moderators review it.</em>
											</div>
										</div>
									);
								}
								return (
									<div key={m.id} className={"msg" + (mine ? " mine" : "")}>
										<span className="avatar-dot" style={{ background: colorFor(m.author) }}>{m.author.charAt(0).toUpperCase()}</span>
										<div className="msg-body">
											<div className="msg-head">
												<strong style={{ color: colorFor(m.author) }}>{m.author}</strong>
												<span className="time">{new Date(m.createdAt).toLocaleString([], { hour: "2-digit", minute: "2-digit" })}</span>
												{m.editedAt && <span className="edited">(edited)</span>}
												{m.hidden && <span className="hidden-tag">hidden (mods)</span>}
											</div>
											{m.replyTo && (
												<div className="reply-quote">
													↪ <strong>{m.replyTo.author}</strong>: {m.replyTo.text}
												</div>
											)}
											{editing === m.id ? (
												<div className="edit-box">
													<textarea
														value={editText}
														onChange={(e) => setEditText(e.target.value)}
														onKeyDown={(e) => {
															if (e.key === "Enter" && !e.shiftKey) {
																e.preventDefault();
																saveEdit(m.id);
															}
															if (e.key === "Escape") setEditing(null);
														}}
														autoFocus
														rows={2}
													/>
												</div>
											) : (
												m.text && <div className="msg-text" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text) }} />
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
														<button key={emoji} className={"reaction" + (users.includes(me) ? " mine" : "")} onClick={() => act(() => api("POST", `/api/dm/message/${m.id}/react`, { emoji }))}>
															{emoji} {users.length}
														</button>
													))}
												</div>
											)}
										</div>
										<div className="msg-actions">
											{QUICK_EMOJI.map((e) => (
												<button key={e} title={"React " + e} onClick={() => act(() => api("POST", `/api/dm/message/${m.id}/react`, { emoji: e }))}>{e}</button>
											))}
											<button title="Reply" onClick={() => setReplyTo(m)}><Icon name="reply" size={16} /></button>
											{mine && (
												<button
													title="Edit"
													onClick={() => {
														setEditing(m.id);
														setEditText(m.text || "");
													}}
												><Icon name="pencil" size={16} /></button>
											)}
											{mine && (
												<button title="Delete" onClick={() => confirm("Delete this message?") && act(() => api("DELETE", `/api/dm/message/${m.id}`))}><Icon name="trash" size={16} /></button>
											)}
											{!mine && <button title="Report" onClick={() => report(m.id)}><Icon name="flag" size={16} /></button>}
										</div>
									</div>
								);
							})}
						</div>

						{error && (
							<p className="chat-error" onClick={() => setError("")}>
								{error}
							</p>
						)}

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
							<div className="composer-row">
								<button type="button" className="icon-btn" title="Attach a file (images, video, PDF)" onClick={() => fileRef.current?.click()} disabled={uploading || !!recording}><Icon name="attach" size={18} /></button>
								<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,application/pdf" onChange={onPickFile} hidden />
								<textarea
									value={text}
									onChange={(e) => setText(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter" && !e.shiftKey) {
											e.preventDefault();
											send();
										}
									}}
									placeholder={recording ? `Recording… ${recording.seconds}s / ${VOICE_SECONDS}s` : `Message ${conversation.thread.with}`}
									rows={1}
									maxLength={2000}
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
					</>
				)}
				{openId && !conversation && error && <p className="chat-error">{error}</p>}
			</section>
		</div>
	);
}
