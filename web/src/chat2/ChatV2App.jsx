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

function UserAvatar({ user, online, size = 36, bgBorder = "#313338" }) {
	const initials = (user?.displayName || user?.name || "?")[0]?.toUpperCase() || "?";
	const color = colorFor(user?.name || "?");
	return (
		<div className="c2-dm-avatar-wrap" style={{ width: size, height: size }}>
			<div className="c2-dm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
				{user?.avatarFileId
					? <img src={fileUrl(user.avatarFileId)} alt="" />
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
	const [activeChannel, setActiveChannel] = useState(null);
	const [activeDm, setActiveDm] = useState(null);
	const [highlightMsgId, setHighlightMsgId] = useState(null);

	const [unreadChannels, setUnreadChannels] = useState({});
	const [mentionChannels, setMentionChannels] = useState({});
	const [unreadDms, setUnreadDms] = useState({});

	const [typingInChannel, setTypingInChannel] = useState({});
	const [typingInDm, setTypingInDm] = useState({});
	const typingTimers = useRef({});

	const [replyTo, setReplyTo] = useState(null);
	const [editingMsg, setEditingMsg] = useState(null);

	const [showSearch, setShowSearch] = useState(false);
	const [showProfile, setShowProfile] = useState(false);
	const [showModerate, setShowModerate] = useState(false);
	const [showMembers, setShowMembers] = useState(true);
	const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
	const [showFriends, setShowFriends] = useState(false);
	const [showCreateChannel, setShowCreateChannel] = useState(false);

	const [newChName, setNewChName] = useState("");
	const [newChTopic, setNewChTopic] = useState("");
	const [newChMode, setNewChMode] = useState("all");

	const [connected, setConnected] = useState(() => chatRealtime.isConnected());
	const [error, setError] = useState("");

	const activeChannelIdRef = useRef(activeChannelId);
	const activeDmUserIdRef = useRef(activeDmUserId);
	const lastChannelRef = useRef(null);
	const meRef = useRef(me);
	const channelsRef = useRef(channels);
	useEffect(() => { activeChannelIdRef.current = activeChannelId; }, [activeChannelId]);
	useEffect(() => { activeDmUserIdRef.current = activeDmUserId; }, [activeDmUserId]);
	useEffect(() => { meRef.current = me; }, [me]);
	useEffect(() => { channelsRef.current = channels; }, [channels]);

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
			const [chData, dmData, friendData, meData] = await Promise.all([
				api("GET", `${BASE}/channels`).catch(() => ({ channels: [] })),
				api("GET", `${BASE}/dms`).catch(() => ({ dms: [] })),
				api("GET", `${BASE}/friends`).catch(() => ({ friends: [], requests: { incoming: [], outgoing: [] } })),
				api("GET", `${BASE}/users/me`).catch(() => api("GET", `${BASE}/me/profile`).catch(() => null)),
			]);
			const nextChannels = chData.channels || [];
			const nextDms = dmData.dms || [];
			setChannels(nextChannels);
			setDms(nextDms);
			setFriends(friendData.friends || []);
			setFriendRequests(friendData.requests || { incoming: [], outgoing: [] });
			if (meData?.user) setMe(meData.user);

			if (!activeChannelIdRef.current && !activeDmUserIdRef.current && nextChannels.length) {
				const first = nextChannels[0];
				lastChannelRef.current = first;
				setActiveChannelId(first.id);
				setActiveChannel(first);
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
			} else if (type === "friend-update") {
				loadData();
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
				}
			} else if (type === "message") {
				const msg = event.message;
				if (!msg) return;
				const isMine = !!(curMe && msg.author?.id === curMe.id);

				if (msg.channelId && msg.channelId !== curChannelId && !isMine) {
					setUnreadChannels((prev) => ({
						...prev,
						[msg.channelId]: (prev[msg.channelId] || 0) + 1,
					}));
					if (curMe && msg.text?.toLowerCase().includes(`@${curMe.name.toLowerCase()}`)) {
						setMentionChannels((prev) => ({
							...prev,
							[msg.channelId]: (prev[msg.channelId] || 0) + 1,
						}));
						showNotification(
							`Mention in #${curChannels.find((c) => c.id === msg.channelId)?.name || "channel"}`,
							`${msg.author?.displayName || msg.author?.name}: ${msg.text?.slice(0, 100)}`
						);
					}
				} else if (msg.dmId) {
					api("GET", `${BASE}/dms`).then((d) => {
						if (d?.dms) setDms(d.dms);
					}).catch(() => {});

					if (!isMine) {
						const dmUserId = msg.author?.id;
						if (dmUserId && dmUserId !== curDmUserId) {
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
		setActiveDm(null);
		setReplyTo(null);
		setEditingMsg(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		setUnreadChannels((prev) => ({ ...prev, [ch.id]: 0 }));
		setMentionChannels((prev) => ({ ...prev, [ch.id]: 0 }));
		if (window.innerWidth < 600) setSidebarCollapsed(true);
	};

	const selectDm = (dm) => {
		const uid = dm.with?.id;
		setViewMode("home");
		setShowFriends(false);
		setActiveDmUserId(uid);
		setActiveDm(dm);
		setActiveChannelId(null);
		setActiveChannel(null);
		setReplyTo(null);
		setEditingMsg(null);
		setShowSearch(false);
		setShowProfile(false);
		setShowModerate(false);
		if (uid) {
			setUnreadDms((prev) => ({ ...prev, [uid]: 0 }));
			setDms((prev) => prev.map((d) => (d.with?.id === uid ? { ...d, unread: false, unreadCount: 0 } : d)));
		}
		if (window.innerWidth < 600) setSidebarCollapsed(true);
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

	const isAdmin = me?.role === "owner" || me?.role === "admin";
	const isModerator = isAdmin || me?.role === "moderator";

	const totalUnreadDms = Object.values(unreadDms).reduce((sum, n) => sum + (Number(n) || 0), 0);
	const pendingInCount = friendRequests.incoming?.length || 0;
	const homeBadge = totalUnreadDms + pendingInCount;

	const totalChannelMentions = Object.values(mentionChannels).reduce((sum, n) => sum + (Number(n) || 0), 0);
	const totalChannelUnread = Object.values(unreadChannels).reduce((sum, n) => sum + (Number(n) || 0), 0);

	const headerTopic = activeChannel?.topic || (activeDm ? (activeDm.with?.status || "") : "");
	const targetLabel = activeChannel
		? `#${activeChannel.name}`
		: activeDm
		? `@${activeDm.with?.displayName || activeDm.with?.name || "DM"}`
		: "chat";

	const typingText = getTypingNames();

	const membersData = showMembers && viewMode === "server" && activeChannel
		? friends.map((f) => ({ ...f, online: onlineUsers.has(f.id) }))
		: [];

	const showingFriendsMain = viewMode === "home" && showFriends && !activeDmUserId;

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
				isAdmin={isAdmin}
				onSelectChannel={selectChannel}
				onSelectDm={selectDm}
				onCreateChannel={() => setShowCreateChannel((v) => !v)}
				onOpenProfile={() => { setShowProfile(true); setShowSearch(false); setShowModerate(false); }}
				onOpenFriends={openFriendsView}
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
									<span style={{ color: "#80848e", fontSize: 19, fontWeight: 600 }}>#</span>
									<span className="c2-header-title">{activeChannel.name}</span>
								</>
							)}
							{activeDm && (
								<>
									<UserAvatar
										user={activeDm.with}
										online={onlineUsers.has(activeDm.with?.id) || activeDm.with?.online}
										size={24}
									/>
									<span className="c2-header-title">
										{activeDm.with?.displayName || activeDm.with?.name || "DM"}
									</span>
								</>
							)}
							{!activeChannel && !activeDm && (
								<span className="c2-header-title">Chat</span>
							)}
							{headerTopic && <span className="c2-header-topic">{headerTopic}</span>}
						</>
					)}

					<div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
						{isModerator && (
							<button
								className={`c2-header-btn${showModerate ? " active" : ""}`}
								title="Moderation"
								onClick={() => { setShowModerate((v) => !v); setShowSearch(false); setShowProfile(false); }}
							>
								🛡️
							</button>
						)}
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
						onClose={() => setShowProfile(false)}
						onSaved={(updated) => {
							setMe((prev) => ({ ...prev, ...updated }));
						}}
					/>
				)}
				{showModerate && (
					<ChatModerate
						myRole={me?.role}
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
					<div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
						<div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
							<ChatMessages
								channelId={activeChannelId}
								dmUserId={activeDmUserId}
								myId={me?.id}
								myRole={me?.role}
								wsEvents={wsEventsProxy}
								highlightMessageId={highlightMsgId}
								onReply={(msg) => { setReplyTo(msg); setEditingMsg(null); }}
								onEdit={(msg) => { setEditingMsg(msg); setReplyTo(null); }}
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
								targetLabel={targetLabel}
								postMode={activeChannel?.postMode || "all"}
								myRole={me?.role}
								replyTo={replyTo}
								onReplyCancel={() => setReplyTo(null)}
								editingMsg={editingMsg}
								onEditCancel={() => setEditingMsg(null)}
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

						{showMembers && membersData.length > 0 && (
							<ChatMembers
								members={membersData}
								onlineUsers={onlineUsers}
								onSelectUser={(u) => {
									const existing = dms.find((d) => d.with?.id === u.id);
									selectDm(existing || { id: null, with: u, lastMessageAt: 0, unread: false, unreadCount: 0 });
								}}
							/>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
