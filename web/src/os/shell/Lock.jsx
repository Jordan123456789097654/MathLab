// Lock screen / account picker with password unlock.
// Never stores the password anywhere.

import { useEffect, useMemo, useRef, useState } from "react";

function readCustomTheme() {
	try {
		const raw = localStorage.getItem("mathlabos-shell-v1");
		const parsed = raw ? JSON.parse(raw) : null;
		return parsed?.customTheme || null;
	} catch {
		return null;
	}
}

export default function Lock({ account, onUnlock, onSignOut }) {
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const inputRef = useRef(null);
	const customTheme = useMemo(() => readCustomTheme(), []);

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

	const lockStyle = {};
	if (customTheme?.lockBgCss) {
		lockStyle.background = customTheme.lockBgCss;
	} else if (customTheme?.wallpaperCss) {
		lockStyle.background = customTheme.wallpaperCss;
	} else if (customTheme?.wallpaperImage) {
		const img = customTheme.wallpaperImage;
		lockStyle.background = img.startsWith("url(") ? img : `url("${img}") center / cover no-repeat`;
	}
	if (customTheme?.accentColor) {
		lockStyle["--os-accent"] = customTheme.accentColor;
	}

	const cardStyle = customTheme?.lockCardColor
		? { background: customTheme.lockCardColor }
		: undefined;

	const submitStyle = customTheme?.accentColor
		? { background: customTheme.accentColor }
		: undefined;

	return (
		<div
			className="os-lock"
			style={Object.keys(lockStyle).length > 0 ? lockStyle : undefined}
			role="dialog"
			aria-label="Lock screen"
		>
			<div className="os-lock-card" style={cardStyle}>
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
					<button type="submit" className="os-lock-submit" style={submitStyle} disabled={busy || !password}>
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
