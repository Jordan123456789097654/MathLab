import { useState, useEffect, useRef, useCallback } from "react";
import { chatRealtime } from "./ChatRealtime.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";
const ICE_SERVERS = [
	{ urls: "stun:stun.l.google.com:19302" },
	{ urls: "stun:stun1.l.google.com:19302" },
];

export const VOICE_ROOMS = [
	{ id: "study", name: "Study Hall" },
	{ id: "lounge", name: "Chill Lounge" },
	{ id: "gaming", name: "Gaming" },
];

function fileUrl(id) {
	return `${BASE}/files/${id}`;
}

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function formatCallDuration(secs) {
	const m = Math.floor(secs / 60);
	const s = secs % 60;
	return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Hook managing WebRTC mesh for voice rooms (study, lounge, gaming)
 * and 1-on-1 DM voice/screen calls via chatRealtime.
 */
export function useChatVoice({ me, friends = [], dms = [] }) {
	const [voiceRooms, setVoiceRooms] = useState({
		study: [],
		lounge: [],
		gaming: [],
	});
	const [activeRoomId, setActiveRoomId] = useState(null);
	const [muted, setMuted] = useState(false);
	const [screenSharing, setScreenSharing] = useState(false);
	const [localScreenStream, setLocalScreenStream] = useState(null);
	const [remoteAudioStreams, setRemoteAudioStreams] = useState({}); // { peerId: MediaStream }
	const [remoteScreenStreams, setRemoteScreenStreams] = useState({}); // { peerId: MediaStream }
	const [voiceError, setVoiceError] = useState("");

	// 1-on-1 DM Call state: { status: 'idle'|'outgoing'|'incoming'|'active', peerId, peerUser, callId, startedAt }
	const [dmCall, setDmCall] = useState({ status: "idle", peerId: null, peerUser: null, callId: null, startedAt: null });

	const peersRef = useRef(new Map()); // peerId -> RTCPeerConnection
	const pendingIceRef = useRef(new Map()); // peerId -> RTCIceCandidateInit[]
	const localAudioRef = useRef(null);
	const localScreenRef = useRef(null);
	const activeRoomRef = useRef(activeRoomId);
	const mutedRef = useRef(muted);
	const screenSharingRef = useRef(screenSharing);
	const dmCallRef = useRef(dmCall);
	const meRef = useRef(me);

	useEffect(() => { activeRoomRef.current = activeRoomId; }, [activeRoomId]);
	useEffect(() => { mutedRef.current = muted; }, [muted]);
	useEffect(() => { screenSharingRef.current = screenSharing; }, [screenSharing]);
	useEffect(() => { dmCallRef.current = dmCall; }, [dmCall]);
	useEffect(() => { meRef.current = me; }, [me]);

	const resolveUser = useCallback((userId, fallbackUser) => {
		if (fallbackUser && (fallbackUser.displayName || fallbackUser.name)) return fallbackUser;
		if (meRef.current?.id === userId) return meRef.current;
		const f = friends.find((u) => u.id === userId);
		if (f) return f;
		const dm = dms.find((d) => d.with?.id === userId);
		if (dm?.with) return dm.with;
		return { id: userId, name: userId, displayName: userId };
	}, [friends, dms]);

	const stopLocalAudio = useCallback(() => {
		if (localAudioRef.current) {
			localAudioRef.current.getTracks().forEach((t) => {
				try { t.stop(); } catch {}
			});
			localAudioRef.current = null;
		}
	}, []);

	const stopLocalScreen = useCallback(() => {
		if (localScreenRef.current) {
			localScreenRef.current.getTracks().forEach((t) => {
				try { t.stop(); } catch {}
			});
			localScreenRef.current = null;
		}
		setLocalScreenStream(null);
		setScreenSharing(false);
	}, []);

	const closePeer = useCallback((peerId) => {
		const pc = peersRef.current.get(peerId);
		if (pc) {
			try { pc.onicecandidate = null; pc.ontrack = null; pc.onconnectionstatechange = null; pc.close(); } catch {}
			peersRef.current.delete(peerId);
		}
		pendingIceRef.current.delete(peerId);
		setRemoteAudioStreams((prev) => {
			if (!prev[peerId]) return prev;
			const next = { ...prev };
			delete next[peerId];
			return next;
		});
		setRemoteScreenStreams((prev) => {
			if (!prev[peerId]) return prev;
			const next = { ...prev };
			delete next[peerId];
			return next;
		});
	}, []);

	const closeAllPeers = useCallback(() => {
		for (const peerId of [...peersRef.current.keys()]) {
			closePeer(peerId);
		}
		pendingIceRef.current.clear();
		setRemoteAudioStreams({});
		setRemoteScreenStreams({});
	}, [closePeer]);

	const ensureLocalAudio = useCallback(async () => {
		if (localAudioRef.current) return localAudioRef.current;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			stream.getAudioTracks().forEach((t) => {
				t.enabled = !mutedRef.current;
			});
			localAudioRef.current = stream;
			return stream;
		} catch (err) {
			setVoiceError("Microphone unavailable: " + (err?.message || "Permission denied"));
			setMuted(true);
			return null;
		}
	}, []);

	const sendSignal = useCallback((toUserId, signal) => {
		chatRealtime.send({
			type: "webrtc-signal",
			toUserId,
			...(activeRoomRef.current ? { roomId: activeRoomRef.current } : {}),
			...(dmCallRef.current?.callId ? { callId: dmCallRef.current.callId } : {}),
			signal,
		});
	}, []);

	const createPeerConnection = useCallback((peerId) => {
		const existing = peersRef.current.get(peerId);
		if (existing) return existing;

		const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
		peersRef.current.set(peerId, pc);

		if (localAudioRef.current) {
			for (const track of localAudioRef.current.getAudioTracks()) {
				pc.addTrack(track, localAudioRef.current);
			}
		}
		if (localScreenRef.current) {
			for (const track of localScreenRef.current.getVideoTracks()) {
				pc.addTrack(track, localScreenRef.current);
			}
		}

		pc.onicecandidate = (e) => {
			if (e.candidate) {
				sendSignal(peerId, { candidate: e.candidate });
			}
		};

		pc.ontrack = (e) => {
			const track = e.track;
			const stream = e.streams?.[0] || new MediaStream([track]);
			if (track.kind === "audio") {
				setRemoteAudioStreams((prev) => ({ ...prev, [peerId]: stream }));
			} else if (track.kind === "video") {
				setRemoteScreenStreams((prev) => ({ ...prev, [peerId]: stream }));
				track.onended = () => {
					setRemoteScreenStreams((prev) => {
						if (!prev[peerId]) return prev;
						const next = { ...prev };
						delete next[peerId];
						return next;
					});
				};
			}
		};

		pc.onconnectionstatechange = () => {
			if (pc.connectionState === "failed" || pc.connectionState === "closed") {
				closePeer(peerId);
			}
		};

		return pc;
	}, [closePeer, sendSignal]);

	const negotiateWithPeer = useCallback(async (peerId) => {
		const pc = createPeerConnection(peerId);
		try {
			const offer = await pc.createOffer();
			await pc.setLocalDescription(offer);
			sendSignal(peerId, { sdp: pc.localDescription });
		} catch {}
	}, [createPeerConnection, sendSignal]);

	const leaveVoiceRoom = useCallback(() => {
		const roomId = activeRoomRef.current;
		if (roomId) {
			chatRealtime.send({ type: "voice-leave", roomId });
		}
		closeAllPeers();
		stopLocalScreen();
		stopLocalAudio();
		setActiveRoomId(null);
		setMuted(false);
		setVoiceError("");
	}, [closeAllPeers, stopLocalAudio, stopLocalScreen]);

	const endDmCall = useCallback((notifyPeer = true) => {
		const cur = dmCallRef.current;
		if (notifyPeer && cur.peerId) {
			chatRealtime.send({
				type: "dm-call",
				toUserId: cur.peerId,
				action: "end",
				callId: cur.callId,
			});
		}
		closeAllPeers();
		stopLocalScreen();
		stopLocalAudio();
		setDmCall({ status: "idle", peerId: null, peerUser: null, callId: null, startedAt: null });
		setMuted(false);
	}, [closeAllPeers, stopLocalAudio, stopLocalScreen]);

	const joinVoiceRoom = useCallback(async (roomId) => {
		if (!roomId) return;
		if (activeRoomRef.current === roomId) return;
		if (dmCallRef.current.status !== "idle") {
			endDmCall(true);
		}
		if (activeRoomRef.current) {
			leaveVoiceRoom();
		}
		setVoiceError("");
		await ensureLocalAudio();
		setActiveRoomId(roomId);
		activeRoomRef.current = roomId;
		chatRealtime.send({
			type: "voice-join",
			roomId,
			muted: mutedRef.current,
			screenSharing: false,
		});
	}, [endDmCall, ensureLocalAudio, leaveVoiceRoom]);

	const toggleMute = useCallback(async () => {
		const next = !mutedRef.current;
		if (!next && !localAudioRef.current) {
			const stream = await ensureLocalAudio();
			if (!stream) return;
			for (const pc of peersRef.current.values()) {
				for (const track of stream.getAudioTracks()) {
					pc.addTrack(track, stream);
				}
			}
			for (const peerId of peersRef.current.keys()) {
				negotiateWithPeer(peerId);
			}
		}
		if (localAudioRef.current) {
			localAudioRef.current.getAudioTracks().forEach((t) => {
				t.enabled = !next;
			});
		}
		setMuted(next);
		mutedRef.current = next;
		if (activeRoomRef.current) {
			chatRealtime.send({
				type: "voice-update",
				roomId: activeRoomRef.current,
				muted: next,
				screenSharing: screenSharingRef.current,
			});
		} else if (dmCallRef.current.status === "active" && dmCallRef.current.peerId) {
			chatRealtime.send({
				type: "voice-update",
				toUserId: dmCallRef.current.peerId,
				muted: next,
				screenSharing: screenSharingRef.current,
			});
		}
	}, [ensureLocalAudio, negotiateWithPeer]);

	const stopScreenShare = useCallback(async () => {
		const oldStream = localScreenRef.current;
		if (oldStream) {
			for (const track of oldStream.getVideoTracks()) {
				for (const pc of peersRef.current.values()) {
					const sender = pc.getSenders().find((s) => s.track === track);
					if (sender) {
						try { pc.removeTrack(sender); } catch {}
					}
				}
			}
		}
		stopLocalScreen();
		for (const peerId of peersRef.current.keys()) {
			await negotiateWithPeer(peerId);
		}
		if (activeRoomRef.current) {
			chatRealtime.send({
				type: "voice-update",
				roomId: activeRoomRef.current,
				muted: mutedRef.current,
				screenSharing: false,
			});
		}
	}, [negotiateWithPeer, stopLocalScreen]);

	const toggleScreenShare = useCallback(async () => {
		if (screenSharingRef.current) {
			await stopScreenShare();
			return;
		}
		try {
			const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
			localScreenRef.current = stream;
			setLocalScreenStream(stream);
			setScreenSharing(true);
			screenSharingRef.current = true;

			const [videoTrack] = stream.getVideoTracks();
			if (videoTrack) {
				videoTrack.onended = () => {
					stopScreenShare();
				};
				for (const pc of peersRef.current.values()) {
					pc.addTrack(videoTrack, stream);
				}
				for (const peerId of peersRef.current.keys()) {
					await negotiateWithPeer(peerId);
				}
			}

			if (activeRoomRef.current) {
				chatRealtime.send({
					type: "voice-update",
					roomId: activeRoomRef.current,
					muted: mutedRef.current,
					screenSharing: true,
				});
			}
		} catch (err) {
			if (err?.name !== "AbortError" && err?.name !== "NotAllowedError") {
				setVoiceError("Screen share failed: " + (err?.message || "Unavailable"));
			}
		}
	}, [negotiateWithPeer, stopScreenShare]);

	// DM Call controls
	const startDmCall = useCallback(async (user) => {
		if (!user?.id) return;
		if (activeRoomRef.current) leaveVoiceRoom();
		if (dmCallRef.current.status !== "idle") endDmCall(true);

		const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
		setVoiceError("");
		await ensureLocalAudio();
		setDmCall({
			status: "outgoing",
			peerId: user.id,
			peerUser: user,
			callId,
			startedAt: null,
		});
		chatRealtime.send({
			type: "dm-call",
			toUserId: user.id,
			action: "ring",
			callId,
		});
	}, [endDmCall, ensureLocalAudio, leaveVoiceRoom]);

	const acceptDmCall = useCallback(async () => {
		const cur = dmCallRef.current;
		if (cur.status !== "incoming" || !cur.peerId) return;
		if (activeRoomRef.current) leaveVoiceRoom();
		await ensureLocalAudio();
		setDmCall((prev) => ({ ...prev, status: "active", startedAt: Date.now() }));
		chatRealtime.send({
			type: "dm-call",
			toUserId: cur.peerId,
			action: "accept",
			callId: cur.callId,
		});
	}, [ensureLocalAudio, leaveVoiceRoom]);

	const declineDmCall = useCallback(() => {
		const cur = dmCallRef.current;
		if (cur.peerId) {
			chatRealtime.send({
				type: "dm-call",
				toUserId: cur.peerId,
				action: "decline",
				callId: cur.callId,
			});
		}
		setDmCall({ status: "idle", peerId: null, peerUser: null, callId: null, startedAt: null });
	}, []);

	// Subscribe to WebSocket voice & WebRTC signaling events
	useEffect(() => {
		const unsub = chatRealtime.subscribe(async (event) => {
			if (!event || typeof event !== "object") return;
			const myId = meRef.current?.id;
			const { type } = event;

			if (type === "voice-state" || type === "voice-rooms") {
				const rooms = event.rooms || event.voiceRooms || {};
				setVoiceRooms((prev) => {
					const next = { study: [], lounge: [], gaming: [], ...prev };
					for (const r of VOICE_ROOMS) {
						if (Array.isArray(rooms[r.id])) {
							next[r.id] = rooms[r.id].map((p) => ({
								...resolveUser(p.userId || p.id, p.user || p),
								userId: p.userId || p.id,
								muted: !!p.muted,
								screenSharing: !!p.screenSharing,
							}));
						}
					}
					return next;
				});

				// Connect to peers in our active room
				const curRoom = activeRoomRef.current;
				if (curRoom && Array.isArray(rooms[curRoom]) && myId) {
					const activePeers = new Set();
					for (const p of rooms[curRoom]) {
						const pid = p.userId || p.id;
						if (!pid || pid === myId) continue;
						activePeers.add(pid);
						if (!peersRef.current.has(pid) && myId < pid) {
							negotiateWithPeer(pid);
						}
					}
					for (const existingPid of [...peersRef.current.keys()]) {
						if (!activePeers.has(existingPid)) closePeer(existingPid);
					}
				}
			} else if (type === "voice-join") {
				const roomId = event.roomId;
				const userId = event.userId || event.user?.id;
				if (!roomId || !userId) return;
				const entry = {
					...resolveUser(userId, event.user),
					userId,
					muted: !!event.muted,
					screenSharing: !!event.screenSharing,
				};
				setVoiceRooms((prev) => {
					const next = { ...prev };
					for (const r of VOICE_ROOMS) {
						next[r.id] = (next[r.id] || []).filter((p) => p.userId !== userId);
					}
					next[roomId] = [...(next[roomId] || []), entry];
					return next;
				});
				if (activeRoomRef.current === roomId && myId && userId !== myId && myId < userId) {
					negotiateWithPeer(userId);
				}
			} else if (type === "voice-leave") {
				const userId = event.userId || event.user?.id;
				if (!userId) return;
				setVoiceRooms((prev) => {
					const next = { ...prev };
					for (const r of VOICE_ROOMS) {
						next[r.id] = (next[r.id] || []).filter((p) => p.userId !== userId);
					}
					return next;
				});
				if (userId !== myId) closePeer(userId);
			} else if (type === "voice-update") {
				const userId = event.userId;
				if (!userId) return;
				setVoiceRooms((prev) => {
					const next = { ...prev };
					for (const r of VOICE_ROOMS) {
						next[r.id] = (next[r.id] || []).map((p) =>
							p.userId === userId
								? {
									...p,
									...(event.muted !== undefined ? { muted: !!event.muted } : {}),
									...(event.screenSharing !== undefined ? { screenSharing: !!event.screenSharing } : {}),
								}
								: p
						);
					}
					return next;
				});
			} else if (type === "webrtc-signal") {
				const fromId = event.fromUserId || event.userId;
				const signal = event.signal;
				if (!fromId || fromId === myId || !signal) return;

				const pc = createPeerConnection(fromId);
				try {
					if (signal.sdp) {
						await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
						const queued = pendingIceRef.current.get(fromId) || [];
						pendingIceRef.current.delete(fromId);
						for (const cand of queued) {
							try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch {}
						}
						if (signal.sdp.type === "offer") {
							const answer = await pc.createAnswer();
							await pc.setLocalDescription(answer);
							sendSignal(fromId, { sdp: pc.localDescription });
						}
					} else if (signal.candidate) {
						if (pc.remoteDescription) {
							await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
						} else {
							const arr = pendingIceRef.current.get(fromId) || [];
							arr.push(signal.candidate);
							pendingIceRef.current.set(fromId, arr);
						}
					}
				} catch {}
			} else if (type === "dm-call") {
				const fromId = event.fromUserId || event.userId;
				if (!fromId || fromId === myId) return;
				const action = event.action;
				const peerUser = resolveUser(fromId, event.user);

				if (action === "ring") {
					if (dmCallRef.current.status === "idle") {
						setDmCall({
							status: "incoming",
							peerId: fromId,
							peerUser,
							callId: event.callId || null,
							startedAt: null,
						});
					}
				} else if (action === "accept") {
					if (dmCallRef.current.peerId === fromId) {
						setDmCall((prev) => ({ ...prev, status: "active", startedAt: Date.now() }));
						await ensureLocalAudio();
						await negotiateWithPeer(fromId);
					}
				} else if (action === "decline" || action === "end" || action === "hangup") {
					if (dmCallRef.current.peerId === fromId) {
						endDmCall(false);
					}
				}
			} else if (type === "disconnected") {
				closeAllPeers();
			}
		});

		return () => {
			unsub();
		};
	}, [closeAllPeers, closePeer, createPeerConnection, endDmCall, ensureLocalAudio, negotiateWithPeer, resolveUser, sendSignal]);

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			if (activeRoomRef.current) {
				chatRealtime.send({ type: "voice-leave", roomId: activeRoomRef.current });
			}
			closeAllPeers();
			stopLocalScreen();
			stopLocalAudio();
		};
	}, [closeAllPeers, stopLocalAudio, stopLocalScreen]);

	return {
		voiceRooms,
		activeRoomId,
		muted,
		screenSharing,
		localScreenStream,
		remoteAudioStreams,
		remoteScreenStreams,
		voiceError,
		clearVoiceError: () => setVoiceError(""),
		dmCall,
		joinVoiceRoom,
		leaveVoiceRoom,
		toggleMute,
		toggleScreenShare,
		startDmCall,
		acceptDmCall,
		declineDmCall,
		endDmCall,
	};
}

