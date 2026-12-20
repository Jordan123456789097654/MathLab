// Staff Chat app: live support / direct communication between Admins and Users.
// When an admin opens a chat with a user, OSRoot automatically opens this window on the user's desktop.
import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../../lib/api.js";

export function StaffChatApp({ props = {} }) {
	const [me, setMe] = useState(null);
	const [chats, setChats] = useState([]);
	const [activeId, setActiveId] = useState(props?.chatId || "");
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [draft, setDraft] = useState("");
	const [sending, setSending] = useState(false);
	const [escalating, setEscalating] = useState(false);

	// Admin new-chat form
	const [newOpen, setNewOpen] = useState(false);
	const [targetUser, setTargetUser] = useState(props?.username || "");
	const [newReason, setNewReason] = useState("");
	const [newMessage, setNewMessage] = useState("");

	const endRef = useRef(null);

	const load = useCallback(async (quiet = false) => {
		if (!quiet) setLoading(true);
		try {
			const meRes = me || await api("GET", "/api/me");
			if (!me) setMe(meRes);
			const isStaff = Boolean(meRes?.isAdmin);
			const res = await api("GET", isStaff ? "/api/admin/support-chats" : "/api/support-chats");
			const list = Array.isArray(res?.chats) ? res.chats : [];
			setChats(list);
			setActiveId((prev) => {
				if (props?.chatId && list.some((c) => c.id === props.chatId)) return props.chatId;
				if (prev && list.some((c) => c.id === prev)) return prev;
				return list[0]?.id || "";
			});
			setErr("");
		} catch (e) {
			if (!quiet) setErr(e.message || "Failed to load staff chats");
		} finally {
			if (!quiet) setLoading(false);
		}
	}, [me, props?.chatId]);

	useEffect(() => {
		load(false);
		const timer = setInterval(() => load(true), 4000);
		return () => clearInterval(timer);
	}, [load]);

	const activeChat = chats.find((c) => c.id === activeId) || null;
	const isStaff = Boolean(me?.isAdmin);

	useEffect(() => {
		if (activeChat && !isStaff && activeChat.openRequestedForUser) {
			api("POST", `/api/support-chats/${activeChat.id}/ack-open`, {}).catch(() => {});
		}
	}, [activeChat, isStaff]);

	useEffect(() => {
		endRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [activeChat?.messages?.length]);

	async function sendReply(e) {
		e.preventDefault();
		const text = draft.trim();
		if (!text || !activeChat || sending) return;
		setSending(true);
		setErr("");
		try {
			const url = isStaff
				? `/api/admin/support-chats/${activeChat.id}/messages`
				: `/api/support-chats/${activeChat.id}/messages`;
			const res = await api("POST", url, { text });
			setDraft("");
			if (res?.chat) {
				setChats((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
			} else {
				load(true);
			}
		} catch (e2) {
			setErr(e2.message || "Failed to send message");
		} finally {
			setSending(false);
		}
	}

	async function startNewChat(e) {
		e.preventDefault();
		if (!targetUser.trim() || (!newReason.trim() && !newMessage.trim())) return;
		setSending(true);
		setErr("");
		try {
			const res = await api("POST", "/api/admin/support-chats", {
				username: targetUser.trim(),
				reason: newReason.trim(),
				message: newMessage.trim(),
			});
			setNewOpen(false);
			setTargetUser("");
			setNewReason("");
			setNewMessage("");
			if (res?.chat) {
				setActiveId(res.chat.id);
				await load(true);
			}
		} catch (e2) {
			setErr(e2.message || "Failed to open chat with user");
		} finally {
			setSending(false);
		}
	}

	async function closeChat() {
		if (!activeChat || !isStaff) return;
		try {
			await api("POST", `/api/admin/support-chats/${activeChat.id}/close`, {});
			load(true);
		} catch (e2) {
			setErr(e2.message || "Failed to close chat");
		}
	}

	async function escalateChat() {
		if (!activeChat || isStaff || escalating) return;
		setEscalating(true);
		setErr("");
		try {
			const res = await api("POST", `/api/support-chats/${activeChat.id}/escalate`, {});
			if (res?.chat) {
				setChats((prev) => prev.map((c) => (c.id === res.chat.id ? res.chat : c)));
			} else {
				setChats((prev) => prev.map((c) => (c.id === activeChat.id ? { ...c, escalatedToHuman: true } : c)));
			}
		} catch (e2) {
			setErr(e2.message || "Failed to escalate chat");
		} finally {
			setEscalating(false);
		}
	}

	if (loading) {
		return <div style={{ padding: 20, color: "var(--os-fg-muted, #94a3b8)" }}>Loading Staff Chat…</div>;
	}

	return (
		<div style={{ display: "flex", height: "100%", background: "var(--os-bg, #0b1120)", color: "var(--os-fg, #e2e8f0)" }}>
			<aside style={{ width: 230, borderRight: "1px solid rgba(148,163,184,0.18)", display: "flex", flexDirection: "column" }}>
				<div style={{ padding: "12px 14px", borderBottom: "1px solid rgba(148,163,184,0.18)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<strong style={{ fontSize: "0.92rem" }}>Staff Chat</strong>
					{isStaff && (
						<button
							type="button"
							onClick={() => setNewOpen((v) => !v)}
							style={{
								padding: "4px 10px",
								borderRadius: 8,
								border: "1px solid rgba(59,130,246,0.5)",
								background: "rgba(59,130,246,0.2)",
								color: "#93c5fd",
								fontSize: "0.78rem",
								cursor: "pointer",
							}}
						>
							{newOpen ? "Cancel" : "+ New"}
						</button>
					)}
				</div>
				<div style={{ flex: 1, overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
					{chats.length === 0 ? (
						<p style={{ fontSize: "0.82rem", opacity: 0.7, padding: 8 }}>No staff chats yet.</p>
					) : (
						chats.map((c) => {
							const active = c.id === activeId;
							return (
								<button
									key={c.id}
									type="button"
									onClick={() => { setActiveId(c.id); setNewOpen(false); }}
									style={{
										textAlign: "left",
										padding: "10px 12px",
										borderRadius: 10,
										border: active ? "1px solid rgba(59,130,246,0.55)" : "1px solid transparent",
										background: active ? "rgba(59,130,246,0.16)" : "rgba(255,255,255,0.03)",
										color: "inherit",
										cursor: "pointer",
									}}
								>
									<div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: 600 }}>
										<span>{isStaff ? c.user : `Staff (${c.admin})`}</span>
										<span style={{ fontSize: "0.72rem", opacity: 0.7 }}>{c.status === "closed" ? "Closed" : "Open"}</span>
									</div>
									<div style={{ fontSize: "0.76rem", opacity: 0.75, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
										{c.reason || "Staff Support"}
									</div>
								</button>
							);
						})
					)}
				</div>
			</aside>

			<main style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
				{err && (
					<div style={{ padding: "8px 14px", background: "rgba(239,68,68,0.18)", color: "#fca5a5", fontSize: "0.84rem" }}>
						{err}
					</div>
				)}

				{newOpen && isStaff ? (
					<form onSubmit={startNewChat} style={{ padding: 20, display: "grid", gap: 12, maxWidth: 480 }}>
						<h3 style={{ margin: 0 }}>Open Staff Chat with User</h3>
						<input
							type="text"
							placeholder="Username (e.g. student123)"
							value={targetUser}
							onChange={(e) => setTargetUser(e.target.value)}
							required
							style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid rgba(148,163,184,0.3)", background: "rgba(15,23,42,0.7)", color: "inherit" }}
						/>
						<input
							type="text"
							placeholder="Reason (shown to user)"
							value={newReason}
							onChange={(e) => setNewReason(e.target.value)}
							style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid rgba(148,163,184,0.3)", background: "rgba(15,23,42,0.7)", color: "inherit" }}
						/>
						<textarea
							rows={4}
							placeholder="Initial message to user…"
							value={newMessage}
							onChange={(e) => setNewMessage(e.target.value)}
							style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid rgba(148,163,184,0.3)", background: "rgba(15,23,42,0.7)", color: "inherit" }}
						/>
						<button
							type="submit"
							disabled={sending}
							style={{ padding: "9px 16px", borderRadius: 8, border: "none", background: "#3b82f6", color: "#fff", fontWeight: 600, cursor: "pointer" }}
						>
							{sending ? "Opening…" : "Open Chat in User's OS"}
						</button>
					</form>
				) : !activeChat ? (
					<div style={{ flex: 1, display: "grid", placeItems: "center", opacity: 0.7, padding: 20 }}>
						Select a conversation or wait for a staff message.
					</div>
				) : (
					<>
						<header style={{ padding: "12px 16px", borderBottom: "1px solid rgba(148,163,184,0.18)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
							<div>
								<strong style={{ fontSize: "0.95rem" }}>
									{isStaff ? `Chat with ${activeChat.user}` : `Staff Chat with ${activeChat.admin}`}
								</strong>
								<div style={{ fontSize: "0.78rem", opacity: 0.75 }}>Reason: {activeChat.reason || "Staff Support"}</div>
							</div>
							<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
								{activeChat.escalatedToHuman && (
									<span
										style={{
											padding: "4px 10px",
											borderRadius: 999,
											border: "1px solid rgba(245,158,11,0.45)",
											background: "rgba(245,158,11,0.16)",
											color: "#fcd34d",
											fontSize: "0.76rem",
											fontWeight: 600,
										}}
									>
										Escalated to Human Admin
									</span>
								)}
								{!isStaff && activeChat.status !== "closed" && !activeChat.escalatedToHuman && (
									<button
										type="button"
										disabled={escalating}
										onClick={escalateChat}
										style={{
											padding: "5px 12px",
											borderRadius: 8,
											border: "1px solid rgba(245,158,11,0.45)",
											background: "rgba(245,158,11,0.16)",
											color: "#fcd34d",
											cursor: escalating ? "wait" : "pointer",
											fontSize: "0.8rem",
											fontWeight: 600,
										}}
									>
										{escalating ? "Escalating…" : "Escalate to Human Admin"}
									</button>
								)}
								{isStaff && activeChat.status !== "closed" && (
									<button
										type="button"
										onClick={closeChat}
										style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid rgba(239,68,68,0.4)", background: "rgba(239,68,68,0.15)", color: "#fca5a5", cursor: "pointer", fontSize: "0.8rem" }}
									>
										Close Chat
									</button>
								)}
							</div>
						</header>

						<div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
							{(activeChat.messages || []).map((m) => {
								const mine = (isStaff && m.senderRole === "admin") || (!isStaff && m.senderRole === "user");
								return (
									<div
										key={m.id}
										style={{
											alignSelf: mine ? "flex-end" : "flex-start",
											maxWidth: "75%",
											padding: "9px 13px",
											borderRadius: 12,
											background: mine ? "#2563eb" : "rgba(148,163,184,0.16)",
											color: "#fff",
											fontSize: "0.88rem",
											lineHeight: 1.45,
										}}
									>
										<div style={{ fontSize: "0.72rem", opacity: 0.8, marginBottom: 3 }}>
											{m.sender} ({m.senderRole === "admin" ? "Staff" : "User"}) · {new Date(m.at).toLocaleTimeString()}
										</div>
										<div style={{ whiteSpace: "pre-wrap" }}>{m.text}</div>
									</div>
								);
							})}
							<div ref={endRef} />
						</div>

						{activeChat.status === "closed" ? (
							<div style={{ padding: 12, textAlign: "center", fontSize: "0.84rem", opacity: 0.75, borderTop: "1px solid rgba(148,163,184,0.18)" }}>
								This staff chat has been closed.
							</div>
						) : (
							<form onSubmit={sendReply} style={{ padding: 12, borderTop: "1px solid rgba(148,163,184,0.18)", display: "flex", gap: 8 }}>
								<input
									type="text"
									placeholder="Type a reply…"
									value={draft}
									onChange={(e) => setDraft(e.target.value)}
									style={{ flex: 1, padding: "9px 12px", borderRadius: 10, border: "1px solid rgba(148,163,184,0.3)", background: "rgba(15,23,42,0.7)", color: "inherit" }}
								/>
								<button
									type="submit"
									disabled={sending || !draft.trim()}
									style={{ padding: "9px 16px", borderRadius: 10, border: "none", background: "#3b82f6", color: "#fff", fontWeight: 600, cursor: "pointer" }}
								>
									Send
								</button>
							</form>
						)}
					</>
				)}
			</main>
		</div>
	);
}

export default StaffChatApp;
