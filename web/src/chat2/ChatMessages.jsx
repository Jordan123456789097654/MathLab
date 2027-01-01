import { useEffect, useRef, useState, useCallback } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";
import { getFlairMeta } from "./ChatProfile.jsx";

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

// Render markdown subset to HTML safely (single-pass escape including quotes).
export function renderMarkdown(text) {
	const esc = (s) =>
		String(s || "")
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#39;");

	const inline = (escapedLine) => {
		const links = [];
		let out = escapedLine.replace(/(https?:\/\/[^\s<>"']+)/g, (url) => {
			const token = `\x01URL${links.length}\x01`;
			links.push(`<a href="${url}" target="_blank" rel="noreferrer noopener">${url}</a>`);
			return token;
		});
		out = out
			.replace(/`([^`]+)`/g, "<code>$1</code>")
			.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
			.replace(/\*([^*]+)\*/g, "<em>$1</em>")
			.replace(/~~([^~]+)~~/g, "<s>$1</s>")
			.replace(/@([a-z0-9_.]{3,40})/gi, (_, handle) => {
				const isEveryone = /^(everyone|here)$/i.test(handle);
				return `<span class="mention${isEveryone ? " mention-everyone" : ""}">@${handle}</span>`;
			})
			.replace(/\x01URL(\d+)\x01/g, (_, idx) => links[Number(idx)] || "");
		return out;
	};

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

function injectCustomEmojis(html, emojiMap, isStandaloneSticker) {
	if (!html || !emojiMap || Object.keys(emojiMap).length === 0) return html;
	let inCode = 0;
	return html
		.split(/(<[^>]+>)/g)
		.map((part) => {
			if (part.startsWith("<")) {
				if (/^<(code|pre)\b/i.test(part)) inCode += 1;
				else if (/^<\/(code|pre)\b/i.test(part)) inCode = Math.max(0, inCode - 1);
				return part;
			}
			if (inCode > 0) return part;
			return part.replace(/:([a-zA-Z0-9_+-]+):/g, (full, name) => {
				const item = emojiMap[name];
				if (!item?.url) return full;
				const cls = isStandaloneSticker || item.kind === "sticker"
					? "c2-custom-sticker"
					: "c2-custom-emoji";
				const safeUrl = String(item.url).replace(/"/g, "&quot;");
				const safeName = String(name).replace(/"/g, "&quot;");
				return `<img class="${cls}" src="${safeUrl}" alt=":${safeName}:" title=":${safeName}:" loading="lazy" />`;
			});
		})
		.join("");
}

function escapeRegExp(str) {
	return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hexToRgba(hex, alpha = 0.2) {
	const raw = String(hex || "").trim().replace(/^#/, "");
	if (/^[0-9a-f]{6}$/i.test(raw)) {
		const r = parseInt(raw.slice(0, 2), 16);
		const g = parseInt(raw.slice(2, 4), 16);
		const b = parseInt(raw.slice(4, 6), 16);
		return `rgba(${r}, ${g}, ${b}, ${alpha})`;
	}
	return `rgba(240, 178, 50, ${alpha})`;
}

function injectMentions(html, roles = []) {
	if (!html) return html;
	const roleList = Array.isArray(roles)
		? [...roles].filter((r) => r?.name).sort((a, b) => b.name.length - a.name.length)
		: [];
	const roleMap = new Map(roleList.map((r) => [r.name.toLowerCase(), r]));
	const rolePattern = roleList.length > 0
		? roleList.map((r) => escapeRegExp(r.name)).join("|")
		: null;
	const roleRegex = rolePattern
		? new RegExp(`(^|[\\s(>])@(${rolePattern})(?=$|[\\s.,!?;:)<&])`, "gi")
		: null;

	let skipDepth = 0;
	let inMentionSpan = false;
	return html
		.split(/(<[^>]+>)/g)
		.map((part) => {
			if (part.startsWith("<")) {
				if (/^<(code|pre|a)\b/i.test(part)) skipDepth += 1;
				else if (/^<\/(code|pre|a)\b/i.test(part)) skipDepth = Math.max(0, skipDepth - 1);
				else if (/^<span\b[^>]*class="[^"]*\bmention\b/i.test(part)) inMentionSpan = true;
				else if (inMentionSpan && /^<\/span>/i.test(part)) inMentionSpan = false;
				return part;
			}
			if (skipDepth > 0 || inMentionSpan) return part;

			let out = part;
			const placeholders = [];
			if (roleRegex) {
				out = out.replace(roleRegex, (full, prefix, roleName) => {
					const role = roleMap.get(roleName.toLowerCase());
					const color = /^#[0-9a-f]{3,8}$/i.test(role?.color || "") ? role.color : "#f0b232";
					const idx = placeholders.length;
					placeholders.push(
						`<span class="mention mention-role" style="color:${color};background:${hexToRgba(color, 0.2)}">@${role?.name || roleName}</span>`
					);
					return `${prefix}\x02M${idx}\x02`;
				});
			}
			out = out.replace(/(^|[\s(>])@([a-z0-9_.]{2,40})(?=$|[\s.,!?;:)<&])/gi, (_, prefix, handle) => {
				const isEveryone = /^(everyone|here)$/i.test(handle);
				return `${prefix}<span class="mention${isEveryone ? " mention-everyone" : ""}">@${handle}</span>`;
			});
			return out.replace(/\x02M(\d+)\x02/g, (_, idx) => placeholders[Number(idx)] || "");
		})
		.join("");
}

function EmbedCard({ embed }) {
	if (!embed || (!embed.title && !embed.description && !embed.image && !embed.siteName)) return null;
	const imageUrl = typeof embed.image === "string" ? embed.image : embed.image?.url;
	return (
		<div
			className="c2-embed-card"
			style={embed.color ? { borderLeftColor: embed.color } : undefined}
		>
			{embed.siteName && <div className="c2-embed-site">{embed.siteName}</div>}
			{embed.title && (
				embed.url ? (
					<a
						className="c2-embed-title"
						href={embed.url}
						target="_blank"
						rel="noreferrer noopener"
					>
						{embed.title}
					</a>
				) : (
					<div className="c2-embed-title">{embed.title}</div>
				)
			)}
			{embed.description && <div className="c2-embed-desc">{embed.description}</div>}
			{imageUrl && (
				<img
					className="c2-embed-image"
					src={imageUrl}
					alt={embed.title || ""}
					loading="lazy"
					onClick={() => window.open(imageUrl, "_blank")}
				/>
			)}
		</div>
	);
}

function VoiceAttachment({ file }) {
	const [playing, setPlaying] = useState(false);
	const [progress, setProgress] = useState(0);
	const [duration, setDuration] = useState(file._voiceDuration || 0);
	const [error, setError] = useState("");
	const audioRef = useRef(null);

	// Deterministic 24-bar waveform heights based on file id
	const bars = useRef(null);
	if (!bars.current) {
		const seedStr = String(file.id || file.name || "voice");
		let h = 2166136261;
		for (let i = 0; i < seedStr.length; i++) {
			h = ((h ^ seedStr.charCodeAt(i)) * 16777619) >>> 0;
		}
		bars.current = Array.from({ length: 24 }, (_, idx) => {
			h = (h * 1664525 + 1013904223 + idx) >>> 0;
			return 25 + (h % 70);
		});
	}

	function formatDur(secs) {
		if (!secs || !Number.isFinite(secs)) return "0:00";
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

	function seek(e) {
		const a = audioRef.current;
		if (!a || !Number.isFinite(a.duration) || a.duration <= 0) return;
		const rect = e.currentTarget.getBoundingClientRect();
		const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
		a.currentTime = ratio * a.duration;
		setProgress(ratio);
	}

	return (
		<div className="c2-attach-voice">
			<audio
				ref={audioRef}
				src={fileUrl(file.id)}
				preload="metadata"
				onLoadedMetadata={(e) => {
					const d = e.target.duration;
					if (Number.isFinite(d) && d > 0) setDuration(d);
				}}
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={() => { setPlaying(false); setProgress(0); }}
				onTimeUpdate={(e) => {
					const a = e.target;
					setProgress(Number.isFinite(a.duration) && a.duration > 0 ? a.currentTime / a.duration : 0);
				}}
				onError={() => setError("Audio unavailable")}
			/>
			<button onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
				{playing
					? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
					: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
				}
			</button>
			<div className="c2-attach-voice-bars" onClick={seek} title="Click to seek">
				{bars.current.map((pct, idx) => {
					const active = (idx + 1) / bars.current.length <= progress;
					return (
						<span
							key={idx}
							className={`c2-attach-voice-bar${active ? " active" : ""}`}
							style={{ height: `${pct}%` }}
						/>
					);
				})}
			</div>
			<span className="c2-attach-voice-time">{formatDur(duration)}</span>
			{error && <span className="c2-attach-voice-error">{error}</span>}
		</div>
	);
}

function Attachment({ file, onPreviewImage }) {
	const { kind, name, id, mimeType } = file;
	if (kind === "voice" || kind === "audio" || mimeType?.startsWith("audio/") || /\.(webm|ogg|mp3|wav|m4a)$/i.test(name || "")) {
		return <VoiceAttachment file={file} />;
	}
	if (kind === "image") {
		return (
			<img
				className="c2-attach-image"
				src={fileUrl(id)}
				alt={name}
				loading="lazy"
				style={{ cursor: "zoom-in" }}
				onClick={() => onPreviewImage ? onPreviewImage(file) : window.open(fileUrl(id), "_blank")}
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

function PollCard({ poll, myId, messageId, onVote }) {
	if (!poll || !poll.question) return null;
	const options = Array.isArray(poll.options) ? poll.options : [];

	const normalized = options.map((opt, idx) => {
		if (typeof opt === "string") {
			const voters = Array.isArray(poll.votes?.[idx]) ? poll.votes[idx] : [];
			return { id: idx, text: opt, voters, count: voters.length };
		}
		const voters = Array.isArray(opt.voters)
			? opt.voters
			: Array.isArray(opt.votes)
			? opt.votes
			: [];
		const count = typeof opt.count === "number" ? opt.count : voters.length;
		return { id: opt.id ?? idx, text: opt.text || opt.label || "", voters, count };
	});

	const totalVotes = typeof poll.totalVotes === "number"
		? poll.totalVotes
		: normalized.reduce((sum, o) => sum + o.count, 0);

	return (
		<div className="c2-poll-card">
			<div className="c2-poll-question">{poll.question}</div>
			<div className="c2-poll-options">
				{normalized.map((opt, idx) => {
					const pct = totalVotes > 0 ? Math.round((opt.count / totalVotes) * 100) : 0;
					const voted = myId ? (opt.voters.includes(myId) || poll.myVote === idx || poll.myVote === opt.id) : false;
					return (
						<button
							key={opt.id}
							type="button"
							className={`c2-poll-option${voted ? " voted" : ""}`}
							onClick={() => onVote(messageId, idx, opt.id)}
						>
							<div className="c2-poll-option-bar" style={{ width: `${pct}%` }} />
							<div className="c2-poll-option-content">
								<span className="c2-poll-option-label">
									{voted && <span className="c2-poll-check">✓</span>}
									{opt.text}
								</span>
								<span className="c2-poll-option-stats">
									{pct}% ({opt.count})
								</span>
							</div>
						</button>
					);
				})}
			</div>
			<div className="c2-poll-footer">
				{totalVotes} {totalVotes === 1 ? "vote" : "votes"} · Click an option to vote
			</div>
		</div>
	);
}

function Message({
	msg,
	prev,
	myId,
	myRole,
	me,
	roles = [],
	emojiMap,
	onReply,
	onEdit,
	onDelete,
	onPin,
	onReport,
	onReaction,
	onVote,
	onOpenThread,
	onToggleFollowThread,
	isThreadFollowed = false,
	onQuote,
	onForward,
	onOpenProfilePopover,
	onPreviewImage,
}) {
	const [avatarFailed, setAvatarFailed] = useState(false);

	if (msg.deleted) {
		const byMod = Boolean(msg.deletedByMod || (msg.deletedBy && msg.deletedBy !== msg.author?.id && msg.deletedBy !== msg.author));
		return (
			<div
				className="chat2-msg chat2-msg-deleted"
				style={{
					padding: "4px 16px",
					fontSize: "0.82rem",
					fontStyle: "italic",
					color: "var(--chat2-muted, #94a3b8)",
					opacity: 0.78,
					userSelect: "none",
				}}
			>
				{byMod ? "Message deleted by a moderator" : "Message deleted by user"}
			</div>
		);
	}

	const isFirst =
		!prev ||
		prev.author?.id !== msg.author?.id ||
		!isSameDay(prev.createdAt, msg.createdAt) ||
		new Date(msg.createdAt) - new Date(prev.createdAt) > 5 * 60 * 1000;

	const showDateSep = !prev || !isSameDay(prev.createdAt, msg.createdAt);

	const canEdit = msg.author?.id === myId;
	const canDelete =
		msg.author?.id === myId ||
		(Boolean(msg.channelId) && (myRole === "owner" || myRole === "admin" || myRole === "moderator"));
	const canPin =
		Boolean(msg.channelId) && (
			msg.author?.id === myId ||
			myRole === "owner" || myRole === "admin" || myRole === "moderator"
		);

	const rawHtml = msg.html || renderMarkdown(msg.text || "");
	const trimmedText = (msg.text || "").trim();
	const isStandaloneSticker = /^:[a-zA-Z0-9_+-]+:$/.test(trimmedText);
	const html = injectMentions(injectCustomEmojis(rawHtml, emojiMap, isStandaloneSticker), roles);

	const msgText = msg.text || "";
	const myName = me?.name;
	const myRoleIds = new Set([
		...(Array.isArray(me?.roles) ? me.roles.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean) : []),
		...(me?.customRoleId ? [me.customRoleId] : []),
		...(myRole ? [myRole] : []),
	]);
	const isRolePing = Array.isArray(roles) && roles.some((r) => {
		if (!r?.name || (!myRoleIds.has(r.id) && !myRoleIds.has(r.name))) return false;
		return new RegExp(`(?:^|\\s)@${escapeRegExp(r.name)}(?=$|[\\s.,!?;:)<])`, "i").test(msgText);
	});
	const isDirectPing =
		(myId && new RegExp(`(?:^|\\s)@${escapeRegExp(myId)}(?=$|[\\s.,!?;:)<])`, "i").test(msgText)) ||
		(myName && new RegExp(`(?:^|\\s)@${escapeRegExp(myName)}(?=$|[\\s.,!?;:)<])`, "i").test(msgText));
	const isEveryonePing = !!msg.mentionsEveryone || /(?:^|\s)@(?:everyone|here)\b/i.test(msgText);
	const isReplyPing = Boolean(myId && msg.replyTo?.author?.id === myId && msg.author?.id !== myId);
	const isMentioned = isEveryonePing || isDirectPing || isRolePing || isReplyPing;

	const authorColor = colorFor(msg.author?.name || "?");
	const authorRolesRaw = Array.isArray(msg.author?.customRoles) ? msg.author.customRoles : [];
	const roleById = new Map((Array.isArray(roles) ? roles : []).map((r) => [r.id, r]));
	const authorRoleIds = [
		...authorRolesRaw.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean),
		...(Array.isArray(msg.author?.roles) ? msg.author.roles.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean) : []),
	];
	const authorCustomRoles = [...new Set(authorRoleIds)]
		.map((id) => roleById.get(id) || authorRolesRaw.find((r) => r?.id === id))
		.filter(Boolean)
		.sort((a, b) => (Number(b.position) || 0) - (Number(a.position) || 0));
	const topAuthorRole = authorCustomRoles[0];
	const authorRoleIcon = topAuthorRole?.icon || authorCustomRoles.find((r) => r.icon)?.icon || "";
	const authorDisplayColor = topAuthorRole?.color || authorColor;
	const authorFlair = getFlairMeta(msg.author);
	const initials = (msg.author?.displayName || msg.author?.name || "?")[0]?.toUpperCase() || "?";
	const replyAuthorLabel = typeof msg.replyTo?.author === "string"
		? msg.replyTo.author
		: (msg.replyTo?.author?.displayName || msg.replyTo?.author?.name || "");
	const replyAuthorKey = typeof msg.replyTo?.author === "string"
		? msg.replyTo.author
		: (msg.replyTo?.author?.name || "?");

	return (
		<>
			{showDateSep && (
				<div className="c2-date-sep">{formatDateSep(msg.createdAt)}</div>
			)}
			<div className={`c2-message${isFirst ? " c2-message-first" : ""}${isMentioned ? " c2-message-mentioned" : ""}`} id={`msg-${msg.id}`}>
				{isFirst && (
					<div
						className={`c2-msg-avatar ${authorFlair.frameClass}`}
						title={msg.author?.displayName || msg.author?.name}
						onClick={(e) => onOpenProfilePopover?.(msg.author, e)}
					>
						{msg.author?.avatarFileId && !avatarFailed
							? <img src={fileUrl(msg.author.avatarFileId)} alt="" onError={() => setAvatarFailed(true)} />
							: <span className="c2-avatar-initial" style={{ backgroundColor: `color-mix(in srgb, ${authorColor} 45%, #202733)` }}>{initials}</span>
						}
					</div>
				)}
				{!isFirst && (
					<span className="c2-msg-timestamp">{formatTime(msg.createdAt)}</span>
				)}

				{isFirst && (
					<div className="c2-msg-header">
						<span
							className={`c2-msg-author c2-msg-author-clickable ${authorFlair.nameplateClass}`}
							style={!authorFlair.nameplateClass ? { color: authorDisplayColor } : undefined}
							onClick={(e) => onOpenProfilePopover?.(msg.author, e)}
						>
							{msg.author?.displayName || msg.author?.name || "Unknown"}
						</span>
						{authorFlair.badge && (
							<span
								className="c2-flair-badge-pill"
								title={authorFlair.badge.name}
								style={{
									background: `${authorFlair.badge.color || "#5865f2"}22`,
									color: authorFlair.badge.color || "#dbdee1",
								}}
							>
								{authorFlair.badge.icon} {authorFlair.badge.name}
							</span>
						)}
						{authorRoleIcon && (
							/^(https?:\/\/|\/api\/|data:image\/)/i.test(authorRoleIcon)
								? <img src={authorRoleIcon} alt="" style={{ width: 15, height: 15, borderRadius: 3, objectFit: "cover" }} />
								: <span style={{ fontSize: 13, lineHeight: 1 }} title={topAuthorRole?.name || ""}>{authorRoleIcon}</span>
						)}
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
						<span className="c2-reply-author" style={{ color: colorFor(replyAuthorKey) }}>
							{replyAuthorLabel}
						</span>
						<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
							{msg.replyTo.text?.slice(0, 100)}
						</span>
					</div>
				)}

				{(() => {
					const rawText = String(msg.text || "");
					const gifMatches = [...rawText.matchAll(/\[gif:(\/api\/v2\/chat\/gifs\/media\?url=[^\]]+|https:\/\/[^\]]+\.gif)\]/g)].map((m) => m[1]);
					const strippedText = rawText.replace(/\[gif:[^\]]+\]/g, "").trim();
					return (
						<>
							{strippedText && (
								<div
									className="c2-msg-body"
									dangerouslySetInnerHTML={{ __html: msg.html || highlightMentions(renderMarkdown(strippedText), myName) }}
								/>
							)}
							{gifMatches.length > 0 && (
								<div className="c2-gif-embeds">
									{gifMatches.map((gUrl, gi) => (
										<div key={gi} className="c2-gif-embed" onClick={() => onPreviewImage?.(gUrl, "GIF")}>
											<img src={gUrl} alt="GIF" loading="lazy" />
											<span className="c2-gif-badge">GIF</span>
										</div>
									))}
								</div>
							)}
						</>
					);
				})()}
				{msg.editedAt && <span className="c2-msg-edited">(edited)</span>}
				{msg.filtered && <span className="c2-msg-filtered">⚠ filtered</span>}

				{Array.isArray(msg.embeds) && msg.embeds.length > 0 && (
					<div className="c2-embeds">
						{msg.embeds.map((emb, idx) => (
							<EmbedCard key={emb.url || emb.title || idx} embed={emb} />
						))}
					</div>
				)}

				{msg.attachments?.length > 0 && (
					<div className="c2-attachments">
						{msg.attachments.map((f) => (
							<Attachment key={f.id} file={f} onPreviewImage={onPreviewImage} />
						))}
					</div>
				)}

				{msg.poll && (
					<PollCard
						poll={msg.poll}
						myId={myId}
						messageId={msg.id}
						onVote={onVote}
					/>
				)}

				{Boolean(msg.channelId) && msg.threadCount > 0 && (
					<div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
						<button
							type="button"
							className="c2-thread-pill"
							onClick={() => onOpenThread?.(msg)}
						>
							<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
								<path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
							</svg>
							<span>{msg.threadCount} {msg.threadCount === 1 ? "reply" : "replies"}</span>
						</button>
						{onToggleFollowThread && (
							<button
								type="button"
								className={`c2-thread-follow-btn${isThreadFollowed ? " following" : ""}`}
								onClick={() => onToggleFollowThread(msg)}
								title={isThreadFollowed ? "Unfollow thread" : "Follow thread"}
							>
								{isThreadFollowed ? "✓ Following" : "🔔 Follow"}
							</button>
						)}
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
					{onQuote && (
						<button className="c2-msg-action-btn" title="Quote Reply" onClick={() => onQuote(msg)}>
							❝
						</button>
					)}
					{onForward && (
						<button className="c2-msg-action-btn" title="Forward Message" onClick={() => onForward(msg)}>
							↪
						</button>
					)}
					{Boolean(msg.channelId) && (
						<button className="c2-msg-action-btn" title="Thread" onClick={() => onOpenThread?.(msg)}>
							<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
								<path d="M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1z"/>
							</svg>
						</button>
					)}
					{Boolean(msg.channelId) && onToggleFollowThread && (
						<button
							className={`c2-msg-action-btn${isThreadFollowed ? " active" : ""}`}
							title={isThreadFollowed ? "Unfollow Thread" : "Follow Thread"}
							onClick={() => onToggleFollowThread(msg)}
						>
							{isThreadFollowed ? "🔖" : "🔔"}
						</button>
					)}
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
					{!canEdit && (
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
	channelName,
	dmUserId,
	groupDmId,
	myId,
	myRole,
	me,
	roles = [],
	wsEvents,
	highlightMessageId,
	followedThreadIds,
	readReceiptsEnabled = true,
	readReceiptNames = [],
	onReply,
	onEdit,
	onOpenThread,
	onToggleFollowThread,
	onQuote,
	onForward,
	onOpenProfilePopover,
	onPreviewImage,
}) {
	const [messages, setMessages] = useState([]);
	const [loadedRoom, setLoadedRoom] = useState("");
	const [emojiMap, setEmojiMap] = useState({});
	const [loadingMore, setLoadingMore] = useState(false);
	const [hasMore, setHasMore] = useState(true);
	const [error, setError] = useState("");
	const [lightboxFile, setLightboxFile] = useState(null);
	const [newBelow, setNewBelow] = useState(0);
	const listRef = useRef(null);
	const atBottomRef = useRef(true);
	const prependingRef = useRef(false);
	const roomKeyRef = useRef("");

	const endpoint = groupDmId
		? `${BASE}/dms/${groupDmId}/messages`
		: dmUserId
		? `${BASE}/dms/${dmUserId}/messages`
		: `${BASE}/channels/${channelId}/messages`;

	const loadEmojis = useCallback(() => {
		api("GET", `${BASE}/emojis`)
			.then((data) => {
				const list = Array.isArray(data) ? data : (data?.emojis || []);
				const map = {};
				for (const item of list) {
					if (!item?.name) continue;
					const url = item.url || (item.fileId ? fileUrl(item.fileId) : "");
					if (url) {
						map[item.name] = {
							url,
							kind: item.kind || (item.isSticker ? "sticker" : "emoji"),
						};
					}
				}
				setEmojiMap(map);
			})
			.catch(() => {});
	}, []);

	useEffect(() => {
		loadEmojis();
	}, [loadEmojis]);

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

	useEffect(() => {
		if (!channelId && !dmUserId && !groupDmId) return;
		let cancelled = false;
		const key = `${channelId || ""}:${dmUserId || ""}:${groupDmId || ""}`;
		roomKeyRef.current = key;
		setLoadedRoom("");
		setNewBelow(0);
		atBottomRef.current = true;
		setMessages([]);
		setHasMore(true);
		setError("");

		load().then((msgs) => {
			if (cancelled) return;
			setMessages(msgs);
			setLoadedRoom(key);
			setHasMore(msgs.length === 50);
			requestAnimationFrame(() => {
				if (cancelled || !listRef.current) return;
				listRef.current.scrollTop = listRef.current.scrollHeight;
				atBottomRef.current = true;
			});
		});

		const readTarget = groupDmId || dmUserId;
		if (readTarget && readReceiptsEnabled) {
			api("POST", `${BASE}/dms/${readTarget}/read`).catch(() => {});
		}

		return () => { cancelled = true; };
	}, [channelId, dmUserId, groupDmId, readReceiptsEnabled, load]);

	useEffect(() => {
		if (!highlightMessageId || !messages.length) return;
		const el = document.getElementById(`msg-${highlightMessageId}`);
		if (el) {
			el.scrollIntoView({ behavior: "smooth", block: "center" });
			el.style.background = "rgba(88,101,242,0.28)";
			const t = setTimeout(() => { el.style.background = ""; }, 2200);
			return () => clearTimeout(t);
		}
	}, [highlightMessageId, messages]);

	useEffect(() => {
		const el = listRef.current;
		if (!el) return;
		const onScroll = () => {
			atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
			if (atBottomRef.current) setNewBelow(0);
		};
		el.addEventListener("scroll", onScroll, { passive: true });
		return () => el.removeEventListener("scroll", onScroll);
	}, [channelId, dmUserId, groupDmId]);

	useEffect(() => {
		if (prependingRef.current) {
			prependingRef.current = false;
			return;
		}
		if (atBottomRef.current && listRef.current) {
			listRef.current.scrollTop = listRef.current.scrollHeight;
		}
	}, [messages.length]);

	useEffect(() => {
		if (!wsEvents) return;
		const dmId = (dmUserId && myId) ? [myId, dmUserId].sort().join(":") : null;
		return wsEvents((event) => {
			if (!event) return;
			const { type } = event;
			const isHere = (m) =>
				m && ((channelId && m.channelId === channelId) ||
				(dmId && m.dmId === dmId) ||
				(groupDmId && (m.dmId === groupDmId || m.groupId === groupDmId)));

			if (type === "message" && isHere(event.message)) {
				if (event.message.threadParentId) {
					setMessages((prev) =>
						prev.map((m) =>
							m.id === event.message.threadParentId
								? { ...m, threadCount: (m.threadCount || 0) + 1 }
								: m
						)
					);
					return;
				}
				if (!atBottomRef.current) setNewBelow((count) => count + 1);
				setMessages((prev) => {
					if (prev.some((m) => m.id === event.message.id)) return prev;
					return [...prev, event.message];
				});
				if (dmUserId) {
					api("POST", `${BASE}/dms/${dmUserId}/read`).catch(() => {});
				}
			} else if ((type === "vote" || type === "poll-vote" || type === "poll") && (event.message || event.messageId)) {
				const msgId = event.message?.id || event.messageId;
				const nextPoll = event.message?.poll || event.poll;
				if (msgId && nextPoll) {
					setMessages((prev) =>
						prev.map((m) => (m.id === msgId ? { ...m, poll: nextPoll } : m))
					);
				}
			} else if (type === "thread-reply" && event.parentId) {
				setMessages((prev) =>
					prev.map((m) =>
						m.id === event.parentId
							? { ...m, threadCount: typeof event.threadCount === "number" ? event.threadCount : (m.threadCount || 0) + 1 }
							: m
					)
				);
			} else if (type === "edit" && event.message) {
				setMessages((prev) =>
					prev.map((m) => (m.id === event.message.id ? { ...m, ...event.message } : m))
				);
			} else if (type === "delete") {
				setMessages((prev) =>
					prev.map((m) =>
						m.id === event.message?.id
							? { ...m, ...event.message, deleted: true, text: "", html: "", attachments: [], reactions: {}, poll: null }
							: m
					)
				);
			} else if (type === "reaction" && event.message) {
				setMessages((prev) =>
					prev.map((m) => (m.id === event.message.id ? { ...m, reactions: event.message.reactions } : m))
				);
			} else if (type === "pin" && event.message) {
				setMessages((prev) =>
					prev.map((m) => (m.id === event.message.id ? { ...m, pinned: event.message.pinned } : m))
				);
			} else if (type === "emoji-update" || type === "emojis-update") {
				loadEmojis();
			} else if (type === "purge" || type === "connected") {
				if (channelId || dmUserId) {
					load().then((fresh) => setMessages(fresh));
				}
			}
		});
	}, [wsEvents, channelId, dmUserId, myId, load, loadEmojis]);

	const loadMore = async () => {
		if (loadingMore || !hasMore || messages.length === 0) return;
		const keyAtStart = roomKeyRef.current;
		setLoadingMore(true);
		const el = listRef.current;
		const prevScrollHeight = el?.scrollHeight ?? 0;
		const prevScrollTop = el?.scrollTop ?? 0;
		const oldest = messages[0]?.id;
		const older = await load(oldest);
		if (roomKeyRef.current !== keyAtStart) return;
		prependingRef.current = true;
		setMessages((prev) => {
			const seen = new Set(prev.map((m) => m.id));
			const deduped = older.filter((m) => !seen.has(m.id));
			return [...deduped, ...prev];
		});
		setHasMore(older.length === 50);
		setLoadingMore(false);
		requestAnimationFrame(() => {
			if (listRef.current) {
				const diff = listRef.current.scrollHeight - prevScrollHeight;
				listRef.current.scrollTop = prevScrollTop + diff;
			}
		});
	};

	const handleVote = async (msgId, optionIndex, optionId) => {
		try {
			const res = await api("POST", `${BASE}/messages/${msgId}/vote`, {
				optionIndex,
				optionId,
			});
			const updated = res?.message || res;
			if (updated?.poll) {
				setMessages((prev) =>
					prev.map((m) => (m.id === msgId ? { ...m, poll: updated.poll } : m))
				);
			}
		} catch (e) {
			setError(e.message);
		}
	};

	const handleReaction = async (msgId, emoji, alreadyReacted) => {
		try {
			const res = alreadyReacted
				? await api("DELETE", `${BASE}/messages/${msgId}/reactions/${encodeURIComponent(emoji)}`)
				: await api("POST", `${BASE}/messages/${msgId}/reactions`, { emoji });
			if (res?.message) {
				setMessages((prev) =>
					prev.map((m) => (m.id === res.message.id ? { ...m, reactions: res.message.reactions } : m))
				);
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

	if (!channelId && !dmUserId && !groupDmId) {
		return (
			<div className="c2-messages" style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#8e9297" }}>
				Select a channel or DM to start chatting.
			</div>
		);
	}

	return (
		<div className="c2-message-pane">
		<div className="c2-messages" ref={listRef} role="log" aria-label="Conversation messages" aria-live="polite">
			{error && <div className="c2-banner error">{error}</div>}
			{!error && messages.length === 0 && loadedRoom === `${channelId || ""}:${dmUserId || ""}:${groupDmId || ""}` && (
				<div className="c2-conversation-welcome">
					<div className="c2-welcome-icon" aria-hidden="true">{channelId ? "#" : "✉"}</div>
					<h2>{channelId ? `Welcome to #${channelName || "channel"}` : "Start the conversation"}</h2>
					<p>{channelId ? "This is the beginning of this channel. Send a message to get things started." : "Send a message to start this conversation."}</p>
				</div>
			)}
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
					me={me}
					roles={roles}
					emojiMap={emojiMap}
					onReply={onReply}
					onEdit={onEdit}
					onDelete={handleDelete}
					onPin={handlePin}
					onReport={handleReport}
					onReaction={handleReaction}
					onVote={handleVote}
					onOpenThread={onOpenThread}
					onToggleFollowThread={onToggleFollowThread}
					isThreadFollowed={Boolean(followedThreadIds?.has?.(msg.id))}
					onQuote={onQuote}
					onForward={onForward}
					onOpenProfilePopover={onOpenProfilePopover}
					onPreviewImage={setLightboxFile}
				/>
			))}
			{(dmUserId || groupDmId) && readReceiptsEnabled && readReceiptNames?.length > 0 && messages.length > 0 && (
				<div className="c2-read-receipt-row">
					<span className="c2-read-receipt-check">✓✓</span>
					<span>
						{groupDmId
							? `Seen by ${readReceiptNames.join(", ")}`
							: `Seen${readReceiptNames[0] ? ` by ${readReceiptNames[0]}` : ""}`}
					</span>
				</div>
			)}
			{lightboxFile && (
				<div
					onClick={() => setLightboxFile(null)}
					onKeyDown={(e) => { if (e.key === "Escape") setLightboxFile(null); }}
					tabIndex={-1}
					style={{
						position: "fixed",
						inset: 0,
						background: "rgba(0,0,0,0.84)",
						zIndex: 9999,
						display: "flex",
						flexDirection: "column",
						alignItems: "center",
						justifyContent: "center",
						padding: 24,
						gap: 12,
					}}
				>
					<img
						src={fileUrl(lightboxFile.id)}
						alt={lightboxFile.name || ""}
						onClick={(e) => e.stopPropagation()}
						style={{
							maxWidth: "92vw",
							maxHeight: "82vh",
							borderRadius: 8,
							boxShadow: "0 16px 48px rgba(0,0,0,0.7)",
							objectFit: "contain",
						}}
					/>
					<div onClick={(e) => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 12 }}>
						<a
							href={fileUrl(lightboxFile.id)}
							target="_blank"
							rel="noreferrer"
							style={{ color: "#8ab4f8", fontSize: 13, fontWeight: 600, textDecoration: "none" }}
						>
							Open Original
						</a>
						<button
							type="button"
							onClick={() => setLightboxFile(null)}
							style={{
								background: "#2b2d31",
								border: "1px solid rgba(255,255,255,0.16)",
								color: "#f2f3f5",
								borderRadius: 6,
								padding: "5px 12px",
								fontSize: 12,
								fontWeight: 600,
								cursor: "pointer",
							}}
						>
							Close
						</button>
					</div>
				</div>
			)}
		</div>
		{newBelow > 0 && <button type="button" className="c2-jump-latest" onClick={() => {
			if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
			atBottomRef.current = true;
			setNewBelow(0);
		}}>↓ {newBelow} new {newBelow === 1 ? "message" : "messages"}</button>}
		</div>
	);
}
