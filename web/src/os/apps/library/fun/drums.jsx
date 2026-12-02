import { useState, useEffect, useRef, useCallback } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/drums.css";

// ── Constants ──────────────────────────────────────────────────────────────

const PADS = [
	{ name: "Kick",    key: "1", color: "#d63060" },
	{ name: "Snare",   key: "2", color: "#0d8fd4" },
	{ name: "Hi-Hat",  key: "3", color: "#0a9e68" },
	{ name: "Open HH", key: "4", color: "#cc7700" },
	{ name: "Tom Hi",  key: "5", color: "#7c44c4" },
	{ name: "Tom Lo",  key: "6", color: "#c44e28" },
	{ name: "Clap",    key: "7", color: "#0094bb" },
	{ name: "Rim",     key: "8", color: "#b88000" },
];

const STEPS       = 16;
const SCHEDAHEAD  = 0.12;  // seconds of lookahead
const LOOKAHEAD   = 25;    // ms between scheduler calls
const LS_KEY      = "mathlabos-drums-pattern";
const LS_BPM_KEY  = "mathlabos-drums-bpm";

// ── Pattern helpers ────────────────────────────────────────────────────────

function makePattern() {
	return Array.from({ length: PADS.length }, () => Array(STEPS).fill(false));
}

function loadPattern() {
	try {
		const raw = localStorage.getItem(LS_KEY);
		if (!raw) return makePattern();
		const p = JSON.parse(raw);
		if (!Array.isArray(p) || p.length !== PADS.length) return makePattern();
		return p.map(row =>
			Array.isArray(row) ? row.slice(0, STEPS).map(Boolean) : Array(STEPS).fill(false)
		);
	} catch {
		return makePattern();
	}
}

function loadBpm() {
	try {
		const v = Number(localStorage.getItem(LS_BPM_KEY));
		if (v >= 60 && v <= 200) return v;
	} catch {}
	return 120;
}

function savePattern(pattern) {
	try { localStorage.setItem(LS_KEY, JSON.stringify(pattern)); } catch {}
}

function saveBpm(bpm) {
	try { localStorage.setItem(LS_BPM_KEY, String(bpm)); } catch {}
}

function randomPattern() {
	const densities = [0.25, 0.20, 0.42, 0.18, 0.15, 0.13, 0.17, 0.12];
	return Array.from({ length: PADS.length }, (_, i) =>
		Array.from({ length: STEPS }, () => Math.random() < (densities[i] ?? 0.15))
	);
}

// ── Audio synthesis ────────────────────────────────────────────────────────

function makeNoise(ctx, duration) {
	const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
	const data = buf.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	return buf;
}

