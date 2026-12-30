import { useRef, useState, useEffect, useLayoutEffect, useCallback } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";
const VOICE_MAX_SECONDS = 120;

const SLASH_COMMANDS = [
	{ cmd: "/roll", usage: "/roll [NdM]", desc: "Roll dice (e.g. /roll 2d20)", insert: "/roll 1d6" },
	{ cmd: "/8ball", usage: "/8ball <question>", desc: "Ask the Magic 8-Ball", insert: "/8ball " },
	{ cmd: "/flip", usage: "/flip", desc: "Flip a coin (Heads or Tails)", insert: "/flip" },
	{ cmd: "/poll", usage: "/poll [Question | Opt1 | Opt2]", desc: "Create a quick poll", insert: "/poll " },
	{ cmd: "/calc", usage: "/calc <expression>", desc: "Calculate a math expression", insert: "/calc " },
	{ cmd: "/remind", usage: "/remind <minutes> <text>", desc: "Set a timed reminder", insert: "/remind " },
];

const EIGHT_BALL_ANSWERS = [
	"It is certain.", "Without a doubt.", "Yes — definitely.", "Signs point to yes.",
	"Reply hazy, try again.", "Ask again later.", "Cannot predict now.",
	"Don't count on it.", "My reply is no.", "Outlook not so good.", "Very doubtful.",
];

const REACTION_GIFS = [
	{ id: "hype-rocket", tag: "hype", title: "TO THE MOON!", emoji: "🚀", bg: "linear-gradient(135deg, #5865f2, #eb459e)", anim: "bounce", tags: "hype rocket moon letsgo excited" },
	{ id: "hype-fire", tag: "hype", title: "PURE FIRE", emoji: "🔥", bg: "linear-gradient(135deg, #ed4245, #faa61a)", anim: "pulse", tags: "hype fire lit goat" },
	{ id: "laugh-lmao", tag: "laugh", title: "HAHAHA!", emoji: "😂", bg: "linear-gradient(135deg, #faa61a, #fee75c)", anim: "shake", tags: "laugh lol lmao funny haha" },
	{ id: "laugh-dead", tag: "laugh", title: "I'M DEAD", emoji: "💀", bg: "linear-gradient(135deg, #4e5058, #1e1f22)", anim: "shake", tags: "laugh dead skull bruh" },
	{ id: "gg-crown", tag: "gg", title: "GG EZ!", emoji: "👑", bg: "linear-gradient(135deg, #faa61a, #f0b232)", anim: "bounce", tags: "gg win crown victory" },
	{ id: "gg-clap", tag: "gg", title: "WELL PLAYED", emoji: "👏", bg: "linear-gradient(135deg, #23a55a, #00a8fc)", anim: "pulse", tags: "gg clap applause nice" },
	{ id: "love-heart", tag: "love", title: "MUCH LOVE", emoji: "💖", bg: "linear-gradient(135deg, #eb459e, #ed4245)", anim: "pulse", tags: "love heart wholesome cute" },
	{ id: "shock-mind", tag: "shocked", title: "MIND BLOWN", emoji: "🤯", bg: "linear-gradient(135deg, #9b59b6, #5865f2)", anim: "shake", tags: "shocked mindblown omg what" },
	{ id: "think-hmm", tag: "thinking", title: "BIG BRAIN", emoji: "🧠", bg: "linear-gradient(135deg, #00a8fc, #5865f2)", anim: "pulse", tags: "thinking smart brain hmm" },
	{ id: "party-confetti", tag: "hype", title: "PARTY TIME!", emoji: "🎉", bg: "linear-gradient(135deg, #23a55a, #eb459e)", anim: "bounce", tags: "party hype celebrate yay" },
];

function safeEvalMath(expr) {
	const cleaned = String(expr || "").replace(/\s+/g, "");
	if (!cleaned || !/^[0-9+\-*/().%^]+$/.test(cleaned)) {
		throw new Error("Only numbers and + - * / % ^ ( ) are allowed.");
	}
	const tokens = cleaned.match(/\d+(?:\.\d+)?|[+\-*/%^()]/g) || [];
	let pos = 0;
	const peek = () => tokens[pos];
	const next = () => tokens[pos++];

	function parseExpr() {
		let val = parseTerm();
		while (peek() === "+" || peek() === "-") {
			const op = next();
			const rhs = parseTerm();
			val = op === "+" ? val + rhs : val - rhs;
		}
		return val;
	}
	function parseTerm() {
		let val = parsePower();
		while (peek() === "*" || peek() === "/" || peek() === "%") {
			const op = next();
			const rhs = parsePower();
			if ((op === "/" || op === "%") && rhs === 0) throw new Error("Division by zero.");
			val = op === "*" ? val * rhs : op === "/" ? val / rhs : val % rhs;
		}
		return val;
	}
	function parsePower() {
		let base = parseFactor();
		if (peek() === "^") {
			next();
			const exp = parsePower();
			base = Math.pow(base, exp);
		}
		return base;
	}
	function parseFactor() {
		if (peek() === "-") { next(); return -parseFactor(); }
		if (peek() === "+") { next(); return parseFactor(); }
		if (peek() === "(") {
			next();
			const v = parseExpr();
			if (next() !== ")") throw new Error("Mismatched parentheses.");
			return v;
		}
		const tok = next();
		const num = Number(tok);
		if (!Number.isFinite(num)) throw new Error("Invalid expression.");
		return num;
	}
	const result = parseExpr();
	if (pos !== tokens.length || !Number.isFinite(result)) throw new Error("Invalid math syntax.");
	return Number.isInteger(result) ? result : Number(result.toFixed(6));
}

