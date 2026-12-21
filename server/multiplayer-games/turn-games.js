/**
 * Server-authoritative turn-based & simultaneous multiplayer game engines.
 *
 * Games implemented:
 * 1. Checkers (8x8, mandatory captures, multi-jump chains, king promotion)
 * 2. Connect 4 (6x7, bestOf 1 | 3, round tracking & win cells)
 * 3. Tic-Tac-Toe (Classic 3x3 & Ultimate 9x9 macro/micro boards)
 * 4. Battleship (10x10, 5-ship fleet, setup/auto/ready/fire, viewer sanitization)
 * 5. Rock Paper Scissors (Best of 5, 15s round timer, hidden simultaneous choice)
 */

const VALID_PLAYERS = new Set(["p1", "p2"]);

function otherPlayer(player) {
  return player === "p1" ? "p2" : "p1";
}

function fail(error) {
  return { ok: false, error };
}

/* ========================================================================== *
 * 1. CHECKERS
 * ========================================================================== */

const CHECKERS_SIZE = 8;

function isDarkSquare(r, c) {
  return (r + c) % 2 === 1;
}

function inCheckersBounds(r, c) {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < CHECKERS_SIZE && c >= 0 && c < CHECKERS_SIZE;
}

function pieceOwner(piece) {
  if (!piece) return null;
  return piece === "b" || piece === "B" ? "p1" : "p2";
}

function isKing(piece) {
  return piece === "B" || piece === "W";
}

function pieceDirections(piece) {
  if (isKing(piece)) {
    return [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
  }
  // p1 ("b") starts at rows 0..2 and moves down (+1); p2 ("w") starts at rows 5..7 and moves up (-1)
  return piece === "b"
    ? [
        [1, -1],
        [1, 1],
      ]
    : [
        [-1, -1],
        [-1, 1],
      ];
}

function getPieceJumps(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const owner = pieceOwner(piece);
  const jumps = [];

  for (const [dr, dc] of pieceDirections(piece)) {
    const midR = r + dr;
    const midC = c + dc;
    const toR = r + dr * 2;
    const toC = c + dc * 2;
    if (!inCheckersBounds(toR, toC)) continue;
    const midPiece = board[midR][midC];
    if (midPiece && pieceOwner(midPiece) !== owner && board[toR][toC] === null) {
      jumps.push({
        from: { r, c },
        to: { r: toR, c: toC },
        capture: { r: midR, c: midC },
      });
    }
  }
  return jumps;
}

function getPieceSimpleMoves(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];

  for (const [dr, dc] of pieceDirections(piece)) {
    const toR = r + dr;
    const toC = c + dc;
    if (!inCheckersBounds(toR, toC)) continue;
    if (board[toR][toC] === null) {
      moves.push({
        from: { r, c },
        to: { r: toR, c: toC },
        capture: null,
      });
    }
  }
  return moves;
}

export function createCheckersState() {
  const board = Array.from({ length: CHECKERS_SIZE }, () => Array(CHECKERS_SIZE).fill(null));
  for (let r = 0; r < CHECKERS_SIZE; r++) {
    for (let c = 0; c < CHECKERS_SIZE; c++) {
      if (!isDarkSquare(r, c)) continue;
      if (r < 3) board[r][c] = "b";
      else if (r > 4) board[r][c] = "w";
    }
  }

  return {
    game: "checkers",
    board,
    turn: "p1", // p1 = black ("b"/"B"), p2 = white ("w"/"W")
    colors: { p1: "b", p2: "w" },
    mustJumpFrom: null,
    winner: null,
    finished: false,
    moveCount: 0,
    lastMove: null,
  };
}

