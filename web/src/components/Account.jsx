import { useEffect, useState } from "react";
import { api, timeAgo } from "../lib/api.js";
import { Icon } from "./Icons.jsx";
import {
	PasswordField,
	PasswordStrengthBar,
	RecoveryCodesBox,
	evaluatePasswordStrength,
} from "./LegacyMigrationModal.jsx";
import "./signin.css";

/**
 * Parses a raw user-agent or device string into a concise browser + OS label.
 */
function formatDevice(raw) {
	if (!raw) return "Unknown device";
	if (!/Mozilla\/|AppleWebKit|Gecko\//i.test(raw)) return raw;
	let browser = "Browser";
	if (/Edg\//i.test(raw)) browser = "Edge";
	else if (/OPR\/|Opera/i.test(raw)) browser = "Opera";
	else if (/Chrome\//i.test(raw) && !/Chromium/i.test(raw)) browser = "Chrome";
	else if (/Firefox\//i.test(raw)) browser = "Firefox";
	else if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) browser = "Safari";

	let os = "";
	if (/CrOS/i.test(raw)) os = "ChromeOS";
	else if (/Windows/i.test(raw)) os = "Windows";
	else if (/Android/i.test(raw)) os = "Android";
	else if (/iPhone|iPad|iPod/i.test(raw)) os = "iOS";
	else if (/Mac OS X|Macintosh/i.test(raw)) os = "macOS";
	else if (/Linux/i.test(raw)) os = "Linux";

	return os ? `${browser} on ${os}` : browser;
}

function formatEventLabel(action) {
	const map = {
		"sign-in": "Signed in",
		"login": "Signed in",
		"failed-login": "Failed sign-in attempt",
		"login-failed": "Failed sign-in attempt",
		"account-migrated": "Migrated to v2 security",
		"migrate": "Migrated to v2 security",
		"password-changed": "Password changed",
		"account-recovered": "Account recovered",
		"recover": "Account recovered",
		"recovery-codes-regenerated": "Recovery codes regenerated",
		"profile-updated": "Profile updated",
		"account-created": "Account created",
		"device-trusted": "Device marked as trusted",
		"device-untrusted": "Device untrusted",
		"device-removed": "Trusted device removed",
		"sessions-revoked": "Other sessions signed out",
		"force-migrate": "Security re-migration required",
		"account-unlocked": "Account unlocked",
	};
	return map[action] || (action ? action.replace(/-/g, " ") : "Security event");
}

// Account dialog: sign in, create an account, recover account, and (when signed in) full Security Center.
export default function Account({ open, account, isAdmin, onClose, onSignedIn, onSignedOut, onOpenAdmin, gate = false, startMode = "signin" }) {
	const [mode, setMode] = useState(startMode);
	const [sessions, setSessions] = useState([]);
	const [devices, setDevices] = useState([]);
	const [deviceLabels, setDeviceLabels] = useState({});
	const [deviceBusyId, setDeviceBusyId] = useState(null);
	const [meData, setMeData] = useState(null);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [busy, setBusy] = useState(false);

	// Auth forms
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [inviteCode, setInviteCode] = useState("");
	const [recoveryCode, setRecoveryCode] = useState("");

	// Signup recovery codes step
	const [pendingSignup, setPendingSignup] = useState(null);

	// Contact form
	const [contactName, setContactName] = useState("");
	const [contactMessage, setContactMessage] = useState("");

	// Profile & Recovery Info (signed-in)
	const [displayName, setDisplayName] = useState("");
	const [bio, setBio] = useState("");
	const [recoveryEmail, setRecoveryEmail] = useState("");
	const [profileBusy, setProfileBusy] = useState(false);

	// Regenerate backup codes (signed-in)
	const [regenOpen, setRegenOpen] = useState(false);
	const [regenPassword, setRegenPassword] = useState("");
	const [regenBusy, setRegenBusy] = useState(false);
	const [newBackupCodes, setNewBackupCodes] = useState(null);

	// Change Password (signed-in)
	const [currentPassword, setCurrentPassword] = useState("");
	const [nextPassword, setNextPassword] = useState("");
	const [nextConfirm, setNextConfirm] = useState("");
	const [bannedInfo, setBannedInfo] = useState(null);
	const [appealText, setAppealText] = useState("");
	const [appealBusy, setAppealBusy] = useState(false);

	useEffect(() => {
		if (!open) return;
		setError("");
		setNotice("");
		if (account) {
			setRegenOpen(false);
			setRegenPassword("");
			setNewBackupCodes(null);
			Promise.all([
				api("GET", "/api/me"),
				api("GET", "/api/sessions"),
				api("GET", "/api/devices").catch(() => ({ devices: [] })),
			])
				.then(([me, sess, devRes]) => {
					setMeData(me);
					setDisplayName(me.displayName || "");
					setBio(me.bio || "");
					setRecoveryEmail(me.recoveryEmail || "");
					setSessions(sess.sessions || []);
					const devList = Array.isArray(devRes) ? devRes : (devRes?.devices || []);
					setDevices(devList);
					const labels = {};
					for (const d of devList) {
						if (d?.id) labels[d.id] = d.label || d.name || "";
					}
					setDeviceLabels(labels);
				})
				.catch((e) => setError(e.message));
		} else {
			setPendingSignup(null);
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
		setRecoveryCode("");
		setError("");
		setNotice("");
	}

	async function signIn(event) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError("");
		setBannedInfo(null);
		try {
			const resp = await fetch("/api/auth/login", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: username.trim(), password }),
			});
			const data = await resp.json().catch(() => ({}));
			if (!resp.ok) {
				if (data?.banned) {
					setBannedInfo({
						username: username.trim().toLowerCase(),
						banReason: data.banReason || "Violation of MathLabOS rules.",
						appeal: data.appeal || null,
					});
				}
				throw new Error(data?.error || `Sign in failed (${resp.status})`);
			}
			setPassword("");
			onSignedIn(
				data.username ?? data.email,
				data.isAdmin,
				data.status,
				data.mustChangePassword === true,
				data.mustChangeUsername === true,
				data.needsMigration === true
			);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	async function submitBanAppeal(event) {
		event.preventDefault();
		if (!bannedInfo || !appealText.trim() || appealBusy) return;
		setAppealBusy(true);
		setError("");
		setNotice("");
		try {
			const res = await api("POST", "/api/ban-appeals", {
				username: bannedInfo.username,
				password,
				message: appealText.trim(),
			});
			setBannedInfo((prev) => (prev ? { ...prev, appeal: res.appeal } : prev));
			setAppealText("");
			setNotice("Ban appeal submitted! An administrator will review it.");
		} catch (err) {
			setError(err.message || "Failed to submit appeal");
		} finally {
			setAppealBusy(false);
		}
	}

	async function signUp(event) {
		event.preventDefault();
		if (busy) return;
		setError("");
		if (!password || password.length > 128) {
			return setError("Password must be 1 to 128 characters.");
		}
		if (password !== confirm) return setError("The passwords do not match.");
		setBusy(true);
		try {
			const data = await api("POST", "/api/auth/signup", {
				username: username.trim(),
				password,
				inviteCode: inviteCode.trim(),
			});
			setPassword("");
			setConfirm("");
			if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length > 0) {
				setPendingSignup(data);
			} else {
				onSignedIn(
					data.username ?? data.email,
					data.isAdmin,
					data.status,
					false,
					false,
					data.needsMigration === true
				);
			}
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	async function recoverAccount(event) {
		event.preventDefault();
		if (busy) return;
		setError("");
		if (!password || password.length > 128) {
			return setError("New password must be 1 to 128 characters.");
		}
		if (password !== confirm) return setError("The passwords do not match.");
		setBusy(true);
		try {
			const data = await api("POST", "/api/auth/recover", {
				username: username.trim().toLowerCase(),
				recoveryCode: recoveryCode.trim(),
				newPassword: password,
			});
			setPassword("");
			setConfirm("");
			setRecoveryCode("");
			onSignedIn(
				data.username ?? data.email,
				data.isAdmin,
				data.status,
				data.mustChangePassword === true,
				data.mustChangeUsername === true,
				data.needsMigration === true
			);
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

	async function saveProfile(event) {
		event.preventDefault();
		if (profileBusy) return;
		setError("");
		setNotice("");
		setProfileBusy(true);
		try {
			const updated = await api("POST", "/api/auth/profile", {
				displayName: displayName.trim(),
				bio: bio.trim(),
				recoveryEmail: recoveryEmail.trim(),
			});
			setMeData((prev) => ({ ...(prev || {}), ...updated }));
			setNotice("Profile and recovery info saved.");
		} catch (err) {
			setError(err.message);
		} finally {
			setProfileBusy(false);
		}
	}

	async function regenerateCodes(event) {
		event.preventDefault();
		if (regenBusy || !regenPassword) return;
		setError("");
		setNotice("");
		setRegenBusy(true);
		try {
			const data = await api("POST", "/api/auth/recovery-codes", { currentPassword: regenPassword });
			setRegenPassword("");
			setRegenOpen(false);
			setNewBackupCodes(data.recoveryCodes || []);
			setMeData((prev) => prev ? { ...prev, recoveryCodesRemaining: (data.recoveryCodes || []).length } : prev);
			setNotice("New backup recovery codes generated. Save them in a safe place.");
		} catch (err) {
			setError(err.message);
		} finally {
			setRegenBusy(false);
		}
	}

	async function changePassword(event) {
		event.preventDefault();
		if (busy) return;
		setError("");
		setNotice("");
		if (!nextPassword || nextPassword.length > 128) {
			return setError("New password must be 1 to 128 characters.");
		}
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

	async function updateDeviceTrust(device, nextTrusted) {
		if (!device?.id || deviceBusyId) return;
		setError("");
		setNotice("");
		setDeviceBusyId(device.id);
		const labelVal = (deviceLabels[device.id] ?? device.label ?? "").trim();
		try {
			const res = await api("POST", `/api/devices/${encodeURIComponent(device.id)}/trust`, {
				trusted: nextTrusted,
				label: labelVal,
			});
			const updated = res?.device;
			setDevices((prev) =>
				prev.map((d) =>
					d.id === device.id
						? { ...d, ...(updated || {}), trusted: updated?.trusted ?? nextTrusted, label: updated?.label ?? labelVal }
						: d
				)
			);
			setNotice(nextTrusted ? "Device marked as trusted." : "Device marked as untrusted.");
		} catch (err) {
			setError(err.message);
		} finally {
			setDeviceBusyId(null);
		}
	}

	async function removeDevice(id) {
		if (!id || deviceBusyId) return;
		setError("");
		setNotice("");
		setDeviceBusyId(id);
		try {
			await api("DELETE", `/api/devices/${encodeURIComponent(id)}`);
			setDevices((prev) => prev.filter((d) => d.id !== id));
			setNotice("Device removed from your trusted list.");
		} catch (err) {
			setError(err.message);
		} finally {
			setDeviceBusyId(null);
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
		["recover", "Recover"],
	];

	const isLegacy = meData?.needsMigration === true || meData?.securityVersion === 1;
	const remainingCodes = meData?.recoveryCodesRemaining ?? meData?.unusedRecoveryCodes ?? null;
	const securityLog = Array.isArray(meData?.securityLog) ? meData.securityLog : [];

	return (
		<div id="account-modal" className={gate ? "gate" : ""} onClick={(e) => !gate && e.target === e.currentTarget && onClose()}>
			<div className={"modal-card" + (account ? " ml-account-wide" : "")} role="dialog" aria-modal="true">
				<button className="icon-btn modal-close" title="Close (Esc)" onClick={onClose} style={gate || pendingSignup ? { display: "none" } : undefined}>
					<Icon name="close" size={14} />
				</button>

				{!account && pendingSignup && (
					<div className="stack">
						<span className="ml-migrate-badge is-v2" style={{ alignSelf: "flex-start" }}>ACCOUNT CREATED • V2 SECURED</span>
						<h2>Save your backup recovery codes</h2>
						<p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
							These 8 one-time codes let you recover <strong>{pendingSignup.username ?? pendingSignup.email}</strong> if you ever forget your password. Save them now — they won't be shown again.
						</p>
						<RecoveryCodesBox codes={pendingSignup.recoveryCodes} username={pendingSignup.username ?? pendingSignup.email} />
						<div className="row" style={{ justifyContent: "flex-end" }}>
							<button
								type="button"
								className="ml-btn-primary"
								onClick={() => {
									const d = pendingSignup;
									setPendingSignup(null);
									onSignedIn(d.username ?? d.email, d.isAdmin, d.status, false, false, d.needsMigration === true);
								}}
							>
								Continue
							</button>
						</div>
					</div>
				)}

				{!account && !pendingSignup && (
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
								<PasswordField id="acct-pass" className="" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
								<div className="row">
									<button type="button" className="text" onClick={() => { setMode("recover"); clearForms(); }}>
										Forgot password?
									</button>
									<button type="submit" className="primary" disabled={busy}>
										{busy ? "Signing in…" : "Sign in"}
									</button>
								</div>
								<p className="error" role="alert">{error}</p>
								{notice && <p className="notice">{notice}</p>}
							</form>
						)}

						{mode === "signin" && bannedInfo && (
							<div className="stack" style={{ marginTop: 12, padding: 12, borderRadius: 10, border: "1px solid rgba(239,68,68,0.45)", background: "rgba(127,29,29,0.2)" }}>
								<strong>Account Banned</strong>
								<p style={{ margin: 0, fontSize: "0.86rem" }}>Reason: {bannedInfo.banReason}</p>
								{bannedInfo.appeal ? (
									<div style={{ fontSize: "0.85rem" }}>
										<p style={{ margin: "4px 0" }}>
											<strong>Appeal Status:</strong> {bannedInfo.appeal.status.toUpperCase()}
										</p>
										{bannedInfo.appeal.adminNote && (
											<p style={{ margin: "4px 0" }}><strong>Staff Note:</strong> {bannedInfo.appeal.adminNote}</p>
										)}
									</div>
								) : (
									<form className="stack" onSubmit={submitBanAppeal}>
										<textarea
											rows={3}
											maxLength={1500}
											placeholder="Explain why your ban should be lifted…"
											value={appealText}
											onChange={(e) => setAppealText(e.target.value)}
											required
										/>
										<button type="submit" className="primary" disabled={appealBusy || !appealText.trim()}>
											{appealBusy ? "Submitting…" : "Submit Ban Appeal"}
										</button>
									</form>
								)}
							</div>
						)}

						{mode === "signup" && (
							<form className="stack" onSubmit={signUp}>
								<h2>Create your account</h2>
								<label htmlFor="acct-new-user">Username</label>
								<input id="acct-new-user" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="3 to 20 letters, numbers or _" required autoFocus />
								<label htmlFor="acct-new-pass">Password</label>
								<PasswordField id="acct-new-pass" className="" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8+ chars, letter & number/symbol" autoComplete="new-password" required />
								<PasswordStrengthBar password={password} />
								<label htmlFor="acct-confirm">Confirm password</label>
								<PasswordField id="acct-confirm" className="" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
								<label htmlFor="acct-invite">Invite code (if you were given one)</label>
								<input id="acct-invite" type="text" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} />
								<label className="check">
									<input type="checkbox" required /> I agree to the Terms of Service, Privacy Policy and Acceptable Use Policy.
								</label>
								<div className="row">
									<span />
									<button type="submit" className="primary" disabled={busy}>
										{busy ? "Creating…" : "Create account"}
									</button>
								</div>
								<p className="error" role="alert">{error}</p>
								{notice && <p className="notice">{notice}</p>}
							</form>
						)}

						{mode === "signin" && bannedInfo && (
							<div className="stack" style={{ marginTop: 12, padding: 12, borderRadius: 10, border: "1px solid rgba(239,68,68,0.45)", background: "rgba(127,29,29,0.2)" }}>
								<strong>Account Banned</strong>
								<p style={{ margin: 0, fontSize: "0.86rem" }}>Reason: {bannedInfo.banReason}</p>
								{bannedInfo.appeal ? (
									<div style={{ fontSize: "0.85rem" }}>
										<p style={{ margin: "4px 0" }}>
											<strong>Appeal Status:</strong> {bannedInfo.appeal.status.toUpperCase()}
										</p>
										{bannedInfo.appeal.adminNote && (
											<p style={{ margin: "4px 0" }}><strong>Staff Note:</strong> {bannedInfo.appeal.adminNote}</p>
										)}
									</div>
								) : (
									<form className="stack" onSubmit={submitBanAppeal}>
										<textarea
											rows={3}
											maxLength={1500}
											placeholder="Explain why your ban should be lifted…"
											value={appealText}
											onChange={(e) => setAppealText(e.target.value)}
											required
										/>
										<button type="submit" className="primary" disabled={appealBusy || !appealText.trim()}>
											{appealBusy ? "Submitting…" : "Submit Ban Appeal"}
										</button>
									</form>
								)}
							</div>
						)}

						{mode === "recover" && (
							<form className="stack" onSubmit={recoverAccount}>
								<h2>Recover account</h2>
								<p className="muted" style={{ margin: "0 0 6px", fontSize: 13 }}>
									Enter your username and one of your 8-character backup recovery codes to set a new password.
								</p>
								<label htmlFor="rec-user">Username</label>
								<input id="rec-user" type="text" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
								<label htmlFor="rec-code">Backup recovery code</label>
								<input
									id="rec-code"
									type="text"
									placeholder="8-character code"
									value={recoveryCode}
									onChange={(e) => setRecoveryCode(e.target.value)}
									style={{ fontFamily: "ui-monospace, monospace", letterSpacing: "0.08em" }}
									required
								/>
								<label htmlFor="rec-pass">New strong password</label>
								<PasswordField id="rec-pass" className="" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8+ chars, letter & number/symbol" autoComplete="new-password" required />
								<PasswordStrengthBar password={password} />
								<label htmlFor="rec-confirm">Confirm new password</label>
								<PasswordField id="rec-confirm" className="" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
								<div className="row">
									<button type="button" className="text" onClick={() => { setMode("contact"); clearForms(); }}>
										No recovery code? Contact us
									</button>
									<button type="submit" className="primary" disabled={busy}>
										{busy ? "Recovering…" : "Reset & Sign in"}
									</button>
								</div>
								<p className="error" role="alert">{error}</p>
								{notice && <p className="notice">{notice}</p>}
							</form>
						)}

						{mode === "signin" && bannedInfo && (
							<div className="stack" style={{ marginTop: 12, padding: 12, borderRadius: 10, border: "1px solid rgba(239,68,68,0.45)", background: "rgba(127,29,29,0.2)" }}>
								<strong>Account Banned</strong>
								<p style={{ margin: 0, fontSize: "0.86rem" }}>Reason: {bannedInfo.banReason}</p>
								{bannedInfo.appeal ? (
									<div style={{ fontSize: "0.85rem" }}>
										<p style={{ margin: "4px 0" }}>
											<strong>Appeal Status:</strong> {bannedInfo.appeal.status.toUpperCase()}
										</p>
										{bannedInfo.appeal.adminNote && (
											<p style={{ margin: "4px 0" }}><strong>Staff Note:</strong> {bannedInfo.appeal.adminNote}</p>
										)}
									</div>
								) : (
									<form className="stack" onSubmit={submitBanAppeal}>
										<textarea
											rows={3}
											maxLength={1500}
											placeholder="Explain why your ban should be lifted…"
											value={appealText}
											onChange={(e) => setAppealText(e.target.value)}
											required
										/>
										<button type="submit" className="primary" disabled={appealBusy || !appealText.trim()}>
											{appealBusy ? "Submitting…" : "Submit Ban Appeal"}
										</button>
									</form>
								)}
							</div>
						)}

						{mode === "contact" && (
							<form className="stack" onSubmit={sendContact}>
								<h2>Contact us</h2>
								<p className="muted">Need help with your account? Send us a message and we will reply through this form.</p>
								<label htmlFor="contact-name">Your account username</label>
								<input id="contact-name" type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={60} required />
								<label htmlFor="contact-message">Message</label>
								<textarea id="contact-message" rows={5} value={contactMessage} onChange={(e) => setContactMessage(e.target.value)} minLength={10} maxLength={2000} required />
								<div className="row">
									<button type="button" className="text" onClick={() => { setMode("signin"); clearForms(); }}>
										Back to sign in
									</button>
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
							<a href="/terms" target="_blank" rel="noreferrer">Terms</a>, the <a href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a> and the{" "}
							<a href="/acceptable-use" target="_blank" rel="noreferrer">Acceptable Use Policy</a>.
							{mode !== "contact" && (
								<>
									{" · "}
									<button type="button" className="text" style={{ display: "inline", padding: 0 }} onClick={() => { setMode("contact"); clearForms(); }}>
										Contact us
									</button>
								</>
							)}
						</p>
					</>
				)}

				{account && (
					<div className="stack">
						<div className="ml-sec-header">
							<div className="account-head" style={{ margin: 0 }}>
								<div className="avatar big">{account.charAt(0).toUpperCase()}</div>
								<div>
									<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
										<strong>{meData?.displayName || account}</strong>
										{meData?.displayName && <span className="muted" style={{ fontSize: 12 }}>@{account}</span>}
										{isAdmin && <span className="pill">Admin</span>}
										<span className={isLegacy ? "ml-badge-legacy" : "ml-badge-v2"}>
											{isLegacy ? "Legacy" : "v2 Secured"}
										</span>
									</div>
									<div className="ml-sec-meta">
										{meData?.createdAt && <span>Member since {new Date(meData.createdAt).toLocaleDateString()}</span>}
										{meData?.migratedAt && <span>· Migrated {new Date(meData.migratedAt).toLocaleDateString()}</span>}
									</div>
								</div>
							</div>
						</div>

						{error && <p className="error" role="alert">{error}</p>}
						{notice && <div className="ml-notice-box">{notice}</div>}

						{/* Profile & Recovery Info */}
						<div className="ml-sec-card">
							<h3 className="ml-sec-card-title">Profile &amp; Recovery Info</h3>
							<form className="stack" onSubmit={saveProfile} style={{ gap: 8 }}>
								<div className="ml-row-2">
									<div>
										<label htmlFor="prof-display" style={{ marginTop: 0 }}>Display Name</label>
										<input id="prof-display" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Display name" maxLength={40} />
									</div>
									<div>
										<label htmlFor="prof-email" style={{ marginTop: 0 }}>Recovery Email</label>
										<input id="prof-email" type="email" value={recoveryEmail} onChange={(e) => setRecoveryEmail(e.target.value)} placeholder="you@example.com" maxLength={120} />
									</div>
								</div>
								<div>
									<label htmlFor="prof-bio" style={{ marginTop: 0 }}>Bio</label>
									<textarea id="prof-bio" rows={2} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="A short bio…" maxLength={240} />
								</div>
								<div className="row" style={{ marginTop: 4 }}>
									<span />
									<button type="submit" className="ml-btn-tonal" disabled={profileBusy}>
										{profileBusy ? "Saving…" : "Save profile"}
									</button>
								</div>
							</form>
						</div>

						{/* Backup Recovery Codes */}
						<div className="ml-sec-card">
							<h3 className="ml-sec-card-title">
								<span>Backup Recovery Codes</span>
								{remainingCodes !== null && (
									<span className="pill">{remainingCodes} unused</span>
								)}
							</h3>
							<p className="muted" style={{ margin: 0, fontSize: 12 }}>
								One-time codes let you recover your account if you forget your password.
							</p>
							{!regenOpen ? (
								<div>
									<button type="button" className="ml-btn-tonal" onClick={() => { setRegenOpen(true); setError(""); setNotice(""); }}>
										Regenerate Backup Codes
									</button>
								</div>
							) : (
								<form className="stack" onSubmit={regenerateCodes} style={{ gap: 8 }}>
									<PasswordField
										value={regenPassword}
										onChange={(e) => setRegenPassword(e.target.value)}
										placeholder="Enter current password to confirm"
										autoComplete="current-password"
										required
									/>
									<div className="ml-codes-actions">
										<button type="submit" className="ml-btn-primary" style={{ height: 34, fontSize: 13 }} disabled={regenBusy}>
											{regenBusy ? "Generating…" : "Confirm & Generate"}
										</button>
										<button type="button" className="ml-btn-outline" onClick={() => { setRegenOpen(false); setRegenPassword(""); }}>
											Cancel
										</button>
									</div>
								</form>
							)}
							{Array.isArray(newBackupCodes) && newBackupCodes.length > 0 && (
								<RecoveryCodesBox codes={newBackupCodes} username={account} />
							)}
						</div>

						{/* Active Sessions */}
						<div className="ml-sec-card">
							<h3 className="ml-sec-card-title">
								<span>Active Sessions ({sessions.length})</span>
								{sessions.length > 1 && (
									<button type="button" className="ml-btn-outline" style={{ height: 28, fontSize: 12, padding: "0 10px" }} onClick={revokeOthers}>
										Sign out all other devices
									</button>
								)}
							</h3>
							<div className="session-list">
								{sessions.map((s) => (
									<div key={s.id} className="session-row">
										<div className="session-info">
											<strong>
												{formatDevice(s.device)}
												{s.current && <span className="pill" style={{ marginLeft: 6 }}>Current</span>}
											</strong>
											<small>
												Last active {timeAgo(s.lastSeen)} · signed in {new Date(s.createdAt).toLocaleDateString()}
											</small>
										</div>
										{!s.current && (
											<button type="button" className="button danger" onClick={() => revoke(s.id)}>
												Revoke
											</button>
										)}
									</div>
								))}
							</div>
						</div>

						{/* Trusted Devices */}
						<div className="ml-sec-card">
							<h3 className="ml-sec-card-title">
								<span>Trusted Devices ({devices.length})</span>
								<span className="pill">{devices.filter((d) => d.trusted).length} trusted</span>
							</h3>
							{devices.length === 0 ? (
								<p className="muted" style={{ margin: 0, fontSize: 12 }}>
									No recognized devices recorded yet.
								</p>
							) : (
								<div className="ml-device-list">
									{devices.map((d) => {
										const parsedName = formatDevice(d.ua || d.device || d.userAgent || d.label);
										const labelVal = deviceLabels[d.id] ?? d.label ?? "";
										const labelDirty = labelVal.trim() !== (d.label || "").trim();
										const isBusy = deviceBusyId === d.id;
										return (
											<div key={d.id} className="ml-device-row">
												<div className="ml-device-top">
													<div className="ml-device-info">
														<div className="ml-device-title">
															<strong>{parsedName}</strong>
															{d.current && <span className="pill">This device</span>}
															<span className={d.trusted ? "ml-badge-v2" : "ml-badge-legacy"}>
																{d.trusted ? "Trusted" : "Untrusted"}
															</span>
														</div>
														<small className="muted">
															{d.lastSeen ? `Last seen ${timeAgo(d.lastSeen)}` : "Seen recently"}
															{d.trustedAt ? ` · Trusted ${new Date(d.trustedAt).toLocaleDateString()}` : ""}
														</small>
													</div>
													<div className="ml-device-actions">
														<button
															type="button"
															className={d.trusted ? "ml-btn-outline" : "ml-btn-tonal"}
															style={{ height: 28, fontSize: 12, padding: "0 10px" }}
															disabled={isBusy}
															onClick={() => updateDeviceTrust(d, !d.trusted)}
														>
															{d.trusted ? "Untrust" : "Trust Device"}
														</button>
														<button
															type="button"
															className="button danger"
															style={{ height: 28, fontSize: 12, padding: "0 10px" }}
															disabled={isBusy}
															onClick={() => removeDevice(d.id)}
														>
															Remove
														</button>
													</div>
												</div>
												<div className="ml-device-label-row">
													<input
														type="text"
														className="ml-device-label-input"
														placeholder="Device nickname (e.g. School Chromebook)"
														maxLength={40}
														value={labelVal}
														onChange={(e) => setDeviceLabels((prev) => ({ ...prev, [d.id]: e.target.value }))}
													/>
													{labelDirty && (
														<button
															type="button"
															className="ml-btn-outline"
															style={{ height: 28, fontSize: 12, padding: "0 10px" }}
															disabled={isBusy}
															onClick={() => updateDeviceTrust(d, !!d.trusted)}
														>
															Save label
														</button>
													)}
												</div>
											</div>
										);
									})}
								</div>
							)}
						</div>

						{/* Security Activity */}
						{securityLog.length > 0 && (
							<div className="ml-sec-card">
								<h3 className="ml-sec-card-title">Security Activity</h3>
								<div className="ml-activity-list">
									{securityLog.slice(0, 15).map((entry, idx) => (
										<div key={entry.id || idx} className="ml-activity-row">
											<div>
												<strong>{formatEventLabel(entry.action || entry.type || entry.event)}</strong>
												{entry.detail && <span className="muted"> · {entry.detail}</span>}
											</div>
											<small>{timeAgo(entry.at || entry.timestamp)}</small>
										</div>
									))}
								</div>
							</div>
						)}

						{/* Change Password */}
						<div className="ml-sec-card">
							<h3 className="ml-sec-card-title">Change Password</h3>
							<form className="stack" onSubmit={changePassword} style={{ gap: 8 }}>
								<PasswordField className="" placeholder="Current password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
								<PasswordField className="" placeholder="New strong password (8+ chars)" autoComplete="new-password" value={nextPassword} onChange={(e) => setNextPassword(e.target.value)} required />
								<PasswordStrengthBar password={nextPassword} />
								<PasswordField className="" placeholder="Confirm new password" autoComplete="new-password" value={nextConfirm} onChange={(e) => setNextConfirm(e.target.value)} required />
								<div className="row" style={{ marginTop: 4 }}>
									<span />
									<button type="submit" className="ml-btn-tonal" disabled={busy}>
										{busy ? "Updating…" : "Change password"}
									</button>
								</div>
							</form>
						</div>

						<div className="row wrap">
							{isAdmin && (
								<button type="button" className="button" onClick={() => { onOpenAdmin(); onClose(); }}>
									Open admin panel
								</button>
							)}
							<button type="button" className="primary" onClick={signOut}>
								Sign out
							</button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
