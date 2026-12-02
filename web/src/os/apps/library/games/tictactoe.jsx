import { useState, useCallback, useEffect, useRef } from "react";
import "../../library-games.css";
import "../app-css/tictactoe.css";
import { Icon } from "../../../icons/OsIcon.jsx";

/* ── Game logic ─────────────────────────────────────────────────────────── */

const LINES = [
  [0,1,2],[3,4,5],[6,7,8],
  [0,3,6],[1,4,7],[2,5,8],
  [0,4,8],[2,4,6],
];

function checkWinner(board) {
  for (const [a,b,c] of LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return null;
}

function getWinLine(board) {
  for (const line of LINES) {
    const [a,b,c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return line;
  }
  return null;
}

function minimax(board, isMax, alpha, beta, depth) {
  const w = checkWinner(board);
  if (w === "O") return 10 - depth;
  if (w === "X") return depth - 10;
  if (board.every(Boolean)) return 0;

  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = "O";
      best = Math.max(best, minimax(board, false, alpha, beta, depth + 1));
      board[i] = null;
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = "X";
      best = Math.min(best, minimax(board, true, alpha, beta, depth + 1));
      board[i] = null;
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }
}

function bestMove(board, difficulty) {
  const empty = board.map((v, i) => v ? null : i).filter(i => i !== null);
  if (empty.length === 0) return -1;

  // Easy: random move
  if (difficulty === "easy") {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Medium: 60% optimal, 40% random
  if (difficulty === "medium" && Math.random() < 0.4) {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Hard (and medium fallthrough): full minimax
  let best = -Infinity;
  let move = empty[0];
  for (const i of empty) {
    board[i] = "O";
    const val = minimax(board, false, -Infinity, Infinity, 0);
    board[i] = null;
    if (val > best) { best = val; move = i; }
  }
  return move;
}

/* ── LocalStorage helpers ────────────────────────────────────────────────── */

const LS_KEY = "mathlabos-tictactoe";

function loadScores() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed === "object" && parsed !== null) return parsed;
    }
  } catch {}
  return { X: 0, O: 0, tie: 0 };
}

function saveScores(scores) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(scores)); } catch {}
}

/* ── Cell component ──────────────────────────────────────────────────────── */

function Cell({ value, index, isWin, isLose, onClick, disabled }) {
  const cls = [
    "ttt-cell",
    value === "X" ? "ttt-cell-x" : value === "O" ? "ttt-cell-o" : "",
    isWin  ? "ttt-cell-win"  : "",
    isLose ? "ttt-cell-lose" : "",
  ].filter(Boolean).join(" ");

  return (
    <button
      className={cls}
      onClick={onClick}
      disabled={disabled}
      aria-label={value ? `Cell ${index + 1}: ${value}` : `Cell ${index + 1}: empty`}
    >
      {value}
    </button>
  );
}

/* ── Main component ──────────────────────────────────────────────────────── */

