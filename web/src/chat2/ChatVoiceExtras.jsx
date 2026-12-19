import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { chatRealtime } from "./ChatRealtime.js";
import { Icon } from "../components/Icons.jsx";

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name || "")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function formatSecs(secs) {
	const s = Math.max(0, Math.floor(Number(secs) || 0));
	const m = Math.floor(s / 60);
	const rem = s % 60;
	return `${m}:${String(rem).padStart(2, "0")}`;
}

export function extractYouTubeId(url) {
	if (!url) return null;
	try {
		const u = new URL(url.trim());
		if (u.hostname.includes("youtu.be")) {
			const id = u.pathname.replace(/^\/+/, "").split("/")[0];
			return id || null;
		}
		if (u.hostname.includes("youtube.com") || u.hostname.includes("youtube-nocookie.com")) {
			if (u.searchParams.get("v")) return u.searchParams.get("v");
			const parts = u.pathname.split("/").filter(Boolean);
			if (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") {
				return parts[1] || null;
			}
		}
	} catch {}
	return null;
}

// ============================================================================
// WebAudio Soundboard Synthesizer (8 offline effects)
// ============================================================================
export const SOUNDBOARD_EFFECTS = [
	{ id: "airhorn", label: "Airhorn", emoji: "📣" },
	{ id: "rimshot", label: "Rimshot", emoji: "🥁" },
	{ id: "ding", label: "Ding", emoji: "🔔" },
	{ id: "applause", label: "Applause", emoji: "👏" },
	{ id: "boing", label: "Boing", emoji: "🌀" },
	{ id: "victory", label: "Victory", emoji: "🏆" },
	{ id: "sad", label: "Sad Horn", emoji: "🎺" },
	{ id: "laser", label: "Laser", emoji: "⚡" },
];

let sharedSfxCtx = null;
function getSfxCtx() {
	const AudioCtx = window.AudioContext || window.webkitAudioContext;
	if (!AudioCtx) return null;
	if (!sharedSfxCtx || sharedSfxCtx.state === "closed") {
		sharedSfxCtx = new AudioCtx();
	}
	if (sharedSfxCtx.state === "suspended") {
		sharedSfxCtx.resume().catch(() => {});
	}
	return sharedSfxCtx;
}

export function playSoundboardEffect(soundId) {
	const ctx = getSfxCtx();
	if (!ctx) return;
	const now = ctx.currentTime;

	if (soundId === "airhorn") {
		const freqs = [349.23, 440, 523.25];
		const master = ctx.createGain();
		master.gain.setValueAtTime(0.001, now);
		master.gain.exponentialRampToValueAtTime(0.24, now + 0.03);
		master.gain.setValueAtTime(0.24, now + 0.48);
		master.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
		master.connect(ctx.destination);
		for (const f of freqs) {
			const osc = ctx.createOscillator();
			osc.type = "sawtooth";
			osc.frequency.setValueAtTime(f, now);
			osc.frequency.linearRampToValueAtTime(f * 0.985, now + 0.7);
			osc.connect(master);
			osc.start(now);
			osc.stop(now + 0.75);
		}
	} else if (soundId === "rimshot") {
		// Ba-dum-tss!
		const hit = (t, freq, dur) => {
			const osc = ctx.createOscillator();
			const g = ctx.createGain();
			osc.type = "triangle";
			osc.frequency.setValueAtTime(freq, t);
			osc.frequency.exponentialRampToValueAtTime(55, t + dur);
			g.gain.setValueAtTime(0.35, t);
			g.gain.exponentialRampToValueAtTime(0.001, t + dur);
			osc.connect(g);
			g.connect(ctx.destination);
			osc.start(t);
			osc.stop(t + dur + 0.02);
		};
		hit(now, 180, 0.11);
		hit(now + 0.14, 150, 0.11);
		// Cymbal crash noise
		const buf = ctx.createBuffer(1, ctx.sampleRate * 0.45, ctx.sampleRate);
		const data = buf.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		const noise = ctx.createBufferSource();
		noise.buffer = buf;
		const hp = ctx.createBiquadFilter();
		hp.type = "highpass";
		hp.frequency.value = 4200;
		const ng = ctx.createGain();
		ng.gain.setValueAtTime(0.28, now + 0.28);
		ng.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
		noise.connect(hp);
		hp.connect(ng);
		ng.connect(ctx.destination);
		noise.start(now + 0.28);
	} else if (soundId === "ding") {
		const osc = ctx.createOscillator();
		const osc2 = ctx.createOscillator();
		const g = ctx.createGain();
		osc.type = "sine";
		osc2.type = "sine";
		osc.frequency.setValueAtTime(1046.5, now);
		osc2.frequency.setValueAtTime(2093, now);
		g.gain.setValueAtTime(0.28, now);
		g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
		osc.connect(g);
		osc2.connect(g);
		g.connect(ctx.destination);
		osc.start(now);
		osc2.start(now);
		osc.stop(now + 0.9);
		osc2.stop(now + 0.9);
	} else if (soundId === "applause") {
		const len = Math.floor(ctx.sampleRate * 1.4);
		const buf = ctx.createBuffer(1, len, ctx.sampleRate);
		const ch = buf.getChannelData(0);
		for (let i = 0; i < len; i++) {
			const env = Math.sin((i / len) * Math.PI);
			const clap = (i % 2400 < 260) ? 1 : 0.35;
			ch[i] = (Math.random() * 2 - 1) * env * clap;
		}
		const src = ctx.createBufferSource();
		src.buffer = buf;
		const bp = ctx.createBiquadFilter();
		bp.type = "bandpass";
		bp.frequency.value = 1600;
		bp.Q.value = 0.7;
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.32, now);
		src.connect(bp);
		bp.connect(g);
		g.connect(ctx.destination);
		src.start(now);
	} else if (soundId === "boing") {
		const osc = ctx.createOscillator();
		const lfo = ctx.createOscillator();
		const lfoGain = ctx.createGain();
		const g = ctx.createGain();
		osc.type = "sine";
		osc.frequency.setValueAtTime(160, now);
		osc.frequency.exponentialRampToValueAtTime(420, now + 0.45);
		lfo.frequency.value = 14;
		lfoGain.gain.value = 35;
		lfo.connect(lfoGain);
		lfoGain.connect(osc.frequency);
		g.gain.setValueAtTime(0.3, now);
		g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
		osc.connect(g);
		g.connect(ctx.destination);
		lfo.start(now);
		osc.start(now);
		lfo.stop(now + 0.58);
		osc.stop(now + 0.58);
	} else if (soundId === "victory") {
		const notes = [523.25, 659.25, 783.99, 1046.5];
		notes.forEach((freq, idx) => {
			const t = now + idx * 0.11;
			const dur = idx === notes.length - 1 ? 0.5 : 0.14;
			const osc = ctx.createOscillator();
			const g = ctx.createGain();
			osc.type = "triangle";
			osc.frequency.setValueAtTime(freq, t);
			g.gain.setValueAtTime(0.24, t);
			g.gain.exponentialRampToValueAtTime(0.001, t + dur);
			osc.connect(g);
			g.connect(ctx.destination);
			osc.start(t);
			osc.stop(t + dur + 0.02);
		});
	} else if (soundId === "sad") {
		const notes = [311.13, 293.66, 277.18, 261.63];
		notes.forEach((freq, idx) => {
			const t = now + idx * 0.24;
			const dur = idx === notes.length - 1 ? 0.6 : 0.22;
			const osc = ctx.createOscillator();
			const g = ctx.createGain();
			osc.type = "sawtooth";
			osc.frequency.setValueAtTime(freq, t);
			if (idx === notes.length - 1) {
				osc.frequency.linearRampToValueAtTime(freq * 0.9, t + dur);
			}
			const lp = ctx.createBiquadFilter();
			lp.type = "lowpass";
			lp.frequency.value = 900;
			g.gain.setValueAtTime(0.18, t);
			g.gain.exponentialRampToValueAtTime(0.001, t + dur);
			osc.connect(lp);
			lp.connect(g);
			g.connect(ctx.destination);
			osc.start(t);
			osc.stop(t + dur + 0.03);
		});
	} else if (soundId === "laser") {
		const osc = ctx.createOscillator();
		const g = ctx.createGain();
		osc.type = "sawtooth";
		osc.frequency.setValueAtTime(1400, now);
		osc.frequency.exponentialRampToValueAtTime(120, now + 0.24);
		g.gain.setValueAtTime(0.22, now);
		g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
		osc.connect(g);
		g.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.27);
	}
}