/**
 * Hidden <audio> elements for all remote peers + optional screen share preview stage.
 */
export function VoiceMediaRenderer({
	remoteAudioStreams,
	remoteScreenStreams,
	localScreenStream,
	onStopScreenShare,
}) {
	const screenEntries = Object.entries(remoteScreenStreams || {});
	const hasAnyScreen = Boolean(localScreenStream) || screenEntries.length > 0;

	return (
		<>
			{/* Hidden remote audio playback */}
			<div style={{ display: "none" }} aria-hidden="true">
				{Object.entries(remoteAudioStreams || {}).map(([peerId, stream]) => (
					<RemoteAudio key={peerId} stream={stream} />
				))}
			</div>

			{/* Screen share stage when someone is sharing */}
			{hasAnyScreen && (
				<div className="c2-voice-stage">
					{localScreenStream && (
						<div className="c2-voice-screen-card">
							<RemoteVideo stream={localScreenStream} muted />
							<div className="c2-voice-screen-label">
								<span>Your Screen</span>
								<button className="c2-voice-stage-stop" onClick={onStopScreenShare}>
									Stop Sharing
								</button>
							</div>
						</div>
					)}
					{screenEntries.map(([peerId, stream]) => (
						<div key={peerId} className="c2-voice-screen-card">
							<RemoteVideo stream={stream} muted={false} />
							<div className="c2-voice-screen-label">
								<span>{peerId} (Screen)</span>
							</div>
						</div>
					))}
				</div>
			)}
		</>
	);
}

