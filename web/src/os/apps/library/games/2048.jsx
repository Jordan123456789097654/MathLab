import { useState, useEffect, useCallback, useRef } from "react";
import "../../library-games.css";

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
	for (let r=0;r<4;r++) for (let c=0;c<4;c++) if (!board[r][c]) empty.push([r,c]);
	if (!empty.length) return board;
	const [r,c] = empty[Math.floor(Math.random()*empty.length)];
	const next = board.map(row => [...row]);
	next[r][c] = Math.random() < 0.9 ? 2 : 4;
	return next;
}

function initBoard() {
	let b = emptyBoard();
	b = addRandom(b);
	b = addRandom(b);
	return b;
}

function slideRow(row) {
	const vals = row.filter(v => v !== 0);
	let score = 0;
	const merged = [];
	let i = 0;
	while (i < vals.length) {
		if (i+1 < vals.length && vals[i] === vals[i+1]) {
			merged.push(vals[i]*2);
			score += vals[i]*2;
			i += 2;
		} else {
			merged.push(vals[i]);
			i++;
		}
	}
	while (merged.length < 4) merged.push(0);
	return { row: merged, score };
}

function move(board, dir) {
	let next = board.map(r => [...r]);
	let totalScore = 0;
	let moved = false;

	const transpose = m => m[0].map((_,i) => m.map(r => r[i]));
	const flipH     = m => m.map(r => [...r].reverse());

	if (dir === "left") {
		for (let r=0;r<4;r++) {
			const { row, score } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row; totalScore += score;
		}
	} else if (dir === "right") {
		next = flipH(next);
		for (let r=0;r<4;r++) {
			const { row, score } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row; totalScore += score;
		}
		next = flipH(next);
	} else if (dir === "up") {
		next = transpose(next);
		for (let r=0;r<4;r++) {
			const { row, score } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row; totalScore += score;
		}
		next = transpose(next);
	} else if (dir === "down") {
		next = transpose(next);
		next = flipH(next);
		for (let r=0;r<4;r++) {
			const { row, score } = slideRow(next[r]);
			if (row.join() !== next[r].join()) moved = true;
			next[r] = row; totalScore += score;
		}
		next = flipH(next);
		next = transpose(next);
	}
	return { board: next, score: totalScore, moved };
}

function isGameOver(board) {
	for (let r=0;r<4;r++) for (let c=0;c<4;c++) {
		if (!board[r][c]) return false;
		if (c<3 && board[r][c]===board[r][c+1]) return false;
		if (r<3 && board[r][c]===board[r+1][c]) return false;
	}
	return true;
}

const TILE_COLORS = {
	0:    ["transparent","transparent"],
	2:    ["#eee4da","#776e65"],
	4:    ["#ede0c8","#776e65"],
	8:    ["#f2b179","#f9f6f2"],
	16:   ["#f59563","#f9f6f2"],
	32:   ["#f67c5f","#f9f6f2"],
	64:   ["#f65e3b","#f9f6f2"],
	128:  ["#edcf72","#f9f6f2"],
	256:  ["#edcc61","#f9f6f2"],
	512:  ["#edc850","#f9f6f2"],
	1024: ["#edc53f","#f9f6f2"],
	2048: ["#edc22e","#f9f6f2"],
};

function tileColor(v) {
	return TILE_COLORS[v] || ["#3c3f45","#f9f6f2"];
}

export default function Game2048({ windowId, props }) {
	const [board,     setBoard]     = useState(initBoard);
	const [score,     setScore]     = useState(0);
	const [best,      setBest]      = useState(loadBest);
	const [gameOver,  setGameOver]  = useState(false);
	const [won,       setWon]       = useState(false);
	const [keepGoing, setKeepGoing] = useState(false);
	const touchRef = useRef(null);

	const restart = useCallback(() => {
		setBoard(initBoard());
		setScore(0);
		setGameOver(false);
		setWon(false);
		setKeepGoing(false);
	}, []);

	const doMove = useCallback((dir) => {
		if (gameOver) return;
		if (won && !keepGoing) return;
		setBoard(prev => {
			const { board: next, score: gained, moved } = move(prev, dir);
			if (!moved) return prev;
			const withNew = addRandom(next);
			setScore(s => {
				const ns = s + gained;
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

	useEffect(() => {
		const onKey = (e) => {
			const map = { ArrowLeft:"left", ArrowRight:"right", ArrowUp:"up", ArrowDown:"down" };
			const dir = map[e.key];
			if (!dir) return;
			e.preventDefault();
			doMove(dir);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [doMove]);

	// Touch/swipe support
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

	return (
		<div className="os-game-root" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
			<div className="os-game-header">
				<div className="os-game-stat">Score: <strong>{score}</strong></div>
				<div className="os-game-title">2048</div>
				<div className="os-game-stat">Best: <strong>{best}</strong></div>
			</div>
			<div style={{ display:"flex", justifyContent:"center", padding:"4px 0 8px" }}>
				<button className="os-game-btn-sm" onClick={restart}>New Game</button>
			</div>

			<div className="os-game-2048-grid">
				{board.map((row, r) => row.map((val, c) => {
					const [bg, fg] = tileColor(val);
					return (
						<div
							key={`${r}-${c}`}
							className="os-game-2048-tile"
							style={{ background: bg, color: fg }}
						>
							{val !== 0 ? val : ""}
						</div>
					);
				}))}
			</div>

			{(gameOver || (won && !keepGoing)) && (
				<div className="os-game-overlay os-game-overlay-sm">
					<div className="os-game-overlay-title">
						{won && !gameOver ? "You reached 2048!" : "Game Over"}
					</div>
					{won && !gameOver && (
						<button className="os-game-btn" onClick={() => setKeepGoing(true)}>
							Keep Going
						</button>
					)}
					<button className="os-game-btn" onClick={restart}>New Game</button>
				</div>
			)}
		</div>
	);
}
