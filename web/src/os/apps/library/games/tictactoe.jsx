import { useState, useCallback } from "react";
import "../../library-games.css";

// Minimax with alpha-beta for unbeatable AI
function winner(board) {
	const lines = [
		[0,1,2],[3,4,5],[6,7,8],
		[0,3,6],[1,4,7],[2,5,8],
		[0,4,8],[2,4,6],
	];
	for (const [a,b,c] of lines) {
		if (board[a] && board[a]===board[b] && board[a]===board[c]) return board[a];
	}
	return null;
}

function minimax(board, isMax, alpha, beta) {
	const w = winner(board);
	if (w === "O") return 10;
	if (w === "X") return -10;
	if (board.every(Boolean)) return 0;

	if (isMax) {
		let best = -Infinity;
		for (let i=0;i<9;i++) {
			if (board[i]) continue;
			board[i] = "O";
			const val = minimax(board, false, alpha, beta);
			board[i] = null;
			best = Math.max(best, val);
			alpha = Math.max(alpha, best);
			if (beta <= alpha) break;
		}
		return best;
	} else {
		let best = Infinity;
		for (let i=0;i<9;i++) {
			if (board[i]) continue;
			board[i] = "X";
			const val = minimax(board, true, alpha, beta);
			board[i] = null;
			best = Math.min(best, val);
			beta = Math.min(beta, best);
			if (beta <= alpha) break;
		}
		return best;
	}
}

function bestMove(board) {
	let best = -Infinity, move = -1;
	for (let i=0;i<9;i++) {
		if (board[i]) continue;
		board[i] = "O";
		const val = minimax(board, false, -Infinity, Infinity);
		board[i] = null;
		if (val > best) { best = val; move = i; }
	}
	return move;
}

function winLine(board) {
	const lines = [
		[0,1,2],[3,4,5],[6,7,8],
		[0,3,6],[1,4,7],[2,5,8],
		[0,4,8],[2,4,6],
	];
	for (const line of lines) {
		const [a,b,c] = line;
		if (board[a] && board[a]===board[b] && board[a]===board[c]) return line;
	}
	return null;
}

export default function TicTacToe({ windowId, props }) {
	const [board,   setBoard]   = useState(Array(9).fill(null));
	const [xTurn,   setXTurn]   = useState(true);
	const [scores,  setScores]  = useState({ X: 0, O: 0, tie: 0 });
	const [done,    setDone]    = useState(false);

	const reset = useCallback(() => {
		setBoard(Array(9).fill(null));
		setXTurn(true);
		setDone(false);
	}, []);

	const handleClick = useCallback((i) => {
		if (done) return;
		setBoard(prev => {
			if (prev[i] || winner(prev) || prev.every(Boolean)) return prev;
			const next = [...prev];
			next[i] = "X";
			const w = winner(next);
			const full = next.every(Boolean);
			if (w) {
				setDone(true);
				setScores(s => ({ ...s, X: s.X+1 }));
				return next;
			}
			if (full) {
				setDone(true);
				setScores(s => ({ ...s, tie: s.tie+1 }));
				return next;
			}
			// AI move
			const ai = bestMove(next);
			if (ai >= 0) next[ai] = "O";
			const w2 = winner(next);
			const full2 = next.every(Boolean);
			if (w2) {
				setDone(true);
				setScores(s => ({ ...s, O: s.O+1 }));
			} else if (full2) {
				setDone(true);
				setScores(s => ({ ...s, tie: s.tie+1 }));
			}
			return next;
		});
	}, [done]);

	const w = winner(board);
	const full = board.every(Boolean);
	const wLine = winLine(board);

	let statusText = xTurn ? "Your turn (X)" : "Computer thinking…";
	if (w === "X") statusText = "You win! 🎉";
	else if (w === "O") statusText = "Computer wins 🤖";
	else if (full) statusText = "It's a draw!";

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">You: <strong>{scores.X}</strong></div>
				<div className="os-game-title">Tic-Tac-Toe</div>
				<div className="os-game-stat">CPU: <strong>{scores.O}</strong></div>
			</div>

			<div className="os-game-ttt-status">{statusText}</div>

			<div className="os-game-ttt-grid">
				{board.map((cell, i) => {
					const isWin = wLine && wLine.includes(i);
					return (
						<button
							key={i}
							className={`os-game-ttt-cell${isWin ? " os-game-ttt-win" : ""}${cell === "X" ? " os-game-ttt-x" : cell === "O" ? " os-game-ttt-o" : ""}`}
							onClick={() => handleClick(i)}
							disabled={!!cell || !!w || full}
						>
							{cell}
						</button>
					);
				})}
			</div>

			<div className="os-game-ttt-actions">
				<button className="os-game-btn-sm" onClick={reset}>New Game</button>
				<div className="os-game-stat" style={{ fontSize:"12px", color:"var(--os-text-muted)" }}>
					Ties: {scores.tie}
				</div>
			</div>
		</div>
	);
}
