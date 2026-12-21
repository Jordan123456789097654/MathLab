import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import ChessView from "./multiplayer/ChessView.jsx";
import {
	CheckersView,
	Connect4View,
	TicTacToeView,
	BattleshipView,
	RpsView,
} from "./multiplayer/TurnGamesView.jsx";
import { PongAirHockeyView, TronView } from "./multiplayer/RealtimeView.jsx";
import "./multiplayer/multiplayer.css";

const GAMES = [
	{
		id: "chess",
		title: "Chess",
		icon: "♟️",
		subtitle: "Blitz 3m / 5m / Rapid 10m",
		accent: "#8ab4f8",
	},
	{
		id: "checkers",
		title: "Checkers",
		icon: "🔴",
		subtitle: "8x8 Multi-Jump & Kings",
		accent: "#ea4335",
	},
	{
		id: "connect4",
		title: "Connect 4",
		icon: "🟡",
		subtitle: "Best-of-1 / Best-of-3",
		accent: "#fbbc04",
	},
	{
		id: "tictactoe",
		title: "Tic-Tac-Toe",
		icon: "❌",
		subtitle: "Classic 3x3 / Ultimate 9-Board",
		accent: "#81c995",
	},
	{
		id: "battleship",
		title: "Battleship",
		icon: "🚢",
		subtitle: "10x10 Fleet Duel",
		accent: "#4fc3f7",
	},
	{
		id: "pong",
		title: "Pong / Air Hockey",
		icon: "🏓",
		subtitle: "Real-Time Physics",
		accent: "#ba68c8",
	},
	{
		id: "tron",
		title: "Tron Lightcycles",
		icon: "🏍️",
		subtitle: "2-Player Arena",
		accent: "#00f5ff",
	},
	{
		id: "rps",
		title: "Rock Paper Scissors",
		icon: "✂️",
		subtitle: "Best-of-5, 15s Timer",
		accent: "#ff8a65",
	},
];

const GAME_MAP = Object.fromEntries(GAMES.map((g) => [g.id, g]));

function formatOptions(room) {
	const opts = room?.options || {};
	if (room?.game === "chess") return `Clock: ${opts.timeControl || "5m"}`;
	if (room?.game === "connect4") return `Best of ${opts.bestOf || 1}`;
	if (room?.game === "tictactoe") return opts.mode === "ultimate" ? "Ultimate 9-Board" : "Classic 3x3";
	if (room?.game === "pong" || room?.game === "airhockey") {
		return (opts.mode || room.game) === "airhockey" ? "Air Hockey" : "Pong";
	}
	if (room?.game === "rps") return "Best of 5 • 15s";
	return "Standard";
}

function playerLabel(p) {
	if (!p) return "Waiting...";
	return typeof p === "string" ? p : p.username || "Player";
}

