import { useState, useEffect, useCallback } from "react";
import "../library-fun.css";

const STORAGE_KEY = "mathlabos-puzzle-v1";

function loadBest() {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		return raw ? JSON.parse(raw) : {};
	} catch { return {}; }
}

function saveBest(best) {
	try { localStorage.setItem(STORAGE_KEY, JSON.stringify(best)); } catch {}
}

function isSolvable(tiles, size) {
	const flat = tiles.filter(t => t !== 0);
	let inversions = 0;
	for (let i = 0; i < flat.length; i++) {
		for (let j = i + 1; j < flat.length; j++) {
			if (flat[i] > flat[j]) inversions++;
		}
	}
	const blankRow = Math.floor(tiles.indexOf(0) / size);
	if (size % 2 === 1) return inversions % 2 === 0;
	const rowFromBottom = size - blankRow;
	if (rowFromBottom % 2 === 0) return inversions % 2 === 1;
	return inversions % 2 === 0;
}

function shuffle(size) {
	const n = size * size;
	let tiles;
	do {
		tiles = Array.from({ length: n }, (_, i) => i);
		for (let i = tiles.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[tiles[i], tiles[j]] = [tiles[j], tiles[i]];
		}
	} while (!isSolvable(tiles, size));
	return tiles;
}

function isSolved(tiles) {
	for (let i = 0; i < tiles.length - 1; i++) {
		if (tiles[i] !== i + 1) return false;
	}
	return tiles[tiles.length - 1] === 0;
}

export default function PuzzleApp({ windowId, props }) {
	const [size, setSize] = useState(3);
	const [tiles, setTiles] = useState(() => shuffle(3));
	const [moves, setMoves] = useState(0);
	const [won, setWon] = useState(false);
	const [best, setBest] = useState(loadBest);

	const reset = useCallback((s) => {
		const sz = s ?? size;
		setSize(sz);
		setTiles(shuffle(sz));
		setMoves(0);
		setWon(false);
	}, [size]);

	const move = useCallback((idx) => {
		if (won) return;
		setTiles(prev => {
			const blank = prev.indexOf(0);
			const br = Math.floor(blank / size);
			const bc = blank % size;
			const tr = Math.floor(idx / size);
			const tc = idx % size;
			const adjacent =
				(br === tr && Math.abs(bc - tc) === 1) ||
				(bc === tc && Math.abs(br - tr) === 1);
			if (!adjacent) return prev;
			const next = [...prev];
			[next[blank], next[idx]] = [next[idx], next[blank]];
			return next;
		});
		setMoves(m => m + 1);
	}, [won, size]);

	useEffect(() => {
		if (moves > 0 && isSolved(tiles)) {
			setWon(true);
			const key = String(size);
			setBest(prev => {
				const updated = { ...prev };
				if (!updated[key] || moves < updated[key]) {
					updated[key] = moves;
					saveBest(updated);
				}
				return updated;
			});
		}
	}, [tiles, moves, size]);

	useEffect(() => {
		const handler = (e) => {
			if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
			e.preventDefault();
			const blank = tiles.indexOf(0);
			const br = Math.floor(blank / size);
			const bc = blank % size;
			let target = -1;
			if (e.key === "ArrowUp"    && br < size - 1) target = blank + size;
			if (e.key === "ArrowDown"  && br > 0)        target = blank - size;
			if (e.key === "ArrowLeft"  && bc < size - 1) target = blank + 1;
			if (e.key === "ArrowRight" && bc > 0)        target = blank - 1;
			if (target >= 0) move(target);
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, [tiles, size, move]);

	const tileSize = size === 3 ? 110 : 80;
	const gap = 4;
	const boardSize = size * tileSize + (size - 1) * gap;

	return (
		<div className="os-fun-puzzle">
			<div className="os-fun-puzzle-controls">
				<button
					className={`os-fun-btn${size === 3 ? " os-fun-btn-active" : ""}`}
					onClick={() => reset(3)}
				>
					3x3
				</button>
				<button
					className={`os-fun-btn${size === 4 ? " os-fun-btn-active" : ""}`}
					onClick={() => reset(4)}
				>
					4x4
				</button>
				<button className="os-fun-btn" onClick={() => reset()}>Shuffle</button>
				<span className="os-fun-puzzle-moves">Moves: {moves}</span>
				{best[String(size)] && (
					<span className="os-fun-puzzle-best">Best: {best[String(size)]}</span>
				)}
			</div>

			{won && (
				<div className="os-fun-puzzle-win">
					Solved in {moves} moves!{" "}
					{best[String(size)] === moves ? " New best!" : ""}
				</div>
			)}

			<div
				className="os-fun-puzzle-board"
				style={{
					width: boardSize,
					height: boardSize,
					gap,
					display: "grid",
					gridTemplateColumns: `repeat(${size}, ${tileSize}px)`,
				}}
			>
				{tiles.map((val, idx) => (
					val === 0 ? (
						<div key={idx} className="os-fun-puzzle-empty" style={{ width: tileSize, height: tileSize }} />
					) : (
						<button
							key={idx}
							className="os-fun-puzzle-tile"
							style={{ width: tileSize, height: tileSize }}
							onClick={() => move(idx)}
						>
							{val}
						</button>
					)
				))}
			</div>
			<div className="os-fun-puzzle-hint">Use arrow keys or click tiles to move.</div>
		</div>
	);
}
