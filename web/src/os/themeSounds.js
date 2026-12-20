// Custom theme sound packs and WebAudio synthesis for MathLabOS.

import { applyThemeCursor } from "./themeCursors.js";

export { applyThemeCursor };

const SHELL_KEY = "mathlabos-shell-v1";

export const SOUND_PACKS = ["default", "retro", "chime", "soft", "cyber"];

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

function readShellState() {
	try {
		const raw = localStorage.getItem(SHELL_KEY);
		const shell = raw ? JSON.parse(raw) : {};
		return shell && typeof shell === "object" ? shell : {};
	} catch {
		return {};
	}
}

function getEffectiveVolume(shell) {
	const raw = typeof window !== "undefined" && typeof window.mathlabosVolume === "number"
		? window.mathlabosVolume
		: (typeof shell.volume === "number" ? shell.volume / 100 : 0.8);
	if (!Number.isFinite(raw)) return 0.8;
	return Math.max(0, Math.min(1, raw));
}

function scheduleTone(ctx, freq, startOffset, duration, wave = "sine", gainVal = 0.16, attack = 0.012) {
	const now = ctx.currentTime + startOffset;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = wave;
	osc.frequency.setValueAtTime(freq, now);

	gain.gain.setValueAtTime(0.0001, now);
	gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainVal), now + attack);
	gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(now);
	osc.stop(now + duration + 0.02);
}

function scheduleFmSweep(ctx, startFreq, endFreq, startOffset, duration, gainVal = 0.15, modFreq = 90, modDepth = 140) {
	const now = ctx.currentTime + startOffset;
	const carrier = ctx.createOscillator();
	const modulator = ctx.createOscillator();
	const modGain = ctx.createGain();
	const outGain = ctx.createGain();

	carrier.type = "triangle";
	carrier.frequency.setValueAtTime(startFreq, now);
	carrier.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

	modulator.type = "sine";
	modulator.frequency.setValueAtTime(modFreq, now);
	modGain.gain.setValueAtTime(modDepth, now);
	modGain.gain.exponentialRampToValueAtTime(1, now + duration);

	outGain.gain.setValueAtTime(0.0001, now);
	outGain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainVal), now + 0.01);
	outGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

	modulator.connect(modGain);
	modGain.connect(carrier.frequency);
	carrier.connect(outGain);
	outGain.connect(ctx.destination);

	modulator.start(now);
	carrier.start(now);
	modulator.stop(now + duration + 0.02);
	carrier.stop(now + duration + 0.02);
}