export default function MultiplayerApp() {
	const [me, setMe] = useState({ username: "Player", mathPoints: 0 });
	const [wsStatus, setWsStatus] = useState("connecting"); // connecting | live | reconnecting | offline
	const [rooms, setRooms] = useState([]);
	const [activeRoom, setActiveRoom] = useState(null);
	const [errorMsg, setErrorMsg] = useState("");
	const [busy, setBusy] = useState(false);

	// Create room form state
	const [selectedGame, setSelectedGame] = useState("chess");
	const [timeControl, setTimeControl] = useState("5m");
	const [bestOf, setBestOf] = useState(1);
	const [tttMode, setTttMode] = useState("classic");
	const [pongMode, setPongMode] = useState("pong");
	const [wager, setWager] = useState(0);

	const wsRef = useRef(null);
	const reconnectTimerRef = useRef(null);
	const delayRef = useRef(1000);
	const closedRef = useRef(false);
	const activeRoomIdRef = useRef(null);

	useEffect(() => {
		activeRoomIdRef.current = activeRoom?.id || null;
	}, [activeRoom?.id]);

	const refreshMe = useCallback(async () => {
		try {
			const data = await api("GET", "/api/me");
			const u = data?.user || data;
			if (u?.username) {
				setMe({
					username: u.username,
					mathPoints: Number(u.mathPoints ?? u.points ?? 0),
				});
			}
		} catch {
			// Ignore if not logged in
		}
	}, []);

	const fetchRoomsRest = useCallback(async () => {
		try {
			const data = await api("GET", "/api/multiplayer/rooms");
			const list = Array.isArray(data) ? data : data?.rooms || [];
			setRooms(list);
			if (activeRoomIdRef.current) {
				const found = list.find((r) => r.id === activeRoomIdRef.current);
				if (found) setActiveRoom((prev) => ({ ...(prev || {}), ...found }));
			}
		} catch {
			// REST endpoint may not be live if backend is offline
		}
	}, []);

	const sendWs = useCallback((payload) => {
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) {
			ws.send(JSON.stringify(payload));
			return true;
		}
		return false;
	}, []);

	// WebSocket connection with automatic reconnect
	useEffect(() => {
		closedRef.current = false;
		refreshMe();
		fetchRoomsRest();

		const connect = () => {
			if (closedRef.current) return;
			setWsStatus((prev) => (prev === "live" ? "live" : "connecting"));
			const proto = location.protocol === "https:" ? "wss:" : "ws:";
			const ws = new WebSocket(`${proto}//${location.host}/ws/multiplayer`);
			wsRef.current = ws;

			ws.onopen = () => {
				delayRef.current = 1000;
				setWsStatus("live");
				setErrorMsg("");
				ws.send(JSON.stringify({ type: "list_rooms" }));
				if (activeRoomIdRef.current) {
					ws.send(JSON.stringify({ type: "sync_room", roomId: activeRoomIdRef.current }));
				}
			};

			ws.onmessage = (e) => {
				let msg;
				try {
					msg = JSON.parse(e.data);
				} catch {
					return;
				}
				if (!msg || typeof msg !== "object") return;

				if (msg.type === "rooms" && Array.isArray(msg.rooms)) {
					setRooms(msg.rooms);
				} else if (msg.type === "room" || msg.type === "room_state" || msg.type === "joined" || msg.type === "state") {
					const roomObj = msg.room || msg;
					if (roomObj?.id) {
						setActiveRoom(roomObj);
						setRooms((prev) => {
							const idx = prev.findIndex((r) => r.id === roomObj.id);
							if (idx === -1) return [roomObj, ...prev];
							const next = [...prev];
							next[idx] = roomObj;
							return next;
						});
					}
				} else if (msg.type === "left" || msg.type === "room_closed") {
					if (!activeRoomIdRef.current || msg.roomId === activeRoomIdRef.current) {
						setActiveRoom(null);
					}
					refreshMe();
				} else if (msg.type === "game_over" || msg.type === "match_end") {
					const roomObj = msg.room || null;
					if (roomObj) setActiveRoom(roomObj);
					else if (activeRoomIdRef.current) {
						setActiveRoom((prev) => (prev ? { ...prev, status: "finished", winner: msg.winner, result: msg.result } : prev));
					}
					refreshMe();
				} else if (msg.type === "error") {
					setErrorMsg(msg.error || msg.message || "Multiplayer error");
				}
			};

			ws.onclose = () => {
				if (wsRef.current === ws) wsRef.current = null;
				if (closedRef.current) return;
				setWsStatus("reconnecting");
				const wait = delayRef.current;
				delayRef.current = Math.min(10000, delayRef.current * 2);
				reconnectTimerRef.current = setTimeout(connect, wait);
			};

			ws.onerror = () => {
				// onclose will handle reconnect
			};
		};

		connect();

		// REST fallback polling when WS is not live
		const pollId = setInterval(() => {
			if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
				fetchRoomsRest();
			}
		}, 4000);

		return () => {
			closedRef.current = true;
			clearInterval(pollId);
			if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
			if (wsRef.current) {
				try { wsRef.current.close(); } catch {}
				wsRef.current = null;
			}
		};
	}, [refreshMe, fetchRoomsRest]);

	const buildOptions = () => {
		if (selectedGame === "chess") return { timeControl };
		if (selectedGame === "connect4") return { bestOf: Number(bestOf) };
		if (selectedGame === "tictactoe") return { mode: tttMode };
		if (selectedGame === "pong") return { mode: pongMode };
		return {};
	};

	const handleCreateRoom = async (e) => {
		e.preventDefault();
		setErrorMsg("");
		const cleanWager = Math.max(0, Math.min(5000, Math.floor(Number(wager) || 0)));
		if (cleanWager > me.mathPoints) {
			setErrorMsg(`Wager (${cleanWager} MP) exceeds your balance (${me.mathPoints} MP).`);
			return;
		}
		const payload = {
			game: selectedGame,
			options: buildOptions(),
			wager: cleanWager,
		};

		setBusy(true);
		try {
			const sent = sendWs({ type: "create_room", ...payload });
			if (!sent) {
				const res = await api("POST", "/api/multiplayer/rooms", payload);
				const created = res?.room || res;
				if (created?.id) setActiveRoom(created);
				await fetchRoomsRest();
			}
		} catch (err) {
			setErrorMsg(err.message || "Failed to create room");
		} finally {
			setBusy(false);
		}
	};

	const handleJoin = async (roomId, spectate = false) => {
		setErrorMsg("");
		setBusy(true);
		try {
			const msgType = spectate ? "spectate_room" : "join_room";
			const sent = sendWs({ type: msgType, roomId });
			if (!sent) {
				const endpoint = spectate ? `/api/multiplayer/rooms/${roomId}/spectate` : `/api/multiplayer/rooms/${roomId}/join`;
				const res = await api("POST", endpoint, {});
				const joined = res?.room || res;
				if (joined?.id) setActiveRoom(joined);
			}
		} catch (err) {
			setErrorMsg(err.message || "Failed to join room");
		} finally {
			setBusy(false);
		}
	};

	const handleLeaveOrForfeit = async () => {
		if (!activeRoom) return;
		const isPlayer = (activeRoom.players || []).some((p) => playerLabel(p) === me.username);
		if (isPlayer && activeRoom.status === "active") {
			if (!window.confirm("Forfeit this active match? If there is a wager, your opponent will win the pot.")) {
				return;
			}
		}
		const roomId = activeRoom.id;
		const sent = sendWs({ type: isPlayer && activeRoom.status === "active" ? "forfeit" : "leave_room", roomId });
		if (!sent) {
			try {
				await api("POST", `/api/multiplayer/rooms/${roomId}/leave`, {});
			} catch {}
		}
		setActiveRoom(null);
		fetchRoomsRest();
		refreshMe();
	};

	const handleGameAction = useCallback(
		async (action) => {
			if (!activeRoom?.id) return;
			const sent = sendWs({ type: "game_action", roomId: activeRoom.id, action });
			if (!sent) {
				try {
					const res = await api("POST", `/api/multiplayer/rooms/${activeRoom.id}/action`, { action });
					if (res?.room) setActiveRoom(res.room);
				} catch (err) {
					setErrorMsg(err.message || "Action failed");
				}
			}
		},
		[activeRoom?.id, sendWs]
	);

	const isSpectator = useMemo(() => {
		if (!activeRoom) return false;
		const players = activeRoom.players || [];
		return !players.some((p) => playerLabel(p) === me.username);
	}, [activeRoom, me.username]);

	/* ---------------------------------------------------------------------- */
	/* ACTIVE MATCH VIEW                                                      */
	/* ---------------------------------------------------------------------- */
	if (activeRoom) {
		const gameMeta = GAME_MAP[activeRoom.game] || { title: activeRoom.game, icon: "🎮" };
		const p1 = activeRoom.players?.[0];
		const p2 = activeRoom.players?.[1];
		const state = activeRoom.state || {};
		const pot = (activeRoom.wager || 0) * ((activeRoom.players?.length || 1) >= 2 ? 2 : 1);

		const renderGameView = () => {
			const common = {
				room: activeRoom,
				state,
				username: me.username,
				isSpectator,
				onAction: handleGameAction,
				onInput: handleGameAction,
			};
			switch (activeRoom.game) {
				case "chess":
					return <ChessView {...common} />;
				case "checkers":
					return <CheckersView {...common} />;
				case "connect4":
					return <Connect4View {...common} />;
				case "tictactoe":
					return <TicTacToeView {...common} />;
				case "battleship":
					return <BattleshipView {...common} />;
				case "pong":
				case "airhockey":
					return <PongAirHockeyView {...common} />;
				case "tron":
					return <TronView {...common} />;
				case "rps":
					return <RpsView {...common} />;
				default:
					return <div className="mp-panel">Unsupported game: {activeRoom.game}</div>;
			}
		};

		return (
			<div className="mp-root">
				<div className="mp-match-bar">
					<div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
						<button className="mp-btn mp-btn-danger" onClick={handleLeaveOrForfeit}>
							{!isSpectator && activeRoom.status === "active" ? "Forfeit" : "Leave"}
						</button>
						<span style={{ fontSize: 16, fontWeight: 700 }}>
							{gameMeta.icon} {gameMeta.title}
						</span>
						{isSpectator && <span className="mp-pill mp-pill-accent">SPECTATING</span>}
						{activeRoom.wager > 0 && (
							<span className="mp-pill mp-pill-gold">Pot: {pot} MP</span>
						)}
					</div>

					<div className="mp-players-vs">
						<div className="mp-player-badge">{playerLabel(p1)}</div>
						<span style={{ fontSize: 12, color: "var(--os-text-muted)", fontWeight: 700 }}>VS</span>
						<div className="mp-player-badge">{playerLabel(p2)}</div>
						<div className="mp-pill">
							<span className={`mp-dot ${wsStatus === "live" ? "mp-dot-live" : "mp-dot-warn"}`} />
							{wsStatus === "live" ? "Live" : "Syncing"}
						</div>
					</div>
				</div>

				<div className="mp-match-body">
					{errorMsg && (
						<div className="mp-banner mp-banner-err">
							<span>{errorMsg}</span>
							<button className="mp-btn" onClick={() => setErrorMsg("")}>Dismiss</button>
						</div>
					)}

					{activeRoom.status === "waiting" && (
						<div className="mp-banner mp-banner-wait">
							<span>Waiting for an opponent to join room #{activeRoom.id}...</span>
							<span className="mp-pill">Players: {(activeRoom.players || []).length}/2</span>
						</div>
					)}

					{activeRoom.status === "finished" && (
						<div className="mp-banner mp-banner-win">
							<span>
								Match Finished —{" "}
								{activeRoom.winner === "draw" || activeRoom.winner === null
									? "Draw!"
									: `Winner: ${playerLabel(activeRoom.winner)}`}
								{activeRoom.wager > 0 && activeRoom.winner && activeRoom.winner !== "draw"
									? ` (+${pot} MP pot)`
									: ""}
							</span>
							<button className="mp-btn mp-btn-primary" onClick={() => setActiveRoom(null)}>
								Back to Lobby
							</button>
						</div>
					)}

					{renderGameView()}
				</div>
			</div>
		);
	}

	/* ---------------------------------------------------------------------- */
	/* LOBBY VIEW                                                             */
	/* ---------------------------------------------------------------------- */
	return (
		<div className="mp-root">
			<div className="mp-header">
				<div className="mp-title-wrap">
					<span style={{ fontSize: 20 }}>🎮</span>
					<span className="mp-title">Multiplayer Arcade</span>
					<span className="mp-pill">
						<span className={`mp-dot ${wsStatus === "live" ? "mp-dot-live" : wsStatus === "reconnecting" ? "mp-dot-warn" : "mp-dot-off"}`} />
						{wsStatus === "live" ? "WS Live" : wsStatus === "reconnecting" ? "Reconnecting..." : "REST Fallback"}
					</span>
				</div>

				<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
					<span className="mp-pill mp-pill-accent">{me.username}</span>
					<span className="mp-pill mp-pill-gold">{me.mathPoints.toLocaleString()} MP</span>
					<button className="mp-btn" onClick={() => { fetchRoomsRest(); refreshMe(); }}>
						Refresh
					</button>
				</div>
			</div>

			<div className="mp-scroll">
				{errorMsg && (
					<div className="mp-banner mp-banner-err" style={{ marginBottom: 14, maxWidth: "none" }}>
						<span>{errorMsg}</span>
						<button className="mp-btn" onClick={() => setErrorMsg("")}>Dismiss</button>
					</div>
				)}

				<div className="mp-section-label">Choose a Game ({GAMES.length})</div>
				<div className="mp-games-grid">
					{GAMES.map((g) => (
						<button
							key={g.id}
							type="button"
							className={`mp-game-card ${selectedGame === g.id ? "selected" : ""}`}
							onClick={() => setSelectedGame(g.id)}
						>
							<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
								<span
									style={{
										width: 36,
										height: 36,
										borderRadius: 10,
										display: "inline-flex",
										alignItems: "center",
										justifyContent: "center",
										background: "var(--os-surface)",
										border: `1px solid ${g.accent}55`,
										fontSize: 20,
									}}
								>
									{g.icon}
								</span>
								<div>
									<div style={{ fontSize: 14, fontWeight: 700, color: "var(--os-text)" }}>{g.title}</div>
									<div style={{ fontSize: 11.5, color: "var(--os-text-muted)" }}>{g.subtitle}</div>
								</div>
							</div>
						</button>
					))}
				</div>

				<div className="mp-lobby-split">
					{/* Create Room Panel */}
					<form className="mp-panel" onSubmit={handleCreateRoom}>
						<div className="mp-section-label">Create Room</div>

						<div className="mp-field">
							<label>Game</label>
							<select
								className="mp-select"
								value={selectedGame}
								onChange={(e) => setSelectedGame(e.target.value)}
							>
								{GAMES.map((g) => (
									<option key={g.id} value={g.id}>
										{g.icon} {g.title}
									</option>
								))}
							</select>
						</div>

						{selectedGame === "chess" && (
							<div className="mp-field">
								<label>Time Control</label>
								<select
									className="mp-select"
									value={timeControl}
									onChange={(e) => setTimeControl(e.target.value)}
								>
									<option value="3m">Blitz 3 min</option>
									<option value="5m">Blitz 5 min</option>
									<option value="10m">Rapid 10 min</option>
								</select>
							</div>
						)}

						{selectedGame === "connect4" && (
							<div className="mp-field">
								<label>Match Format</label>
								<select
									className="mp-select"
									value={bestOf}
									onChange={(e) => setBestOf(Number(e.target.value))}
								>
									<option value={1}>Best of 1</option>
									<option value={3}>Best of 3</option>
								</select>
							</div>
						)}

						{selectedGame === "tictactoe" && (
							<div className="mp-field">
								<label>Board Mode</label>
								<select
									className="mp-select"
									value={tttMode}
									onChange={(e) => setTttMode(e.target.value)}
								>
									<option value="classic">Classic 3x3</option>
									<option value="ultimate">Ultimate 9-Board</option>
								</select>
							</div>
						)}

						{selectedGame === "pong" && (
							<div className="mp-field">
								<label>Physics Mode</label>
								<select
									className="mp-select"
									value={pongMode}
									onChange={(e) => setPongMode(e.target.value)}
								>
									<option value="pong">Classic Pong</option>
									<option value="airhockey">Air Hockey</option>
								</select>
							</div>
						)}

						<div className="mp-field">
							<label>MathPoints Wager (0 – 5,000 MP)</label>
							<input
								type="number"
								min={0}
								max={5000}
								step={10}
								className="mp-input"
								value={wager}
								onChange={(e) => setWager(e.target.value)}
							/>
							<div className="mp-chip-row">
								{[0, 50, 100, 250, 500, 1000, 5000].map((amt) => (
									<button
										key={amt}
										type="button"
										className={`mp-chip ${Number(wager) === amt ? "active" : ""}`}
										onClick={() => setWager(amt)}
									>
										{amt === 0 ? "Free" : `${amt} MP`}
									</button>
								))}
							</div>
						</div>

						<button
							type="submit"
							className="mp-btn mp-btn-primary"
							style={{ width: "100%", marginTop: 4 }}
							disabled={busy}
						>
							{busy ? "Creating..." : "Create Match Room"}
						</button>
					</form>

					{/* Live Rooms Table */}
					<div className="mp-panel">
						<div className="mp-section-label">Live Rooms ({rooms.length})</div>
						{rooms.length === 0 ? (
							<div style={{ padding: "24px 8px", textAlign: "center", color: "var(--os-text-muted)", fontSize: 13 }}>
								No active rooms right now. Create one on the left to start playing!
							</div>
						) : (
							<div className="mp-table-wrap">
								<table className="mp-table">
									<thead>
										<tr>
											<th>Host</th>
											<th>Game</th>
											<th>Options</th>
											<th>Wager</th>
											<th>Players</th>
											<th>Spectators</th>
											<th style={{ textAlign: "right" }}>Actions</th>
										</tr>
									</thead>
									<tbody>
										{rooms.map((r) => {
											const meta = GAME_MAP[r.game] || { title: r.game, icon: "🎮" };
											const players = r.players || [];
											const hostName = r.host || playerLabel(players[0]);
											const specCount = Array.isArray(r.spectators) ? r.spectators.length : Number(r.spectators || 0);
											const isAlreadyIn = players.some((p) => playerLabel(p) === me.username);
											const canJoin = (r.status === "waiting" || players.length < 2) && !isAlreadyIn;

											return (
												<tr key={r.id}>
													<td style={{ fontWeight: 600 }}>{hostName}</td>
													<td>
														{meta.icon} {meta.title}
													</td>
													<td style={{ color: "var(--os-text-muted)", fontSize: 12 }}>
														{formatOptions(r)}
													</td>
													<td>
														{r.wager > 0 ? (
															<span className="mp-pill mp-pill-gold">{r.wager} MP</span>
														) : (
															<span style={{ color: "var(--os-text-muted)" }}>Free</span>
														)}
													</td>
													<td>
														<span className={`mp-pill ${players.length >= 2 ? "mp-pill-success" : ""}`}>
															{players.length}/2
														</span>
													</td>
													<td>{specCount}</td>
													<td style={{ textAlign: "right" }}>
														<div style={{ display: "inline-flex", gap: 6 }}>
															{isAlreadyIn ? (
																<button className="mp-btn mp-btn-primary" onClick={() => setActiveRoom(r)}>
																	Rejoin
																</button>
															) : canJoin ? (
																<button className="mp-btn mp-btn-primary" onClick={() => handleJoin(r.id, false)}>
																	Join Match
																</button>
															) : null}
															<button className="mp-btn" onClick={() => handleJoin(r.id, true)}>
																Spectate
															</button>
														</div>
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
