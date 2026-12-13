import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

function fileUrl(id) { return `${BASE}/files/${id}`; }

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function Avatar({ user, size = 24 }) {
	const initials = (user?.displayName || user?.name || "?")[0]?.toUpperCase() || "?";
	const color = colorFor(user?.name || "?");
	const online = user?.online;
	const statusClass = online ? "online" : "offline";

	return (
		<div className="c2-dm-avatar" style={{ width: size, height: size, fontSize: size * 0.5 }}>
			{user?.avatarFileId
				? <img src={fileUrl(user.avatarFileId)} alt="" />
				: <span style={{ color }}>{initials}</span>
			}
		</div>
	);
}

export default function ChatSidebar({
	channels,
	dms,
	friends,
	unreadChannels,   // { [channelId]: count }
	mentionChannels,  // { [channelId]: count }
	unreadDms,        // { [userId]: count }
	onlineUsers,      // Set of userId strings
	activeChannelId,
	activeDmUserId,
	onSelectChannel,
	onSelectDm,
	onOpenProfile,
	onOpenSearch,
	onOpenFriends,
	collapsed,
	onToggle,
	me,
}) {
	return (
		<div className={`c2-sidebar${collapsed ? " c2-sidebar-hidden" : ""}`}>
			{/* Top header */}
			<div className="c2-sidebar-header">
				<span>MathLab Chat</span>
				<div style={{ display: "flex", gap: 4 }}>
					<button className="c2-header-btn" title="Search" onClick={onOpenSearch}>
						<Icon name="search" size={16} />
					</button>
				</div>
			</div>

			<div className="c2-sidebar-scroll">
				{/* Channels */}
				<div className="c2-section-label">
					<span>Channels</span>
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
							<span style={{ color: "#8e9297", fontSize: 15, lineHeight: 1 }}>#</span>
							<span className="c2-channel-name">{ch.name}</span>
							{mentions > 0 && <span className="c2-mention-badge">{mentions}</span>}
							{unread > 0 && mentions === 0 && <span className="c2-unread-badge">{unread}</span>}
						</div>
					);
				})}

				{/* Direct messages */}
				<div className="c2-section-label" style={{ marginTop: 8 }}>
					<span>Direct Messages</span>
					<button
						style={{ background: "none", border: "none", cursor: "pointer", color: "#8e9297", padding: "2px 4px" }}
						onClick={onOpenFriends}
						title="Friends"
					>
						+
					</button>
				</div>
				{(dms || []).map((dm) => {
					const user = dm.with;
					const isOnline = onlineUsers?.has(user?.id) || user?.online;
					const unread = unreadDms?.[user?.id] || dm.unread || 0;
					const isActive = user?.id === activeDmUserId;
					const initials = (user?.displayName || user?.name || "?")[0]?.toUpperCase() || "?";
					const color = colorFor(user?.name || "?");

					return (
						<div
							key={dm.id}
							className={`c2-dm-item${isActive ? " active" : ""}${unread > 0 ? " unread" : ""}`}
							onClick={() => onSelectDm(dm)}
						>
							<div className="c2-dm-avatar">
								{user?.avatarFileId
									? <img src={fileUrl(user.avatarFileId)} alt="" />
									: <span style={{ color }}>{initials}</span>
								}
							</div>
							<div className={`c2-online-dot${isOnline ? "" : " offline"}`} />
							<span className="c2-dm-name">{user?.displayName || user?.name || "Unknown"}</span>
							{unread > 0 && <span className="c2-unread-badge">{unread}</span>}
						</div>
					);
				})}

				{/* Online users */}
				{onlineUsers && onlineUsers.size > 0 && (
					<>
						<div className="c2-section-label" style={{ marginTop: 8 }}>
							<span>Online — {onlineUsers.size}</span>
						</div>
						{/* Online user list is shown in ChatMembers panel */}
					</>
				)}
			</div>

			{/* Me footer */}
			{me && (
				<div className="c2-sidebar-me" onClick={onOpenProfile} title="Edit profile">
					<div className="c2-sidebar-me-avatar">
						{me.avatarFileId
							? <img src={fileUrl(me.avatarFileId)} alt="" />
							: <span style={{ color: colorFor(me.name || "?") }}>
									{(me.displayName || me.name || "?")[0]?.toUpperCase()}
								</span>
						}
					</div>
					<div style={{ flex: 1, minWidth: 0 }}>
						<div className="c2-sidebar-me-name">{me.displayName || me.name}</div>
						{me.status && <div className="c2-sidebar-me-status">{me.status}</div>}
					</div>
					<Icon name="settings" size={16} />
				</div>
			)}
		</div>
	);
}
