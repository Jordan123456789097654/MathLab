// server/multiplayer.js
// Multiplayer room manager, WebSocket hub (/ws/multiplayer), REST endpoints (/api/multiplayer/*),
// wager escrow/payouts, and 30Hz / 1Hz game loops for all 8 supported games.
import crypto from "node:crypto";
import { WebSocketServer } from "ws";
import {
	createPongState,
	applyPongInput,
	stepPong,
	createTronState,
	applyTronInput,
	stepTron,
} from "./multiplayer-games/realtime-games.js";

const VALID_GAMES = new Set([
	"chess",
	"checkers",
	"connect4",
	"tictactoe",
	"battleship",
	"pong",
	"tron",
	"rps",
]);

const MAX_WAGER = 1_000_000;
const FINISHED_ROOM_TTL_MS = 5 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 25_000;

let chessEngine = null;
let turnEngine = null;
const enginesReady = Promise.all([
	import("./multiplayer-games/chess.js").then((m) => { chessEngine = m; }).catch(() => null),
	import("./multiplayer-games/turn-games.js").then((m) => { turnEngine = m; }).catch(() => null),
]);

function normalizeWinner(raw) {
	if (raw === "p1" || raw === "w" || raw === "white" || raw === "host" || raw === 1) return "p1";
	if (raw === "p2" || raw === "b" || raw === "black" || raw === "guest" || raw === 2) return "p2";
	if (raw === "draw" || raw === "tie") return "draw";
	return null;
}

function sendWs(ws, payload) {
	if (ws && ws.readyState === 1) {
		try {
			ws.send(JSON.stringify(payload));
		} catch {}
	}
}

function callFirst(mod, names, ...args) {
	if (!mod) return undefined;
	for (const name of names) {
		if (typeof mod[name] === "function") return mod[name](...args);
	}
	return undefined;
}

function createInitialGameState(game, options) {
	const opts = options && typeof options === "object" ? options : {};
	switch (game) {
		case "pong":
			return createPongState(opts);
		case "tron":
			return createTronState(opts);
		case "chess": {
			const state = callFirst(chessEngine, ["createChessState", "createChess", "createGame"], opts);
			if (state) return state;
			throw new Error("Chess engine is not available.");
		}
		case "checkers": {
			const state = callFirst(turnEngine, ["createCheckersState", "createCheckers"], opts);
			if (state) return state;
			throw new Error("Checkers engine is not available.");
		}
		case "connect4": {
			const state = callFirst(turnEngine, ["createConnect4State", "createConnect4"], opts);
			if (state) return state;
			throw new Error("Connect 4 engine is not available.");
		}
		case "tictactoe": {
			const state = callFirst(turnEngine, ["createTictactoeState", "createTicTacToeState", "createTictactoe"], opts);
			if (state) return state;
			throw new Error("Tic-Tac-Toe engine is not available.");
		}
		case "battleship": {
			const state = callFirst(turnEngine, ["createBattleshipState", "createBattleship"], opts);
			if (state) return state;
			throw new Error("Battleship engine is not available.");
		}
		case "rps": {
			const state = callFirst(turnEngine, ["createRpsState", "createRPSState", "createRps"], opts);
			if (state) return state;
			throw new Error("Rock Paper Scissors engine is not available.");
		}
		default:
			throw new Error(`Unsupported game: ${game}`);
	}
}

