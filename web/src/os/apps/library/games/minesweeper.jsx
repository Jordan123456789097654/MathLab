import { useState, useEffect, useCallback, useRef } from "react";
import { Icon } from "../../../icons/OsIcon.jsx";
import "../app-css/minesweeper.css";

const PRESETS = {
  easy:   { cols: 9,  rows: 9,  mines: 10, label: "Easy",   cellSize: "30px" },
  medium: { cols: 16, rows: 16, mines: 40, label: "Medium",  cellSize: "26px" },
};

/* ── Game logic ─────────────────────────────────────────────────────────────── */

function buildBoard(cols, rows, mines, safeR, safeC) {
  const avoid = new Set();
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const r = safeR + dr, c = safeC + dc;
    if (r >= 0 && r < rows && c >= 0 && c < cols) avoid.add(r * cols + c);
  }
  const all = [];
  for (let i = 0; i < rows * cols; i++) if (!avoid.has(i)) all.push(i);
  for (let i = all.length - 1; i >= all.length - mines; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const mineSet = new Set(all.slice(all.length - mines));
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const mine = mineSet.has(r * cols + c);
      let adj = 0;
      if (!mine) {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && mineSet.has(nr * cols + nc)) adj++;
        }
      }
      return { mine, adj, revealed: false, flagged: false, exploded: false };
    })
  );
}

function revealCells(board, r, c, rows, cols) {
  const next = board.map(row => row.map(cell => ({ ...cell })));
  const stack = [[r, c]];
  while (stack.length) {
    const [cr, cc] = stack.pop();
    const cell = next[cr][cc];
    if (cell.revealed || cell.flagged) continue;
    cell.revealed = true;
    if (cell.adj === 0 && !cell.mine) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = cr + dr, nc = cc + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !next[nr][nc].revealed) {
          stack.push([nr, nc]);
        }
      }
    }
  }
  return next;
}

function checkWin(board) {
  return board.every(row => row.every(cell => cell.mine ? true : cell.revealed));
}