// ============================================================================
// WebAudio Lo-Fi Radio Bot Synth Engine (100% offline)
// ============================================================================
export const LOFI_PRESETS = [
	{
		id: "rainy-study",
		name: "Rainy Study",
		subtitle: "72 BPM · Warm Minor 9ths & Rain",
		bpm: 72,
		wave: "triangle",
		cutoff: 780,
		rain: true,
		chords: [
			[220.0, 261.63, 329.63, 392.0, 493.88], // Am9
			[174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
			[196.0, 246.94, 293.66, 349.23, 440.0], // G13
			[164.81, 196.0, 246.94, 293.66, 392.0], // Em7
		],
	},
	{
		id: "midnight-synth",
		name: "Midnight Synth",
		subtitle: "82 BPM · Dreamy Chillwave Pad",
		bpm: 82,
		wave: "sawtooth",
		cutoff: 640,
		rain: false,
		chords: [
			[146.83, 220.0, 261.63, 329.63], // Dm9
			[130.81, 196.0, 246.94, 293.66], // Cmaj9
			[116.54, 174.61, 220.0, 261.63], // Bbmaj7
			[110.0, 164.81, 196.0, 246.94],  // Am7
		],
	},
	{
		id: "warm-rhodes",
		name: "Warm Rhodes",
		subtitle: "76 BPM · Jazzy Electric Piano",
		bpm: 76,
		wave: "sine",
		cutoff: 1150,
		rain: false,
		chords: [
			[196.0, 246.94, 293.66, 369.99, 440.0], // Gmaj9
			[164.81, 196.0, 246.94, 293.66, 369.99], // Em9
			[220.0, 261.63, 329.63, 392.0, 493.88], // Am9
			[146.83, 220.0, 261.63, 329.63, 392.0], // D9sus4
		],
	},
];

class LofiSynthEngine {
	constructor() {
		this._ctx = null;
		this._master = null;
		this._rainNode = null;
		this._timer = null;
		this._step = 0;
		this._preset = LOFI_PRESETS[0];
		this._volume = 0.45;
		this._playing = false;
	}

	setVolume(vol01) {
		this._volume = Math.max(0, Math.min(1, Number(vol01) || 0));
		if (this._master && this._ctx) {
			this._master.gain.setTargetAtTime(this._volume * 0.4, this._ctx.currentTime, 0.05);
		}
	}

	start(presetId, vol01) {
		const preset = LOFI_PRESETS.find((p) => p.id === presetId) || LOFI_PRESETS[0];
		if (this._playing && this._preset.id === preset.id) {
			this.setVolume(vol01);
			return;
		}
		this.stop();
		this._preset = preset;
		this._volume = Math.max(0, Math.min(1, Number(vol01) ?? 0.45));

		const AudioCtx = window.AudioContext || window.webkitAudioContext;
		if (!AudioCtx) return;
		const ctx = new AudioCtx();
		if (ctx.state === "suspended") ctx.resume().catch(() => {});

		const master = ctx.createGain();
		master.gain.value = this._volume * 0.4;
		master.connect(ctx.destination);

		this._ctx = ctx;
		this._master = master;
		this._playing = true;
		this._step = 0;

		if (preset.rain) {
			this._startRain(ctx, master);
		}

		const eighthMs = (60 / preset.bpm / 2) * 1000;
		this._tick();
		this._timer = setInterval(() => this._tick(), eighthMs);
	}

	_startRain(ctx, master) {
		try {
			const len = ctx.sampleRate * 2;
			const buf = ctx.createBuffer(1, len, ctx.sampleRate);
			const data = buf.getChannelData(0);
			for (let i = 0; i < len; i++) {
				data[i] = (Math.random() * 2 - 1) * 0.25;
			}
			const src = ctx.createBufferSource();
			src.buffer = buf;
			src.loop = true;

			const bp = ctx.createBiquadFilter();
			bp.type = "bandpass";
			bp.frequency.value = 1800;
			bp.Q.value = 0.6;

			const g = ctx.createGain();
			g.gain.value = 0.08;

			src.connect(bp);
			bp.connect(g);
			g.connect(master);
			src.start();
			this._rainNode = src;
		} catch {}
	}

	_tick() {
		if (!this._ctx || !this._master || !this._playing) return;
		const ctx = this._ctx;
		const now = ctx.currentTime;
		const step = this._step % 32;
		const bar = Math.floor(step / 8);
		const beatStep = step % 8;

		// Play warm chord at start of each 8-step bar
		if (beatStep === 0) {
			const chord = this._preset.chords[bar % this._preset.chords.length];
			const dur = (60 / this._preset.bpm) * 4;
			this._playChord(ctx, now, chord, dur);
		}

		// Soft lo-fi kick on 0 and 3 (slightly swung)
		if (beatStep === 0 || beatStep === 3) {
			this._playKick(ctx, now);
		}
		// Mellow snare/rim on 4
		if (beatStep === 4) {
			this._playSnare(ctx, now);
		}
		// Soft closed hat on offbeats
		if (beatStep % 2 === 1) {
			this._playHat(ctx, now);
		}

		this._step = (this._step + 1) % 32;
	}

	_playChord(ctx, now, freqs, dur) {
		const filter = ctx.createBiquadFilter();
		filter.type = "lowpass";
		filter.frequency.setValueAtTime(this._preset.cutoff, now);
		filter.frequency.exponentialRampToValueAtTime(Math.max(280, this._preset.cutoff * 0.6), now + dur);

		const g = ctx.createGain();
		g.gain.setValueAtTime(0.001, now);
		g.gain.linearRampToValueAtTime(0.16, now + 0.08);
		g.gain.exponentialRampToValueAtTime(0.001, now + dur);

		filter.connect(g);
		g.connect(this._master);

		for (const f of freqs) {
			const osc = ctx.createOscillator();
			osc.type = this._preset.wave;
			osc.frequency.setValueAtTime(f, now);
			osc.detune.value = (Math.random() - 0.5) * 8;
			osc.connect(filter);
			osc.start(now);
			osc.stop(now + dur + 0.05);
		}
	}

	_playKick(ctx, now) {
		const osc = ctx.createOscillator();
		const g = ctx.createGain();
		osc.type = "sine";
		osc.frequency.setValueAtTime(115, now);
		osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
		g.gain.setValueAtTime(0.32, now);
		g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
		osc.connect(g);
		g.connect(this._master);
		osc.start(now);
		osc.stop(now + 0.2);
	}

	_playSnare(ctx, now) {
		const len = Math.floor(ctx.sampleRate * 0.09);
		const buf = ctx.createBuffer(1, len, ctx.sampleRate);
		const ch = buf.getChannelData(0);
		for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
		const src = ctx.createBufferSource();
		src.buffer = buf;
		const lp = ctx.createBiquadFilter();
		lp.type = "lowpass";
		lp.frequency.value = 1800;
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.12, now);
		g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
		src.connect(lp);
		lp.connect(g);
		g.connect(this._master);
		src.start(now);
	}

	_playHat(ctx, now) {
		const len = Math.floor(ctx.sampleRate * 0.035);
		const buf = ctx.createBuffer(1, len, ctx.sampleRate);
		const ch = buf.getChannelData(0);
		for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
		const src = ctx.createBufferSource();
		src.buffer = buf;
		const hp = ctx.createBiquadFilter();
		hp.type = "highpass";
		hp.frequency.value = 5500;
		const g = ctx.createGain();
		g.gain.setValueAtTime(0.04, now);
		g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
		src.connect(hp);
		hp.connect(g);
		g.connect(this._master);
		src.start(now);
	}

	stop() {
		this._playing = false;
		if (this._timer) {
			clearInterval(this._timer);
			this._timer = null;
		}
		if (this._rainNode) {
			try { this._rainNode.stop(); } catch {}
			this._rainNode = null;
		}
		if (this._ctx) {
			try { this._ctx.close(); } catch {}
			this._ctx = null;
		}
		this._master = null;
	}
}

