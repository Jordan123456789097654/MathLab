// Legacy v1 -> v2 account migration modal (unclosable until completed or signed out).
import { useState } from "react";
import { api } from "../lib/api.js";
import "./signin.css";

export function EyeIcon({ open }) {
	if (open) {
		return (
			<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
				<path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.8 11.8 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z" />
			</svg>
		);
	}
	return (
		<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
			<path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
		</svg>
	);
}

/**
 * Evaluates password strength against v2 requirements (8+ chars, letter + number/symbol).
 */
export function evaluatePasswordStrength(pw) {
	if (!pw) return { score: 0, label: "", color: "rgba(255,255,255,0.12)", valid: false, hint: "8+ chars with a letter & number/symbol" };
	const hasLen8 = pw.length >= 8;
	const hasLen12 = pw.length >= 12;
	const hasLetter = /[a-zA-Z]/.test(pw);
	const hasUpperLower = /[a-z]/.test(pw) && /[A-Z]/.test(pw);
	const hasNumOrSym = /[0-9]/.test(pw) || /[^a-zA-Z0-9]/.test(pw);
	const hasBothNumSym = /[0-9]/.test(pw) && /[^a-zA-Z0-9]/.test(pw);
	const valid = hasLen8 && hasLetter && hasNumOrSym;

	if (!valid) {
		return { score: 1, label: "Short", color: "#fdd663", valid: true, hint: "Accepted (tip: 8+ chars with letters & numbers is stronger)" };
	}
	if (hasLen12 && hasUpperLower && hasBothNumSym) {
		return { score: 4, label: "Very Strong", color: "#81c995", valid: true, hint: "Excellent password" };
	}
	if (pw.length >= 10 && (hasUpperLower || hasBothNumSym)) {
		return { score: 3, label: "Strong", color: "#8ab4f8", valid: true, hint: "Good strong password" };
	}
	return { score: 2, label: "Fair", color: "#fdd663", valid: true, hint: "Meets minimum requirements" };
}

export function PasswordStrengthBar({ password }) {
	const { score, label, color, hint } = evaluatePasswordStrength(password);
	if (!password) return null;
	return (
		<div className="ml-strength" aria-live="polite">
			<div className="ml-strength-bars">
				{[1, 2, 3, 4].map((step) => (
					<div
						key={step}
						className="ml-strength-seg"
						style={step <= score ? { background: color } : undefined}
					/>
				))}
			</div>
			<div className="ml-strength-meta">
				<span>{hint}</span>
				<span className="ml-strength-label" style={{ color }}>{label}</span>
			</div>
		</div>
	);
}

export function PasswordField({ id, className = "ml-input", value, onChange, placeholder, autoComplete, required, autoFocus, inputRef }) {
	const [show, setShow] = useState(false);
	return (
		<div className="ml-pw-wrap">
			<input
				ref={inputRef}
				id={id}
				className={className}
				type={show ? "text" : "password"}
				value={value}
				onChange={onChange}
				placeholder={placeholder}
				autoComplete={autoComplete}
				required={required}
				autoFocus={autoFocus}
			/>
			<button
				type="button"
				className="ml-pw-toggle"
				onClick={() => setShow((s) => !s)}
				aria-label={show ? "Hide password" : "Show password"}
				title={show ? "Hide password" : "Show password"}
			>
				<EyeIcon open={show} />
			</button>
		</div>
	);
}

