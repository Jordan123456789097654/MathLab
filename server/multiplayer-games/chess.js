/**
 * Server-authoritative Chess engine.
 *
 * Board representation: 8x8 array where row 0 is rank 8 (Black back rank)
 * and row 7 is rank 1 (White back rank).
 * Uppercase letters = White (`PNBRQK`), lowercase = Black (`pnbrqk`), `null` = empty.
 */

const TIME_CONTROLS = {
  blitz3: 180_000,
  blitz5: 300_000,
  rapid10: 600_000,
};

const FILES = "abcdefgh";
const PROMOTION_PIECES = new Set(["q", "r", "b", "n"]);

function isWhitePiece(piece) {
  return typeof piece === "string" && piece >= "A" && piece <= "Z";
}

function getPieceColor(piece) {
  if (!piece) return null;
  return isWhitePiece(piece) ? "w" : "b";
}

function inBounds(r, c) {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < 8 && c >= 0 && c < 8;
}

function toAlgebraic(r, c) {
  return `${FILES[c]}${8 - r}`;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function createInitialBoard() {
  return [
    ["r", "n", "b", "q", "k", "b", "n", "r"],
    ["p", "p", "p", "p", "p", "p", "p", "p"],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    ["P", "P", "P", "P", "P", "P", "P", "P"],
    ["R", "N", "B", "Q", "K", "B", "N", "R"],
  ];
}

/**
 * Creates a fresh Chess game state.
 */
export function createChessState(options = {}) {
  const timeControl = TIME_CONTROLS[options.timeControl] ? options.timeControl : "blitz5";
  const initialMs = TIME_CONTROLS[timeControl];
  const now = typeof options.now === "number" ? options.now : Date.now();

  return {
    board: createInitialBoard(),
    turn: "w",
    castling: { K: true, Q: true, k: true, q: true },
    enPassant: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    timeControl,
    clocks: { w: initialMs, b: initialMs },
    lastTickAt: now,
    moves: [],
    captured: { w: [], b: [] },
    inCheck: null,
    status: "playing",
    winner: null,
    endReason: null,
  };
}

function findKing(board, color) {
  const target = color === "w" ? "K" : "k";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  return null;
}

/**
 * Returns true if square (r, c) is attacked by any piece of `attackerColor`.
 */
function isSquareAttacked(board, r, c, attackerColor) {
  const pawnDir = attackerColor === "w" ? 1 : -1;
  const attackerPawn = attackerColor === "w" ? "P" : "p";
  for (const dc of [-1, 1]) {
    const pr = r + pawnDir;
    const pc = c + dc;
    if (inBounds(pr, pc) && board[pr][pc] === attackerPawn) return true;
  }

  const attackerKnight = attackerColor === "w" ? "N" : "n";
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc) && board[nr][nc] === attackerKnight) return true;
  }

  const attackerKing = attackerColor === "w" ? "K" : "k";
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = r + dr;
      const kc = c + dc;
      if (inBounds(kr, kc) && board[kr][kc] === attackerKing) return true;
    }
  }

  const attackerRook = attackerColor === "w" ? "R" : "r";
  const attackerBishop = attackerColor === "w" ? "B" : "b";
  const attackerQueen = attackerColor === "w" ? "Q" : "q";

  const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of orthoDirs) {
    let cr = r + dr;
    let cc = c + dc;
    while (inBounds(cr, cc)) {
      const p = board[cr][cc];
      if (p) {
        if (p === attackerRook || p === attackerQueen) return true;
        break;
      }
      cr += dr;
      cc += dc;
    }
  }

  const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diagDirs) {
    let cr = r + dr;
    let cc = c + dc;
    while (inBounds(cr, cc)) {
      const p = board[cr][cc];
      if (p) {
        if (p === attackerBishop || p === attackerQueen) return true;
        break;
      }
      cr += dr;
      cc += dc;
    }
  }

  return false;
}

function isKingInCheck(board, color) {
  const king = findKing(board, color);
  if (!king) return false;
  const enemy = color === "w" ? "b" : "w";
  return isSquareAttacked(board, king.r, king.c, enemy);
}