function playSound(ctx, padIdx, startTime, vol) {
	const gain = ctx.createGain();
	gain.connect(ctx.destination);
	const t = Math.max(startTime, ctx.currentTime);

	switch (padIdx) {
		case 0: { // Kick
			const osc = ctx.createOscillator();
			osc.type = "sine";
			osc.frequency.setValueAtTime(150, t);
			osc.frequency.exponentialRampToValueAtTime(0.01, t + 0.3);
			gain.gain.setValueAtTime(vol * 1.2, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
			osc.connect(gain);
			osc.start(t); osc.stop(t + 0.31);
			break;
		}
		case 1: { // Snare
			const src = ctx.createBufferSource();
			src.buffer = makeNoise(ctx, 0.2);
			const filt = ctx.createBiquadFilter();
			filt.type = "bandpass"; filt.frequency.value = 3000; filt.Q.value = 0.8;
			src.connect(filt); filt.connect(gain);
			gain.gain.setValueAtTime(vol, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
			src.start(t); src.stop(t + 0.21);
			break;
		}
		case 2: { // Closed hi-hat
			const src = ctx.createBufferSource();
			src.buffer = makeNoise(ctx, 0.055);
			const filt = ctx.createBiquadFilter();
			filt.type = "highpass"; filt.frequency.value = 8000;
			src.connect(filt); filt.connect(gain);
			gain.gain.setValueAtTime(vol * 0.45, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
			src.start(t); src.stop(t + 0.06);
			break;
		}
		case 3: { // Open hi-hat
			const src = ctx.createBufferSource();
			src.buffer = makeNoise(ctx, 0.42);
			const filt = ctx.createBiquadFilter();
			filt.type = "highpass"; filt.frequency.value = 7000;
			src.connect(filt); filt.connect(gain);
			gain.gain.setValueAtTime(vol * 0.42, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
			src.start(t); src.stop(t + 0.43);
			break;
		}
		case 4:
		case 5: { // Tom Hi / Tom Lo
			const freq = padIdx === 4 ? 180 : 110;
			const osc = ctx.createOscillator();
			osc.type = "sine";
			osc.frequency.setValueAtTime(freq, t);
			osc.frequency.exponentialRampToValueAtTime(freq * 0.4, t + 0.25);
			gain.gain.setValueAtTime(vol, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
			osc.connect(gain);
			osc.start(t); osc.stop(t + 0.26);
			break;
		}
		case 6: { // Clap
			const src = ctx.createBufferSource();
			src.buffer = makeNoise(ctx, 0.1);
			const filt = ctx.createBiquadFilter();
			filt.type = "bandpass"; filt.frequency.value = 1200; filt.Q.value = 0.7;
			src.connect(filt); filt.connect(gain);
			gain.gain.setValueAtTime(vol, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
			src.start(t); src.stop(t + 0.11);
			break;
		}
		default: { // Rim
			const src = ctx.createBufferSource();
			src.buffer = makeNoise(ctx, 0.03);
			const filt = ctx.createBiquadFilter();
			filt.type = "bandpass"; filt.frequency.value = 2000;
			src.connect(filt); filt.connect(gain);
			gain.gain.setValueAtTime(vol * 0.55, t);
			gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
			src.start(t); src.stop(t + 0.04);
		}
	}
}

// ── Component ──────────────────────────────────────────────────────────────

export default function DrumsApp({ windowId, props }) {
	const [pattern,  setPattern]  = useState(loadPattern);
	const [playing,  setPlaying]  = useState(false);
	const [step,     setStep]     = useState(-1);
	const [bpm,      setBpm]      = useState(loadBpm);
	const [flash,    setFlash]    = useState({});   // padIdx -> bool

	// Refs for mutable values used inside the scheduler loop
	const ctxRef         = useRef(null);
	const schedulerRef   = useRef(null);    // setTimeout handle
	const nextNoteRef    = useRef(0);       // audio-clock time of next step
	const curStepRef     = useRef(0);       // step index about to be scheduled
	const patternRef     = useRef(pattern);
	const bpmRef         = useRef(bpm);
	const playingRef     = useRef(false);

	useEffect(() => { patternRef.current = pattern; }, [pattern]);
	useEffect(() => { bpmRef.current = bpm;         }, [bpm]);

	// Persist changes
	useEffect(() => { savePattern(pattern); }, [pattern]);
	useEffect(() => { saveBpm(bpm);         }, [bpm]);

	// ── Audio context (lazy, created on first user gesture) ─────────────────

	const getCtx = useCallback(() => {
		if (!ctxRef.current || ctxRef.current.state === "closed") {
			ctxRef.current = new AudioContext();
		}
		return ctxRef.current;
	}, []);

	// ── Lookahead scheduler ──────────────────────────────────────────────────
	// Avoids setInterval drift by using the audio clock for timing.

	const startSeq = useCallback(() => {
		const ctx = getCtx();
		if (ctx.state === "suspended") ctx.resume();
		playingRef.current = true;
		curStepRef.current = 0;
		nextNoteRef.current = ctx.currentTime + 0.05;

		const schedule = () => {
			const c = ctxRef.current;
			if (!c || !playingRef.current) return;
			const stepTime = 60 / bpmRef.current / 4;  // 16th note duration
			while (nextNoteRef.current < c.currentTime + SCHEDAHEAD) {
				const s = curStepRef.current;
				const t = nextNoteRef.current;
				const vol = typeof window.mathlabosVolume === "number"
					? window.mathlabosVolume : 0.5;
				// Schedule sounds
				patternRef.current.forEach((row, pi) => {
					if (row[s]) playSound(c, pi, t, vol);
				});
				// Schedule the visual playhead update at exactly the right moment
				const visualDelay = Math.max(0, (t - c.currentTime) * 1000);
				const capturedS = s;
				setTimeout(() => {
					if (playingRef.current) setStep(capturedS);
				}, visualDelay);
				curStepRef.current = (s + 1) % STEPS;
				nextNoteRef.current += stepTime;
			}
			schedulerRef.current = setTimeout(schedule, LOOKAHEAD);
		};
		schedule();
	}, [getCtx]);

	const stopSeq = useCallback(() => {
		playingRef.current = false;
		clearTimeout(schedulerRef.current);
		setStep(-1);
	}, []);

	useEffect(() => {
		if (playing) startSeq();
		else stopSeq();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [playing]);

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			playingRef.current = false;
			clearTimeout(schedulerRef.current);
			if (ctxRef.current) {
				ctxRef.current.close();
				ctxRef.current = null;
			}
		};
	}, []);

	// ── Grid interactions ────────────────────────────────────────────────────

	const toggle = useCallback((pi, si) => {
		setPattern(prev => {
			const next = prev.map(r => [...r]);
			next[pi][si] = !next[pi][si];
			return next;
		});
	}, []);

	const triggerPad = useCallback((pi) => {
		const ctx = getCtx();
		if (ctx.state === "suspended") ctx.resume();
		const vol = typeof window.mathlabosVolume === "number" ? window.mathlabosVolume : 0.5;
		playSound(ctx, pi, ctx.currentTime, vol);
		setFlash(f => ({ ...f, [pi]: true }));
		setTimeout(() => setFlash(f => ({ ...f, [pi]: false })), 130);
	}, [getCtx]);

	// ── Keyboard shortcuts ───────────────────────────────────────────────────

	useEffect(() => {
		const onKey = (e) => {
			const tag = e.target?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
			// 1–8 trigger pads
			const idx = parseInt(e.key, 10) - 1;
			if (!isNaN(idx) && idx >= 0 && idx < PADS.length) {
				triggerPad(idx);
				return;
			}
			// Space = play/stop
			if (e.code === "Space") {
				e.preventDefault();
				setPlaying(p => !p);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [triggerPad]);

	// ── Render ───────────────────────────────────────────────────────────────

	return (
		<div className="drum-root">

			{/* Header */}
			<div className="drum-header">
				<div className="drum-header-left">
					<Icon name="drums" size={19} />
					<span className="drum-title">Drum Machine</span>
				</div>

				<div className="drum-controls">
					{/* Play / Stop */}
					<button
						className={`drum-btn drum-play-btn${playing ? " drum-play-active" : ""}`}
						onClick={() => setPlaying(p => !p)}
						title="Play / Stop (Space)"
					>
						{playing ? (
							<svg width="13" height="13" viewBox="0 0 13 13" fill="currentColor" aria-hidden="true">
								<rect x="1.5" y="1.5" width="3.5" height="10" rx="1" />
								<rect x="8"   y="1.5" width="3.5" height="10" rx="1" />
							</svg>
						) : (
							<svg width="13" height="13" viewBox="0 0 13 13" fill="currentColor" aria-hidden="true">
								<polygon points="2,1 12,6.5 2,12" />
							</svg>
						)}
						{playing ? "Stop" : "Play"}
					</button>

					{/* BPM */}
					<div className="drum-bpm-ctrl">
						<span className="drum-bpm-label">BPM</span>
						<span className="drum-bpm-value">{bpm}</span>
						<input
							type="range"
							min={60} max={200} step={1}
							value={bpm}
							onChange={e => setBpm(Number(e.target.value))}
							className="drum-bpm-range"
							aria-label="Tempo in BPM"
						/>
					</div>

					{/* Randomize */}
					<button
						className="drum-btn"
						onClick={() => setPattern(randomPattern())}
						title="Fill grid with a random pattern"
					>
						Randomize
					</button>

					{/* Clear */}
					<button
						className="drum-btn"
						onClick={() => setPattern(makePattern())}
						title="Clear all steps"
					>
						Clear
					</button>
				</div>
			</div>

			{/* Sequencer grid */}
			<div className="drum-grid">
				{PADS.map((pad, pi) => (
					<div key={pi} className="drum-row">

						{/* Instrument trigger pad */}
						<button
							className={`drum-pad${flash[pi] ? " drum-pad-flash" : ""}`}
							style={{ "--pad-color": pad.color }}
							onPointerDown={() => triggerPad(pi)}
							title={`${pad.name} · key ${pad.key}`}
							aria-label={`Trigger ${pad.name}`}
						>
							<span className="drum-pad-key">{pad.key}</span>
							<span className="drum-pad-name">{pad.name}</span>
						</button>

						{/* Step buttons */}
						<div className="drum-steps">
							{pattern[pi].map((on, si) => (
								<button
									key={si}
									className={[
										"drum-step",
										on            ? "drum-step-on"  : "",
										si === step   ? "drum-step-cur" : "",
									].filter(Boolean).join(" ")}
									style={on ? { "--pad-color": pad.color } : undefined}
									onClick={() => toggle(pi, si)}
									aria-pressed={on}
									aria-label={`${pad.name} step ${si + 1}`}
								/>
							))}
						</div>
					</div>
				))}
			</div>

			{/* Footer hint */}
			<div className="drum-footer">
				<span className="drum-hint">
					Keys 1–8 trigger pads · Space play/stop · Click steps to toggle
				</span>
			</div>

		</div>
	);
}
