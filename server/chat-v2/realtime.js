// server/chat-v2/realtime.js
// WebSocket management for chat-v2: connections, presence, event fan-out.
import { WebSocketServer } from "ws";

export function createRealtime({ sessionFor, getDb }) {
	const wss = new WebSocketServer({ noServer: true });
	// Set of { ws, user } — user is null for unauthenticated connections (rejected immediately).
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
		// All authenticated clients can see all public channels.
		notify(payload);
	}

	/** Fan-out a DM event only to the two DM participants. */
	function notifyDm(payload, memberA, memberB) {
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

	wss.on("connection", (ws, req) => {
		const session = sessionFor(req);
		if (!session || session.status === "pending") {
			ws.close(4401, "Sign in to use chat.");
			return;
		}
		const client = { ws, user: session.email };
		clients.add(client);
		broadcastPresence();

		ws.on("message", (raw) => {
			let msg;
			try { msg = JSON.parse(String(raw)); } catch { return; }
			if (msg.type === "typing" && msg.channelId) {
				notify({ type: "typing", channelId: msg.channelId, userId: client.user });
			}
			if (msg.type === "typing" && msg.dmId) {
				notifyDm({ type: "typing", dmId: msg.dmId, userId: client.user }, client.user, msg.dmId.split(":").find((x) => x !== client.user));
			}
		});

		ws.on("close", () => {
			clients.delete(client);
			broadcastPresence();
		});

		ws.on("error", () => {
			clients.delete(client);
		});
	});

	return { wss, notify, notifyChannel, notifyDm, onlineUsers };
}
