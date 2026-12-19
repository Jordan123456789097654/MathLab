import { useState, useEffect, useRef, useCallback } from "react";
import { Icon } from "../components/Icons.jsx";
import { chatRealtime } from "./ChatRealtime.js";

const GAMES = [
	{ id: "connect4", name: "Connect 4", icon: "🔴", desc: "Drop discs & connect 4 in a row" },
	{ id: "chess", name: "Chess", icon: "♟️", desc: "Classic 8×8 strategy board" },
	{ id: "uno", name: "Uno Match", icon: "🃏", desc: "Match colors, numbers & action cards" },
	{ id: "skribbl", name: "Drawing / Skribbl", icon: "🎨", desc: "Live collaborative canvas & word guessing" },
];

function makeRoomCode() {
	return "ML-" + Math.random().toString(36).slice(2, 6).toUpperCase();
}

// ---------------- Connect 4 ----------------
function emptyC4Board() {
	return Array.from({ length: 6 }, () => Array(7).fill(0));
}

function checkC4Winner(board) {
	const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
	for (let r = 0; r < 6; r++) {
		for (let c = 0; c < 7; c++) {
			const p = board[r][c];
			if (!p) continue;
			for (const [dr, dc] of dirs) {
				let ok = true;
				for (let k = 1; k < 4; k++) {
					const nr = r + dr * k;
					const nc = c + dc * k;
					if (nr < 0 || nr >= 6 || nc < 0 || nc >= 7 || board[nr][nc] !== p) {
						ok = false;
						break;
					}
				}
				if (ok) return p;
			}
		}
	}
	return board[0].every((v) => v !== 0) ? "draw" : 0;
}

function Connect4Game({ state, onUpdateState, myName }) {
	const board = state?.board || emptyC4Board();
	const turn = state?.turn || 1;
	const winner = state?.winner || 0;

	const dropDisc = (col) => {
		if (winner) return;
		let row = -1;
		for (let r = 5; r >= 0; r--) {
			if (board[r][col] === 0) {
				row = r;
				break;
			}
		}
		if (row === -1) return;
		const nextBoard = board.map((r) => [...r]);
		nextBoard[row][col] = turn;
		const w = checkC4Winner(nextBoard);
		onUpdateState({
			board: nextBoard,
			turn: turn === 1 ? 2 : 1,
			winner: w,
			lastMoveBy: myName,
		});
	};

	const reset = () => {
		onUpdateState({ board: emptyC4Board(), turn: 1, winner: 0, lastMoveBy: myName });
	};

	return (
		<div className="c2-arcade-game-wrap">
			<div className="c2-arcade-status-bar">
				{winner === "draw" ? (
					<span style={{ color: "#faa61a", fontWeight: 700 }}>Draw! Board is full.</span>
				) : winner ? (
					<span style={{ color: "#23a55a", fontWeight: 700 }}>
						{winner === 1 ? "🔴 Red" : "🟡 Yellow"} Wins!
					</span>
				) : (
					<span>
						Turn: <strong>{turn === 1 ? "🔴 Red (P1)" : "🟡 Yellow (P2)"}</strong>
						{state?.lastMoveBy ? ` · Last move by ${state.lastMoveBy}` : ""}
					</span>
				)}
				<button type="button" className="c2-btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={reset}>
					New Round
				</button>
			</div>
			<div className="c2-c4-board">
				{board.map((row, rIdx) => (
					<div key={rIdx} className="c2-c4-row">
						{row.map((cell, cIdx) => (
							<button
								key={cIdx}
								type="button"
								className={`c2-c4-cell${cell === 1 ? " p1" : cell === 2 ? " p2" : ""}`}
								onClick={() => dropDisc(cIdx)}
								title={`Drop in column ${cIdx + 1}`}
							/>
						))}
					</div>
				))}
			</div>
		</div>
	);
}

// ---------------- Chess ----------------
const CHESS_GLYPHS = {
	wK: "♔", wQ: "♕", wR: "♖", wB: "♗", wN: "♘", wP: "♙",
	bK: "♚", bQ: "♛", bR: "♜", bB: "♝", bN: "♞", bP: "♟",
};