export function getCheckersLegalMoves(state, player = state.turn) {
  if (!state || state.finished) return [];
  if (!VALID_PLAYERS.has(player) || player !== state.turn) return [];

  const { board, mustJumpFrom } = state;

  if (mustJumpFrom) {
    const { r, c } = mustJumpFrom;
    if (!inCheckersBounds(r, c) || pieceOwner(board[r][c]) !== player) return [];
    return getPieceJumps(board, r, c);
  }

  const jumps = [];
  const simpleMoves = [];

  for (let r = 0; r < CHECKERS_SIZE; r++) {
    for (let c = 0; c < CHECKERS_SIZE; c++) {
      const piece = board[r][c];
      if (!piece || pieceOwner(piece) !== player) continue;
      jumps.push(...getPieceJumps(board, r, c));
      if (jumps.length === 0) {
        simpleMoves.push(...getPieceSimpleMoves(board, r, c));
      }
    }
  }

  // Mandatory capture rule: if any jump is available, only jumps are legal.
  return jumps.length > 0 ? jumps : simpleMoves;
}

export function applyCheckersMove(state, player, move) {
  if (!state || state.finished) return fail("Game is already finished");
  if (!VALID_PLAYERS.has(player)) return fail("Invalid player");
  if (player !== state.turn) return fail("Not your turn");
  if (!move || !move.from || !move.to) return fail("Invalid move payload");

  const fromR = move.from.r;
  const fromC = move.from.c;
  const toR = move.to.r;
  const toC = move.to.c;

  if (!inCheckersBounds(fromR, fromC) || !inCheckersBounds(toR, toC)) {
    return fail("Coordinates out of bounds");
  }

  const legalMoves = getCheckersLegalMoves(state, player);
  const matched = legalMoves.find(
    (m) => m.from.r === fromR && m.from.c === fromC && m.to.r === toR && m.to.c === toC
  );

  if (!matched) {
    return fail("Illegal checkers move");
  }

  const nextBoard = state.board.map((row) => row.slice());
  let piece = nextBoard[fromR][fromC];
  nextBoard[fromR][fromC] = null;

  if (matched.capture) {
    nextBoard[matched.capture.r][matched.capture.c] = null;
  }

  let promoted = false;
  if (piece === "b" && toR === CHECKERS_SIZE - 1) {
    piece = "B";
    promoted = true;
  } else if (piece === "w" && toR === 0) {
    piece = "W";
    promoted = true;
  }
  nextBoard[toR][toC] = piece;

  // Multi-jump chain continues on same player's turn unless piece just promoted
  let mustJumpFrom = null;
  let nextTurn = otherPlayer(player);

  if (matched.capture && !promoted) {
    const followUpJumps = getPieceJumps(nextBoard, toR, toC);
    if (followUpJumps.length > 0) {
      mustJumpFrom = { r: toR, c: toC };
      nextTurn = player;
    }
  }

  const nextState = {
    ...state,
    board: nextBoard,
    turn: nextTurn,
    mustJumpFrom,
    moveCount: state.moveCount + 1,
    lastMove: {
      from: matched.from,
      to: matched.to,
      capture: matched.capture,
      promoted,
      player,
    },
  };

  // Check win condition: opponent has no pieces or no legal moves on their turn
  if (nextTurn !== player) {
    let opponentPieces = 0;
    for (let r = 0; r < CHECKERS_SIZE; r++) {
      for (let c = 0; c < CHECKERS_SIZE; c++) {
        if (pieceOwner(nextBoard[r][c]) === nextTurn) opponentPieces++;
      }
    }
    if (opponentPieces === 0 || getCheckersLegalMoves(nextState, nextTurn).length === 0) {
      nextState.winner = player;
      nextState.finished = true;
    }
  }

  return { ok: true, state: nextState, move: nextState.lastMove };
}

/* ========================================================================== *
 * 2. CONNECT 4
 * ========================================================================== */

const C4_ROWS = 6;
const C4_COLS = 7;

function createEmptyC4Board() {
  return Array.from({ length: C4_ROWS }, () => Array(C4_COLS).fill(null));
}

