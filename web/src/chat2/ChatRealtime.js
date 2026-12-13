// WebSocket /ws/chat client with reconnect.
// Usage: chatRealtime.connect(); chatRealtime.subscribe(handler); chatRealtime.disconnect();

class ChatRealtimeClient {
	constructor() {
		this._ws = null;
		this._listeners = new Set();
		this._reconnectTimer = null;
		this._delay = 1000;
		this._closed = true;
	}

	connect() {
		if (!this._closed) return;
		this._closed = false;
		this._open();
	}

	disconnect() {
		this._closed = true;
		if (this._reconnectTimer) {
			clearTimeout(this._reconnectTimer);
			this._reconnectTimer = null;
		}
		if (this._ws) {
			this._ws.onclose = null;
			this._ws.onerror = null;
			this._ws.close();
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
				this._emit(data);
			} catch {}
		};

		ws.onclose = () => {
			if (this._closed) return;
			this._emit({ type: "disconnected" });
			this._reconnectTimer = setTimeout(() => {
				this._reconnectTimer = null;
				this._open();
			}, this._delay);
			this._delay = Math.min(this._delay * 2, 30000);
		};

		ws.onerror = () => {
			ws.close();
		};
	}

	/** Subscribe to events. Returns an unsubscribe function. */
	subscribe(fn) {
		this._listeners.add(fn);
		return () => this._listeners.delete(fn);
	}

	_emit(event) {
		for (const fn of this._listeners) {
			try { fn(event); } catch {}
		}
	}

	/** Send a JSON message (typing indicators etc.) */
	send(data) {
		if (this._ws && this._ws.readyState === WebSocket.OPEN) {
			this._ws.send(JSON.stringify(data));
		}
	}
}

export const chatRealtime = new ChatRealtimeClient();