function initialChessBoard() {
	return [
		["bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR"],
		["bP", "bP", "bP", "bP", "bP", "bP", "bP", "bP"],
		[null, null, null, null, null, null, null, null],
		[null, null, null, null, null, null, null, null],
		[null, null, null, null, null, null, null, null],
		[null, null, null, null, null, null, null, null],
		["wP", "wP", "wP", "wP", "wP", "wP", "wP", "wP"],
		["wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR"],
	];
}

function isLegalChessMove(board, fr, fc, tr, tc) {
	if (fr === tr && fc === tc) return false;
	const piece = board[fr][fc];
	if (!piece) return false;
	const side = piece[0];
	const type = piece[1];
	const target = board[tr][tc];
	if (target && target[0] === side) return false;

	const dr = tr - fr;
	const dc = tc - fc;
	const adr = Math.abs(dr);
	const adc = Math.abs(dc);

	const clearPath = () => {
		const sr = Math.sign(dr);
		const sc = Math.sign(dc);
		let r = fr + sr;
		let c = fc + sc;
		while (r !== tr || c !== tc) {
			if (board[r][c]) return false;
			r += sr;
			c += sc;
		}
		return true;
	};

	if (type === "P") {
		const dir = side === "w" ? -1 : 1;
		const startRow = side === "w" ? 6 : 1;
		if (dc === 0 && !target) {
			if (dr === dir) return true;
			if (fr === startRow && dr === 2 * dir && !board[fr + dir][fc]) return true;
		}
		if (adc === 1 && dr === dir && target) return true;
		return false;
	}
	if (type === "N") return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
	if (type === "B") return adr === adc && clearPath();
	if (type === "R") return (dr === 0 || dc === 0) && clearPath();
	if (type === "Q") return (dr === 0 || dc === 0 || adr === adc) && clearPath();
	if (type === "K") return adr <= 1 && adc <= 1;
	return false;
}

function ChessGame({ state, onUpdateState, myName }) {
	const board = state?.board || initialChessBoard();
	const turn = state?.turn || "w";
	const winner = state?.winner || null;
	const [selected, setSelected] = useState(null);

	const handleSquareClick = (r, c) => {
		if (winner) return;
		const piece = board[r][c];
		if (selected) {
			const [sr, sc] = selected;
			if (sr === r && sc === c) {
				setSelected(null);
				return;
			}
			if (isLegalChessMove(board, sr, sc, r, c)) {
				const next = board.map((row) => [...row]);
				const moving = next[sr][sc];
				const captured = next[r][c];
				next[r][c] = moving[1] === "P" && (r === 0 || r === 7) ? `${moving[0]}Q` : moving;
				next[sr][sc] = null;
				const nextWinner = captured?.[1] === "K" ? (turn === "w" ? "White" : "Black") : null;
				setSelected(null);
				onUpdateState({
					board: next,
					turn: turn === "w" ? "b" : "w",
					winner: nextWinner,
					lastMoveBy: myName,
				});
				return;
			}
		}
		if (piece && piece[0] === turn) {
			setSelected([r, c]);
		} else {
			setSelected(null);
		}
	};

	const reset = () => {
		setSelected(null);
		onUpdateState({ board: initialChessBoard(), turn: "w", winner: null, lastMoveBy: myName });
	};

	return (
		<div className="c2-arcade-game-wrap">
			<div className="c2-arcade-status-bar">
				{winner ? (
					<span style={{ color: "#23a55a", fontWeight: 700 }}>{winner} wins by King capture!</span>
				) : (
					<span>
						Turn: <strong>{turn === "w" ? "♔ White" : "♚ Black"}</strong>
						{state?.lastMoveBy ? ` · Last move by ${state.lastMoveBy}` : ""}
					</span>
				)}
				<button type="button" className="c2-btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={reset}>
					Reset Board
				</button>
			</div>
			<div className="c2-chess-board">
				{board.map((row, r) =>
					row.map((cell, c) => {
						const isDark = (r + c) % 2 === 1;
						const isSel = selected && selected[0] === r && selected[1] === c;
						const isLegal = selected && isLegalChessMove(board, selected[0], selected[1], r, c);
						return (
							<button
								key={`${r}-${c}`}
								type="button"
								className={`c2-chess-sq${isDark ? " dark" : " light"}${isSel ? " selected" : ""}${isLegal ? " legal" : ""}`}
								onClick={() => handleSquareClick(r, c)}
							>
								{cell ? <span className={cell[0] === "w" ? "c2-chess-w" : "c2-chess-b"}>{CHESS_GLYPHS[cell]}</span> : null}
							</button>
						);
					})
				)}
			</div>
		</div>
	);
}

