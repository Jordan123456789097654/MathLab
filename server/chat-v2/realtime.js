// server/chat-v2/realtime.js
// WebSocket management for chat-v2: connections, presence, heartbeats, event fan-out.
import { WebSocketServer } from "ws";

export function createRealtime({ sessionFor, getDb }) {
	const wss = new WebSocketServer({ noServer: true });
	// Set of { ws, user, alive, lastTyping }
	const clients = new Set();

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
		if (removed) broadcastPresence();
	}

	// 30-second ping/pong heartbeat to evict dead/half-open connections and keep presence accurate.
	const heartbeat = setInterval(() => {
		let changed = false;
		for (const c of [...clients]) {
			if (!c.alive) {
				clients.delete(c);
				changed = true;
				try { c.ws.terminate(); } catch {}
				continue;
			}
			c.alive = false;
			try { c.ws.ping(); } catch {}
		}
		if (changed) broadcastPresence();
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
			}
		});

		ws.on("close", () => {
			if (clients.delete(client)) broadcastPresence();
		});

		ws.on("error", () => {
			if (clients.delete(client)) broadcastPresence();
		});
	});

	return { wss, notify, notifyChannel, notifyDm, onlineUsers, disconnectUser };
}
