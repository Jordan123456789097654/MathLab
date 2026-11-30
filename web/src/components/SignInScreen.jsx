// ChromeOS-style sign-in screen, shown before anyone is signed in.
// Signs in through the same API as the rest of MathLab. Everyone must sign in: there is no guest mode.
import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import Account from "./Account.jsx";
import "./signin.css";

function initialFor(name) {
	return (name || "?").trim().charAt(0).toUpperCase() || "?";
}

export default function SignInScreen({ onSignedIn }) {
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [addingPerson, setAddingPerson] = useState(false);
	const [chosen, setChosen] = useState(false); // username entered, password step next
	const [now, setNow] = useState(() => new Date());

	// Clock in the corner, updated each minute.
	useEffect(() => {
		const timer = setInterval(() => setNow(new Date()), 15000);
		return () => clearInterval(timer);
	}, []);

	async function submit(event) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			const data = await api("POST", "/api/auth/login", { username: username.trim(), password });
			setPassword("");
			onSignedIn(data.username ?? data.email, data.isAdmin, data.status);
		} catch (err) {
			setPassword("");
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	const name = username.trim();

	return (
		<div className="signin-screen">
			<div className="signin-center">
				<div className="signin-avatar" aria-hidden="true">{initialFor(name)}</div>
				<div className="signin-name">{name || "Sign in"}</div>

				{!chosen ? (
					<form
						className="signin-form"
						onSubmit={(e) => {
							e.preventDefault();
							if (name) setChosen(true);
						}}
					>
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
							/>
						</label>
						<button className="signin-go" type="submit" disabled={!name} aria-label="Next">
							→
						</button>
					</form>
				) : (
					<form className="signin-form" onSubmit={submit} autoComplete="on">
						<label className="signin-field">
							<span className="visually-hidden">Password</span>
							<input
								type="password"
								name="password"
								autoComplete="current-password"
								placeholder="Password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								autoFocus
							/>
						</label>
						<button className="signin-go" type="submit" disabled={busy || !password} aria-label="Sign in">
							→
						</button>
					</form>
				)}

				{chosen && (
					<button
						className="signin-link"
						type="button"
						onClick={() => {
							setChosen(false);
							setPassword("");
							setError("");
						}}
					>
						Not you? Use another username
					</button>
				)}
				{error && <p className="signin-error" role="alert">{error}</p>}
				<p className="signin-note">
					Forgot your password? Choose <strong>Add person</strong>, then <strong>Contact us</strong>.
				</p>
			</div>

			<div className="signin-bottom">
				<button className="signin-pill" type="button" onClick={() => setAddingPerson(true)}>
					Add person
				</button>
				<div className="signin-status" aria-label="System status">
					<span>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
					<span title={navigator.onLine ? "Online" : "Offline"}>{navigator.onLine ? "Wi-Fi" : "Offline"}</span>
				</div>
			</div>

			<div className="signin-managed">MathLabOS · sign-ups need an admin's approval</div>

			{addingPerson && (
				<Account
					gate
					open
					account={null}
					isAdmin={false}
					onClose={() => setAddingPerson(false)}
					onSignedIn={(email, admin, status) => onSignedIn(email, admin, status)}
					onSignedOut={() => {}}
					onOpenAdmin={() => {}}
				/>
			)}
		</div>
	);
}