// ---------------- Uno-Style Card Match ----------------
const UNO_COLORS = ["red", "blue", "green", "yellow"];
const UNO_VALUES = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "Skip", "+2"];

function drawRandomUnoCard() {
	if (Math.random() < 0.12) {
		return { id: Math.random().toString(36).slice(2), color: "wild", value: Math.random() < 0.5 ? "Wild" : "+4" };
	}
	return {
		id: Math.random().toString(36).slice(2),
		color: UNO_COLORS[Math.floor(Math.random() * UNO_COLORS.length)],
		value: UNO_VALUES[Math.floor(Math.random() * UNO_VALUES.length)],
	};
}

function initialUnoState(myId, myName) {
	const top = { id: "start", color: UNO_COLORS[Math.floor(Math.random() * 4)], value: String(Math.floor(Math.random() * 9) + 1) };
	const hand = Array.from({ length: 7 }, drawRandomUnoCard);
	return {
		topCard: top,
		activeColor: top.color,
		hands: { [myId]: hand },
		playerNames: { [myId]: myName },
		turnOrder: [myId],
		turnIdx: 0,
		direction: 1,
		winner: null,
		lastAction: "Match started!",
	};
}

function UnoGame({ state, onUpdateState, myId, myName }) {
	const [wildPick, setWildPick] = useState(null);
	const game = state || initialUnoState(myId, myName);
	const hands = game.hands || {};
	const myHand = hands[myId] || Array.from({ length: 7 }, drawRandomUnoCard);
	const turnOrder = game.turnOrder?.length ? game.turnOrder : [myId];
	const ensuredOrder = turnOrder.includes(myId) ? turnOrder : [...turnOrder, myId];
	const currentTurnId = ensuredOrder[(game.turnIdx || 0) % ensuredOrder.length];
	const topCard = game.topCard || { color: "red", value: "5" };
	const activeColor = game.activeColor || topCard.color;

	useEffect(() => {
		if (!hands[myId]) {
			onUpdateState({
				...game,
				hands: { ...hands, [myId]: myHand },
				playerNames: { ...(game.playerNames || {}), [myId]: myName },
				turnOrder: ensuredOrder,
			});
		}
	}, [myId]);

	const canPlay = (card) => {
		if (game.winner) return false;
		if (card.color === "wild") return true;
		return card.color === activeColor || card.value === topCard.value;
	};

	const playCard = (card, chosenColor = null) => {
		if (!canPlay(card)) return;
		if (card.color === "wild" && !chosenColor) {
			setWildPick(card);
			return;
		}
		const nextHand = myHand.filter((c) => c.id !== card.id);
		const nextColor = chosenColor || card.color;
		const step = card.value === "Skip" ? 2 : 1;
		const nextIdx = ((game.turnIdx || 0) + step) % ensuredOrder.length;
		const nextHands = { ...hands, [myId]: nextHand };

		if ((card.value === "+2" || card.value === "+4") && ensuredOrder.length > 1) {
			const victimId = ensuredOrder[((game.turnIdx || 0) + 1) % ensuredOrder.length];
			const count = card.value === "+4" ? 4 : 2;
			nextHands[victimId] = [...(nextHands[victimId] || []), ...Array.from({ length: count }, drawRandomUnoCard)];
		}

		setWildPick(null);
		onUpdateState({
			...game,
			topCard: card,
			activeColor: nextColor,
			hands: nextHands,
			playerNames: { ...(game.playerNames || {}), [myId]: myName },
			turnOrder: ensuredOrder,
			turnIdx: nextIdx,
			winner: nextHand.length === 0 ? myName : null,
			lastAction: `${myName} played ${nextColor.toUpperCase()} ${card.value}${nextHand.length === 1 ? " — UNO!" : ""}`,
		});
	};

	const drawCard = () => {
		if (game.winner) return;
		const card = drawRandomUnoCard();
		const nextHand = [...myHand, card];
		onUpdateState({
			...game,
			hands: { ...hands, [myId]: nextHand },
			playerNames: { ...(game.playerNames || {}), [myId]: myName },
			turnOrder: ensuredOrder,
			turnIdx: ((game.turnIdx || 0) + 1) % ensuredOrder.length,
			lastAction: `${myName} drew a card`,
		});
	};

	const reset = () => {
		onUpdateState(initialUnoState(myId, myName));
	};

	return (
		<div className="c2-arcade-game-wrap">
			<div className="c2-arcade-status-bar">
				{game.winner ? (
					<span style={{ color: "#23a55a", fontWeight: 700 }}>🎉 {game.winner} wins Uno!</span>
				) : (
					<span>
						{game.lastAction} · Turn: <strong>{game.playerNames?.[currentTurnId] || myName}</strong>
					</span>
				)}
				<button type="button" className="c2-btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={reset}>
					New Deal
				</button>
			</div>

			<div className="c2-uno-table">
				<div className="c2-uno-piles">
					<button type="button" className="c2-uno-card back" onClick={drawCard} title="Draw a card">
						<span>+DRAW</span>
					</button>
					<div className={`c2-uno-card ${activeColor}`}>
						<span className="c2-uno-card-val">{topCard.value}</span>
						<span className="c2-uno-card-sub">{activeColor}</span>
					</div>
				</div>

				{wildPick && (
					<div className="c2-uno-wild-picker">
						<span>Choose Wild Color:</span>
						{UNO_COLORS.map((col) => (
							<button key={col} type="button" className={`c2-uno-color-dot ${col}`} onClick={() => playCard(wildPick, col)}>
								{col}
							</button>
						))}
					</div>
				)}

				<div className="c2-uno-hand-label">Your Hand ({myHand.length} cards)</div>
				<div className="c2-uno-hand">
					{myHand.map((card) => {
						const playable = canPlay(card);
						return (
							<button
								key={card.id}
								type="button"
								className={`c2-uno-card ${card.color}${playable ? " playable" : " disabled"}`}
								onClick={() => playCard(card)}
								disabled={!playable}
							>
								<span className="c2-uno-card-val">{card.value}</span>
								<span className="c2-uno-card-sub">{card.color}</span>
							</button>
						);
					})}
				</div>
			</div>
		</div>
	);
}

