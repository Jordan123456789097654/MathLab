import { useEffect, useState } from "react";
import { api, timeAgo } from "../lib/api.js";

// Your conversations with the admins. Start one, read replies, and answer back.
export default function ContactThreads() {
	const [threads, setThreads] = useState([]);
	const [open, setOpen] = useState(null);
	const [subject, setSubject] = useState("");
	const [message, setMessage] = useState("");
	const [reply, setReply] = useState("");
	const [status, setStatus] = useState("");

	function load() {
		api("GET", "/api/contact")
			.then((d) => setThreads(d.threads))
			.catch((e) => setStatus(e.message));
	}

	useEffect(load, []);

	async function start(event) {
		event.preventDefault();
		setStatus("");
		try {
			await api("POST", "/api/contact", { subject, message });
			setSubject("");
			setMessage("");
			setStatus("Sent. An admin will reply here.");
			load();
		} catch (err) {
			setStatus(err.message);
		}
	}

	async function sendReply(id) {
		try {
			await api("POST", `/api/contact/${id}/reply`, { text: reply });
			setReply("");
			load();
		} catch (err) {
			setStatus(err.message);
		}
	}

	const unread = threads.filter((t) => t.unreadForUser).length;

	return (
		<div className="contact-threads">
			<form className="contact-new" onSubmit={start}>
				<input type="text" placeholder="Subject (optional)" maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} />
				<textarea rows={3} placeholder="Ask a question, report a problem, or ask for help" value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} maxLength={2000} required />
				<div className="feedback-row">
					<span className="muted">{status}</span>
					<button type="submit" className="button">Start a conversation</button>
				</div>
			</form>

			{unread > 0 && <p className="contact-unread">You have {unread} new {unread === 1 ? "reply" : "replies"} from the admins.</p>}

			{threads.length === 0 && <p className="empty-note">No conversations yet.</p>}

			{threads.map((t) => (
				<div key={t.id} className={"contact-thread" + (t.unreadForUser ? " unread" : "")}>
					<button className="contact-head" onClick={() => setOpen(open === t.id ? null : t.id)}>
						<strong>{t.subject || "Conversation"}</strong>
						<span className="muted">
							{t.status === "closed" ? "Closed · " : ""}
							{t.messages.length} messages · {timeAgo(t.updatedAt)}
						</span>
					</button>
					{open === t.id && (
						<div className="contact-body">
							{t.messages.map((m, i) => (
								<div key={i} className={"bubble " + (m.from === "admin" ? "from-admin" : "from-me")}>
									<div className="bubble-meta">{m.from === "admin" ? "Admin" : "You"} · {new Date(m.at).toLocaleString()}</div>
									<div className="bubble-text">{m.text}</div>
								</div>
							))}
							{t.status === "closed" ? (
								<p className="muted">This conversation was closed by an admin. Replying will reopen it.</p>
							) : null}
							<div className="reply-row">
								<textarea rows={2} placeholder="Reply to the admins" value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} />
								<button className="button" disabled={!reply.trim()} onClick={() => sendReply(t.id)}>Send reply</button>
							</div>
						</div>
					)}
				</div>
			))}
		</div>
	);
}