function synthesizePackSound(ctx, pack, type, volume) {
	const v = Math.max(0.02, volume) * 0.22;

	switch (pack) {
		case "retro": {
			const g = v * 0.65;
			if (type === "click") {
				scheduleTone(ctx, 720, 0, 0.04, "square", g, 0.005);
			} else if (type === "open") {
				scheduleTone(ctx, 440, 0, 0.06, "square", g, 0.006);
				scheduleTone(ctx, 660, 0.05, 0.07, "square", g, 0.006);
				scheduleTone(ctx, 880, 0.1, 0.09, "square", g, 0.006);
			} else if (type === "success") {
				scheduleTone(ctx, 523.25, 0, 0.07, "square", g, 0.006);
				scheduleTone(ctx, 659.25, 0.06, 0.07, "square", g, 0.006);
				scheduleTone(ctx, 783.99, 0.12, 0.07, "square", g, 0.006);
				scheduleTone(ctx, 1046.5, 0.18, 0.14, "square", g, 0.006);
			} else {
				scheduleTone(ctx, 587.33, 0, 0.08, "square", g, 0.006);
				scheduleTone(ctx, 880, 0.08, 0.13, "square", g, 0.006);
			}
			break;
		}
		case "chime": {
			if (type === "click") {
				scheduleTone(ctx, 1046.5, 0, 0.07, "sine", v * 0.7, 0.005);
				scheduleTone(ctx, 2093, 0, 0.05, "triangle", v * 0.25, 0.005);
			} else if (type === "open") {
				scheduleTone(ctx, 523.25, 0, 0.18, "sine", v * 0.85);
				scheduleTone(ctx, 1046.5, 0, 0.14, "triangle", v * 0.3);
				scheduleTone(ctx, 783.99, 0.07, 0.22, "sine", v * 0.9);
			} else if (type === "success") {
				scheduleTone(ctx, 659.25, 0, 0.16, "sine", v * 0.8);
				scheduleTone(ctx, 987.77, 0.07, 0.18, "sine", v * 0.8);
				scheduleTone(ctx, 1318.5, 0.14, 0.26, "sine", v * 0.9);
				scheduleTone(ctx, 2637, 0.14, 0.18, "triangle", v * 0.25);
			} else {
				scheduleTone(ctx, 880, 0, 0.18, "sine", v * 0.85);
				scheduleTone(ctx, 1760, 0, 0.12, "triangle", v * 0.28);
				scheduleTone(ctx, 1318.5, 0.08, 0.26, "sine", v * 0.95);
			}
			break;
		}
		case "soft": {
			if (type === "click") {
				scheduleTone(ctx, 440, 0, 0.06, "sine", v * 0.65, 0.015);
			} else if (type === "open") {
				scheduleTone(ctx, 329.63, 0, 0.18, "sine", v * 0.8, 0.03);
				scheduleTone(ctx, 440, 0.06, 0.22, "sine", v * 0.85, 0.03);
			} else if (type === "success") {
				scheduleTone(ctx, 392, 0, 0.18, "sine", v * 0.75, 0.025);
				scheduleTone(ctx, 493.88, 0.08, 0.2, "sine", v * 0.75, 0.025);
				scheduleTone(ctx, 587.33, 0.16, 0.26, "sine", v * 0.85, 0.03);
			} else {
				scheduleTone(ctx, 440, 0, 0.2, "sine", v * 0.8, 0.03);
				scheduleTone(ctx, 554.37, 0.09, 0.26, "sine", v * 0.85, 0.03);
			}
			break;
		}
		case "cyber": {
			if (type === "click") {
				scheduleFmSweep(ctx, 1200, 620, 0, 0.055, v * 0.75, 110, 180);
			} else if (type === "open") {
				scheduleFmSweep(ctx, 340, 960, 0, 0.16, v * 0.85, 85, 160);
			} else if (type === "success") {
				scheduleFmSweep(ctx, 440, 880, 0, 0.1, v * 0.8, 95, 120);
				scheduleFmSweep(ctx, 660, 1320, 0.09, 0.18, v * 0.9, 120, 150);
			} else {
				scheduleFmSweep(ctx, 640, 1280, 0, 0.15, v * 0.85, 100, 160);
			}
			break;
		}
		case "default":
		default: {
			if (type === "click") {
				scheduleTone(ctx, 800, 0, 0.045, "sine", v * 0.7, 0.005);
			} else if (type === "open") {
				scheduleTone(ctx, 480, 0, 0.1, "triangle", v * 0.8);
				scheduleTone(ctx, 720, 0.06, 0.14, "sine", v * 0.85);
			} else if (type === "success") {
				scheduleTone(ctx, 523.25, 0, 0.1, "sine", v * 0.8);
				scheduleTone(ctx, 659.25, 0.07, 0.1, "sine", v * 0.8);
				scheduleTone(ctx, 783.99, 0.14, 0.18, "sine", v * 0.9);
			} else {
				scheduleTone(ctx, 587.33, 0, 0.14, "sine", v * 0.85);
				scheduleTone(ctx, 880, 0.08, 0.22, "sine", v * 0.95);
			}
			break;
		}
	}
}

/**
 * Play a theme sound for `"notify" | "open" | "click" | "success"`.
 * Uses custom uploaded `data:audio/...` URLs when present on `customTheme.soundUrls`,
 * otherwise synthesizes a WebAudio tone matching `customTheme.soundPack`.
 */
export function playThemeSound(type = "notify") {
	const shell = readShellState();
	if (shell.soundOn === false) return false;

	const volume = getEffectiveVolume(shell);
	if (volume <= 0) return false;

	const customTheme = shell.customTheme && typeof shell.customTheme === "object"
		? shell.customTheme
		: null;

	const customUrl = customTheme?.soundUrls?.[type];
	if (typeof customUrl === "string" && customUrl.startsWith("data:audio/")) {
		try {
			const audio = new Audio(customUrl);
			audio.volume = volume;
			audio.play().catch(() => {});
			return true;
		} catch {
			// Fall through to WebAudio synthesis if Audio playback fails
		}
	}

	const ctx = getAudioContext();
	if (!ctx) return false;

	const pack = SOUND_PACKS.includes(customTheme?.soundPack)
		? customTheme.soundPack
		: "default";

	synthesizePackSound(ctx, pack, type, volume);
	return true;
}