function RemoteAudio({ stream }) {
	const ref = useRef(null);
	useEffect(() => {
		if (ref.current && stream) {
			ref.current.srcObject = stream;
		}
	}, [stream]);
	return <audio ref={ref} autoPlay playsInline />;
}

function RemoteVideo({ stream, muted }) {
	const ref = useRef(null);
	useEffect(() => {
		if (ref.current && stream) {
			ref.current.srcObject = stream;
		}
	}, [stream]);
	return <video ref={ref} autoPlay playsInline muted={muted} className="c2-voice-screen-video" />;
}

/**
 * Discord-style "Voice Connected" bar rendered above the bottom user dock in ChatSidebar.
 */
export function VoiceConnectedBar({
	activeRoomId,
	dmCall,
	muted,
	screenSharing,
	onToggleMute,
	onToggleScreenShare,
	onDisconnect,
}) {
	const isRoom = Boolean(activeRoomId);
	const isDm = dmCall?.status === "active" || dmCall?.status === "outgoing";
	if (!isRoom && !isDm) return null;

	const room = VOICE_ROOMS.find((r) => r.id === activeRoomId);
	const label = isRoom
		? `${room?.name || activeRoomId} / MathLab`
		: `${dmCall.peerUser?.displayName || dmCall.peerUser?.name || "DM Call"}`;

	return (
		<div className="c2-voice-bar">
			<div className="c2-voice-bar-info">
				<div className="c2-voice-bar-status">
					<span className="c2-voice-signal-dot" />
					<span>{dmCall?.status === "outgoing" ? "Calling…" : "Voice Connected"}</span>
				</div>
				<div className="c2-voice-bar-sub">{label}</div>
			</div>
			<div className="c2-voice-bar-actions">
				<button
					className={`c2-voice-ctrl-btn${muted ? " active-danger" : ""}`}
					onClick={onToggleMute}
					title={muted ? "Unmute Mic" : "Mute Mic"}
				>
					<Icon name={muted ? "mute" : "mic"} size={16} />
				</button>
				<button
					className={`c2-voice-ctrl-btn${screenSharing ? " active-green" : ""}`}
					onClick={onToggleScreenShare}
					title={screenSharing ? "Stop Screen Share" : "Share Screen"}
				>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
						<path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/>
					</svg>
				</button>
				<button
					className="c2-voice-ctrl-btn danger"
					onClick={onDisconnect}
					title="Disconnect"
				>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
						<path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 0 1-.29-.7c0-.28.11-.53.29-.71C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.67c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 0 0-2.67-1.85.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/>
					</svg>
				</button>
			</div>
		</div>
	);
}