// ---------------- Drawing / Skribbl Canvas ----------------
const SKRIBBL_WORDS = ["galaxy", "keyboard", "pizza", "rocket", "cactus", "trophy", "headphones", "compass", "dragon", "tornado"];
const SKRIBBL_COLORS = ["#ffffff", "#ed4245", "#faa61a", "#fee75c", "#23a55a", "#00b0f4", "#5865f2", "#eb459e", "#000000"];

function SkribblGame({ roomId, state, onUpdateState, wsEvents, myName }) {
	const canvasRef = useRef(null);
	const drawingRef = useRef(false);
	const lastPtRef = useRef(null);
	const [color, setColor] = useState("#ffffff");
	const [brushSize, setBrushSize] = useState(4);
	const [guessInput, setGuessInput] = useState("");
	const word = state?.word || SKRIBBL_WORDS[0];
	const drawer = state?.drawer || myName;
	const guesses = state?.guesses || [];

	const drawLine = useCallback((x1, y1, x2, y2, strokeColor, size) => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		ctx.strokeStyle = strokeColor;
		ctx.lineWidth = size;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		ctx.moveTo(x1, y1);
		ctx.lineTo(x2, y2);
		ctx.stroke();
	}, []);

	const clearCanvasLocal = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#1e1f22";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
	}, []);

	useEffect(() => {
		clearCanvasLocal();
	}, [clearCanvasLocal]);

	useEffect(() => {
		if (!wsEvents) return;
		return wsEvents((ev) => {
			if (ev?.type === "game_lobby_event" && ev.roomId === roomId) {
				if (ev.action === "draw" && ev.stroke) {
					const s = ev.stroke;
					drawLine(s.x1, s.y1, s.x2, s.y2, s.color, s.size);
				} else if (ev.action === "clear_canvas") {
					clearCanvasLocal();
				}
			}
		});
	}, [wsEvents, roomId, drawLine, clearCanvasLocal]);

	const getCoords = (e) => {
		const canvas = canvasRef.current;
		const rect = canvas.getBoundingClientRect();
		const scaleX = canvas.width / rect.width;
		const scaleY = canvas.height / rect.height;
		return {
			x: (e.clientX - rect.left) * scaleX,
			y: (e.clientY - rect.top) * scaleY,
		};
	};

	const onPointerDown = (e) => {
		drawingRef.current = true;
		lastPtRef.current = getCoords(e);
	};

	const onPointerMove = (e) => {
		if (!drawingRef.current || !lastPtRef.current) return;
		const pt = getCoords(e);
		const prev = lastPtRef.current;
		drawLine(prev.x, prev.y, pt.x, pt.y, color, brushSize);
		chatRealtime.sendGameLobby({
			roomId,
			action: "draw",
			stroke: { x1: prev.x, y1: prev.y, x2: pt.x, y2: pt.y, color, size: brushSize },
		});
		lastPtRef.current = pt;
	};

	const onPointerUp = () => {
		drawingRef.current = false;
		lastPtRef.current = null;
	};

	const handleClear = () => {
		clearCanvasLocal();
		chatRealtime.sendGameLobby({ roomId, action: "clear_canvas" });
	};

	const nextWord = () => {
		const next = SKRIBBL_WORDS[Math.floor(Math.random() * SKRIBBL_WORDS.length)];
		handleClear();
		onUpdateState({ word: next, drawer: myName, guesses: [] });
	};

	const submitGuess = (e) => {
		e.preventDefault();
		const g = guessInput.trim();
		if (!g) return;
		const correct = g.toLowerCase() === word.toLowerCase();
		setGuessInput("");
		onUpdateState({
			word,
			drawer,
			guesses: [...guesses.slice(-14), { by: myName, text: correct ? `🎉 Guessed the word!` : g, correct }],
		});
	};

	return (
		<div className="c2-arcade-game-wrap">
			<div className="c2-arcade-status-bar">
				<span>
					Drawer: <strong>{drawer}</strong> · Word:{" "}
					<strong style={{ color: "#faa61a" }}>
						{drawer === myName ? word : word.replace(/./g, "• ")}
					</strong>
				</span>
				<div style={{ display: "flex", gap: 6 }}>
					<button type="button" className="c2-btn-secondary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={handleClear}>
						Clear
					</button>
					<button type="button" className="c2-btn-primary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={nextWord}>
						New Word
					</button>
				</div>
			</div>

			<div className="c2-skribbl-layout">
				<div className="c2-skribbl-canvas-col">
					<div className="c2-skribbl-toolbar">
						{SKRIBBL_COLORS.map((c) => (
							<button
								key={c}
								type="button"
								className={`c2-skribbl-swatch${color === c ? " active" : ""}`}
								style={{ background: c }}
								onClick={() => setColor(c)}
							/>
						))}
						<input
							type="range"
							min={2}
							max={16}
							value={brushSize}
							onChange={(e) => setBrushSize(Number(e.target.value))}
							title={`Brush size: ${brushSize}px`}
							style={{ width: 70, marginLeft: 6 }}
						/>
					</div>
					<canvas
						ref={canvasRef}
						width={560}
						height={320}
						className="c2-skribbl-canvas"
						onPointerDown={onPointerDown}
						onPointerMove={onPointerMove}
						onPointerUp={onPointerUp}
						onPointerLeave={onPointerUp}
					/>
				</div>
				<div className="c2-skribbl-guess-col">
					<div className="c2-skribbl-guesses">
						{guesses.length === 0 && (
							<div style={{ color: "#949ba4", fontSize: 12 }}>No guesses yet. Type below!</div>
						)}
						{guesses.map((item, idx) => (
							<div key={idx} className={`c2-skribbl-guess${item.correct ? " correct" : ""}`}>
								<strong>{item.by}:</strong> {item.text}
							</div>
						))}
					</div>
					<form onSubmit={submitGuess} style={{ display: "flex", gap: 6 }}>
						<input
							className="c2-form-input"
							placeholder="Type your guess…"
							value={guessInput}
							onChange={(e) => setGuessInput(e.target.value)}
							style={{ padding: "6px 8px", fontSize: 12 }}
						/>
						<button type="submit" className="c2-btn-primary" style={{ padding: "6px 10px", fontSize: 12 }}>
							Guess
						</button>
					</form>
				</div>
			</div>
		</div>
	);
}