const EMOJI_PICKER_LIST = [
	{ e: "😀", k: "grin smile happy" }, { e: "😁", k: "beam smile grin" }, { e: "😂", k: "laugh lol joy tears" },
	{ e: "🤣", k: "rofl laugh floor" }, { e: "😊", k: "blush smile warm" }, { e: "😍", k: "love heart eyes" },
	{ e: "🥰", k: "love hearts adore" }, { e: "😎", k: "cool sunglasses" }, { e: "🤔", k: "think hmm" },
	{ e: "🙄", k: "eyeroll whatever" }, { e: "😮", k: "wow surprised gasp" }, { e: "😢", k: "cry sad tear" },
	{ e: "😡", k: "angry mad rage" }, { e: "🥳", k: "party celebrate birthday" }, { e: "😴", k: "sleep tired zzz" },
	{ e: "🤯", k: "mindblown explode shock" }, { e: "😬", k: "grimace awkward" }, { e: "😱", k: "scream scared" },
	{ e: "💀", k: "skull dead rip" }, { e: "🫡", k: "salute respect" },
	{ e: "👍", k: "thumbsup yes ok like" }, { e: "👎", k: "thumbsdown no dislike" }, { e: "❤️", k: "heart love red" },
	{ e: "🔥", k: "fire lit hot flame" }, { e: "✅", k: "check done yes" }, { e: "❌", k: "cross no x cancel" },
	{ e: "🎉", k: "tada party confetti" }, { e: "🚀", k: "rocket launch fast" }, { e: "💯", k: "100 hundred perfect" },
	{ e: "⭐", k: "star favorite" }, { e: "🙌", k: "hands praise yay" }, { e: "👀", k: "eyes look watch" },
	{ e: "😭", k: "sob cry loud" }, { e: "🫶", k: "heart hands love" }, { e: "🤝", k: "handshake deal agree" },
	{ e: "😤", k: "huff triumph mad" }, { e: "🤩", k: "starstruck amazed" }, { e: "😌", k: "relieved calm" },
	{ e: "🙏", k: "pray please thanks" }, { e: "🎊", k: "confetti party" },
	{ e: "🐶", k: "dog puppy" }, { e: "🐱", k: "cat kitty" }, { e: "🐭", k: "mouse" },
	{ e: "🐹", k: "hamster" }, { e: "🐰", k: "rabbit bunny" }, { e: "🦊", k: "fox" },
	{ e: "🐻", k: "bear" }, { e: "🐼", k: "panda" }, { e: "🐨", k: "koala" }, { e: "🐯", k: "tiger" },
	{ e: "🎵", k: "music note" }, { e: "🎶", k: "music notes song" }, { e: "🎸", k: "guitar rock" },
	{ e: "🎹", k: "piano keys" }, { e: "🎺", k: "trumpet" }, { e: "🎻", k: "violin" },
	{ e: "🥁", k: "drum" }, { e: "🎤", k: "mic sing" }, { e: "🎧", k: "headphones audio" }, { e: "🎨", k: "art paint draw" },
];

