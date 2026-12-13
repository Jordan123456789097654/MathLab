import { useState, useEffect, useCallback, useRef } from "react";
import { Icon } from "../icons/OsIcon.jsx";
import "./forum.css";

const API = "/api/forum";
const CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];

function timeAgo(ts) {
	if (!ts) return "";
	const seconds = Math.round((Date.now() - ts) / 1000);
	if (seconds < 60) return "just now";
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return minutes + " min ago";
	const hours = Math.round(minutes / 60);
	if (hours < 24) return hours + " h ago";
	return new Date(ts).toLocaleDateString();
}

async function apiFetch(method, url, body) {
	const res = await fetch(url, {
		method,
		credentials: "same-origin",
		headers: body !== undefined ? { "Content-Type": "application/json" } : {},
		body: body !== undefined ? JSON.stringify(body) : undefined,
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || "Request failed.");
	return data;
}

function openExternalLink(url) {
	if (!url.startsWith("http://") && !url.startsWith("https://")) return;
	// Show destination before navigating.
	if (window.confirm("This link will open:\n\n" + url + "\n\nDo you want to continue?")) {
		window.open(url, "_blank", "noopener,noreferrer");
	}
}

// Renders text as text nodes; wraps http(s) URLs as clickable links with a confirm step.
// Never uses innerHTML.
function TextWithLinks({ text }) {
	const URL_RE = /https?:\/\/[^\s<>"]+/g;
	const str = String(text || "");
	const parts = [];
	let last = 0;
	let m;
	while ((m = URL_RE.exec(str)) !== null) {
		if (m.index > last) parts.push({ t: "text", v: str.slice(last, m.index) });
		parts.push({ t: "link", v: m[0] });
		last = m.index + m[0].length;
	}
	if (last < str.length) parts.push({ t: "text", v: str.slice(last) });
	return (
		<span>
			{parts.map((p, i) =>
				p.t === "link" ? (
					<a
						key={i}
						href="#"
						className="os-forum-link"
						onClick={(e) => { e.preventDefault(); openExternalLink(p.v); }}
					>
						{p.v}
					</a>
				) : (
					<span key={i}>{p.v}</span>
				)
			)}
		</span>
	);
}

function ImageAttachment({ img }) {
	const src = img.startsWith("data:") ? img : `/api/files/item/${img}`;
	return <img src={src} alt="attachment" className="os-forum-img" />;
}

export default function ForumApp({ windowId, props }) {
	// view: "categories" | "topics" | "topic" | "new-topic"
	const [view, setView] = useState("categories");
	const [selectedCategory, setSelectedCategory] = useState(null);
	const [topics, setTopics] = useState([]);
	const [isMod, setIsMod] = useState(false);
	const [selectedTopic, setSelectedTopic] = useState(null);
	const [posts, setPosts] = useState([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState(null);

	// Reply
	const [replyText, setReplyText] = useState("");
	const [replyError, setReplyError] = useState(null);
	const [replying, setReplying] = useState(false);

	// Report
	const [reportingPostId, setReportingPostId] = useState(null);
	const [reportReason, setReportReason] = useState("");

	// New topic
	const [newCategory, setNewCategory] = useState(CATEGORIES[0]);
	const [newTitle, setNewTitle] = useState("");
	const [newText, setNewText] = useState("");
	const [newTopicError, setNewTopicError] = useState(null);
	const [posting, setPosting] = useState(false);

	const loadTopics = useCallback(async (cat) => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiFetch("GET", `${API}/topics?category=${encodeURIComponent(cat)}`);
			setTopics(data.topics || []);
			setIsMod(!!data.isMod);
		} catch (e) {
			setError(e.message);
		} finally {
			setLoading(false);
		}
	}, []);

	const loadTopic = useCallback(async (topicId) => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiFetch("GET", `${API}/topics/${topicId}`);
			setSelectedTopic(data.topic);
			setPosts(data.posts || []);
			setIsMod(!!data.isMod);
		} catch (e) {
			setError(e.message);
		} finally {
			setLoading(false);
		}
	}, []);

	const openCategory = useCallback((cat) => {
		setSelectedCategory(cat);
		setSelectedTopic(null);
		setView("topics");
		loadTopics(cat);
	}, [loadTopics]);

	const openTopic = useCallback((topic) => {
		setView("topic");
		setReplyText("");
		setReplyError(null);
		loadTopic(topic.id);
	}, [loadTopic]);

	const handleReply = useCallback(async () => {
		if (!replyText.trim() || !selectedTopic) return;
		setReplying(true);
		setReplyError(null);
		try {
			const data = await apiFetch("POST", `${API}/topics/${selectedTopic.id}/posts`, { text: replyText });
			setPosts((prev) => [...prev, data.post]);
			setReplyText("");
		} catch (e) {
			setReplyError(e.message);
		} finally {
			setReplying(false);
		}
	}, [replyText, selectedTopic]);

	const handleReport = useCallback(async () => {
		if (!reportingPostId) return;
		try {
			await apiFetch("POST", `${API}/posts/${reportingPostId}/report`, { reason: reportReason });
			setReportingPostId(null);
			setReportReason("");
		} catch (e) {
			setError(e.message);
			setReportingPostId(null);
		}
	}, [reportingPostId, reportReason]);

	const handleModPost = useCallback(async (postId, action) => {
		try {
			await apiFetch("POST", `${API}/posts/${postId}/${action}`, {});
			if (selectedTopic) loadTopic(selectedTopic.id);
		} catch (e) {
			setError(e.message);
		}
	}, [selectedTopic, loadTopic]);

	const handleModTopic = useCallback(async (topicId, action) => {
		try {
			await apiFetch("POST", `${API}/topics/${topicId}/${action}`, {});
			// Refresh whichever view we came from.
			if (selectedTopic && selectedTopic.id === topicId) {
				loadTopic(topicId);
			} else if (selectedCategory) {
				loadTopics(selectedCategory);
			}
		} catch (e) {
			setError(e.message);
		}
	}, [selectedTopic, selectedCategory, loadTopic, loadTopics]);

	const handleMuteUser = useCallback(async (username) => {
		if (!window.confirm(`Mute user "${username}" for 24 hours?`)) return;
		try {
			await apiFetch("POST", `${API}/users/${encodeURIComponent(username)}/mute`, {});
		} catch (e) {
			setError(e.message);
		}
	}, []);

	const handleNewTopic = useCallback(async () => {
		if (!newTitle.trim() || !newText.trim()) return;
		setPosting(true);
		setNewTopicError(null);
		try {
			const data = await apiFetch("POST", `${API}/topics`, {
				category: newCategory,
				title: newTitle.trim(),
				text: newText.trim(),
			});
			setSelectedCategory(newCategory);
			setSelectedTopic(data.topic);
			setPosts([data.post]);
			setNewTitle("");
			setNewText("");
			setView("topic");
		} catch (e) {
			setNewTopicError(e.message);
		} finally {
			setPosting(false);
		}
	}, [newCategory, newTitle, newText]);

	return (
		<div className="os-forum">
			{/* Breadcrumb nav */}
			<div className="os-forum-nav">
				<button
					className="os-forum-nav-btn"
					onClick={() => setView("categories")}
					disabled={view === "categories"}
					aria-current={view === "categories" ? "page" : undefined}
				>
					Forum
				</button>
				{selectedCategory && view !== "categories" && (
					<>
						<span className="os-forum-nav-sep" aria-hidden="true">/</span>
						<button
							className="os-forum-nav-btn"
							onClick={() => openCategory(selectedCategory)}
							disabled={view === "topics"}
							aria-current={view === "topics" ? "page" : undefined}
						>
							{selectedCategory}
						</button>
					</>
				)}
				{(view === "topic" || view === "new-topic") && selectedTopic && (
					<>
						<span className="os-forum-nav-sep" aria-hidden="true">/</span>
						<span className="os-forum-nav-current">{selectedTopic.title}</span>
					</>
				)}
				{view === "new-topic" && !selectedTopic && (
					<>
						<span className="os-forum-nav-sep" aria-hidden="true">/</span>
						<span className="os-forum-nav-current">New Topic</span>
					</>
				)}
				<span className="os-forum-nav-spacer" />
				{(view === "topics" || view === "topic") && (
					<button
						className="os-forum-btn-primary os-forum-btn-sm"
						onClick={() => { setNewCategory(selectedCategory || CATEGORIES[0]); setSelectedTopic(null); setView("new-topic"); }}
					>
						+ New Topic
					</button>
				)}
			</div>

			{error && (
				<div className="os-forum-banner os-forum-banner-error" role="alert">
					{error}
					<button className="os-forum-dismiss-btn" onClick={() => setError(null)} aria-label="Dismiss"><Icon name="close" size={16} /></button>
				</div>
			)}

			{/* Category list */}
			{view === "categories" && (
				<div className="os-forum-view">
					<h2 className="os-forum-view-heading">Categories</h2>
					<div className="os-forum-category-grid">
						{CATEGORIES.map((cat) => (
							<button key={cat} className="os-forum-category-card" onClick={() => openCategory(cat)}>
								<span className="os-forum-category-name">{cat}</span>
								<span className="os-forum-category-arrow" aria-hidden="true">›</span>
							</button>
						))}
					</div>
				</div>
			)}

			{/* Topic list */}
			{view === "topics" && (
				<div className="os-forum-view">
					{loading ? (
						<p className="os-forum-status">Loading…</p>
					) : topics.length === 0 ? (
						<p className="os-forum-status">No topics yet. Be the first to post!</p>
					) : (
						<ul className="os-forum-topic-list" role="list">
							{topics.map((t) => (
								<li key={t.id} className={"os-forum-topic-item" + (t.hidden ? " os-forum-dimmed" : "")}>
									<div className="os-forum-topic-row">
										<button className="os-forum-topic-title-btn" onClick={() => openTopic(t)}>
											{t.locked && <span className="os-forum-badge" title="Locked"><Icon name="lock" size={14} /></span>}
											{t.hidden && <span className="os-forum-badge os-forum-badge-warn">hidden</span>}
											{t.title}
										</button>
										{isMod && (
											<span className="os-forum-mod-row">
												<button className="os-forum-mod-btn" onClick={() => handleModTopic(t.id, t.locked ? "unlock" : "lock")}>
													{t.locked ? "Unlock" : "Lock"}
												</button>
												<button className="os-forum-mod-btn" onClick={() => handleModTopic(t.id, t.hidden ? "unhide" : "hide")}>
													{t.hidden ? "Unhide" : "Hide"}
												</button>
											</span>
										)}
									</div>
									<div className="os-forum-topic-meta">
										by {t.author} · {timeAgo(t.createdAt)} · {t.replyCount ?? 0} {t.replyCount === 1 ? "post" : "posts"}
									</div>
								</li>
							))}
						</ul>
					)}
				</div>
			)}

			{/* Topic view */}
			{view === "topic" && selectedTopic && (
				<div className="os-forum-view os-forum-topic-view">
					{loading ? (
						<p className="os-forum-status">Loading…</p>
					) : (
						<>
							<div className="os-forum-topic-header">
								<h2 className="os-forum-view-heading" style={{ flex: 1 }}>{selectedTopic.title}</h2>
								{selectedTopic.locked && <span className="os-forum-badge">Locked</span>}
								{isMod && (
									<span className="os-forum-mod-row">
										<button className="os-forum-mod-btn" onClick={() => handleModTopic(selectedTopic.id, selectedTopic.locked ? "unlock" : "lock")}>
											{selectedTopic.locked ? "Unlock" : "Lock"}
										</button>
										<button className="os-forum-mod-btn" onClick={() => handleModTopic(selectedTopic.id, selectedTopic.hidden ? "unhide" : "hide")}>
											{selectedTopic.hidden ? "Unhide" : "Hide"}
										</button>
									</span>
								)}
							</div>

							{posts.map((p) => (
								<article key={p.id} className={"os-forum-post" + (p.hidden ? " os-forum-post-hidden" : "") + (p.deleted ? " os-forum-post-deleted" : "")}>
									<div className="os-forum-post-meta">
										<strong className="os-forum-post-author">{p.author}</strong>
										<span className="os-forum-post-time">{timeAgo(p.createdAt)}</span>
										{p.editedAt && <span className="os-forum-edited">(edited)</span>}
										{p.hidden && !p.deleted && <span className="os-forum-badge os-forum-badge-warn">hidden</span>}
										{p.deleted && <span className="os-forum-badge os-forum-badge-error">deleted</span>}
									</div>
									<div className="os-forum-post-body">
										<TextWithLinks text={p.text} />
									</div>
									{p.images && p.images.length > 0 && (
										<div className="os-forum-post-images">
											{p.images.map((img, i) => <ImageAttachment key={i} img={img} />)}
										</div>
									)}
									<div className="os-forum-post-actions">
										{!p.deleted && (
											<button
												className="os-forum-action-btn"
												onClick={() => { setReportingPostId(p.id); setReportReason(""); }}
											>
												Report
											</button>
										)}
										{isMod && !p.deleted && (
											<>
												<button className="os-forum-mod-btn" onClick={() => handleModPost(p.id, p.hidden ? "unhide" : "hide")}>
													{p.hidden ? "Unhide" : "Hide"}
												</button>
												<button
													className="os-forum-mod-btn os-forum-mod-btn-danger"
													onClick={() => { if (window.confirm("Delete this post? This cannot be undone.")) handleModPost(p.id, "delete"); }}
												>
													Delete
												</button>
												<button className="os-forum-mod-btn" onClick={() => handleMuteUser(p.author)}>
													Mute user
												</button>
											</>
										)}
									</div>
								</article>
							))}

							{/* Reply form */}
							{!selectedTopic.locked ? (
								<div className="os-forum-reply-box">
									<h3 className="os-forum-reply-heading">Reply</h3>
									<textarea
										className="os-forum-textarea"
										placeholder="Write a reply…"
										value={replyText}
										onChange={(e) => setReplyText(e.target.value)}
										maxLength={2000}
										rows={4}
									/>
									<div className="os-forum-reply-footer">
										<span className="os-forum-char-count">{replyText.length}/2000</span>
										{replyError && <span className="os-forum-inline-error">{replyError}</span>}
										<button
											className="os-forum-btn-primary"
											onClick={handleReply}
											disabled={!replyText.trim() || replying}
										>
											{replying ? "Posting…" : "Post reply"}
										</button>
									</div>
								</div>
							) : (
								<p className="os-forum-locked-notice">This topic is locked. No new replies.</p>
							)}
						</>
					)}

					{/* Report modal */}
					{reportingPostId && (
						<div className="os-forum-modal-backdrop" role="dialog" aria-modal="true" aria-label="Report post">
							<div className="os-forum-modal">
								<h3 className="os-forum-modal-title">Report post</h3>
								<textarea
									className="os-forum-textarea"
									placeholder="Reason (optional)"
									value={reportReason}
									onChange={(e) => setReportReason(e.target.value)}
									maxLength={500}
									rows={3}
									autoFocus
								/>
								<div className="os-forum-modal-actions">
									<button className="os-forum-btn-primary" onClick={handleReport}>Submit</button>
									<button className="os-forum-btn" onClick={() => { setReportingPostId(null); setReportReason(""); }}>Cancel</button>
								</div>
							</div>
						</div>
					)}
				</div>
			)}

			{/* New topic form */}
			{view === "new-topic" && (
				<div className="os-forum-view">
					<h2 className="os-forum-view-heading">New Topic</h2>
					<div className="os-forum-form">
						<label className="os-forum-field">
							<span className="os-forum-field-label">Category</span>
							<select
								className="os-forum-select"
								value={newCategory}
								onChange={(e) => setNewCategory(e.target.value)}
							>
								{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
							</select>
						</label>
						<label className="os-forum-field">
							<span className="os-forum-field-label">Title</span>
							<input
								type="text"
								className="os-forum-input"
								placeholder="Topic title"
								value={newTitle}
								onChange={(e) => setNewTitle(e.target.value)}
								maxLength={200}
							/>
						</label>
						<label className="os-forum-field">
							<span className="os-forum-field-label">Message</span>
							<textarea
								className="os-forum-textarea"
								placeholder="Write your message…"
								value={newText}
								onChange={(e) => setNewText(e.target.value)}
								maxLength={2000}
								rows={6}
							/>
							<span className="os-forum-char-count os-forum-char-count-right">{newText.length}/2000</span>
						</label>
						{newTopicError && <p className="os-forum-inline-error">{newTopicError}</p>}
						<div className="os-forum-form-actions">
							<button
								className="os-forum-btn-primary"
								onClick={handleNewTopic}
								disabled={!newTitle.trim() || !newText.trim() || posting}
							>
								{posting ? "Posting…" : "Post Topic"}
							</button>
							<button
								className="os-forum-btn"
								onClick={() => { selectedCategory ? openCategory(selectedCategory) : setView("categories"); }}
							>
								Cancel
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
