const BASE = "/api/v2/chat";

function fileUrl(id) { return `${BASE}/files/${id}`; }

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function statusClass(user, onlineSet) {
	if (onlineSet) return onlineSet.has(user.id) ? "online" : "offline";
	return user.online ? "online" : "offline";
}

export default function ChatMembers({ members, onlineUsers, title, onSelectUser }) {
	if (!members || members.length === 0) return null;

	const online = members.filter((m) => onlineUsers ? onlineUsers.has(m.id) : m.online);
	const offline = members.filter((m) => !(onlineUsers ? onlineUsers.has(m.id) : m.online));

	function MemberRow({ user }) {
		const sc = statusClass(user, onlineUsers);
		const initials = (user.displayName || user.name || "?")[0]?.toUpperCase() || "?";
		const color = colorFor(user.name || "?");
		return (
			<div
				className="c2-member-item"
				key={user.id}
				onClick={() => onSelectUser?.(user)}
				title={`Message ${user.displayName || user.name}`}
			>
				<div className="c2-member-avatar" style={{ position: "relative" }}>
					{user.avatarFileId
						? <img src={fileUrl(user.avatarFileId)} alt="" />
						: <span style={{ color }}>{initials}</span>
					}
					<div className={`c2-member-status-dot ${sc}`} />
				</div>
				<span className="c2-member-name">{user.displayName || user.name}</span>
				{user.role && user.role !== "member" && (
					<span style={{
						fontSize: 10,
						borderRadius: 3,
						padding: "1px 4px",
						textTransform: "uppercase",
						fontWeight: 700,
						color: user.role === "owner" ? "#faa61a" : user.role === "admin" ? "#ed4245" : "#3ba55d",
						background: user.role === "owner" ? "#faa61a22" : user.role === "admin" ? "#ed424522" : "#3ba55d22",
					}}>
						{user.role}
					</span>
				)}
			</div>
		);
	}

	return (
		<div className="c2-members">
			{title && <div className="c2-members-section">{title}</div>}
			{online.length > 0 && (
				<>
					<div className="c2-members-section">Online — {online.length}</div>
					{online.map((u) => <MemberRow key={u.id} user={u} />)}
				</>
			)}
			{offline.length > 0 && (
				<>
					<div className="c2-members-section">Offline — {offline.length}</div>
					{offline.map((u) => <MemberRow key={u.id} user={u} />)}
				</>
			)}
		</div>
	);
}
