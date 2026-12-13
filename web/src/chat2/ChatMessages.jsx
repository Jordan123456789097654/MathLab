import { useEffect, useRef, useState, useCallback } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

function fileUrl(id) { return `${BASE}/files/${id}`; }

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function formatTime(ts) {
	if (!ts) return "";
	const d = new Date(ts);
	return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateSep(ts) {
	if (!ts) return "";
	const d = new Date(ts);
	const today = new Date();
	const yesterday = new Date(today);
	yesterday.setDate(yesterday.getDate() - 1);
	if (d.toDateString() === today.toDateString()) return "Today";
	if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
	return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

function isSameDay(a, b) {
	const da = new Date(a), db = new Date(b);
	return da.toDateString() === db.toDateString();
}

// Render markdown subset to HTML
export function renderMarkdown(text) {
	const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	const inline = (s) =>
		esc(s)
			.replace(/`([^`]+)`/g, "<code>$1</code>")
			.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
			.replace(/\*([^*]+)\*/g, "<em>$1</em>")
			.replace(/~~([^~]+)~~/g, "<s>$1</s>")
			.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noreferrer noopener">$1</a>')
			.replace(/@([a-z0-9_.]{3,40})/gi, '<span class="mention">@$1</span>');

	return esc(text)
		.split(/```/)
		.map((part, i) =>
			i % 2 === 1
				? `<pre class="codeblock"><code>${part.replace(/^\w*\n/, "")}</code></pre>`
				: part
					.split("\n")
					.map((line) => {
						if (line.startsWith("&gt; ")) return `<blockquote>${inline(line.slice(5))}</blockquote>`;
						return `<div>${inline(line) || "&nbsp;"}</div>`;
					})
					.join("")
		)
		.join("");
}

function VoiceAttachment({ file }) {
	const [playing, setPlaying] = useState(false);
	const [progress, setProgress] = useState(0);
	const [duration, setDuration] = useState(file._voiceDuration || 0);
	const [error, setError] = useState("");
	const audioRef = useRef(null);

	function formatDur(secs) {
		if (!secs || isNaN(secs)) return "0:00";
		const m = Math.floor(secs / 60);
		const s = Math.floor(secs % 60);
		return `${m}:${s.toString().padStart(2, "0")}`;
	}

	function toggle() {
		const a = audioRef.current;
		if (!a) return;
		if (playing) { a.pause(); }
		else {
			a.play().catch((e) => setError("Playback failed: " + e.message));
		}
	}

	return (
		<div className="c2-attach-voice">
			<audio
				ref={audioRef}
				src={fileUrl(file.id)}
				preload="metadata"
				onLoadedMetadata={(e) => setDuration(e.target.duration)}
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={() => { setPlaying(false); setProgress(0); }}
				onTimeUpdate={(e) => {
					const a = e.target;
					setProgress(a.duration ? a.currentTime / a.duration : 0);
				}}
				onError={() => setError("Audio unavailable")}
			/>
			<button onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
				{playing
					? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
					: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
				}
			</button>
			<div className="c2-attach-voice-waveform">
				<div className="c2-attach-voice-waveform-fill" style={{ width: `${progress * 100}%` }} />
			</div>
			<span className="c2-attach-voice-time">{formatDur(duration)}</span>
			{error && <span className="c2-attach-voice-error">{error}</span>}
		</div>
	);
}

function Attachment({ file }) {
	const { kind, name, id } = file;
	if (kind === "voice") return <VoiceAttachment file={file} />;
	if (kind === "image") {
		return (
			<img
				className="c2-attach-image"
				src={fileUrl(id)}
				alt={name}
				loading="lazy"
				onClick={() => window.open(fileUrl(id), "_blank")}
			/>
		);
	}
	if (kind === "video") {
		return (
			<video
				className="c2-attach-video"
				src={fileUrl(id)}
				controls
				preload="metadata"
			/>
		);
	}
	return (
		<a className="c2-attach-file" href={fileUrl(id)} target="_blank" rel="noreferrer">
			<Icon name="attach" size={14} /> {name}
		</a>
	);
}