// ---------------- Main Arcade Lobby Modal ----------------
export default function ChatArcadeLobby({ me, activeTargetLabel, wsEvents, onClose, onShareRoom }) {
	const [rooms, setRooms] = useState([]);
	const [activeRoom, setActiveRoom] = useState(null);
	const [selectedGame, setSelectedGame] = useState("connect4");
	const [roomName, setRoomName] = useState("");
	const [joinCode, setJoinCode] = useState("");

	const myId = me?.id || "anon";
	const myName = me?.displayName || me?.name || "Player";

	useEffect(() => {
		if (!wsEvents) return;
		return wsEvents((ev) => {
			if (!ev || ev.type !== "game_lobby_event") return;
			if (ev.action === "room_announce" && ev.room) {
				setRooms((prev) => {
					const exists = prev.some((r) => r.id === ev.room.id);
					return exists
						? prev.map((r) => (r.id === ev.room.id ? { ...r, ...ev.room } : r))
						: [ev.room, ...prev];
				});
			} else if (ev.action === "room_state" && ev.roomId) {
				setRooms((prev) =>
					prev.map((r) => (r.id === ev.roomId ? { ...r, state: ev.state, players: ev.players || r.players } : r))
				);
				setActiveRoom((prev) =>
					prev && prev.id === ev.roomId ? { ...prev, state: ev.state, players: ev.players || prev.players } : prev
				);
			}
		});
	}, [wsEvents]);

	const createRoom = (e) => {
		e.preventDefault();
		const id = makeRoomCode();
		const gameMeta = GAMES.find((g) => g.id === selectedGame) || GAMES[0];
		const room = {
			id,
			name: roomName.trim() || `${myName}'s ${gameMeta.name}`,
			game: selectedGame,
			host: myName,
			players: [myName],
			state: null,
			createdAt: Date.now(),
		};
		setRooms((prev) => [room, ...prev]);
		setActiveRoom(room);
		setRoomName("");
		chatRealtime.sendGameLobby({ action: "room_announce", room });
	};

	const joinRoom = (roomOrCode) => {
		if (typeof roomOrCode === "string") {
			const code = roomOrCode.trim().toUpperCase();
			if (!code) return;
			const found = rooms.find((r) => r.id === code);
			if (found) {
				const updated = { ...found, players: [...new Set([...(found.players || []), myName])] };
				setActiveRoom(updated);
				chatRealtime.sendGameLobby({ action: "room_announce", room: updated });
			} else {
				const fallback = {
					id: code,
					name: `Room ${code}`,
					game: selectedGame,
					host: myName,
					players: [myName],
					state: null,
				};
				setRooms((prev) => [fallback, ...prev]);
				setActiveRoom(fallback);
				chatRealtime.sendGameLobby({ action: "room_announce", room: fallback });
			}
			setJoinCode("");
		} else if (roomOrCode) {
			const updated = { ...roomOrCode, players: [...new Set([...(roomOrCode.players || []), myName])] };
			setActiveRoom(updated);
			chatRealtime.sendGameLobby({ action: "room_announce", room: updated });
		}
	};

	const updateGameState = (nextState) => {
		if (!activeRoom) return;
		setActiveRoom((prev) => (prev ? { ...prev, state: nextState } : prev));
		setRooms((prev) => prev.map((r) => (r.id === activeRoom.id ? { ...r, state: nextState } : r)));
		chatRealtime.sendGameLobby({
			action: "room_state",
			roomId: activeRoom.id,
			state: nextState,
			players: activeRoom.players,
		});
	};

	return (
		<div className="c2-modal-backdrop" onClick={onClose}>
			<div className="c2-modal-card c2-arcade-modal" onClick={(e) => e.stopPropagation()}>
				<div className="c2-modal-header">
					<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
						<span style={{ fontSize: 18 }}>🎮</span>
						<span>Multiplayer Game Lobbies</span>
						{activeRoom && (
							<span className="c2-arcade-room-pill">
								{activeRoom.id} · {GAMES.find((g) => g.id === activeRoom.game)?.name}
							</span>
						)}
					</div>
					<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
						{activeRoom && onShareRoom && (
							<button
								type="button"
								className="c2-btn-secondary"
								style={{ padding: "4px 10px", fontSize: 12 }}
								onClick={() => onShareRoom(activeRoom)}
							>
								Invite {activeTargetLabel || "Chat"}
							</button>
						)}
						{activeRoom && (
							<button
								type="button"
								className="c2-btn-secondary"
								style={{ padding: "4px 10px", fontSize: 12 }}
								onClick={() => setActiveRoom(null)}
							>
								← All Lobbies
							</button>
						)}
						<button type="button" className="c2-header-btn" onClick={onClose} title="Close">
							<Icon name="close" size={18} />
						</button>
					</div>
				</div>

				{!activeRoom ? (
					<div className="c2-arcade-lobby-body">
						<div className="c2-arcade-games-grid">
							{GAMES.map((g) => (
								<button
									key={g.id}
									type="button"
									className={`c2-arcade-game-card${selectedGame === g.id ? " active" : ""}`}
									onClick={() => setSelectedGame(g.id)}
								>
									<span className="c2-arcade-game-icon">{g.icon}</span>
									<div style={{ textAlign: "left" }}>
										<div style={{ fontWeight: 700, color: "#f2f3f5", fontSize: 14 }}>{g.name}</div>
										<div style={{ fontSize: 12, color: "#949ba4" }}>{g.desc}</div>
									</div>
								</button>
							))}
						</div>

						<div className="c2-arcade-actions-row">
							<form onSubmit={createRoom} style={{ display: "flex", gap: 8, flex: 1 }}>
								<input
									className="c2-form-input"
									placeholder="Room name (optional)…"
									value={roomName}
									onChange={(e) => setRoomName(e.target.value)}
									maxLength={40}
								/>
								<button type="submit" className="c2-btn-primary" style={{ whiteSpace: "nowrap" }}>
									+ Create Room
								</button>
							</form>
							<form
								onSubmit={(e) => { e.preventDefault(); joinRoom(joinCode); }}
								style={{ display: "flex", gap: 8 }}
							>
								<input
									className="c2-form-input"
									placeholder="Room code (e.g. ML-4821)"
									value={joinCode}
									onChange={(e) => setJoinCode(e.target.value)}
									style={{ width: 170 }}
								/>
								<button type="submit" className="c2-btn-secondary">
									Join
								</button>
							</form>
						</div>

						<div className="c2-arcade-rooms-section">
							<div className="c2-form-label">Active Rooms ({rooms.length})</div>
							{rooms.length === 0 ? (
								<div style={{ color: "#949ba4", fontSize: 13, padding: "12px 0" }}>
									No active rooms yet. Pick a game above and create one, or enter a friend&apos;s room code!
								</div>
							) : (
								<div className="c2-arcade-rooms-list">
									{rooms.map((r) => {
										const gm = GAMES.find((g) => g.id === r.game);
										return (
											<div key={r.id} className="c2-arcade-room-row">
												<span style={{ fontSize: 20 }}>{gm?.icon || "🎮"}</span>
												<div style={{ flex: 1, minWidth: 0 }}>
													<div style={{ fontWeight: 600, color: "#f2f3f5", fontSize: 14 }}>{r.name}</div>
													<div style={{ fontSize: 12, color: "#949ba4" }}>
														Code: <strong>{r.id}</strong> · Host: {r.host} · Players: {(r.players || []).length}
													</div>
												</div>
												<button type="button" className="c2-btn-primary" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => joinRoom(r)}>
													Join Room
												</button>
											</div>
										);
									})}
								</div>
							)}
						</div>
					</div>
				) : (
					<div className="c2-arcade-stage">
						{activeRoom.game === "connect4" && (
							<Connect4Game state={activeRoom.state} onUpdateState={updateGameState} myName={myName} />
						)}
						{activeRoom.game === "chess" && (
							<ChessGame state={activeRoom.state} onUpdateState={updateGameState} myName={myName} />
						)}
						{activeRoom.game === "uno" && (
							<UnoGame state={activeRoom.state} onUpdateState={updateGameState} myId={myId} myName={myName} />
						)}
						{activeRoom.game === "skribbl" && (
							<SkribblGame
								roomId={activeRoom.id}
								state={activeRoom.state}
								onUpdateState={updateGameState}
								wsEvents={wsEvents}
								myName={myName}
							/>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
