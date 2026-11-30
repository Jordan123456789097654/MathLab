import { useState, useEffect, useRef, useCallback } from "react";
import "../library-fun.css";

const PADS = [
	{ name: "Kick",   color: "#e05" },
	{ name: "Snare",  color: "#07c" },
	{ name: "Hi-Hat", color: "#0a8" },
	{ name: "Open HH",color: "#a60" },
	{ name: "Tom 1",  color: "#84c" },
	{ name: "Tom 2",  color: "#c64" },
	{ name: "Clap",   color: "#0bc" },
	{ name: "Rim",    color: "#c80" },
];
const STEPS = 16;

function makeNoise(ctx, duration) {
	const buf = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
	const data = buf.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	return buf;
}

function playSound(ctx, padIdx, vol) {
	const gain = ctx.createGain();
	gain.gain.value = vol * 0.5;
	gain.connect(ctx.destination);
	const t = ctx.currentTime;

	if (padIdx === 0) {
		// Kick
		const osc = ctx.createOscillator();
		osc.type = "sine";
		osc.frequency.setValueAtTime(150, t);
		osc.frequency.exponentialRampToValueAtTime(0.01, t + 0.3);
		gain.gain.setValueAtTime(vol, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
		osc.connect(gain);
		osc.start(t); osc.stop(t + 0.3);
	} else if (padIdx === 1) {
		// Snare: noise + tone
		const src = ctx.createBufferSource();
		src.buffer = makeNoise(ctx, 0.2);
		const filt = ctx.createBiquadFilter();
		filt.type = "bandpass"; filt.frequency.value = 3000;
		src.connect(filt); filt.connect(gain);
		gain.gain.setValueAtTime(vol, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
		src.start(t); src.stop(t + 0.2);
	} else if (padIdx === 2) {
		// Closed hi-hat
		const src = ctx.createBufferSource();
		src.buffer = makeNoise(ctx, 0.05);
		const filt = ctx.createBiquadFilter();
		filt.type = "highpass"; filt.frequency.value = 8000;
		src.connect(filt); filt.connect(gain);
		gain.gain.setValueAtTime(vol * 0.4, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
		src.start(t); src.stop(t + 0.05);
	} else if (padIdx === 3) {
		// Open hi-hat
		const src = ctx.createBufferSource();
		src.buffer = makeNoise(ctx, 0.4);
		const filt = ctx.createBiquadFilter();
		filt.type = "highpass"; filt.frequency.value = 7000;
		src.connect(filt); filt.connect(gain);
		gain.gain.setValueAtTime(vol * 0.4, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
		src.start(t); src.stop(t + 0.4);
	} else if (padIdx === 4 || padIdx === 5) {
		// Tom
		const freq = padIdx === 4 ? 180 : 120;
		const osc = ctx.createOscillator();
		osc.type = "sine";
		osc.frequency.setValueAtTime(freq, t);
		osc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.2);
		gain.gain.setValueAtTime(vol, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
		osc.connect(gain);
		osc.start(t); osc.stop(t + 0.2);
	} else if (padIdx === 6) {
		// Clap: filtered noise burst
		const src = ctx.createBufferSource();
		src.buffer = makeNoise(ctx, 0.1);
		const filt = ctx.createBiquadFilter();
		filt.type = "bandpass"; filt.frequency.value = 1200;
		src.connect(filt); filt.connect(gain);
		gain.gain.setValueAtTime(vol, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
		src.start(t); src.stop(t + 0.1);
	} else {
		// Rim: short mid-noise
		const src = ctx.createBufferSource();
		src.buffer = makeNoise(ctx, 0.03);
		const filt = ctx.createBiquadFilter();
		filt.type = "bandpass"; filt.frequency.value = 2000;
		src.connect(filt); filt.connect(gain);
		gain.gain.setValueAtTime(vol * 0.5, t);
		gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
		src.start(t); src.stop(t + 0.03);
	}
}

const makePattern = () => Array.from({ length: PADS.length }, () => Array(STEPS).fill(false));

export default function DrumsApp({ windowId, props }) {
	const [pattern, setPattern] = useState(makePattern);
	const [playing, setPlaying] = useState(false);
	const [step, setStep] = useState(-1);
	const [bpm, setBpm] = useState(120);
	const ctxRef = useRef(null);
	const timerRef = useRef(null);
	const stepRef = useRef(0);
	const patternRef = useRef(pattern);
	const bpmRef = useRef(bpm);

	useEffect(() => { patternRef.current = pattern; }, [pattern]);
	useEffect(() => { bpmRef.current = bpm; }, [bpm]);

	const getCtx = useCallback(() => {
		if (!ctxRef.current || ctxRef.current.state === "closed") {
			ctxRef.current = new AudioContext();
		}
		return ctxRef.current;
	}, []);

	const startSeq = useCallback(() => {
		const ctx = getCtx();
		if (ctx.state === "suspended") ctx.resume();
		stepRef.current = 0;
		const tick = () => {
			const s = stepRef.current;
			setStep(s);
			const vol = typeof window.mathlabosVolume === "number" ? window.mathlabosVolume : 0.5;
			patternRef.current.forEach((row, pi) => {
				if (row[s]) playSound(ctx, pi, vol);
			});
			stepRef.current = (s + 1) % STEPS;
			const ms = (60 / bpmRef.current / 4) * 1000;
			timerRef.current = setTimeout(tick, ms);
		};
		tick();
	}, [getCtx]);

	const stopSeq = useCallback(() => {
		clearTimeout(timerRef.current);
		setStep(-1);
	}, []);

	useEffect(() => {
		if (playing) startSeq();
		else stopSeq();
	}, [playing]);

	useEffect(() => {
		return () => {
			clearTimeout(timerRef.current);
			if (ctxRef.current) { ctxRef.current.close(); ctxRef.current = null; }
		};
	}, []);

	const toggle = (pi, si) => {
		setPattern(prev => {
			const next = prev.map(r => [...r]);
			next[pi][si] = !next[pi][si];
			return next;
		});
	};

	const padClick = (pi) => {
		const ctx = getCtx();
		if (ctx.state === "suspended") ctx.resume();
		const vol = typeof window.mathlabosVolume === "number" ? window.mathlabosVolume : 0.5;
		playSound(ctx, pi, vol);
	};

	return (
		<div className="os-fun-drums">
			<div className="os-fun-drums-controls">
				<button className="os-fun-btn" onClick={() => setPlaying(p => !p)}>
					{playing ? "Stop" : "Play"}
				</button>
				<button className="os-fun-btn" onClick={() => setPattern(makePattern())}>
					Clear
				</button>
				<label className="os-fun-drums-bpm">
					BPM: {bpm}
					<input
						type="range" min={60} max={180} value={bpm}
						onChange={e => setBpm(Number(e.target.value))}
					/>
				</label>
			</div>
			<div className="os-fun-drums-grid">
				{PADS.map((pad, pi) => (
					<div key={pi} className="os-fun-drums-row">
						<button
							className="os-fun-drums-pad"
							style={{ background: pad.color }}
							onMouseDown={() => padClick(pi)}
						>
							{pad.name}
						</button>
						{pattern[pi].map((on, si) => (
							<button
								key={si}
								className={`os-fun-drums-step${on ? " os-fun-drums-step-on" : ""}${si === step ? " os-fun-drums-step-cur" : ""}${si % 4 === 0 ? " os-fun-drums-step-beat" : ""}`}
								onClick={() => toggle(pi, si)}
								aria-pressed={on}
							/>
						))}
					</div>
				))}
			</div>
		</div>
	);
}