function ReactionBar({ reactions = {}, myId, messageId, onToggle }) {
	const entries = Object.entries(reactions).filter(([, users]) => users.length > 0);
	if (!entries.length) return null;
	return (
		<div className="c2-reactions">
			{entries.map(([emoji, users]) => (
				<button
					key={emoji}
					className={`c2-reaction${users.includes(myId) ? " mine" : ""}`}
					onClick={() => onToggle(messageId, emoji, users.includes(myId))}
					title={users.length + " reaction" + (users.length !== 1 ? "s" : "")}
				>
					{emoji}
					<span className="c2-reaction-count">{users.length}</span>
				</button>
			))}
		</div>
	);
}

function Message({
	msg,
	prev,
	myId,
	myRole,
	onReply,
	onEdit,
	onDelete,
	onPin,
	onReport,
	onReaction,
	onScrollToMessage,
}) {
	const isFirst =
		!prev ||
		prev.author?.id !== msg.author?.id ||
		!isSameDay(prev.createdAt, msg.createdAt) ||
		new Date(msg.createdAt) - new Date(prev.createdAt) > 5 * 60 * 1000;

	const showDateSep = !prev || !isSameDay(prev.createdAt, msg.createdAt);

	const canEdit = msg.author?.id === myId;
	const canDelete =
		msg.author?.id === myId ||
		myRole === "owner" || myRole === "admin" || myRole === "moderator";
	const canPin =
		msg.author?.id === myId ||
		myRole === "owner" || myRole === "admin" || myRole === "moderator";
	const canMod = myRole === "owner" || myRole === "admin" || myRole === "moderator";

	const html = msg.html || renderMarkdown(msg.text || "");
	const authorColor = colorFor(msg.author?.name || "?");
	const initials = (msg.author?.displayName || msg.author?.name || "?")[0]?.toUpperCase() || "?";

	return (
		<>
			{showDateSep && (
				<div className="c2-date-sep">{formatDateSep(msg.createdAt)}</div>
			)}
			<div className={`c2-message${isFirst ? " c2-message-first" : ""}`} id={`msg-${msg.id}`}>
				{isFirst && (
					<div
						className="c2-msg-avatar"
						title={msg.author?.displayName || msg.author?.name}
						onClick={() => onScrollToMessage && onScrollToMessage(msg.author?.id)}
					>
						{msg.author?.avatarFileId
							? <img src={fileUrl(msg.author.avatarFileId)} alt="" />
							: <span style={{ color: authorColor }}>{initials}</span>
						}
					</div>
				)}
				{!isFirst && (
					<span className="c2-msg-timestamp">{formatTime(msg.createdAt)}</span>
				)}

				{isFirst && (
					<div className="c2-msg-header">
						<span className="c2-msg-author" style={{ color: authorColor }}>
							{msg.author?.displayName || msg.author?.name || "Unknown"}
						</span>
						{msg.author?.role && msg.author.role !== "member" && (
							<span className={`c2-msg-role ${msg.author.role}`}>
								{msg.author.role}
							</span>
						)}
						<span className="c2-msg-time">{formatTime(msg.createdAt)}</span>
						{msg.pinned && <span className="c2-msg-pinned-badge" title="Pinned"><Icon name="pin" size={14} /></span>}
					</div>
				)}

				{msg.replyTo && (
					<div
						className="c2-reply-quote"
						onClick={() => {
							const el = document.getElementById(`msg-${msg.replyTo.id}`);
							el?.scrollIntoView({ behavior: "smooth", block: "center" });
						}}
					>
						<div className="c2-reply-line" />
						<span className="c2-reply-author" style={{ color: colorFor(msg.replyTo.author?.name || "?") }}>
							{msg.replyTo.author?.displayName || msg.replyTo.author?.name}
						</span>
						<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
							{msg.replyTo.text?.slice(0, 100)}
						</span>
					</div>
				)}

				<div
					className="c2-msg-body"
					dangerouslySetInnerHTML={{ __html: html }}
				/>
				{msg.editedAt && <span className="c2-msg-edited">(edited)</span>}
				{msg.filtered && <span className="c2-msg-filtered">⚠ filtered</span>}

				{msg.attachments?.length > 0 && (
					<div className="c2-attachments">
						{msg.attachments.map((f) => (
							<Attachment key={f.id} file={f} />
						))}
					</div>
				)}

				<ReactionBar
					reactions={msg.reactions}
					myId={myId}
					messageId={msg.id}
					onToggle={onReaction}
				/>

				<div className="c2-msg-actions">
					{/* Quick reactions */}
					{["👍","❤️","😂","🎉"].map((e) => (
						<button
							key={e}
							className="c2-msg-action-btn"
							title={`React ${e}`}
							onClick={() => onReaction(msg.id, e, (msg.reactions?.[e] || []).includes(myId))}
						>
							{e}
						</button>
					))}
					<button className="c2-msg-action-btn" title="Reply" onClick={() => onReply(msg)}>
						<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
							<path d="M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z"/>
						</svg>
					</button>
					{canEdit && (
						<button className="c2-msg-action-btn" title="Edit" onClick={() => onEdit(msg)}>
							<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
								<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
							</svg>
						</button>
					)}
					{canPin && (
						<button className="c2-msg-action-btn" title={msg.pinned ? "Unpin" : "Pin"} onClick={() => onPin(msg)}>
							<Icon name="pin" size={14} />
						</button>
					)}
					{canMod && (
						<button className="c2-msg-action-btn" title="Report" onClick={() => onReport(msg)}>
							<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
								<path d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6h-5.6z"/>
							</svg>
						</button>
					)}
					{canDelete && (
						<button className="c2-msg-action-btn danger" title="Delete" onClick={() => onDelete(msg)}>
							<Icon name="trash" size={14} />
						</button>
					)}
				</div>
			</div>
		</>
	);
}

