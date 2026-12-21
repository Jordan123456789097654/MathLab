import { useEffect, useMemo, useState } from "react";

function playerUsername(p) {
	if (!p) return "";
	return typeof p === "string" ? p : p.username || "";
}

function getMyIndex(room, username, isSpectator) {
	if (isSpectator) return -1;
	const players = room?.players || [];
	return players.findIndex((p) => playerUsername(p) === username);
}

/* -------------------------------------------------------------------------- */
/* 1. CHECKERS                                                                */
/* -------------------------------------------------------------------------- */
export function CheckersView({ room, state, username, isSpectator, onAction }) {
	const [selected, setSelected] = useState(null);
	const myIdx = getMyIndex(room, username, isSpectator);
	const myColor = myIdx === 0 ? "r" : myIdx === 1 ? "w" : null;
	const turn = state?.turn === "w" || state?.turn === 1 ? "w" : "r";
	const isMyTurn = !isSpectator && myColor === turn && room?.status === "active";

	const board = useMemo(() => {
		if (Array.isArray(state?.board) && state.board.length === 8) return state.board;
		const b = Array.from({ length: 8 }, () => Array(8).fill(null));
		for (let r = 0; r < 8; r++) {
			for (let c = 0; c < 8; c++) {
				if ((r + c) % 2 === 1) {
					if (r < 3) b[r][c] = "w";
					else if (r > 4) b[r][c] = "r";
				}
			}
		}
		return b;
	}, [state?.board]);

	const normChecker = (cell) => {
		if (!cell) return null;
		if (typeof cell === "string") {
			const lower = cell.toLowerCase();
			return {
				color: lower.startsWith("r") || lower === "1" ? "r" : "w",
				king: cell === "R" || cell === "W" || lower.includes("k"),
			};
		}
		if (typeof cell === "object") {
			return {
				color: cell.color === "r" || cell.color === "red" || cell.player === 0 ? "r" : "w",
				king: Boolean(cell.king || cell.isKing),
			};
		}
		return null;
	};

	const legalTargets = useMemo(() => {
		const map = new Map();
		const activeOrigin = state?.mustJumpFrom || selected;
		if (!activeOrigin) return map;
		const [sr, sc] = Array.isArray(activeOrigin) ? activeOrigin : [activeOrigin.r, activeOrigin.c];
		const piece = normChecker(board[sr]?.[sc]);
		if (!piece) return map;

		if (Array.isArray(state?.legalMoves)) {
			for (const mv of state.legalMoves) {
				const fr = mv.from?.[0] ?? mv.from?.r ?? mv.fr;
				const fc = mv.from?.[1] ?? mv.from?.c ?? mv.fc;
				const tr = mv.to?.[0] ?? mv.to?.r ?? mv.tr;
				const tc = mv.to?.[1] ?? mv.to?.c ?? mv.tc;
				if (fr === sr && fc === sc && tr != null && tc != null) {
					map.set(`${tr},${tc}`, Boolean(mv.jump || Math.abs(tr - fr) === 2));
				}
			}
			return map;
		}

		const dirs = piece.king ? [-1, 1] : piece.color === "r" ? [-1] : [1];
		let hasJump = false;
		const jumps = [];
		const steps = [];

		for (const dr of dirs) {
			for (const dc of [-1, 1]) {
				const nr = sr + dr;
				const nc = sc + dc;
				if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
				const occ = normChecker(board[nr][nc]);
				if (!occ) {
					if (!state?.mustJumpFrom) steps.push([nr, nc]);
				} else if (occ.color !== piece.color) {
					const jr = nr + dr;
					const jc = nc + dc;
					if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && !board[jr][jc]) {
						hasJump = true;
						jumps.push([jr, jc]);
					}
				}
			}
		}

		for (const [tr, tc] of jumps) map.set(`${tr},${tc}`, true);
		if (!hasJump && !state?.mustJumpFrom) {
			for (const [tr, tc] of steps) map.set(`${tr},${tc}`, false);
		}
		return map;
	}, [selected, state?.mustJumpFrom, state?.legalMoves, board]);

	const handleCellClick = (r, c) => {
		if (!isMyTurn) return;
		const key = `${r},${c}`;
		if (legalTargets.has(key)) {
			const origin = state?.mustJumpFrom || selected;
			const [fr, fc] = Array.isArray(origin) ? origin : [origin.r, origin.c];
			onAction({ type: "move", from: [fr, fc], to: [r, c] });
			setSelected(null);
			return;
		}
		if (state?.mustJumpFrom) return;
		const piece = normChecker(board[r][c]);
		if (piece && piece.color === myColor) {
			setSelected([r, c]);
		} else {
			setSelected(null);
		}
	};

	const flipped = myColor === "w";
	const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
	const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
			{state?.mustJumpFrom && isMyTurn && (
				<div className="mp-pill mp-pill-gold">Multi-jump available! Continue jumping with the highlighted piece.</div>
			)}
			<div className="mp-checkers-board">
				{rows.map((r) =>
					cols.map((c) => {
						const isDark = (r + c) % 2 === 1;
						const piece = normChecker(board[r][c]);
						const activeOrigin = state?.mustJumpFrom || selected;
						const isSel =
							activeOrigin &&
							((Array.isArray(activeOrigin) && activeOrigin[0] === r && activeOrigin[1] === c) ||
								(activeOrigin.r === r && activeOrigin.c === c));
						const targetKind = legalTargets.get(`${r},${c}`);
						const isTarget = targetKind !== undefined;

						return (
							<div
								key={`${r}-${c}`}
								onClick={() => handleCellClick(r, c)}
								className={`mp-checkers-sq ${isDark ? "dark" : "light"} ${isSel ? "selected" : ""}`}
							>
								{piece && (
									<div className={`mp-checker-piece ${piece.color === "r" ? "mp-checker-red" : "mp-checker-white"}`}>
										{piece.king ? "♔" : ""}
									</div>
								)}
								{isTarget && !piece && (
									<span
										className="mp-legal-dot"
										style={{
											background: targetKind ? "rgba(251, 188, 4, 0.85)" : "rgba(255, 255, 255, 0.5)",
											width: targetKind ? "36%" : "28%",
											height: targetKind ? "36%" : "28%",
										}}
									/>
								)}
							</div>
						);
					})
				)}
			</div>
		</div>
	);
}

