// MathLab AI — Opium-AI-inspired Groq assistant with SSE streaming, image attachments, and screenshare capture.
import { useState, useEffect, useRef, useCallback } from "react";
import { api } from "../../lib/api.js";
import "./aiApp.css";

const MODEL_LABELS = {
	"llama-3.3-70b-versatile": "MathLabOS Pro",
	"llama-3.1-8b-instant": "MathLabOS Fast",
	"meta-llama/llama-4-scout-17b-16e-instruct": "MathLabOS Vision",
	"llama-3.2-90b-vision-preview": "MathLabOS Vision HD",
	"deepseek-r1-distill-llama-70b": "MathLabOS Think",
	"qwen-qwq-32b": "MathLabOS Solver",
	"gemma2-9b-it": "MathLabOS Mini",
};

const FALLBACK_MODELS = [
	{ id: "llama-3.3-70b-versatile", label: "MathLabOS Pro" },
	{ id: "llama-3.1-8b-instant", label: "MathLabOS Fast" },
	{ id: "meta-llama/llama-4-scout-17b-16e-instruct", label: "MathLabOS Vision" },
	{ id: "deepseek-r1-distill-llama-70b", label: "MathLabOS Think" },
];

function normalizeModelList(raw, metaList = []) {
	if (!Array.isArray(raw)) return [];
	const metaMap = new Map(
		(Array.isArray(metaList) ? metaList : [])
			.filter((m) => m && m.id)
			.map((m) => [m.id, m.label || MODEL_LABELS[m.id] || m.id]),
	);
	return raw
		.map((m) => {
			if (typeof m === "string") {
				return { id: m, label: metaMap.get(m) || MODEL_LABELS[m] || m };
			}
			const id = m.id || m.name;
			return { id, label: m.label || metaMap.get(id) || MODEL_LABELS[id] || m.name || id };
		})
		.filter((m) => m.id);
}

function normalizeConfig(data) {
	const cfg = data?.config || data || {};
	const metaList = data?.models || cfg.models || [];
	const models = normalizeModelList(
		(Array.isArray(metaList) && metaList.length > 0 && typeof metaList[0] === "object")
			? metaList
			: (cfg.allowedModels || cfg.models || data?.models || []),
		metaList,
	);
	const list = models.length > 0 ? models : FALLBACK_MODELS;
	const defaultModel = cfg.defaultModel && list.some((m) => m.id === cfg.defaultModel)
		? cfg.defaultModel
		: list[0]?.id || "";
	return {
		enabled: cfg.enabled !== false,
		hasKeys: cfg.hasKeys !== false && data?.hasKeys !== false,
		models: list,
		defaultModel,
		dailyLimit: Number(cfg.dailyLimit ?? data?.dailyLimit ?? 0),
		remainingToday: data?.remainingToday ?? cfg.remainingToday ?? null,
		allowScreenshare: cfg.allowScreenshare !== false,
		allowImages: cfg.allowImages !== false,
	};
}

function CodeBlock({ lang, code }) {
	const [copied, setCopied] = useState(false);

	function copy() {
		navigator.clipboard?.writeText(code).then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		}).catch(() => {});
	}

	return (
		<div className="aiApp-codeBlock">
			<div className="aiApp-codeHeader">
				<span>{lang || "code"}</span>
				<button type="button" className="aiApp-copyBtn" onClick={copy}>
					{copied ? "Copied" : "Copy"}
				</button>
			</div>
			<pre><code>{code}</code></pre>
		</div>
	);
}

function renderInlineFormatting(text, keyPrefix) {
	// Split on inline code `...` and bold **...** safely into React nodes.
	const parts = [];
	const regex = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
	let lastIndex = 0;
	let match;
	let idx = 0;
	while ((match = regex.exec(text)) !== null) {
		if (match.index > lastIndex) {
			parts.push(text.slice(lastIndex, match.index));
		}
		const token = match[0];
		if (token.startsWith("`") && token.endsWith("`")) {
			parts.push(
				<code key={`${keyPrefix}-c-${idx++}`} className="aiApp-inlineCode">
					{token.slice(1, -1)}
				</code>,
			);
		} else if (token.startsWith("**") && token.endsWith("**")) {
			parts.push(
				<strong key={`${keyPrefix}-b-${idx++}`}>
					{token.slice(2, -2)}
				</strong>,
			);
		}
		lastIndex = regex.lastIndex;
	}
	if (lastIndex < text.length) {
		parts.push(text.slice(lastIndex));
	}
	return parts;
}