const lofiEngine = new LofiSynthEngine();

// ============================================================================
// Shared Voice Extras Store (Syncs ChatVoice, VoiceConnectedBar, VoiceMediaRenderer)
// ============================================================================
const listeners = new Set();
let state = {
	activeRoomId: null,
	dmCallActive: false,
	me: null,
	activePanel: null, // null | "watch" | "lofi" | "soundboard"
	watchTogether: {
		url: "",
		title: "",
		playing: false,
		currentTime: 0,
		updatedAt: 0,
		updatedBy: "",
		queue: [],
	},
	lofi: {
		playing: false,
		presetId: "rainy-study",
		volume: 45,
		mutedLocal: false,
		queue: ["rainy-study", "midnight-synth", "warm-rhodes"],
	},
	soundboard: {
		muted: false,
		cooldownUntil: 0,
		lastPlayed: null, // { soundId, userName, ts }
	},
	captions: {
		enabled: false,
		supported: typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
		unsupportedNotice: "",
		lines: [], // { id, userId, userName, color, text, isFinal, ts }
	},
};

function emit() {
	for (const fn of listeners) fn();
}

function setState(updater) {
	state = typeof updater === "function" ? updater(state) : { ...state, ...updater };
	emit();
}

const peerSoundCooldowns = new Map();
let recognitionInstance = null;
let realtimeSubscribed = false;

