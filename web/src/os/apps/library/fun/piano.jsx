import { useEffect, useRef, useCallback } from "react";
import "../library-fun.css";

// Two octaves starting at C4
const WHITE_NOTES = [
	{ note: "C4",  key: "a" },
	{ note: "D4",  key: "s" },
	{ note: "E4",  key: "d" },
	{ note: "F4",  key: "f" },
	{ note: "G4",  key: "g" },
	{ note: "A4",  key: "h" },
	{ note: "B4",  key: "j" },
	{ note: "C5",  key: "k" },
	{ note: "D5",  key: "l" },
	{ note: "E5",  key: ";" },
];

const BLACK_NOTES = [
	{ note: "C#4", key: "w", after: 0 },
	{ note: "D#4", key: "e", after: 1 },
	{ note: "F#4", key: "t", after: 3 },
	{ note: "G#4", key: "y", after: 4 },
	{ note: "A#4", key: "u", after: 5 },
	{ note: "C#5", key: "W", after: 7 },
	{ note: "D#5", key: "E", after: 8 },
];

const NOTE_FREQ = {
	"C4": 261.63, "C#4": 277.18, "D4": 293.66, "D#4": 311.13,
	"E4": 329.63, "F4": 349.23, "F#4": 369.99, "G4": 392.00,
	"G#4": 415.30, "A4": 440.00, "A#4": 466.16, "B4": 493.88,
	"C5": 523.25, "C#5": 554.37, "D5": 587.33, "D#5": 622.25, "E5": 659.26,
};

const KEY_TO_NOTE = {};
[...WHITE_NOTES, ...BLACK_NOTES].forEach(({ note, key }) => { KEY_TO_NOTE[key] = note; });

export default function PianoApp({ windowId, props }) {
	const ctxRef = useRef(null);
	const activeRef = useRef({});
	const pressedRef = useRef(new Set());

	const getCtx = useCallback(() => {
		if (!ctxRef.current) {
			ctxRef.current = new AudioContext();
		}
		return ctxRef.current;
	}, []);

	const playNote = useCallback((note) => {
		const freq = NOTE_FREQ[note];
		if (!freq) return;
		if (activeRef.current[note]) return;
		const ctx = getCtx();
		const vol = typeof window.mathlabosVolume === "number" ? window.mathlabosVolume : 0.5;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "triangle";
		osc.frequency.value = freq;
		gain.gain.value = vol * 0.3;
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start();
		activeRef.current[note] = { osc, gain };
	}, [getCtx]);

	const stopNote = useCallback((note) => {
		const nodes = activeRef.current[note];
		if (!nodes) return;
		const { osc, gain } = nodes;
		const ctx = ctxRef.current;
		if (!ctx) return;
		gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
		osc.stop(ctx.currentTime + 0.3);
		delete activeRef.current[note];
	}, []);

	useEffect(() => {
		const onDown = (e) => {
			if (e.repeat) return;
			const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
			const note = KEY_TO_NOTE[k] || KEY_TO_NOTE[e.key];
			if (!note || pressedRef.current.has(note)) return;
			pressedRef.current.add(note);
			playNote(note);
		};
		const onUp = (e) => {
			const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
			const note = KEY_TO_NOTE[k] || KEY_TO_NOTE[e.key];
			if (!note) return;
			pressedRef.current.delete(note);
			stopNote(note);
		};
		window.addEventListener("keydown", onDown);
		window.addEventListener("keyup", onUp);
		return () => {
			window.removeEventListener("keydown", onDown);
			window.removeEventListener("keyup", onUp);
			if (ctxRef.current) { ctxRef.current.close(); ctxRef.current = null; }
		};
	}, [playNote, stopNote]);

	const WHITE_W = 44;
	const WHITE_H = 160;
	const BLACK_W = 28;
	const BLACK_H = 100;

	return (
		<div className="os-fun-piano-wrap">
			<div className="os-fun-piano-hint">
				White keys: A S D F G H J K L ; — Black keys: W E T Y U
			</div>
			<div className="os-fun-piano" style={{ position: "relative", display: "flex", userSelect: "none" }}>
				{WHITE_NOTES.map(({ note, key }, i) => (
					<div
						key={note}
						className="os-fun-piano-white"
						style={{ width: WHITE_W, height: WHITE_H, left: i * WHITE_W }}
						onMouseDown={() => playNote(note)}
						onMouseUp={() => stopNote(note)}
						onMouseLeave={() => stopNote(note)}
					>
						<span className="os-fun-piano-label">{key}</span>
					</div>
				))}
				{BLACK_NOTES.map(({ note, key, after }) => (
					<div
						key={note}
						className="os-fun-piano-black"
						style={{
							position: "absolute",
							width: BLACK_W,
							height: BLACK_H,
							left: (after + 1) * WHITE_W - BLACK_W / 2,
							top: 0,
							zIndex: 2,
						}}
						onMouseDown={(e) => { e.stopPropagation(); playNote(note); }}
						onMouseUp={(e) => { e.stopPropagation(); stopNote(note); }}
						onMouseLeave={() => stopNote(note)}
					>
						<span className="os-fun-piano-label os-fun-piano-label-black">{key}</span>
					</div>
				))}
			</div>
			<div className="os-fun-piano-notes">
				{WHITE_NOTES.map(({ note }, i) => (
					<span key={note} style={{ display: "inline-block", width: WHITE_W, textAlign: "center", fontSize: 10 }}>
						{note}
					</span>
				))}
			</div>
		</div>
	);
}
