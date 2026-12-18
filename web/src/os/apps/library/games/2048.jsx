import { useState, useEffect, useCallback, useRef } from "react";
import "../../library-games.css";
import "../app-css/2048.css";
import { Icon } from "../../../icons/OsIcon.jsx";

const LS_KEY = "mathlabos-game-2048-v1";

function loadBest() {
	try { return parseInt(localStorage.getItem(LS_KEY)) || 0; } catch { return 0; }
}
function saveBest(n) {
	try { localStorage.setItem(LS_KEY, String(n)); } catch {}
}

function emptyBoard() {
	return Array.from({ length: 4 }, () => Array(4).fill(0));
}

function addRandom(board) {
	const empty = [];
	for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!board[r][c]) empty.push([r, c]);
	if (!empty.length) return { board, pos: null };
	const [r, c] = empty[Math.floor(Math.random() * empty.length)];
	const next = board.map(row => [...row]);
	next[r][c] = Math.random() < 0.9 ? 2 : 4;
	return { board: next, pos: [r, c] };
}

function initBoard() {
	let b = emptyBoard();
	b = addRandom(b).board;
	b = addRandom(b).board;
	return b;
}

function slideRow(row) {
	const vals = row.filter(v => v !== 0);
	let score = 0;
	const merged = [];
	const mergeFlags = [];
	let i = 0;
	while (i < vals.length) {
		if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
			merged.push(vals[i] * 2);
			mergeFlags.push(true);
			score += vals[i] * 2;
			i += 2;
		} else {
			merged.push(vals[i]);
			mergeFlags.push(false);
			i++;
		}
	}
	while (merged.length < 4) { merged.push(0); mergeFlags.push(false); }
	return { row: merged, score, mergeFlags };
}

function move(board, dir) {
	let next = board.map(r => [...r]);
	const mergeGrid = Array.from({ length: 4 }, () => Array(4).fill(false));
	let totalScore = 0;
	let moved = false;

	const transpose = m => m[0].map((_, i) => m.map(r => r[i]));
	const flipH     = m => m.map(r => [...r].reverse());

	if (dir === "left") {
		for (let r = 0; r < 4; r++) {
			const { row, score, mergeFlags } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row;
			totalScore += score;
			mergeFlags.forEach((f, c) => { if (f) mergeGrid[r][c] = true; });
		}
	} else if (dir === "right") {
		next = flipH(next);
		for (let r = 0; r < 4; r++) {
			const { row, score, mergeFlags } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row;
			totalScore += score;
			// flipH maps col c back to 3-c in original
			mergeFlags.forEach((f, c) => { if (f) mergeGrid[r][3 - c] = true; });
		}
		next = flipH(next);
	} else if (dir === "up") {
		next = transpose(next);
		for (let r = 0; r < 4; r++) {
			const { row, score, mergeFlags } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row;
			totalScore += score;
			// transpose maps (r,c) back to (c,r) in original
			mergeFlags.forEach((f, c) => { if (f) mergeGrid[c][r] = true; });
		}
		next = transpose(next);
	} else if (dir === "down") {
		next = transpose(next);
		next = flipH(next);
		for (let r = 0; r < 4; r++) {
			const { row, score, mergeFlags } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row;
			totalScore += score;
			// transpose+flipH maps (r,c) back to (3-c,r) in original
			mergeFlags.forEach((f, c) => { if (f) mergeGrid[3 - c][r] = true; });
		}
		next = flipH(next);
		next = transpose(next);
	}
	return { board: next, score: totalScore, moved, mergeGrid };
}

function isGameOver(board) {
	for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
		if (!board[r][c]) return false;
		if (c < 3 && board[r][c] === board[r][c + 1]) return false;
		if (r < 3 && board[r][c] === board[r + 1][c]) return false;
	}
	return true;
}

// Classic 2048 tile palette
const TILE_STYLES = {
	0:     { bg: "transparent", fg: "transparent" },
	2:     { bg: "#eee4da",     fg: "#776e65" },
	4:     { bg: "#ede0c8",     fg: "#776e65" },
	8:     { bg: "#f2b179",     fg: "#f9f6f2" },
	16:    { bg: "#f59563",     fg: "#f9f6f2" },
	32:    { bg: "#f67c5f",     fg: "#f9f6f2" },
	64:    { bg: "#f65e3b",     fg: "#f9f6f2" },
	128:   { bg: "#edcf72",     fg: "#f9f6f2" },
	256:   { bg: "#edcc61",     fg: "#f9f6f2" },
	512:   { bg: "#edc850",     fg: "#f9f6f2" },
	1024:  { bg: "#edc53f",     fg: "#f9f6f2" },
	2048:  { bg: "#edc22e",     fg: "#f9f6f2" },
};

function tileStyle(v) {
	return TILE_STYLES[v] || { bg: "#3c3f45", fg: "#f9f6f2" };
}

