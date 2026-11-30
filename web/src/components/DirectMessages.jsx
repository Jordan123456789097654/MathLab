import { useEffect, useRef, useState } from "react";
import { api, timeAgo } from "../lib/api.js";
import { renderMarkdown } from "./Chat.jsx";

const QUICK_EMOJI = ["👍", "❤️", "😂", "😮"];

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
	const listRef = useRef(null);
	const wsRef = useRef(null);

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
		setConversation(null);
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
		if (!value || !openId) return;
		setError("");
		try {
			const d = await api("POST", `/api/dm/${openId}`, { text: value, replyTo: replyTo?.id ?? null });
			setConversation((c) => (c && !c.messages.some((m) => m.id === d.message.id) ? { ...c, messages: [...c.messages, d.message] } : c));
			setText("");
			setReplyTo(null);
			loadThreads();
		} catch (err) {
			setError(err.message);
		}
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
				<form className="dm-new" onSubmit={startWith}>
					<input placeholder="Username to message" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={20} />
					<button className="button" disabled={!newName.trim()}>Message</button>
				</form>
				{threads.length === 0 && <p className="muted">No conversations yet.</p>}
				{threads.map((t) => (
					<button key={t.id} className={"dm-thread" + (t.id === openId ? " active" : "")} onClick={() => setOpenId(t.id)}>
						<span className="avatar-dot" style={{ background: colorFor(t.with) }}>{t.with.charAt(0).toUpperCase()}</span>
						<span>
							<strong>{t.with}</strong>
							<small className="muted">{timeAgo(t.lastMessageAt)}</small>
						</span>
					</button>
				))}
			</aside>

			<section className="dm-main">
				{!openId && <p className="empty-note">Choose a conversation, or message someone by username.</p>}
				{openId && conversation && (
					<>
						<header className="chat-head">
							<span className="chat-title">{conversation.thread.with}</span>
						</header>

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
												<div className="msg-text" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.text || "") }} />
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
											<button title="Reply" onClick={() => setReplyTo(m)}>↩</button>
											{mine && (
												<button
													title="Edit"
													onClick={() => {
														setEditing(m.id);
														setEditText(m.text || "");
													}}
												>
													✎
												</button>
											)}
											{mine && (
												<button title="Delete" onClick={() => confirm("Delete this message?") && act(() => api("DELETE", `/api/dm/message/${m.id}`))}>🗑</button>
											)}
											{!mine && <button title="Report" onClick={() => report(m.id)}>⚑</button>}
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
									<button type="button" className="text" onClick={() => setReplyTo(null)}>✕</button>
								</div>
							)}
							<div className="composer-row">
								<textarea
									value={text}
									onChange={(e) => setText(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter" && !e.shiftKey) {
											e.preventDefault();
											send();
										}
									}}
									placeholder={`Message ${conversation.thread.with}`}
									rows={1}
									maxLength={2000}
								/>
								<button className="primary" type="submit" disabled={!text.trim()}>Send</button>
							</div>
						</form>
					</>
				)}
				{openId && !conversation && error && <p className="chat-error">{error}</p>}
			</section>
		</div>
	);
}
