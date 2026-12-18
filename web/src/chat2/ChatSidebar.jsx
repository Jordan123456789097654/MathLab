import { useState, useMemo } from "react";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

function fileUrl(id) { return `${BASE}/files/${id}`; }

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

export default function ChatSidebar({
	viewMode = "server",
	showFriends = false,
	channels,
	dms,
	friends,
	pendingFriendCount = 0,
	unreadChannels,
	mentionChannels,
	unreadDms,
	onlineUsers,
	activeChannelId,
	activeDmUserId,
	isAdmin = false,
	onSelectChannel,
	onSelectDm,
	onCreateChannel,
	onOpenProfile,
	onOpenFriends,
	collapsed,
	me,
}) {
	const [dmFilter, setDmFilter] = useState("");

	// Merge active DM threads and friends so newly-added friends with 0 messages appear immediately
	const mergedDms = useMemo(() => {
		const byUserId = new Map();
		for (const dm of dms || []) {
			if (!dm.with?.id) continue;
			byUserId.set(dm.with.id, {
				id: dm.id,
				with: dm.with,
				lastMessageAt: dm.lastMessageAt || 0,
				lastMessageText: dm.lastMessage?.text || "",
				unread: dm.unread,
				unreadCount: dm.unreadCount,
			});
		}
		for (const f of friends || []) {
			if (!f?.id) continue;
			if (!byUserId.has(f.id)) {
				byUserId.set(f.id, {
					id: null,
					with: f,
					lastMessageAt: 0,
					lastMessageText: "",
					unread: false,
					unreadCount: 0,
				});
			} else {
				const cur = byUserId.get(f.id);
				cur.with = { ...f, ...cur.with };
			}
		}
		const list = [...byUserId.values()];
		list.sort((a, b) => {
			if (b.lastMessageAt !== a.lastMessageAt) return b.lastMessageAt - a.lastMessageAt;
			const nameA = (a.with?.displayName || a.with?.name || "").toLowerCase();
			const nameB = (b.with?.displayName || b.with?.name || "").toLowerCase();
			return nameA.localeCompare(nameB);
		});
		const q = dmFilter.trim().toLowerCase();
		if (!q) return list;
		return list.filter((item) => {
			const dn = (item.with?.displayName || "").toLowerCase();
			const un = (item.with?.name || "").toLowerCase();
			return dn.includes(q) || un.includes(q);
		});
	}, [dms, friends, dmFilter]);

	return (
		<div className={`c2-sidebar${collapsed ? " c2-sidebar-hidden" : ""}`}>
			{viewMode === "home" ? (
				<>
					{/* Home / DMs top search filter */}
					<div className="c2-dm-search-wrap">
						<input
							className="c2-dm-search-input"
							placeholder="Find or start a conversation"
							value={dmFilter}
							onChange={(e) => setDmFilter(e.target.value)}
						/>
					</div>

					<div className="c2-sidebar-scroll">
						{/* Friends nav row */}
						<div
							className={`c2-friends-nav${showFriends && !activeDmUserId ? " active" : ""}`}
							onClick={onOpenFriends}
						>
							<Icon name="person" size={18} />
							<span className="c2-dm-name" style={{ fontWeight: 600 }}>Friends</span>
							{pendingFriendCount > 0 && (
								<span className="c2-mention-badge">{pendingFriendCount}</span>
							)}
						</div>

						{/* Direct Messages section */}
						<div className="c2-section-label">
							<span>Direct Messages</span>
							<button
								style={{ background: "none", border: "none", cursor: "pointer", color: "#949ba4", padding: "2px 4px", fontSize: 16, lineHeight: 1 }}
								onClick={onOpenFriends}
								title="Add Friend / Start DM"
							>
								+
							</button>
						</div>

						{mergedDms.length === 0 && (
							<div style={{ padding: "8px 16px", fontSize: 12, color: "#949ba4" }}>
								{dmFilter.trim() ? "No matching friends or DMs." : "No friends yet. Click Friends above to add someone!"}
							</div>
						)}

						{mergedDms.map((dm) => {
							const user = dm.with;
							const isOnline = onlineUsers?.has(user?.id) || user?.online;
							const tracked = unreadDms && Object.prototype.hasOwnProperty.call(unreadDms, user?.id) ? unreadDms[user?.id] : null;
							const unread = tracked !== null ? Number(tracked) : (typeof dm.unreadCount === "number" ? dm.unreadCount : (dm.unread ? 1 : 0));
							const isActive = user?.id === activeDmUserId;
							const initials = (user?.displayName || user?.name || "?")[0]?.toUpperCase() || "?";
							const color = colorFor(user?.name || "?");
							const subText = dm.lastMessageText || user?.status || (isOnline ? "Online" : "Offline");

							return (
								<div
									key={user?.id || dm.id}
									className={`c2-dm-item${isActive ? " active" : ""}${unread > 0 ? " unread" : ""}`}
									onClick={() => onSelectDm(dm)}
								>
									<div className="c2-dm-avatar-wrap">
										<div className="c2-dm-avatar">
											{user?.avatarFileId
												? <img src={fileUrl(user.avatarFileId)} alt="" />
												: <span style={{ color }}>{initials}</span>
											}
										</div>
										<div className={`c2-dm-status-dot${isOnline ? "" : " offline"}`} />
									</div>
									<div style={{ flex: 1, minWidth: 0 }}>
										<div className="c2-dm-name">{user?.displayName || user?.name || "Unknown"}</div>
										<div className="c2-dm-sub">{subText}</div>
									</div>
									{unread > 0 && <span className="c2-unread-badge">{unread}</span>}
								</div>
							);
						})}
					</div>
				</>
			) : (
				<>
					{/* Server Header */}
					<div className="c2-sidebar-header">
						<span>MathLab</span>
						{isAdmin && onCreateChannel && (
							<button
								className="c2-header-btn"
								onClick={onCreateChannel}
								title="Create channel"
								style={{ fontSize: 18, lineHeight: 1, padding: "2px 6px" }}
							>
								+
							</button>
						)}
					</div>

					<div className="c2-sidebar-scroll">
						<div className="c2-section-label">
							<span>Text Channels</span>
							{isAdmin && onCreateChannel && (
								<button
									style={{ background: "none", border: "none", cursor: "pointer", color: "#949ba4", padding: "2px 4px", fontSize: 15, lineHeight: 1 }}
									onClick={onCreateChannel}
									title="Create channel"
								>
									+
								</button>
							)}
						</div>
						{(channels || []).map((ch) => {
							const unread = unreadChannels?.[ch.id] || 0;
							const mentions = mentionChannels?.[ch.id] || 0;
							const isActive = ch.id === activeChannelId;
							return (
								<div
									key={ch.id}
									className={`c2-channel-item${isActive ? " active" : ""}${unread > 0 ? " unread" : ""}`}
									onClick={() => onSelectChannel(ch)}
								>
									{unread > 0 && !isActive && <span className="c2-channel-unread-dot" />}
									<span style={{ color: "#80848e", fontSize: 17, fontWeight: 500, lineHeight: 1 }}>#</span>
									<span className="c2-channel-name">{ch.name}</span>
									{mentions > 0 && <span className="c2-mention-badge">{mentions}</span>}
									{unread > 0 && mentions === 0 && <span className="c2-unread-badge">{unread}</span>}
								</div>
							);
						})}
					</div>
				</>
			)}

			{/* Bottom User Dock (#232428) */}
			{me && (
				<div className="c2-sidebar-me" onClick={onOpenProfile} title="User Settings & Profile">
					<div className="c2-sidebar-me-avatar-wrap">
						<div className="c2-sidebar-me-avatar">
							{me.avatarFileId
								? <img src={fileUrl(me.avatarFileId)} alt="" />
								: <span style={{ color: colorFor(me.name || "?") }}>
										{(me.displayName || me.name || "?")[0]?.toUpperCase()}
									</span>
							}
						</div>
						<div className="c2-sidebar-me-dot" />
					</div>
					<div style={{ flex: 1, minWidth: 0 }}>
						<div className="c2-sidebar-me-name">{me.displayName || me.name}</div>
						<div className="c2-sidebar-me-status">{me.status || "Online"}</div>
					</div>
					<Icon name="settings" size={16} />
				</div>
			)}
		</div>
	);
}