function getPseudoLegalMoves(state, r, c) {
  const board = state.board;
  const piece = board[r][c];
  if (!piece) return [];

  const color = getPieceColor(piece);
  const enemy = color === "w" ? "b" : "w";
  const type = piece.toLowerCase();
  const moves = [];

  if (type === "p") {
    const dir = color === "w" ? -1 : 1;
    const startRow = color === "w" ? 6 : 1;
    const promoRow = color === "w" ? 0 : 7;

    const oneStepR = r + dir;
    if (inBounds(oneStepR, c) && !board[oneStepR][c]) {
      if (oneStepR === promoRow) {
        moves.push({ toR: oneStepR, toC: c, promo: true });
      } else {
        moves.push({ toR: oneStepR, toC: c });
        const twoStepR = r + dir * 2;
        if (r === startRow && !board[twoStepR][c]) {
          moves.push({ toR: twoStepR, toC: c });
        }
      }
    }

    for (const dc of [-1, 1]) {
      const capR = r + dir;
      const capC = c + dc;
      if (!inBounds(capR, capC)) continue;
      const target = board[capR][capC];
      if (target && getPieceColor(target) === enemy) {
        if (capR === promoRow) {
          moves.push({ toR: capR, toC: capC, promo: true });
        } else {
          moves.push({ toR: capR, toC: capC });
        }
      } else if (
        state.enPassant &&
        state.enPassant.r === capR &&
        state.enPassant.c === capC
      ) {
        moves.push({ toR: capR, toC: capC, enPassant: true });
      }
    }
    return moves;
  }

  if (type === "n") {
    const offsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of offsets) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = board[nr][nc];
      if (!target || getPieceColor(target) === enemy) {
        moves.push({ toR: nr, toC: nc });
      }
    }
    return moves;
  }

  if (type === "b" || type === "r" || type === "q") {
    const dirs = [];
    if (type === "b" || type === "q") {
      dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    }
    if (type === "r" || type === "q") {
      dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    }
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          moves.push({ toR: nr, toC: nc });
        } else {
          if (getPieceColor(target) === enemy) {
            moves.push({ toR: nr, toC: nc });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return moves;
  }

  if (type === "k") {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const target = board[nr][nc];
        if (!target || getPieceColor(target) === enemy) {
          moves.push({ toR: nr, toC: nc });
        }
      }
    }

    // Castling
    const homeRow = color === "w" ? 7 : 0;
    const rookChar = color === "w" ? "R" : "r";
    if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, enemy)) {
      const kingSideKey = color === "w" ? "K" : "k";
      if (
        state.castling[kingSideKey] &&
        board[homeRow][7] === rookChar &&
        !board[homeRow][5] &&
        !board[homeRow][6] &&
        !isSquareAttacked(board, homeRow, 5, enemy) &&
        !isSquareAttacked(board, homeRow, 6, enemy)
      ) {
        moves.push({ toR: homeRow, toC: 6, castle: kingSideKey });
      }

      const queenSideKey = color === "w" ? "Q" : "q";
      if (
        state.castling[queenSideKey] &&
        board[homeRow][0] === rookChar &&
        !board[homeRow][1] &&
        !board[homeRow][2] &&
        !board[homeRow][3] &&
        !isSquareAttacked(board, homeRow, 3, enemy) &&
        !isSquareAttacked(board, homeRow, 2, enemy)
      ) {
        moves.push({ toR: homeRow, toC: 2, castle: queenSideKey });
      }
    }
    return moves;
  }

  return moves;
}

function simulateMoveOnBoard(board, fromR, fromC, move) {
  const next = cloneBoard(board);
  const piece = next[fromR][fromC];
  next[fromR][fromC] = null;
  next[move.toR][move.toC] = piece;

  if (move.enPassant) {
    next[fromR][move.toC] = null;
  }

  if (move.castle) {
    const homeRow = fromR;
    if (move.castle === "K" || move.castle === "k") {
      next[homeRow][5] = next[homeRow][7];
      next[homeRow][7] = null;
    } else {
      next[homeRow][3] = next[homeRow][0];
      next[homeRow][0] = null;
    }
  }

  return next;
}

