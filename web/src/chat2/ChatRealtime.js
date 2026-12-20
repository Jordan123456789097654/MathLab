// WebSocket /ws/chat client with ref-counted lifecycle and exponential backoff reconnect.
// Usage: chatRealtime.connect(); chatRealtime.subscribe(handler); chatRealtime.disconnect();

class ChatRealtimeClient {
	constructor() {
		this._ws = null;
		this._listeners = new Set();
		this._reconnectTimer = null;
		this._delay = 1000;
		this._closed = true;
		this._refs = 0;
		this._lastPresence = null;
	}

	isConnected() {
		return !!(this._ws && this._ws.readyState === WebSocket.OPEN);
	}

	connect() {
		this._refs += 1;
		if (!this._closed) return;
		this._closed = false;
		this._open();
	}

	disconnect() {
		this._refs = Math.max(0, this._refs - 1);
		if (this._refs > 0) return;
		this._closed = true;
		if (this._reconnectTimer) {
			clearTimeout(this._reconnectTimer);
			this._reconnectTimer = null;
		}
		if (this._ws) {
			this._ws.onopen = null;
			this._ws.onmessage = null;
			this._ws.onclose = null;
			this._ws.onerror = null;
			try { this._ws.close(); } catch {}
			this._ws = null;
		}
	}

	_open() {
		if (this._closed) return;
		const proto = location.protocol === "https:" ? "wss:" : "ws:";
		const ws = new WebSocket(`${proto}//${location.host}/ws/chat`);
		this._ws = ws;

		ws.onopen = () => {
			this._delay = 1000;
			this._emit({ type: "connected" });
		};

		ws.onmessage = (e) => {
			try {
				const data = JSON.parse(e.data);
				if (data?.type === "presence" && Array.isArray(data.online)) {
					this._lastPresence = data.online;
				}
				this._emit(data);
			} catch {}
		};

		ws.onclose = (ev) => {
			if (this._ws === ws) this._ws = null;
			if (this._closed) return;
			this._emit({ type: "disconnected", code: ev?.code });
			if (ev?.code === 4401 || ev?.code === 4403) {
				this._closed = true;
				this._emit({ type: "auth-error", code: ev.code, reason: ev.reason || "" });
				return;
			}
			this._reconnectTimer = setTimeout(() => {
				this._reconnectTimer = null;
				this._open();
			}, this._delay);
			this._delay = Math.min(this._delay * 2, 30000);
		};

		ws.onerror = () => {
			try { ws.close(); } catch {}
		};
	}

	subscribe(fn) {
		this._listeners.add(fn);
		if (this.isConnected()) {
			try { fn({ type: "connected" }); } catch {}
			if (Array.isArray(this._lastPresence)) {
				try { fn({ type: "presence", online: this._lastPresence }); } catch {}
			}
		}
		return () => this._listeners.delete(fn);
	}

	_emit(event) {
		for (const fn of this._listeners) {
			try { fn(event); } catch {}
		}
	}

	send(data) {
		if (this._ws && this._ws.readyState === WebSocket.OPEN) {
			try { this._ws.send(JSON.stringify(data)); } catch {}
		}
	}

	sendGameLobby(payload) {
		this.send({ type: "game_lobby_event", ...payload });
	}
}

export const chatRealtime = new ChatRealtimeClient();