function FormattedProse({ text, streaming }) {
	const content = String(text || "");
	// Split into fenced code blocks and plain markdown segments.
	const segments = [];
	const fenceRe = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
	let last = 0;
	let m;
	let segIdx = 0;
	while ((m = fenceRe.exec(content)) !== null) {
		if (m.index > last) {
			segments.push({ type: "text", value: content.slice(last, m.index), key: `t-${segIdx++}` });
		}
		segments.push({ type: "code", lang: m[1] || "", value: m[2].replace(/\n$/, ""), key: `c-${segIdx++}` });
		last = fenceRe.lastIndex;
	}
	if (last < content.length) {
		segments.push({ type: "text", value: content.slice(last), key: `t-${segIdx++}` });
	}

	return (
		<div className="aiApp-assistantBody">
			{segments.map((seg, i) => {
				if (seg.type === "code") {
					return <CodeBlock key={seg.key} lang={seg.lang} code={seg.value} />;
				}
				const blocks = seg.value.split(/\n{2,}/);
				return blocks.map((block, bIdx) => {
					const trimmed = block.trim();
					if (!trimmed) return null;
					const lines = block.split("\n");
					const isList = lines.every((l) => /^\s*[-*]\s+/.test(l) || !l.trim());
					if (isList) {
						return (
							<ul key={`${seg.key}-ul-${bIdx}`}>
								{lines.filter((l) => l.trim()).map((line, lIdx) => (
									<li key={lIdx}>{renderInlineFormatting(line.replace(/^\s*[-*]\s+/, ""), `${seg.key}-li-${bIdx}-${lIdx}`)}</li>
								))}
							</ul>
						);
					}
					const isLastSegment = i === segments.length - 1 && bIdx === blocks.length - 1;
					return (
						<p key={`${seg.key}-p-${bIdx}`}>
							{lines.map((line, lIdx) => (
								<span key={lIdx}>
									{lIdx > 0 && <br />}
									{renderInlineFormatting(line, `${seg.key}-ln-${bIdx}-${lIdx}`)}
								</span>
							))}
							{streaming && isLastSegment && <span className="aiApp-cursor" />}
						</p>
					);
				});
			})}
			{streaming && segments.length === 0 && <span className="aiApp-cursor" />}
		</div>
	);
}