export default function Game2048({ windowId, props }) {
	const [board,      setBoard]      = useState(initBoard);
	const [score,      setScore]      = useState(0);
	const [best,       setBest]       = useState(loadBest);
	const [gameOver,   setGameOver]   = useState(false);
	const [won,        setWon]        = useState(false);
	const [keepGoing,  setKeepGoing]  = useState(false);
	// animGrid: { "r-c": "new" | "merge" }
	const [animGrid,   setAnimGrid]   = useState({});
	// delta: { v: number, id: number } – id increments to re-trigger animation key
	const [delta,      setDelta]      = useState({ v: 0, id: 0 });
	const touchRef    = useRef(null);
	const animTimer   = useRef(null);
	const submittedRef = useRef(false);

	useEffect(() => {
		if (!gameOver && !won) return;
		if (submittedRef.current) return;
		submittedRef.current = true;
		fetch("/api/games/score", {
			method: "POST",
			credentials: "same-origin",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ game: "2048", score }),
		}).catch(() => {});
	}, [gameOver, won, score]);

	const restart = useCallback(() => {
		submittedRef.current = false;
		setBoard(initBoard());
		setScore(0);
		setGameOver(false);
		setWon(false);
		setKeepGoing(false);
		setAnimGrid({});
		setDelta({ v: 0, id: 0 });
	}, []);

	const doMove = useCallback((dir) => {
		if (gameOver) return;
		if (won && !keepGoing) return;

		setBoard(prev => {
			const { board: moved, score: gained, moved: didMove, mergeGrid } = move(prev, dir);
			if (!didMove) return prev;

			const { board: withNew, pos } = addRandom(moved);

			// Build animation map
			const ag = {};
			if (pos) ag[`${pos[0]}-${pos[1]}`] = "new";
			for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
				if (mergeGrid[r][c]) ag[`${r}-${c}`] = "merge";
			}
			setAnimGrid(ag);
			if (animTimer.current) clearTimeout(animTimer.current);
			animTimer.current = setTimeout(() => setAnimGrid({}), 320);

			setScore(s => {
				const ns = s + gained;
				if (gained > 0) setDelta(d => ({ v: gained, id: d.id + 1 }));
				setBest(b => {
					const nb = Math.max(b, ns);
					saveBest(nb);
					return nb;
				});
				return ns;
			});

			if (!won && !keepGoing && withNew.some(r => r.some(v => v === 2048))) {
				setWon(true);
			}
			if (isGameOver(withNew)) setGameOver(true);

			return withNew;
		});
	}, [gameOver, won, keepGoing]);

	// Keyboard handling
	useEffect(() => {
		const onKey = (e) => {
			const map = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
			const dir = map[e.key];
			if (!dir) return;
			e.preventDefault();
			doMove(dir);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [doMove]);

	// Cleanup timer on unmount
	useEffect(() => () => {
		if (animTimer.current) clearTimeout(animTimer.current);
	}, []);

	// Touch / swipe support
	const onTouchStart = (e) => {
		touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
	};
	const onTouchEnd = (e) => {
		if (!touchRef.current) return;
		const dx = e.changedTouches[0].clientX - touchRef.current.x;
		const dy = e.changedTouches[0].clientY - touchRef.current.y;
		if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
		if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? "right" : "left");
		else doMove(dy > 0 ? "down" : "up");
		touchRef.current = null;
	};

	const showOverlay = gameOver || (won && !keepGoing);

	return (
		<div
			className="os-game-root g2048-root"
			onTouchStart={onTouchStart}
			onTouchEnd={onTouchEnd}
		>
			{/* ── Header ── */}
			<div className="g2048-header">
				<div className="g2048-title-row">
					<Icon name="game2048" size={22} />
					<span className="g2048-title">2048</span>
				</div>

				<div className="g2048-scores">
					<div className="g2048-score-chip">
						<span className="g2048-score-label">Score</span>
						<span className="g2048-score-value">{score}</span>
						{delta.v > 0 && (
							<span key={delta.id} className="g2048-delta">+{delta.v}</span>
						)}
					</div>
					<div className="g2048-score-chip">
						<span className="g2048-score-label">Best</span>
						<span className="g2048-score-value">{best}</span>
					</div>
				</div>

				<button className="g2048-new-btn" onClick={restart}>New Game</button>
			</div>

			{/* ── Board ── */}
			<div className="g2048-board-wrap">
				<div className="g2048-grid">
					{/* Background ghost cells (16 cells fill the 4×4 grid in order) */}
					{Array.from({ length: 16 }).map((_, i) => (
						<div key={`bg-${i}`} className="g2048-cell-bg" />
					))}

					{/* Tiles – placed explicitly by gridRow / gridColumn, overlapping bg cells */}
					{board.map((row, r) => row.map((val, c) => {
						const { bg, fg } = tileStyle(val);
						const key = `${r}-${c}`;
						const anim = animGrid[key];
						return (
							<div
								key={key}
								className={
									"g2048-tile" +
									(anim === "new"   ? " g2048-tile-new"   : "") +
									(anim === "merge" ? " g2048-tile-merge" : "")
								}
								style={{
									gridRow:    r + 1,
									gridColumn: c + 1,
									background: bg,
									color:      fg,
								}}
								data-val={val}
							>
								{val !== 0 ? val : ""}
							</div>
						);
					}))}
				</div>

				<p className="g2048-hint">Arrow keys or swipe to play</p>
			</div>

			{/* ── Win / Game-over overlay ── */}
			{showOverlay && (
				<div className="g2048-overlay">
					<div className="g2048-overlay-card">
						<div className="g2048-overlay-emoji">
							{won && !gameOver ? "🎉" : "😔"}
						</div>
						<div className="g2048-overlay-title">
							{won && !gameOver ? "You reached 2048!" : "Game Over"}
						</div>
						<div className="g2048-overlay-score">Score: {score}</div>

						{won && !gameOver && (
							<button className="os-game-btn" onClick={() => setKeepGoing(true)}>
								Keep Going
							</button>
						)}
						<button className="os-game-btn" onClick={restart}>
							New Game
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