function findC4WinCells(board, r, c, player) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (const [dr, dc] of dirs) {
    const cells = [{ r, c }];

    for (let step = 1; step < C4_COLS; step++) {
      const nr = r + dr * step;
      const nc = c + dc * step;
      if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS || board[nr][nc] !== player) break;
      cells.push({ r: nr, c: nc });
    }
    for (let step = 1; step < C4_COLS; step++) {
      const nr = r - dr * step;
      const nc = c - dc * step;
      if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS || board[nr][nc] !== player) break;
      cells.push({ r: nr, c: nc });
    }

    if (cells.length >= 4) {
      return cells;
    }
  }
  return null;
}

function isC4BoardFull(board) {
  for (let c = 0; c < C4_COLS; c++) {
    if (board[0][c] === null) return false;
  }
  return true;
}

export function createConnect4State(opts = {}) {
  const bestOf = opts?.bestOf === 1 ? 1 : 3;
  return {
    game: "connect4",
    rows: C4_ROWS,
    cols: C4_COLS,
    board: createEmptyC4Board(),
    bestOf,
    targetWins: Math.ceil(bestOf / 2),
    round: 1,
    scores: [0, 0],
    lastWinCells: null,
    turn: "p1",
    winner: null,
    finished: false,
    lastMove: null,
  };
}

export function applyConnect4Move(state, player, colOrMove) {
  if (!state || state.finished) return fail("Game is already finished");
  if (!VALID_PLAYERS.has(player)) return fail("Invalid player");
  if (player !== state.turn) return fail("Not your turn");

  const col = typeof colOrMove === "number" ? colOrMove : colOrMove?.col;
  if (!Number.isInteger(col) || col < 0 || col >= C4_COLS) {
    return fail("Invalid column");
  }

  let dropRow = -1;
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    if (state.board[r][col] === null) {
      dropRow = r;
      break;
    }
  }
  if (dropRow === -1) return fail("Column is full");

  const nextBoard = state.board.map((row) => row.slice());
  nextBoard[dropRow][col] = player;

  const winCells = findC4WinCells(nextBoard, dropRow, col, player);
  if (winCells) {
    const nextScores = state.scores.slice();
    const idx = player === "p1" ? 0 : 1;
    nextScores[idx] += 1;

    if (nextScores[idx] >= state.targetWins) {
      return {
        ok: true,
        state: {
          ...state,
          board: nextBoard,
          scores: nextScores,
          lastWinCells: winCells,
          winner: player,
          finished: true,
          lastMove: { r: dropRow, c: col, player },
        },
        roundResult: { winner: player, winCells, round: state.round },
      };
    }

    // Start next round
    const nextRound = state.round + 1;
    const nextStarter = nextRound % 2 === 1 ? "p1" : "p2";
    return {
      ok: true,
      state: {
        ...state,
        board: createEmptyC4Board(),
        round: nextRound,
        scores: nextScores,
        lastWinCells: winCells,
        turn: nextStarter,
        lastMove: null,
      },
      roundResult: { winner: player, winCells, round: state.round },
    };
  }

  if (isC4BoardFull(nextBoard)) {
    if (state.bestOf === 1) {
      return {
        ok: true,
        state: {
          ...state,
          board: nextBoard,
          lastWinCells: null,
          winner: "draw",
          finished: true,
          lastMove: { r: dropRow, c: col, player },
        },
        roundResult: { winner: "draw", winCells: null, round: state.round },
      };
    }

    // Draw round in bestOf 3: replay round with alternating starter
    const nextStarter = otherPlayer(state.round % 2 === 1 ? "p1" : "p2");
    return {
      ok: true,
      state: {
        ...state,
        board: createEmptyC4Board(),
        lastWinCells: null,
        turn: nextStarter,
        lastMove: null,
      },
      roundResult: { winner: "draw", winCells: null, round: state.round },
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      board: nextBoard,
      turn: otherPlayer(player),
      lastMove: { r: dropRow, c: col, player },
    },
  };
}