export default function AiApp() {
	const [config, setConfig] = useState({
		enabled: true,
		hasKeys: true,
		models: FALLBACK_MODELS,
		defaultModel: FALLBACK_MODELS[0].id,
		dailyLimit: 0,
		remainingToday: null,
		allowScreenshare: true,
		allowImages: true,
	});
	const [selectedModel, setSelectedModel] = useState(FALLBACK_MODELS[0].id);
	const [chats, setChats] = useState([]);
	const [activeChatId, setActiveChatId] = useState(null);
	const [messages, setMessages] = useState([]);
	const [input, setInput] = useState("");
	const [attachments, setAttachments] = useState([]);
	const [streaming, setStreaming] = useState(false);
	const [error, setError] = useState("");
	const [crisisInfo, setCrisisInfo] = useState(null);
	const [plusOpen, setPlusOpen] = useState(false);
	const [capturing, setCapturing] = useState(false);

	const abortRef = useRef(null);
	const fileInputRef = useRef(null);
	const textareaRef = useRef(null);
	const threadEndRef = useRef(null);
	const plusWrapRef = useRef(null);

	const loadConfig = useCallback(async () => {
		try {
			const data = await api("GET", "/api/ai/config");
			const next = normalizeConfig(data);
			setConfig(next);
			setSelectedModel((prev) => (next.models.some((m) => m.id === prev) ? prev : next.defaultModel));
		} catch {
			// Keep fallback defaults if config endpoint is unavailable
		}
	}, []);

	const loadChats = useCallback(async () => {
		try {
			const data = await api("GET", "/api/ai/chats");
			const list = Array.isArray(data) ? data : (data?.chats || []);
			setChats(list);
		} catch {
			setChats([]);
		}
	}, []);

	useEffect(() => {
		loadConfig();
		loadChats();
	}, [loadConfig, loadChats]);

	useEffect(() => {
		threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages, streaming]);

	useEffect(() => {
		if (!plusOpen) return;
		function onDocClick(e) {
			if (plusWrapRef.current && !plusWrapRef.current.contains(e.target)) {
				setPlusOpen(false);
			}
		}
		document.addEventListener("mousedown", onDocClick);
		return () => document.removeEventListener("mousedown", onDocClick);
	}, [plusOpen]);

	useEffect(() => {
		const el = textareaRef.current;
		if (!el) return;
		el.style.height = "auto";
		el.style.height = Math.min(el.scrollHeight, 140) + "px";
	}, [input]);

	useEffect(() => () => abortRef.current?.abort(), []);

	function startNewChat() {
		if (streaming) {
			abortRef.current?.abort();
			setStreaming(false);
		}
		setActiveChatId(null);
		setMessages([]);
		setAttachments([]);
		setError("");
		setPlusOpen(false);
		textareaRef.current?.focus();
	}

	async function selectChat(chat) {
		if (streaming) {
			abortRef.current?.abort();
			setStreaming(false);
		}
		setError("");
		setActiveChatId(chat.id);
		if (Array.isArray(chat.messages)) {
			setMessages(chat.messages);
			return;
		}
		try {
			const data = await api("GET", `/api/ai/chats/${encodeURIComponent(chat.id)}`);
			const loaded = data?.chat?.messages || data?.messages || [];
			setMessages(loaded);
		} catch (err) {
			setError(err.message || "Failed to load chat");
		}
	}

	async function deleteChat(e, chatId) {
		e.stopPropagation();
		try {
			await api("DELETE", `/api/ai/chats/${encodeURIComponent(chatId)}`);
			setChats((prev) => prev.filter((c) => c.id !== chatId));
			if (activeChatId === chatId) {
				setActiveChatId(null);
				setMessages([]);
			}
		} catch (err) {
			setError(err.message || "Failed to delete chat");
		}
	}

	async function handleScreenshare() {
		setPlusOpen(false);
		if (!config.allowScreenshare) return;
		if (!navigator.mediaDevices?.getDisplayMedia) {
			setError("Screenshare is not supported in this browser.");
			return;
		}
		setError("");
		setCapturing(true);
		let stream = null;
		try {
			stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
			const video = document.createElement("video");
			video.srcObject = stream;
			video.muted = true;
			video.playsInline = true;

			await new Promise((resolve, reject) => {
				video.onloadedmetadata = () => {
					video.play().then(resolve).catch(reject);
				};
				video.onerror = () => reject(new Error("Could not read screen stream"));
			});

			// Wait one animation frame so the video frame is painted before drawing to canvas
			await new Promise((r) => requestAnimationFrame(r));

			const srcW = video.videoWidth || 1280;
			const srcH = video.videoHeight || 720;
			const scale = srcW > 1280 ? 1280 / srcW : 1;
			const canvas = document.createElement("canvas");
			canvas.width = Math.round(srcW * scale);
			canvas.height = Math.round(srcH * scale);
			const ctx = canvas.getContext("2d");
			ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

			const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
			setAttachments((prev) => [
				...prev,
				{
					id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
					dataUrl,
					name: "Screenshot.jpg",
				},
			]);
		} catch (err) {
			if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
				setError(err?.message || "Screenshare capture failed");
			}
		} finally {
			if (stream) {
				stream.getTracks().forEach((t) => t.stop());
			}
			setCapturing(false);
		}
	}

	function handleFileChange(e) {
		const files = Array.from(e.target.files || []);
		e.target.value = "";
		setPlusOpen(false);
		if (!config.allowImages || files.length === 0) return;
		for (const file of files) {
			if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
				setError("Only PNG, JPG, and WebP images are supported.");
				continue;
			}
			const reader = new FileReader();
			reader.onload = () => {
				if (typeof reader.result === "string") {
					setAttachments((prev) => [
						...prev,
						{
							id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
							dataUrl: reader.result,
							name: file.name,
						},
					]);
				}
			};
			reader.readAsDataURL(file);
		}
	}

	function removeAttachment(id) {
		setAttachments((prev) => prev.filter((a) => a.id !== id));
	}

	function stopStreaming() {
		abortRef.current?.abort();
		setStreaming(false);
	}

	async function sendMessage() {
		const text = input.trim();
		if ((!text && attachments.length === 0) || streaming) return;
		if (!config.enabled || !config.hasKeys) return;

		setError("");
		const outgoingImages = attachments.map((a) => a.dataUrl);
		const userMsg = {
			id: `u-${Date.now()}`,
			role: "user",
			content: text,
			images: outgoingImages,
		};
		const assistantId = `a-${Date.now() + 1}`;
		const assistantMsg = {
			id: assistantId,
			role: "assistant",
			content: "",
		};

		setMessages((prev) => [...prev, userMsg, assistantMsg]);
		setInput("");
		setAttachments([]);
		setStreaming(true);

		const controller = new AbortController();
		abortRef.current = controller;

		try {
			const res = await fetch("/api/ai/chat", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					chatId: activeChatId,
					model: selectedModel,
					message: text,
					images: outgoingImages,
				}),
				signal: controller.signal,
			});

			if (!res.ok) {
				const errBody = await res.json().catch(() => ({}));
				if (errBody.crisis || (errBody.blocked && errBody.resources)) {
					setCrisisInfo({
						crisis: Boolean(errBody.crisis),
						message: errBody.error || "This message was blocked by safety filters.",
						resources: errBody.resources || "",
						helplines: Array.isArray(errBody.helplines) ? errBody.helplines : [],
					});
					setMessages((prev) => prev.filter((m) => !(m.id === assistantId && !m.content)));
					return;
				}
				throw new Error(errBody.error || `Request failed (${res.status})`);
			}

			const reader = res.body?.getReader();
			if (!reader) {
				throw new Error("Streaming not supported by response.");
			}

			const decoder = new TextDecoder("utf-8");
			let buffer = "";

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split("\n");
				buffer = lines.pop() ?? "";

				for (const rawLine of lines) {
					const line = rawLine.trim();
					if (!line || line.startsWith(":")) continue;
					if (!line.startsWith("data:")) continue;
					const payloadStr = line.slice(5).trim();
					if (!payloadStr || payloadStr === "[DONE]") continue;

					let payload;
					try {
						payload = JSON.parse(payloadStr);
					} catch {
						continue;
					}

					if (payload.error) {
						throw new Error(payload.error);
					}
					if (payload.chatId) {
						setActiveChatId(payload.chatId);
					}
					if (payload.remainingToday !== undefined) {
						setConfig((prev) => ({ ...prev, remainingToday: payload.remainingToday }));
					}

					const chunk =
						payload.token ??
						payload.delta ??
						payload.content ??
						payload.choices?.[0]?.delta?.content ??
						"";
					if (chunk) {
						setMessages((prev) =>
							prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
						);
					}
				}
			}

			loadChats();
			loadConfig();
		} catch (err) {
			if (err?.name !== "AbortError") {
				setError(err?.message || "Failed to generate response.");
				setMessages((prev) =>
					prev.filter((m) => !(m.id === assistantId && !m.content)),
				);
			}
		} finally {
			setStreaming(false);
			if (abortRef.current === controller) {
				abortRef.current = null;
			}
		}
	}

	function handleKeyDown(e) {
		if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent?.isComposing) {
			e.preventDefault();
			sendMessage();
		}
	}

	const canSend = (input.trim().length > 0 || attachments.length > 0) && !streaming && config.enabled && config.hasKeys;

	return (
		<div className="aiApp-root">
			{/* Left Sidebar */}
			<aside className="aiApp-sidebar">
				<div className="aiApp-brand">
					<span className="aiApp-brand-word">MathLab</span>
					<span className="aiApp-brand-sub">AI</span>
				</div>

				<div className="aiApp-sideActions">
					<button type="button" className="aiApp-sideBtn" onClick={startNewChat}>
						<span className="aiApp-sideBtn-icon" aria-hidden="true">
							<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
								<path d="M12 5v14M5 12h14" />
							</svg>
						</span>
						<span>New chat</span>
					</button>

					<button
						type="button"
						className="aiApp-sideBtn"
						onClick={handleScreenshare}
						disabled={!config.allowScreenshare || capturing || !config.enabled}
						title={config.allowScreenshare ? "Capture a single screen frame" : "Screenshare disabled by Admin"}
					>
						<span className="aiApp-sideBtn-icon" aria-hidden="true">
							<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
								<rect x="2" y="3" width="20" height="14" rx="2" />
								<path d="M8 21h8M12 17v4" />
							</svg>
						</span>
						<span>{capturing ? "Capturing..." : "Screenshare"}</span>
					</button>
				</div>

				<div className="aiApp-recentHead">Recent</div>
				<div className="aiApp-recentList">
					{chats.length === 0 ? (
						<div className="aiApp-recentEmpty">No saved chats yet</div>
					) : (
						chats.map((chat) => (
							<div
								key={chat.id}
								role="button"
								tabIndex={0}
								className={"aiApp-chatItem" + (chat.id === activeChatId ? " aiApp-chatItem-active" : "")}
								onClick={() => selectChat(chat)}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										selectChat(chat);
									}
								}}
								title={chat.title || "Untitled chat"}
							>
								<span className="aiApp-chatItem-title">{chat.title || "Untitled chat"}</span>
								<button
									type="button"
									className="aiApp-chatDelete"
									aria-label={`Delete ${chat.title || "chat"}`}
									onClick={(e) => deleteChat(e, chat.id)}
								>
									×
								</button>
							</div>
						))
					)}
				</div>
			</aside>

			{/* Main Canvas */}
			<main className="aiApp-main">
				{messages.length === 0 ? (
					<div className="aiApp-empty">
						<h1 className="aiApp-heroTitle">
							<span className="aiApp-heroW">W</span>hat can I help with?
						</h1>
					</div>
				) : (
					<div className="aiApp-thread">
						<div className="aiApp-threadInner">
							{messages.map((msg, idx) => {
								const isLast = idx === messages.length - 1;
								if (msg.role === "user") {
									return (
										<div key={msg.id || idx} className="aiApp-msg aiApp-msg-user">
											<div className="aiApp-userBubble">
												{Array.isArray(msg.images) && msg.images.length > 0 && (
													<div className="aiApp-msgImages">
														{msg.images.map((src, i) => (
															<img key={i} src={src} alt="Attachment" className="aiApp-msgImage" />
														))}
													</div>
												)}
												{msg.content && <div>{msg.content}</div>}
											</div>
										</div>
									);
								}
								return (
									<div key={msg.id || idx} className="aiApp-msg aiApp-msg-assistant">
										<FormattedProse text={msg.content} streaming={streaming && isLast} />
									</div>
								);
							})}
							<div ref={threadEndRef} />
						</div>
					</div>
				)}

				{crisisInfo && (
					<div
						className="aiApp-crisisBanner"
						style={{
							margin: "0 auto 10px",
							maxWidth: 720,
							width: "calc(100% - 24px)",
							padding: "14px 16px",
							borderRadius: 14,
							border: crisisInfo.crisis ? "1px solid rgba(244, 63, 94, 0.55)" : "1px solid rgba(245, 158, 11, 0.45)",
							background: crisisInfo.crisis ? "rgba(136, 19, 55, 0.28)" : "rgba(120, 53, 15, 0.24)",
							color: "#fef2f2",
							fontSize: "0.86rem",
							lineHeight: 1.5,
						}}
					>
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
							<strong style={{ fontSize: "0.94rem", color: crisisInfo.crisis ? "#fda4af" : "#fcd34d" }}>
								{crisisInfo.crisis ? "Support & Crisis Resources" : "Safety Filter Notice"}
							</strong>
							<button
								type="button"
								onClick={() => setCrisisInfo(null)}
								style={{
									background: "transparent",
									border: "none",
									color: "inherit",
									opacity: 0.75,
									cursor: "pointer",
									fontSize: "1rem",
									lineHeight: 1,
								}}
								aria-label="Dismiss notice"
							>
								×
							</button>
						</div>
						<p style={{ margin: "6px 0 8px" }}>{crisisInfo.message}</p>
						{crisisInfo.resources && (
							<p style={{ margin: "0 0 8px", opacity: 0.92 }}>{crisisInfo.resources}</p>
						)}
						{crisisInfo.helplines?.length > 0 && (
							<ul style={{ margin: "4px 0 0", paddingLeft: 18, display: "grid", gap: 4 }}>
								{crisisInfo.helplines.map((h) => (
									<li key={h.name}>
										<strong>{h.name}:</strong> {h.contact}
									</li>
								))}
							</ul>
						)}
					</div>
				)}

				{error && <div className="aiApp-errorBanner">{error}</div>}

				{/* Bottom Pill Composer */}
				<div className="aiApp-composerWrap">
					{streaming && (
						<div className="aiApp-stopRow">
							<button type="button" className="aiApp-stopBtn" onClick={stopStreaming}>
								<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
									<rect width="10" height="10" rx="2" />
								</svg>
								Stop
							</button>
						</div>
					)}

					{attachments.length > 0 && (
						<div className="aiApp-attachStrip">
							{attachments.map((att) => (
								<div key={att.id} className="aiApp-attachChip">
									<img src={att.dataUrl} alt={att.name} className="aiApp-attachThumb" />
									<span>{att.name}</span>
									<button
										type="button"
										className="aiApp-attachRemove"
										aria-label="Remove attachment"
										onClick={() => removeAttachment(att.id)}
									>
										×
									</button>
								</div>
							))}
						</div>
					)}

					<div className="aiApp-composer">
						<div className="aiApp-plusWrap" ref={plusWrapRef}>
							<button
								type="button"
								className="aiApp-plusBtn"
								aria-label="Attach image or screenshare"
								disabled={!config.enabled || (!config.allowImages && !config.allowScreenshare)}
								onClick={() => {
									if (!config.allowScreenshare && config.allowImages) {
										fileInputRef.current?.click();
									} else {
										setPlusOpen((v) => !v);
									}
								}}
							>
								+
							</button>
							{plusOpen && (
								<div className="aiApp-plusMenu">
									<button
										type="button"
										className="aiApp-plusMenuItem"
										disabled={!config.allowImages}
										onClick={() => fileInputRef.current?.click()}
									>
										<span>Upload image</span>
									</button>
									<button
										type="button"
										className="aiApp-plusMenuItem"
										disabled={!config.allowScreenshare || capturing}
										onClick={handleScreenshare}
									>
										<span>Screenshare</span>
									</button>
								</div>
							)}
							<input
								ref={fileInputRef}
								type="file"
								accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
								multiple
								hidden
								onChange={handleFileChange}
							/>
						</div>

						<textarea
							ref={textareaRef}
							rows={1}
							className="aiApp-input"
							placeholder="Ask anything"
							value={input}
							onChange={(e) => setInput(e.target.value)}
							onKeyDown={handleKeyDown}
							disabled={!config.enabled || !config.hasKeys}
						/>

						<div className="aiApp-composerRight">
							<select
								className="aiApp-modelSelect"
								aria-label="Select Groq model"
								value={selectedModel}
								onChange={(e) => setSelectedModel(e.target.value)}
								disabled={streaming || config.models.length === 0}
							>
								{config.models.map((m) => (
									<option key={m.id} value={m.id}>
										{m.label}
									</option>
								))}
							</select>

							<button
								type="button"
								className="aiApp-sendBtn"
								aria-label="Send message"
								disabled={!canSend}
								onClick={sendMessage}
							>
								<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
									<path d="M12 19V5M5 12l7-7 7 7" />
								</svg>
							</button>
						</div>
					</div>

					<div className="aiApp-footer">
						{!config.enabled && (
							<span className="aiApp-footerWarn">MathLab AI is currently disabled by an administrator.</span>
						)}
						{config.enabled && !config.hasKeys && (
							<span className="aiApp-footerWarn">No Groq API keys configured. Ask an admin to add a key.</span>
						)}
						{config.enabled && config.hasKeys && config.dailyLimit > 0 && (
							<span>
								{config.remainingToday !== null
									? `${config.remainingToday} / ${config.dailyLimit} messages remaining today`
									: `Daily limit: ${config.dailyLimit} messages`}
							</span>
						)}
					</div>
				</div>
			</main>
		</div>
	);
}
