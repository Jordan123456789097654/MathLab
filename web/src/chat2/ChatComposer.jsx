import { useRef, useState, useEffect, useCallback } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";
const VOICE_MAX_SECONDS = 120;

const EMOJI_PICKER_LIST = [
	"😀","😁","😂","🤣","😊","😍","🥰","😎","🤔","🙄",
	"😮","😢","😡","🥳","😴","🤯","😬","😱","💀","🫡",
	"👍","👎","❤️","🔥","✅","❌","🎉","🚀","💯","⭐",
	"🙌","👀","😭","🫶","🤝","😤","🤩","😌","🙏","🎊",
	"🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯",
	"🎵","🎶","🎸","🎹","🎺","🎻","🥁","🎤","🎧","🎨",
];

function formatDur(secs) {
	if (!secs || isNaN(secs)) return "0:00";
	const m = Math.floor(secs / 60);
	const s = Math.floor(secs % 60);
	return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function ChatComposer({
	channelId,
	dmUserId,
	postMode,  // "all" | "admins"
	myRole,
	replyTo,
	onReplyCancel,
	editingMsg,
	onEditCancel,
	onSent,
	typingRef, // { send: fn } for sending typing indicator
}) {
	const [text, setText] = useState("");
	const [pendingFiles, setPendingFiles] = useState([]); // { file, name, uploading, fileId, error }
	const [recording, setRecording] = useState(null); // { seconds }
	const [recSeconds, setRecSeconds] = useState(0);
	const [showEmoji, setShowEmoji] = useState(false);
	const [emojiSearch, setEmojiSearch] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState("");

	const textareaRef = useRef(null);
	const fileInputRef = useRef(null);
	const recorderRef = useRef(null);
	const recTimerRef = useRef(null);
	const recBlobRef = useRef(null);
	const recMimeRef = useRef("audio/webm");
	const emojiRef = useRef(null);

	// When editing message, populate text
	useEffect(() => {
		if (editingMsg) {
			setText(editingMsg.text || "");
			setTimeout(() => textareaRef.current?.focus(), 0);
		}
	}, [editingMsg]);

	// Close emoji picker on outside click
	useEffect(() => {
		if (!showEmoji) return;
		const handler = (e) => {
			if (emojiRef.current && !emojiRef.current.contains(e.target)) {
				setShowEmoji(false);
			}
		};
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, [showEmoji]);

	const canPost = postMode !== "admins" || myRole === "owner" || myRole === "admin";

	const insertFormatting = (prefix, suffix) => {
		const ta = textareaRef.current;
		if (!ta) return;
		const start = ta.selectionStart;
		const end = ta.selectionEnd;
		const selected = text.slice(start, end);
		const newText = text.slice(0, start) + prefix + selected + suffix + text.slice(end);
		setText(newText);
		setTimeout(() => {
			ta.focus();
			ta.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
		}, 0);
	};

	const handleKeyDown = (e) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
		// Typing indicator (rate-limited)
		if (typingRef?.current) {
			typingRef.current.send();
		}
	};

	async function uploadFile(file) {
		// Strip codecs suffix for voice/audio to fix silent playback bug
		let contentType = file.type || "application/octet-stream";
		if (contentType.includes(";")) {
			contentType = contentType.split(";")[0].trim();
		}
		const res = await fetch(`${BASE}/files`, {
			method: "POST",
			credentials: "same-origin",
			headers: {
				"Content-Type": contentType,
				"X-File-Name": encodeURIComponent(file.name || "upload"),
			},
			body: file,
		});
		if (!res.ok) {
			const data = await res.json().catch(() => ({}));
			throw new Error(data.error || `Upload failed (${res.status})`);
		}
		const data = await res.json();
		return data.file;
	}

	const handleFileChange = async (e) => {
		const files = Array.from(e.target.files || []);
		if (!files.length) return;
		e.target.value = "";
		const entries = files.map((f) => ({ key: Math.random(), file: f, name: f.name, uploading: true, fileId: null, error: null }));
		setPendingFiles((prev) => [...prev, ...entries]);

		for (const entry of entries) {
			try {
				const uploaded = await uploadFile(entry.file);
				setPendingFiles((prev) =>
					prev.map((p) => p.key === entry.key ? { ...p, uploading: false, fileId: uploaded.id } : p)
				);
			} catch (err) {
				setPendingFiles((prev) =>
					prev.map((p) => p.key === entry.key ? { ...p, uploading: false, error: err.message } : p)
				);
			}
		}
	};

	const removePending = (key) => {
		setPendingFiles((prev) => prev.filter((p) => p.key !== key));
	};

	const startRecording = async () => {
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			// Pick the best supported mime type
			const mimeType =
				MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" :
				MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" :
				MediaRecorder.isTypeSupported("audio/ogg;codecs=opus") ? "audio/ogg;codecs=opus" :
				"audio/webm";
			recMimeRef.current = mimeType;

			const recorder = new MediaRecorder(stream, { mimeType });
			recorderRef.current = recorder;
			recBlobRef.current = [];

			recorder.ondataavailable = (e) => {
				if (e.data.size > 0) recBlobRef.current.push(e.data);
			};

			recorder.onstop = async () => {
				stream.getTracks().forEach((t) => t.stop());
				const rawMime = recMimeRef.current;
				// Strip codecs parameter to avoid silent playback
				const cleanMime = rawMime.includes(";") ? rawMime.split(";")[0].trim() : rawMime;
				const ext = cleanMime === "audio/ogg" ? "ogg" : cleanMime === "audio/mp4" ? "m4a" : "webm";
				const blob = new Blob(recBlobRef.current, { type: cleanMime });
				const voiceFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: cleanMime });
				// Record the duration
				voiceFile._voiceDuration = recSeconds;

				const entry = { key: Math.random(), file: voiceFile, name: voiceFile.name, uploading: true, fileId: null, error: null, _voiceDuration: recSeconds };
				setPendingFiles((prev) => [...prev, entry]);
				try {
					const uploaded = await uploadFile(voiceFile);
					setPendingFiles((prev) =>
						prev.map((p) => p.key === entry.key ? { ...p, uploading: false, fileId: uploaded.id, _voiceDuration: recSeconds } : p)
					);
				} catch (err) {
					setPendingFiles((prev) =>
						prev.map((p) => p.key === entry.key ? { ...p, uploading: false, error: "Voice upload failed: " + err.message } : p)
					);
				}
			};

			recorder.start(500); // collect in 500ms chunks
			setRecording({ seconds: 0 });
			setRecSeconds(0);

			recTimerRef.current = setInterval(() => {
				setRecSeconds((s) => {
					const next = s + 1;
					if (next >= VOICE_MAX_SECONDS) {
						stopRecording();
					}
					return next;
				});
			}, 1000);
		} catch (err) {
			setError("Microphone access denied: " + err.message);
		}
	};

	const stopRecording = useCallback(() => {
		if (recTimerRef.current) {
			clearInterval(recTimerRef.current);
			recTimerRef.current = null;
		}
		if (recorderRef.current && recorderRef.current.state !== "inactive") {
			recorderRef.current.stop();
		}
		setRecording(null);
	}, []);

	const cancelRecording = () => {
		if (recTimerRef.current) {
			clearInterval(recTimerRef.current);
			recTimerRef.current = null;
		}
		if (recorderRef.current) {
			recorderRef.current.onstop = null; // prevent upload
			if (recorderRef.current.state !== "inactive") {
				recorderRef.current.stop();
			}
		}
		setRecording(null);
		setRecSeconds(0);
	};

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			cancelRecording();
		};
	}, []);

	const handleSend = async () => {
		if (sending) return;
		const trimmed = text.trim();
		const readyFiles = pendingFiles.filter((p) => !p.uploading && !p.error && p.fileId);

		if (!trimmed && readyFiles.length === 0) return;
		if (trimmed.length > 2000) {
			setError("Message is too long (max 2000 characters).");
			return;
		}

		setSending(true);
		setError("");

		try {
			if (editingMsg) {
				// PUT /messages/:id
				await api("PUT", `${BASE}/messages/${editingMsg.id}`, { text: trimmed });
				onEditCancel?.();
				setText("");
				onSent?.();
			} else {
				const body = {
					text: trimmed,
					...(replyTo ? { replyTo: replyTo.id } : {}),
					...(readyFiles.length ? { attachments: readyFiles.map((f) => f.fileId) } : {}),
				};
				const endpoint = dmUserId
					? `${BASE}/dms/${dmUserId}/messages`
					: `${BASE}/channels/${channelId}/messages`;
				await api("POST", endpoint, body);
				setText("");
				setPendingFiles([]);
				onReplyCancel?.();
				onSent?.();
			}
		} catch (e) {
			setError(e.message);
		} finally {
			setSending(false);
			setTimeout(() => textareaRef.current?.focus(), 0);
		}
	};

	const filteredEmoji = emojiSearch
		? EMOJI_PICKER_LIST.filter((e) => e.includes(emojiSearch))
		: EMOJI_PICKER_LIST;

	if (!canPost) {
		return (
			<div className="c2-composer">
				<div style={{ padding: "12px 16px", color: "#8e9297", fontSize: "13px", background: "#40444b", borderRadius: "8px" }}>
					Only admins can post in this channel.
				</div>
			</div>
		);
	}

	return (
		<div className="c2-composer">
			{error && <div className="c2-banner error" style={{ marginBottom: 4 }}>{error}</div>}

			{/* Pending files */}
			{pendingFiles.length > 0 && (
				<div className="c2-pending-files">
					{pendingFiles.map((p) => (
						<div key={p.key} className="c2-pending-file">
							{p.uploading && <Icon name="reload" size={12} />}
							{p.error ? <span style={{ color: "#ed4245" }}><Icon name="close" size={12} /> {p.error}</span> : p.name}
							<button onClick={() => removePending(p.key)} title="Remove"><Icon name="close" size={12} /></button>
						</div>
					))}
				</div>
			)}

			{/* Reply banner */}
			{replyTo && (
				<div className="c2-composer-reply">
					Replying to <strong>{replyTo.author?.displayName || replyTo.author?.name}</strong>:&nbsp;
					{replyTo.text?.slice(0, 80)}
					<button className="c2-composer-reply-close" onClick={onReplyCancel} title="Cancel reply">
						<Icon name="close" size={14} />
					</button>
				</div>
			)}
			{editingMsg && (
				<div className="c2-composer-reply">
					Editing message
					<button className="c2-composer-reply-close" onClick={onEditCancel} title="Cancel edit">
						<Icon name="close" size={14} />
					</button>
				</div>
			)}

			{/* Formatting toolbar */}
			<div className="c2-composer-toolbar">
				<button className="c2-toolbar-btn" title="Bold (Ctrl+B)" onClick={() => insertFormatting("**","**")}>
					<strong>B</strong>
				</button>
				<button className="c2-toolbar-btn" title="Italic" onClick={() => insertFormatting("*","*")}>
					<em>I</em>
				</button>
				<button className="c2-toolbar-btn" title="Inline code" onClick={() => insertFormatting("`","`")}>
					{"</>"}
				</button>
				<button className="c2-toolbar-btn" title="Code block" onClick={() => insertFormatting("```\n","\n```")}>
					{"```"}
				</button>
				<button className="c2-toolbar-btn" title="Link" onClick={() => {
					const url = window.prompt("URL:");
					if (url) insertFormatting("[", `](${url})`);
				}}><Icon name="link" size={16} /></button>
			</div>

			{/* Recording state */}
			{recording ? (
				<div className="c2-recording">
					<div className="c2-recording-dot" />
					<span>Recording… {formatDur(recSeconds)} / {formatDur(VOICE_MAX_SECONDS)}</span>
					<button
						className="c2-btn-primary"
						style={{ marginLeft: "auto", padding: "4px 12px", fontSize: "12px" }}
						onClick={stopRecording}
					>
						Stop
					</button>
					<button
						className="c2-btn-secondary"
						style={{ padding: "4px 12px", fontSize: "12px" }}
						onClick={cancelRecording}
					>
						Cancel
					</button>
				</div>
			) : (
				<div className={`c2-composer-box${replyTo || editingMsg ? " has-reply" : ""}`} style={{ position: "relative" }}>
					<textarea
						ref={textareaRef}
						className="c2-composer-textarea"
						onPaste={(e) => {
							// Pasted images (and other files, such as a screenshot) attach like picked files.
							const files = Array.from(e.clipboardData?.files || []);
							if (!files.length || editingMsg) return;
							e.preventDefault();
							handleFileChange({ target: { files, value: "" } });
						}}
						placeholder={editingMsg ? "Edit message…" : `Message ${dmUserId ? "" : "#"}${channelId ? "channel" : "DM"}…`}
						value={text}
						onChange={(e) => {
							setText(e.target.value);
							// Auto-resize
							e.target.style.height = "auto";
							e.target.style.height = Math.min(e.target.scrollHeight, 200) + "px";
						}}
						onKeyDown={handleKeyDown}
						rows={1}
					/>

					{/* Emoji picker */}
					{showEmoji && (
						<div className="c2-emoji-picker" ref={emojiRef}>
							<input
								className="c2-emoji-search"
								placeholder="Search emoji…"
								value={emojiSearch}
								onChange={(e) => setEmojiSearch(e.target.value)}
								autoFocus
							/>
							<div className="c2-emoji-grid">
								{filteredEmoji.map((em, i) => (
									<button
										key={i}
										className="c2-emoji-btn"
										onClick={() => {
											setText((t) => t + em);
											setShowEmoji(false);
											textareaRef.current?.focus();
										}}
									>
										{em}
									</button>
								))}
							</div>
						</div>
					)}

					<button
						className="c2-composer-action"
						title="Emoji"
						onClick={() => setShowEmoji((v) => !v)}
					><Icon name="emoji" size={18} /></button>

					<button
						className="c2-composer-action"
						title="Attach file"
						onClick={() => fileInputRef.current?.click()}
					><Icon name="attach" size={18} /></button>

					<button
						className="c2-composer-action"
						title="Voice message"
						onClick={startRecording}
					><Icon name="mic" size={18} /></button>

					<input
						ref={fileInputRef}
						type="file"
						multiple
						accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,application/pdf,text/plain,application/zip"
						style={{ display: "none" }}
						onChange={handleFileChange}
					/>

					<button
						className="c2-composer-send"
						onClick={handleSend}
						disabled={sending || (!text.trim() && pendingFiles.filter((p) => !p.uploading && !p.error && p.fileId).length === 0)}
						title="Send (Enter)"
					>
						<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
							<path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
						</svg>
					</button>
				</div>
			)}
		</div>
	);
}