/* ========================================================================== *
 * 3. TIC-TAC-TOE (Classic & Ultimate)
 * ========================================================================== */

const TTT_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkTttLine(cells, mark) {
  for (const line of TTT_LINES) {
    if (cells[line[0]] === mark && cells[line[1]] === mark && cells[line[2]] === mark) {
      return line;
    }
  }
  return null;
}

function isTttFull(cells) {
  return cells.every((c) => c !== null);
}

export function createTttState(opts = {}) {
  const mode = opts?.mode === "ultimate" ? "ultimate" : "classic";

  if (mode === "ultimate") {
    return {
      game: "tictactoe",
      mode: "ultimate",
      boards: Array.from({ length: 9 }, () => Array(9).fill(null)),
      macroBoard: Array(9).fill(null),
      activeSubBoard: null,
      marks: { p1: "X", p2: "O" },
      turn: "p1",
      winner: null,
      winLine: null,
      finished: false,
      lastMove: null,
    };
  }

  return {
    game: "tictactoe",
    mode: "classic",
    board: Array(9).fill(null),
    marks: { p1: "X", p2: "O" },
    turn: "p1",
    winner: null,
    winLine: null,
    finished: false,
    lastMove: null,
  };
}

export function applyTttMove(state, player, move) {
  if (!state || state.finished) return fail("Game is already finished");
  if (!VALID_PLAYERS.has(player)) return fail("Invalid player");
  if (player !== state.turn) return fail("Not your turn");

  const mark = state.marks[player];

  if (state.mode === "classic") {
    let index = null;
    if (typeof move === "number") {
      index = move;
    } else if (move && Number.isInteger(move.index)) {
      index = move.index;
    } else if (move && Number.isInteger(move.r) && Number.isInteger(move.c)) {
      if (move.r >= 0 && move.r < 3 && move.c >= 0 && move.c < 3) {
        index = move.r * 3 + move.c;
      }
    }

    if (!Number.isInteger(index) || index < 0 || index > 8) {
      return fail("Invalid cell index");
    }
    if (state.board[index] !== null) {
      return fail("Cell already occupied");
    }

    const nextBoard = state.board.slice();
    nextBoard[index] = mark;

    const winLine = checkTttLine(nextBoard, mark);
    const draw = !winLine && isTttFull(nextBoard);

    return {
      ok: true,
      state: {
        ...state,
        board: nextBoard,
        turn: winLine || draw ? state.turn : otherPlayer(player),
        winner: winLine ? player : draw ? "draw" : null,
        winLine: winLine || null,
        finished: Boolean(winLine || draw),
        lastMove: { index, mark, player },
      },
    };
  }

  // Ultimate Tic-Tac-Toe
  const subBoard = move?.subBoard;
  const cell = move?.cell;
  if (!Number.isInteger(subBoard) || subBoard < 0 || subBoard > 8) {
    return fail("Invalid subBoard index");
  }
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) {
    return fail("Invalid cell index");
  }
  if (state.activeSubBoard !== null && subBoard !== state.activeSubBoard) {
    return fail("Must play in active sub-board");
  }
  if (state.macroBoard[subBoard] !== null) {
    return fail("Sub-board is already decided");
  }
  if (state.boards[subBoard][cell] !== null) {
    return fail("Cell already occupied");
  }

  const nextBoards = state.boards.map((b, idx) => (idx === subBoard ? b.slice() : b));
  nextBoards[subBoard][cell] = mark;

  const nextMacro = state.macroBoard.slice();
  if (checkTttLine(nextBoards[subBoard], mark)) {
    nextMacro[subBoard] = mark;
  } else if (isTttFull(nextBoards[subBoard])) {
    nextMacro[subBoard] = "D";
  }

  const macroWinLine = checkTttLine(nextMacro, mark);
  const macroDraw = !macroWinLine && isTttFull(nextMacro);
  const finished = Boolean(macroWinLine || macroDraw);
  const nextActive = finished ? null : nextMacro[cell] === null ? cell : null;

  return {
    ok: true,
    state: {
      ...state,
      boards: nextBoards,
      macroBoard: nextMacro,
      activeSubBoard: nextActive,
      turn: finished ? state.turn : otherPlayer(player),
      winner: macroWinLine ? player : macroDraw ? "draw" : null,
      winLine: macroWinLine || null,
      finished,
      lastMove: { subBoard, cell, mark, player },
    },
  };
}