function applyGameAction(game, state, role, action) {
	if (!state) return { ok: false, error: "Game has not started." };
	if (role !== "p1" && role !== "p2") return { ok: false, error: "Spectators cannot perform actions." };

	switch (game) {
		case "pong": {
			applyPongInput(state, role, action);
			return { ok: true, state };
		}
		case "tron": {
			const dir = typeof action === "string" ? action : action?.dir;
			applyTronInput(state, role, dir);
			return { ok: true, state };
		}
		case "chess": {
			const res = callFirst(chessEngine, ["applyChessMove", "makeChessMove", "moveChess"], state, role, action);
			if (!res) return { ok: false, error: "Chess engine is not available." };
			if (res.ok === false) return { ok: false, error: res.error || "Illegal chess move." };
			return { ok: true, state: res.state || res };
		}
		case "checkers": {
			const res = callFirst(turnEngine, ["applyCheckersMove", "makeCheckersMove"], state, role, action);
			if (!res) return { ok: false, error: "Checkers engine is not available." };
			if (res.ok === false) return { ok: false, error: res.error || "Illegal checkers move." };
			return { ok: true, state: res.state || res };
		}
		case "connect4": {
			const res = callFirst(turnEngine, ["applyConnect4Move", "makeConnect4Move"], state, role, action);
			if (!res) return { ok: false, error: "Connect 4 engine is not available." };
			if (res.ok === false) return { ok: false, error: res.error || "Illegal Connect 4 move." };
			return { ok: true, state: res.state || res };
		}
		case "tictactoe": {
			const res = callFirst(turnEngine, ["applyTictactoeMove", "applyTicTacToeMove", "makeTictactoeMove"], state, role, action);
			if (!res) return { ok: false, error: "Tic-Tac-Toe engine is not available." };
			if (res.ok === false) return { ok: false, error: res.error || "Illegal Tic-Tac-Toe move." };
			return { ok: true, state: res.state || res };
		}
		case "battleship": {
			const res = callFirst(turnEngine, ["applyBattleshipMove", "applyBattleshipAction", "makeBattleshipMove"], state, role, action);
			if (!res) return { ok: false, error: "Battleship engine is not available." };
			if (res.ok === false) return { ok: false, error: res.error || "Illegal Battleship action." };
			return { ok: true, state: res.state || res };
		}
		case "rps": {
			const res = callFirst(turnEngine, ["applyRpsMove", "applyRpsChoice", "applyRPSMove"], state, role, action);
			if (!res) return { ok: false, error: "RPS engine is not available." };
			if (res.ok === false) return { ok: false, error: res.error || "Invalid RPS choice." };
			return { ok: true, state: res.state || res };
		}
		default:
			return { ok: false, error: `Unsupported game: ${game}` };
	}
}

function sanitizeGameState(game, state, role) {
	if (!state) return null;

	if (game === "chess") {
		const out = callFirst(chessEngine, ["sanitizeChessState", "publicChessState"], state, role);
		if (out) return out;
	} else if (game === "battleship") {
		const out = callFirst(turnEngine, ["sanitizeBattleshipState", "publicBattleshipState"], state, role);
		if (out) return out;
		// Safe fallback if engine does not provide a sanitizer
		if (!state.finished && (state.p1?.ships || state.p2?.ships || state.boards)) {
			const copy = structuredClone(state);
			if (role !== "p1" && copy.p1) delete copy.p1.ships;
			if (role !== "p2" && copy.p2) delete copy.p2.ships;
			return copy;
		}
	} else if (game === "rps") {
		const out = callFirst(turnEngine, ["sanitizeRpsState", "sanitizeRPSState", "publicRpsState"], state, role);
		if (out) return out;
		// Safe fallback: hide opponent's unrevealed choice in active round
		if (!state.finished && state.choices && typeof state.choices === "object") {
			const copy = structuredClone(state);
			if (role !== "p1") copy.choices.p1 = state.choices.p1 ? "hidden" : null;
			if (role !== "p2") copy.choices.p2 = state.choices.p2 ? "hidden" : null;
			return copy;
		}
	}

	return state;
}

/**
 * Create the multiplayer service, HTTP route handler, WebSocket server, and game loops.
 */