/**
 * Returns all legal moves for the piece at (r, c), filtered so the moving side's
 * king is never left in check.
 */
export function getLegalMoves(state, r, c) {
  if (!state || state.status !== "playing") return [];
  if (!inBounds(r, c)) return [];

  const piece = state.board[r][c];
  if (!piece) return [];

  const color = getPieceColor(piece);
  const pseudo = getPseudoLegalMoves(state, r, c);

  return pseudo.filter((move) => {
    const nextBoard = simulateMoveOnBoard(state.board, r, c, move);
    return !isKingInCheck(nextBoard, color);
  });
}

function hasAnyLegalMoves(state, color) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.board[r][c];
      if (piece && getPieceColor(piece) === color) {
        if (getLegalMoves(state, r, c).length > 0) return true;
      }
    }
  }
  return false;
}

function isInsufficientMaterial(board) {
  const minors = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const lower = piece.toLowerCase();
      if (lower === "k") continue;
      if (lower === "p" || lower === "r" || lower === "q") return false;
      minors.push({ type: lower, color: getPieceColor(piece), squareColor: (r + c) % 2 });
    }
  }

  if (minors.length <= 1) return true; // K vs K, K+B vs K, K+N vs K
  if (
    minors.length === 2 &&
    minors[0].type === "b" &&
    minors[1].type === "b" &&
    minors[0].color !== minors[1].color &&
    minors[0].squareColor === minors[1].squareColor
  ) {
    return true;
  }
  return false;
}

/**
 * Deducts elapsed time from the active turn's clock and ends the game on timeout.
 */
export function tickChessClock(state, now = Date.now()) {
  if (!state || state.status !== "playing") return state;

  const last = typeof state.lastTickAt === "number" ? state.lastTickAt : now;
  const elapsed = Math.max(0, now - last);
  const active = state.turn;

  state.clocks[active] = Math.max(0, state.clocks[active] - elapsed);
  state.lastTickAt = now;

  if (state.clocks[active] <= 0) {
    state.clocks[active] = 0;
    state.status = "timeout";
    state.winner = active === "w" ? "b" : "w";
    state.endReason = "timeout";
  }

  return state;
}

/**
 * Validates and applies a move for `color`, updating clocks, castling rights,
 * en passant, promotion, and terminal game conditions.
 */