/* ========================================================================== *
 * 4. BATTLESHIP
 * ========================================================================== */

const BS_SIZE = 10;
const BS_FLEET_SPEC = [
  { id: "carrier", name: "Carrier", size: 5 },
  { id: "battleship", name: "Battleship", size: 4 },
  { id: "cruiser", name: "Cruiser", size: 3 },
  { id: "submarine", name: "Submarine", size: 3 },
  { id: "destroyer", name: "Destroyer", size: 2 },
];
const BS_SIZES_SORTED = [5, 4, 3, 3, 2];

function inBsBounds(r, c) {
  return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < BS_SIZE && c >= 0 && c < BS_SIZE;
}

function normalizeShipPlacement(rawShips) {
  if (!Array.isArray(rawShips) || rawShips.length !== BS_FLEET_SPEC.length) {
    return { ok: false, error: "Must place exactly 5 ships" };
  }

  const occupied = new Set();
  const normalized = [];
  const sizes = [];

  for (let i = 0; i < rawShips.length; i++) {
    const s = rawShips[i];
    if (!s || typeof s !== "object") return fail("Invalid ship object");

    let cells = [];
    if (Array.isArray(s.cells)) {
      cells = s.cells.map((cell) => ({ r: cell.r, c: cell.c }));
    } else {
      const r = Number.isInteger(s.r) ? s.r : s.row;
      const c = Number.isInteger(s.c) ? s.c : s.col;
      const size = s.size;
      const horizontal =
        typeof s.horizontal === "boolean" ? s.horizontal : s.orientation !== "v";
      if (!Number.isInteger(size) || size < 2 || size > 5) {
        return fail("Invalid ship size");
      }
      for (let k = 0; k < size; k++) {
        cells.push({
          r: horizontal ? r : r + k,
          c: horizontal ? c + k : c,
        });
      }
    }

    if (cells.length < 2 || cells.length > 5) return fail("Invalid ship length");

    // Verify bounds, no overlaps, and straight contiguous line
    const sameRow = cells.every((cell) => cell.r === cells[0].r);
    const sameCol = cells.every((cell) => cell.c === cells[0].c);
    if (!sameRow && !sameCol) return fail("Ship cells must form a straight line");

    const coords = cells.map((cell) => (sameRow ? cell.c : cell.r)).sort((a, b) => a - b);
    for (let k = 1; k < coords.length; k++) {
      if (coords[k] !== coords[k - 1] + 1) {
        return fail("Ship cells must be contiguous");
      }
    }

    for (const cell of cells) {
      if (!inBsBounds(cell.r, cell.c)) return fail("Ship placement out of bounds");
      const key = `${cell.r},${cell.c}`;
      if (occupied.has(key)) return fail("Ships cannot overlap");
      occupied.add(key);
    }

    sizes.push(cells.length);
    normalized.push({
      id: s.id || `ship_${i}`,
      name: s.name || `Ship ${cells.length}`,
      size: cells.length,
      cells,
      hits: [],
      sunk: false,
    });
  }

  const sortedSizes = sizes.slice().sort((a, b) => b - a);
  for (let i = 0; i < BS_SIZES_SORTED.length; i++) {
    if (sortedSizes[i] !== BS_SIZES_SORTED[i]) {
      return fail("Fleet must consist of ships with sizes [5, 4, 3, 3, 2]");
    }
  }

  return { ok: true, ships: normalized };
}

