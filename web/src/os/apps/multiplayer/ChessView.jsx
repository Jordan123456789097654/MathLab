import { useEffect, useMemo, useState } from "react";

const PIECE_UNICODE = {
	wK: "♔",
	wQ: "♕",
	wR: "♖",
	wB: "♗",
	wN: "♘",
	wP: "♙",
	bK: "♚",
	bQ: "♛",
	bR: "♜",
	bB: "♝",
	bN: "♞",
	bP: "♟",
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

function sqName(r, c) {
	return `${FILES[c]}${8 - r}`;
}

function parseSq(sq) {
	if (typeof sq !== "string" || sq.length < 2) return null;
	const c = FILES.indexOf(sq[0]);
	const r = 8 - Number(sq[1]);
	if (c < 0 || c > 7 || r < 0 || r > 7 || Number.isNaN(r)) return null;
	return [r, c];
}

function normPiece(cell) {
	if (!cell) return null;
	if (typeof cell === "string") {
		if (cell.length === 2 && (cell[0] === "w" || cell[0] === "b")) {
			return { color: cell[0], type: cell[1].toUpperCase() };
		}
		const isUpper = cell === cell.toUpperCase();
		return { color: isUpper ? "w" : "b", type: cell.toUpperCase() };
	}
	if (typeof cell === "object" && cell.type) {
		const color = cell.color === "white" || cell.color === "w" ? "w" : "b";
		return { color, type: String(cell.type).toUpperCase() };
	}
	return null;
}

function boardFromFen(fen) {
	const board = Array.from({ length: 8 }, () => Array(8).fill(null));
	if (typeof fen !== "string") return board;
	const rows = fen.split(" ")[0].split("/");
	for (let r = 0; r < 8 && r < rows.length; r++) {
		let c = 0;
		for (const ch of rows[r]) {
			if (ch >= "1" && ch <= "8") {
				c += Number(ch);
			} else if (c < 8) {
				board[r][c] = normPiece(ch);
				c++;
			}
		}
	}
	return board;
}

function computeClientLegalTargets(board, r, c) {
	const piece = board[r][c];
	if (!piece) return [];
	const { color, type } = piece;
	const targets = [];
	const inBounds = (nr, nc) => nr >= 0 && nr < 8 && nc >= 0 && nc < 8;
	const addIfValid = (nr, nc) => {
		if (!inBounds(nr, nc)) return false;
		const occ = board[nr][nc];
		if (!occ) {
			targets.push(sqName(nr, nc));
			return true;
		}
		if (occ.color !== color) targets.push(sqName(nr, nc));
		return false;
	};
	const slide = (dirs) => {
		for (const [dr, dc] of dirs) {
			let nr = r + dr;
			let nc = c + dc;
			while (inBounds(nr, nc)) {
				if (!addIfValid(nr, nc)) break;
				nr += dr;
				nc += dc;
			}
		}
	};

	if (type === "P") {
		const dir = color === "w" ? -1 : 1;
		const startRow = color === "w" ? 6 : 1;
		if (inBounds(r + dir, c) && !board[r + dir][c]) {
			targets.push(sqName(r + dir, c));
			if (r === startRow && !board[r + dir * 2][c]) {
				targets.push(sqName(r + dir * 2, c));
			}
		}
		for (const dc of [-1, 1]) {
			const nr = r + dir;
			const nc = c + dc;
			if (inBounds(nr, nc) && board[nr][nc] && board[nr][nc].color !== color) {
				targets.push(sqName(nr, nc));
			}
		}
	} else if (type === "N") {
		for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
			addIfValid(r + dr, c + dc);
		}
	} else if (type === "B") {
		slide([[-1,-1],[-1,1],[1,-1],[1,1]]);
	} else if (type === "R") {
		slide([[-1,0],[1,0],[0,-1],[0,1]]);
	} else if (type === "Q") {
		slide([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);
	} else if (type === "K") {
		for (let dr = -1; dr <= 1; dr++) {
			for (let dc = -1; dc <= 1; dc++) {
				if (dr !== 0 || dc !== 0) addIfValid(r + dr, c + dc);
			}
		}
	}
	return targets;
}

function formatClock(ms) {
	const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
	const m = Math.floor(totalSec / 60);
	const s = totalSec % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}

export default function ChessView({ room, state, username, isSpectator, onAction }) {
	const [selected, setSelected] = useState(null);
	const [promoMove, setPromoMove] = useState(null);
	const [tickNow, setTickNow] = useState(Date.now());

	const players = room?.players || [];
	const whitePlayer = state?.white || players[0]?.username || players[0] || "White";
	const blackPlayer = state?.black || players[1]?.username || players[1] || "Black";

	const myColor = useMemo(() => {
		if (isSpectator) return null;
		const wName = typeof whitePlayer === "string" ? whitePlayer : whitePlayer?.username;
		const bName = typeof blackPlayer === "string" ? blackPlayer : blackPlayer?.username;
		if (wName === username) return "w";
		if (bName === username) return "b";
		return null;
	}, [isSpectator, whitePlayer, blackPlayer, username]);

	const turn = state?.turn === "b" || state?.turn === "black" ? "b" : "w";
	const isMyTurn = !isSpectator && myColor === turn && room?.status === "active";

	const board = useMemo(() => {
		if (Array.isArray(state?.board) && state.board.length === 8) {
			return state.board.map((row) => row.map(normPiece));
		}
		if (state?.fen) return boardFromFen(state.fen);
		return boardFromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
	}, [state?.board, state?.fen]);

	// Tick local clock every 200ms while active
	useEffect(() => {
		if (room?.status !== "active") return;
		const id = setInterval(() => setTickNow(Date.now()), 200);
		return () => clearInterval(id);
	}, [room?.status]);

	const clocks = useMemo(() => {
		const baseW = state?.clocks?.w ?? state?.clocks?.white ?? state?.whiteTimeMs ?? 300000;
		const baseB = state?.clocks?.b ?? state?.clocks?.black ?? state?.blackTimeMs ?? 300000;
		const lastSync = state?.lastMoveAt || state?.updatedAt || tickNow;
		const elapsed = room?.status === "active" ? Math.max(0, tickNow - lastSync) : 0;
		return {
			w: turn === "w" ? Math.max(0, baseW - elapsed) : baseW,
			b: turn === "b" ? Math.max(0, baseB - elapsed) : baseB,
		};
	}, [state, turn, tickNow, room?.status]);

	const legalTargets = useMemo(() => {
		if (!selected) return new Set();
		const fromSq = sqName(selected[0], selected[1]);
		if (Array.isArray(state?.legalMoves)) {
			const set = new Set();
			for (const mv of state.legalMoves) {
				if (typeof mv === "string" && mv.startsWith(fromSq)) {
					set.add(mv.slice(2, 4));
				} else if (mv && mv.from === fromSq && mv.to) {
					set.add(mv.to);
				}
			}
			return set;
		}
		return new Set(computeClientLegalTargets(board, selected[0], selected[1]));
	}, [selected, state?.legalMoves, board]);

	const lastMoveSet = useMemo(() => {
		const lm = state?.lastMove;
		const set = new Set();
		if (typeof lm === "string" && lm.length >= 4) {
			set.add(lm.slice(0, 2));
			set.add(lm.slice(2, 4));
		} else if (lm && lm.from && lm.to) {
			set.add(lm.from);
			set.add(lm.to);
		}
		return set;
	}, [state?.lastMove]);

	const checkSq = useMemo(() => {
		if (state?.checkSquare) return state.checkSquare;
		if (!state?.inCheck) return null;
		for (let r = 0; r < 8; r++) {
			for (let c = 0; c < 8; c++) {
				const p = board[r][c];
				if (p && p.type === "K" && p.color === turn) return sqName(r, c);
			}
		}
		return null;
	}, [state?.checkSquare, state?.inCheck, board, turn]);

	const sendMove = (from, to, promotion) => {
		onAction({ type: "move", from, to, ...(promotion ? { promotion } : {}) });
		setSelected(null);
		setPromoMove(null);
	};

	const handleSquareClick = (r, c) => {
		if (!isMyTurn) return;
		const clickedSq = sqName(r, c);
		const piece = board[r][c];

		if (selected) {
			const [sr, sc] = selected;
			const fromSq = sqName(sr, sc);
			if (fromSq === clickedSq) {
				setSelected(null);
				return;
			}
			if (legalTargets.has(clickedSq)) {
				const moving = board[sr][sc];
				if (moving?.type === "P" && ((moving.color === "w" && r === 0) || (moving.color === "b" && r === 7))) {
					setPromoMove({ from: fromSq, to: clickedSq, color: moving.color });
					return;
				}
				sendMove(fromSq, clickedSq);
				return;
			}
		}

		if (piece && piece.color === myColor) {
			setSelected([r, c]);
		} else {
			setSelected(null);
		}
	};

	const flipped = myColor === "b";
	const rowOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
	const colOrder = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

	const capturedW = state?.captured?.w || state?.capturedWhite || [];
	const capturedB = state?.captured?.b || state?.capturedBlack || [];
	const history = state?.history || state?.moves || [];

	return (
		<div className="mp-chess-layout">
			<div className="mp-chess-board">
				{rowOrder.map((r) =>
					colOrder.map((c) => {
						const sq = sqName(r, c);
						const isLight = (r + c) % 2 === 0;
						const piece = board[r][c];
						const isSel = selected && selected[0] === r && selected[1] === c;
						const isTarget = legalTargets.has(sq);
						const isLast = lastMoveSet.has(sq);
						const isCheck = checkSq === sq;

						return (
							<div
								key={sq}
								onClick={() => handleSquareClick(r, c)}
								className={`mp-chess-sq ${isLight ? "light" : "dark"} ${isSel ? "selected" : ""} ${isLast ? "last-move" : ""} ${isCheck ? "in-check" : ""}`}
							>
								{piece && (
									<span style={{ filter: piece.color === "w" ? "drop-shadow(0 1px 1px rgba(0,0,0,0.45))" : "none" }}>
										{PIECE_UNICODE[`${piece.color}${piece.type}`]}
									</span>
								)}
								{isTarget && !piece && <span className="mp-legal-dot" />}
								{isTarget && piece && <span className="mp-legal-ring" />}
							</div>
						);
					})
				)}

				{promoMove && (
					<div className="mp-promo-overlay">
						<div className="mp-promo-box">
							<div style={{ fontSize: 13, fontWeight: 700 }}>Choose Promotion</div>
							<div style={{ display: "flex", gap: 8 }}>
								{["q", "r", "b", "n"].map((p) => (
									<button
										key={p}
										className="mp-btn"
										style={{ fontSize: 28, padding: "6px 12px" }}
										onClick={() => sendMove(promoMove.from, promoMove.to, p)}
									>
										{PIECE_UNICODE[`${promoMove.color}${p.toUpperCase()}`]}
									</button>
								))}
							</div>
						</div>
					</div>
				)}
			</div>

			<div className="mp-chess-side">
				<div className={`mp-clock-card ${turn === "b" && room?.status === "active" ? "active" : ""}`}>
					<div>
						<div style={{ fontSize: 12, fontWeight: 700 }}>Black</div>
						<div style={{ fontSize: 11, color: "var(--os-text-muted)" }}>
							{typeof blackPlayer === "string" ? blackPlayer : blackPlayer?.username}
						</div>
					</div>
					<div className="mp-clock-time">{formatClock(clocks.b)}</div>
				</div>

				<div className={`mp-clock-card ${turn === "w" && room?.status === "active" ? "active" : ""}`}>
					<div>
						<div style={{ fontSize: 12, fontWeight: 700 }}>White</div>
						<div style={{ fontSize: 11, color: "var(--os-text-muted)" }}>
							{typeof whitePlayer === "string" ? whitePlayer : whitePlayer?.username}
						</div>
					</div>
					<div className="mp-clock-time">{formatClock(clocks.w)}</div>
				</div>

				{(capturedW.length > 0 || capturedB.length > 0) && (
					<div className="mp-panel" style={{ padding: 10 }}>
						<div className="mp-section-label" style={{ marginBottom: 4 }}>Captured</div>
						<div style={{ fontSize: 16, minHeight: 20 }}>
							{capturedW.map((p, i) => <span key={`cw${i}`}>{PIECE_UNICODE[`w${String(p).toUpperCase()}`] || p}</span>)}
						</div>
						<div style={{ fontSize: 16, minHeight: 20 }}>
							{capturedB.map((p, i) => <span key={`cb${i}`}>{PIECE_UNICODE[`b${String(p).toUpperCase()}`] || p}</span>)}
						</div>
					</div>
				)}

				<div className="mp-history-box">
					<div className="mp-section-label" style={{ marginBottom: 6 }}>Move History</div>
					{history.length === 0 ? (
						<div style={{ color: "var(--os-text-muted)" }}>No moves yet.</div>
					) : (
						<div style={{ display: "grid", gridTemplateColumns: "28px 1fr 1fr", gap: "2px 6px" }}>
							{Array.from({ length: Math.ceil(history.length / 2) }).map((_, idx) => {
								const m1 = history[idx * 2];
								const m2 = history[idx * 2 + 1];
								const label = (m) => (typeof m === "string" ? m : m?.san || `${m?.from || ""}-${m?.to || ""}`);
								return (
									<div key={idx} style={{ display: "contents" }}>
										<span style={{ color: "var(--os-text-muted)" }}>{idx + 1}.</span>
										<span>{label(m1)}</span>
										<span>{m2 ? label(m2) : ""}</span>
									</div>
								);
							})}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
