import { useState } from "react";
import "./shellExtras.css";

const MAX_CHARS = 2000;

export default function FeedbackButton({ account }) {
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const [status, setStatus] = useState("");
	const [isError, setIsError] = useState(false);
	const [busy, setBusy] = useState(false);

	function toggle() {
		setOpen((prev) => !prev);
		setStatus("");
		setIsError(false);
	}

	function close() {
		setOpen(false);
		setStatus("");
		setIsError(false);
	}

	async function submit() {
		const trimmed = text.trim();
		if (!trimmed) return;
		setBusy(true);
		setStatus("");
		setIsError(false);
		try {
			const res = await fetch("/api/feedback", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ message: trimmed }),
			});
			if (!res.ok) {
				throw new Error("Server returned " + res.status);
			}
			setText("");
			setStatus("Thanks — your feedback was sent.");
		} catch (err) {
			setIsError(true);
			setStatus("Could not send feedback: " + err.message);
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="os-feedback-wrap">
			<button
				className="os-feedback-shelf-btn"
				aria-label="Send feedback"
				aria-expanded={open}
				aria-haspopup="dialog"
				onClick={toggle}
			>
				Feedback
			</button>
			{open && (
				<div
					className="os-feedback-popover"
					role="dialog"
					aria-modal="false"
					aria-label="Send feedback"
				>
					<div className="os-feedback-header">
						<span className="os-feedback-heading">Send feedback</span>
						<button
							className="os-feedback-close"
							aria-label="Close feedback form"
							onClick={close}
						>
							✕
						</button>
					</div>
					<textarea
						className="os-feedback-textarea"
						placeholder="Describe what you found or what could be better…"
						maxLength={MAX_CHARS}
						value={text}
						onChange={(e) => setText(e.target.value)}
						rows={5}
						aria-label="Feedback message"
					/>
					<div className="os-feedback-footer">
						<span className="os-feedback-count">
							{text.length} / {MAX_CHARS}
						</span>
						<button
							className="os-feedback-submit"
							disabled={busy || !text.trim()}
							onClick={submit}
						>
							{busy ? "Sending…" : "Send"}
						</button>
					</div>
					{status && (
						<p
							className={
								"os-feedback-status" +
								(isError ? " os-feedback-status--error" : " os-feedback-status--ok")
							}
						>
							{status}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
