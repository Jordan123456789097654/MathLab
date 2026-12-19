import { useEffect, useRef, useState, useCallback } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";
import { chatRealtime } from "./ChatRealtime.js";
import ChatSidebar from "./ChatSidebar.jsx";
import ChatMessages from "./ChatMessages.jsx";
import ChatComposer from "./ChatComposer.jsx";
import ChatMembers from "./ChatMembers.jsx";
import ChatSearch from "./ChatSearch.jsx";
import ChatProfile, { statusColorOf, ProfileBanner, getFlairMeta } from "./ChatProfile.jsx";
import ChatModerate from "./ChatModerate.jsx";
import ChatWhiteboard from "./ChatWhiteboard.jsx";
import ChatArcadeLobby from "./ChatArcadeLobby.jsx";
import { useChatVoice, VoiceMediaRenderer, DmCallBanner } from "./ChatVoice.jsx";
import "./chat2.css";

const BASE = "/api/v2/chat";

function fileUrl(id) { return `${BASE}/files/${id}`; }

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

let _notifPermRequested = false;
function requestNotifPermission() {
	if (_notifPermRequested || typeof Notification === "undefined") return;
	_notifPermRequested = true;
	if (Notification.permission === "default") {
		Notification.requestPermission().catch(() => {});
	}
}

function showNotification(title, body) {
	if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
	try {
		new Notification(title, { body, icon: "/icon.png" });
	} catch {}
}

let _pingAudioCtx = null;
function playPingSound() {
	try {
		const Ctx = window.AudioContext || window.webkitAudioContext;
		if (!Ctx) return;
		if (!_pingAudioCtx) _pingAudioCtx = new Ctx();
		if (_pingAudioCtx.state === "suspended") _pingAudioCtx.resume().catch(() => {});
		const now = _pingAudioCtx.currentTime;
		const playTone = (freq, startOffset, duration) => {
			const osc = _pingAudioCtx.createOscillator();
			const gain = _pingAudioCtx.createGain();
			osc.type = "sine";
			osc.frequency.setValueAtTime(freq, now + startOffset);
			gain.gain.setValueAtTime(0.0001, now + startOffset);
			gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.015);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
			osc.connect(gain);
			gain.connect(_pingAudioCtx.destination);
			osc.start(now + startOffset);
			osc.stop(now + startOffset + duration + 0.02);
		};
		playTone(660, 0, 0.11);
		playTone(880, 0.09, 0.15);
	} catch {}
}

function UserAvatar({ user, online, size = 36, bgBorder = "#313338" }) {
	const [imgFailed, setImgFailed] = useState(false);
	const initials = (user?.displayName || user?.name || "?")[0]?.toUpperCase() || "?";
	const color = colorFor(user?.name || "?");
	return (
		<div className="c2-dm-avatar-wrap" style={{ width: size, height: size }}>
			<div className="c2-dm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
				{user?.avatarFileId && !imgFailed
					? <img src={fileUrl(user.avatarFileId)} alt="" onError={() => setImgFailed(true)} />
					: <span style={{ color }}>{initials}</span>
				}
			</div>
			{online !== undefined && (
				<div
					className={`c2-dm-status-dot${online ? "" : " offline"}`}
					style={{ borderColor: bgBorder }}
				/>
			)}
		</div>
	);
}

const BADGE_META = {
	Staff: { label: "Staff", color: "#5865f2", icon: "🛡️" },
	Verified: { label: "Verified", color: "#23a55a", icon: "✓" },
	"Early Migrator": { label: "Early Migrator", color: "#faa61a", icon: "★" },
};

function ProfilePopoverCard({
	user,
	online,
	isSelf,
	isFriend,
	isBlocked,
	isModerator,
	isAdmin,
	roles = [],
	position,
	onClose,
	onMessage,
	onQuickMessage,
	onCall,
	onAddFriend,
	onEditProfile,
	onToggleBlock,
	onAssignRole,
	onRemoveRole,
	onModAction,
}) {
	const cardRef = useRef(null);
	const [modBusy, setModBusy] = useState(false);
	const [modFeedback, setModFeedback] = useState(null);
	const [moreOpen, setMoreOpen] = useState(false);
	const [rolePickerOpen, setRolePickerOpen] = useState(false);
	const [roleBusy, setRoleBusy] = useState(false);
	const [bioExpanded, setBioExpanded] = useState(false);
	const [quickText, setQuickText] = useState("");
	const [sendingQuick, setSendingQuick] = useState(false);
	const [imgFailed, setImgFailed] = useState(false);

	useEffect(() => {
		setModFeedback(null);
		setMoreOpen(false);
		setRolePickerOpen(false);
		setBioExpanded(false);
		setQuickText("");
		setImgFailed(false);
	}, [user?.id]);

	useEffect(() => {
		const onKey = (e) => {
			if (e.key === "Escape") onClose();
		};
		const onDown = (e) => {
			if (cardRef.current && !cardRef.current.contains(e.target)) {
				onClose();
			}
		};
		document.addEventListener("keydown", onKey);
		document.addEventListener("mousedown", onDown);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("mousedown", onDown);
		};
	}, [onClose]);

	if (!user) return null;

	const displayName = user.displayName || user.name || "Unknown";
	const initials = (displayName[0] || "?").toUpperCase();
	const fallbackColor = colorFor(user.name || displayName);
	const banner = user.bannerColor || fallbackColor;
	const preset = online ? (user.statusPreset || "Online") : "Offline";
	const presetColor = online ? statusColorOf(user.statusPreset || "Online") : "#80848e";

	const earnedBadges = Array.isArray(user.badges) && user.badges.length > 0
		? user.badges
		: [
			...(user.role === "owner" || user.role === "admin" || user.role === "moderator" ? ["Staff"] : []),
		];

	const roleById = new Map((Array.isArray(roles) ? roles : []).map((r) => [r.id, r]));
	const rawCustomRoles = Array.isArray(user.customRoles) ? user.customRoles : [];
	const userRoleIds = [
		...rawCustomRoles.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean),
		...(Array.isArray(user.roles) ? user.roles.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean) : []),
		...(Array.isArray(user.roleIds) ? user.roleIds : []),
		...(user.customRoleId ? [user.customRoleId] : []),
	];
	const uniqueRoleIds = [...new Set(userRoleIds)];
	const assignedRoles = uniqueRoleIds.map((id) => roleById.get(id) || rawCustomRoles.find((r) => r?.id === id)).filter(Boolean);
	const canManageRoles = Boolean(isAdmin || isModerator);
	const canToggleRole = (role) => {
		if (isAdmin) return true;
		if (!isModerator) return false;
		return !(role.permissions?.manage || role.name?.toLowerCase() === "admin");
	};
	const unassignedRoles = (Array.isArray(roles) ? roles : []).filter(
		(r) => r && !uniqueRoleIds.includes(r.id) && canToggleRole(r)
	);

	// Clamp popover position inside viewport
	const style = {};
	if (position) {
		const left = Math.min(Math.max(12, position.x), Math.max(12, window.innerWidth - 348));
		const top = Math.min(Math.max(12, position.y), Math.max(12, window.innerHeight - 480));
		style.left = `${left}px`;
		style.top = `${top}px`;
	}

	const bioText = user.bio || "";
	const isLongBio = bioText.length > 110;
	const visibleBio = isLongBio && !bioExpanded ? `${bioText.slice(0, 110)}...` : bioText;

	return (
		<div className="c2-profile-popover" ref={cardRef} style={style}>
			<ProfileBanner bannerColor={banner} bannerFileId={user.bannerFileId} height={92} className="c2-popover-banner">
				{!isSelf && (
					<div className="c2-popover-banner-actions">
						<button
							type="button"
							className="c2-popover-icon-btn"
							title="Voice Call"
							onClick={() => onCall?.(user)}
						>
							<Icon name="phone" size={14} />
						</button>
						<button
							type="button"
							className={`c2-popover-icon-btn${isFriend ? " active" : ""}`}
							title={isFriend ? "Friends" : "Add Friend"}
							onClick={async () => {
								if (isFriend) return;
								try {
									const msg = await onAddFriend?.(user);
									setModFeedback({ ok: true, text: msg || "Friend request sent." });
								} catch (e) {
									setModFeedback({ ok: false, text: e.message });
								}
							}}
						>
							<Icon name={isFriend ? "check" : "userPlus"} size={14} />
						</button>
						<button
							type="button"
							className="c2-popover-icon-btn"
							title="More"
							onClick={() => setMoreOpen((v) => !v)}
						>
							•••
						</button>
					</div>
				)}
				{moreOpen && !isSelf && (
					<div className="c2-popover-more-menu">
						<button
							type="button"
							className="c2-popover-more-item"
							onClick={() => { setMoreOpen(false); onMessage?.(user); }}
						>
							Open DM
						</button>
						<button
							type="button"
							className="c2-popover-more-item"
							onClick={() => {
								navigator.clipboard?.writeText?.(user.name || "").catch(() => {});
								setMoreOpen(false);
								setModFeedback({ ok: true, text: `Copied @${user.name}` });
							}}
						>
							Copy Username
						</button>
						<button
							type="button"
							className={`c2-popover-more-item${isBlocked ? "" : " danger"}`}
							onClick={() => { setMoreOpen(false); onToggleBlock?.(user, isBlocked); }}
						>
							{isBlocked ? "Unblock User" : "Block User"}
						</button>
						{isModerator && onModAction && (
							<>
								<button
									type="button"
									className="c2-popover-more-item"
									disabled={modBusy}
									onClick={async () => {
										setMoreOpen(false);
										setModBusy(true);
										try {
											const msg = await onModAction("mute10m", user);
											setModFeedback({ ok: true, text: msg || "Muted 10m." });
										} catch (e) {
											setModFeedback({ ok: false, text: e.message });
										} finally {
											setModBusy(false);
										}
									}}
								>
									Mute 10m
								</button>
								<button
									type="button"
									className="c2-popover-more-item danger"
									disabled={modBusy}
									onClick={async () => {
										setMoreOpen(false);
										setModBusy(true);
										try {
											const msg = await onModAction("kick", user);
											setModFeedback({ ok: true, text: msg || "Kicked." });
										} catch (e) {
											setModFeedback({ ok: false, text: e.message });
										} finally {
											setModBusy(false);
										}
									}}
								>
									Kick User
								</button>
								<button
									type="button"
									className="c2-popover-more-item danger"
									disabled={modBusy}
									onClick={async () => {
										setMoreOpen(false);
										if (!window.confirm(`Purge all messages from ${displayName}?`)) return;
										setModBusy(true);
										try {
											const msg = await onModAction("purge", user);
											setModFeedback({ ok: true, text: msg || "Messages purged." });
										} catch (e) {
											setModFeedback({ ok: false, text: e.message });
										} finally {
											setModBusy(false);
										}
									}}
								>
									Purge Messages
								</button>
							</>
						)}
					</div>
				)}
			</ProfileBanner>

			<div className="c2-popover-avatar-row">
				<div className="c2-popover-avatar">
					{user.avatarFileId && !imgFailed
						? <img src={fileUrl(user.avatarFileId)} alt="" onError={() => setImgFailed(true)} />
						: <span style={{ color: fallbackColor }}>{initials}</span>
					}
					<span className="c2-popover-status-dot" style={{ background: presetColor }} />
				</div>
			</div>

			<div className="c2-popover-body">
				<div className="c2-popover-names">
					<span className="c2-popover-display">{displayName}</span>
					{user.role && user.role !== "member" && (
						<span className={`c2-msg-role ${user.role}`}>{user.role}</span>
					)}
				</div>
				<div className="c2-popover-handle">
					{user.name}
					{user.pronouns && <span className="c2-popover-pronouns"> • {user.pronouns}</span>}
				</div>

				{earnedBadges.length > 0 && (
					<div className="c2-popover-badges">
						{earnedBadges.map((b) => {
							const meta = BADGE_META[b] || { label: b, color: "#949ba4", icon: "◆" };
							return (
								<span
									key={b}
									className="c2-popover-badge"
									style={{ color: meta.color, borderColor: `${meta.color}44`, background: `${meta.color}18` }}
									title={meta.label}
								>
									<span>{meta.icon}</span>
									<span>{meta.label}</span>
								</span>
							);
						})}
					</div>
				)}

				{(user.status || user.statusPreset) && (
					<div className="c2-popover-status-pill">
						<span className="c2-status-dot" style={{ background: presetColor }} />
						<span>{preset}</span>
						{user.status && <span className="c2-popover-custom-status">— {user.status}</span>}
					</div>
				)}

				{bioText && (
					<div className="c2-popover-section">
						<div className="c2-popover-bio">{visibleBio}</div>
						{isLongBio && (
							<button
								type="button"
								onClick={() => setBioExpanded((v) => !v)}
								style={{
									background: "none",
									border: "none",
									padding: 0,
									marginTop: 4,
									color: "#b5bac1",
									fontSize: 11,
									fontWeight: 600,
									cursor: "pointer",
								}}
							>
								{bioExpanded ? "Show Less" : "View Full Bio"}
							</button>
						)}
					</div>
				)}

				{(assignedRoles.length > 0 || canManageRoles) && (
					<div className="c2-popover-section">
						<div className="c2-popover-section-title" style={{ marginBottom: 6 }}>Roles</div>
						<div className="c2-popover-roles-wrap">
							{canManageRoles && (
								<button
									type="button"
									className="c2-popover-role-add-btn"
									disabled={roleBusy}
									title="Add role"
									onClick={() => setRolePickerOpen((v) => !v)}
								>
									<span>+</span>
									{assignedRoles.length === 0 && <span>Add Role</span>}
								</button>
							)}
							{assignedRoles.map((role) => (
								<span key={role.id} className="c2-popover-role-chip">
									<span
										className="c2-popover-role-dot"
										style={{ background: role.color || "#99aab5" }}
									/>
									{role.icon && (
										/^(https?:\/\/|\/api\/|data:image\/)/i.test(role.icon)
											? <img src={role.icon} alt="" style={{ width: 14, height: 14, borderRadius: 2, objectFit: "cover" }} />
											: <span style={{ fontSize: 13, lineHeight: 1 }}>{role.icon}</span>
									)}
									<span>{role.name}</span>
									{canManageRoles && canToggleRole(role) && onRemoveRole && (
										<button
											type="button"
											className="c2-popover-role-x"
											disabled={roleBusy}
											title={`Remove ${role.name}`}
											onClick={async () => {
												setRoleBusy(true);
												setModFeedback(null);
												try {
													await onRemoveRole(user, role.id);
												} catch (e) {
													setModFeedback({ ok: false, text: e.message });
												} finally {
													setRoleBusy(false);
												}
											}}
										>
											×
										</button>
									)}
								</span>
							))}

							{rolePickerOpen && canManageRoles && (
								<div className="c2-popover-role-picker">
									{unassignedRoles.length === 0 ? (
										<div style={{ fontSize: 12, color: "#949ba4", padding: "6px 8px" }}>
											No more roles to add.
										</div>
									) : (
										unassignedRoles.map((role) => (
											<button
												key={role.id}
												type="button"
												className="c2-popover-role-option"
												disabled={roleBusy}
												onClick={async () => {
													setRoleBusy(true);
													setModFeedback(null);
													try {
														await onAssignRole?.(user, role.id);
														setRolePickerOpen(false);
													} catch (e) {
														setModFeedback({ ok: false, text: e.message });
													} finally {
														setRoleBusy(false);
													}
												}}
											>
												<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
													<span
														className="c2-popover-role-dot"
														style={{ background: role.color || "#99aab5" }}
													/>
													{role.icon && (
														/^(https?:\/\/|\/api\/|data:image\/)/i.test(role.icon)
															? <img src={role.icon} alt="" style={{ width: 14, height: 14, borderRadius: 2, objectFit: "cover" }} />
															: <span style={{ fontSize: 13, lineHeight: 1 }}>{role.icon}</span>
													)}
													<span>{role.name}</span>
												</span>
												<span style={{ color: "#949ba4", fontSize: 11 }}>+ Add</span>
											</button>
										))
									)}
								</div>
							)}
						</div>
					</div>
				)}

				{modFeedback && (
					<div style={{ fontSize: 12, color: modFeedback.ok ? "#23a55a" : "#ed4245" }}>
						{modFeedback.text}
					</div>
				)}

				{isSelf ? (
					<div className="c2-popover-actions">
						<button type="button" className="c2-btn-primary" style={{ flex: 1 }} onClick={onEditProfile}>
							Edit Profile
						</button>
					</div>
				) : (
					<form
						className="c2-popover-quick-msg"
						onSubmit={async (e) => {
							e.preventDefault();
							const msg = quickText.trim();
							if (!msg) {
								onMessage?.(user);
								return;
							}
							setSendingQuick(true);
							try {
								await onQuickMessage?.(user, msg);
								setQuickText("");
							} catch (err) {
								setModFeedback({ ok: false, text: err.message });
							} finally {
								setSendingQuick(false);
							}
						}}
					>
						<input
							type="text"
							value={quickText}
							disabled={sendingQuick}
							onChange={(e) => setQuickText(e.target.value)}
							placeholder={`Message @${displayName}`}
						/>
						{quickText.trim() && (
							<button type="submit" disabled={sendingQuick}>
								{sendingQuick ? "..." : "Send"}
							</button>
						)}
					</form>
				)}
			</div>
		</div>
	);
}