export function applyChessMove(state, color, { fromR, fromC, toR, toC, promotion = "q" } = {}, now = Date.now()) {
  if (!state || state.status !== "playing") {
    return { ok: false, error: "Game is already over." };
  }
  if (color !== "w" && color !== "b") {
    return { ok: false, error: "Invalid player color." };
  }
  if (color !== state.turn) {
    return { ok: false, error: "Not your turn." };
  }
  if (!inBounds(fromR, fromC) || !inBounds(toR, toC)) {
    return { ok: false, error: "Coordinates out of bounds." };
  }

  // Check clock expiration before applying the move
  const last = typeof state.lastTickAt === "number" ? state.lastTickAt : now;
  const elapsed = Math.max(0, now - last);
  const remainingClock = state.clocks[color] - elapsed;
  if (remainingClock <= 0) {
    tickChessClock(state, now);
    return { ok: false, error: "Time expired." };
  }

  const piece = state.board[fromR][fromC];
  if (!piece || getPieceColor(piece) !== color) {
    return { ok: false, error: "No movable piece at source square." };
  }

  const legalMoves = getLegalMoves(state, fromR, fromC);
  const move = legalMoves.find((m) => m.toR === toR && m.toC === toC);
  if (!move) {
    return { ok: false, error: "Illegal move." };
  }

  const promoLower = String(promotion || "q").toLowerCase();
  if (move.promo && !PROMOTION_PIECES.has(promoLower)) {
    return { ok: false, error: "Invalid promotion piece." };
  }

  const nextBoard = simulateMoveOnBoard(state.board, fromR, fromC, move);
  const nextCaptured = {
    w: state.captured.w.slice(),
    b: state.captured.b.slice(),
  };

  let capturedPiece = state.board[toR][toC];
  if (move.enPassant) {
    capturedPiece = state.board[fromR][toC];
  }
  if (capturedPiece) {
    nextCaptured[color].push(capturedPiece);
  }

  let notation = `${toAlgebraic(fromR, fromC)}${toAlgebraic(toR, toC)}`;
  if (move.promo) {
    nextBoard[toR][toC] = color === "w" ? promoLower.toUpperCase() : promoLower;
    notation += promoLower;
  }

  // Update castling rights
  const nextCastling = { ...state.castling };
  const pieceLower = piece.toLowerCase();
  if (pieceLower === "k") {
    if (color === "w") {
      nextCastling.K = false;
      nextCastling.Q = false;
    } else {
      nextCastling.k = false;
      nextCastling.q = false;
    }
  } else if (pieceLower === "r") {
    if (fromR === 7 && fromC === 7) nextCastling.K = false;
    if (fromR === 7 && fromC === 0) nextCastling.Q = false;
    if (fromR === 0 && fromC === 7) nextCastling.k = false;
    if (fromR === 0 && fromC === 0) nextCastling.q = false;
  }
  if (toR === 7 && toC === 7) nextCastling.K = false;
  if (toR === 7 && toC === 0) nextCastling.Q = false;
  if (toR === 0 && toC === 7) nextCastling.k = false;
  if (toR === 0 && toC === 0) nextCastling.q = false;

  // Update en passant target
  const nextEnPassant =
    pieceLower === "p" && Math.abs(toR - fromR) === 2
      ? { r: (fromR + toR) / 2, c: fromC }
      : null;

  const isResetHalfMove = pieceLower === "p" || Boolean(capturedPiece);
  const nextHalfMoveClock = isResetHalfMove ? 0 : state.halfMoveClock + 1;
  const nextFullMoveNumber = color === "b" ? state.fullMoveNumber + 1 : state.fullMoveNumber;
  const nextTurn = color === "w" ? "b" : "w";

  const nextState = {
    ...state,
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
    halfMoveClock: nextHalfMoveClock,
    fullMoveNumber: nextFullMoveNumber,
    clocks: {
      ...state.clocks,
      [color]: remainingClock,
    },
    lastTickAt: now,
    moves: [...state.moves, notation],
    captured: nextCaptured,
    inCheck: null,
    status: "playing",
    winner: null,
    endReason: null,
  };

  const opponentInCheck = isKingInCheck(nextBoard, nextTurn);
  nextState.inCheck = opponentInCheck ? nextTurn : null;

  if (!hasAnyLegalMoves(nextState, nextTurn)) {
    if (opponentInCheck) {
      nextState.status = "checkmate";
      nextState.winner = color;
      nextState.endReason = "checkmate";
    } else {
      nextState.status = "stalemate";
      nextState.winner = "draw";
      nextState.endReason = "stalemate";
    }
  } else if (nextHalfMoveClock >= 100) {
    nextState.status = "draw";
    nextState.winner = "draw";
    nextState.endReason = "fifty-move";
  } else if (isInsufficientMaterial(nextBoard)) {
    nextState.status = "draw";
    nextState.winner = "draw";
    nextState.endReason = "insufficient-material";
  }

  return { ok: true, state: nextState };
}

/**
 * Returns a viewer-safe state with `legalMovesMap` populated only when it is
 * `viewerColor`'s turn and the game is still in progress.
 */
export function sanitizeChessForViewer(state, viewerColor) {
  const legalMovesMap = {};
  if (
    state &&
    state.status === "playing" &&
    (viewerColor === "w" || viewerColor === "b") &&
    viewerColor === state.turn
  ) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = state.board[r][c];
        if (piece && getPieceColor(piece) === viewerColor) {
          const moves = getLegalMoves(state, r, c);
          if (moves.length > 0) {
            legalMovesMap[`${r},${c}`] = moves;
          }
        }
      }
    }
  }

  return {
    ...state,
    board: cloneBoard(state.board),
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    clocks: { ...state.clocks },
    moves: state.moves.slice(),
    captured: {
      w: state.captured.w.slice(),
      b: state.captured.b.slice(),
    },
    legalMovesMap,
  };
}
