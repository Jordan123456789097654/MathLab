import { useEffect, useRef, useState, useCallback } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";
import { chatRealtime } from "./ChatRealtime.js";
import ChatSidebar from "./ChatSidebar.jsx";
import ChatMessages from "./ChatMessages.jsx";
import ChatComposer from "./ChatComposer.jsx";
import ChatMembers from "./ChatMembers.jsx";
import ChatSearch from "./ChatSearch.jsx";
import ChatProfile from "./ChatProfile.jsx";
import ChatModerate from "./ChatModerate.jsx";
import "./chat2.css";

const BASE = "/api/v2/chat";

// Request browser notification permission once per session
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

export default function ChatV2App({ windowId, props }) {
	// Core state
	const [me, setMe] = useState(null);
	const [channels, setChannels] = useState([]);
	const [dms, setDms] = useState([]);
	const [friends, setFriends] = useState([]);
	const [friendRequests, setFriendRequests] = useState({ incoming: [], outgoing: [] });
	const [onlineUsers, setOnlineUsers] = useState(new Set());

	// Navigation state
	const [activeChannelId, setActiveChannelId] = useState(null);
	const [activeDmUserId, setActiveDmUserId] = useState(null);
	const [activeChannel, setActiveChannel] = useState(null); // full channel object
	const [activeDm, setActiveDm] = useState(null); // full dm object

	// Unread tracking
	const [unreadChannels, setUnreadChannels] = useState({}); // { channelId: count }
	const [mentionChannels, setMentionChannels] = useState({}); // { channelId: mentionCount }
	const [unreadDms, setUnreadDms] = useState({}); // { userId: count }

	// Typing indicators
	const [typingInChannel, setTypingInChannel] = useState({}); // { channelId: Set<userId> }
	const [typingInDm, setTypingInDm] = useState({}); // { userId: Set<userId> }
	const typingTimers = useRef({});

	// Compose state forwarded down
	const [replyTo, setReplyTo] = useState(null);
	const [editingMsg, setEditingMsg] = useState(null);

	// Panels
	const [showSearch, setShowSearch] = useState(false);
	const [showProfile, setShowProfile] = useState(false);
	const [showModerate, setShowModerate] = useState(false);
	const [showMembers, setShowMembers] = useState(true);
	const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
	const [showFriends, setShowFriends] = useState(false);

	// Misc
	const [connected, setConnected] = useState(false);
	const [error, setError] = useState("");

	// WS event subscription ref for child components
	const wsListeners = useRef(new Set());
	const wsEventsProxy = useCallback((fn) => {
		wsListeners.current.add(fn);
		return () => wsListeners.current.delete(fn);
	}, []);

	// Typing send helper
	const typingRef = useRef({
		last: 0,
		send: () => {
			const now = Date.now();
			if (now - typingRef.current.last < 2500) return;
			typingRef.current.last = now;
			if (activeChannelId) {
				chatRealtime.send({ type: "typing", channelId: activeChannelId });
			} else if (activeDmUserId) {
				chatRealtime.send({ type: "typing", dmId: activeDmUserId });
			}
		},
	});

	// Load initial data
	const loadData = useCallback(async () => {
		try {
			const [chData, dmData, friendData, meData] = await Promise.all([
				api("GET", `${BASE}/channels`).catch(() => ({ channels: [] })),
				api("GET", `${BASE}/dms`).catch(() => ({ dms: [] })),
				api("GET", `${BASE}/friends`).catch(() => ({ friends: [], requests: { incoming: [], outgoing: [] } })),
				api("GET", `${BASE}/users/me`).catch(() => null),
			]);
			setChannels(chData.channels || []);
			setDms(dmData.dms || []);
			setFriends(friendData.friends || []);
			setFriendRequests(friendData.requests || { incoming: [], outgoing: [] });
			if (meData?.user) setMe(meData.user);

			// Pick default channel
			if (!activeChannelId && chData.channels?.length) {
				const first = chData.channels[0];
				setActiveChannelId(first.id);
				setActiveChannel(first);
			}

			// Build unread counts from dm list
			const udms = {};
			for (const dm of dmData.dms || []) {
				if (dm.unread) udms[dm.with?.id] = dm.unread;
			}
			setUnreadDms(udms);
		} catch (e) {
			setError(e.message);
		}
	}, []);

	useEffect(() => {
		loadData();
	}, [loadData]);

	// Also try GET /users/me (endpoint may differ)
	useEffect(() => {
		if (!me) {
			api("GET", `${BASE}/me/profile`).then((d) => {
				if (d?.user) setMe(d.user);
			}).catch(() => {});
		}
	}, [me]);

	// Connect WebSocket
	useEffect(() => {
		chatRealtime.connect();
		requestNotifPermission();

		const unsub = chatRealtime.subscribe((event) => {
			const { type } = event || {};

			if (type === "connected") {
				setConnected(true);
			} else if (type === "disconnected") {
				setConnected(false);
			} else if (type === "presence") {
				// Server sends a full snapshot: { type: "presence", online: [userId, ...] }
				setOnlineUsers(new Set(Array.isArray(event.online) ? event.online : []));
			} else if (type === "typing") {
				const key = event.channelId || event.dmId;
				const setter = event.channelId ? setTypingInChannel : setTypingInDm;
				setter((prev) => {
					const next = { ...prev };
					if (!next[key]) next[key] = new Set();
					next[key] = new Set([...next[key], event.userId]);
					return next;
				});
				// Auto-clear after 3s
				const tkey = `${key}:${event.userId}`;
				if (typingTimers.current[tkey]) clearTimeout(typingTimers.current[tkey]);
				typingTimers.current[tkey] = setTimeout(() => {
					setter((prev) => {
						const next = { ...prev };
						if (next[key]) {
							next[key] = new Set([...next[key]].filter((id) => id !== event.userId));
						}
						return next;
					});
				}, 3000);
			} else if (type === "read") {
				// Update unread for DM
				if (event.dmId) {
					setDms((prev) =>
						prev.map((dm) =>
							dm.id === event.dmId ? { ...dm, unread: 0 } : dm
						)
					);
				}
			} else if (type === "message") {
				const msg = event.message;
				if (!msg) return;

				// Update unread count if not currently viewing
				if (msg.channelId && msg.channelId !== activeChannelId) {
					setUnreadChannels((prev) => ({
						...prev,
						[msg.channelId]: (prev[msg.channelId] || 0) + 1,
					}));
					// Check for mention
					if (me && msg.text?.includes(`@${me.name}`)) {
						setMentionChannels((prev) => ({
							...prev,
							[msg.channelId]: (prev[msg.channelId] || 0) + 1,
						}));
						showNotification(
							`Mention in #${channels.find((c) => c.id === msg.channelId)?.name || "channel"}`,
							`${msg.author?.displayName || msg.author?.name}: ${msg.text?.slice(0, 100)}`
						);
					}
				} else if (msg.dmId && msg.author?.id !== me?.id) {
					const dmUserId = msg.author?.id;
					if (dmUserId !== activeDmUserId) {
						setUnreadDms((prev) => ({
							...prev,
							[dmUserId]: (prev[dmUserId] || 0) + 1,
						}));
						showNotification(
							`DM from ${msg.author?.displayName || msg.author?.name}`,
							msg.text?.slice(0, 100)
						);
					}
				}
			}

			// Forward to child listeners
			for (const fn of wsListeners.current) {
				try { fn(event); } catch {}
			}
		});

		return () => {
			unsub();
			chatRealtime.disconnect();
		};
	}, []); // connect once

	// Update typing ref when active channel/dm changes
	useEffect(() => {
		typingRef.current.last = 0;
	}, [activeChannelId, activeDmUserId]);

	// Get typing usernames for current view
	const getTypingNames = () => {
		const typingSet = activeChannelId
			? typingInChannel[activeChannelId]
			: activeDmUserId
			? typingInDm[activeDmUserId]
			: null;
		if (!typingSet || typingSet.size === 0) return "";
		const ids = [...typingSet].filter((id) => id !== me?.id);
		if (!ids.length) return "";
		// Try to map to names from known users
		const names = ids.map((id) => {
			const dm = dms.find((d) => d.with?.id === id);
			return dm?.with?.displayName || dm?.with?.name || id;
		});
		if (names.length === 1) return `${names[0]} is typing…`;
		if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
		return "Several people are typing…";
	};

	const selectChannel = (ch) => {
		setActiveChannelId(ch.id);
		setActiveChannel(ch);
		setActiveDmUserId(null);
		setActiveDm(null);
		setReplyTo(null);
		setEditingMsg(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		// Clear unread
		setUnreadChannels((prev) => ({ ...prev, [ch.id]: 0 }));
		setMentionChannels((prev) => ({ ...prev, [ch.id]: 0 }));
		if (window.innerWidth < 600) setSidebarCollapsed(true);
	};

	const selectDm = (dm) => {
		setActiveDmUserId(dm.with?.id);
		setActiveDm(dm);
		setActiveChannelId(null);
		setActiveChannel(null);
		setReplyTo(null);
		setEditingMsg(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		// Clear unread
		setUnreadDms((prev) => ({ ...prev, [dm.with?.id]: 0 }));
		if (window.innerWidth < 600) setSidebarCollapsed(true);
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

	const isModerator = me?.role === "owner" || me?.role === "admin" || me?.role === "moderator";

	const headerTitle = activeChannel
		? `#${activeChannel.name}`
		: activeDm
		? (activeDm.with?.displayName || activeDm.with?.name || "DM")
		: "Chat";

	const headerTopic = activeChannel?.topic || "";

	const typingText = getTypingNames();

	// Members for the current channel (we don't have an API for this in the contract,
	// so show friends + online users when in a channel)
	const membersData = showMembers && !activeDm
		? friends.map((f) => ({ ...f, online: onlineUsers.has(f.id) }))
		: [];

	return (
		<div className="c2-layout">
			{/* Sidebar */}
			<ChatSidebar
				channels={channels}
				dms={dms}
				friends={friends}
				unreadChannels={unreadChannels}
				mentionChannels={mentionChannels}
				unreadDms={unreadDms}
				onlineUsers={onlineUsers}
				activeChannelId={activeChannelId}
				activeDmUserId={activeDmUserId}
				onSelectChannel={selectChannel}
				onSelectDm={selectDm}
				onOpenProfile={() => { setShowProfile(true); setShowSearch(false); setShowModerate(false); }}
				onOpenSearch={() => { setShowSearch(true); setShowProfile(false); setShowModerate(false); }}
				onOpenFriends={() => setShowFriends((v) => !v)}
				collapsed={sidebarCollapsed}
				onToggle={() => setSidebarCollapsed((v) => !v)}
				me={me}
			/>

			{/* Main area */}
			<div className="c2-main" style={{ position: "relative" }}>
				{/* Header */}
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

					<span className="c2-header-title">{headerTitle}</span>
					{headerTopic && <span className="c2-header-topic">{headerTopic}</span>}

					<div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
						{isModerator && (
							<button
								className="c2-header-btn"
								title="Moderation"
								onClick={() => { setShowModerate(true); setShowSearch(false); setShowProfile(false); }}
							>
								🛡️
							</button>
						)}
						<button
							className="c2-header-btn"
							title="Search"
							onClick={() => { setShowSearch(true); setShowProfile(false); setShowModerate(false); }}
						>
							<Icon name="search" size={18} />
						</button>
						{!activeDm && (
							<button
								className="c2-header-btn"
								title={showMembers ? "Hide members" : "Show members"}
								onClick={() => setShowMembers((v) => !v)}
							>
								<Icon name="person" size={18} />
							</button>
						)}
					</div>
				</div>

				{/* Connection banner */}
				{!connected && (
					<div className="c2-banner info">Connecting to chat…</div>
				)}
				{error && (
					<div className="c2-banner error">{error} <button style={{ background: "none", border: "none", cursor: "pointer", color: "inherit", textDecoration: "underline" }} onClick={() => setError("")}>Dismiss</button></div>
				)}

				{/* Friends / DM requests panel */}
				{showFriends && (
					<div style={{ background: "#2f3136", padding: 16, borderBottom: "1px solid #202225", maxHeight: 220, overflowY: "auto" }}>
						<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
							<strong style={{ color: "#fff" }}>Friends & Requests</strong>
							<button style={{ background: "none", border: "none", cursor: "pointer", color: "#8e9297" }} onClick={() => setShowFriends(false)}>
								<Icon name="close" size={16} />
							</button>
						</div>
						{friendRequests.incoming.length > 0 && (
							<div style={{ marginBottom: 8 }}>
								<div style={{ fontSize: 11, color: "#8e9297", textTransform: "uppercase", marginBottom: 4 }}>Incoming requests</div>
								{friendRequests.incoming.map((req) => (
									<div key={req.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}>
										<span style={{ color: "#dcddde", flex: 1 }}>{req.from?.displayName || req.from?.name}</span>
										<button className="c2-btn-primary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => handleAcceptFriend(req.id)}>Accept</button>
										<button className="c2-btn-secondary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => handleDeclineFriend(req.id)}>Decline</button>
									</div>
								))}
							</div>
						)}
						{friends.length === 0 && friendRequests.incoming.length === 0 && (
							<div style={{ color: "#8e9297", fontSize: 13 }}>No friends yet. Add friends to send DMs.</div>
						)}
						{friends.map((f) => (
							<div key={f.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0" }}>
								<div className={`c2-online-dot${onlineUsers.has(f.id) ? "" : " offline"}`} />
								<span style={{ color: "#dcddde", flex: 1 }}>{f.displayName || f.name}</span>
								<button
									className="c2-btn-secondary"
									style={{ padding: "3px 10px", fontSize: 12 }}
									onClick={() => {
										const existing = dms.find((d) => d.with?.id === f.id);
										selectDm(existing || { id: null, with: f, lastMessageAt: 0, unread: 0 });
										setShowFriends(false);
									}}
								>
									Message
								</button>
							</div>
						))}
					</div>
				)}

				{/* Overlay panels */}
				{showSearch && (
					<ChatSearch
						onClose={() => setShowSearch(false)}
						channels={channels}
						currentChannelId={activeChannelId}
					/>
				)}
				{showProfile && (
					<ChatProfile
						me={me}
						onClose={() => setShowProfile(false)}
						onSaved={(updated) => {
							setMe((prev) => ({ ...prev, ...updated }));
							setShowProfile(false);
						}}
					/>
				)}
				{showModerate && (
					<ChatModerate
						myRole={me?.role}
						onClose={() => setShowModerate(false)}
					/>
				)}

				{/* Messages */}
				{!showSearch && !showProfile && !showModerate && (
					<>
						<div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
							<div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
								<ChatMessages
									channelId={activeChannelId}
									dmUserId={activeDmUserId}
									myId={me?.id}
									myRole={me?.role}
									wsEvents={wsEventsProxy}
									onReply={(msg) => { setReplyTo(msg); setEditingMsg(null); }}
									onEdit={(msg) => { setEditingMsg(msg); setReplyTo(null); }}
								/>

								{/* Typing indicator */}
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
									postMode={activeChannel?.postMode || "all"}
									myRole={me?.role}
									replyTo={replyTo}
									onReplyCancel={() => setReplyTo(null)}
									editingMsg={editingMsg}
									onEditCancel={() => setEditingMsg(null)}
									onSent={() => {
										setReplyTo(null);
										setEditingMsg(null);
									}}
									typingRef={typingRef}
								/>
							</div>

							{/* Members panel */}
							{showMembers && membersData.length > 0 && (
								<ChatMembers
									members={membersData}
									onlineUsers={onlineUsers}
								/>
							)}
						</div>
					</>
				)}
			</div>
		</div>
	);
}
