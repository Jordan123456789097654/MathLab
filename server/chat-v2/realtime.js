// server/chat-v2/realtime.js
// WebSocket management for chat-v2: connections, presence, heartbeats, event fan-out, voice & call signaling.
import { WebSocketServer } from "ws";
import { publicUser } from "./store.js";

const VOICE_ROOM_IDS = ["study", "lounge", "gaming"];

export function createRealtime({ sessionFor, getDb, getPublicUser }) {
	const wss = new WebSocketServer({ noServer: true });
	// Set of { ws, user, alive, lastTyping }
	const clients = new Set();
	// Map<roomId, Map<userId, { user, muted, screenSharing }>>
	const voiceRooms = new Map(VOICE_ROOM_IDS.map((id) => [id, new Map()]));
	// Map<roomId, strokes[]> (max 300 strokes per room)
	const whiteboards = new Map();

	function getWhiteboardStrokes(roomId) {
		return whiteboards.get(roomId) || [];
	}

	function resolvePublicUser(userId) {
		if (typeof getPublicUser === "function") return getPublicUser(userId);
		return publicUser(getDb() || {}, userId, onlineUsers());
	}

	function getVoiceRoomsSnapshot() {
		const rooms = {};
		for (const [roomId, members] of voiceRooms.entries()) {
			rooms[roomId] = [...members.entries()].map(([userId, state]) => ({
				userId,
				user: state.user,
				muted: !!state.muted,
				screenSharing: !!state.screenSharing,
			}));
		}
		return rooms;
	}

	function broadcastVoiceState() {
		notify({ type: "voice-state", rooms: getVoiceRoomsSnapshot() });
	}

	function removeUserFromVoice(userId) {
		let changed = false;
		for (const members of voiceRooms.values()) {
			if (members.delete(userId)) changed = true;
		}
		return changed;
	}

	function send(client, payload) {
		if (client.ws.readyState === 1) {
			try { client.ws.send(JSON.stringify(payload)); } catch {}
		}
	}

	/** Broadcast to all authenticated clients, optionally filtered. */
	function notify(payload, filter) {
		for (const c of clients) {
			if (!c.user) continue;
			if (filter && !filter(c.user)) continue;
			send(c, payload);
		}
	}

	/** Fan-out a message event to everyone who can see the channel. */
	function notifyChannel(payload) {
		notify(payload);
	}

	/** Fan-out a DM event only to the two DM participants. */
	function notifyDm(payload, memberA, memberB) {
		if (!memberA && !memberB) return;
		notify(payload, (u) => u === memberA || u === memberB);
	}

	/** Set of users who have at least one connected client. */
	function onlineUsers() {
		const s = new Set();
		for (const c of clients) if (c.user) s.add(c.user);
		return s;
	}

	function presencePayload() {
		return { type: "presence", online: [...onlineUsers()] };
	}

	function broadcastPresence() {
		const p = presencePayload();
		for (const c of clients) if (c.user) send(c, p);
	}

	/** Terminate all active WebSocket connections for a given user (on ban, suspend, logout). */
	function disconnectUser(email) {
		let removed = false;
		for (const c of [...clients]) {
			if (c.user === email) {
				clients.delete(c);
				removed = true;
				try { c.ws.close(4403, "Session ended."); } catch {}
			}
		}
		if (removed) {
			broadcastPresence();
			if (removeUserFromVoice(email)) broadcastVoiceState();
		}
	}

	// 30-second ping/pong heartbeat to evict dead/half-open connections and keep presence accurate.
	const heartbeat = setInterval(() => {
		let changed = false;
		const evictedUsers = new Set();
		for (const c of [...clients]) {
			if (!c.alive) {
				clients.delete(c);
				changed = true;
				if (c.user) evictedUsers.add(c.user);
				try { c.ws.terminate(); } catch {}
				continue;
			}
			c.alive = false;
			try { c.ws.ping(); } catch {}
		}
		if (changed) {
			broadcastPresence();
			const stillOnline = onlineUsers();
			let voiceChanged = false;
			for (const u of evictedUsers) {
				if (!stillOnline.has(u) && removeUserFromVoice(u)) voiceChanged = true;
			}
			if (voiceChanged) broadcastVoiceState();
		}
	}, 30_000);
	heartbeat.unref();

	wss.on("connection", (ws, req) => {
		const session = sessionFor(req);
		if (!session || session.status === "pending") {
			ws.close(4401, "Sign in to use chat.");
			return;
		}
		const v2 = getDb()?.chatV2;
		const ban = v2?.bans?.[session.email];
		if (ban && (ban.until === null || ban.until > Date.now())) {
			ws.close(4403, "Banned from chat.");
			return;
		}
		const client = { ws, user: session.email, alive: true, lastTyping: 0 };
		clients.add(client);
		broadcastPresence();

		ws.on("pong", () => { client.alive = true; });

		ws.on("message", (raw) => {
			let msg;
			try { msg = JSON.parse(String(raw)); } catch { return; }
			if (!msg || typeof msg !== "object") return;
			if (msg.type === "typing") {
				const now = Date.now();
				if (now - client.lastTyping < 1500) return;
				const store = getDb()?.chatV2;
				const m = store?.mutes?.[client.user];
				const b = store?.bans?.[client.user];
				if ((m && m.until > now) || (b && (b.until === null || b.until > now))) return;
				client.lastTyping = now;

				if (typeof msg.channelId === "string" && msg.channelId) {
					notify({ type: "typing", channelId: msg.channelId, userId: client.user });
					return;
				}
				if (typeof msg.toUserId === "string" && msg.toUserId && msg.toUserId !== client.user) {
					const friends = store?.friends?.[client.user] || [];
					if (friends.includes(msg.toUserId)) {
						const canonicalDmId = [client.user, msg.toUserId].sort().join(":");
						notifyDm({ type: "typing", dmId: canonicalDmId, userId: client.user }, client.user, msg.toUserId);
					}
					return;
				}
				if (typeof msg.dmId === "string" && msg.dmId) {
					const parts = msg.dmId.split(":");
					const other = parts.length === 2 && parts.includes(client.user)
						? parts.find((x) => x !== client.user)
						: (msg.dmId !== client.user ? msg.dmId : null);
					if (other) {
						const friends = store?.friends?.[client.user] || [];
						if (friends.includes(other)) {
							const canonicalDmId = [client.user, other].sort().join(":");
							notifyDm({ type: "typing", dmId: canonicalDmId, userId: client.user }, client.user, other);
						}
					}
				}
				return;
			}

			if (msg.type === "voice-join") {
				const roomId = typeof msg.roomId === "string" ? msg.roomId : "";
				if (!voiceRooms.has(roomId)) return;
				removeUserFromVoice(client.user);
				voiceRooms.get(roomId).set(client.user, {
					user: resolvePublicUser(client.user),
					muted: false,
					screenSharing: false,
				});
				broadcastVoiceState();
				return;
			}

			if (msg.type === "voice-leave") {
				let changed = false;
				if (typeof msg.roomId === "string" && voiceRooms.has(msg.roomId)) {
					changed = voiceRooms.get(msg.roomId).delete(client.user);
				} else {
					changed = removeUserFromVoice(client.user);
				}
				if (changed) broadcastVoiceState();
				return;
			}

			if (msg.type === "voice-update") {
				const roomId = typeof msg.roomId === "string" ? msg.roomId : "";
				let entry = voiceRooms.get(roomId)?.get(client.user);
				if (!entry) {
					for (const members of voiceRooms.values()) {
						if (members.has(client.user)) {
							entry = members.get(client.user);
							break;
						}
					}
				}
				if (!entry) return;
				if (typeof msg.muted === "boolean") entry.muted = msg.muted;
				if (typeof msg.screenSharing === "boolean") entry.screenSharing = msg.screenSharing;
				broadcastVoiceState();
				return;
			}

			if (msg.type === "webrtc-signal") {
				const toUserId = typeof msg.toUserId === "string" ? msg.toUserId : "";
				if (!toUserId) return;
				notify({
					type: "webrtc-signal",
					fromUserId: client.user,
					roomId: msg.roomId || null,
					signalType: msg.signalType,
					payload: msg.payload ?? null,
				}, (u) => u === toUserId);
				return;
			}

			if (msg.type === "dm-call") {
				const toUserId = typeof msg.toUserId === "string" ? msg.toUserId : "";
				const action = msg.action;
				if (!toUserId || !["invite", "accept", "decline", "end"].includes(action)) return;
				notify({
					type: "dm-call",
					fromUserId: client.user,
					fromUser: resolvePublicUser(client.user),
					action,
					payload: msg.payload ?? null,
				}, (u) => u === toUserId);
				return;
			}

			if (msg.type === "whiteboard-draw") {
				const roomId = typeof msg.roomId === "string" ? msg.roomId.trim().slice(0, 64) : "";
				if (!roomId || !msg.stroke || typeof msg.stroke !== "object") return;
				let strokes = whiteboards.get(roomId);
				if (!strokes) {
					strokes = [];
					whiteboards.set(roomId, strokes);
				}
				const stroke = { ...msg.stroke, userId: client.user, ts: Date.now() };
				strokes.push(stroke);
				if (strokes.length > 300) strokes.splice(0, strokes.length - 300);
				notify({ type: "whiteboard-draw", roomId, stroke });
				return;
			}

			if (msg.type === "whiteboard-clear") {
				const roomId = typeof msg.roomId === "string" ? msg.roomId.trim().slice(0, 64) : "";
				if (!roomId) return;
				whiteboards.set(roomId, []);
				notify({ type: "whiteboard-clear", roomId, userId: client.user });
			}
		});

		function cleanupClient() {
			if (!clients.delete(client)) return;
			broadcastPresence();
			if (!onlineUsers().has(client.user) && removeUserFromVoice(client.user)) {
				broadcastVoiceState();
			}
		}

		ws.on("close", cleanupClient);
		ws.on("error", cleanupClient);
	});

	return { wss, notify, notifyChannel, notifyDm, onlineUsers, disconnectUser, getVoiceRoomsSnapshot, getWhiteboardStrokes };
}