function generateAutoFleet() {
  const occupied = new Set();
  const ships = [];

  for (const spec of BS_FLEET_SPEC) {
    let placed = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const horizontal = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horizontal ? BS_SIZE : BS_SIZE - spec.size + 1));
      const c = Math.floor(Math.random() * (horizontal ? BS_SIZE - spec.size + 1 : BS_SIZE));
      const cells = [];
      let conflict = false;

      for (let k = 0; k < spec.size; k++) {
        const cr = horizontal ? r : r + k;
        const cc = horizontal ? c + k : c;
        const key = `${cr},${cc}`;
        if (occupied.has(key)) {
          conflict = true;
          break;
        }
        cells.push({ r: cr, c: cc });
      }

      if (!conflict) {
        for (const cell of cells) occupied.add(`${cell.r},${cell.c}`);
        ships.push({
          id: spec.id,
          name: spec.name,
          size: spec.size,
          cells,
          hits: [],
          sunk: false,
        });
        placed = true;
        break;
      }
    }
    if (!placed) {
      return generateAutoFleet();
    }
  }
  return ships;
}

export function createBattleshipState() {
  return {
    game: "battleship",
    size: BS_SIZE,
    fleetSpec: BS_FLEET_SPEC.map((s) => ({ ...s })),
    phase: "setup", // "setup" | "play" | "finished"
    turn: "p1",
    ready: { p1: false, p2: false },
    boards: {
      p1: {
        ships: [],
        shotsReceived: [], // { r, c, hit }
      },
      p2: {
        ships: [],
        shotsReceived: [],
      },
    },
    winner: null,
    finished: false,
    lastShot: null,
  };
}

export function applyBattleshipAction(state, player, action) {
  if (!state) return fail("Invalid state");
  if (!VALID_PLAYERS.has(player)) return fail("Invalid player");
  if (!action || typeof action.type !== "string") return fail("Invalid action");

  if (state.phase === "setup") {
    if (action.type === "place") {
      const res = normalizeShipPlacement(action.ships);
      if (!res.ok) return res;

      const nextBoards = {
        ...state.boards,
        [player]: {
          ...state.boards[player],
          ships: res.ships,
        },
      };
      return {
        ok: true,
        state: {
          ...state,
          boards: nextBoards,
          ready: { ...state.ready, [player]: false },
        },
      };
    }

    if (action.type === "auto") {
      const ships = generateAutoFleet();
      const nextBoards = {
        ...state.boards,
        [player]: {
          ...state.boards[player],
          ships,
        },
      };
      return {
        ok: true,
        state: {
          ...state,
          boards: nextBoards,
          ready: { ...state.ready, [player]: false },
        },
      };
    }

    if (action.type === "ready") {
      const wantReady = action.ready !== false;
      if (wantReady && state.boards[player].ships.length !== BS_FLEET_SPEC.length) {
        return fail("Place all 5 ships before marking ready");
      }

      const nextReady = { ...state.ready, [player]: wantReady };
      const bothReady = nextReady.p1 && nextReady.p2;

      return {
        ok: true,
        state: {
          ...state,
          ready: nextReady,
          phase: bothReady ? "play" : "setup",
          turn: "p1",
        },
      };
    }

    return fail("Invalid action during setup phase");
  }

  if (state.phase === "play") {
    if (state.finished) return fail("Game is already finished");
    if (action.type !== "fire") return fail("Invalid action during play phase");
    if (player !== state.turn) return fail("Not your turn");

    const r = Number.isInteger(action.r) ? action.r : action.row;
    const c = Number.isInteger(action.c) ? action.c : action.col;
    if (!inBsBounds(r, c)) return fail("Coordinates out of bounds");

    const target = otherPlayer(player);
    const targetBoard = state.boards[target];
    if (targetBoard.shotsReceived.some((s) => s.r === r && s.c === c)) {
      return fail("Cell already targeted");
    }

    let hit = false;
    let sunkShip = null;

    const nextShips = targetBoard.shotsReceived && targetBoard.ships.map((ship) => {
      const matchesCell = ship.cells.some((cell) => cell.r === r && cell.c === c);
      if (!matchesCell) return ship;
      hit = true;
      const nextHits = [...ship.hits, { r, c }];
      const sunk = nextHits.length >= ship.size;
      const updated = { ...ship, hits: nextHits, sunk };
      if (sunk) {
        sunkShip = { id: updated.id, name: updated.name, size: updated.size, cells: updated.cells };
      }
      return updated;
    });

    const nextShots = [...targetBoard.shotsReceived, { r, c, hit }];
    const allSunk = nextShips.every((ship) => ship.sunk);

    const nextState = {
      ...state,
      phase: allSunk ? "finished" : "play",
      turn: allSunk ? state.turn : target,
      winner: allSunk ? player : null,
      finished: allSunk,
      boards: {
        ...state.boards,
        [target]: {
          ships: nextShips,
          shotsReceived: nextShots,
        },
      },
      lastShot: { by: player, target, r, c, hit, sunk: sunkShip },
    };

    return {
      ok: true,
      state: nextState,
      result: { r, c, hit, sunk: sunkShip, gameOver: allSunk },
    };
  }

  return fail("Game is already finished");
}