function fmtTime(s) {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/* ── Component ──────────────────────────────────────────────────────────────── */

export default function Minesweeper({ windowId, props }) {
  const [preset, setPreset]     = useState("easy");
  const [board,  setBoard]      = useState(null);
  const [status, setStatus]     = useState("idle"); // idle | playing | won | lost
  const [flags,  setFlags]      = useState(0);
  const [elapsed, setElapsed]   = useState(0);
  const [cursor, setCursor]     = useState({ r: 0, c: 0 });
  const [newBest, setNewBest]   = useState(false);
  const [bestTimes, setBestTimes] = useState(() => {
    try { return JSON.parse(localStorage.getItem("mathlabos-minesweeper-best")) || {}; }
    catch { return {}; }
  });

  const timerRef      = useRef(null);
  const startTimeRef  = useRef(null);
  const gridScrollRef = useRef(null);

  const { cols, rows, mines, cellSize } = PRESETS[preset];

  /* ── Timer ── */

  const stopTimer = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  const startTimer = useCallback(() => {
    startTimeRef.current = Date.now();
    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 500);
  }, []);

  useEffect(() => () => stopTimer(), [stopTimer]);

  /* ── Restart ── */

  const restart = useCallback((p) => {
    stopTimer();
    const pr = p != null ? p : preset;
    setPreset(pr);
    setBoard(null);
    setStatus("idle");
    setFlags(0);
    setElapsed(0);
    setCursor({ r: 0, c: 0 });
    setNewBest(false);
  }, [preset, stopTimer]);

  /* ── Save best time on win ── */

  useEffect(() => {
    if (status !== "won") return;
    const prev = bestTimes;
    if (prev[preset] === undefined || elapsed < prev[preset]) {
      const next = { ...prev, [preset]: elapsed };
      setBestTimes(next);
      setNewBest(true);
      try { localStorage.setItem("mathlabos-minesweeper-best", JSON.stringify(next)); } catch {}
    }
    const base = preset === "medium" ? 600 : 300;
    const score = Math.max(100, base - elapsed);
    fetch("/api/games/score", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game: "minesweeper", score }),
    }).catch(() => {});
    // intentionally only on status change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  /* ── Reveal ── */

  const handleReveal = useCallback((r, c) => {
    if (status === "won" || status === "lost") return;
    setBoard(prev => {
      let b = prev;
      if (!b) {
        b = buildBoard(cols, rows, mines, r, c);
        startTimer();
        setStatus("playing");
      }
      const cell = b[r][c];
      if (cell.revealed || cell.flagged) return b;
      if (cell.mine) {
        const next = b.map((row, ri) => row.map((cell2, ci) => ({
          ...cell2,
          revealed: cell2.mine ? true : cell2.revealed,
          exploded: ri === r && ci === c,
        })));
        stopTimer();
        setStatus("lost");
        return next;
      }
      const next = revealCells(b, r, c, rows, cols);
      if (checkWin(next)) { stopTimer(); setStatus("won"); }
      return next;
    });
  }, [status, cols, rows, mines, startTimer, stopTimer]);

  /* ── Flag ── */

  const doFlag = useCallback((r, c) => {
    if (status === "won" || status === "lost") return;
    setBoard(prev => {
      if (!prev) return prev;
      const cell = prev[r][c];
      if (cell.revealed) return prev;
      const next = prev.map(row => row.map(c2 => ({ ...c2 })));
      next[r][c].flagged = !next[r][c].flagged;
      setFlags(f => next[r][c].flagged ? f + 1 : f - 1);
      return next;
    });
  }, [status]);

  const handleContextMenu = useCallback((e, r, c) => {
    e.preventDefault();
    doFlag(r, c);
  }, [doFlag]);

  /* ── Keyboard navigation ── */

  const handleKeyDown = useCallback((e) => {
    const { r, c } = cursor;
    switch (e.key) {
      case "ArrowUp":
        e.preventDefault();
        setCursor({ r: Math.max(0, r - 1), c });
        break;
      case "ArrowDown":
        e.preventDefault();
        setCursor({ r: Math.min(rows - 1, r + 1), c });
        break;
      case "ArrowLeft":
        e.preventDefault();
        setCursor({ r, c: Math.max(0, c - 1) });
        break;
      case "ArrowRight":
        e.preventDefault();
        setCursor({ r, c: Math.min(cols - 1, c + 1) });
        break;
      case " ":
      case "Enter":
        e.preventDefault();
        handleReveal(r, c);
        break;
      case "f":
      case "F":
        e.preventDefault();
        doFlag(r, c);
        break;
      case "r":
      case "R":
        e.preventDefault();
        restart();
        break;
      default:
        break;
    }
  }, [cursor, rows, cols, handleReveal, doFlag, restart]);

  /* ── Clamp cursor when preset changes ── */

  useEffect(() => {
    setCursor(prev => ({
      r: Math.min(prev.r, rows - 1),
      c: Math.min(prev.c, cols - 1),
    }));
  }, [rows, cols]);

  /* ── Render ── */

  const flatCells = board ? board.flat() : Array(rows * cols).fill(null);
  const minesLeft = mines - flags;

  return (
    <div className="ms-root">

      {/* ── Header ── */}
      <div className="ms-header">
        <div className="ms-brand">
          <span className="ms-brand-icon"><Icon name="minesweeper" size={18} /></span>
          <span className="ms-title">Minesweeper</span>
        </div>

        <div className="ms-presets">
          {Object.entries(PRESETS).map(([key, cfg]) => (
            <button
              key={key}
              className={"ms-preset-btn" + (preset === key ? " ms-preset-active" : "")}
              onClick={() => restart(key)}
            >
              {cfg.label}
            </button>
          ))}
        </div>

        <div className="ms-stats">
          <span className="ms-stat ms-stat-mines">
            <span className="ms-stat-icon">🚩</span>
            <span className="ms-stat-val">{minesLeft < 0 ? 0 : minesLeft}</span>
          </span>
          <span className="ms-stat ms-stat-time">
            <span className="ms-stat-icon">⏱</span>
            <span className="ms-stat-val">{fmtTime(elapsed)}</span>
          </span>
        </div>
      </div>

      {/* ── Face row ── */}
      <div className="ms-face-row">
        <button
          className={"ms-face" + (status === "won" ? " ms-face-won" : status === "lost" ? " ms-face-lost" : "")}
          onClick={() => restart()}
          title="New game (R)"
          aria-label="New game"
        >
          <span className="ms-face-emoji">
            {status === "won" ? "😎" : status === "lost" ? "😵" : "🙂"}
          </span>
        </button>
        {bestTimes[preset] !== undefined && (
          <span className="ms-best-time">
            Best: {fmtTime(bestTimes[preset])}
          </span>
        )}
      </div>

      {/* ── Grid ── */}
      <div
        className="ms-scroll"
        ref={gridScrollRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-label="Minesweeper board — arrows to move, Space/Enter to reveal, F to flag, R to restart"
      >
        <div
          className="ms-grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, ${cellSize})`,
          }}
        >
          {flatCells.map((cell, i) => {
            const r = Math.floor(i / cols);
            const c = i % cols;
            const isCursor = cursor.r === r && cursor.c === c;
            const revealed = cell?.revealed;
            const flagged  = cell?.flagged;
            const isMine   = revealed && cell?.mine;
            const isOpen   = revealed && !cell?.mine;

            let cls = "ms-cell";
            let content = null;
            let dataAdj = "";

            if (!revealed) {
              cls += " ms-cell-hidden";
              if (flagged) {
                cls += " ms-cell-flagged";
                content = "🚩";
              }
            } else if (isMine) {
              cls += " ms-cell-mine";
              if (cell.exploded) cls += " ms-cell-exploded";
              content = cell.exploded ? "💥" : "💣";
            } else if (isOpen) {
              cls += " ms-cell-open";
              if (cell.adj > 0) {
                content = cell.adj;
                dataAdj = String(cell.adj);
              }
            }

            if (isCursor) cls += " ms-cell-cursor";

            return (
              <button
                key={i}
                className={cls}
                data-adj={dataAdj}
                onClick={() => handleReveal(r, c)}
                onContextMenu={(e) => handleContextMenu(e, r, c)}
                onMouseDown={(e) => { if (e.button === 2) handleContextMenu(e, r, c); }}
              >
                {content}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Win / Loss overlay ── */}
      {(status === "won" || status === "lost") && (
        <div className="ms-overlay">
          <div className="ms-overlay-card">
            <div className="ms-overlay-emoji">
              {status === "won" ? "🎉" : "💥"}
            </div>
            <div className="ms-overlay-title">
              {status === "won" ? "You Win!" : "Game Over"}
            </div>
            {status === "won" && (
              <div className="ms-overlay-time">Cleared in {fmtTime(elapsed)}</div>
            )}
            {newBest && (
              <div className="ms-overlay-best">New best time!</div>
            )}
            <button className="ms-btn-play" onClick={() => restart()}>
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
