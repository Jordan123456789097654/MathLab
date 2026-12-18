// Shown when a signed-in account has a reserved/impersonating username (e.g. containing "jordan").
// The account cannot access the app until a new unique username is chosen.
import { useState } from "react";
import { api } from "../lib/api.js";

export default function ForceUsernameChange({ currentUsername, onDone, onSignOut }) {
	const [username, setUsername] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event) {
		event.preventDefault();
		if (busy) return;
		const next = username.trim().toLowerCase();
		if (!/^[a-z0-9_]{3,20}$/.test(next)) {
			return setError("Usernames must be 3 to 20 characters: letters, numbers, and underscores.");
		}
		setBusy(true);
		setError("");
		try {
			const data = await api("POST", "/api/auth/username", { username: next });
			onDone(data.username ?? data.email);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="gate-screen">
			<form className="gate-card" onSubmit={submit} style={{ maxWidth: 400, width: "100%", padding: 24 }}>
				<h2 style={{ margin: "0 0 8px" }}>Choose a new username</h2>
				<p style={{ margin: "0 0 16px", opacity: 0.85, fontSize: 14 }}>
					Your current username (<strong>{currentUsername}</strong>) uses a reserved name. Pick a new username to continue.
				</p>
				<label style={{ display: "block", marginBottom: 14 }}>
					New username
					<input
						type="text"
						autoComplete="username"
						placeholder="3–20 letters, numbers, _"
						value={username}
						onChange={(e) => setUsername(e.target.value)}
						required
						autoFocus
						spellCheck={false}
						style={{ display: "block", width: "100%", marginTop: 6 }}
					/>
				</label>
				{error && <p role="alert" style={{ color: "#f28b82", fontSize: 14, margin: "0 0 12px" }}>{error}</p>}
				<div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
					<button type="button" onClick={onSignOut}>Sign out</button>
					<button type="submit" disabled={busy || !username.trim()}>
						{busy ? "Saving…" : "Save username"}
					</button>
				</div>
			</form>
		</div>
	);
}