export function createMultiplayer({ getDb, saveDb, sessionFor, sendJson, rateLimited, webhooks }) {
	const wss = new WebSocketServer({ noServer: true });
	/** @type {Map<string, object>} */
	const rooms = new Map();
	/** @type {Set<object>} */
	const wsClients = new Set();

	function roleForUser(room, username) {
		if (!username) return "spectator";
		if (room.host === username) return "p1";
		if (room.guest === username) return "p2";
		return "spectator";
	}

	function sanitizeRoomForUser(room, username) {
		const role = roleForUser(room, username);
		return {
			id: room.id,
			game: room.game,
			host: room.host,
			guest: room.guest,
			status: room.status,
			wager: room.wager,
			options: room.options,
			spectatorCount: room.spectators.size,
			spectators: [...room.spectators],
			role,
			winner: room.winner,
			winnerUser: room.winnerUser,
			finishReason: room.finishReason,
			createdAt: room.createdAt,
			startedAt: room.startedAt,
			finishedAt: room.finishedAt,
			state: sanitizeGameState(room.game, room.state, role),
		};
	}

	function broadcastRoom(room, type = "room_state", extra = null) {
		for (const client of room.sockets) {
			if (client.ws.readyState !== 1) continue;
			const payload = {
				type,
				room: sanitizeRoomForUser(room, client.user),
			};
			if (extra && typeof extra === "object") Object.assign(payload, extra);
			sendWs(client.ws, payload);
		}
	}

	function finishGame(room, rawWinner, reason = "completed") {
		if (!room || room.status === "finished") return;
		const winnerRole = normalizeWinner(rawWinner) || "draw";

		room.status = "finished";
		room.finishedAt = Date.now();
		room.updatedAt = room.finishedAt;
		room.winner = winnerRole;
		room.winnerUser = winnerRole === "p1" ? room.host : winnerRole === "p2" ? room.guest : null;
		room.finishReason = reason;

		if (room.wager > 0 && room.escrowed.host && room.escrowed.guest) {
			const db = getDb();
			if (db?.users) {
				if (winnerRole === "draw") {
					if (db.users[room.host]) {
						db.users[room.host].mathPoints = (db.users[room.host].mathPoints || 0) + room.wager;
					}
					if (room.guest && db.users[room.guest]) {
						db.users[room.guest].mathPoints = (db.users[room.guest].mathPoints || 0) + room.wager;
					}
				} else if (room.winnerUser && db.users[room.winnerUser]) {
					db.users[room.winnerUser].mathPoints = (db.users[room.winnerUser].mathPoints || 0) + room.wager * 2;
				}
				saveDb();
			}
		}

		if (webhooks?.dispatch) {
			try {
				webhooks.dispatch("multiplayer", {
					title: `Match Finished: ${room.game}`,
					fields: [
						{ name: "Players", value: `${room.host} vs ${room.guest || "-"}`, inline: true },
						{ name: "Winner", value: room.winnerUser || "Draw", inline: true },
						{ name: "Wager", value: String(room.wager), inline: true },
					],
					timestamp: room.finishedAt,
				});
			} catch {}
		}

		broadcastRoom(room, "room_state", { event: "game_finished" });
	}

	function checkAndHandleFinish(room) {
		if (!room || !room.state || room.status !== "playing") return false;
		const st = room.state;
		if (st.finished || st.gameOver || st.winner) {
			const w = normalizeWinner(st.winner);
			if (w || st.finished || st.gameOver) {
				finishGame(room, w || "draw", st.finishReason || st.reason || "completed");
				return true;
			}
		}
		return false;
	}

	function attachSocketToRoom(client, room) {
		if (client.roomId && client.roomId !== room.id) {
			const prev = rooms.get(client.roomId);
			if (prev) prev.sockets.delete(client);
		}
		client.roomId = room.id;
		room.sockets.add(client);
	}

	function detachSocketFromRoom(client, roomId) {
		const targetId = roomId || client.roomId;
		if (!targetId) return;
		const room = rooms.get(targetId);
		if (room) room.sockets.delete(client);
		if (client.roomId === targetId) client.roomId = null;
	}

	// ===== WebSocket Server (/ws/multiplayer) =====
	wss.on("connection", (ws, req) => {
		const session = sessionFor(req);
		if (!session || !session.email) {
			ws.close(4001, "Unauthorized");
			return;
		}
		const db = getDb();
		const user = db?.users?.[session.email];
		if (!user || user.banned || user.suspended) {
			ws.close(4003, "Forbidden");
			return;
		}

		const client = {
			ws,
			user: session.email,
			roomId: null,
			alive: true,
		};
		wsClients.add(client);

		ws.on("pong", () => {
			client.alive = true;
		});

		ws.on("message", async (raw) => {
			await enginesReady;
			let msg;
			try {
				msg = JSON.parse(String(raw || ""));
			} catch {
				sendWs(ws, { type: "error", error: "Invalid JSON message." });
				return;
			}
			if (!msg || typeof msg !== "object") return;

			if (msg.type === "ping") {
				sendWs(ws, { type: "pong", t: Date.now() });
				return;
			}

			if (msg.type === "join_room") {
				const room = rooms.get(String(msg.roomId || ""));
				if (!room) {
					sendWs(ws, { type: "error", error: "Room not found." });
					return;
				}
				attachSocketToRoom(client, room);
				if (roleForUser(room, client.user) === "spectator") {
					room.spectators.add(client.user);
				}
				sendWs(ws, { type: "room_state", room: sanitizeRoomForUser(room, client.user) });
				broadcastRoom(room, "room_state");
				return;
			}

			if (msg.type === "leave_room") {
				const targetId = String(msg.roomId || client.roomId || "");
				detachSocketFromRoom(client, targetId);
				const room = rooms.get(targetId);
				if (room && room.spectators.delete(client.user)) {
					broadcastRoom(room, "room_state");
				}
				return;
			}

			if (msg.type === "action") {
				const targetId = String(msg.roomId || client.roomId || "");
				const room = rooms.get(targetId);
				if (!room) {
					sendWs(ws, { type: "error", error: "Room not found." });
					return;
				}
				if (room.status !== "playing") {
					sendWs(ws, { type: "error", error: "Match is not active." });
					return;
				}
				const role = roleForUser(room, client.user);
				if (role !== "p1" && role !== "p2") {
					sendWs(ws, { type: "error", error: "Spectators cannot send game actions." });
					return;
				}

				const actionPayload = msg.action !== undefined ? msg.action : (msg.input !== undefined ? msg.input : msg.move);
				const result = applyGameAction(room.game, room.state, role, actionPayload);
				if (!result.ok) {
					sendWs(ws, { type: "error", error: result.error || "Invalid action." });
					return;
				}
				room.state = result.state;
				room.updatedAt = Date.now();
				if (!checkAndHandleFinish(room)) {
					broadcastRoom(room, "room_state");
				}
			}
		});

		ws.on("close", () => {
			wsClients.delete(client);
			if (client.roomId) {
				const room = rooms.get(client.roomId);
				if (room) {
					room.sockets.delete(client);
					if (roleForUser(room, client.user) === "spectator") {
						// Only remove spectator if they have no other open sockets in this room
						const stillWatching = [...room.sockets].some((c) => c.user === client.user);
						if (!stillWatching && room.spectators.delete(client.user)) {
							broadcastRoom(room, "room_state");
						}
					}
				}
			}
		});

		ws.on("error", () => {});
	});

	// ===== 30Hz Real-Time Game Loop (Pong / Tron) =====
	let tronTickToggle = 0;
	const realtimeTimer = setInterval(() => {
		tronTickToggle = (tronTickToggle + 1) % 2;
		const dtSec = 1 / 30;

		for (const room of rooms.values()) {
			if (room.status !== "playing" || !room.state) continue;

			if (room.game === "pong") {
				stepPong(room.state, dtSec);
				room.updatedAt = Date.now();
				if (!checkAndHandleFinish(room)) {
					broadcastRoom(room, "room_state");
				}
			} else if (room.game === "tron" && tronTickToggle === 0) {
				stepTron(room.state);
				room.updatedAt = Date.now();
				if (!checkAndHandleFinish(room)) {
					broadcastRoom(room, "room_state");
				}
			}
		}
	}, Math.round(1000 / 30));
	realtimeTimer.unref();

	// ===== 1Hz Clock / Timer Loop (Chess & RPS) + Cleanup =====
	const slowTimer = setInterval(() => {
		const now = Date.now();
		for (const [roomId, room] of rooms.entries()) {
			if (room.status === "finished" && room.finishedAt && now - room.finishedAt > FINISHED_ROOM_TTL_MS) {
				for (const client of room.sockets) {
					if (client.roomId === roomId) client.roomId = null;
				}
				room.sockets.clear();
				rooms.delete(roomId);
				continue;
			}

			if (room.status !== "playing" || !room.state) continue;

			if (room.game === "chess") {
				const ticked = callFirst(chessEngine, ["tickChessClock", "stepChessClock"], room.state, 1);
				if (ticked !== undefined) {
					if (ticked && typeof ticked === "object" && ticked.state) room.state = ticked.state;
					if (!checkAndHandleFinish(room)) {
						broadcastRoom(room, "room_state");
					}
				}
			} else if (room.game === "rps") {
				const ticked = callFirst(turnEngine, ["tickRpsTimer", "stepRpsTimer", "tickRPSTimer"], room.state, 1);
				if (ticked !== undefined) {
					if (ticked && typeof ticked === "object" && ticked.state) room.state = ticked.state;
					if (!checkAndHandleFinish(room)) {
						broadcastRoom(room, "room_state");
					}
				}
			}
		}
	}, 1000);
	slowTimer.unref();

	// WebSocket heartbeat
	const heartbeatTimer = setInterval(() => {
		for (const client of wsClients) {
			if (!client.alive) {
				try { client.ws.terminate(); } catch {}
				wsClients.delete(client);
				continue;
			}
			client.alive = false;
			try { client.ws.ping(); } catch {}
		}
	}, HEARTBEAT_INTERVAL_MS);
	heartbeatTimer.unref();

	// ===== HTTP Route Handler (/api/multiplayer/*) =====
	async function handle(req, res, pathname, body) {
		if (!pathname.startsWith("/api/multiplayer")) return false;
		await enginesReady;

		const session = sessionFor(req);
		if (!session || !session.email) {
			sendJson(res, 401, { error: "Sign in required." });
			return true;
		}
		const db = getDb();
		const username = session.email;
		const user = db?.users?.[username];
		if (!user || user.banned || user.suspended) {
			sendJson(res, 403, { error: "Account unavailable." });
			return true;
		}

		// GET /api/multiplayer/rooms
		if (req.method === "GET" && pathname === "/api/multiplayer/rooms") {
			const list = [];
			for (const room of rooms.values()) {
				if (room.status !== "open" && room.status !== "playing") continue;
				list.push({
					id: room.id,
					game: room.game,
					host: room.host,
					guest: room.guest,
					status: room.status,
					wager: room.wager,
					options: room.options,
					spectatorCount: room.spectators.size,
					createdAt: room.createdAt,
				});
			}
			list.sort((a, b) => b.createdAt - a.createdAt);
			sendJson(res, 200, { rooms: list });
			return true;
		}

		// POST /api/multiplayer/rooms
		if (req.method === "POST" && pathname === "/api/multiplayer/rooms") {
			if (rateLimited?.(`mp-create:${username}`, 12, 60_000)) {
				sendJson(res, 429, { error: "Too many rooms created. Please wait a moment." });
				return true;
			}
			const game = String(body?.game || "").trim().toLowerCase();
			if (!VALID_GAMES.has(game)) {
				sendJson(res, 400, { error: "Invalid game type." });
				return true;
			}

			const rawWager = body?.wager ?? 0;
			const wager = Number(rawWager);
			if (!Number.isInteger(wager) || wager < 0 || wager > MAX_WAGER) {
				sendJson(res, 400, { error: `Wager must be an integer between 0 and ${MAX_WAGER}.` });
				return true;
			}
			if (wager > 0 && (user.mathPoints || 0) < wager) {
				sendJson(res, 400, { error: "Insufficient MathPoints for this wager." });
				return true;
			}

			// Limit concurrent open/active rooms hosted by a single user
			let activeHosted = 0;
			for (const r of rooms.values()) {
				if (r.host === username && (r.status === "open" || r.status === "playing")) activeHosted += 1;
			}
			if (activeHosted >= 3) {
				sendJson(res, 400, { error: "You already have 3 active rooms." });
				return true;
			}

			const options = body?.options && typeof body.options === "object" && !Array.isArray(body.options)
				? { ...body.options }
				: {};

			const id = crypto.randomBytes(6).toString("hex");
			const now = Date.now();
			const room = {
				id,
				game,
				host: username,
				guest: null,
				spectators: new Set(),
				status: "open",
				wager,
				escrowed: { host: false, guest: false },
				options,
				state: null,
				winner: null,
				winnerUser: null,
				finishReason: null,
				createdAt: now,
				startedAt: null,
				finishedAt: null,
				updatedAt: now,
				sockets: new Set(),
			};

			rooms.set(id, room);
			sendJson(res, 201, { room: sanitizeRoomForUser(room, username) });
			return true;
		}

		// Match /api/multiplayer/rooms/:id(/join|/leave|/action)?
		const match = pathname.match(/^\/api\/multiplayer\/rooms\/([a-zA-Z0-9_-]+)(?:\/(join|leave|action))?$/);
		if (!match) return false;

		const roomId = match[1];
		const subRoute = match[2] || "";
		const room = rooms.get(roomId);
		if (!room) {
			sendJson(res, 404, { error: "Room not found." });
			return true;
		}

		// GET /api/multiplayer/rooms/:id
		if (req.method === "GET" && !subRoute) {
			sendJson(res, 200, { room: sanitizeRoomForUser(room, username) });
			return true;
		}

		// POST /api/multiplayer/rooms/:id/join
		if (req.method === "POST" && subRoute === "join") {
			const spectate = body?.spectate === true;
			if (spectate) {
				if (room.host !== username && room.guest !== username) {
					room.spectators.add(username);
					broadcastRoom(room, "room_state");
				}
				sendJson(res, 200, { room: sanitizeRoomForUser(room, username) });
				return true;
			}

			if (room.status !== "open" || room.guest) {
				sendJson(res, 409, { error: "Room is no longer open." });
				return true;
			}
			if (room.host === username) {
				sendJson(res, 400, { error: "You cannot join your own room as opponent." });
				return true;
			}

			const hostUser = db.users[room.host];
			if (!hostUser || hostUser.banned || hostUser.suspended) {
				rooms.delete(roomId);
				sendJson(res, 409, { error: "Host is no longer available." });
				return true;
			}

			if (room.wager > 0) {
				if ((hostUser.mathPoints || 0) < room.wager) {
					sendJson(res, 409, { error: "Host no longer has enough MathPoints for the wager." });
					return true;
				}
				if ((user.mathPoints || 0) < room.wager) {
					sendJson(res, 400, { error: "Insufficient MathPoints to match the wager." });
					return true;
				}
			}

			let initialState;
			try {
				initialState = createInitialGameState(room.game, room.options);
			} catch (err) {
				sendJson(res, 500, { error: err?.message || "Failed to initialize game." });
				return true;
			}

			if (room.wager > 0) {
				hostUser.mathPoints = (hostUser.mathPoints || 0) - room.wager;
				user.mathPoints = (user.mathPoints || 0) - room.wager;
				room.escrowed = { host: true, guest: true };
				saveDb();
			}

			room.spectators.delete(username);
			room.guest = username;
			room.status = "playing";
			room.startedAt = Date.now();
			room.updatedAt = room.startedAt;
			room.state = initialState;

			broadcastRoom(room, "room_state", { event: "match_started" });
			sendJson(res, 200, { room: sanitizeRoomForUser(room, username) });
			return true;
		}

		// POST /api/multiplayer/rooms/:id/leave
		if (req.method === "POST" && subRoute === "leave") {
			if (room.host !== username && room.guest !== username) {
				if (room.spectators.delete(username)) {
					broadcastRoom(room, "room_state");
				}
				sendJson(res, 200, { ok: true });
				return true;
			}

			if (room.status === "open" && room.host === username) {
				broadcastRoom(room, "room_closed", { reason: "host_left" });
				for (const client of room.sockets) {
					if (client.roomId === roomId) client.roomId = null;
				}
				room.sockets.clear();
				rooms.delete(roomId);
				sendJson(res, 200, { ok: true, closed: true });
				return true;
			}

			if (room.status === "playing") {
				const opponentRole = room.host === username ? "p2" : "p1";
				finishGame(room, opponentRole, "forfeit");
				sendJson(res, 200, { ok: true, forfeited: true, room: sanitizeRoomForUser(room, username) });
				return true;
			}

			sendJson(res, 200, { ok: true, room: sanitizeRoomForUser(room, username) });
			return true;
		}

		// POST /api/multiplayer/rooms/:id/action
		if (req.method === "POST" && subRoute === "action") {
			if (room.status !== "playing") {
				sendJson(res, 409, { error: "Match is not active." });
				return true;
			}
			const role = roleForUser(room, username);
			if (role !== "p1" && role !== "p2") {
				sendJson(res, 403, { error: "Spectators cannot perform actions." });
				return true;
			}

			const actionPayload = body?.action !== undefined ? body.action : (body?.input !== undefined ? body.input : body?.move ?? body);
			const result = applyGameAction(room.game, room.state, role, actionPayload);
			if (!result.ok) {
				sendJson(res, 400, { error: result.error || "Invalid action." });
				return true;
			}

			room.state = result.state;
			room.updatedAt = Date.now();
			if (!checkAndHandleFinish(room)) {
				broadcastRoom(room, "room_state");
			}
			sendJson(res, 200, { room: sanitizeRoomForUser(room, username) });
			return true;
		}

		return false;
	}

	function shutdown() {
		clearInterval(realtimeTimer);
		clearInterval(slowTimer);
		clearInterval(heartbeatTimer);
		try { wss.close(); } catch {}
	}

	return {
		wss,
		handle,
		shutdown,
		getRooms: () => rooms,
	};
}