export function RecoveryCodesBox({ codes, username }) {
	const [copied, setCopied] = useState(false);

	async function copyAll() {
		try {
			await navigator.clipboard.writeText(codes.join("\n"));
			setCopied(true);
			setTimeout(() => setCopied(false), 2500);
		} catch {}
	}

	function downloadTxt() {
		const header = `MathLabOS Backup Recovery Codes (${username || "account"})\nGenerated: ${new Date().toISOString()}\nKeep these one-time codes in a safe place.\n\n`;
		const blob = new Blob([header + codes.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `mathlabos-recovery-codes-${username || "account"}.txt`;
		document.body.appendChild(a);
		a.click();
		a.remove();
		URL.revokeObjectURL(url);
	}

	return (
		<div className="ml-codes-box">
			<div className="ml-codes-grid" role="list" aria-label="Backup recovery codes">
				{codes.map((code, i) => (
					<div key={i} className="ml-code-item" role="listitem">
						{code}
					</div>
				))}
			</div>
			<div className="ml-codes-actions">
				<button type="button" className="ml-btn-tonal" onClick={copyAll}>
					{copied ? "Copied all codes!" : "Copy All"}
				</button>
				<button type="button" className="ml-btn-outline" onClick={downloadTxt}>
					Download .txt
				</button>
			</div>
		</div>
	);
}

export default function LegacyMigrationModal({ account, mustChangeUsername = false, onMigrated, onSignOut }) {
	const [step, setStep] = useState(1);
	const [newUsername, setNewUsername] = useState(mustChangeUsername ? "" : (account || ""));
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [displayName, setDisplayName] = useState("");
	const [recoveryEmail, setRecoveryEmail] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	const [migratedData, setMigratedData] = useState(null);
	const [savedAck, setSavedAck] = useState(false);

	const strength = evaluatePasswordStrength(newPassword);

	async function handleMigrate(e) {
		e.preventDefault();
		if (busy) return;
		setError("");

		const trimmedUser = newUsername.trim().toLowerCase();
		if (mustChangeUsername) {
			if (!/^[a-z0-9_]{3,20}$/.test(trimmedUser)) {
				return setError("Usernames must be 3 to 20 characters: letters, numbers, and underscores.");
			}
			if (trimmedUser === (account || "").toLowerCase()) {
				return setError("Please choose a new username.");
			}
		} else if (trimmedUser && trimmedUser !== (account || "").toLowerCase()) {
			if (!/^[a-z0-9_]{3,20}$/.test(trimmedUser)) {
				return setError("Usernames must be 3 to 20 characters: letters, numbers, and underscores.");
			}
		}

		if (newPassword && newPassword.length > 128) {
			return setError("Password must be 128 characters or fewer.");
		}
		if (newPassword && newPassword !== confirmPassword) {
			return setError("New passwords do not match.");
		}

		setBusy(true);
		try {
			const effectivePassword = newPassword || currentPassword;
			const payload = {
				currentPassword,
				nextPassword: effectivePassword,
				newPassword: effectivePassword,
				displayName: displayName.trim() || undefined,
				recoveryEmail: recoveryEmail.trim() || undefined,
			};
			if (trimmedUser && trimmedUser !== (account || "").toLowerCase()) {
				payload.newUsername = trimmedUser;
				payload.username = trimmedUser;
			}
			const data = await api("POST", "/api/auth/migrate", payload);
			setMigratedData(data);
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
			setStep(2);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	const finalUsername = migratedData?.username ?? migratedData?.email ?? account;
	const recoveryCodes = Array.isArray(migratedData?.recoveryCodes) ? migratedData.recoveryCodes : [];

	return (
		<div className="ml-migrate-backdrop">
			<div className="ml-migrate-card" role="dialog" aria-modal="true" aria-labelledby="ml-migrate-heading">
				<div className="ml-migrate-top">
					<span className={"ml-migrate-badge" + (step === 2 ? " is-v2" : "")}>
						{step === 1 ? "LEGACY ACCOUNT • MIGRATION REQUIRED" : "V2 UPGRADE • SAVE RECOVERY CODES"}
					</span>
					<button type="button" className="ml-btn-outline" onClick={onSignOut}>
						Sign out
					</button>
				</div>

				{step === 1 ? (
					<>
						<div>
							<h2 id="ml-migrate-heading" className="ml-migrate-title">Upgrade your MathLabOS account</h2>
							<p className="ml-migrate-desc">
								Signed in as <strong>{account}</strong>. MathLabOS now uses v2 security with stronger password protection and one-time backup recovery codes.
							</p>
						</div>

						<form className="ml-migrate-form" onSubmit={handleMigrate}>
							<div className="ml-field-group">
								<label className="ml-field-label" htmlFor="mig-username">
									{mustChangeUsername ? "New username (required)" : "Username (optional to change)"}
								</label>
								<input
									id="mig-username"
									className="ml-input"
									type="text"
									autoComplete="username"
									placeholder="3–20 letters, numbers, _"
									value={newUsername}
									onChange={(e) => setNewUsername(e.target.value)}
									required={mustChangeUsername}
									spellCheck={false}
								/>
							</div>

							<div className="ml-field-group">
								<label className="ml-field-label" htmlFor="mig-current-pw">Current password</label>
								<PasswordField
									id="mig-current-pw"
									value={currentPassword}
									onChange={(e) => setCurrentPassword(e.target.value)}
									placeholder="Enter your current password"
									autoComplete="current-password"
									required
									autoFocus
								/>
							</div>

							<div className="ml-field-group">
								<label className="ml-field-label" htmlFor="mig-new-pw">New password (optional — leave blank to keep current)</label>
								<PasswordField
									id="mig-new-pw"
									value={newPassword}
									onChange={(e) => setNewPassword(e.target.value)}
									placeholder="Leave blank to keep your current password"
									autoComplete="new-password"
								/>
								{newPassword && <PasswordStrengthBar password={newPassword} />}
							</div>

							{newPassword && (
								<div className="ml-field-group">
									<label className="ml-field-label" htmlFor="mig-confirm-pw">Confirm new password</label>
									<PasswordField
										id="mig-confirm-pw"
										value={confirmPassword}
										onChange={(e) => setConfirmPassword(e.target.value)}
										placeholder="Re-enter new password"
										autoComplete="new-password"
										required
									/>
								</div>
							)}

							<div className="ml-row-2">
								<div className="ml-field-group">
									<label className="ml-field-label" htmlFor="mig-display">Display name (optional)</label>
									<input
										id="mig-display"
										className="ml-input"
										type="text"
										placeholder="How others see you"
										value={displayName}
										onChange={(e) => setDisplayName(e.target.value)}
										maxLength={40}
									/>
								</div>
								<div className="ml-field-group">
									<label className="ml-field-label" htmlFor="mig-email">Recovery email (optional)</label>
									<input
										id="mig-email"
										className="ml-input"
										type="email"
										placeholder="you@example.com"
										value={recoveryEmail}
										onChange={(e) => setRecoveryEmail(e.target.value)}
										maxLength={120}
									/>
								</div>
							</div>

							{error && <div className="ml-error-box" role="alert">{error}</div>}

							<div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
								<button type="submit" className="ml-btn-primary" disabled={busy}>
									{busy ? "Upgrading account…" : "Upgrade Account"}
								</button>
							</div>
						</form>
					</>
				) : (
					<>
						<div>
							<h2 id="ml-migrate-heading" className="ml-migrate-title">Save your backup recovery codes</h2>
							<p className="ml-migrate-desc">
								Store these 8 one-time recovery codes somewhere safe. Each code can recover your account if you ever forget your password.
							</p>
						</div>

						{recoveryCodes.length > 0 ? (
							<RecoveryCodesBox codes={recoveryCodes} username={finalUsername} />
						) : (
							<div className="ml-notice-box">Your account has been upgraded to v2 security.</div>
						)}

						<label className="signin-remember" style={{ color: "#e8eaed", marginTop: 4 }}>
							<input
								type="checkbox"
								checked={savedAck}
								onChange={(e) => setSavedAck(e.target.checked)}
							/>
							I have saved my backup recovery codes
						</label>

						<div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
							<button
								type="button"
								className="ml-btn-primary"
								disabled={!savedAck}
								onClick={() => onMigrated(migratedData)}
							>
								Finish Migration &amp; Continue
							</button>
						</div>
					</>
				)}
			</div>
		</div>
	);
}