export default function TicTacToe({ windowId, props }) {
  const [board,      setBoard]      = useState(Array(9).fill(null));
  const [scores,     setScores]     = useState(() => loadScores());
  const [done,       setDone]       = useState(false);
  const [difficulty, setDifficulty] = useState("hard");
  // focused cell index for keyboard nav
  const [focusIdx,   setFocusIdx]   = useState(4);
  const gridRef = useRef(null);

  // persist scores
  useEffect(() => { saveScores(scores); }, [scores]);

  const reset = useCallback(() => {
    setBoard(Array(9).fill(null));
    setDone(false);
    setFocusIdx(4);
  }, []);

  const resetAll = useCallback(() => {
    const fresh = { X: 0, O: 0, tie: 0 };
    setScores(fresh);
    saveScores(fresh);
    setBoard(Array(9).fill(null));
    setDone(false);
    setFocusIdx(4);
  }, []);

  const handleClick = useCallback((i) => {
    setBoard(prev => {
      if (prev[i] || checkWinner(prev) || prev.every(Boolean)) return prev;
      const next = [...prev];
      next[i] = "X";

      const w = checkWinner(next);
      const full = next.every(Boolean);

      if (w || full) {
        setDone(true);
        if (w === "X") setScores(s => { const n = { ...s, X: s.X + 1 }; saveScores(n); return n; });
        else if (full) setScores(s => { const n = { ...s, tie: s.tie + 1 }; saveScores(n); return n; });
        return next;
      }

      // AI move (synchronous, board is small)
      const ai = bestMove([...next], difficulty);
      if (ai >= 0) next[ai] = "O";

      const w2 = checkWinner(next);
      const full2 = next.every(Boolean);
      if (w2 || full2) {
        setDone(true);
        if (w2 === "O") setScores(s => { const n = { ...s, O: s.O + 1 }; saveScores(n); return n; });
        else if (full2) setScores(s => { const n = { ...s, tie: s.tie + 1 }; saveScores(n); return n; });
      }
      return next;
    });
  }, [difficulty]);

  // Keyboard nav on the grid
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;

    function onKeyDown(e) {
      const moves = { ArrowUp: -3, ArrowDown: 3, ArrowLeft: -1, ArrowRight: 1 };
      if (moves[e.key] !== undefined) {
        e.preventDefault();
        setFocusIdx(idx => {
          const next = idx + moves[e.key];
          if (next < 0 || next > 8) return idx;
          // prevent wrapping left/right
          if (e.key === "ArrowLeft" && idx % 3 === 0) return idx;
          if (e.key === "ArrowRight" && idx % 3 === 2) return idx;
          return next;
        });
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!done) handleClick(focusIdx);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        reset();
      }
    }

    el.addEventListener("keydown", onKeyDown);
    return () => el.removeEventListener("keydown", onKeyDown);
  }, [done, focusIdx, handleClick, reset]);

  // Focus the focused cell when focusIdx changes
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const cells = el.querySelectorAll(".ttt-cell");
    if (cells[focusIdx]) cells[focusIdx].focus();
  }, [focusIdx]);

  const w     = checkWinner(board);
  const full  = board.every(Boolean);
  const wLine = getWinLine(board);

  // Which player is "winning" (for score highlight)
  const activeScore = w ? (w === "X" ? "you" : "cpu") : full ? "tie" : "you";

  let statusText  = "Your turn (X)";
  let statusClass = "";
  if (w === "X") { statusText = "You win!"; statusClass = "ttt-status-win"; }
  else if (w === "O") { statusText = "Computer wins"; statusClass = "ttt-status-lose"; }
  else if (full) { statusText = "It's a draw!"; statusClass = "ttt-status-draw"; }

  return (
    <div className="ttt-root">
      {/* Header */}
      <div className="ttt-header">
        <span className="ttt-header-icon">
          <Icon name="tictactoe" size={20} />
        </span>
        <span className="ttt-header-title">Tic-Tac-Toe</span>
        <span
          className="ttt-header-mode"
          title="Difficulty"
          onClick={() =>
            setDifficulty(d =>
              d === "easy" ? "medium" : d === "medium" ? "hard" : "easy"
            )
          }
        >
          {difficulty.charAt(0).toUpperCase() + difficulty.slice(1)}
        </span>
      </div>

      {/* Score bar */}
      <div className="ttt-scorebar">
        <div className={`ttt-score-block${activeScore === "you" && !done ? " ttt-score-active" : ""}`}>
          <span className="ttt-score-label ttt-x">YOU</span>
          <span className="ttt-score-num">{scores.X}</span>
        </div>
        <div className="ttt-score-divider" />
        <div className={`ttt-score-block${activeScore === "tie" ? " ttt-score-active" : ""}`}>
          <span className="ttt-score-label">TIES</span>
          <span className="ttt-score-num">{scores.tie}</span>
        </div>
        <div className="ttt-score-divider" />
        <div className={`ttt-score-block${activeScore === "cpu" ? " ttt-score-active" : ""}`}>
          <span className="ttt-score-label ttt-o">CPU</span>
          <span className="ttt-score-num">{scores.O}</span>
        </div>
      </div>

      {/* Status */}
      <div className={`ttt-status${statusClass ? " " + statusClass : ""}`}>
        {statusText}
      </div>

      {/* Board */}
      <div className="ttt-board-wrap">
        <div
          className="ttt-grid"
          ref={gridRef}
          tabIndex={-1}
          role="grid"
          aria-label="Tic-Tac-Toe board"
        >
          {board.map((cell, i) => {
            const isWin  = !!(wLine && wLine.includes(i) && w === "X");
            const isLose = !!(wLine && wLine.includes(i) && w === "O");
            return (
              <Cell
                key={i}
                index={i}
                value={cell}
                isWin={isWin}
                isLose={isLose}
                disabled={!!cell || !!w || full}
                onClick={() => { setFocusIdx(i); handleClick(i); }}
              />
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="ttt-actions">
        <button className="ttt-btn-new" onClick={reset}>
          New Game
        </button>
        <button
          className="ttt-btn-reset"
          onClick={resetAll}
          title="Reset all scores"
        >
          Reset Scores
        </button>
      </div>

      {/* Keyboard hint */}
      <div className="ttt-kbd-hint">Arrows + Enter/Space to play · N for new game</div>
    </div>
  );
}