export default function ChatMessages({
	channelId,
	dmUserId,
	myId,
	myRole,
	wsEvents,
	onReply,
	onEdit,
}) {
	const [messages, setMessages] = useState([]);
	const [loadingMore, setLoadingMore] = useState(false);
	const [hasMore, setHasMore] = useState(true);
	const [error, setError] = useState("");
	const listRef = useRef(null);
	const atBottomRef = useRef(true);
	const isMounted = useRef(true);

	const endpoint = dmUserId
		? `${BASE}/dms/${dmUserId}/messages`
		: `${BASE}/channels/${channelId}/messages`;

	const load = useCallback(async (before = null) => {
		try {
			const url = `${endpoint}?limit=50${before ? `&before=${before}` : ""}`;
			const data = await api("GET", url);
			return data.messages || [];
		} catch (e) {
			setError(e.message);
			return [];
		}
	}, [endpoint]);

	// Initial load
	useEffect(() => {
		if (!channelId && !dmUserId) return;
		isMounted.current = true;
		setMessages([]);
		setHasMore(true);
		setError("");

		load().then((msgs) => {
			if (!isMounted.current) return;
			setMessages(msgs);
			setHasMore(msgs.length === 50);
			setTimeout(() => {
				if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
				atBottomRef.current = true;
			}, 0);
		});

		// Send read receipt for DMs
		if (dmUserId) {
			api("POST", `${BASE}/dms/${dmUserId}/read`).catch(() => {});
		}

		return () => { isMounted.current = false; };
	}, [channelId, dmUserId, load]);

	// Track scroll position
	useEffect(() => {
		const el = listRef.current;
		if (!el) return;
		const onScroll = () => {
			atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
		};
		el.addEventListener("scroll", onScroll, { passive: true });
		return () => el.removeEventListener("scroll", onScroll);
	}, []);

	// Auto-scroll when new messages arrive
	useEffect(() => {
		if (atBottomRef.current && listRef.current) {
			listRef.current.scrollTop = listRef.current.scrollHeight;
		}
	}, [messages.length]);

	// WebSocket event handler
	useEffect(() => {
		if (!wsEvents) return;
		// Compute the canonical DM key (server uses sorted join) so we only show
		// messages that belong to the currently-open conversation.
		const dmId = (dmUserId && myId) ? [myId, dmUserId].sort().join(":") : null;
		return wsEvents((event) => {
			if (!event) return;
			const { type } = event;
			const isHere = (m) =>
				(channelId && m.channelId === channelId) ||
				(dmId && m.dmId === dmId);

			if (type === "message" && isHere(event.message)) {
				setMessages((prev) => {
					if (prev.some((m) => m.id === event.message.id)) return prev;
					return [...prev, event.message];
				});
				if (dmUserId) {
					api("POST", `${BASE}/dms/${dmUserId}/read`).catch(() => {});
				}
			} else if (type === "edit") {
				setMessages((prev) =>
					prev.map((m) => (m.id === event.message.id ? { ...m, ...event.message } : m))
				);
			} else if (type === "delete") {
				// Server sends { type: "delete", message: { id, ... } }
				setMessages((prev) => prev.filter((m) => m.id !== event.message?.id));
			} else if (type === "reaction") {
				// Server sends { type: "reaction", message: { id, reactions, ... } }
				setMessages((prev) =>
					prev.map((m) => (m.id === event.message?.id ? { ...m, reactions: event.message.reactions } : m))
				);
			} else if (type === "pin") {
				// Server sends { type: "pin", message: { id, pinned, ... } }
				setMessages((prev) =>
					prev.map((m) => (m.id === event.message?.id ? { ...m, pinned: event.message.pinned } : m))
				);
			}
		});
	}, [wsEvents, channelId, dmUserId, myId]);

	const loadMore = async () => {
		if (loadingMore || !hasMore || messages.length === 0) return;
		setLoadingMore(true);
		const el = listRef.current;
		const prevScrollHeight = el?.scrollHeight ?? 0;
		const oldest = messages[0]?.id;
		const older = await load(oldest);
		if (!isMounted.current) return;
		setMessages((prev) => [...older, ...prev]);
		setHasMore(older.length === 50);
		setLoadingMore(false);
		// Preserve scroll position
		if (el) {
			const diff = el.scrollHeight - prevScrollHeight;
			el.scrollTop += diff;
		}
	};

	const handleReaction = async (msgId, emoji, alreadyReacted) => {
		try {
			if (alreadyReacted) {
				await api("DELETE", `${BASE}/messages/${msgId}/reactions/${encodeURIComponent(emoji)}`);
			} else {
				await api("POST", `${BASE}/messages/${msgId}/reactions`, { emoji });
			}
		} catch (e) {
			setError(e.message);
		}
	};

	const handleDelete = async (msg) => {
		if (!window.confirm("Delete this message?")) return;
		try {
			await api("DELETE", `${BASE}/messages/${msg.id}`);
			setMessages((prev) => prev.filter((m) => m.id !== msg.id));
		} catch (e) {
			setError(e.message);
		}
	};

	const handlePin = async (msg) => {
		try {
			if (msg.pinned) {
				await api("DELETE", `${BASE}/messages/${msg.id}/pin`);
			} else {
				await api("POST", `${BASE}/messages/${msg.id}/pin`);
			}
			setMessages((prev) =>
				prev.map((m) => (m.id === msg.id ? { ...m, pinned: !m.pinned } : m))
			);
		} catch (e) {
			setError(e.message);
		}
	};

	const handleReport = async (msg) => {
		const reason = window.prompt("Reason for report:");
		if (!reason) return;
		try {
			await api("POST", `${BASE}/messages/${msg.id}/report`, { reason });
		} catch (e) {
			setError(e.message);
		}
	};

	if (!channelId && !dmUserId) {
		return (
			<div className="c2-messages" style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#8e9297" }}>
				Select a channel or DM to start chatting.
			</div>
		);
	}

	return (
		<div className="c2-messages" ref={listRef}>
			{error && <div className="c2-banner error">{error}</div>}
			{hasMore && (
				<div className="c2-load-more">
					<button onClick={loadMore} disabled={loadingMore}>
						{loadingMore ? "Loading…" : "Load earlier messages"}
					</button>
				</div>
			)}
			{messages.map((msg, i) => (
				<Message
					key={msg.id}
					msg={msg}
					prev={messages[i - 1]}
					myId={myId}
					myRole={myRole}
					onReply={onReply}
					onEdit={onEdit}
					onDelete={handleDelete}
					onPin={handlePin}
					onReport={handleReport}
					onReaction={handleReaction}
				/>
			))}
		</div>
	);
}