/**
 * Incoming / Outgoing / Active 1-on-1 DM Call banner rendered at the top of the main area.
 */
export function DmCallBanner({
	dmCall,
	muted,
	screenSharing,
	onAccept,
	onDecline,
	onEnd,
	onToggleMute,
	onToggleScreenShare,
}) {
	const [elapsed, setElapsed] = useState(0);

	useEffect(() => {
		if (dmCall?.status !== "active" || !dmCall.startedAt) {
			setElapsed(0);
			return;
		}
		setElapsed(Math.floor((Date.now() - dmCall.startedAt) / 1000));
		const t = setInterval(() => {
			setElapsed(Math.floor((Date.now() - dmCall.startedAt) / 1000));
		}, 1000);
		return () => clearInterval(t);
	}, [dmCall?.status, dmCall?.startedAt]);

	if (!dmCall || dmCall.status === "idle") return null;

	const peer = dmCall.peerUser;
	const name = peer?.displayName || peer?.name || dmCall.peerId || "User";
	const initials = (name[0] || "?").toUpperCase();
	const color = colorFor(peer?.name || name);

	return (
		<div className={`c2-dm-call-bar ${dmCall.status}`}>
			<div className="c2-dm-call-user">
				<div className="c2-dm-avatar" style={{ width: 32, height: 32, fontSize: 13 }}>
					{peer?.avatarFileId
						? <img src={fileUrl(peer.avatarFileId)} alt="" />
						: <span style={{ color }}>{initials}</span>
					}
				</div>
				<div>
					<div className="c2-dm-call-name">{name}</div>
					<div className="c2-dm-call-state">
						{dmCall.status === "incoming" && "Incoming voice call…"}
						{dmCall.status === "outgoing" && "Ringing…"}
						{dmCall.status === "active" && `In call · ${formatCallDuration(elapsed)}`}
					</div>
				</div>
			</div>

			<div className="c2-dm-call-actions">
				{dmCall.status === "incoming" ? (
					<>
						<button className="c2-btn-success" onClick={onAccept}>
							Accept
						</button>
						<button className="c2-btn-danger" onClick={onDecline}>
							Decline
						</button>
					</>
				) : (
					<>
						<button
							className={`c2-voice-ctrl-btn${muted ? " active-danger" : ""}`}
							onClick={onToggleMute}
							title={muted ? "Unmute" : "Mute"}
						>
							<Icon name={muted ? "mute" : "mic"} size={16} />
						</button>
						{dmCall.status === "active" && (
							<button
								className={`c2-voice-ctrl-btn${screenSharing ? " active-green" : ""}`}
								onClick={onToggleScreenShare}
								title={screenSharing ? "Stop Screen Share" : "Share Screen"}
							>
								<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
									<path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h7v2H8v2h8v-2h-2v-2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/>
								</svg>
							</button>
						)}
						<button className="c2-btn-danger" onClick={onEnd}>
							End Call
						</button>
					</>
				)}
			</div>
		</div>
	);
}