function ThreadDrawer({ parentMsg, channelId, channelName, wsEvents, isFollowed = false, onToggleFollow, onClose }) {
	const [replies, setReplies] = useState([]);
	const [loading, setLoading] = useState(true);
	const [text, setText] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState("");
	const listRef = useRef(null);

	useEffect(() => {
		if (!parentMsg?.id) return;
		let cancelled = false;
		setLoading(true);
		setError("");
		api("GET", `${BASE}/messages/${parentMsg.id}/thread`)
			.then((d) => {
				if (cancelled) return;
				const list = Array.isArray(d?.replies) ? d.replies : (Array.isArray(d?.messages) ? d.messages : []);
				setReplies(list);
				requestAnimationFrame(() => {
					if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
				});
			})
			.catch((e) => {
				if (!cancelled) setError(e.message);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => { cancelled = true; };
	}, [parentMsg?.id]);

	useEffect(() => {
		if (!wsEvents || !parentMsg?.id) return;
		return wsEvents((event) => {
			if (!event) return;
			if (event.type === "message" && event.message?.threadParentId === parentMsg.id) {
				setReplies((prev) => prev.some((m) => m.id === event.message.id) ? prev : [...prev, event.message]);
				requestAnimationFrame(() => {
					if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
				});
			} else if (event.type === "edit" && event.message) {
				setReplies((prev) => prev.map((m) => (m.id === event.message.id ? { ...m, ...event.message } : m)));
			} else if (event.type === "delete" && event.message) {
				setReplies((prev) => prev.filter((m) => m.id !== event.message.id));
			}
		});
	}, [wsEvents, parentMsg?.id]);

	const sendReply = async (e) => {
		e.preventDefault();
		const trimmed = text.trim();
		if (!trimmed || sending || !channelId || !parentMsg?.id) return;
		setSending(true);
		setError("");
		try {
			const res = await api("POST", `${BASE}/channels/${channelId}/messages`, {
				text: trimmed,
				threadParentId: parentMsg.id,
			});
			setText("");
			if (res?.message) {
				setReplies((prev) => prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]);
				requestAnimationFrame(() => {
					if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
				});
			}
		} catch (err) {
			setError(err.message);
		} finally {
			setSending(false);
		}
	};

	if (!parentMsg) return null;

	return (
		<div className="c2-thread-drawer">
			<div className="c2-thread-header">
				<div>
					<div className="c2-thread-title">Thread</div>
					<div className="c2-thread-sub">#{channelName || "channel"}</div>
				</div>
				<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
					{onToggleFollow && (
						<button
							type="button"
							className={`c2-thread-follow-btn${isFollowed ? " following" : ""}`}
							onClick={() => onToggleFollow(parentMsg)}
						>
							{isFollowed ? "✓ Following" : "🔔 Follow"}
						</button>
					)}
					<button type="button" className="c2-header-btn" onClick={onClose} title="Close thread">
						<Icon name="close" size={18} />
					</button>
				</div>
			</div>

			<div className="c2-thread-parent">
				<div className="c2-thread-parent-author">
					{parentMsg.author?.displayName || parentMsg.author?.name || "Unknown"}
				</div>
				<div className="c2-thread-parent-text">{parentMsg.text || "(attachment / poll)"}</div>
			</div>

			<div className="c2-thread-list" ref={listRef}>
				{error && <div className="c2-banner error">{error}</div>}
				{loading && <div style={{ color: "#949ba4", fontSize: 13, padding: 12 }}>Loading replies…</div>}
				{!loading && replies.length === 0 && (
					<div style={{ color: "#949ba4", fontSize: 13, padding: 12 }}>No replies yet. Start the thread!</div>
				)}
				{replies.map((r) => {
					const name = r.author?.displayName || r.author?.name || "Unknown";
					const color = colorFor(r.author?.name || name);
					return (
						<div key={r.id} className="c2-thread-reply">
							<div className="c2-thread-reply-head">
								<span style={{ color, fontWeight: 600 }}>{name}</span>
								<span style={{ color: "#949ba4", fontSize: 11 }}>
									{r.createdAt ? new Date(r.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
								</span>
							</div>
							<div className="c2-thread-reply-text">{r.text}</div>
						</div>
					);
				})}
			</div>

			<form className="c2-thread-form" onSubmit={sendReply}>
				<input
					className="c2-form-input"
					placeholder="Reply to thread…"
					value={text}
					onChange={(e) => setText(e.target.value)}
					maxLength={2000}
				/>
				<button type="submit" className="c2-btn-primary" disabled={sending || !text.trim()}>
					Send
				</button>
			</form>
		</div>
	);
}

function FriendsView({
	tab,
	friends,
	friendRequests,
	onlineUsers,
	me,
	onMessageUser,
	onAccept,
	onDecline,
	onCancelRequest,
	onUnfriend,
	onRefresh,
}) {
	const [friendInput, setFriendInput] = useState("");
	const [feedback, setFeedback] = useState({ type: "", text: "" });
	const [sending, setSending] = useState(false);

	const [dirQuery, setDirQuery] = useState("");
	const [dirUsers, setDirUsers] = useState([]);
	const [dirLoading, setDirLoading] = useState(false);
	const dirTimerRef = useRef(null);

	const fetchDirectory = useCallback(async (q) => {
		setDirLoading(true);
		try {
			const params = new URLSearchParams({ q: (q || "").trim() });
			const res = await api("GET", `${BASE}/users/search?${params}`);
			const list = Array.isArray(res?.users) ? res.users : (Array.isArray(res) ? res : []);
			setDirUsers(list.filter((u) => u.id !== me?.id));
		} catch {
			setDirUsers([]);
		} finally {
			setDirLoading(false);
		}
	}, [me?.id]);

	useEffect(() => {
		if (tab !== "add") return;
		if (dirTimerRef.current) clearTimeout(dirTimerRef.current);
		dirTimerRef.current = setTimeout(() => {
			fetchDirectory(dirQuery);
		}, dirQuery ? 220 : 0);
		return () => {
			if (dirTimerRef.current) clearTimeout(dirTimerRef.current);
		};
	}, [tab, dirQuery, fetchDirectory]);

	const sendRequest = async (targetUser) => {
		const target = (typeof targetUser === "string" ? targetUser : targetUser?.id || targetUser?.name || "").trim();
		if (!target) return;
		setSending(true);
		setFeedback({ type: "", text: "" });
		try {
			const res = await api("POST", `${BASE}/friends/requests`, { userId: target });
			const label = typeof targetUser === "string" ? target : (targetUser.displayName || targetUser.name || target);
			setFeedback({
				type: "success",
				text: res.accepted ? `You and ${label} are now friends!` : `Success! Friend request sent to ${label}.`,
			});
			if (typeof targetUser === "string") setFriendInput("");
			onRefresh?.();
		} catch (err) {
			setFeedback({ type: "error", text: err.message || "Could not send friend request." });
		} finally {
			setSending(false);
		}
	};

	const onlineFriends = friends.filter((f) => onlineUsers.has(f.id) || f.online);
	const friendIdSet = new Set(friends.map((f) => f.id));
	const outgoingByUserId = new Map((friendRequests.outgoing || []).map((r) => [r.to?.id, r]));
	const incomingByUserId = new Map((friendRequests.incoming || []).map((r) => [r.from?.id, r]));

	if (tab === "add") {
		return (
			<div className="c2-friends-body">
				<div className="c2-add-friend-box">
					<h3 className="c2-add-friend-title">Add Friend</h3>
					<p className="c2-add-friend-desc">
						You can add friends with their username or display name.
					</p>
					<form
						className="c2-add-friend-form"
						onSubmit={(e) => {
							e.preventDefault();
							sendRequest(friendInput);
						}}
					>
						<input
							className="c2-add-friend-input"
							placeholder="You can add friends with their username or display name."
							value={friendInput}
							onChange={(e) => {
								setFriendInput(e.target.value);
								setDirQuery(e.target.value);
								if (feedback.text) setFeedback({ type: "", text: "" });
							}}
						/>
						<button
							type="submit"
							className="c2-btn-primary"
							disabled={sending || !friendInput.trim()}
						>
							{sending ? "Sending…" : "Send Friend Request"}
						</button>
					</form>
					{feedback.text && (
						<div style={{
							marginTop: 8,
							fontSize: 13,
							color: feedback.type === "success" ? "#2dc770" : "#f23f43",
						}}>
							{feedback.text}
						</div>
					)}
				</div>

				<div className="c2-friends-section-title">
					{dirQuery.trim() ? `Search Results — ${dirUsers.length}` : `Suggested Users — ${dirUsers.length}`}
				</div>

				{dirLoading && (
					<div style={{ color: "#949ba4", fontSize: 13, padding: "8px 0" }}>Searching users…</div>
				)}

				{!dirLoading && dirUsers.length === 0 && (
					<div style={{ color: "#949ba4", fontSize: 13, padding: "8px 0" }}>
						{dirQuery.trim() ? "No matching users found." : "No other users available yet."}
					</div>
				)}

				{!dirLoading && dirUsers.map((u) => {
					const isFriend = friendIdSet.has(u.id);
					const outgoing = outgoingByUserId.get(u.id);
					const incoming = incomingByUserId.get(u.id);
					const isOnline = onlineUsers.has(u.id) || u.online;
					return (
						<div key={u.id} className="c2-friend-row">
							<UserAvatar user={u} online={isOnline} />
							<div className="c2-friend-info">
								<div className="c2-friend-name">
									<span>{u.displayName || u.name}</span>
									<span className="c2-friend-username">@{u.name}</span>
								</div>
								<div className="c2-friend-sub">{u.status || (isOnline ? "Online" : "Offline")}</div>
							</div>
							<div className="c2-friend-actions">
								{isFriend ? (
									<>
										<span style={{ fontSize: 12, color: "#2dc770", fontWeight: 600, marginRight: 4 }}>Friends</span>
										<button className="c2-btn-secondary" onClick={() => onMessageUser(u)}>
											Message
										</button>
									</>
								) : incoming ? (
									<button className="c2-btn-success" onClick={() => onAccept(incoming.id)}>
										Accept
									</button>
								) : outgoing ? (
									<button className="c2-btn-secondary" disabled>
										Pending
									</button>
								) : (
									<button className="c2-btn-primary" disabled={sending} onClick={() => sendRequest(u)}>
										Add Friend
									</button>
								)}
							</div>
						</div>
					);
				})}
			</div>
		);
	}

	if (tab === "pending") {
		const incoming = friendRequests.incoming || [];
		const outgoing = friendRequests.outgoing || [];
		const total = incoming.length + outgoing.length;
		return (
			<div className="c2-friends-body">
				<div className="c2-friends-section-title">Pending — {total}</div>
				{total === 0 && (
					<div style={{ color: "#949ba4", fontSize: 14, padding: "24px 0", textAlign: "center" }}>
						There are no pending friend requests.
					</div>
				)}
				{incoming.map((req) => (
					<div key={req.id} className="c2-friend-row">
						<UserAvatar user={req.from} online={onlineUsers.has(req.from?.id)} />
						<div className="c2-friend-info">
							<div className="c2-friend-name">
								<span>{req.from?.displayName || req.from?.name}</span>
								<span className="c2-friend-username">@{req.from?.name}</span>
							</div>
							<div className="c2-friend-sub">Incoming Friend Request</div>
						</div>
						<div className="c2-friend-actions">
							<button className="c2-circle-btn accept" title="Accept" onClick={() => onAccept(req.id)}>
								<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
									<path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
								</svg>
							</button>
							<button className="c2-circle-btn danger" title="Decline" onClick={() => onDecline(req.id)}>
								<Icon name="close" size={16} />
							</button>
						</div>
					</div>
				))}
				{outgoing.map((req) => (
					<div key={req.id} className="c2-friend-row">
						<UserAvatar user={req.to} online={onlineUsers.has(req.to?.id)} />
						<div className="c2-friend-info">
							<div className="c2-friend-name">
								<span>{req.to?.displayName || req.to?.name}</span>
								<span className="c2-friend-username">@{req.to?.name}</span>
							</div>
							<div className="c2-friend-sub">Outgoing Friend Request</div>
						</div>
						<div className="c2-friend-actions">
							<button className="c2-circle-btn danger" title="Cancel Request" onClick={() => onCancelRequest(req.id)}>
								<Icon name="close" size={16} />
							</button>
						</div>
					</div>
				))}
			</div>
		);
	}

	const list = tab === "online" ? onlineFriends : friends;
	const label = tab === "online" ? `Online — ${list.length}` : `All Friends — ${list.length}`;

	return (
		<div className="c2-friends-body">
			<div className="c2-friends-section-title">{label}</div>
			{list.length === 0 && (
				<div style={{ color: "#949ba4", fontSize: 14, padding: "24px 0", textAlign: "center" }}>
					{tab === "online" ? "No friends are online right now." : "No friends yet. Click Add Friend above to find someone!"}
				</div>
			)}
			{list.map((f) => {
				const isOnline = onlineUsers.has(f.id) || f.online;
				return (
					<div key={f.id} className="c2-friend-row">
						<UserAvatar user={f} online={isOnline} />
						<div className="c2-friend-info">
							<div className="c2-friend-name">
								<span>{f.displayName || f.name}</span>
								<span className="c2-friend-username">@{f.name}</span>
							</div>
							<div className="c2-friend-sub">{f.status || (isOnline ? "Online" : "Offline")}</div>
						</div>
						<div className="c2-friend-actions">
							<button className="c2-circle-btn" title="Message" onClick={() => onMessageUser(f)}>
								<Icon name="chat" size={16} />
							</button>
							<button className="c2-circle-btn danger" title="Remove Friend" onClick={() => onUnfriend(f.id)}>
								<Icon name="trash" size={15} />
							</button>
						</div>
					</div>
				);
			})}
		</div>
	);
}

function ChannelSettingsModal({ channel, onSave, onClose }) {
	const [slowModeSeconds, setSlowModeSeconds] = useState(
		channel?.slowModeSeconds ?? channel?.slowmodeSeconds ?? channel?.slowmode ?? 0
	);
	const [locked, setLocked] = useState(Boolean(channel?.locked));
	const [saving, setSaving] = useState(false);
	const [err, setErr] = useState("");

	if (!channel) return null;

	const handleSubmit = async (e) => {
		e.preventDefault();
		setSaving(true);
		setErr("");
		try {
			await onSave(channel.id, { slowModeSeconds: Number(slowModeSeconds), locked });
			onClose();
		} catch (e2) {
			setErr(e2.message);
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="c2-modal-backdrop" onClick={onClose}>
			<form className="c2-modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
				<div className="c2-modal-header">
					<span>⚙ Channel Settings — #{channel.name}</span>
					<button type="button" className="c2-header-btn" onClick={onClose}><Icon name="close" size={18} /></button>
				</div>
				<div className="c2-modal-body">
					{err && <div className="c2-banner error">{err}</div>}
					<div>
						<div className="c2-form-label">Slow Mode Cooldown</div>
						<div className="c2-pill-row">
							{[
								{ val: 0, label: "Off" },
								{ val: 5, label: "5s" },
								{ val: 30, label: "30s" },
								{ val: 300, label: "5m (300s)" },
							].map((opt) => (
								<button
									key={opt.val}
									type="button"
									className={`c2-friends-tab${Number(slowModeSeconds) === opt.val ? " active" : ""}`}
									onClick={() => setSlowModeSeconds(opt.val)}
								>
									{opt.label}
								</button>
							))}
						</div>
					</div>
					<label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, color: "#dbdee1", marginTop: 8 }}>
						<input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
						<span>🔒 Lock channel (only moderators &amp; admins can post)</span>
					</label>
				</div>
				<div className="c2-modal-footer">
					<button type="button" className="c2-btn-secondary" onClick={onClose}>Cancel</button>
					<button type="submit" className="c2-btn-primary" disabled={saving}>{saving ? "Saving…" : "Save Settings"}</button>
				</div>
			</form>
		</div>
	);
}

function ForwardModal({ msg, channels, dms, friends, onForwardTo, onClose }) {
	const [query, setQuery] = useState("");
	const [sendingId, setSendingId] = useState("");
	if (!msg) return null;

	const q = query.trim().toLowerCase();
	const authorName = msg.author?.displayName || msg.author?.name || "Someone";
	const previewText = (msg.text || "(attachment)").slice(0, 140);

	const targets = [
		...(channels || []).map((c) => ({ kind: "channel", id: c.id, label: `#${c.name}`, sub: c.topic || "Channel" })),
		...(dms || []).filter((d) => d.isGroup || d.type === "group" || Array.isArray(d.members)).map((g) => ({
			kind: "group", id: g.id, label: `👥 ${g.name || g.title || "Group DM"}`, sub: `${g.members?.length || 2} members`,
		})),
		...(friends || []).map((f) => ({
			kind: "dm", id: f.id, label: `@${f.displayName || f.name}`, sub: f.name,
		})),
	].filter((t) => !q || t.label.toLowerCase().includes(q) || t.sub.toLowerCase().includes(q));

	return (
		<div className="c2-modal-backdrop" onClick={onClose}>
			<div className="c2-modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
				<div className="c2-modal-header">
					<span>↪ Forward Message</span>
					<button type="button" className="c2-header-btn" onClick={onClose}><Icon name="close" size={18} /></button>
				</div>
				<div className="c2-modal-body">
					<div className="c2-forward-preview">
						<div style={{ fontSize: 11, color: "#949ba4", marginBottom: 4 }}>From <strong>{authorName}</strong></div>
						<div style={{ fontSize: 13, color: "#dbdee1" }}>{previewText}</div>
					</div>
					<input
						className="c2-form-input"
						placeholder="Search channels or friends…"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						autoFocus
					/>
					<div className="c2-forward-list">
						{targets.map((t) => (
							<div key={`${t.kind}:${t.id}`} className="c2-forward-row">
								<div style={{ minWidth: 0, flex: 1 }}>
									<div style={{ fontWeight: 600, color: "#f2f3f5", fontSize: 13 }}>{t.label}</div>
									<div style={{ fontSize: 11, color: "#949ba4", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.sub}</div>
								</div>
								<button
									type="button"
									className="c2-btn-primary"
									style={{ padding: "5px 12px", fontSize: 12 }}
									disabled={sendingId === `${t.kind}:${t.id}`}
									onClick={async () => {
										setSendingId(`${t.kind}:${t.id}`);
										await onForwardTo(msg, t);
										setSendingId("");
										onClose();
									}}
								>
									{sendingId === `${t.kind}:${t.id}` ? "Sending…" : "Send"}
								</button>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

function NewGroupDmModal({ friends, onCreate, onClose }) {
	const [name, setName] = useState("");
	const [selected, setSelected] = useState(new Set());
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState("");

	const toggle = (id) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const submit = async (e) => {
		e.preventDefault();
		if (selected.size < 2) {
			setErr("Select at least 2 friends for a Group DM.");
			return;
		}
		setBusy(true);
		setErr("");
		try {
			await onCreate({ name: name.trim() || "Group Chat", memberIds: [...selected] });
			onClose();
		} catch (e2) {
			setErr(e2.message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="c2-modal-backdrop" onClick={onClose}>
			<form className="c2-modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
				<div className="c2-modal-header">
					<span>👥 New Group DM</span>
					<button type="button" className="c2-header-btn" onClick={onClose}><Icon name="close" size={18} /></button>
				</div>
				<div className="c2-modal-body">
					{err && <div className="c2-banner error">{err}</div>}
					<div>
						<div className="c2-form-label">Group Name</div>
						<input
							className="c2-form-input"
							placeholder="e.g. Study Squad"
							value={name}
							onChange={(e) => setName(e.target.value)}
							maxLength={50}
						/>
					</div>
					<div>
						<div className="c2-form-label">Pick 2+ Friends ({selected.size} selected)</div>
						<div className="c2-forward-list">
							{(friends || []).length === 0 ? (
								<div style={{ color: "#949ba4", fontSize: 12 }}>Add friends first to create a Group DM.</div>
							) : (
								(friends || []).map((f) => (
									<label key={f.id} className="c2-forward-row" style={{ cursor: "pointer" }}>
										<input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} />
										<span style={{ fontWeight: 600, color: "#f2f3f5", fontSize: 13 }}>{f.displayName || f.name}</span>
										<span style={{ color: "#949ba4", fontSize: 12 }}>@{f.name}</span>
									</label>
								))
							)}
						</div>
					</div>
				</div>
				<div className="c2-modal-footer">
					<button type="button" className="c2-btn-secondary" onClick={onClose}>Cancel</button>
					<button type="submit" className="c2-btn-primary" disabled={busy || selected.size < 2}>
						{busy ? "Creating…" : "Create Group"}
					</button>
				</div>
			</form>
		</div>
	);
}

function formatCountdown(targetMs, nowMs) {
	const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
	if (diff <= 0) return "Live Now!";
	const d = Math.floor(diff / 86400);
	const h = Math.floor((diff % 86400) / 3600);
	const m = Math.floor((diff % 3600) / 60);
	const s = diff % 60;
	return `${d > 0 ? `${d}d ` : ""}${h}h ${m}m ${s}s`;
}

function EventsModal({ events, myId, isModerator, onCreate, onDelete, onRsvp, onClose }) {
	const [now, setNow] = useState(Date.now());
	const [showForm, setShowForm] = useState(false);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [startsAt, setStartsAt] = useState("");
	const [location, setLocation] = useState("");
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState("");

	useEffect(() => {
		const t = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(t);
	}, []);

	const submit = async (e) => {
		e.preventDefault();
		if (!title.trim() || !startsAt) {
			setErr("Title and start time are required.");
			return;
		}
		setBusy(true);
		setErr("");
		try {
			await onCreate({
				title: title.trim(),
				description: description.trim(),
				startsAt: new Date(startsAt).getTime(),
				location: location.trim() || "Main Stage",
			});
			setTitle("");
			setDescription("");
			setStartsAt("");
			setLocation("");
			setShowForm(false);
		} catch (e2) {
			setErr(e2.message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="c2-modal-backdrop" onClick={onClose}>
			<div className="c2-modal-card" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
				<div className="c2-modal-header">
					<span>📅 Server Events ({events.length})</span>
					<div style={{ display: "flex", gap: 8 }}>
						<button type="button" className="c2-btn-primary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setShowForm((v) => !v)}>
							{showForm ? "Cancel" : "+ Create Event"}
						</button>
						<button type="button" className="c2-header-btn" onClick={onClose}><Icon name="close" size={18} /></button>
					</div>
				</div>
				<div className="c2-modal-body">
					{err && <div className="c2-banner error">{err}</div>}
					{showForm && (
						<form onSubmit={submit} className="c2-event-create-form">
							<input className="c2-form-input" placeholder="Event title…" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
							<input className="c2-form-input" placeholder="Location or channel (e.g. #general, Arcade)" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={60} />
							<input type="datetime-local" className="c2-form-input" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
							<textarea className="c2-form-input" placeholder="Description (optional)…" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={240} />
							<button type="submit" className="c2-btn-primary" disabled={busy}>{busy ? "Creating…" : "Publish Event"}</button>
						</form>
					)}
					{events.length === 0 ? (
						<div style={{ color: "#949ba4", fontSize: 13, padding: "14px 0", textAlign: "center" }}>
							No upcoming events. Create one to rally the community!
						</div>
					) : (
						<div className="c2-events-list">
							{events.map((ev) => {
								const targetMs = typeof ev.startsAt === "number" ? ev.startsAt : new Date(ev.startsAt).getTime();
								const rsvps = Array.isArray(ev.rsvps) ? ev.rsvps : [];
								const interested = Boolean(ev.interested || (myId && rsvps.includes(myId)));
								const canDel = isModerator || (myId && ev.createdBy === myId);
								return (
									<div key={ev.id} className="c2-event-card">
										<div className="c2-event-card-top">
											<div>
												<div className="c2-event-title">{ev.title}</div>
												<div className="c2-event-meta">
													📍 {ev.location || "Server"} · {new Date(targetMs).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
												</div>
											</div>
											<span className="c2-event-countdown">{formatCountdown(targetMs, now)}</span>
										</div>
										{ev.description && <div className="c2-event-desc">{ev.description}</div>}
										<div className="c2-event-actions">
											<button
												type="button"
												className={`c2-btn-${interested ? "primary" : "secondary"}`}
												style={{ padding: "5px 12px", fontSize: 12 }}
												onClick={() => onRsvp(ev.id)}
											>
												{interested ? "✓ Interested" : "⭐ Interested"} ({ev.rsvpCount ?? rsvps.length})
											</button>
											{canDel && (
												<button
													type="button"
													className="c2-mod-btn danger"
													onClick={() => onDelete(ev.id)}
												>
													Delete
												</button>
											)}
										</div>
									</div>
								);
							})}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}

export default function ChatV2App({ windowId, props }) {
	const [me, setMe] = useState(null);
	const [channels, setChannels] = useState([]);
	const [dms, setDms] = useState([]);
	const [friends, setFriends] = useState([]);
	const [friendRequests, setFriendRequests] = useState({ incoming: [], outgoing: [] });
	const [onlineUsers, setOnlineUsers] = useState(new Set());

	const [viewMode, setViewMode] = useState("server"); // "server" | "home"
	const [friendsTab, setFriendsTab] = useState("online"); // "online" | "all" | "pending" | "add"

	const [activeChannelId, setActiveChannelId] = useState(null);
	const [activeDmUserId, setActiveDmUserId] = useState(null);
	const [activeGroupDmId, setActiveGroupDmId] = useState(null);
	const [activeChannel, setActiveChannel] = useState(null);
	const [activeDm, setActiveDm] = useState(null);
	const [highlightMsgId, setHighlightMsgId] = useState(null);

	const [unreadChannels, setUnreadChannels] = useState({});
	const [mentionChannels, setMentionChannels] = useState({});
	const [unreadDms, setUnreadDms] = useState({});
	const [dmReadReceipts, setDmReadReceipts] = useState({});
	const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);

	const [typingInChannel, setTypingInChannel] = useState({});
	const [typingInDm, setTypingInDm] = useState({});
	const typingTimers = useRef({});

	const [replyTo, setReplyTo] = useState(null);
	const [editingMsg, setEditingMsg] = useState(null);
	const [quoteInsert, setQuoteInsert] = useState(null);
	const [forwardMsg, setForwardMsg] = useState(null);
	const [threadParent, setThreadParent] = useState(null);
	const [profilePopover, setProfilePopover] = useState(null); // { user, position }

	const [followedThreads, setFollowedThreads] = useState([]);
	const [showFollowedThreads, setShowFollowedThreads] = useState(false);
	const [channelSettingsTarget, setChannelSettingsTarget] = useState(null);
	const [showNewGroupDm, setShowNewGroupDm] = useState(false);
	const [eventsList, setEventsList] = useState([]);
	const [showEvents, setShowEvents] = useState(false);
	const [showArcadeLobby, setShowArcadeLobby] = useState(false);

	const [showSearch, setShowSearch] = useState(false);
	const [showProfile, setShowProfile] = useState(false);
	const [showModerate, setShowModerate] = useState(false);
	const [showMembers, setShowMembers] = useState(true);
	const [serverMembers, setServerMembers] = useState([]);
	const [showWhiteboard, setShowWhiteboard] = useState(false);
	const [showScheduled, setShowScheduled] = useState(false);
	const [scheduledList, setScheduledList] = useState([]);
	const [reminderToast, setReminderToast] = useState(null);
	const [roles, setRoles] = useState([]);
	const [blockedIds, setBlockedIds] = useState(new Set());
	const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
	const [showFriends, setShowFriends] = useState(false);
	const [showCreateChannel, setShowCreateChannel] = useState(false);

	const [newChName, setNewChName] = useState("");
	const [newChTopic, setNewChTopic] = useState("");
	const [newChMode, setNewChMode] = useState("all");

	const [connected, setConnected] = useState(() => chatRealtime.isConnected());
	const [error, setError] = useState("");

	const voice = useChatVoice({ me, friends, dms });

	const activeChannelIdRef = useRef(activeChannelId);
	const activeDmUserIdRef = useRef(activeDmUserId);
	const lastChannelRef = useRef(null);
	const meRef = useRef(me);
	const channelsRef = useRef(channels);
	const rolesRef = useRef(roles);
	useEffect(() => { activeChannelIdRef.current = activeChannelId; }, [activeChannelId]);
	useEffect(() => { activeDmUserIdRef.current = activeDmUserId; }, [activeDmUserId]);
	useEffect(() => { meRef.current = me; }, [me]);
	useEffect(() => { channelsRef.current = channels; }, [channels]);
	useEffect(() => { rolesRef.current = roles; }, [roles]);

	const wsListeners = useRef(new Set());
	const wsEventsProxy = useCallback((fn) => {
		wsListeners.current.add(fn);
		return () => wsListeners.current.delete(fn);
	}, []);

	const typingRef = useRef({
		last: 0,
		send: () => {
			const now = Date.now();
			if (now - typingRef.current.last < 2000) return;
			typingRef.current.last = now;
			const chId = activeChannelIdRef.current;
			const dmUid = activeDmUserIdRef.current;
			if (chId) {
				chatRealtime.send({ type: "typing", channelId: chId });
			} else if (dmUid) {
				chatRealtime.send({ type: "typing", toUserId: dmUid });
			}
		},
	});

	const loadData = useCallback(async () => {
		try {
			const [chData, dmData, friendData, meData, rolesData, privacyData, memData, ftData, evData] = await Promise.all([
				api("GET", `${BASE}/channels`).catch(() => ({ channels: [] })),
				api("GET", `${BASE}/dms`).catch(() => ({ dms: [] })),
				api("GET", `${BASE}/friends`).catch(() => ({ friends: [], requests: { incoming: [], outgoing: [] } })),
				api("GET", `${BASE}/users/me`).catch(() => api("GET", `${BASE}/me/profile`).catch(() => null)),
				api("GET", `${BASE}/roles`).catch(() => ({ roles: [] })),
				api("GET", `${BASE}/privacy`).catch(() => ({})),
				api("GET", `${BASE}/members`).catch(() => ({ members: [] })),
				api("GET", `${BASE}/followed-threads`).catch(() => ({ threads: [] })),
				api("GET", `${BASE}/events`).catch(() => ({ events: [] })),
			]);
			const nextChannels = chData.channels || [];
			const nextDms = dmData.dms || [];
			setChannels(nextChannels);
			setDms(nextDms);
			setFriends(friendData.friends || []);
			setServerMembers(memData?.members || []);
			setFriendRequests(friendData.requests || { incoming: [], outgoing: [] });
			setRoles(Array.isArray(rolesData) ? rolesData : (rolesData?.roles || []));
			const pObj = privacyData?.privacy || privacyData || {};
			if (typeof pObj.readReceipts === "boolean") setReadReceiptsEnabled(pObj.readReceipts);
			const bList = pObj.blockedUsers || privacyData?.blocked || [];
			setBlockedIds(new Set(bList.map((u) => (typeof u === "string" ? u : (u.id || u.userId))).filter(Boolean)));
			if (meData?.user) setMe(meData.user);
			const ftList = Array.isArray(ftData) ? ftData : (ftData?.threads || ftData?.followedThreads || []);
			setFollowedThreads(ftList);
			const evList = Array.isArray(evData) ? evData : (evData?.events || []);
			setEventsList(evList);

			if (!activeChannelIdRef.current && !activeDmUserIdRef.current && nextChannels.length) {
				const first = nextChannels[0];
				lastChannelRef.current = first;
				setActiveChannelId(first.id);
				setActiveChannel(first);
			} else if (activeChannelIdRef.current) {
				const updatedActive = nextChannels.find((c) => c.id === activeChannelIdRef.current);
				if (updatedActive) setActiveChannel(updatedActive);
			}

			const udms = {};
			for (const dm of nextDms) {
				const count = typeof dm.unreadCount === "number" ? dm.unreadCount : (dm.unread ? 1 : 0);
				if (dm.with?.id && count > 0) udms[dm.with.id] = count;
			}
			setUnreadDms(udms);
		} catch (e) {
			setError(e.message);
		}
	}, []);

	useEffect(() => {
		loadData();
	}, [loadData]);

	useEffect(() => {
		chatRealtime.connect();
		if (chatRealtime.isConnected()) setConnected(true);
		requestNotifPermission();

		const unsub = chatRealtime.subscribe((event) => {
			const { type } = event || {};
			const curMe = meRef.current;
			const curChannelId = activeChannelIdRef.current;
			const curDmUserId = activeDmUserIdRef.current;
			const curChannels = channelsRef.current;

			if (type === "connected") {
				setConnected(true);
				loadData();
			} else if (type === "disconnected") {
				setConnected(false);
			} else if (type === "auth-error") {
				setConnected(false);
				setError(event.reason || "Chat connection closed.");
			} else if (type === "presence") {
				setOnlineUsers(new Set(Array.isArray(event.online) ? event.online : []));
			} else if (type === "channel-created" && event.channel) {
				setChannels((prev) => prev.some((c) => c.id === event.channel.id) ? prev : [...prev, event.channel]);
			} else if (type === "channel-updated" && event.channel) {
				setChannels((prev) => prev.map((c) => (c.id === event.channel.id ? { ...c, ...event.channel } : c)));
				setActiveChannel((prev) => (prev && prev.id === event.channel.id ? { ...prev, ...event.channel } : prev));
			} else if (type === "friend-update") {
				loadData();
			} else if (type === "reminder") {
				const text = event.text || event.message?.text || event.reminder?.text || "Reminder!";
				setReminderToast({ id: event.id || Date.now(), text });
				showNotification("Reminder", text);
			} else if (type === "typing" && event.userId) {
				if (event.userId === curMe?.id) return;
				const isChannel = Boolean(event.channelId);
				const key = isChannel ? event.channelId : event.userId;
				const setter = isChannel ? setTypingInChannel : setTypingInDm;
				setter((prev) => {
					const next = { ...prev };
					next[key] = new Set([...(next[key] || []), event.userId]);
					return next;
				});
				const tkey = `${isChannel ? "ch" : "dm"}:${key}:${event.userId}`;
				if (typingTimers.current[tkey]) clearTimeout(typingTimers.current[tkey]);
				typingTimers.current[tkey] = setTimeout(() => {
					setter((prev) => {
						const next = { ...prev };
						if (next[key]) {
							next[key] = new Set([...next[key]].filter((id) => id !== event.userId));
						}
						return next;
					});
					delete typingTimers.current[tkey];
				}, 3000);
			} else if (type === "read") {
				if (event.dmId && event.userId === curMe?.id) {
					setDms((prev) =>
						prev.map((dm) => (dm.id === event.dmId ? { ...dm, unread: false, unreadCount: 0 } : dm))
					);
				} else if (event.dmId && event.userId && event.userId !== curMe?.id) {
					setDmReadReceipts((prev) => ({
						...prev,
						[event.dmId]: {
							...(prev[event.dmId] || {}),
							[event.userId]: { readAt: event.readAt || Date.now(), name: event.userName || event.displayName || "" },
						},
					}));
				}
			} else if (type === "message") {
				const msg = event.message;
				if (!msg) return;
				const isMine = !!(curMe && msg.author?.id === curMe.id);
				const msgText = msg.text || "";
				const esc = (s) => String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				const isEveryonePing = !!msg.mentionsEveryone || /(?:^|\s)@(?:everyone|here)\b/i.test(msgText);
				const isPersonalMention = !!(
					curMe && (
						(curMe.name && new RegExp(`(?:^|\\s)@${esc(curMe.name)}(?=$|[\\s.,!?;:)<])`, "i").test(msgText)) ||
						(curMe.id && new RegExp(`(?:^|\\s)@${esc(curMe.id)}(?=$|[\\s.,!?;:)<])`, "i").test(msgText)) ||
						msg.replyTo?.author?.id === curMe.id
					)
				);
				const myRoleIds = new Set(
					curMe
						? [
							...(Array.isArray(curMe.roles) ? curMe.roles.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean) : []),
							...(curMe.customRoleId ? [curMe.customRoleId] : []),
							...(curMe.role ? [curMe.role] : []),
						]
						: []
				);
				const curRoles = rolesRef.current || [];
				const isRolePing = curRoles.some((r) => {
					if (!r?.name || (!myRoleIds.has(r.id) && !myRoleIds.has(r.name))) return false;
					return new RegExp(`(?:^|\\s)@${esc(r.name)}(?=$|[\\s.,!?;:)<])`, "i").test(msgText);
				});
				const isPinged = !isMine && (isEveryonePing || isPersonalMention || isRolePing);

				if (msg.channelId && !isMine) {
					if (msg.channelId !== curChannelId) {
						setUnreadChannels((prev) => ({
							...prev,
							[msg.channelId]: (prev[msg.channelId] || 0) + 1,
						}));
						if (isPinged) {
							setMentionChannels((prev) => ({
								...prev,
								[msg.channelId]: (prev[msg.channelId] || 0) + 1,
							}));
						}
					}
					if (isPinged) {
						playPingSound();
						if (msg.channelId !== curChannelId || document.hidden) {
							showNotification(
								`${isEveryonePing ? "@everyone" : "Mention"} in #${curChannels.find((c) => c.id === msg.channelId)?.name || "channel"}`,
								`${msg.author?.displayName || msg.author?.name}: ${msgText.slice(0, 100)}`
							);
						}
					}
				} else if (msg.dmId) {
					api("GET", `${BASE}/dms`).then((d) => {
						if (d?.dms) setDms(d.dms);
					}).catch(() => {});

					if (!isMine) {
						const dmUserId = msg.author?.id;
						playPingSound();
						if (dmUserId && dmUserId !== curDmUserId) {
							setUnreadDms((prev) => ({
								...prev,
								[dmUserId]: (prev[dmUserId] || 0) + 1,
							}));
							showNotification(
								`DM from ${msg.author?.displayName || msg.author?.name}`,
								msgText.slice(0, 100)
							);
						}
					}
				}
			} else if (type === "roles-updated") {
				if (Array.isArray(event.roles)) setRoles(event.roles);
			} else if (type === "member-updated") {
				const u = event.user;
				if (u?.id) {
					setServerMembers((prev) => prev.map((m) => (m.id === u.id ? { ...m, ...u } : m)));
					if (curMe && u.id === curMe.id) setMe((prev) => (prev ? { ...prev, ...u } : prev));
					setProfilePopover((prev) => (prev && prev.user?.id === u.id ? { ...prev, user: { ...prev.user, ...u } } : prev));
				}
			}

			for (const fn of wsListeners.current) {
				try { fn(event); } catch {}
			}
		});

		return () => {
			unsub();
			for (const t of Object.values(typingTimers.current)) clearTimeout(t);
			typingTimers.current = {};
			chatRealtime.disconnect();
		};
	}, [loadData]);

	useEffect(() => {
		typingRef.current.last = 0;
	}, [activeChannelId, activeDmUserId]);

	const getTypingNames = () => {
		const typingSet = activeChannelId
			? typingInChannel[activeChannelId]
			: activeDmUserId
			? typingInDm[activeDmUserId]
			: null;
		if (!typingSet || typingSet.size === 0) return "";
		const ids = [...typingSet].filter((id) => id !== me?.id);
		if (!ids.length) return "";
		const names = ids.map((id) => {
			const f = friends.find((u) => u.id === id);
			if (f) return f.displayName || f.name;
			const dm = dms.find((d) => d.with?.id === id);
			return dm?.with?.displayName || dm?.with?.name || id;
		});
		if (names.length === 1) return `${names[0]} is typing…`;
		if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
		return "Several people are typing…";
	};

	const selectChannel = (ch) => {
		lastChannelRef.current = ch;
		setViewMode("server");
		setShowFriends(false);
		setActiveChannelId(ch.id);
		setActiveChannel(ch);
		setActiveDmUserId(null);
		setActiveGroupDmId(null);
		setActiveDm(null);
		setReplyTo(null);
		setEditingMsg(null);
		setThreadParent(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		setUnreadChannels((prev) => ({ ...prev, [ch.id]: 0 }));
		setMentionChannels((prev) => ({ ...prev, [ch.id]: 0 }));
		if (window.innerWidth < 600) setSidebarCollapsed(true);
	};

	const selectDm = (dm) => {
		const isGroup = Boolean(dm.isGroup || dm.type === "group" || Array.isArray(dm.members));
		const uid = isGroup ? null : dm.with?.id;
		const gid = isGroup ? dm.id : null;
		setViewMode("home");
		setShowFriends(false);
		setActiveDmUserId(uid);
		setActiveGroupDmId(gid);
		setActiveDm(dm);
		setActiveChannelId(null);
		setActiveChannel(null);
		setReplyTo(null);
		setEditingMsg(null);
		setThreadParent(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		if (uid) {
			setUnreadDms((prev) => ({ ...prev, [uid]: 0 }));
			setDms((prev) => prev.map((d) => (d.with?.id === uid ? { ...d, unread: false, unreadCount: 0 } : d)));
		} else if (gid) {
			setDms((prev) => prev.map((d) => (d.id === gid ? { ...d, unread: false, unreadCount: 0 } : d)));
		}
		if (window.innerWidth < 600) setSidebarCollapsed(true);
	};

	const handleSaveChannelSettings = async (channelId, settings) => {
		const res = await api("PATCH", `${BASE}/channels/${encodeURIComponent(channelId)}/settings`, settings);
		const updated = res?.channel || { id: channelId, ...settings };
		setChannels((prev) => prev.map((c) => (c.id === channelId ? { ...c, ...updated } : c)));
		setActiveChannel((prev) => (prev && prev.id === channelId ? { ...prev, ...updated } : prev));
	};

	const followedThreadIds = new Set(followedThreads.map((t) => t.threadId || t.id));

	const handleToggleFollowThread = async (msg) => {
		if (!msg?.id) return;
		const isFollowed = followedThreadIds.has(msg.id);
		try {
			if (isFollowed) {
				await api("DELETE", `${BASE}/followed-threads/${encodeURIComponent(msg.id)}`).catch(() =>
					api("DELETE", `${BASE}/followed-threads`, { threadId: msg.id })
				);
				setFollowedThreads((prev) => prev.filter((t) => (t.threadId || t.id) !== msg.id));
			} else {
				const chName = channels.find((c) => c.id === (msg.channelId || activeChannelId))?.name || "channel";
				const payload = {
					threadId: msg.id,
					channelId: msg.channelId || activeChannelId,
					channelName: chName,
					authorName: msg.author?.displayName || msg.author?.name || "Unknown",
					preview: (msg.text || "(attachment)").slice(0, 120),
				};
				const res = await api("POST", `${BASE}/followed-threads`, payload).catch(() => ({ thread: payload }));
				const item = res?.thread || payload;
				setFollowedThreads((prev) => [item, ...prev.filter((t) => (t.threadId || t.id) !== msg.id)]);
			}
		} catch (e) {
			setError(e.message);
		}
	};

	const handleQuoteMessage = (msg) => {
		if (!msg) return;
		const author = msg.author?.displayName || msg.author?.name || "Someone";
		const quotedLines = String(msg.text || "(attachment)")
			.split("\n")
			.slice(0, 4)
			.map((l) => `> ${l}`)
			.join("\n");
		setQuoteInsert({ id: Date.now(), text: `> **${author}:**\n${quotedLines}\n\n` });
	};

	const handleForwardTo = async (msg, target) => {
		const author = msg.author?.displayName || msg.author?.name || "Someone";
		const fwdText = `↪ **Forwarded from ${author}:**\n> ${String(msg.text || "(attachment)").replace(/\n/g, "\n> ")}`;
		const attachIds = Array.isArray(msg.attachments) ? msg.attachments.map((a) => a.id).filter(Boolean) : [];
		const endpoint = target.kind === "channel"
			? `${BASE}/channels/${target.id}/messages`
			: `${BASE}/dms/${target.id}/messages`;
		await api("POST", endpoint, {
			text: fwdText,
			...(attachIds.length ? { attachments: attachIds } : {}),
		});
	};

	const handleCreateGroupDm = async ({ name, memberIds }) => {
		const res = await api("POST", `${BASE}/groups`, { name, memberIds });
		const group = res?.group || res?.dm || {
			id: `grp-${Date.now()}`,
			isGroup: true,
			name,
			members: memberIds,
			lastMessageAt: Date.now(),
		};
		const normalized = { ...group, isGroup: true };
		setDms((prev) => [normalized, ...prev]);
		selectDm(normalized);
	};

	const handleCreateEvent = async (payload) => {
		const res = await api("POST", `${BASE}/events`, payload);
		const ev = res?.event || { id: `ev-${Date.now()}`, ...payload, createdBy: me?.id, rsvps: [me?.id].filter(Boolean) };
		setEventsList((prev) => [ev, ...prev]);
	};

	const handleDeleteEvent = async (id) => {
		try {
			await api("DELETE", `${BASE}/events/${encodeURIComponent(id)}`);
			setEventsList((prev) => prev.filter((e) => e.id !== id));
		} catch (e) {
			setError(e.message);
		}
	};

	const handleRsvpEvent = async (id) => {
		try {
			const res = await api("POST", `${BASE}/events/${encodeURIComponent(id)}/rsvp`);
			if (res?.event) {
				setEventsList((prev) => prev.map((e) => (e.id === id ? res.event : e)));
			} else {
				setEventsList((prev) =>
					prev.map((e) => {
						if (e.id !== id) return e;
						const rsvps = Array.isArray(e.rsvps) ? e.rsvps : [];
						const has = me?.id && rsvps.includes(me.id);
						const nextRsvps = has ? rsvps.filter((u) => u !== me.id) : [...rsvps, me?.id].filter(Boolean);
						return { ...e, rsvps: nextRsvps, interested: !has, rsvpCount: nextRsvps.length };
					})
				);
			}
		} catch (e) {
			setError(e.message);
		}
	};

	const handleShareArcadeRoom = async (room) => {
		const endpoint = activeGroupDmId
			? `${BASE}/dms/${activeGroupDmId}/messages`
			: activeDmUserId
			? `${BASE}/dms/${activeDmUserId}/messages`
			: activeChannelId
			? `${BASE}/channels/${activeChannelId}/messages`
			: null;
		if (!endpoint) return;
		try {
			await api("POST", endpoint, {
				text: `🎮 **Arcade Lobby Invite!** Join **${room.name}** (${room.game}) — Room Code: \`${room.id}\` (click **Game Lobbies** in the header to join!)`,
			});
		} catch (e) {
			setError(e.message);
		}
	};

	const openFriendsView = () => {
		setViewMode("home");
		setShowFriends(true);
		setActiveChannelId(null);
		setActiveChannel(null);
		setActiveDmUserId(null);
		setActiveDm(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		if (window.innerWidth < 600) setSidebarCollapsed(true);
	};

	const switchToHomeRail = () => {
		setViewMode("home");
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		setActiveChannelId(null);
		setActiveChannel(null);
		if (!activeDmUserId) {
			setShowFriends(true);
		}
	};

	const switchToServerRail = () => {
		setViewMode("server");
		setShowFriends(false);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		const target = lastChannelRef.current || channels[0];
		if (target) selectChannel(target);
	};

	const handleUnfriend = async (userId) => {
		try {
			await api("DELETE", `${BASE}/friends/${encodeURIComponent(userId)}`);
			if (activeDmUserId === userId) {
				setActiveDmUserId(null);
				setActiveDm(null);
			}
			loadData();
		} catch (e) {
			setError(e.message);
		}
	};

	const handleAcceptFriend = async (reqId) => {
		try {
			await api("POST", `${BASE}/friends/requests/${reqId}/accept`);
			loadData();
		} catch (e) {
			setError(e.message);
		}
	};

	const handleDeclineFriend = async (reqId) => {
		try {
			await api("POST", `${BASE}/friends/requests/${reqId}/decline`);
			loadData();
		} catch (e) {
			setError(e.message);
		}
	};

	const handleCancelFriendRequest = async (reqId) => {
		try {
			await api("DELETE", `${BASE}/friends/requests/${reqId}`);
			loadData();
		} catch (e) {
			setError(e.message);
		}
	};

	const handleCreateChannel = async (e) => {
		e.preventDefault();
		const name = newChName.trim();
		if (!name) return;
		try {
			const res = await api("POST", `${BASE}/channels`, {
				name,
				topic: newChTopic.trim(),
				postMode: newChMode,
			});
			setNewChName("");
			setNewChTopic("");
			setNewChMode("all");
			setShowCreateChannel(false);
			if (res?.channel) {
				setChannels((prev) => prev.some((c) => c.id === res.channel.id) ? prev : [...prev, res.channel]);
				selectChannel(res.channel);
			}
		} catch (err) {
			setError(err.message);
		}
	};

	const handleJumpToMessage = (msg) => {
		if (!msg) {
			setShowSearch(false);
			return;
		}
		if (msg.channelId) {
			const ch = channels.find((c) => c.id === msg.channelId);
			if (ch) selectChannel(ch);
		} else if (msg.dmId) {
			const existing = dms.find((d) => d.id === msg.dmId);
			if (existing) selectDm(existing);
		}
		setShowSearch(false);
		setHighlightMsgId(msg.id);
		setTimeout(() => setHighlightMsgId((cur) => (cur === msg.id ? null : cur)), 4000);
	};

	const handleChangeStatusPreset = async (preset) => {
		try {
			const res = await api("PUT", `${BASE}/me/profile`, { statusPreset: preset });
			const updated = res?.user || res;
			setMe((prev) => ({ ...(prev || {}), ...(updated || {}), statusPreset: preset }));
		} catch (e) {
			setError(e.message);
		}
	};

	const openProfilePopover = (user, event) => {
		if (!user) return;
		const rect = event?.currentTarget?.getBoundingClientRect?.();
		const position = rect
			? {
				x: rect.right + 356 > window.innerWidth ? Math.max(12, rect.left - 348) : rect.right + 10,
				y: rect.top,
			}
			: { x: 320, y: 120 };
		// Merge richer user details from me / serverMembers / friends / dms if available
		const fullUser =
			(me && user.id === me.id ? me : null) ||
			serverMembers.find((m) => m.id === user.id) ||
			friends.find((f) => f.id === user.id) ||
			dms.find((d) => d.with?.id === user.id)?.with ||
			user;
		setProfilePopover({ user: { ...user, ...fullUser }, position });
	};

	const isAdmin = me?.role === "owner" || me?.role === "admin";
	const isModerator = isAdmin || me?.role === "moderator" || me?.role === "mod";

	const totalUnreadDms = Object.values(unreadDms).reduce((sum, n) => sum + (Number(n) || 0), 0);
	const pendingInCount = friendRequests.incoming?.length || 0;
	const homeBadge = totalUnreadDms + pendingInCount;

	const totalChannelMentions = Object.values(mentionChannels).reduce((sum, n) => sum + (Number(n) || 0), 0);
	const totalChannelUnread = Object.values(unreadChannels).reduce((sum, n) => sum + (Number(n) || 0), 0);

	const headerTopic = activeChannel?.topic || (activeDm?.isGroup ? `${activeDm.members?.length || 2} members` : activeDm ? (activeDm.with?.status || "") : "");
	const targetLabel = activeChannel
		? `#${activeChannel.name}`
		: activeDm?.isGroup
		? activeDm.name || "Group DM"
		: activeDm
		? `@${activeDm.with?.displayName || activeDm.with?.name || "DM"}`
		: "chat";

	const currentDmKey = activeGroupDmId || (activeDmUserId && me?.id ? [me.id, activeDmUserId].sort().join(":") : null);
	const currentReadReceiptNames = currentDmKey && dmReadReceipts[currentDmKey]
		? Object.entries(dmReadReceipts[currentDmKey])
			.filter(([uid]) => uid !== me?.id)
			.map(([uid, info]) => {
				if (info?.name) return info.name;
				const f = friends.find((u) => u.id === uid) || serverMembers.find((u) => u.id === uid);
				return f?.displayName || f?.name || (activeDm?.with?.id === uid ? (activeDm.with.displayName || activeDm.with.name) : "User");
			})
		: [];

	const typingText = getTypingNames();

	const rawMembers = serverMembers.length > 0 ? serverMembers : friends;
	const membersData = showMembers && viewMode === "server" && activeChannel
		? rawMembers.map((f) => ({ ...f, online: onlineUsers.has(f.id) || !!f.online }))
		: [];

	const showingFriendsMain = viewMode === "home" && showFriends && !activeDmUserId && !activeGroupDmId;

	return (
		<div className="c2-layout">
			{/* Far-left Server / Home Rail (72px, #1e1f22) */}
			<div className="c2-rail">
				<div className={`c2-rail-item${viewMode === "home" ? " active" : ""}${homeBadge > 0 ? " has-unread" : ""}`}>
					<div className="c2-rail-pill" />
					<button
						className="c2-rail-btn"
						onClick={switchToHomeRail}
						title="Direct Messages & Friends"
					>
						<Icon name="chat" size={22} />
						{homeBadge > 0 && (
							<span className="c2-rail-badge">{homeBadge > 99 ? "99+" : homeBadge}</span>
						)}
					</button>
				</div>

				<div className="c2-rail-divider" />

				<div className={`c2-rail-item${viewMode === "server" ? " active" : ""}${totalChannelUnread > 0 ? " has-unread" : ""}`}>
					<div className="c2-rail-pill" />
					<button
						className="c2-rail-btn"
						onClick={switchToServerRail}
						title="MathLab Server"
					>
						ML
						{(totalChannelMentions > 0 || totalChannelUnread > 0) && (
							<span className="c2-rail-badge">
								{totalChannelMentions > 0
									? (totalChannelMentions > 99 ? "99+" : totalChannelMentions)
									: (totalChannelUnread > 99 ? "99+" : totalChannelUnread)}
							</span>
						)}
					</button>
				</div>
			</div>

			{/* Secondary Sidebar (240px, #2b2d31) */}
			<ChatSidebar
				viewMode={viewMode}
				showFriends={showFriends}
				channels={channels}
				dms={dms}
				friends={friends}
				pendingFriendCount={pendingInCount}
				unreadChannels={unreadChannels}
				mentionChannels={mentionChannels}
				unreadDms={unreadDms}
				onlineUsers={onlineUsers}
				activeChannelId={activeChannelId}
				activeDmUserId={activeDmUserId}
				activeGroupDmId={activeGroupDmId}
				isAdmin={isAdmin}
				isModerator={isModerator}
				onSelectChannel={selectChannel}
				onSelectDm={selectDm}
				onCreateChannel={() => setShowCreateChannel((v) => !v)}
				onOpenChannelSettings={(ch) => setChannelSettingsTarget(ch)}
				onOpenNewGroupDm={() => setShowNewGroupDm(true)}
				onOpenProfile={() => { setShowProfile(true); setShowSearch(false); setShowModerate(false); }}
				onOpenFriends={openFriendsView}
				onChangeStatusPreset={handleChangeStatusPreset}
				voiceRooms={voice.voiceRooms}
				activeVoiceRoomId={voice.activeRoomId}
				dmCall={voice.dmCall}
				voiceMuted={voice.muted}
				voiceScreenSharing={voice.screenSharing}
				micDevices={voice.micDevices}
				selectedMicId={voice.selectedMicId}
				noiseSuppression={voice.noiseSuppression}
				pttEnabled={voice.pttEnabled}
				pttActive={voice.pttActive}
				peerVolumes={voice.peerVolumes}
				onSelectMic={voice.selectMic}
				onToggleNoiseSuppression={voice.toggleNoiseSuppression}
				onTogglePtt={voice.togglePtt}
				onSetPeerVolume={voice.setPeerVolume}
				onJoinVoice={voice.joinVoiceRoom}
				onLeaveVoice={() => {
					if (voice.activeRoomId) voice.leaveVoiceRoom();
					else if (voice.dmCall.status !== "idle") voice.endDmCall(true);
				}}
				onToggleVoiceMute={voice.toggleMute}
				onToggleVoiceScreenShare={voice.toggleScreenShare}
				collapsed={sidebarCollapsed}
				me={me}
			/>

			<div className="c2-main" style={{ position: "relative" }}>
				{/* Top Header (#313338) */}
				<div className="c2-header">
					<button
						className="c2-header-btn"
						onClick={() => setSidebarCollapsed((v) => !v)}
						title="Toggle sidebar"
					>
						<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
							<path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"/>
						</svg>
					</button>

					{showingFriendsMain ? (
						<div className="c2-friends-tabs">
							<span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#f2f3f5", marginRight: 6 }}>
								<Icon name="person" size={18} />
								Friends
							</span>
							<span style={{ width: 1, height: 18, background: "#3f4147", marginRight: 4 }} />
							<button
								className={`c2-friends-tab${friendsTab === "online" ? " active" : ""}`}
								onClick={() => setFriendsTab("online")}
							>
								Online
							</button>
							<button
								className={`c2-friends-tab${friendsTab === "all" ? " active" : ""}`}
								onClick={() => setFriendsTab("all")}
							>
								All
							</button>
							<button
								className={`c2-friends-tab${friendsTab === "pending" ? " active" : ""}`}
								onClick={() => setFriendsTab("pending")}
							>
								Pending
								{pendingInCount > 0 && (
									<span className="c2-mention-badge">{pendingInCount}</span>
								)}
							</button>
							<button
								className={`c2-friends-tab add-friend${friendsTab === "add" ? " active" : ""}`}
								onClick={() => setFriendsTab("add")}
							>
								Add Friend
							</button>
						</div>
					) : (
						<>
							{activeChannel && (
								<>
									<span style={{ color: "#80848e", fontSize: 19, fontWeight: 600 }}>
										{activeChannel.locked ? "🔒" : "#"}
									</span>
									<span className="c2-header-title">{activeChannel.name}</span>
									<button
							className={`c2-header-btn c2-header-pill-btn${showArcadeLobby ? " active" : ""}`}
							title="Multiplayer Game Lobbies (Connect 4, Chess, Uno, Skribbl)"
							onClick={() => setShowArcadeLobby(true)}
						>
							<span>🎮 Game Lobbies</span>
						</button>
						<button
							className={`c2-header-btn c2-header-pill-btn${showEvents ? " active" : ""}`}
							title="Community Events & Countdowns"
							onClick={() => {
								setShowEvents(true);
								api("GET", `${BASE}/events`)
									.then((d) => setEventsList(Array.isArray(d) ? d : (d?.events || [])))
									.catch(() => {});
							}}
						>
							<span>📅 Events{eventsList.length > 0 ? ` (${eventsList.length})` : ""}</span>
						</button>
						<div style={{ position: "relative" }}>
							<button
								className={`c2-header-btn c2-header-pill-btn${showFollowedThreads ? " active" : ""}`}
								title="Followed Threads"
								onClick={() => setShowFollowedThreads((v) => !v)}
							>
								<span>🔖 Threads{followedThreads.length > 0 ? ` (${followedThreads.length})` : ""}</span>
							</button>
							{showFollowedThreads && (
								<div className="c2-scheduled-popover" style={{ width: 320 }}>
									<div className="c2-scheduled-head">
										<span>Followed Threads</span>
										<button type="button" onClick={() => setShowFollowedThreads(false)} title="Close">
											<Icon name="close" size={14} />
										</button>
									</div>
									{followedThreads.length === 0 ? (
										<div className="c2-scheduled-empty">No followed threads yet. Click 🔔 on any message to bookmark its thread!</div>
									) : (
										<div className="c2-scheduled-list">
											{followedThreads.map((t) => {
												const tid = t.threadId || t.id;
												return (
													<div key={tid} className="c2-scheduled-item">
														<div style={{ fontSize: 11, color: "#8ab4f8", fontWeight: 600 }}>
															#{t.channelName || "channel"} · {t.authorName || "User"}
														</div>
														<div className="c2-scheduled-text">{t.preview || "Thread"}</div>
														<div className="c2-scheduled-meta">
															<button
																type="button"
																className="c2-btn-primary"
																style={{ padding: "3px 8px", fontSize: 11 }}
																onClick={() => {
																	setShowFollowedThreads(false);
																	const ch = channels.find((c) => c.id === t.channelId);
																	if (ch) selectChannel(ch);
																	setHighlightMsgId(tid);
																	setTimeout(() => setHighlightMsgId((cur) => (cur === tid ? null : cur)), 3500);
																}}
															>
																Jump
															</button>
															<button
																type="button"
																className="c2-mod-btn danger"
																onClick={() => handleToggleFollowThread({ id: tid, channelId: t.channelId })}
															>
																Unfollow
															</button>
														</div>
													</div>
												);
											})}
										</div>
									)}
								</div>
							)}
						</div>
						{isModerator && (
										<button
											type="button"
											className="c2-header-btn"
											title="Channel Settings (Slow mode & Lock)"
											onClick={() => setChannelSettingsTarget(activeChannel)}
											style={{ fontSize: 14, padding: "2px 6px" }}
										>
											⚙
										</button>
									)}
								</>
							)}
							{activeDm && (
								<>
									{activeDm.isGroup ? (
										<span style={{ fontSize: 18 }}>👥</span>
									) : (
										<UserAvatar
											user={activeDm.with}
											online={onlineUsers.has(activeDm.with?.id) || activeDm.with?.online}
											size={24}
										/>
									)}
									<span className="c2-header-title">
										{activeDm.isGroup
											? (activeDm.name || activeDm.title || "Group DM")
											: (activeDm.with?.displayName || activeDm.with?.name || "DM")}
									</span>
								</>
							)}
							{!activeChannel && !activeDm && (
								<span className="c2-header-title">Chat</span>
							)}
							{headerTopic && <span className="c2-header-topic">{headerTopic}</span>}
						</>
					)}

					<div style={{ marginLeft: "auto", display: "flex", gap: 4, alignItems: "center" }}>
						{activeDm?.with && (
							<button
								className={`c2-header-btn c2-dm-call-header-btn${voice.dmCall.peerId === activeDm.with.id && voice.dmCall.status !== "idle" ? " active" : ""}`}
								title="Start Voice Call"
								onClick={() => voice.startDmCall(activeDm.with)}
								disabled={voice.dmCall.status !== "idle"}
							>
								<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
									<path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.46.57 3.58.11.33.03.7-.25 1.01l-2.2 2.2z"/>
								</svg>
								<span>Call</span>
							</button>
						)}
						<button
							className={`c2-header-btn c2-header-pill-btn${showArcadeLobby ? " active" : ""}`}
							title="Multiplayer Game Lobbies (Connect 4, Chess, Uno, Skribbl)"
							onClick={() => setShowArcadeLobby(true)}
						>
							<span>🎮 Game Lobbies</span>
						</button>
						<button
							className={`c2-header-btn c2-header-pill-btn${showEvents ? " active" : ""}`}
							title="Community Events & Countdowns"
							onClick={() => {
								setShowEvents(true);
								api("GET", `${BASE}/events`)
									.then((d) => setEventsList(Array.isArray(d) ? d : (d?.events || [])))
									.catch(() => {});
							}}
						>
							<span>📅 Events{eventsList.length > 0 ? ` (${eventsList.length})` : ""}</span>
						</button>
						<div style={{ position: "relative" }}>
							<button
								className={`c2-header-btn c2-header-pill-btn${showFollowedThreads ? " active" : ""}`}
								title="Followed Threads"
								onClick={() => setShowFollowedThreads((v) => !v)}
							>
								<span>🔖 Threads{followedThreads.length > 0 ? ` (${followedThreads.length})` : ""}</span>
							</button>
							{showFollowedThreads && (
								<div className="c2-scheduled-popover" style={{ width: 320 }}>
									<div className="c2-scheduled-head">
										<span>Followed Threads</span>
										<button type="button" onClick={() => setShowFollowedThreads(false)} title="Close">
											<Icon name="close" size={14} />
										</button>
									</div>
									{followedThreads.length === 0 ? (
										<div className="c2-scheduled-empty">No followed threads yet. Click 🔔 on any message to bookmark its thread!</div>
									) : (
										<div className="c2-scheduled-list">
											{followedThreads.map((t) => {
												const tid = t.threadId || t.id;
												return (
													<div key={tid} className="c2-scheduled-item">
														<div style={{ fontSize: 11, color: "#8ab4f8", fontWeight: 600 }}>
															#{t.channelName || "channel"} · {t.authorName || "User"}
														</div>
														<div className="c2-scheduled-text">{t.preview || "Thread"}</div>
														<div className="c2-scheduled-meta">
															<button
																type="button"
																className="c2-btn-primary"
																style={{ padding: "3px 8px", fontSize: 11 }}
																onClick={() => {
																	setShowFollowedThreads(false);
																	const ch = channels.find((c) => c.id === t.channelId);
																	if (ch) selectChannel(ch);
																	setHighlightMsgId(tid);
																	setTimeout(() => setHighlightMsgId((cur) => (cur === tid ? null : cur)), 3500);
																}}
															>
																Jump
															</button>
															<button
																type="button"
																className="c2-mod-btn danger"
																onClick={() => handleToggleFollowThread({ id: tid, channelId: t.channelId })}
															>
																Unfollow
															</button>
														</div>
													</div>
												);
											})}
										</div>
									)}
								</div>
							)}
						</div>
						{isModerator && (
							<button
								className={`c2-header-btn${showModerate ? " active" : ""}`}
								title="Moderation"
								onClick={() => { setShowModerate((v) => !v); setShowSearch(false); setShowProfile(false); }}
							>
								🛡️
							</button>
						)}
						{(activeChannelId || activeDmUserId) && !showingFriendsMain && (
							<button
								className={`c2-header-btn c2-header-pill-btn${showWhiteboard ? " active" : ""}`}
								title="Toggle Collaborative Whiteboard"
								onClick={() => setShowWhiteboard((v) => !v)}
							>
								<span>Whiteboard</span>
							</button>
						)}
						<div style={{ position: "relative" }}>
							<button
								className={`c2-header-btn c2-header-pill-btn${showScheduled ? " active" : ""}`}
								title="Scheduled Messages & Reminders"
								onClick={() => {
									const next = !showScheduled;
									setShowScheduled(next);
									if (next) {
										api("GET", `${BASE}/scheduled`)
											.then((d) => setScheduledList(Array.isArray(d) ? d : (d?.scheduled || d?.messages || [])))
											.catch(() => {});
									}
								}}
							>
								<span>Scheduled</span>
							</button>
							{showScheduled && (
								<div className="c2-scheduled-popover">
									<div className="c2-scheduled-head">
										<span>Scheduled Messages</span>
										<button type="button" onClick={() => setShowScheduled(false)} title="Close">
											<Icon name="close" size={14} />
										</button>
									</div>
									{scheduledList.length === 0 ? (
										<div className="c2-scheduled-empty">No scheduled messages or reminders.</div>
									) : (
										<div className="c2-scheduled-list">
											{scheduledList.map((item) => (
												<div key={item.id} className="c2-scheduled-item">
													<div className="c2-scheduled-text">{item.text}</div>
													<div className="c2-scheduled-meta">
														<span>
															{item.type === "reminder" ? "Reminder · " : ""}
															{item.sendAt ? new Date(item.sendAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" }) : ""}
														</span>
														<button
															type="button"
															className="c2-mod-btn danger"
															onClick={async () => {
																try {
																	await api("DELETE", `${BASE}/scheduled/${encodeURIComponent(item.id)}`);
																	setScheduledList((prev) => prev.filter((x) => x.id !== item.id));
																} catch (e) { setError(e.message); }
															}}
														>
															Cancel
														</button>
													</div>
												</div>
											))}
										</div>
									)}
								</div>
							)}
						</div>
						<button
							className={`c2-header-btn${showSearch ? " active" : ""}`}
							title="Search"
							onClick={() => { setShowSearch((v) => !v); setShowProfile(false); setShowModerate(false); }}
						>
							<Icon name="search" size={18} />
						</button>
						{viewMode === "server" && activeChannel && (
							<button
								className={`c2-header-btn${showMembers ? " active" : ""}`}
								title={showMembers ? "Hide members" : "Show members"}
								onClick={() => setShowMembers((v) => !v)}
							>
								<Icon name="person" size={18} />
							</button>
						)}
					</div>
				</div>

				{!connected && (
					<div className="c2-banner info">Connecting to chat…</div>
				)}
				{error && (
					<div className="c2-banner error">
						{error}{" "}
						<button style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", textDecoration: "underline" }} onClick={() => setError("")}>
							Dismiss
						</button>
					</div>
				)}

				{voice.voiceError && (
					<div className="c2-banner error">
						{voice.voiceError}{" "}
						<button style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", textDecoration: "underline" }} onClick={voice.clearVoiceError}>
							Dismiss
						</button>
					</div>
				)}
				<DmCallBanner
					dmCall={voice.dmCall}
					muted={voice.muted}
					screenSharing={voice.screenSharing}
					onAccept={voice.acceptDmCall}
					onDecline={voice.declineDmCall}
					onEnd={() => voice.endDmCall(true)}
					onToggleMute={voice.toggleMute}
					onToggleScreenShare={voice.toggleScreenShare}
				/>
				{reminderToast && (
					<div className="c2-banner info" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
						<span><strong>Reminder:</strong> {reminderToast.text}</span>
						<button
							style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", textDecoration: "underline" }}
							onClick={() => setReminderToast(null)}
						>
							Dismiss
						</button>
					</div>
				)}
				<VoiceMediaRenderer
					remoteAudioStreams={voice.remoteAudioStreams}
					remoteScreenStreams={voice.remoteScreenStreams}
					localScreenStream={voice.localScreenStream}
					peerVolumes={voice.peerVolumes}
					onStopScreenShare={voice.toggleScreenShare}
				/>

				{showCreateChannel && isAdmin && (
					<form
						onSubmit={handleCreateChannel}
						style={{ background: "#2b2d31", padding: 14, borderBottom: "1px solid #1f2023", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
					>
						<strong style={{ color: "#f2f3f5", fontSize: 13 }}>New channel:</strong>
						<input
							className="c2-form-input"
							style={{ flex: "1 1 130px", padding: "6px 10px" }}
							placeholder="channel-name"
							value={newChName}
							onChange={(e) => setNewChName(e.target.value)}
							maxLength={50}
							required
						/>
						<input
							className="c2-form-input"
							style={{ flex: "2 1 180px", padding: "6px 10px" }}
							placeholder="Topic (optional)"
							value={newChTopic}
							onChange={(e) => setNewChTopic(e.target.value)}
							maxLength={200}
						/>
						<select
							className="c2-form-input"
							style={{ width: "auto", padding: "6px 10px" }}
							value={newChMode}
							onChange={(e) => setNewChMode(e.target.value)}
						>
							<option value="all">Everyone can post</option>
							<option value="admins">Admins only</option>
						</select>
						<button type="submit" className="c2-btn-primary" style={{ padding: "6px 12px", fontSize: 12 }}>Create</button>
						<button type="button" className="c2-btn-secondary" style={{ padding: "6px 10px", fontSize: 12 }} onClick={() => setShowCreateChannel(false)}>Cancel</button>
					</form>
				)}

				{showSearch && (
					<ChatSearch
						onClose={() => setShowSearch(false)}
						onJumpToMessage={handleJumpToMessage}
						channels={channels}
						currentChannelId={activeChannelId}
					/>
				)}
				{showProfile && (
					<ChatProfile
						me={me}
						readReceiptsEnabled={readReceiptsEnabled}
						onToggleReadReceipts={(val) => setReadReceiptsEnabled(Boolean(val))}
						onClose={() => setShowProfile(false)}
						onSaved={(updated) => {
							setMe((prev) => ({ ...prev, ...updated }));
						}}
					/>
				)}
				{showModerate && (
					<ChatModerate
						myRole={me?.role}
						channels={channels}
						onRolesChanged={loadData}
						onClose={() => setShowModerate(false)}
					/>
				)}

				{!showSearch && !showProfile && !showModerate && showingFriendsMain && (
					<FriendsView
						tab={friendsTab}
						friends={friends}
						friendRequests={friendRequests}
						onlineUsers={onlineUsers}
						me={me}
						onMessageUser={(u) => {
							const existing = dms.find((d) => d.with?.id === u.id);
							selectDm(existing || { id: null, with: u, lastMessageAt: 0, unread: false, unreadCount: 0 });
						}}
						onAccept={handleAcceptFriend}
						onDecline={handleDeclineFriend}
						onCancelRequest={handleCancelFriendRequest}
						onUnfriend={handleUnfriend}
						onRefresh={loadData}
					/>
				)}

				{!showSearch && !showProfile && !showModerate && !showingFriendsMain && (
					<div style={{ flex: 1, display: "flex", overflow: "hidden", flexDirection: "column" }}>
						{showWhiteboard && (activeChannelId || activeDmUserId) && (
							<ChatWhiteboard
								roomId={activeChannelId ? `ch:${activeChannelId}` : `dm:${activeDmUserId}`}
								onClose={() => setShowWhiteboard(false)}
								wsEvents={wsEventsProxy}
							/>
						)}
						<div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
						<div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
							<ChatMessages
								channelId={activeChannelId}
								dmUserId={activeDmUserId}
								groupDmId={activeGroupDmId}
								myId={me?.id}
								myRole={me?.role}
								me={me}
								roles={roles}
								wsEvents={wsEventsProxy}
								highlightMessageId={highlightMsgId}
								followedThreadIds={followedThreadIds}
								readReceiptsEnabled={readReceiptsEnabled}
								readReceiptNames={currentReadReceiptNames}
								onReply={(msg) => { setReplyTo(msg); setEditingMsg(null); }}
								onEdit={(msg) => { setEditingMsg(msg); setReplyTo(null); }}
								onOpenThread={(msg) => setThreadParent(msg)}
								onToggleFollowThread={handleToggleFollowThread}
								onQuote={handleQuoteMessage}
								onForward={(msg) => setForwardMsg(msg)}
								onOpenProfilePopover={openProfilePopover}
							/>

							<div className="c2-typing">
								{typingText && (
									<>
										<span className="c2-typing-dots">
											<span /><span /><span />
										</span>
										{" "}{typingText}
									</>
								)}
							</div>

							<ChatComposer
								channelId={activeChannelId}
								dmUserId={activeDmUserId}
								groupDmId={activeGroupDmId}
								targetLabel={targetLabel}
								postMode={activeChannel?.postMode || "all"}
								slowmodeSeconds={activeChannel?.slowModeSeconds ?? activeChannel?.slowmodeSeconds ?? activeChannel?.slowmode ?? 0}
								locked={Boolean(activeChannel?.locked)}
								myRole={me?.role}
								members={rawMembers}
								roles={roles}
								replyTo={replyTo}
								onReplyCancel={() => setReplyTo(null)}
								editingMsg={editingMsg}
								onEditCancel={() => setEditingMsg(null)}
								quoteInsert={quoteInsert}
								onSent={() => {
									setReplyTo(null);
									setEditingMsg(null);
									if (activeDmUserId && !activeDm?.id) {
										api("GET", `${BASE}/dms`).then((d) => {
											if (d?.dms) {
												setDms(d.dms);
												const created = d.dms.find((x) => x.with?.id === activeDmUserId);
												if (created) setActiveDm(created);
											}
										}).catch(() => {});
									}
								}}
								typingRef={typingRef}
							/>
						</div>

						{threadParent && activeChannelId && (
							<ThreadDrawer
								parentMsg={threadParent}
								channelId={activeChannelId}
								channelName={activeChannel?.name}
								wsEvents={wsEventsProxy}
								isFollowed={followedThreadIds.has(threadParent.id)}
								onToggleFollow={handleToggleFollowThread}
								onClose={() => setThreadParent(null)}
							/>
						)}

						{!threadParent && showMembers && membersData.length > 0 && (
							<ChatMembers
								members={membersData}
								onlineUsers={onlineUsers}
								roles={roles}
								onSelectUser={openProfilePopover}
							/>
						)}
						</div>
					</div>
				)}
			</div>

			{profilePopover && (
				<ProfilePopoverCard
					user={profilePopover.user}
					online={onlineUsers.has(profilePopover.user?.id) || profilePopover.user?.online}
					isSelf={profilePopover.user?.id === me?.id}
					isFriend={friends.some((f) => f.id === profilePopover.user?.id)}
					isBlocked={blockedIds.has(profilePopover.user?.id)}
					isModerator={isModerator}
					isAdmin={isAdmin}
					roles={roles}
					position={profilePopover.position}
					onClose={() => setProfilePopover(null)}
					onAddFriend={async (targetUser) => {
						const res = await api("POST", `${BASE}/friends/request`, { to: targetUser.name || targetUser.id });
						return res?.status === "accepted" ? "Added as friend!" : "Friend request sent.";
					}}
					onAssignRole={async (targetUser, roleId) => {
						const targetId = targetUser?.id || targetUser?.name;
						const data = await api("POST", `${BASE}/roles/${encodeURIComponent(roleId)}/members`, { userId: targetId });
						const updatedUser = data?.user;
						if (updatedUser) {
							setServerMembers((prev) => prev.map((m) => (m.id === updatedUser.id ? { ...m, ...updatedUser } : m)));
							if (me && updatedUser.id === me.id) setMe((prev) => ({ ...prev, ...updatedUser }));
							setProfilePopover((prev) => prev ? { ...prev, user: { ...prev.user, ...updatedUser } } : prev);
						}
					}}
					onRemoveRole={async (targetUser, roleId) => {
						const targetId = targetUser?.id || targetUser?.name;
						const data = await api("DELETE", `${BASE}/roles/${encodeURIComponent(roleId)}/members/${encodeURIComponent(targetId)}`);
						const updatedUser = data?.user;
						if (updatedUser) {
							setServerMembers((prev) => prev.map((m) => (m.id === updatedUser.id ? { ...m, ...updatedUser } : m)));
							if (me && updatedUser.id === me.id) setMe((prev) => ({ ...prev, ...updatedUser }));
							setProfilePopover((prev) => prev ? { ...prev, user: { ...prev.user, ...updatedUser } } : prev);
						}
					}}
					onQuickMessage={async (u, text) => {
						const targetId = u?.id || u?.name;
						await api("POST", `${BASE}/dms/${encodeURIComponent(targetId)}/messages`, { text });
						setProfilePopover(null);
						const existing = dms.find((d) => d.with?.id === u.id);
						selectDm(existing || { id: null, with: u, lastMessageAt: Date.now(), unread: false, unreadCount: 0 });
					}}
					onModAction={async (action, targetUser) => {
						const targetId = targetUser?.id || targetUser?.name;
						if (!targetId) throw new Error("Missing user ID");
						if (action === "mute10m") {
							await api("POST", `${BASE}/mod/users/${encodeURIComponent(targetId)}/mute`, { minutes: 10 });
							return `Muted ${targetUser.displayName || targetUser.name} for 10m.`;
						}
						if (action === "kick") {
							await api("POST", `${BASE}/mod/kick`, { userId: targetId });
							return `Kicked ${targetUser.displayName || targetUser.name}.`;
						}
						if (action === "purge") {
							const res = await api("POST", `${BASE}/mod/purge-user`, { userId: targetId });
							const count = res?.removed ?? res?.purged ?? res?.count;
							return `Purged ${count !== undefined ? `${count} ` : ""}message(s).`;
						}
					}}
					onToggleBlock={async (u, currentlyBlocked) => {
						if (!u?.id) return;
						try {
							if (currentlyBlocked) {
								await api("DELETE", `${BASE}/blocks/${encodeURIComponent(u.id)}`);
								setBlockedIds((prev) => {
									const next = new Set(prev);
									next.delete(u.id);
									return next;
								});
							} else {
								await api("POST", `${BASE}/blocks/${encodeURIComponent(u.id)}`);
								setBlockedIds((prev) => new Set([...prev, u.id]));
							}
						} catch (e) {
							setError(e.message);
						}
					}}
					onEditProfile={() => {
						setProfilePopover(null);
						setShowProfile(true);
						setShowSearch(false);
						setShowModerate(false);
					}}
					onMessage={(u) => {
						setProfilePopover(null);
						const existing = dms.find((d) => d.with?.id === u.id);
						selectDm(existing || { id: null, with: u, lastMessageAt: 0, unread: false, unreadCount: 0 });
					}}
					onCall={(u) => {
						setProfilePopover(null);
						const existing = dms.find((d) => d.with?.id === u.id);
						selectDm(existing || { id: null, with: u, lastMessageAt: 0, unread: false, unreadCount: 0 });
						voice.startDmCall(u);
					}}
				/>
			)}

			{channelSettingsTarget && (
				<ChannelSettingsModal
					channel={channelSettingsTarget}
					onSave={handleSaveChannelSettings}
					onClose={() => setChannelSettingsTarget(null)}
				/>
			)}

			{forwardMsg && (
				<ForwardModal
					msg={forwardMsg}
					channels={channels}
					dms={dms}
					friends={friends}
					onForwardTo={handleForwardTo}
					onClose={() => setForwardMsg(null)}
				/>
			)}

			{showNewGroupDm && (
				<NewGroupDmModal
					friends={friends}
					onCreate={handleCreateGroupDm}
					onClose={() => setShowNewGroupDm(false)}
				/>
			)}

			{showEvents && (
				<EventsModal
					events={eventsList}
					myId={me?.id}
					isModerator={isModerator}
					onCreate={handleCreateEvent}
					onDelete={handleDeleteEvent}
					onRsvp={handleRsvpEvent}
					onClose={() => setShowEvents(false)}
				/>
			)}

			{showArcadeLobby && (
				<ChatArcadeLobby
					me={me}
					activeTargetLabel={targetLabel}
					wsEvents={wsEventsProxy}
					onShareRoom={handleShareArcadeRoom}
					onClose={() => setShowArcadeLobby(false)}
				/>
			)}
		</div>
	);
}
