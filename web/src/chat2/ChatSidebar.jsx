import { useState, useMemo, useRef, useEffect } from "react";
import { Icon } from "../components/Icons.jsx";
import { VOICE_ROOMS, VoiceConnectedBar } from "./ChatVoice.jsx";
import { STATUS_PRESETS, statusColorOf } from "./ChatProfile.jsx";

const BASE = "/api/v2/chat";

function fileUrl(id) { return `${BASE}/files/${id}`; }

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function SafeAvatar({ fileId, initials, color }) {
	const [failed, setFailed] = useState(false);
	if (fileId && !failed) {
		return <img src={fileUrl(fileId)} alt="" onError={() => setFailed(true)} />;
	}
	return <span style={{ color }}>{initials}</span>;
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
	activeGroupDmId,
	isAdmin = false,
	isModerator = false,
	onSelectChannel,
	onSelectDm,
	onCreateChannel,
	onOpenChannelSettings,
	onOpenNewGroupDm,
	onOpenProfile,
	onOpenFriends,
	onChangeStatusPreset,
	voiceRooms,
	activeVoiceRoomId,
	dmCall,
	voiceMuted,
	voiceScreenSharing,
	micDevices,
	selectedMicId,
	noiseSuppression,
	pttEnabled,
	pttActive,
	peerVolumes,
	onSelectMic,
	onToggleNoiseSuppression,
	onTogglePtt,
	onSetPeerVolume,
	onJoinVoice,
	onLeaveVoice,
	onToggleVoiceMute,
	onToggleVoiceScreenShare,
	collapsed,
	me,
}) {
	const [dmFilter, setDmFilter] = useState("");
	const [channelFilter, setChannelFilter] = useState("");
	const [showStatusMenu, setShowStatusMenu] = useState(false);
	const statusMenuRef = useRef(null);

	useEffect(() => {
		if (!showStatusMenu) return;
		const onDocClick = (e) => {
			if (statusMenuRef.current && !statusMenuRef.current.contains(e.target)) {
				setShowStatusMenu(false);
			}
		};
		document.addEventListener("mousedown", onDocClick);
		return () => document.removeEventListener("mousedown", onDocClick);
	}, [showStatusMenu]);

	// Merge active DM threads, Group DMs, and friends so newly-added friends with 0 messages appear immediately
	const mergedDms = useMemo(() => {
		const byUserId = new Map();
		const groups = [];
		for (const dm of dms || []) {
			if (dm.isGroup || dm.type === "group" || Array.isArray(dm.members)) {
				groups.push({
					id: dm.id,
					isGroup: true,
					name: dm.name || dm.title || "Group DM",
					members: dm.members || [],
					lastMessageAt: dm.lastMessageAt || dm.createdAt || 0,
					lastMessageText: dm.lastMessage?.text || "",
					unread: dm.unread,
					unreadCount: dm.unreadCount,
				});
				continue;
			}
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
		const list = [...groups, ...byUserId.values()];
		list.sort((a, b) => {
			if (b.lastMessageAt !== a.lastMessageAt) return b.lastMessageAt - a.lastMessageAt;
			const nameA = (a.isGroup ? a.name : (a.with?.displayName || a.with?.name || "")).toLowerCase();
			const nameB = (b.isGroup ? b.name : (b.with?.displayName || b.with?.name || "")).toLowerCase();
			return nameA.localeCompare(nameB);
		});
		const q = dmFilter.trim().toLowerCase();
		if (!q) return list;
		return list.filter((item) => {
			if (item.isGroup) return (item.name || "").toLowerCase().includes(q);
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
							<div style={{ display: "flex", alignItems: "center", gap: 4 }}>
								{onOpenNewGroupDm && (
									<button
										type="button"
										style={{ background: "none", border: "none", cursor: "pointer", color: "#949ba4", padding: "2px 4px", fontSize: 11, fontWeight: 600 }}
										onClick={onOpenNewGroupDm}
										title="New Group DM"
									>
										+ Group
									</button>
								)}
								<button
									style={{ background: "none", border: "none", cursor: "pointer", color: "#949ba4", padding: "2px 4px", fontSize: 16, lineHeight: 1 }}
									onClick={onOpenFriends}
									title="Add Friend / Start DM"
								>
									+
								</button>
							</div>
						</div>

						{mergedDms.length === 0 && (
							<div style={{ padding: "8px 16px", fontSize: 12, color: "#949ba4" }}>
								{dmFilter.trim() ? "No matching friends or DMs." : "No friends yet. Click Friends above to add someone!"}
							</div>
						)}

						{mergedDms.map((dm) => {
							if (dm.isGroup) {
								const isActive = dm.id === activeGroupDmId;
								const unread = typeof dm.unreadCount === "number" ? dm.unreadCount : (dm.unread ? 1 : 0);
								const subText = dm.lastMessageText || `${dm.members?.length || 2} members`;
								return (
									<div
										key={`grp-${dm.id}`}
										className={`c2-dm-item${isActive ? " active" : ""}${unread > 0 ? " unread" : ""}`}
										onClick={() => onSelectDm(dm)}
									>
										<div className="c2-dm-avatar-wrap">
											<div className="c2-dm-avatar" style={{ background: "#5865f228", color: "#c9cdfb", fontSize: 15 }}>
												👥
											</div>
										</div>
										<div style={{ flex: 1, minWidth: 0 }}>
											<div className="c2-dm-name">{dm.name}</div>
											<div className="c2-dm-sub">{subText}</div>
										</div>
										{unread > 0 && <span className="c2-unread-badge">{unread}</span>}
									</div>
								);
							}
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
											<SafeAvatar fileId={user?.avatarFileId} initials={initials} color={color} />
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
					<div className="c2-channel-filter">
						<input className="c2-dm-search-input" aria-label="Filter text channels" placeholder="Find a channel" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} />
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
						{(channels || []).filter((ch) => String(ch.name || "").toLowerCase().includes(channelFilter.trim().toLowerCase())).map((ch) => {
							const unread = unreadChannels?.[ch.id] || 0;
							const mentions = mentionChannels?.[ch.id] || 0;
							const isActive = ch.id === activeChannelId;
							const slowSec = ch.slowModeSeconds ?? ch.slowmodeSeconds ?? ch.slowmode ?? 0;
							return (
								<div
									key={ch.id}
									className={`c2-channel-item${isActive ? " active" : ""}${unread > 0 ? " unread" : ""}`}
									onClick={() => onSelectChannel(ch)}
								>
									{unread > 0 && !isActive && <span className="c2-channel-unread-dot" />}
									<span style={{ color: "#80848e", fontSize: 17, fontWeight: 500, lineHeight: 1 }}>
										{ch.locked ? "🔒" : "#"}
									</span>
									<span className="c2-channel-name">{ch.name}</span>
									{slowSec > 0 && (
										<span className="c2-channel-slow-tag" title={`Slow mode: ${slowSec}s`}>
											⏱{slowSec}s
										</span>
									)}
									{isModerator && onOpenChannelSettings && (
										<button
											type="button"
											className="c2-channel-gear-btn"
											title="Channel Settings"
											onClick={(e) => {
												e.stopPropagation();
												onOpenChannelSettings(ch, e);
											}}
										>
											⚙
										</button>
									)}
									{mentions > 0 && <span className="c2-mention-badge">{mentions}</span>}
									{unread > 0 && mentions === 0 && <span className="c2-unread-badge">{unread}</span>}
								</div>
							);
						})}

						{/* Voice Channels */}
						<div className="c2-section-label" style={{ marginTop: 14 }}>
							<span>Voice Channels</span>
						</div>
						{VOICE_ROOMS.map((room) => {
							const participants = voiceRooms?.[room.id] || [];
							const isJoined = activeVoiceRoomId === room.id;
							return (
								<div key={room.id} className="c2-voice-room-group">
									<div
										className={`c2-channel-item c2-voice-room${isJoined ? " active" : ""}`}
										onClick={() => onJoinVoice?.(room.id)}
										title={isJoined ? `Connected to ${room.name}` : `Join ${room.name}`}
									>
										<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style={{ color: isJoined ? "#23a55a" : "#80848e", flexShrink: 0 }}>
											<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>
										</svg>
										<span className="c2-channel-name">{room.name}</span>
										{participants.length > 0 && (
											<span className="c2-voice-count">{participants.length}</span>
										)}
									</div>
									{participants.length > 0 && (
										<div className="c2-voice-participants">
											{participants.map((p) => {
												const pname = p.displayName || p.name || p.userId;
												const isMe = me?.id && p.userId === me.id;
												const vol = peerVolumes?.[p.userId] ?? 100;
												return (
													<div key={p.userId} className="c2-voice-participant-wrap">
														<div className="c2-voice-participant">
															<div className="c2-voice-participant-avatar">
																<SafeAvatar
																	fileId={p.avatarFileId}
																	initials={(pname[0] || "?").toUpperCase()}
																	color={colorFor(p.name || pname)}
																/>
															</div>
															<span className="c2-voice-participant-name">{pname}</span>
															{p.screenSharing && <span className="c2-voice-live-pill">LIVE</span>}
															{p.muted && (
																<span className="c2-voice-muted-icon" title="Muted">
																	<Icon name="mute" size={12} />
																</span>
															)}
														</div>
														{!isMe && isJoined && (
															<div className="c2-voice-peer-vol" title={`Volume: ${vol}%`}>
																<input
																	type="range"
																	min={0}
																	max={200}
																	step={5}
																	value={vol}
																	onChange={(e) => onSetPeerVolume?.(p.userId, e.target.value)}
																/>
																<span>{vol}%</span>
															</div>
														)}
													</div>
												);
											})}
										</div>
									)}
								</div>
							);
						})}
					</div>
				</>
			)}

			{/* Voice Connected Bar */}
			<VoiceConnectedBar
				activeRoomId={activeVoiceRoomId}
				dmCall={dmCall}
				muted={voiceMuted}
				screenSharing={voiceScreenSharing}
				micDevices={micDevices}
				selectedMicId={selectedMicId}
				noiseSuppression={noiseSuppression}
				pttEnabled={pttEnabled}
				pttActive={pttActive}
				onSelectMic={onSelectMic}
				onToggleNoiseSuppression={onToggleNoiseSuppression}
				onTogglePtt={onTogglePtt}
				onToggleMute={onToggleVoiceMute}
				onToggleScreenShare={onToggleVoiceScreenShare}
				onDisconnect={onLeaveVoice}
			/>

			{/* Bottom User Dock (#232428) */}
			{me && (
				<div className="c2-sidebar-me-wrap" ref={statusMenuRef}>
					{showStatusMenu && (
						<div className="c2-status-popover">
							<div className="c2-status-popover-title">Set Status</div>
							{STATUS_PRESETS.map((p) => (
								<button
									key={p.id}
									type="button"
									className={`c2-status-popover-item${(me.statusPreset || "Online") === p.id ? " active" : ""}`}
									onClick={() => {
										setShowStatusMenu(false);
										onChangeStatusPreset?.(p.id);
									}}
								>
									<span className="c2-status-dot" style={{ background: p.color }} />
									<span>{p.label}</span>
								</button>
							))}
						</div>
					)}
					<div className="c2-sidebar-me">
						<div
							className="c2-sidebar-me-avatar-wrap"
							onClick={(e) => {
								e.stopPropagation();
								setShowStatusMenu((v) => !v);
							}}
							title="Change status preset"
							style={{ cursor: "pointer" }}
						>
							<div className="c2-sidebar-me-avatar">
								<SafeAvatar
									fileId={me.avatarFileId}
									initials={(me.displayName || me.name || "?")[0]?.toUpperCase()}
									color={colorFor(me.name || "?")}
								/>
							</div>
							<div
								className="c2-sidebar-me-dot"
								style={{ background: statusColorOf(me.statusPreset) }}
							/>
						</div>
						<div
							style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
							onClick={onOpenProfile}
							title="User Settings & Profile"
						>
							<div className="c2-sidebar-me-name">{me.displayName || me.name}</div>
							<div className="c2-sidebar-me-status">
								{me.status || me.statusPreset || "Online"}
							</div>
						</div>
						<button
							type="button"
							className="c2-sidebar-me-settings-btn"
							onClick={onOpenProfile}
							title="User Settings & Profile"
						>
							<Icon name="settings" size={16} />
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