function formatDur(secs) {
	if (!secs || !Number.isFinite(secs)) return "0:00";
	const m = Math.floor(secs / 60);
	const s = Math.floor(secs % 60);
	return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function ChatComposer({
	channelId,
	dmUserId,
	groupDmId = null,
	targetLabel,
	postMode,
	slowmodeSeconds = 0,
	locked = false,
	myRole,
	members = [],
	roles = [],
	replyTo,
	onReplyCancel,
	editingMsg,
	onEditCancel,
	quoteInsert = null,
	onSent,
	typingRef,
}) {
	const roomKey = groupDmId ? `grp:${groupDmId}` : dmUserId ? `dm:${dmUserId}` : channelId ? `ch:${channelId}` : "";
	const [text, setText] = useState("");
	const [filesByRoom, setFilesByRoom] = useState({});
	const pendingFiles = filesByRoom[roomKey] || [];
	const setPendingFiles = useCallback((update) => {
		setFilesByRoom((rooms) => {
			const previous = rooms[roomKey] || [];
			return { ...rooms, [roomKey]: typeof update === "function" ? update(previous) : update };
		});
	}, [roomKey]);
	const [recording, setRecording] = useState(null);
	const [recSeconds, setRecSeconds] = useState(0);
	const [showEmoji, setShowEmoji] = useState(false);
	const [emojiTab, setEmojiTab] = useState("standard"); // "standard" | "custom" | "gifs"
	const [gifCategory, setGifCategory] = useState("trending");
	const [gifsList, setGifsList] = useState([]);
	const [gifsLoading, setGifsLoading] = useState(false);
	const [emojiSearch, setEmojiSearch] = useState("");
	const [customEmojis, setCustomEmojis] = useState([]);
	const [showPoll, setShowPoll] = useState(false);
	const [pollQuestion, setPollQuestion] = useState("");
	const [pollOptions, setPollOptions] = useState(["", ""]);
	const [showSchedule, setShowSchedule] = useState(false);
	const [scheduleAt, setScheduleAt] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [cooldownLeft, setCooldownLeft] = useState(0);
	const [slashIndex, setSlashIndex] = useState(0);

	const [mentionIndex, setMentionIndex] = useState(0);
	const [dragOver, setDragOver] = useState(false);
	const [dismissedSuggestion, setDismissedSuggestion] = useState(null);
	const textareaRef = useRef(null);
	const fileInputRef = useRef(null);
	const recorderRef = useRef(null);
	const streamRef = useRef(null);
	const recStartRef = useRef(0);
	const recTimerRef = useRef(null);
	const recBlobRef = useRef(null);
	const recMimeRef = useRef("audio/webm");
	const emojiRef = useRef(null);
	const draftsRef = useRef({});
	const cooldownMapRef = useRef({});
	const prevRoomRef = useRef(null);
	const activeRoomRef = useRef(roomKey);
	const wasEditingRef = useRef(false);

	useLayoutEffect(() => {
		activeRoomRef.current = roomKey;
		if (prevRoomRef.current && prevRoomRef.current !== roomKey && !wasEditingRef.current) {
			draftsRef.current[prevRoomRef.current] = text;
		}
		if (prevRoomRef.current !== roomKey) {
			prevRoomRef.current = roomKey;
			if (!editingMsg) setText(draftsRef.current[roomKey] || "");
			setShowPoll(false);
			setPollQuestion("");
			setPollOptions(["", ""]);
			setShowSchedule(false);
			setShowEmoji(false);
			setError("");
			setNotice("");
			setDismissedSuggestion(null);
		}
	}, [roomKey]);

	const loadCustomEmojis = useCallback(() => {
		api("GET", `${BASE}/emojis`)
			.then((data) => {
				const list = Array.isArray(data) ? data : (data?.emojis || []);
				setCustomEmojis(list.filter((item) => item && item.name));
			})
			.catch(() => {});
	}, []);

	useEffect(() => {
		loadCustomEmojis();
	}, [loadCustomEmojis]);

	useEffect(() => {
		if (showEmoji) loadCustomEmojis();
	}, [showEmoji, loadCustomEmojis]);

	useLayoutEffect(() => {
		if (editingMsg) {
			if (!wasEditingRef.current && roomKey) draftsRef.current[roomKey] = text;
			wasEditingRef.current = true;
			setText(editingMsg.text || "");
			setTimeout(() => textareaRef.current?.focus(), 0);
		} else if (wasEditingRef.current) {
			wasEditingRef.current = false;
			setText(draftsRef.current[roomKey] || "");
		}
	}, [editingMsg, roomKey]);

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

	const isModOrAdmin = myRole === "owner" || myRole === "admin" || myRole === "moderator" || myRole === "mod";
	const canPost = postMode !== "admins" || myRole === "owner" || myRole === "admin";
	const isLockedForMe = Boolean(locked && !dmUserId && !groupDmId && !isModOrAdmin);

	useEffect(() => {
		if (!channelId || dmUserId || groupDmId || isModOrAdmin || slowmodeSeconds <= 0) {
			setCooldownLeft(0);
			return;
		}
		const until = cooldownMapRef.current[channelId] || 0;
		const rem = Math.max(0, Math.ceil((until - Date.now()) / 1000));
		setCooldownLeft(rem);
		if (rem <= 0) return;
		const t = setInterval(() => {
			const left = Math.max(0, Math.ceil(((cooldownMapRef.current[channelId] || 0) - Date.now()) / 1000));
			setCooldownLeft(left);
			if (left <= 0) clearInterval(t);
		}, 500);
		return () => clearInterval(t);
	}, [channelId, dmUserId, groupDmId, isModOrAdmin, slowmodeSeconds]);

	useEffect(() => {
		if (!quoteInsert?.id || !quoteInsert?.text) return;
		setText((prev) => (prev ? `${prev.trimEnd()}\n${quoteInsert.text}` : quoteInsert.text));
		setTimeout(() => textareaRef.current?.focus(), 0);
	}, [quoteInsert?.id]);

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

	// Discord-style @ mention autocomplete candidates
	const mentionMatch = !editingMsg ? text.match(/(?:^|\s)@([a-z0-9_.\-]*)$/i) : null;
	const mentionQuery = mentionMatch && dismissedSuggestion !== text ? mentionMatch[1].toLowerCase() : null;
	const mentionOptions = mentionQuery === null ? [] : [
		...(isModOrAdmin && !dmUserId ? [
			{ key: "everyone", insert: "@everyone ", label: "@everyone", desc: "Notify all members in this server", color: "#faa61a", kind: "special" },
			{ key: "here", insert: "@here ", label: "@here", desc: "Notify all online members in this channel", color: "#faa61a", kind: "special" },
		] : []),
		{ key: "time", insert: `${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} `, label: "@time", desc: "Insert current local time", color: "#949ba4", kind: "special" },
		...(Array.isArray(roles) ? roles : []).map((r) => ({
			key: `role-${r.id}`,
			insert: `@${r.name} `,
			label: `@${r.name}`,
			desc: "Notify users with this role",
			color: r.color || "#8ab4f8",
			kind: "role",
		})),
		...(Array.isArray(members) ? members : []).map((m) => ({
			key: `user-${m.id}`,
			insert: `@${m.name} `,
			label: m.displayName || m.name,
			desc: `@${m.name}`,
			online: !!m.online,
			kind: "member",
		})),
	].filter((opt) => !mentionQuery || opt.label.toLowerCase().includes(mentionQuery) || (opt.desc && opt.desc.toLowerCase().includes(mentionQuery))).slice(0, 10);

	const applyMention = (opt) => {
		if (!opt) return;
		setText((prev) => prev.replace(/(^|\s)@[a-z0-9_.\-]*$/i, `$1${opt.insert}`));
		setMentionIndex(0);
		setTimeout(() => textareaRef.current?.focus(), 0);
	};

	// Slash command autocomplete when typing "/" at start
	const slashMatch = !editingMsg && dismissedSuggestion !== text && text.startsWith("/") && !text.includes(" ") ? text.toLowerCase() : null;
	const slashOptions = slashMatch !== null
		? SLASH_COMMANDS.filter((c) => c.cmd.startsWith(slashMatch))
		: [];

	useEffect(() => {
		setSlashIndex(0);
	}, [slashMatch]);

	const applySlash = (opt) => {
		if (!opt) return;
		if (opt.cmd === "/poll" && text.trim() === "/poll") {
			setShowPoll(true);
			setText("");
			return;
		}
		setText(opt.insert);
		setTimeout(() => textareaRef.current?.focus(), 0);
	};

	const handleKeyDown = (e) => {
		if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
		if (slashOptions.length > 0) {
			if (e.key === "ArrowDown") {
				e.preventDefault();
				setSlashIndex((i) => (i + 1) % slashOptions.length);
				return;
			}
			if (e.key === "ArrowUp") {
				e.preventDefault();
				setSlashIndex((i) => (i - 1 + slashOptions.length) % slashOptions.length);
				return;
			}
			if ((e.key === "Tab" || (e.key === "Enter" && text.trim() !== "/flip" && text.trim() !== "/roll")) && !e.shiftKey) {
				if (e.key === "Tab" || !SLASH_COMMANDS.some((c) => c.cmd === text.trim().toLowerCase())) {
					e.preventDefault();
					applySlash(slashOptions[slashIndex] || slashOptions[0]);
					return;
				}
			}
			if (e.key === "Escape") {
				e.preventDefault();
				setDismissedSuggestion(text);
				return;
			}
		}
		if (mentionOptions.length > 0) {
			if (e.key === "ArrowDown") {
				e.preventDefault();
				setMentionIndex((i) => (i + 1) % mentionOptions.length);
				return;
			}
			if (e.key === "ArrowUp") {
				e.preventDefault();
				setMentionIndex((i) => (i - 1 + mentionOptions.length) % mentionOptions.length);
				return;
			}
			if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
				e.preventDefault();
				applyMention(mentionOptions[mentionIndex] || mentionOptions[0]);
				return;
			}
			if (e.key === "Escape") {
				e.preventDefault();
				setDismissedSuggestion(text);
				return;
			}
		}
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
			const k = e.key?.toLowerCase();
			if (k === "b") {
				e.preventDefault();
				insertFormatting("**", "**");
				return;
			}
			if (k === "i") {
				e.preventDefault();
				insertFormatting("*", "*");
				return;
			}
		}
		if (e.key === "Escape" && editingMsg) {
			e.preventDefault();
			onEditCancel?.();
			return;
		}
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
			return;
		}
		if (typingRef?.current) {
			typingRef.current.send();
		}
	};

	async function uploadFile(file) {
		let contentType = file.type || "application/octet-stream";
		if (contentType.includes(";")) contentType = contentType.split(";")[0].trim();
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

	const enqueueFiles = async (fileList) => {
		const files = Array.from(fileList || []);
		if (!files.length) return;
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

	const handleFileChange = async (e) => {
		const files = Array.from(e.target.files || []);
		e.target.value = "";
		await enqueueFiles(files);
	};

	const removePending = (key) => {
		setPendingFiles((prev) => prev.filter((p) => p.key !== key));
	};

	const releaseStream = useCallback(() => {
		if (streamRef.current) {
			streamRef.current.getTracks().forEach((t) => {
				try { t.stop(); } catch {}
			});
			streamRef.current = null;
		}
	}, []);

	const stopRecording = useCallback(() => {
		if (recTimerRef.current) {
			clearInterval(recTimerRef.current);
			recTimerRef.current = null;
		}
		if (recorderRef.current && recorderRef.current.state !== "inactive") {
			try { recorderRef.current.stop(); } catch {}
		} else {
			releaseStream();
		}
		setRecording(null);
	}, [releaseStream]);

	const cancelRecording = useCallback(() => {
		if (recTimerRef.current) {
			clearInterval(recTimerRef.current);
			recTimerRef.current = null;
		}
		if (recorderRef.current) {
			recorderRef.current.onstop = null;
			if (recorderRef.current.state !== "inactive") {
				try { recorderRef.current.stop(); } catch {}
			}
			recorderRef.current = null;
		}
		releaseStream();
		setRecording(null);
		setRecSeconds(0);
	}, [releaseStream]);

	const startRecording = async () => {
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			streamRef.current = stream;
			const mimeType =
				MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" :
				MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" :
				MediaRecorder.isTypeSupported("audio/ogg;codecs=opus") ? "audio/ogg;codecs=opus" :
				"audio/webm";
			recMimeRef.current = mimeType;

			const recorder = new MediaRecorder(stream, { mimeType });
			recorderRef.current = recorder;
			recBlobRef.current = [];
			recStartRef.current = Date.now();

			recorder.ondataavailable = (e) => {
				if (e.data.size > 0) recBlobRef.current.push(e.data);
			};

			recorder.onstop = async () => {
				releaseStream();
				const elapsedSec = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
				const rawMime = recMimeRef.current;
				const cleanMime = rawMime.includes(";") ? rawMime.split(";")[0].trim() : rawMime;
				const ext = cleanMime === "audio/ogg" ? "ogg" : cleanMime === "audio/mp4" ? "m4a" : "webm";
				const blob = new Blob(recBlobRef.current, { type: cleanMime });
				const voiceFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: cleanMime });
				voiceFile._voiceDuration = elapsedSec;

				const entry = { key: Math.random(), file: voiceFile, name: voiceFile.name, uploading: true, fileId: null, error: null, _voiceDuration: elapsedSec };
				setPendingFiles((prev) => [...prev, entry]);
				try {
					const uploaded = await uploadFile(voiceFile);
					setPendingFiles((prev) =>
						prev.map((p) => p.key === entry.key ? { ...p, uploading: false, fileId: uploaded.id, _voiceDuration: elapsedSec } : p)
					);
				} catch (err) {
					setPendingFiles((prev) =>
						prev.map((p) => p.key === entry.key ? { ...p, uploading: false, error: "Voice upload failed: " + err.message } : p)
					);
				}
			};

			recorder.start(500);
			setRecording({ seconds: 0 });
			setRecSeconds(0);

			recTimerRef.current = setInterval(() => {
				const elapsed = Math.floor((Date.now() - recStartRef.current) / 1000);
				setRecSeconds(elapsed);
				if (elapsed >= VOICE_MAX_SECONDS) {
					stopRecording();
				}
			}, 500);
		} catch (err) {
			releaseStream();
			setError("Microphone access denied: " + err.message);
		}
	};

	useEffect(() => {
		return () => { cancelRecording(); };
	}, [cancelRecording]);

	const anyUploading = pendingFiles.some((p) => p.uploading);
	const cleanPollOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
	const validPoll = showPoll && !editingMsg && pollQuestion.trim().length > 0 && cleanPollOptions.length >= 2;

	const targetEndpoint = groupDmId
		? `${BASE}/dms/${groupDmId}/messages`
		: dmUserId
		? `${BASE}/dms/${dmUserId}/messages`
		: `${BASE}/channels/${channelId}/messages`;

	const startSlowmodeCooldown = () => {
		if (!channelId || dmUserId || groupDmId || isModOrAdmin || slowmodeSeconds <= 0) return;
		cooldownMapRef.current[channelId] = Date.now() + slowmodeSeconds * 1000;
		setCooldownLeft(slowmodeSeconds);
		const t = setInterval(() => {
			const left = Math.max(0, Math.ceil(((cooldownMapRef.current[channelId] || 0) - Date.now()) / 1000));
			setCooldownLeft(left);
			if (left <= 0) clearInterval(t);
		}, 500);
	};

	const handleSend = async () => {
		if (sending || anyUploading || isLockedForMe) return;
		if (!editingMsg && cooldownLeft > 0 && !isModOrAdmin) {
			setError(`Slow mode active — please wait ${cooldownLeft}s.`);
			return;
		}
		const trimmed = text.trim();
		const readyFiles = pendingFiles.filter((p) => !p.uploading && !p.error && p.fileId);

		if (showPoll && !editingMsg && !validPoll) {
			setError("Poll needs a question and at least 2 options.");
			return;
		}
		if (!trimmed && readyFiles.length === 0 && !validPoll) return;
		if (trimmed.length > 2000) {
			setError("Message is too long (max 2000 characters).");
			return;
		}

		setSending(true);
		setError("");
		setNotice("");

		try {
			if (editingMsg) {
				await api("PUT", `${BASE}/messages/${editingMsg.id}`, { text: trimmed });
				if (activeRoomRef.current === roomKey) {
					onEditCancel?.();
					onSent?.();
				}
			} else {
				const remindMatch = trimmed.match(/^\/remind\s+(\d+(?:\.\d+)?)\s+(.+)$/is);
				if (remindMatch && readyFiles.length === 0 && !validPoll) {
					const mins = parseFloat(remindMatch[1]);
					const remindText = remindMatch[2].trim();
					if (!Number.isFinite(mins) || mins <= 0 || !remindText) {
						setError("Usage: /remind <minutes> <text>");
						return;
					}
					await api("POST", `${BASE}/scheduled`, {
						...(channelId ? { channelId } : {}),
						...(dmUserId ? { dmUserId } : {}),
						text: remindText,
						sendAt: Date.now() + Math.round(mins * 60000),
						type: "reminder",
					});
					if (activeRoomRef.current === roomKey) setText((current) => current === text ? "" : current);
					if (roomKey && draftsRef.current[roomKey] === text) draftsRef.current[roomKey] = "";
					if (activeRoomRef.current === roomKey) {
						setNotice(`Reminder set for ${mins} minute${mins === 1 ? "" : "s"}!`);
						setTimeout(() => setNotice(""), 3000);
					}
					return;
				}

				let outgoingText = trimmed;
				let outgoingPoll = validPoll ? { question: pollQuestion.trim(), options: cleanPollOptions } : null;

				if (readyFiles.length === 0 && !validPoll && trimmed.startsWith("/")) {
					const lower = trimmed.toLowerCase();
					if (lower === "/flip") {
						const side = Math.random() < 0.5 ? "Heads" : "Tails";
						outgoingText = `🪙 **Coin Flip:** **${side}**!`;
					} else if (lower === "/roll" || lower.startsWith("/roll ")) {
						const arg = trimmed.slice(5).trim() || "1d6";
						const m = arg.match(/^(\d{1,2})d(\d{1,4})$/i);
						const count = m ? Math.min(20, Math.max(1, parseInt(m[1], 10))) : 1;
						const sides = m ? Math.min(1000, Math.max(2, parseInt(m[2], 10))) : 6;
						const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
						const total = rolls.reduce((a, b) => a + b, 0);
						outgoingText = `🎲 **Dice Roll** (\`${count}d${sides}\`): **${rolls.join(", ")}**${count > 1 ? ` — Total: **${total}**` : ""}`;
					} else if (lower === "/8ball" || lower.startsWith("/8ball ")) {
						const q = trimmed.slice(6).trim();
						if (!q) {
							setError("Usage: /8ball <your question>");
							return;
						}
						const ans = EIGHT_BALL_ANSWERS[Math.floor(Math.random() * EIGHT_BALL_ANSWERS.length)];
						outgoingText = `🎱 **Magic 8-Ball**\n> ${q}\n**${ans}**`;
					} else if (lower === "/calc" || lower.startsWith("/calc ")) {
						const expr = trimmed.slice(5).trim();
						if (!expr) {
							setError("Usage: /calc <expression> (e.g. /calc (12+8)*3)");
							return;
						}
						const resVal = safeEvalMath(expr);
						outgoingText = `🧮 **Calculator:** \`${expr}\` = **${resVal}**`;
					} else if (lower === "/poll") {
						setShowPoll(true);
						setText("");
						return;
					} else if (lower.startsWith("/poll ")) {
						const parts = trimmed.slice(6).split("|").map((s) => s.trim()).filter(Boolean);
						if (parts.length < 3) {
							setError("Usage: /poll Question | Option 1 | Option 2");
							return;
						}
						outgoingText = "";
						outgoingPoll = { question: parts[0], options: parts.slice(1, 6) };
					}
				}

				const body = {
					text: outgoingText,
					...(replyTo ? { replyTo: replyTo.id } : {}),
					...(readyFiles.length ? { attachments: readyFiles.map((f) => f.fileId) } : {}),
					...(outgoingPoll ? { poll: outgoingPoll } : {}),
				};
				await api("POST", targetEndpoint, body);
				startSlowmodeCooldown();
				if (activeRoomRef.current === roomKey) setText((current) => current === text ? "" : current);
				if (roomKey && draftsRef.current[roomKey] === text) draftsRef.current[roomKey] = "";
				const sentIds = new Set(readyFiles.map((f) => f.fileId));
				setPendingFiles((prev) => prev.filter((p) => !sentIds.has(p.fileId)));
				if (activeRoomRef.current === roomKey) {
					setShowPoll(false);
					setPollQuestion("");
					setPollOptions(["", ""]);
					onReplyCancel?.();
					onSent?.();
				}
			}
		} catch (e) {
			if (activeRoomRef.current === roomKey) setError(e.message);
		} finally {
			setSending(false);
			if (activeRoomRef.current === roomKey) setTimeout(() => textareaRef.current?.focus(), 0);
		}
	};

	const handleScheduleSend = async () => {
		if (sending) return;
		const trimmed = text.trim();
		if (!trimmed) {
			setError("Enter a message to schedule.");
			return;
		}
		if (!scheduleAt) {
			setError("Pick a date and time to schedule.");
			return;
		}
		const ts = new Date(scheduleAt).getTime();
		if (!Number.isFinite(ts) || ts <= Date.now()) {
			setError("Scheduled time must be in the future.");
			return;
		}
		setSending(true);
		setError("");
		setNotice("");
		try {
			await api("POST", `${BASE}/scheduled`, {
				...(channelId ? { channelId } : {}),
				...(dmUserId ? { dmUserId } : {}),
				text: trimmed,
				sendAt: ts,
			});
			if (roomKey && draftsRef.current[roomKey] === text) draftsRef.current[roomKey] = "";
			if (activeRoomRef.current === roomKey) {
				setText((current) => current === text ? "" : current);
				setShowSchedule(false);
				setScheduleAt("");
				setNotice(`Message scheduled for ${new Date(ts).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`);
				setTimeout(() => setNotice(""), 3500);
			}
		} catch (e) {
			if (activeRoomRef.current === roomKey) setError(e.message);
		} finally {
			setSending(false);
		}
	};

	const sendSticker = async (item) => {
		if (editingMsg) {
			setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}:${item.name}:`);
			setShowEmoji(false);
			textareaRef.current?.focus();
			return;
		}
		if (sending || isLockedForMe) return;
		if (cooldownLeft > 0 && !isModOrAdmin) {
			setError(`Slow mode active — please wait ${cooldownLeft}s.`);
			return;
		}
		setSending(true);
		setError("");
		try {
			await api("POST", targetEndpoint, { text: `:${item.name}:` });
			startSlowmodeCooldown();
			setShowEmoji(false);
			onSent?.();
		} catch (e) {
			setError(e.message);
		} finally {
			setSending(false);
		}
	};

	useEffect(() => {
		if (!showEmoji || emojiTab !== "gifs") return undefined;
		let live = true;
		setGifsLoading(true);
		const timer = setTimeout(() => {
			const q = emojiSearch.trim();
			const params = new URLSearchParams();
			if (q) params.set("q", q);
			if (gifCategory) params.set("category", gifCategory);
			api("GET", `${BASE}/gifs?${params.toString()}`)
				.then((d) => {
					if (live) setGifsList(Array.isArray(d?.gifs) ? d.gifs : []);
				})
				.catch(() => {
					if (live) setGifsList([]);
				})
				.finally(() => {
					if (live) setGifsLoading(false);
				});
		}, 250);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [showEmoji, emojiTab, emojiSearch, gifCategory]);

	const sendReactionGif = async (gif) => {
		if (sending || isLockedForMe) return;
		if (cooldownLeft > 0 && !isModOrAdmin) {
			setError(`Slow mode active — please wait ${cooldownLeft}s.`);
			return;
		}
		setSending(true);
		setError("");
		try {
			const bodyText = gif.url ? `[gif:${gif.url}]` : `${gif.emoji} **${gif.title}**`;
			await api("POST", targetEndpoint, {
				text: bodyText,
			});
			startSlowmodeCooldown();
			setShowEmoji(false);
			onSent?.();
		} catch (e) {
			setError(e.message);
		} finally {
			setSending(false);
		}
	};

	const qEmoji = emojiSearch.trim().toLowerCase();
	const filteredEmoji = qEmoji
		? EMOJI_PICKER_LIST.filter((item) => item.e.includes(qEmoji) || item.k.includes(qEmoji))
		: EMOJI_PICKER_LIST;
	const filteredCustom = qEmoji
		? customEmojis.filter((item) => item.name.toLowerCase().includes(qEmoji))
		: customEmojis;
	const filteredGifs = REACTION_GIFS.filter((g) => {
		if (gifCategory !== "all" && g.tag !== gifCategory) return false;
		if (!qEmoji) return true;
		return g.title.toLowerCase().includes(qEmoji) || g.tags.includes(qEmoji);
	});

	if (!canPost || isLockedForMe) {
		return (
			<div className="c2-composer">
				<div className="c2-locked-banner">
					<span>🔒</span>
					<span>
						{isLockedForMe
							? "Channel is locked — only moderators and admins can send messages."
							: "Only admins can post in this channel."}
					</span>
				</div>
			</div>
		);
	}

	return (
		<div className="c2-composer">
			{error && <div role="alert" className="c2-banner error" style={{ marginBottom: 4 }}>{error}</div>}
			{notice && <div role="status" className="c2-banner info" style={{ marginBottom: 4 }}>{notice}</div>}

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
					Editing message (Esc to cancel)
					<button className="c2-composer-reply-close" onClick={onEditCancel} title="Cancel edit">
						<Icon name="close" size={14} />
					</button>
				</div>
			)}

			<div className="c2-composer-toolbar">
				<button className="c2-toolbar-btn" title="Bold (Ctrl+B)" onClick={() => insertFormatting("**","**")}>
					<strong>B</strong>
				</button>
				<button className="c2-toolbar-btn" title="Italic (Ctrl+I)" onClick={() => insertFormatting("*","*")}>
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
				{!editingMsg && (
					<>
						<button
							type="button"
							className={`c2-toolbar-btn c2-poll-toggle-btn${showPoll ? " active" : ""}`}
							title="Create Poll"
							onClick={() => setShowPoll((v) => !v)}
						>
							<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
								<path d="M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z"/>
							</svg>
							<span>Poll</span>
						</button>
						<button
							type="button"
							className={`c2-toolbar-btn c2-poll-toggle-btn${showSchedule ? " active" : ""}`}
							title="Schedule message (or type /remind <minutes> <text>)"
							onClick={() => setShowSchedule((v) => !v)}
						>
							<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
								<path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>
							</svg>
							<span>Schedule</span>
						</button>
					</>
				)}
				{(slowmodeSeconds > 0 || cooldownLeft > 0) && !dmUserId && !groupDmId && (
					<span
						className={`c2-slowmode-indicator${cooldownLeft > 0 ? " cooling" : ""}`}
						style={{
							marginLeft: "auto",
							fontSize: "11px",
							color: cooldownLeft > 0 ? "#faa61a" : "#949ba4",
							fontWeight: cooldownLeft > 0 ? 700 : 400,
							display: "inline-flex",
							alignItems: "center",
							gap: 4,
							padding: "0 6px",
						}}
						title={`Slowmode is active: 1 message every ${slowmodeSeconds}s`}
					>
						{cooldownLeft > 0 ? `⏳ Slow mode: wait ${cooldownLeft}s` : `⏱ Slowmode: ${slowmodeSeconds}s`}
					</span>
				)}
			</div>

			{showSchedule && !editingMsg && (
				<div className="c2-schedule-bar">
					<span className="c2-schedule-label">Send at:</span>
					<input
						type="datetime-local"
						className="c2-form-input c2-schedule-input"
						value={scheduleAt}
						onChange={(e) => setScheduleAt(e.target.value)}
					/>
					<button
						type="button"
						className="c2-btn-primary"
						style={{ padding: "5px 12px", fontSize: 12 }}
						onClick={handleScheduleSend}
						disabled={sending || !text.trim() || !scheduleAt}
					>
						Schedule
					</button>
					<button
						type="button"
						className="c2-btn-secondary"
						style={{ padding: "5px 10px", fontSize: 12 }}
						onClick={() => setShowSchedule(false)}
					>
						Cancel
					</button>
				</div>
			)}

			{showPoll && !editingMsg && (
				<div className="c2-poll-creator">
					<div className="c2-poll-creator-head">
						<span>Create a Poll</span>
						<button
							type="button"
							className="c2-composer-reply-close"
							onClick={() => {
								setShowPoll(false);
								setPollQuestion("");
								setPollOptions(["", ""]);
							}}
							title="Close poll creator"
						>
							<Icon name="close" size={14} />
						</button>
					</div>
					<input
						className="c2-form-input c2-poll-question-input"
						placeholder="Ask a question…"
						value={pollQuestion}
						onChange={(e) => setPollQuestion(e.target.value)}
						maxLength={200}
					/>
					<div className="c2-poll-options-edit">
						{pollOptions.map((opt, idx) => (
							<div key={idx} className="c2-poll-option-row">
								<input
									className="c2-form-input"
									placeholder={`Option ${idx + 1}`}
									value={opt}
									onChange={(e) => {
										const val = e.target.value;
										setPollOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
									}}
									maxLength={100}
								/>
								{pollOptions.length > 2 && (
									<button
										type="button"
										className="c2-poll-opt-remove"
										title="Remove option"
										onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
									>
										<Icon name="close" size={14} />
									</button>
								)}
							</div>
						))}
					</div>
					{pollOptions.length < 5 && (
						<button
							type="button"
							className="c2-poll-add-opt"
							onClick={() => setPollOptions((prev) => [...prev, ""])}
						>
							+ Add Option
						</button>
					)}
				</div>
			)}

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
				<div
					className={`c2-composer-box${replyTo || editingMsg ? " has-reply" : ""}`}
					style={{
						position: "relative",
						outline: dragOver ? "2px dashed #5865f2" : undefined,
						outlineOffset: dragOver ? "-2px" : undefined,
					}}
					onDragOver={(e) => {
						if (e.dataTransfer?.types?.includes("Files")) {
							e.preventDefault();
							setDragOver(true);
						}
					}}
					onDragLeave={() => setDragOver(false)}
					onDrop={(e) => {
						setDragOver(false);
						if (e.dataTransfer?.files?.length) {
							e.preventDefault();
							enqueueFiles(e.dataTransfer.files);
						}
					}}
				>
					{slashOptions.length > 0 && (
						<div className="c2-mention-popup" role="listbox" aria-label="Slash commands">
							<div className="c2-mention-popup-hdr">Bot &amp; Slash Commands</div>
							{slashOptions.map((opt, idx) => (
								<button
									key={opt.cmd}
									type="button"
									className={`c2-mention-item${idx === slashIndex ? " active" : ""}`}
									role="option"
									aria-selected={idx === slashIndex}
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => applySlash(opt)}
								>
									<span className="c2-mention-label" style={{ color: "#8ab4f8", fontFamily: "monospace" }}>
										{opt.usage}
									</span>
									<span className="c2-mention-desc">{opt.desc}</span>
								</button>
							))}
						</div>
					)}
					{mentionOptions.length > 0 && (
						<div className="c2-mention-popup" role="listbox" aria-label="Mention suggestions">
							<div className="c2-mention-popup-hdr">Members, Roles &amp; Mentions</div>
							{mentionOptions.map((opt, idx) => (
								<button
									key={opt.key}
									type="button"
									className={`c2-mention-item${idx === mentionIndex ? " active" : ""}`}
									role="option"
									aria-selected={idx === mentionIndex}
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => applyMention(opt)}
								>
									<span className="c2-mention-label" style={opt.color ? { color: opt.color } : undefined}>
										{opt.kind === "member" && (
											<span className={`c2-online-dot${opt.online ? "" : " offline"}`} style={{ display: "inline-block", marginRight: 6 }} />
										)}
										{opt.label}
									</span>
									<span className="c2-mention-desc">{opt.desc}</span>
								</button>
							))}
						</div>
					)}
					<button
						className="c2-composer-action"
						title="Attach file"
						onClick={() => fileInputRef.current?.click()}
						style={{ padding: "8px 6px" }}
					>
						<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
							<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4v2z"/>
						</svg>
					</button>

					<textarea
						ref={textareaRef}
						className="c2-composer-textarea"
						aria-label={`Message ${targetLabel || "conversation"}`}
						maxLength={2000}
						onPaste={(e) => {
							const files = Array.from(e.clipboardData?.files || []);
							if (!files.length || editingMsg) return;
							e.preventDefault();
							handleFileChange({ target: { files, value: "" } });
						}}
						placeholder={editingMsg ? "Edit message…" : `Message ${targetLabel || (dmUserId ? "DM" : "#channel")}…`}
						value={text}
						onChange={(e) => {
							setText(e.target.value);
							setDismissedSuggestion(null);
							e.target.style.height = "auto";
							e.target.style.height = Math.min(e.target.scrollHeight, 200) + "px";
						}}
						onKeyDown={handleKeyDown}
						rows={1}
					/>

					{showEmoji && (
						<div className="c2-emoji-picker" ref={emojiRef}>
							<div className="c2-emoji-tabs">
								<button
									type="button"
									className={`c2-emoji-tab${emojiTab === "standard" ? " active" : ""}`}
									onClick={() => setEmojiTab("standard")}
								>
									Emoji
								</button>
								<button
									type="button"
									className={`c2-emoji-tab${emojiTab === "custom" ? " active" : ""}`}
									onClick={() => setEmojiTab("custom")}
								>
									Stickers ({customEmojis.length})
								</button>
								<button
									type="button"
									className={`c2-emoji-tab${emojiTab === "gifs" ? " active" : ""}`}
									onClick={() => setEmojiTab("gifs")}
								>
									Reactions / GIFs
								</button>
							</div>
							<input
								className="c2-emoji-search"
								placeholder={
									emojiTab === "gifs"
										? "Search Klipy GIFs (e.g. hype, gg, cat)…"
										: emojiTab === "custom"
										? "Search custom emojis & stickers…"
										: "Search emoji (e.g. fire, smile)…"
								}
								value={emojiSearch}
								onChange={(e) => setEmojiSearch(e.target.value)}
								autoFocus
							/>
							{emojiTab === "standard" ? (
								<div className="c2-emoji-grid">
									{filteredEmoji.map((item, i) => (
										<button
											key={i}
											className="c2-emoji-btn"
											title={item.k}
											onClick={() => {
												setText((t) => t + item.e);
												setShowEmoji(false);
												textareaRef.current?.focus();
											}}
										>
											{item.e}
										</button>
									))}
								</div>
							) : emojiTab === "gifs" ? (
								<div>
									<div className="c2-gif-cats">
										{["trending", "hype", "laugh", "gg", "love", "shocked", "sad", "dance"].map((cat) => (
											<button
												key={cat}
												type="button"
												className={`c2-gif-cat-pill${gifCategory === cat ? " active" : ""}`}
												onClick={() => setGifCategory(cat)}
											>
												{cat.toUpperCase()}
											</button>
										))}
									</div>
									<div className="c2-gif-real-grid">
										{gifsLoading && (
											<div className="c2-emoji-empty">Searching GIFs…</div>
										)}
										{!gifsLoading && gifsList.length === 0 && filteredGifs.map((gif) => (
											<button
												key={gif.id}
												type="button"
												className={`c2-gif-card anim-${gif.anim}`}
												style={{ background: gif.bg }}
												onClick={() => sendReactionGif(gif)}
												title={`Send ${gif.title}`}
											>
												<span className="c2-gif-card-emoji">{gif.emoji}</span>
												<span className="c2-gif-card-title">{gif.title}</span>
											</button>
										))}
										{!gifsLoading && gifsList.map((gif) => (
											<button
												key={gif.id}
												type="button"
												className="c2-gif-real-item"
												onClick={() => sendReactionGif(gif)}
												title={gif.title}
											>
												<img src={gif.previewUrl || gif.url} alt={gif.title} loading="lazy" />
											</button>
										))}
									</div>
								</div>
							) : (
								<div className="c2-custom-emoji-grid">
									{filteredCustom.length === 0 && (
										<div className="c2-emoji-empty">No custom emojis or stickers yet.</div>
									)}
									{filteredCustom.map((item) => {
										const url = item.url || (item.fileId ? `${BASE}/files/${item.fileId}` : "");
										const isSticker = item.kind === "sticker" || item.isSticker;
										return (
											<button
												key={item.id || item.name}
												type="button"
												className={`c2-custom-emoji-btn${isSticker ? " sticker" : ""}`}
												title={isSticker ? `Send sticker :${item.name}:` : `Insert :${item.name}:`}
												onClick={() => {
													if (isSticker) {
														sendSticker(item);
													} else {
														setText((t) => `${t}:${item.name}:`);
														setShowEmoji(false);
														textareaRef.current?.focus();
													}
												}}
											>
												<img src={url} alt={item.name} />
												<span>:{item.name}:</span>
											</button>
										);
									})}
								</div>
							)}
						</div>
					)}

					<button
						type="button"
						className="c2-composer-action c2-composer-gif-btn"
						title="GIFs"
						onClick={() => {
							if (showEmoji && emojiTab === "gifs") {
								setShowEmoji(false);
							} else {
								setEmojiTab("gifs");
								setShowEmoji(true);
							}
						}}
					>
						GIF
					</button>

					<button className="c2-composer-action" title="Emoji" onClick={() => setShowEmoji((v) => !v)}>
						<Icon name="emoji" size={18} />
					</button>

					<button className="c2-composer-action" title="Voice message" onClick={startRecording}>
						<Icon name="mic" size={18} />
					</button>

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
						disabled={sending || anyUploading || (!editingMsg && cooldownLeft > 0 && !isModOrAdmin) || (!text.trim() && pendingFiles.filter((p) => !p.uploading && !p.error && p.fileId).length === 0 && !validPoll)}
						title={cooldownLeft > 0 && !isModOrAdmin ? `Slow mode: ${cooldownLeft}s` : anyUploading ? "Uploading…" : "Send (Enter)"}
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