/* -------------------------------------------------------------------------- */
/* 2. CONNECT 4                                                               */
/* -------------------------------------------------------------------------- */
export function Connect4View({ room, state, username, isSpectator, onAction }) {
	const [hoverCol, setHoverCol] = useState(null);
	const myIdx = getMyIndex(room, username, isSpectator);
	const turnIdx = state?.turn ?? 0;
	const isMyTurn = !isSpectator && myIdx === turnIdx && room?.status === "active";

	const board = useMemo(() => {
		if (Array.isArray(state?.board) && state.board.length === 6) return state.board;
		return Array.from({ length: 6 }, () => Array(7).fill(0));
	}, [state?.board]);

	const scores = state?.scores || [0, 0];
	const bestOf = room?.options?.bestOf || state?.bestOf || 1;
	const round = state?.round || 1;

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
			<div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
				<span className="mp-pill">Best of {bestOf} • Round {round}</span>
				<span className="mp-pill mp-pill-danger">Red: {scores[0] ?? 0}</span>
				<span className="mp-pill mp-pill-gold">Yellow: {scores[1] ?? 0}</span>
			</div>

			<div className="mp-c4-board">
				{board.map((row, r) =>
					row.map((cell, c) => {
						const p1 = cell === 1 || cell === "R" || cell === "red";
						const p2 = cell === 2 || cell === "Y" || cell === "yellow";
						const isHover = isMyTurn && hoverCol === c && !cell;
						return (
							<div
								key={`${r}-${c}`}
								className={`mp-c4-cell ${p1 ? "p1" : p2 ? "p2" : ""}`}
								style={isHover ? { outline: "2px dashed rgba(255,255,255,0.4)" } : undefined}
								onMouseEnter={() => setHoverCol(c)}
								onMouseLeave={() => setHoverCol(null)}
								onClick={() => isMyTurn && onAction({ type: "drop", col: c, column: c })}
							/>
						);
					})
				)}
			</div>
		</div>
	);
}