function ensureRealtimeSubscription() {
	if (realtimeSubscribed) return;
	realtimeSubscribed = true;
	chatRealtime.subscribe((event) => {
		if (!event || typeof event !== "object") return;
		const roomId = state.activeRoomId;
		if (!roomId && !state.dmCallActive) return;
		if (event.roomId && roomId && event.roomId !== roomId) return;

		if (event.type === "watch_together" && event.state) {
			setState((prev) => ({
				...prev,
				watchTogether: {
					...prev.watchTogether,
					...event.state,
					updatedAt: Date.now(),
				},
			}));
		} else if (event.type === "lofi_bot") {
			setState((prev) => {
				const nextLofi = {
					...prev.lofi,
					...(event.presetId ? { presetId: event.presetId } : {}),
					...(typeof event.playing === "boolean" ? { playing: event.playing } : {}),
					...(Array.isArray(event.queue) ? { queue: event.queue } : {}),
				};
				if (nextLofi.playing && !nextLofi.mutedLocal) {
					lofiEngine.start(nextLofi.presetId, nextLofi.volume / 100);
				} else {
					lofiEngine.stop();
				}
				return { ...prev, lofi: nextLofi };
			});
		} else if (event.type === "soundboard") {
			const uid = event.userId || "unknown";
			const myId = state.me?.id;
			if (uid === myId) return;
			const now = Date.now();
			const last = peerSoundCooldowns.get(uid) || 0;
			if (now - last < 2800) return;
			peerSoundCooldowns.set(uid, now);
			if (!state.soundboard.muted) {
				playSoundboardEffect(event.soundId);
			}
			setState((prev) => ({
				...prev,
				soundboard: {
					...prev.soundboard,
					lastPlayed: {
						soundId: event.soundId,
						userName: event.userName || uid,
						ts: now,
					},
				},
			}));
		} else if (event.type === "captions") {
			const uid = event.userId || "unknown";
			const myId = state.me?.id;
			if (uid === myId) return;
			pushCaptionLine({
				userId: uid,
				userName: event.userName || uid,
				text: event.text || "",
				isFinal: Boolean(event.isFinal),
			});
		}
	});
}

function pushCaptionLine({ userId, userName, text, isFinal }) {
	if (!text || !text.trim()) return;
	const now = Date.now();
	setState((prev) => {
		const filtered = prev.captions.lines.filter((l) => now - l.ts < 12000);
		const existingIdx = filtered.findIndex((l) => l.userId === userId && !l.isFinal);
		const entry = {
			id: existingIdx >= 0 ? filtered[existingIdx].id : `${userId}_${now}_${Math.random().toString(36).slice(2, 6)}`,
			userId,
			userName,
			color: colorFor(userName),
			text: text.trim(),
			isFinal,
			ts: now,
		};
		const nextLines = [...filtered];
		if (existingIdx >= 0) {
			nextLines[existingIdx] = entry;
		} else {
			nextLines.push(entry);
		}
		return {
			...prev,
			captions: {
				...prev.captions,
				lines: nextLines.slice(-10),
			},
		};
	});
}

function stopSpeechRecognition() {
	if (recognitionInstance) {
		try {
			recognitionInstance.onend = null;
			recognitionInstance.onresult = null;
			recognitionInstance.onerror = null;
			recognitionInstance.stop();
		} catch {}
		recognitionInstance = null;
	}
}

function startSpeechRecognition() {
	const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
	if (!SR) {
		setState((prev) => ({
			...prev,
			captions: {
				...prev.captions,
				enabled: false,
				supported: false,
				unsupportedNotice: "Live Captions (SpeechRecognition) is not supported in this browser.",
			},
		}));
		return;
	}
	stopSpeechRecognition();
	try {
		const rec = new SR();
		rec.continuous = true;
		rec.interimResults = true;
		rec.lang = navigator.language || "en-US";

		rec.onresult = (event) => {
			let interim = "";
			let finalTxt = "";
			for (let i = event.resultIndex; i < event.results.length; i++) {
				const res = event.results[i];
				const txt = res[0]?.transcript || "";
				if (res.isFinal) finalTxt += txt + " ";
				else interim += txt;
			}
			const myId = state.me?.id || "me";
			const myName = state.me?.displayName || state.me?.name || "You";
			const text = (finalTxt || interim).trim();
			const isFinal = Boolean(finalTxt.trim());
			if (!text) return;

			pushCaptionLine({ userId: myId, userName: myName, text, isFinal });
			if (state.activeRoomId) {
				chatRealtime.send({
					type: "captions",
					roomId: state.activeRoomId,
					userId: myId,
					userName: myName,
					text,
					isFinal,
					ts: Date.now(),
				});
			}
		};

		rec.onerror = (e) => {
			if (e?.error === "not-allowed" || e?.error === "service-not-allowed") {
				setState((prev) => ({
					...prev,
					captions: {
						...prev.captions,
						enabled: false,
						unsupportedNotice: "Microphone permission for SpeechRecognition was denied.",
					},
				}));
				stopSpeechRecognition();
			}
		};

		rec.onend = () => {
			if (state.captions.enabled && (state.activeRoomId || state.dmCallActive)) {
				try { rec.start(); } catch {}
			}
		};

		rec.start();
		recognitionInstance = rec;
	} catch {
		setState((prev) => ({
			...prev,
			captions: {
				...prev.captions,
				enabled: false,
				unsupportedNotice: "Unable to start SpeechRecognition in this browser.",
			},
		}));
	}
}

