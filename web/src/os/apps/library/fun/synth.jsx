import { useRef, useCallback, useState, useEffect } from "react";
import "../library-fun.css";

const WAVEFORMS = ["sine", "square", "sawtooth", "triangle"];
const WAVEFORM_LABELS = { sine: "Sine", square: "Square", sawtooth: "Saw", triangle: "Triangle" };

const KEY_NOTES = [
	{ note: "C4",  key: "a", black: false },
	{ note: "C#4", key: "w", black: true  },
	{ note: "D4",  key: "s", black: false },
	{ note: "D#4", key: "e", black: true  },
	{ note: "E4",  key: "d", black: false },
	{ note: "F4",  key: "f", black: false },
	{ note: "F#4", key: "t", black: true  },
	{ note: "G4",  key: "g", black: false },
	{ note: "G#4", key: "y", black: true  },
	{ note: "A4",  key: "h", black: false },
	{ note: "A#4", key: "u", black: true  },
	{ note: "B4",  key: "j", black: false },
	{ note: "C5",  key: "k", black: false },
];

const FREQ = {
	"C4": 261.63, "C#4": 277.18, "D4": 293.66, "D#4": 311.13,
	"E4": 329.63, "F4": 349.23, "F#4": 369.99, "G4": 392.00,
	"G#4": 415.30, "A4": 440.00, "A#4": 466.16, "B4": 493.88,
	"C5": 523.25,
};

const KEY_MAP = {};
KEY_NOTES.forEach(({ note, key }) => { KEY_MAP[key] = note; });

export default function SynthApp({ windowId, props }) {
	const ctxRef = useRef(null);
	const activeRef = useRef({});
	const [wave, setWave] = useState("sawtooth");
	const [attack, setAttack] = useState(0.05);
	const [release, setRelease] = useState(0.3);
	const waveRef = useRef(wave);
	const attackRef = useRef(attack);
	const releaseRef = useRef(release);
	useEffect(() => { waveRef.current = wave; }, [wave]);
	useEffect(() => { attackRef.current = attack; }, [attack]);
	useEffect(() => { releaseRef.current = release; }, [release]);

	const getCtx = useCallback(() => {
		if (!ctxRef.current || ctxRef.current.state === "closed") {
			ctxRef.current = new AudioContext();
		}
		return ctxRef.current;
	}, []);

	const playNote = useCallback((note) => {
		if (activeRef.current[note]) return;
		const ctx = getCtx();
		if (ctx.state === "suspended") ctx.resume();
		const vol = typeof window.mathlabosVolume === "number" ? window.mathlabosVolume : 0.5;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = waveRef.current;
		osc.frequency.value = FREQ[note] || 440;
		gain.gain.setValueAtTime(0, ctx.currentTime);
		gain.gain.linearRampToValueAtTime(vol * 0.4, ctx.currentTime + attackRef.current);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start();
		activeRef.current[note] = { osc, gain };
	}, [getCtx]);

	const stopNote = useCallback((note) => {
		const nodes = activeRef.current[note];
		if (!nodes) return;
		const ctx = ctxRef.current;
		if (!ctx) return;
		const { osc, gain } = nodes;
		const t = ctx.currentTime;
		gain.gain.cancelScheduledValues(t);
		gain.gain.setValueAtTime(gain.gain.value, t);
		gain.gain.linearRampToValueAtTime(0, t + releaseRef.current);
		osc.stop(t + releaseRef.current + 0.05);
		delete activeRef.current[note];
	}, []);

	useEffect(() => {
		const down = (e) => {
			if (e.repeat) return;
			const note = KEY_MAP[e.key.toLowerCase()];
			if (note) playNote(note);
		};
		const up = (e) => {
			const note = KEY_MAP[e.key.toLowerCase()];
			if (note) stopNote(note);
		};
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			if (ctxRef.current) { ctxRef.current.close(); ctxRef.current = null; }
		};
	}, [playNote, stopNote]);

	const WHITE_W = 48;
	const WHITE_H = 140;
	const BLACK_W = 30;
	const BLACK_H = 88;
	const whites = KEY_NOTES.filter(n => !n.black);
	const blacks = KEY_NOTES.filter(n => n.black);

	return (
		<div className="os-fun-synth">
			<div className="os-fun-synth-controls">
				<div className="os-fun-synth-row">
					<span className="os-fun-label">Waveform</span>
					{WAVEFORMS.map(w => (
						<button
							key={w}
							className={`os-fun-btn${wave === w ? " os-fun-btn-active" : ""}`}
							onClick={() => setWave(w)}
						>
							{WAVEFORM_LABELS[w]}
						</button>
					))}
				</div>
				<div className="os-fun-synth-row">
					<label className="os-fun-label">Attack {attack.toFixed(2)}s
						<input type="range" min={0.001} max={2} step={0.001} value={attack}
							onChange={e => setAttack(Number(e.target.value))} />
					</label>
					<label className="os-fun-label">Release {release.toFixed(2)}s
						<input type="range" min={0.05} max={3} step={0.01} value={release}
							onChange={e => setRelease(Number(e.target.value))} />
					</label>
				</div>
			</div>
			<div className="os-fun-piano-hint">Keys: A W S E D F T G Y H U J K</div>
			<div className="os-fun-piano" style={{ position: "relative", display: "flex" }}>
				{whites.map(({ note, key }, i) => (
					<div
						key={note}
						className="os-fun-piano-white"
						style={{ width: WHITE_W, height: WHITE_H }}
						onMouseDown={() => playNote(note)}
						onMouseUp={() => stopNote(note)}
						onMouseLeave={() => stopNote(note)}
					>
						<span className="os-fun-piano-label">{key}</span>
					</div>
				))}
				{blacks.map(({ note, key }) => {
					// find position based on white key index
					const noteBase = note.replace("#", "").replace(/\d/, "");
					const oct = note.match(/\d/)[0];
					const whiteNote = noteBase + oct;
					const wi = whites.findIndex(n => n.note === whiteNote);
					return (
						<div
							key={note}
							className="os-fun-piano-black"
							style={{
								position: "absolute",
								width: BLACK_W,
								height: BLACK_H,
								left: (wi + 1) * WHITE_W - BLACK_W / 2,
								top: 0,
								zIndex: 2,
							}}
							onMouseDown={e => { e.stopPropagation(); playNote(note); }}
							onMouseUp={e => { e.stopPropagation(); stopNote(note); }}
							onMouseLeave={() => stopNote(note)}
						>
							<span className="os-fun-piano-label os-fun-piano-label-black">{key}</span>
						</div>
					);
				})}
			</div>
		</div>
	);
}