/* -------------------------------------------------------------------------- */
/* 3. TIC-TAC-TOE (Classic 3x3 & Ultimate 9-Board)                            */
/* -------------------------------------------------------------------------- */
export function TicTacToeView({ room, state, username, isSpectator, onAction }) {
	const myIdx = getMyIndex(room, username, isSpectator);
	const myMark = myIdx === 0 ? "X" : myIdx === 1 ? "O" : null;
	const turnMark = state?.turn === 1 || state?.turn === "O" ? "O" : "X";
	const isMyTurn = !isSpectator && myMark === turnMark && room?.status === "active";
	const isUltimate = (room?.options?.mode || state?.mode) === "ultimate" || Array.isArray(state?.subBoards);

	if (!isUltimate) {
		const board = Array.isArray(state?.board) ? state.board : Array(9).fill(null);
		return (
			<div className="mp-ttt-classic">
				{board.map((cell, idx) => (
					<button
						key={idx}
						className="mp-ttt-cell"
						disabled={!isMyTurn || Boolean(cell)}
						style={{ color: cell === "X" ? "#8ab4f8" : "#f28b82" }}
						onClick={() => onAction({ type: "move", index: idx, cell: idx })}
					>
						{cell || ""}
					</button>
				))}
			</div>
		);
	}

	const subBoards = state?.subBoards || Array.from({ length: 9 }, () => Array(9).fill(null));
	const macroBoard = state?.macroBoard || Array(9).fill(null);
	const activeSub = state?.activeBoard ?? state?.activeSubBoard ?? null;

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
			<div className="mp-pill">
				{activeSub === null ? "Play in any open sub-board" : `Active sub-board: #${activeSub + 1}`}
			</div>
			<div className="mp-ttt-ultimate">
				{subBoards.map((sub, bIdx) => {
					const macroWinner = macroBoard[bIdx];
					const isSubActive = !macroWinner && (activeSub === null || activeSub === bIdx) && room?.status === "active";
					return (
						<div key={bIdx} className={`mp-ttt-subboard ${isSubActive ? "active-sub" : ""}`}>
							{sub.map((cell, cIdx) => (
								<button
									key={cIdx}
									className="mp-ttt-subcell"
									disabled={!isMyTurn || !isSubActive || Boolean(cell)}
									style={{ color: cell === "X" ? "#8ab4f8" : "#f28b82" }}
									onClick={() => onAction({ type: "move", board: bIdx, subBoard: bIdx, cell: cIdx, index: cIdx })}
								>
									{cell || ""}
								</button>
							))}
							{macroWinner && (
								<div
									className="mp-ttt-macro-overlay"
									style={{ color: macroWinner === "X" ? "#8ab4f8" : macroWinner === "O" ? "#f28b82" : "#9aa0a6" }}
								>
									{macroWinner === "D" || macroWinner === "draw" ? "–" : macroWinner}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}

/* -------------------------------------------------------------------------- */
/* 4. BATTLESHIP (10x10 Fleet Duel)                                           */
/* -------------------------------------------------------------------------- */
const SHIP_LENGTHS = [5, 4, 3, 3, 2];

function generateRandomFleet() {
	const grid = Array.from({ length: 10 }, () => Array(10).fill(0));
	const ships = [];
	for (const len of SHIP_LENGTHS) {
		let placed = false;
		let tries = 0;
		while (!placed && tries < 200) {
			tries++;
			const horiz = Math.random() < 0.5;
			const r = Math.floor(Math.random() * (horiz ? 10 : 10 - len + 1));
			const c = Math.floor(Math.random() * (horiz ? 10 - len + 1 : 10));
			let ok = true;
			for (let i = 0; i < len; i++) {
				if (grid[horiz ? r : r + i][horiz ? c + i : c]) {
					ok = false;
					break;
				}
			}
			if (ok) {
				const coords = [];
				for (let i = 0; i < len; i++) {
					const rr = horiz ? r : r + i;
					const cc = horiz ? c + i : c;
					grid[rr][cc] = 1;
					coords.push([rr, cc]);
				}
				ships.push({ length: len, coords });
				placed = true;
			}
		}
	}
	return { grid, ships };
}

export function BattleshipView({ room, state, username, isSpectator, onAction }) {
	const [localFleet, setLocalFleet] = useState(() => generateRandomFleet());
	const myIdx = getMyIndex(room, username, isSpectator);
	const phase = state?.phase || "setup";
	const isSetup = phase === "setup";
	const myReady = Boolean(state?.ready?.[myIdx] || state?.myReady);
	const isMyTurn = !isSpectator && !isSetup && (state?.turn === myIdx) && room?.status === "active";

	const myGrid = state?.myBoard || state?.boards?.[myIdx] || localFleet.grid;
	const enemyGrid = state?.enemyBoard || state?.radar || Array.from({ length: 10 }, () => Array(10).fill(0));

	const handleAutoPlace = () => {
		const fleet = generateRandomFleet();
		setLocalFleet(fleet);
		onAction({ type: "place_ships", ships: fleet.ships, board: fleet.grid });
	};

	const handleReady = () => {
		onAction({ type: "ready", ships: localFleet.ships, board: localFleet.grid });
	};

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
			{isSetup && !isSpectator && (
				<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
					<button className="mp-btn" onClick={handleAutoPlace} disabled={myReady}>
						Auto-Place Fleet
					</button>
					<button className="mp-btn mp-btn-primary" onClick={handleReady} disabled={myReady}>
						{myReady ? "Waiting for Opponent..." : "Ready for Battle"}
					</button>
				</div>
			)}

			<div className="mp-bs-grids">
				{!isSpectator && (
					<div>
						<div className="mp-section-label" style={{ textAlign: "center" }}>Your Fleet</div>
						<div className="mp-bs-grid">
							{myGrid.map((row, r) =>
								row.map((cell, c) => {
									const hasShip = cell === 1 || cell === "S" || cell === "ship";
									const isHit = cell === 2 || cell === "H" || cell === "hit";
									const isSunk = cell === 4 || cell === "X" || cell === "sunk";
									const isMiss = cell === 3 || cell === "M" || cell === "miss";
									return (
										<div
											key={`my-${r}-${c}`}
											className={`mp-bs-cell ${isSunk ? "sunk" : isHit ? "hit" : isMiss ? "miss" : hasShip ? "ship" : ""}`}
										>
											{isHit || isSunk ? "✕" : isMiss ? "•" : ""}
										</div>
									);
								})
							)}
						</div>
					</div>
				)}

				<div>
					<div className="mp-section-label" style={{ textAlign: "center" }}>Enemy Radar</div>
					<div className="mp-bs-grid">
						{enemyGrid.map((row, r) =>
							row.map((cell, c) => {
								const isHit = cell === 2 || cell === "H" || cell === "hit";
								const isSunk = cell === 4 || cell === "X" || cell === "sunk";
								const isMiss = cell === 3 || cell === "M" || cell === "miss";
								const fired = isHit || isSunk || isMiss;
								return (
									<div
										key={`en-${r}-${c}`}
										className={`mp-bs-cell ${isSunk ? "sunk" : isHit ? "hit" : isMiss ? "miss" : ""}`}
										style={{ cursor: isMyTurn && !fired ? "crosshair" : "default" }}
										onClick={() => isMyTurn && !fired && onAction({ type: "fire", r, c, row: r, col: c })}
									>
										{isHit || isSunk ? "🔥" : isMiss ? "•" : ""}
									</div>
								);
							})
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

/* -------------------------------------------------------------------------- */
/* 5. ROCK PAPER SCISSORS (Best-of-5, 15s Timer)                              */
/* -------------------------------------------------------------------------- */
const RPS_OPTIONS = [
	{ id: "rock", label: "Rock", icon: "🪨" },
	{ id: "paper", label: "Paper", icon: "📄" },
	{ id: "scissors", label: "Scissors", icon: "✂️" },
];

export function RpsView({ room, state, username, isSpectator, onAction }) {
	const [now, setNow] = useState(Date.now());
	const myIdx = getMyIndex(room, username, isSpectator);

	useEffect(() => {
		if (room?.status !== "active") return;
		const id = setInterval(() => setNow(Date.now()), 200);
		return () => clearInterval(id);
	}, [room?.status]);

	const deadline = state?.roundDeadline || state?.deadline || now + 15000;
	const remainingMs = Math.max(0, deadline - now);
	const pct = Math.min(100, (remainingMs / 15000) * 100);

	const scores = state?.scores || [0, 0];
	const round = state?.round || 1;
	const myPick = state?.myChoice || state?.choices?.[myIdx] || null;
	const history = state?.rounds || state?.history || [];

	return (
		<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16, width: "100%", maxWidth: 520 }}>
			<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
				<span className="mp-pill">Best of 5 • Round {round}</span>
				<span className="mp-pill mp-pill-accent">
					{playerUsername(room?.players?.[0]) || "P1"}: {scores[0] ?? 0}
				</span>
				<span className="mp-pill mp-pill-danger">
					{playerUsername(room?.players?.[1]) || "P2"}: {scores[1] ?? 0}
				</span>
			</div>

			{room?.status === "active" && (
				<div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
					<div style={{ fontSize: 12, color: "var(--os-text-muted)" }}>
						Round timer: {Math.ceil(remainingMs / 1000)}s
					</div>
					<div className="mp-timer-track">
						<div className="mp-timer-fill" style={{ width: `${pct}%` }} />
					</div>
				</div>
			)}

			{!isSpectator && room?.status === "active" && (
				<div className="mp-rps-choices">
					{RPS_OPTIONS.map((opt) => (
						<button
							key={opt.id}
							className={`mp-rps-btn ${myPick === opt.id ? "picked" : ""}`}
							disabled={Boolean(myPick)}
							onClick={() => onAction({ type: "choose", choice: opt.id })}
						>
							<span style={{ fontSize: 36 }}>{opt.icon}</span>
							<span>{opt.label}</span>
						</button>
					))}
				</div>
			)}

			{history.length > 0 && (
				<div className="mp-panel" style={{ width: "100%" }}>
					<div className="mp-section-label">Round-by-Round Reveal</div>
					<div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
						{history.map((r, i) => (
							<div
								key={i}
								style={{
									display: "flex",
									justifyContent: "space-between",
									fontSize: 13,
									padding: "6px 8px",
									borderRadius: 8,
									background: "var(--os-surface)",
								}}
							>
								<span>Round {i + 1}</span>
								<span>
									{r.p1 || r.choices?.[0] || "?"} vs {r.p2 || r.choices?.[1] || "?"}
								</span>
								<span style={{ fontWeight: 700, color: "var(--os-accent)" }}>
									{r.winner === "draw" || r.winner === null ? "Draw" : `${r.winner} wins`}
								</span>
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