export const voiceExtrasActions = {
	syncContext({ activeRoomId, dmCallActive, me }) {
		ensureRealtimeSubscription();
		const prevRoom = state.activeRoomId;
		const prevDm = state.dmCallActive;
		if (prevRoom === activeRoomId && prevDm === dmCallActive && state.me?.id === me?.id) return;

		if (!activeRoomId && !dmCallActive && (prevRoom || prevDm)) {
			lofiEngine.stop();
			stopSpeechRecognition();
			setState((prev) => ({
				...prev,
				activeRoomId: null,
				dmCallActive: false,
				me,
				activePanel: null,
				lofi: { ...prev.lofi, playing: false },
				captions: { ...prev.captions, enabled: false, lines: [] },
			}));
			return;
		}
		setState((prev) => ({ ...prev, activeRoomId, dmCallActive, me }));
	},

	togglePanel(panelId) {
		setState((prev) => ({
			...prev,
			activePanel: prev.activePanel === panelId ? null : panelId,
		}));
	},

	closePanel() {
		setState((prev) => ({ ...prev, activePanel: null }));
	},

	// Watch Together
	updateWatchTogether(action, partialState) {
		const myName = state.me?.displayName || state.me?.name || "Someone";
		const nextWt = {
			...state.watchTogether,
			...partialState,
			updatedAt: Date.now(),
			updatedBy: myName,
		};
		setState((prev) => ({ ...prev, watchTogether: nextWt }));
		if (state.activeRoomId) {
			chatRealtime.send({
				type: "watch_together",
				roomId: state.activeRoomId,
				action,
				state: nextWt,
				senderId: state.me?.id,
				senderName: myName,
			});
		}
	},

	// Lo-Fi Radio Bot
	toggleLofiPlay() {
		const nextPlaying = !state.lofi.playing;
		if (nextPlaying && !state.lofi.mutedLocal) {
			lofiEngine.start(state.lofi.presetId, state.lofi.volume / 100);
		} else {
			lofiEngine.stop();
		}
		setState((prev) => ({ ...prev, lofi: { ...prev.lofi, playing: nextPlaying } }));
		if (state.activeRoomId) {
			chatRealtime.send({
				type: "lofi_bot",
				roomId: state.activeRoomId,
				action: nextPlaying ? "play" : "pause",
				presetId: state.lofi.presetId,
				playing: nextPlaying,
				queue: state.lofi.queue,
			});
		}
	},

	selectLofiPreset(presetId) {
		const nextPlaying = true;
		if (!state.lofi.mutedLocal) {
			lofiEngine.start(presetId, state.lofi.volume / 100);
		}
		setState((prev) => ({
			...prev,
			lofi: { ...prev.lofi, presetId, playing: nextPlaying },
		}));
		if (state.activeRoomId) {
			chatRealtime.send({
				type: "lofi_bot",
				roomId: state.activeRoomId,
				action: "preset",
				presetId,
				playing: nextPlaying,
				queue: state.lofi.queue,
			});
		}
	},

	skipLofiNext() {
		const q = state.lofi.queue.length ? state.lofi.queue : LOFI_PRESETS.map((p) => p.id);
		const idx = q.indexOf(state.lofi.presetId);
		const nextPreset = q[(idx + 1) % q.length];
		voiceExtrasActions.selectLofiPreset(nextPreset);
	},

	setLofiVolume(vol) {
		const clamped = Math.max(0, Math.min(100, Number(vol) || 0));
		lofiEngine.setVolume(state.lofi.mutedLocal ? 0 : clamped / 100);
		setState((prev) => ({ ...prev, lofi: { ...prev.lofi, volume: clamped } }));
	},

	toggleLofiLocalMute() {
		const nextMuted = !state.lofi.mutedLocal;
		if (nextMuted) {
			lofiEngine.stop();
		} else if (state.lofi.playing) {
			lofiEngine.start(state.lofi.presetId, state.lofi.volume / 100);
		}
		setState((prev) => ({ ...prev, lofi: { ...prev.lofi, mutedLocal: nextMuted } }));
	},

	// Soundboard
	triggerSound(soundId) {
		const now = Date.now();
		if (now < state.soundboard.cooldownUntil) return false;
		const myId = state.me?.id || "me";
		const myName = state.me?.displayName || state.me?.name || "You";
		if (!state.soundboard.muted) {
			playSoundboardEffect(soundId);
		}
		setState((prev) => ({
			...prev,
			soundboard: {
				...prev.soundboard,
				cooldownUntil: now + 3000,
				lastPlayed: { soundId, userName: myName, ts: now },
			},
		}));
		if (state.activeRoomId) {
			chatRealtime.send({
				type: "soundboard",
				roomId: state.activeRoomId,
				soundId,
				userId: myId,
				userName: myName,
			});
		}
		return true;
	},

	toggleSoundboardMute() {
		setState((prev) => ({
			...prev,
			soundboard: { ...prev.soundboard, muted: !prev.soundboard.muted },
		}));
	},

	// Live Captions (CC)
	toggleCaptions() {
		if (state.captions.enabled) {
			stopSpeechRecognition();
			setState((prev) => ({
				...prev,
				captions: { ...prev.captions, enabled: false },
			}));
			return;
		}
		if (!state.captions.supported) {
			setState((prev) => ({
				...prev,
				captions: {
					...prev.captions,
					enabled: false,
					unsupportedNotice: "Live Captions (SpeechRecognition) is not supported in this browser.",
				},
			}));
			return;
		}
		setState((prev) => ({
			...prev,
			captions: { ...prev.captions, enabled: true, unsupportedNotice: "" },
		}));
		startSpeechRecognition();
	},

	clearUnsupportedNotice() {
		setState((prev) => ({
			...prev,
			captions: { ...prev.captions, unsupportedNotice: "" },
		}));
	},
};

