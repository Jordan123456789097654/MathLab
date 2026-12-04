// Shown after signing in with a temporary password (an admin reset). The account can do nothing else until a new password is saved.
import { useState } from "react";
import { api } from "../lib/api.js";

export default function ForcePasswordChange({ onDone, onSignOut }) {
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const [confirm, setConfirm] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event) {
		event.preventDefault();
		if (busy) return;
		if (next.length < 8) return setError("Your new password must be at least 8 characters.");
		if (next.length > 128) return setError("Your new password must be 128 characters or fewer.");
		if (next !== confirm) return setError("The two new passwords do not match.");
		if (next === current) return setError("Choose a password that is different from the temporary one.");
		setBusy(true);
		setError("");
		try {
			await api("POST", "/api/auth/password", { current, next });
			setCurrent("");
			setNext("");
			setConfirm("");
			onDone();
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="gate-screen">
			<form className="gate-card" onSubmit={submit} style={{ maxWidth: 380, width: "100%", padding: 24 }}>
				<h2 style={{ margin: "0 0 8px" }}>Choose a new password</h2>
				<p style={{ margin: "0 0 16px", opacity: 0.8, fontSize: 14 }}>
					You signed in with a temporary password. Set a new one to continue.
				</p>
				<label style={{ display: "block", marginBottom: 12 }}>
					Temporary password
					<input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required style={{ display: "block", width: "100%", marginTop: 4 }} />
				</label>
				<label style={{ display: "block", marginBottom: 12 }}>
					New password (8 or more characters)
					<input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required style={{ display: "block", width: "100%", marginTop: 4 }} />
				</label>
				<label style={{ display: "block", marginBottom: 12 }}>
					Confirm new password
					<input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required style={{ display: "block", width: "100%", marginTop: 4 }} />
				</label>
				{error && <p role="alert" style={{ color: "#c0392b", fontSize: 14 }}>{error}</p>}
				<div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
					<button type="button" onClick={onSignOut}>Sign out</button>
					<button type="submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
				</div>
			</form>
		</div>
	);
}
