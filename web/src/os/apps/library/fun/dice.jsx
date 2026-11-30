import { useState, useEffect, useRef } from "react";
import "../library-fun.css";

const DICE = [4, 6, 8, 10, 12, 20];
const MAX_HISTORY = 20;

function roll(sides) {
	return Math.floor(Math.random() * sides) + 1;
}

function DiceFace({ sides, value, rolling }) {
	return (
		<div className={`os-fun-dice-face${rolling ? " os-fun-dice-rolling" : ""}`}>
			<span className="os-fun-dice-sides">d{sides}</span>
			<span className="os-fun-dice-value">{value ?? "?"}</span>
		</div>
	);
}

export default function DiceApp({ windowId, props }) {
	const [selectedDie, setSelectedDie] = useState(6);
	const [count, setCount] = useState(1);
	const [results, setResults] = useState([]);
	const [rolling, setRolling] = useState(false);
	const [history, setHistory] = useState([]);
	const prefersReduced = useRef(
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
	const rollTimerRef = useRef(null);

	useEffect(() => {
		return () => { if (rollTimerRef.current) clearTimeout(rollTimerRef.current); };
	}, []);

	const doRoll = () => {
		if (rolling) return;
		const n = Math.min(Math.max(1, count), 10);
		if (prefersReduced.current) {
			const vals = Array.from({ length: n }, () => roll(selectedDie));
			setResults(vals);
			const total = vals.reduce((a, b) => a + b, 0);
			setHistory(h => [
				{ die: selectedDie, count: n, rolls: vals, total, time: Date.now() },
				...h,
			].slice(0, MAX_HISTORY));
		} else {
			setRolling(true);
			setResults([]);
			rollTimerRef.current = setTimeout(() => {
				const vals = Array.from({ length: n }, () => roll(selectedDie));
				setResults(vals);
				const total = vals.reduce((a, b) => a + b, 0);
				setHistory(h => [
					{ die: selectedDie, count: n, rolls: vals, total, time: Date.now() },
					...h,
				].slice(0, MAX_HISTORY));
				setRolling(false);
			}, 600);
		}
	};

	const total = results.reduce((a, b) => a + b, 0);

	return (
		<div className="os-fun-dice">
			<div className="os-fun-dice-controls">
				<div className="os-fun-dice-row">
					{DICE.map(d => (
						<button
							key={d}
							className={`os-fun-btn${selectedDie === d ? " os-fun-btn-active" : ""}`}
							onClick={() => setSelectedDie(d)}
						>
							d{d}
						</button>
					))}
				</div>
				<div className="os-fun-dice-row">
					<label className="os-fun-label">
						Count:
						<input
							type="number" min={1} max={10} value={count}
							onChange={e => setCount(Number(e.target.value))}
							className="os-fun-dice-count"
						/>
					</label>
					<button className="os-fun-btn os-fun-btn-primary" onClick={doRoll} disabled={rolling}>
						{rolling ? "Rolling…" : "Roll!"}
					</button>
				</div>
			</div>

			<div className="os-fun-dice-results">
				{results.length > 0 ? (
					<>
						<div className="os-fun-dice-faces">
							{results.map((v, i) => (
								<DiceFace key={i} sides={selectedDie} value={v} rolling={false} />
							))}
						</div>
						{results.length > 1 && (
							<div className="os-fun-dice-total">Total: {total}</div>
						)}
					</>
				) : rolling ? (
					<div className="os-fun-dice-faces">
						{Array.from({ length: count }).map((_, i) => (
							<DiceFace key={i} sides={selectedDie} value={null} rolling={true} />
						))}
					</div>
				) : (
					<div className="os-fun-dice-empty">Choose a die and roll!</div>
				)}
			</div>

			<div className="os-fun-dice-history">
				<div className="os-fun-dice-history-title">History (last 20)</div>
				{history.length === 0 ? (
					<div className="os-fun-dice-empty">No rolls yet.</div>
				) : (
					<div className="os-fun-dice-history-list">
						{history.map((h, i) => (
							<div key={i} className="os-fun-dice-history-item">
								<span>{h.count}d{h.die}</span>
								<span className="os-fun-dice-history-rolls">[{h.rolls.join(", ")}]</span>
								{h.count > 1 && <span className="os-fun-dice-history-total">= {h.total}</span>}
							</div>
						))}
					</div>
				)}
			</div>
		</div>
	);
}
