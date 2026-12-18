// Sign-in screen for MathLabOS, shown before anyone is signed in.
// Signs in through the same API as the rest of the app. Everyone must sign in: there is no guest mode.
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import Account from "./Account.jsx";
import { EyeIcon } from "./LegacyMigrationModal.jsx";
import "./signin.css";

const ACCOUNTS_KEY = "mathlabos-accounts-v1";
const MAX_ACCOUNTS = 5;

function loadAccounts() {
	try {
		const raw = localStorage.getItem(ACCOUNTS_KEY);
		if (raw) {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return parsed.filter(u => typeof u === "string");
		}
	} catch {}
	return [];
}

function saveAccounts(list) {
	try {
		localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
	} catch {}
}

function addToAccounts(name) {
	const list = loadAccounts().filter(u => u !== name);
	saveAccounts([name, ...list].slice(0, MAX_ACCOUNTS));
}

// Shown while no username has been entered yet.
function PersonIcon() {
	return (
		<svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true">
			<circle cx="12" cy="8.5" r="4" fill="currentColor" />
			<path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" fill="currentColor" />
		</svg>
	);
}

function initialFor(name) {
	return name.charAt(0).toUpperCase();
}

export default function SignInScreen({ onSignedIn }) {
	// The last username used on this device is filled in; the password is never stored.
	const [username, setUsername] = useState(() => {
		try {
			return localStorage.getItem("mathlabos-last-user") ?? "";
		} catch {
			return "";
		}
	});
	const [remember, setRemember] = useState(true);
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [dialogMode, setDialogMode] = useState(null); // null | "signin" | "signup" | "recover"
	const [chosen, setChosen] = useState(false); // username entered, password step next
	const [now, setNow] = useState(() => new Date());
	const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
	const [accounts, setAccounts] = useState(() => loadAccounts());
	const passwordRef = useRef(null);

	// Clock in the corner, updated every 15 seconds, plus live online/offline listener.
	useEffect(() => {
		const timer = setInterval(() => setNow(new Date()), 15000);
		const onOn = () => setOnline(true);
		const onOff = () => setOnline(false);
		window.addEventListener("online", onOn);
		window.addEventListener("offline", onOff);
		return () => {
			clearInterval(timer);
			window.removeEventListener("online", onOn);
			window.removeEventListener("offline", onOff);
		};
	}, []);

	const name = username.trim().toLowerCase();

	async function submit(event) {
		event.preventDefault();
		if (busy || !name || !password) return;
		setBusy(true);
		setError("");
		try {
			const data = await api("POST", "/api/auth/login", { username: name, password, remember });
			setPassword("");
			try {
				if (remember) {
					localStorage.setItem("mathlabos-last-user", name);
					addToAccounts(name);
					setAccounts(loadAccounts());
				} else {
					localStorage.removeItem("mathlabos-last-user");
				}
			} catch {}
			onSignedIn(
				data.username ?? data.email,
				data.isAdmin,
				data.status,
				data.mustChangePassword === true,
				data.mustChangeUsername === true,
				data.needsMigration === true
			);
		} catch (err) {
			setPassword("");
			setError(err.message);
			passwordRef.current?.focus();
		} finally {
			setBusy(false);
		}
	}

	function chooseName(event) {
		event.preventDefault();
		if (name) {
			setChosen(true);
			setError("");
			setTimeout(() => passwordRef.current?.focus(), 0);
		}
	}

	function changeName() {
		setChosen(false);
		setPassword("");
		setShowPassword(false);
		setError("");
	}

	function pickAccount(uname) {
		setUsername(uname);
		setChosen(true);
		setError("");
		setTimeout(() => passwordRef.current?.focus(), 0);
	}

	function removeAccount(uname) {
		const updated = loadAccounts().filter(u => u !== uname);
		saveAccounts(updated);
		setAccounts(updated);
	}

	return (
		<div className="signin-screen">
			<div className="signin-card">
				<div className={"signin-tile" + (chosen ? " is-named" : "")} aria-hidden="true">
					{chosen ? initialFor(name) : <PersonIcon />}
				</div>
				<div className="signin-name">{chosen ? name : "Sign in"}</div>
				<p className="signin-sub">{chosen ? "Enter your password" : "Enter your username"}</p>

				{!chosen && accounts.length > 0 && (
					<div className="signin-accounts" role="list" aria-label="Accounts on this device">
						{accounts.map(uname => (
							<div key={uname} className="signin-account-tile" role="listitem">
								<button
									type="button"
									className="signin-account-btn"
									onClick={() => pickAccount(uname)}
									aria-label={"Sign in as " + uname}
								>
									<div className="signin-account-avatar" aria-hidden="true">
										{initialFor(uname)}
									</div>
									<span className="signin-account-name">{uname}</span>
								</button>
								<button
									type="button"
									className="signin-account-remove"
									onClick={() => removeAccount(uname)}
									aria-label={"Remove " + uname + " from this device"}
								>
									Remove from this device
								</button>
							</div>
						))}
					</div>
				)}

				{!chosen ? (
					<form className="signin-form" onSubmit={chooseName}>
						<label className="signin-field">
							<span className="visually-hidden">Username</span>
							<input
								type="text"
								name="username"
								autoComplete="username"
								placeholder="Username"
								value={username}
								onChange={(e) => setUsername(e.target.value)}
								autoFocus
								spellCheck={false}
							/>
						</label>
						<button className="signin-go" type="submit" disabled={!name} aria-label="Next">
							→
						</button>
					</form>
				) : (
					<form className="signin-form" onSubmit={submit} autoComplete="on">
						<label className="signin-field has-toggle">
							<span className="visually-hidden">Password</span>
							<input
								ref={passwordRef}
								type={showPassword ? "text" : "password"}
								name="password"
								autoComplete="current-password"
								placeholder="Password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
							/>
							<button
								type="button"
								className="signin-eye-btn"
								onClick={() => setShowPassword((s) => !s)}
								aria-label={showPassword ? "Hide password" : "Show password"}
								title={showPassword ? "Hide password" : "Show password"}
							>
								<EyeIcon open={showPassword} />
							</button>
						</label>
						<button className="signin-go" type="submit" disabled={busy || !password} aria-label="Sign in">
							→
						</button>
					</form>
				)}

				<label className="signin-remember">
					<input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
					Keep me signed in on this device
				</label>
				{chosen && (
					<div className="signin-links">
						<button className="signin-link" type="button" onClick={() => setDialogMode("recover")}>
							Forgot password? Use recovery code
						</button>
						<button className="signin-link" type="button" onClick={changeName}>
							Not you? Use another username
						</button>
					</div>
				)}
				{error && (
					<p className="signin-error" role="alert">
						{error}
					</p>
				)}
			</div>

			<div className="signin-create">
				<span className="signin-create-text">New to MathLabOS?</span>
				<button className="signin-create-btn" type="button" onClick={() => setDialogMode("signup")}>
					Create account
				</button>
			</div>

			<div className="signin-bottom">
				<span className="signin-spacer" aria-hidden="true" />
				<div className="signin-status" aria-label="System status">
					<span>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
					<span>{online ? "Online" : "Offline"}</span>
				</div>
			</div>

			{dialogMode && (
				<Account
					gate={false}
					open
					startMode={dialogMode}
					account={null}
					isAdmin={false}
					onClose={() => setDialogMode(null)}
					onSignedIn={(email, admin, status, mustChange, mustChangeUsername, needsMigration) =>
						onSignedIn(email, admin, status, mustChange, mustChangeUsername === true, needsMigration === true)
					}
					onSignedOut={() => {}}
					onOpenAdmin={() => {}}
				/>
			)}
		</div>
	);
}
