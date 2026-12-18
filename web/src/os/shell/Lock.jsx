// Lock screen / account picker with password unlock.
// Never stores the password anywhere.

import { useEffect, useRef, useState } from "react";

export default function Lock({ account, onUnlock, onSignOut }) {
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const inputRef = useRef(null);

	useEffect(() => {
		if (error && !busy) {
			inputRef.current?.focus();
		}
	}, [error, busy]);

	async function handleSubmit(e) {
		e.preventDefault();
		if (busy || !password) return;

		// Capture and clear immediately — the password must not linger in state
		const pwd = password;
		setPassword("");
		setBusy(true);
		setError("");

		try {
			const res = await fetch("/api/auth/verify", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: account, password: pwd }),
			});
			if (res.ok) {
				onUnlock();
			} else {
				const data = await res.json().catch(() => ({}));
				setError(data.error || "Incorrect password.");
			}
		} catch {
			setError("Network error. Please try again.");
		} finally {
			setBusy(false);
		}
	}

	const initial = (account || "G").charAt(0).toUpperCase();

	return (
		<div className="os-lock" role="dialog" aria-label="Lock screen">
			<div className="os-lock-card">
				<div className="os-lock-avatar" aria-hidden="true">{initial}</div>
				<p className="os-lock-name">{account || "Guest"}</p>

				<form className="os-lock-form" onSubmit={handleSubmit}>
					<input
						ref={inputRef}
						type="password"
						className="os-lock-pass"
						placeholder="Password"
						autoFocus
						autoComplete="current-password"
						value={password}
						onChange={e => setPassword(e.target.value)}
						disabled={busy}
					/>
					{error && (
						<p className="os-lock-error" role="alert">{error}</p>
					)}
					<button type="submit" className="os-lock-submit" disabled={busy || !password}>
						{busy ? "Unlocking…" : "Unlock"}
					</button>
				</form>

				<button type="button" className="os-lock-signout" onClick={onSignOut}>
					Switch account
				</button>
			</div>
		</div>
	);
}
