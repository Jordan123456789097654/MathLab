// WebAudio synthesized sound & ringtone packs for MathLabOS.
// Settings are persisted in localStorage under "mathlabos-sounds-v1".

const SOUNDS_KEY = "mathlabos-sounds-v1";
const SHELL_KEY = "mathlabos-shell-v1";

export const SOUND_PACKS = [
	{ id: "modern", label: "Modern (Default)" },
	{ id: "crystal", label: "Crystal" },
	{ id: "retro", label: "Retro 8-bit" },
	{ id: "minimal", label: "Minimal" },
];

export const SOUND_NAMES = [
	{ id: "chime", label: "Chime" },
	{ id: "pop", label: "Pop" },
	{ id: "crystal", label: "Crystal" },
	{ id: "retro", label: "Retro" },
	{ id: "ringtone", label: "Ringtone" },
];

const DEFAULT_SETTINGS = {
	notifSound: "chime",
	dmSound: "pop",
	callRingtone: "ringtone",
	soundPack: "modern",
	muted: false,
};

let audioCtx = null;

function getAudioContext() {
	if (typeof window === "undefined") return null;
	const Ctx = window.AudioContext || window.webkitAudioContext;
	if (!Ctx) return null;
	if (!audioCtx) {
		try {
			audioCtx = new Ctx();
		} catch {
			return null;
		}
	}
	if (audioCtx.state === "suspended") {
		audioCtx.resume().catch(() => {});
	}
	return audioCtx;
}

export function getSoundSettings() {
	try {
		const raw = localStorage.getItem(SOUNDS_KEY);
		const parsed = raw ? JSON.parse(raw) : {};
		return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

export function saveSoundSettings(patch) {
	const next = { ...getSoundSettings(), ...patch };
	try {
		localStorage.setItem(SOUNDS_KEY, JSON.stringify(next));
		window.dispatchEvent(new CustomEvent("mathlabos-sounds", { detail: next }));
	} catch {}
	return next;
}

function getShellAudioState() {
	try {
		const shell = JSON.parse(localStorage.getItem(SHELL_KEY) || "{}");
		const vol = typeof window.mathlabosVolume === "number"
			? window.mathlabosVolume
			: (typeof shell.volume === "number" ? shell.volume / 100 : 0.8);
		return {
			soundOn: shell.soundOn !== false,
			notifySound: shell.notifySound !== false,
			dnd: Boolean(shell.dnd),
			volume: Math.max(0, Math.min(1, vol)),
		};
	} catch {
		return { soundOn: true, notifySound: true, dnd: false, volume: 0.8 };
	}
}

function scheduleTone(ctx, freq, startOffset, duration, type = "sine", gainVal = 0.18) {
	const now = ctx.currentTime + startOffset;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, now);

	gain.gain.setValueAtTime(0.0001, now);
	gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainVal), now + 0.015);
	gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + duration + 0.02);
}

/**
 * Play a named synthesized sound ("chime" | "pop" | "crystal" | "retro" | "ringtone").
 * Pass `{ force: true }` to preview even when muted.
 */
export function playSound(name = "chime", opts = {}) {
	const settings = getSoundSettings();
	const shell = getShellAudioState();
	if (!opts.force && (settings.muted || !shell.soundOn)) return false;

	const ctx = getAudioContext();
	if (!ctx) return false;

	const vol = Math.max(0.02, Math.min(1, shell.volume)) * 0.25;
	const pack = settings.soundPack || "modern";
	const wave = pack === "retro" ? "square" : pack === "crystal" ? "triangle" : "sine";

	switch (name) {
		case "pop":
			scheduleTone(ctx, pack === "retro" ? 520 : 660, 0, 0.07, wave, vol);
			scheduleTone(ctx, pack === "retro" ? 780 : 990, 0.04, 0.06, wave, vol * 0.7);
			break;
		case "crystal":
			scheduleTone(ctx, 880, 0, 0.18, "triangle", vol * 0.85);
			scheduleTone(ctx, 1174.66, 0.07, 0.2, "triangle", vol * 0.85);
			scheduleTone(ctx, 1567.98, 0.14, 0.28, "sine", vol * 0.9);
			break;
		case "retro":
			scheduleTone(ctx, 440, 0, 0.08, "square", vol * 0.6);
			scheduleTone(ctx, 587.33, 0.08, 0.08, "square", vol * 0.6);
			scheduleTone(ctx, 880, 0.16, 0.14, "square", vol * 0.6);
			break;
		case "ringtone":
			[0, 0.35].forEach((offset) => {
				scheduleTone(ctx, 587.33, offset, 0.11, wave, vol * 0.85);
				scheduleTone(ctx, 783.99, offset + 0.1, 0.11, wave, vol * 0.85);
				scheduleTone(ctx, 987.77, offset + 0.2, 0.14, wave, vol * 0.9);
			});
			break;
		case "chime":
		default:
			if (pack === "minimal") {
				scheduleTone(ctx, 740, 0, 0.14, "sine", vol * 0.8);
			} else {
				scheduleTone(ctx, 587.33, 0, 0.16, wave, vol * 0.9);
				scheduleTone(ctx, 880, 0.09, 0.24, wave, vol);
			}
			break;
	}
	return true;
}

/**
 * Play the configured notification or DM sound when not muted/DND.
 */
export function playNotificationSound(eventType = "notif") {
	const settings = getSoundSettings();
	const shell = getShellAudioState();
	if (settings.muted || !shell.soundOn || !shell.notifySound || shell.dnd) return false;
	const soundName = eventType === "dm"
		? settings.dmSound
		: eventType === "call"
		? settings.callRingtone
		: settings.notifSound;
	return playSound(soundName);
}
