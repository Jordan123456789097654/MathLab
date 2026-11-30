import { useState, useEffect, useCallback, useRef } from "react";
import "../../library-games.css";

const PRESETS = {
	easy:   { cols: 9,  rows: 9,  mines: 10 },
	medium: { cols: 16, rows: 16, mines: 40 },
};

function buildBoard(cols, rows, mines, safeR, safeC) {
	// Place mines avoiding safe cell and its neighbours
	const avoid = new Set();
	for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) {
		const r = safeR+dr, c = safeC+dc;
		if (r>=0&&r<rows&&c>=0&&c<cols) avoid.add(r*cols+c);
	}
	const all = [];
	for (let i=0;i<rows*cols;i++) if (!avoid.has(i)) all.push(i);
	// Fisher-Yates partial shuffle
	for (let i=all.length-1;i>=all.length-mines;i--) {
		const j = Math.floor(Math.random()*(i+1));
		[all[i],all[j]]=[all[j],all[i]];
	}
	const mineSet = new Set(all.slice(all.length-mines));

	return Array.from({ length: rows }, (_, r) =>
		Array.from({ length: cols }, (_, c) => {
			const mine = mineSet.has(r*cols+c);
			let adj = 0;
			if (!mine) {
				for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) {
					if (!dr&&!dc) continue;
					const nr=r+dr, nc=c+dc;
					if (nr>=0&&nr<rows&&nc>=0&&nc<cols&&mineSet.has(nr*cols+nc)) adj++;
				}
			}
			return { mine, adj, revealed:false, flagged:false };
		})
	);
}

function reveal(board, r, c, rows, cols) {
	const next = board.map(row => row.map(cell => ({ ...cell })));
	const stack = [[r,c]];
	while (stack.length) {
		const [cr,cc] = stack.pop();
		const cell = next[cr][cc];
		if (cell.revealed || cell.flagged) continue;
		cell.revealed = true;
		if (cell.adj === 0 && !cell.mine) {
			for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) {
				if (!dr&&!dc) continue;
				const nr=cr+dr, nc=cc+dc;
				if (nr>=0&&nr<rows&&nc>=0&&nc<cols&&!next[nr][nc].revealed) {
					stack.push([nr,nc]);
				}
			}
		}
	}
	return next;
}

function checkWin(board) {
	return board.every(row => row.every(cell => cell.mine ? true : cell.revealed));
}

export default function Minesweeper({ windowId, props }) {
	const [preset, setPreset]   = useState("easy");
	const [board,  setBoard]    = useState(null);
	const [status, setStatus]   = useState("idle"); // idle | playing | won | lost
	const [flags,  setFlags]    = useState(0);
	const [elapsed,setElapsed]  = useState(0);
	const [firstClick, setFirstClick] = useState(true);
	const timerRef = useRef(null);
	const startTimeRef = useRef(null);

	const { cols, rows, mines } = PRESETS[preset];

	const startTimer = useCallback(() => {
		startTimeRef.current = Date.now();
		timerRef.current = setInterval(() => {
			setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
		}, 500);
	}, []);

	const stopTimer = useCallback(() => {
		if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
	}, []);

	useEffect(() => () => stopTimer(), [stopTimer]);

	const restart = useCallback((p) => {
		stopTimer();
		const pr = p || preset;
		setPreset(pr);
		setBoard(null);
		setStatus("idle");
		setFlags(0);
		setElapsed(0);
		setFirstClick(true);
	}, [preset, stopTimer]);

	const handleReveal = useCallback((r, c) => {
		if (status === "won" || status === "lost") return;
		setBoard(prev => {
			let b = prev;
			if (!b) {
				b = buildBoard(cols, rows, mines, r, c);
				startTimer();
				setStatus("playing");
				setFirstClick(false);
			} else if (firstClick) {
				setFirstClick(false);
			}
			const cell = b[r][c];
			if (cell.revealed || cell.flagged) return b;
			if (cell.mine) {
				// reveal all mines
				const next = b.map(row => row.map(cell2 => ({
					...cell2,
					revealed: cell2.mine ? true : cell2.revealed,
				})));
				stopTimer();
				setStatus("lost");
				return next;
			}
			const next = reveal(b, r, c, rows, cols);
			if (checkWin(next)) { stopTimer(); setStatus("won"); }
			return next;
		});
	}, [status, firstClick, cols, rows, mines, startTimer, stopTimer]);

	const handleFlag = useCallback((e, r, c) => {
		e.preventDefault();
		if (status === "won" || status === "lost") return;
		setBoard(prev => {
			if (!prev) return prev;
			const cell = prev[r][c];
			if (cell.revealed) return prev;
			const next = prev.map(row => row.map(c2 => ({ ...c2 })));
			next[r][c].flagged = !next[r][c].flagged;
			setFlags(f => next[r][c].flagged ? f+1 : f-1);
			return next;
		});
	}, [status]);

	const fmtTime = (s) => {
		const m = Math.floor(s/60);
		const sec = s%60;
		return `${m}:${String(sec).padStart(2,"0")}`;
	};

	return (
		<div className="os-game-root">
			<div className="os-game-header">
				<div className="os-game-stat">💣 {mines - flags}</div>
				<div className="os-game-mine-presets">
					{Object.keys(PRESETS).map(p => (
						<button
							key={p}
							className={`os-game-btn-sm${preset===p?" os-game-btn-active":""}`}
							onClick={() => restart(p)}
						>
							{p}
						</button>
					))}
				</div>
				<div className="os-game-stat">⏱ {fmtTime(elapsed)}</div>
			</div>

			<div className="os-game-mine-face-row">
				<button
					className="os-game-mine-face"
					onClick={() => restart()}
					title="New game"
				>
					{status === "won" ? "😎" : status === "lost" ? "😵" : "🙂"}
				</button>
			</div>

			<div className="os-game-mine-scroll">
				<div
					className="os-game-mine-grid"
					style={{
						gridTemplateColumns: `repeat(${cols}, var(--mine-cell-size, 28px))`,
					}}
				>
					{(board ? board.flat() : Array(rows*cols).fill(null)).map((cell, i) => {
						const r = Math.floor(i/cols), c = i%cols;
						let content = "";
						let cls = "os-game-mine-cell";
						if (!cell || !cell.revealed) {
							cls += " os-game-mine-hidden";
							if (cell && cell.flagged) content = "🚩";
						} else if (cell.mine) {
							cls += " os-game-mine-bomb";
							content = "💥";
						} else {
							cls += " os-game-mine-open";
							if (cell.adj > 0) content = cell.adj;
						}
						return (
							<button
								key={i}
								className={cls}
								data-adj={cell && cell.revealed && !cell.mine ? cell.adj : ""}
								onMouseDown={(e) => { if (e.button === 2) handleFlag(e, r, c); }}
								onContextMenu={(e) => handleFlag(e, r, c)}
								onClick={() => handleReveal(r, c)}
							>
								{content}
							</button>
						);
					})}
				</div>
			</div>

			{(status === "won" || status === "lost") && (
				<div className="os-game-overlay">
					<div className="os-game-overlay-title">
						{status === "won" ? "You Win! 🎉" : "Boom! 💥"}
					</div>
					{status === "won" && (
						<div className="os-game-overlay-hint">Cleared in {fmtTime(elapsed)}</div>
					)}
					<button className="os-game-btn" onClick={() => restart()}>Play Again</button>
				</div>
			)}
		</div>
	);
}