export function useVoiceExtrasState() {
	return useSyncExternalStore(
		(cb) => {
			listeners.add(cb);
			return () => listeners.delete(cb);
		},
		() => state
	);
}

// ============================================================================
// Watch Together Panel
// ============================================================================
export function WatchTogetherPanel({ watchTogether, onClose }) {
	const [urlInput, setUrlInput] = useState("");
	const [titleInput, setTitleInput] = useState("");
	const videoRef = useRef(null);
	const iframeRef = useRef(null);
	const ytId = extractYouTubeId(watchTogether.url);

	// Sync HTML5 <video> element when remote state changes
	useEffect(() => {
		const vid = videoRef.current;
		if (!vid || ytId || !watchTogether.url) return;
		if (Math.abs(vid.currentTime - (watchTogether.currentTime || 0)) > 1.5) {
			try { vid.currentTime = watchTogether.currentTime || 0; } catch {}
		}
		if (watchTogether.playing) {
			vid.play().catch(() => {});
		} else {
			vid.pause();
		}
	}, [watchTogether.playing, watchTogether.currentTime, watchTogether.url, ytId]);

	// Sync YouTube iframe via postMessage
	useEffect(() => {
		if (!ytId || !iframeRef.current?.contentWindow) return;
		const win = iframeRef.current.contentWindow;
		const sendYt = (func, args = []) => {
			try {
				win.postMessage(JSON.stringify({ event: "command", func, args }), "*");
			} catch {}
		};
		sendYt("seekTo", [watchTogether.currentTime || 0, true]);
		sendYt(watchTogether.playing ? "playVideo" : "pauseVideo");
	}, [watchTogether.playing, watchTogether.currentTime, watchTogether.updatedAt, ytId]);

	const handleAddVideo = (e) => {
		e.preventDefault();
		const cleanUrl = urlInput.trim();
		if (!cleanUrl) return;
		const item = {
			id: `wt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
			url: cleanUrl,
			title: titleInput.trim() || (extractYouTubeId(cleanUrl) ? `YouTube (${extractYouTubeId(cleanUrl)})` : cleanUrl),
		};
		const nextQueue = [...(watchTogether.queue || []), item];
		const shouldAutoPlay = !watchTogether.url;
		voiceExtrasActions.updateWatchTogether("queue_add", {
			queue: nextQueue,
			...(shouldAutoPlay ? { url: item.url, title: item.title, playing: true, currentTime: 0 } : {}),
		});
		setUrlInput("");
		setTitleInput("");
	};

	const handlePlayItem = (item) => {
		voiceExtrasActions.updateWatchTogether("load", {
			url: item.url,
			title: item.title,
			playing: true,
			currentTime: 0,
		});
	};

	const handleRemoveItem = (id) => {
		const nextQueue = (watchTogether.queue || []).filter((q) => q.id !== id);
		voiceExtrasActions.updateWatchTogether("queue_remove", { queue: nextQueue });
	};

	const handleTogglePlay = () => {
		const curTime = videoRef.current ? videoRef.current.currentTime : (watchTogether.currentTime || 0);
		voiceExtrasActions.updateWatchTogether(watchTogether.playing ? "pause" : "play", {
			playing: !watchTogether.playing,
			currentTime: curTime,
		});
	};

	const handleSeek = (val) => {
		const sec = Number(val) || 0;
		if (videoRef.current) {
			try { videoRef.current.currentTime = sec; } catch {}
		}
		voiceExtrasActions.updateWatchTogether("seek", {
			currentTime: sec,
		});
	};

	return (
		<div className="c2-hangout-panel">
			<div className="c2-hangout-panel-hdr">
				<div className="c2-hangout-panel-title">
					<span>📺 Watch Together</span>
					{watchTogether.updatedBy && (
						<span style={{ fontSize: 11, fontWeight: 400, color: "#949ba4" }}>
							Synced by {watchTogether.updatedBy}
						</span>
					)}
				</div>
				<button type="button" className="c2-hangout-close-btn" onClick={onClose} title="Close Watch Together">
					<Icon name="close" size={15} />
				</button>
			</div>

			<div className="c2-wt-layout">
				<div className="c2-wt-player-box">
					<div className="c2-wt-video-wrap">
						{!watchTogether.url ? (
							<div className="c2-wt-empty">
								Paste a YouTube or direct video URL on the right to start watching together.
							</div>
						) : ytId ? (
							<iframe
								ref={iframeRef}
								title="Watch Together YouTube"
								src={`https://www.youtube.com/embed/${ytId}?enablejsapi=1&rel=0&modestbranding=1`}
								allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
								allowFullScreen
							/>
						) : (
							<video
								ref={videoRef}
								src={watchTogether.url}
								controls={false}
								playsInline
							/>
						)}
					</div>

					<div className="c2-wt-controls">
						<button
							type="button"
							className="c2-hangout-pill-btn active"
							onClick={handleTogglePlay}
							disabled={!watchTogether.url}
						>
							{watchTogether.playing ? "⏸ Pause" : "▶ Play"}
						</button>
						<input
							type="range"
							className="c2-wt-seek"
							min={0}
							max={600}
							step={1}
							value={Math.min(600, Math.floor(watchTogether.currentTime || 0))}
							onChange={(e) => handleSeek(e.target.value)}
							disabled={!watchTogether.url}
							title="Seek (seconds)"
						/>
						<span className="c2-wt-time">{formatSecs(watchTogether.currentTime)}</span>
						<button
							type="button"
							className="c2-hangout-pill-btn"
							onClick={() => voiceExtrasActions.updateWatchTogether("sync", {
								currentTime: videoRef.current ? videoRef.current.currentTime : (watchTogether.currentTime || 0),
							})}
							disabled={!watchTogether.url}
							title="Broadcast current timestamp to room"
						>
							↻ Sync
						</button>
					</div>
				</div>

				<div className="c2-wt-sidebar">
					<form className="c2-wt-url-form" onSubmit={handleAddVideo}>
						<input
							type="url"
							placeholder="Paste YouTube or .mp4 URL…"
							value={urlInput}
							onChange={(e) => setUrlInput(e.target.value)}
							required
						/>
						<button type="submit" className="c2-hangout-pill-btn active-green">
							+ Queue
						</button>
					</form>
					<input
						type="text"
						className="c2-form-input"
						style={{ padding: "5px 9px", fontSize: 12 }}
						placeholder="Optional title…"
						value={titleInput}
						onChange={(e) => setTitleInput(e.target.value)}
					/>

					<div className="c2-wt-queue">
						{(watchTogether.queue || []).length === 0 ? (
							<div style={{ padding: 12, fontSize: 12, color: "#949ba4", textAlign: "center" }}>
								Queue is empty
							</div>
						) : (
							watchTogether.queue.map((item) => {
								const isCurrent = item.url === watchTogether.url;
								return (
									<div key={item.id} className={`c2-wt-queue-item${isCurrent ? " playing" : ""}`}>
										<span
											className="c2-wt-queue-title"
											onClick={() => handlePlayItem(item)}
											title={`Play ${item.title}`}
										>
											{isCurrent ? "▶ " : ""}{item.title}
										</span>
										<button
											type="button"
											className="c2-hangout-close-btn"
											onClick={() => handleRemoveItem(item.id)}
											title="Remove from queue"
										>
											<Icon name="close" size={12} />
										</button>
									</div>
								);
							})
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

// ============================================================================
// Lo-Fi Radio Bot Panel
// ============================================================================
export function LofiRadioPanel({ lofi, onClose }) {
	return (
		<div className="c2-hangout-panel">
			<div className="c2-hangout-panel-hdr">
				<div className="c2-hangout-panel-title">
					<span>🎧 Lo-Fi Radio Bot</span>
					{lofi.playing && (
						<span className="c2-lofi-bars" aria-hidden="true">
							<span /><span /><span />
						</span>
					)}
					<span style={{ fontSize: 11, fontWeight: 400, color: "#949ba4" }}>
						Offline WebAudio Synth · Synced Queue
					</span>
				</div>
				<button type="button" className="c2-hangout-close-btn" onClick={onClose} title="Close Lo-Fi Bot">
					<Icon name="close" size={15} />
				</button>
			</div>

			<div className="c2-lofi-grid">
				<div className="c2-lofi-presets">
					{LOFI_PRESETS.map((preset) => {
						const active = lofi.presetId === preset.id;
						return (
							<button
								key={preset.id}
								type="button"
								className={`c2-lofi-preset-card${active ? " active" : ""}`}
								onClick={() => voiceExtrasActions.selectLofiPreset(preset.id)}
							>
								<span className="c2-lofi-preset-name">
									{active && lofi.playing ? "♫ " : ""}{preset.name}
								</span>
								<span className="c2-lofi-preset-sub">{preset.subtitle}</span>
							</button>
						);
					})}
				</div>

				<div className="c2-lofi-controls">
					<button
						type="button"
						className={`c2-hangout-pill-btn${lofi.playing ? " active-green" : " active"}`}
						onClick={() => voiceExtrasActions.toggleLofiPlay()}
					>
						{lofi.playing ? "⏸ Pause Bot" : "▶ Play Bot"}
					</button>
					<button
						type="button"
						className="c2-hangout-pill-btn"
						onClick={() => voiceExtrasActions.skipLofiNext()}
					>
						⏭ Next Track
					</button>
					<div className="c2-lofi-vol">
						<button
							type="button"
							className="c2-hangout-pill-btn"
							onClick={() => voiceExtrasActions.toggleLofiLocalMute()}
							title={lofi.mutedLocal ? "Unmute Lo-Fi locally" : "Mute Lo-Fi locally"}
						>
							{lofi.mutedLocal ? "🔇" : "🔊"}
						</button>
						<input
							type="range"
							min={0}
							max={100}
							value={lofi.volume}
							onChange={(e) => voiceExtrasActions.setLofiVolume(e.target.value)}
							title={`Local Volume: ${lofi.volume}%`}
						/>
						<span>{lofi.volume}%</span>
					</div>
				</div>
			</div>
		</div>
	);
}

// ============================================================================
// Voice Soundboard Panel
// ============================================================================
export function SoundboardPanel({ soundboard, onClose }) {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		if (soundboard.cooldownUntil <= Date.now()) return;
		const t = setInterval(() => setNow(Date.now()), 120);
		return () => clearInterval(t);
	}, [soundboard.cooldownUntil]);

	const remainingMs = Math.max(0, soundboard.cooldownUntil - now);
	const onCooldown = remainingMs > 0;

	return (
		<div className="c2-hangout-panel">
			<div className="c2-hangout-panel-hdr">
				<div className="c2-hangout-panel-title">
					<span>🎛️ Voice Soundboard</span>
					{onCooldown && (
						<span style={{ fontSize: 11, color: "#f0b232", fontWeight: 600 }}>
							Cooldown {(remainingMs / 1000).toFixed(1)}s
						</span>
					)}
					{soundboard.lastPlayed && Date.now() - soundboard.lastPlayed.ts < 4000 && (
						<span className="c2-sb-toast">
							{soundboard.lastPlayed.userName} played {soundboard.lastPlayed.soundId}!
						</span>
					)}
				</div>
				<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
					<button
						type="button"
						className={`c2-hangout-pill-btn${soundboard.muted ? " active" : ""}`}
						onClick={() => voiceExtrasActions.toggleSoundboardMute()}
					>
						{soundboard.muted ? "🔇 Soundboard Muted" : "🔊 Mute Soundboard"}
					</button>
					<button type="button" className="c2-hangout-close-btn" onClick={onClose} title="Close Soundboard">
						<Icon name="close" size={15} />
					</button>
				</div>
			</div>

			<div className="c2-sb-grid">
				{SOUNDBOARD_EFFECTS.map((sfx) => (
					<button
						key={sfx.id}
						type="button"
						className="c2-sb-btn"
						disabled={onCooldown}
						onClick={() => voiceExtrasActions.triggerSound(sfx.id)}
					>
						<span>{sfx.emoji}</span>
						<span>{sfx.label}</span>
					</button>
				))}
			</div>
		</div>
	);
}

// ============================================================================
// Live Captions Strip
// ============================================================================
export function LiveCaptionsStrip({ captions }) {
	const listRef = useRef(null);

	useEffect(() => {
		if (listRef.current) {
			listRef.current.scrollTop = listRef.current.scrollHeight;
		}
	}, [captions.lines]);

	if (!captions.enabled && !captions.unsupportedNotice && captions.lines.length === 0) {
		return null;
	}

	return (
		<div className="c2-captions-strip" ref={listRef}>
			<div className="c2-captions-hdr">
				<span>CC · Live Subtitles {captions.enabled ? "(Listening…)" : ""}</span>
				{captions.unsupportedNotice && (
					<button
						type="button"
						className="c2-hangout-close-btn"
						onClick={() => voiceExtrasActions.clearUnsupportedNotice()}
						title="Dismiss"
					>
						<Icon name="close" size={12} />
					</button>
				)}
			</div>
			{captions.unsupportedNotice && (
				<div className="c2-captions-unsupported">{captions.unsupportedNotice}</div>
			)}
			{captions.lines.length === 0 && captions.enabled && (
				<div className="c2-caption-line interim">Speak into your microphone to broadcast live captions…</div>
			)}
			{captions.lines.map((line) => (
				<div key={line.id} className={`c2-caption-line${line.isFinal ? "" : " interim"}`}>
					<span className="c2-caption-speaker" style={{ color: line.color }}>
						{line.userName}:
					</span>
					<span>{line.text}</span>
				</div>
			))}
		</div>
	);
}

// ============================================================================
// Voice Hangout Dock (Toolbar + Active Panel + Live Captions Strip)
// ============================================================================
export function VoiceHangoutDock() {
	const extras = useVoiceExtrasState();
	if (!extras.activeRoomId && !extras.dmCallActive) return null;

	return (
		<div className="c2-hangout-dock">
			<div className="c2-hangout-toolbar">
				<div className="c2-hangout-room-pill">
					<span className="c2-hangout-room-dot" />
					<span>{extras.activeRoomId ? `Hangout · #${extras.activeRoomId}` : "DM Call Hangout"}</span>
				</div>
				<div className="c2-hangout-tools">
					<button
						type="button"
						className={`c2-hangout-pill-btn${extras.activePanel === "watch" ? " active" : ""}`}
						onClick={() => voiceExtrasActions.togglePanel("watch")}
					>
						📺 Watch Together
					</button>
					<button
						type="button"
						className={`c2-hangout-pill-btn${extras.activePanel === "lofi" ? " active" : extras.lofi.playing ? " active-green" : ""}`}
						onClick={() => voiceExtrasActions.togglePanel("lofi")}
					>
						🎧 Lo-Fi Bot{extras.lofi.playing ? " (Live)" : ""}
					</button>
					<button
						type="button"
						className={`c2-hangout-pill-btn${extras.activePanel === "soundboard" ? " active" : ""}`}
						onClick={() => voiceExtrasActions.togglePanel("soundboard")}
					>
						🎛️ Soundboard
					</button>
					<button
						type="button"
						className={`c2-hangout-pill-btn${extras.captions.enabled ? " active-green" : ""}`}
						onClick={() => voiceExtrasActions.toggleCaptions()}
						title="Toggle Live Speech-to-Text Captions (CC)"
					>
						CC {extras.captions.enabled ? "ON" : "OFF"}
					</button>
				</div>
			</div>

			{extras.activePanel === "watch" && (
				<WatchTogetherPanel
					watchTogether={extras.watchTogether}
					onClose={() => voiceExtrasActions.closePanel()}
				/>
			)}
			{extras.activePanel === "lofi" && (
				<LofiRadioPanel
					lofi={extras.lofi}
					onClose={() => voiceExtrasActions.closePanel()}
				/>
			)}
			{extras.activePanel === "soundboard" && (
				<SoundboardPanel
					soundboard={extras.soundboard}
					onClose={() => voiceExtrasActions.closePanel()}
				/>
			)}

			<LiveCaptionsStrip captions={extras.captions} />
		</div>
	);
}
