import { useEffect, useState } from "react";
import { api, timeAgo } from "../lib/api.js";
import { Icon } from "./Icons.jsx";

// Account dialog: sign in, create an account, contact us, and (when signed in) manage sessions and the password.
export default function Account({ open, account, isAdmin, onClose, onSignedIn, onSignedOut, onOpenAdmin, gate = false, startMode = "signin" }) {
	const [mode, setMode] = useState(startMode);
	const [sessions, setSessions] = useState([]);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [busy, setBusy] = useState(false);

	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [inviteCode, setInviteCode] = useState("");

	const [contactName, setContactName] = useState("");
	const [contactMessage, setContactMessage] = useState("");

	const [currentPassword, setCurrentPassword] = useState("");
	const [nextPassword, setNextPassword] = useState("");
	const [nextConfirm, setNextConfirm] = useState("");

	useEffect(() => {
		if (!open) return;
		setError("");
		setNotice("");
		if (account) {
			api("GET", "/api/sessions")
				.then((d) => setSessions(d.sessions))
				.catch((e) => setError(e.message));
		} else {
			setMode(startMode || "signin");
		}
	}, [open, account, startMode]);

	useEffect(() => {
		if (!open || gate) return;
		const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, gate, onClose]);

	if (!open) return null;

	function clearForms() {
		setPassword("");
		setConfirm("");
		setError("");
		setNotice("");
	}

	async function signIn(event) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			const data = await api("POST", "/api/auth/login", { username: username.trim(), password });
			setPassword("");
			onSignedIn(data.username ?? data.email, data.isAdmin, data.status, data.mustChangePassword === true);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	async function signUp(event) {
		event.preventDefault();
		if (busy) return;
		setError("");
		if (password !== confirm) return setError("The passwords do not match.");
		setBusy(true);
		try {
			const data = await api("POST", "/api/auth/signup", { username: username.trim(), password, inviteCode: inviteCode.trim() });
			setPassword("");
			setConfirm("");
			onSignedIn(data.username ?? data.email, data.isAdmin, data.status, false);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	async function sendContact(event) {
		event.preventDefault();
		if (busy) return;
		setError("");
		setBusy(true);
		try {
			await api("POST", "/api/contact", { username: contactName.trim(), message: contactMessage });
			setContactMessage("");
			setNotice("Thanks. Your message has been sent.");
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	async function changePassword(event) {
		event.preventDefault();
		if (busy) return;
		setError("");
		setNotice("");
		if (nextPassword !== nextConfirm) return setError("The new passwords do not match.");
		setBusy(true);
		try {
			await api("POST", "/api/auth/password", { current: currentPassword, next: nextPassword });
			setCurrentPassword("");
			setNextPassword("");
			setNextConfirm("");
			setSessions((prev) => prev.filter((s) => s.current));
			setNotice("Password changed. Your other devices have been signed out.");
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	async function revoke(id) {
		try {
			await api("DELETE", `/api/sessions/${id}`);
			setSessions(sessions.filter((s) => s.id !== id));
		} catch (err) {
			setError(err.message);
		}
	}

	async function revokeOthers() {
		try {
			await api("POST", "/api/sessions/revoke-others");
			setSessions(sessions.filter((s) => s.current));
			setNotice("Signed out of your other devices.");
		} catch (err) {
			setError(err.message);
		}
	}

	async function signOut() {
		// Delegate logout API call to onSignedOut (App.jsx) so browser state syncs cleanly before session ends.
		onClose();
		onSignedOut();
	}

	const tabs = account ? [] : [
		["signin", "Sign in"],
		["signup", "Create account"],
		["contact", "Contact us"],
	];

	return (
		<div id="account-modal" className={gate ? "gate" : ""} onClick={(e) => !gate && e.target === e.currentTarget && onClose()}>
			<div className="modal-card" role="dialog" aria-modal="true">
				<button className="icon-btn modal-close" title="Close (Esc)" onClick={onClose} style={gate ? { display: "none" } : undefined}>
					<Icon name="close" size={14} />
				</button>

				{!account && (
					<>
						<div className="auth-tabs">
							{tabs.map(([key, label]) => (
								<button key={key} className={"auth-tab" + (mode === key ? " active" : "")} onClick={() => { setMode(key); clearForms(); }}>
									{label}
								</button>
							))}
						</div>

						{mode === "signin" && (
							<form className="stack" onSubmit={signIn}>
								<h2>Welcome back</h2>
								<label htmlFor="acct-user">Username</label>
								<input id="acct-user" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
								<label htmlFor="acct-pass">Password</label>
								<input id="acct-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
								<div className="row">
									<button type="button" className="text" onClick={() => { setMode("contact"); clearForms(); }}>
										Forgot your password?
									</button>
									<button type="submit" className="primary" disabled={busy}>
										Sign in
									</button>
								</div>
								<p className="error" role="alert">{error}</p>
							</form>
						)}

						{mode === "signup" && (
							<form className="stack" onSubmit={signUp}>
								<h2>Create your account</h2>
								<label htmlFor="acct-new-user">Username</label>
								<input id="acct-new-user" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="3 to 20 letters, numbers or _" required autoFocus />
								<label htmlFor="acct-new-pass">Password</label>
								<input id="acct-new-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required />
								<label htmlFor="acct-confirm">Confirm password</label>
								<input id="acct-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
								<label htmlFor="acct-invite">Invite code (if you were given one)</label>
								<input id="acct-invite" type="text" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} />
								<label className="check">
									<input type="checkbox" required /> I agree to the Terms of Service, Privacy Policy and Acceptable Use Policy.
								</label>
								<div className="row">
									<span />
									<button type="submit" className="primary" disabled={busy}>
										Create account
									</button>
								</div>
								<p className="error" role="alert">{error}</p>
							</form>
						)}

						{mode === "contact" && (
							<form className="stack" onSubmit={sendContact}>
								<h2>Contact us</h2>
								<p className="muted">Forgot your password, or have a question? Send us a message and we will reply through this form. We do not use email for accounts.</p>
								<label htmlFor="contact-name">Your account username</label>
								<input id="contact-name" type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={60} required />
								<label htmlFor="contact-message">Message</label>
								<textarea id="contact-message" rows={5} value={contactMessage} onChange={(e) => setContactMessage(e.target.value)} minLength={10} maxLength={2000} required />
								<div className="row">
									<span />
									<button type="submit" className="primary" disabled={busy}>
										Send message
									</button>
								</div>
								<p className="error" role="alert">{error}</p>
								<p className="muted">{notice}</p>
							</form>
						)}

						<p className="muted legal-note">
							By creating an account or signing in you agree to the{" "}
							<a href="/terms.html" target="_blank" rel="noreferrer">Terms</a>, the <a href="/privacy.html" target="_blank" rel="noreferrer">Privacy Policy</a> and the{" "}
							<a href="/acceptable-use.html" target="_blank" rel="noreferrer">Acceptable Use Policy</a>.
						</p>
					</>
				)}

				{account && (
					<div className="stack">
						<div className="account-head">
							<div className="avatar big">{account.charAt(0).toUpperCase()}</div>
							<div>
								<strong>{account}</strong>
								{isAdmin && <span className="pill">Admin</span>}
							</div>
						</div>

						<h3 className="section-label">Where you're signed in</h3>
						<div className="session-list">
							{sessions.map((s) => (
								<div key={s.id} className="session-row">
									<div className="session-info">
										<strong>
											{s.device}
											{s.current && <span className="pill">This device</span>}
										</strong>
										<small>
											Last active {timeAgo(s.lastSeen)} · signed in {new Date(s.createdAt).toLocaleDateString()}
										</small>
									</div>
									{!s.current && (
										<button className="button danger" onClick={() => revoke(s.id)}>
											Sign out
										</button>
									)}
								</div>
							))}
						</div>

						<h3 className="section-label">Change password</h3>
						<form className="stack" onSubmit={changePassword}>
							<input type="password" placeholder="Current password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
							<input type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={nextPassword} onChange={(e) => setNextPassword(e.target.value)} required />
							<input type="password" placeholder="Confirm new password" autoComplete="new-password" value={nextConfirm} onChange={(e) => setNextConfirm(e.target.value)} required />
							<div className="row">
								<span />
								<button type="submit" className="button">Change password</button>
							</div>
						</form>

						<p className="error" role="alert">{error}</p>
						<p className="muted">{notice}</p>

						<div className="row wrap">
							<button className="button" onClick={revokeOthers}>
								Sign out other devices
							</button>
							{isAdmin && (
								<button className="button" onClick={() => { onOpenAdmin(); onClose(); }}>
									Open admin panel
								</button>
							)}
							<button className="primary" onClick={signOut}>
								Sign out
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