function sanitizeBattleshipBoard(board, showAllShips) {
  const ships = showAllShips
    ? board.ships.map((s) => ({
        id: s.id,
        name: s.name,
        size: s.size,
        cells: s.cells.map((cell) => ({ ...cell })),
        hits: s.hits.map((h) => ({ ...h })),
        sunk: s.sunk,
      }))
    : board.ships
        .filter((s) => s.sunk)
        .map((s) => ({
          id: s.id,
          name: s.name,
          size: s.size,
          cells: s.cells.map((cell) => ({ ...cell })),
          hits: s.hits.map((h) => ({ ...h })),
          sunk: true,
        }));

  return {
    ships,
    placedCount: board.ships.length,
    remainingShips: board.ships.filter((s) => !s.sunk).length,
    shotsReceived: board.shotsReceived.map((s) => ({ ...s })),
  };
}

export function sanitizeBattleshipForViewer(state, viewerRole) {
  if (!state) return null;
  const isP1 = viewerRole === "p1";
  const isP2 = viewerRole === "p2";

  return {
    game: state.game,
    size: state.size,
    fleetSpec: state.fleetSpec,
    phase: state.phase,
    turn: state.turn,
    ready: { ...state.ready },
    boards: {
      p1: sanitizeBattleshipBoard(state.boards.p1, isP1),
      p2: sanitizeBattleshipBoard(state.boards.p2, isP2),
    },
    winner: state.winner,
    finished: state.finished,
    lastShot: state.lastShot ? { ...state.lastShot } : null,
  };
}

/* ========================================================================== *
 * 5. ROCK PAPER SCISSORS (Best of 5, 15s Timer)
 * ========================================================================== */

const RPS_CHOICES = ["rock", "paper", "scissors"];
const RPS_ROUND_MS = 15000;
const RPS_TARGET_WINS = 3;

function resolveRpsRoundWinner(c1, c2) {
  if (c1 === c2) return "draw";
  if (
    (c1 === "rock" && c2 === "scissors") ||
    (c1 === "paper" && c2 === "rock") ||
    (c1 === "scissors" && c2 === "paper")
  ) {
    return "p1";
  }
  return "p2";
}

function randomRpsChoice() {
  return RPS_CHOICES[Math.floor(Math.random() * RPS_CHOICES.length)];
}

