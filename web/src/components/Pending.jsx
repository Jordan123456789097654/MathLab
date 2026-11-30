import { useState } from "react";
import { api } from "../lib/api.js";

// Shown to people whose account is waiting for an admin to approve it. They can only check again,
// sign out, or write to the contact form.
export default function Pending({ email, onRecheck, onSignOut }) {
	const [text, setText] = useState("");
	const [status, setStatus] = useState("");
	const [busy, setBusy] = useState(false);

	async function send(event) {
		event.preventDefault();
		setBusy(true);
		setStatus("");
		try {
			await api("POST", "/api/contact", { name: email, message: text });
			setText("");
			setStatus("Thanks. Your message has been sent to the admins.");
		} catch (err) {
			setStatus(err.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="gate-screen">
			<div className="gate-card">
				<h2>Waiting for approval</h2>
				<p>Your account is waiting for approval. This usually takes between 30 minutes and 45 hours.</p>
				<p className="muted">Signed in as <strong>{email}</strong>.</p>
				<div className="row">
					<button className="button" onClick={onRecheck}>Check again</button>
					<button className="button" onClick={onSignOut}>Sign out</button>
				</div>

				<h3 className="section-label">Contact the admins</h3>
				<form className="stack" onSubmit={send}>
					<textarea rows={4} placeholder="Ask a question, or tell us anything about your account" value={text} onChange={(e) => setText(e.target.value)} minLength={10} maxLength={2000} required />
					<div className="row">
						<span className="muted">{status}</span>
						<button type="submit" className="primary" disabled={busy}>Send</button>
					</div>
				</form>
			</div>
		</div>
	);
}
