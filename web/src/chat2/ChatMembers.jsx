import { useState } from "react";
import { getFlairMeta } from "./ChatProfile.jsx";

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

function RoleIcon({ icon, color, badge = false, size = 16 }) {
	if (!icon) return null;
	const isImg = /^(https?:\/\/|\/api\/|data:image\/)/i.test(icon);
	if (badge) {
		const bg = color ? `${color}28` : "rgba(88, 101, 242, 0.22)";
		return (
			<span className="c2-role-icon-badge" style={{ background: bg, color: color || "#dbdee1" }}>
				{isImg ? <img src={icon} alt="" style={{ width: 13, height: 13, objectFit: "cover", borderRadius: 2 }} /> : icon}
			</span>
		);
	}
	if (isImg) {
		return <img className="c2-role-icon-inline" src={icon} alt="" style={{ width: size, height: size }} />;
	}
	return (
		<span className="c2-role-icon-inline" style={{ fontSize: Math.max(12, size - 2), lineHeight: 1 }} title="">
			{icon}
		</span>
	);
}

export default function ChatMembers({ members, onlineUsers, roles = [], title, onSelectUser }) {
	if (!members || members.length === 0) return null;

	const isOnline = (m) => (onlineUsers ? onlineUsers.has(m.id) : !!m.online);
	const hoistedRoles = Array.isArray(roles)
		? [...roles]
			.filter((r) => r && r.hoist)
			.sort((a, b) => (Number(b.position) || 0) - (Number(a.position) || 0))
		: [];

	const roleById = new Map((Array.isArray(roles) ? roles : []).map((r) => [r.id, r]));

	const getUserRoles = (user) => {
		const rawCustom = Array.isArray(user.customRoles) ? user.customRoles : [];
		const ids = [
			...rawCustom.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean),
			...(Array.isArray(user.roles) ? user.roles.map((r) => (typeof r === "string" ? r : r?.id)).filter(Boolean) : []),
			...(Array.isArray(user.roleIds) ? user.roleIds : []),
		];
		const unique = [...new Set(ids)];
		return unique.map((id) => roleById.get(id) || rawCustom.find((r) => r?.id === id)).filter(Boolean);
	};

	const assignedUserIds = new Set();
	const hoistedGroups = [];
	for (const role of hoistedRoles) {
		const groupMembers = members.filter((m) => {
			if (assignedUserIds.has(m.id)) return false;
			const uRoles = getUserRoles(m);
			return uRoles.some((ur) => ur.id === role.id) || m.customRoleId === role.id;
		});
		if (groupMembers.length > 0) {
			for (const gm of groupMembers) assignedUserIds.add(gm.id);
			hoistedGroups.push({ role, members: groupMembers });
		}
	}

	const ungrouped = members.filter((m) => !assignedUserIds.has(m.id));
	const online = ungrouped.filter(isOnline);
	const offline = ungrouped.filter((m) => !isOnline(m));

	function MemberRow({ user }) {
		const [imgFailed, setImgFailed] = useState(false);
		const sc = statusClass(user, onlineUsers);
		const initials = (user.displayName || user.name || "?")[0]?.toUpperCase() || "?";
		const color = colorFor(user.name || "?");
		const uRoles = getUserRoles(user);
		const topCustomRole = [...uRoles].sort((a, b) => (Number(b.position) || 0) - (Number(a.position) || 0))[0];
		const roleIcon = topCustomRole?.icon || uRoles.find((r) => r.icon)?.icon || "";
		const flair = getFlairMeta(user);
		return (
			<div
				className="c2-member-item"
				key={user.id}
				onClick={(e) => onSelectUser?.(user, e)}
				title={`View ${user.displayName || user.name}'s profile`}
			>
				<div className={`c2-member-avatar ${flair.frameClass}`} style={{ position: "relative" }}>
					{user.avatarFileId && !imgFailed
						? <img src={fileUrl(user.avatarFileId)} alt="" onError={() => setImgFailed(true)} />
						: <span className="c2-avatar-initial" style={{ backgroundColor: `color-mix(in srgb, ${color} 45%, #202733)` }}>{initials}</span>
					}
					<div className={`c2-member-status-dot ${sc}`} />
				</div>
				<div className="c2-member-meta">
					<div className="c2-member-name-row">
						<span
							className={`c2-member-name ${flair.nameplateClass}`}
							style={topCustomRole?.color && !flair.nameplateClass ? { color: topCustomRole.color } : undefined}
						>
							{user.displayName || user.name}
						</span>
						{flair.badge && (
							<span
								className="c2-flair-badge-mini"
								title={flair.badge.name}
								style={{ color: flair.badge.color || "#dbdee1" }}
							>
								{flair.badge.icon}
							</span>
						)}
						{roleIcon && <RoleIcon icon={roleIcon} size={15} />}
						{topCustomRole && !roleIcon && (
							<span
								className="c2-member-custom-role"
								style={{
									color: topCustomRole.color || "#dcddde",
									background: `${topCustomRole.color || "#5865f2"}22`,
								}}
							>
								{topCustomRole.name}
							</span>
						)}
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
					{user.status && (
						<div className="c2-member-substatus">{user.status}</div>
					)}
				</div>
			</div>
		);
	}

	return (
		<div className="c2-members">
			{title && <div className="c2-members-section">{title}</div>}
			{hoistedGroups.map(({ role, members: groupMembers }) => (
				<div key={role.id}>
					<div
						className="c2-members-section c2-members-section-role"
						style={role.color ? { color: role.color } : undefined}
					>
						{role.icon && <RoleIcon icon={role.icon} color={role.color} badge />}
						<span>{role.name} — {groupMembers.length}</span>
					</div>
					{groupMembers.map((u) => <MemberRow key={u.id} user={u} />)}
				</div>
			))}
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