function finalizeRpsRound(state, p1Choice, p2Choice, autoPicked, now) {
  const roundWinner = resolveRpsRoundWinner(p1Choice, p2Choice);
  const nextScores = state.scores.slice();
  if (roundWinner === "p1") nextScores[0] += 1;
  else if (roundWinner === "p2") nextScores[1] += 1;

  const entry = {
    round: state.round,
    p1: p1Choice,
    p2: p2Choice,
    winner: roundWinner,
    autoPicked: { ...autoPicked },
  };
  const nextHistory = [...state.roundHistory, entry];

  const matchWinner =
    nextScores[0] >= state.targetWins
      ? "p1"
      : nextScores[1] >= state.targetWins
        ? "p2"
        : null;

  const nextState = {
    ...state,
    round: matchWinner ? state.round : state.round + 1,
    scores: nextScores,
    choices: { p1: null, p2: null },
    roundDeadline: matchWinner ? null : now + RPS_ROUND_MS,
    roundHistory: nextHistory,
    winner: matchWinner,
    finished: Boolean(matchWinner),
  };

  return { state: nextState, roundResult: entry };
}

export function createRpsState(now = Date.now()) {
  return {
    game: "rps",
    bestOf: 5,
    targetWins: RPS_TARGET_WINS,
    roundDurationMs: RPS_ROUND_MS,
    round: 1,
    scores: [0, 0],
    choices: { p1: null, p2: null },
    roundDeadline: now + RPS_ROUND_MS,
    roundHistory: [],
    winner: null,
    finished: false,
  };
}

export function applyRpsChoice(state, player, choice, now = Date.now()) {
  if (!state || state.finished) return fail("Game is already finished");
  if (!VALID_PLAYERS.has(player)) return fail("Invalid player");
  if (!RPS_CHOICES.includes(choice)) return fail("Invalid RPS choice");
  if (state.choices[player] !== null) return fail("Choice already locked for this round");

  const nextChoices = { ...state.choices, [player]: choice };

  if (nextChoices.p1 !== null && nextChoices.p2 !== null) {
    const { state: resolvedState, roundResult } = finalizeRpsRound(
      state,
      nextChoices.p1,
      nextChoices.p2,
      { p1: false, p2: false },
      now
    );
    return { ok: true, state: resolvedState, roundResult };
  }

  return {
    ok: true,
    state: {
      ...state,
      choices: nextChoices,
    },
  };
}

export function tickRpsRound(state, now = Date.now()) {
  if (!state || state.finished || !state.roundDeadline || now < state.roundDeadline) {
    return { ok: true, changed: false, state };
  }

  const autoPicked = {
    p1: state.choices.p1 === null,
    p2: state.choices.p2 === null,
  };
  const p1Choice = state.choices.p1 ?? randomRpsChoice();
  const p2Choice = state.choices.p2 ?? randomRpsChoice();

  const { state: resolvedState, roundResult } = finalizeRpsRound(
    state,
    p1Choice,
    p2Choice,
    autoPicked,
    now
  );

  return { ok: true, changed: true, state: resolvedState, roundResult };
}

export function sanitizeRpsForViewer(state, viewerRole) {
  if (!state) return null;
  const bothPicked = state.choices.p1 !== null && state.choices.p2 !== null;
  const revealAll = state.finished || bothPicked;

  return {
    game: state.game,
    bestOf: state.bestOf,
    targetWins: state.targetWins,
    roundDurationMs: state.roundDurationMs,
    round: state.round,
    scores: state.scores.slice(),
    hasChosen: {
      p1: state.choices.p1 !== null,
      p2: state.choices.p2 !== null,
    },
    choices: {
      p1: revealAll || viewerRole === "p1" ? state.choices.p1 : null,
      p2: revealAll || viewerRole === "p2" ? state.choices.p2 : null,
    },
    roundDeadline: state.roundDeadline,
    roundHistory: state.roundHistory.map((h) => ({ ...h, autoPicked: { ...h.autoPicked } })),
    winner: state.winner,
    finished: state.finished,
  };
}
