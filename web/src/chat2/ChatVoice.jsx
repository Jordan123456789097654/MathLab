import { useState, useEffect, useRef, useCallback } from "react";
import { chatRealtime } from "./ChatRealtime.js";
import { Icon } from "../components/Icons.jsx";
import "./ChatVoice.css";
import { VoiceHangoutDock, voiceExtrasActions, useVoiceExtrasState } from "./ChatVoiceExtras.jsx";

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
	const [micDevices, setMicDevices] = useState([]);
	const [selectedMicId, setSelectedMicId] = useState("");
	const [noiseSuppression, setNoiseSuppression] = useState(true);
	const [pttEnabled, setPttEnabled] = useState(false);
	const [pttActive, setPttActive] = useState(false);
	const [peerVolumes, setPeerVolumes] = useState({}); // { peerId: 0..200 }

	// 1-on-1 DM Call state: { status: 'idle'|'outgoing'|'incoming'|'active', peerId, peerUser, callId, startedAt }
	const [dmCall, setDmCall] = useState({ status: "idle", peerId: null, peerUser: null, callId: null, startedAt: null });

	const peersRef = useRef(new Map()); // peerId -> RTCPeerConnection
	const pendingIceRef = useRef(new Map()); // peerId -> RTCIceCandidateInit[]
	const localAudioRef = useRef(null);
	const rawMicStreamRef = useRef(null);
	const micAudioCtxRef = useRef(null);
	const localScreenRef = useRef(null);
	const activeRoomRef = useRef(activeRoomId);
	const mutedRef = useRef(muted);
	const screenSharingRef = useRef(screenSharing);
	const dmCallRef = useRef(dmCall);
	const meRef = useRef(me);
	const selectedMicIdRef = useRef(selectedMicId);
	const noiseSuppressionRef = useRef(noiseSuppression);
	const pttEnabledRef = useRef(pttEnabled);
	const pttActiveRef = useRef(pttActive);

	useEffect(() => { activeRoomRef.current = activeRoomId; }, [activeRoomId]);
	useEffect(() => { mutedRef.current = muted; }, [muted]);
	useEffect(() => { screenSharingRef.current = screenSharing; }, [screenSharing]);
	useEffect(() => { dmCallRef.current = dmCall; }, [dmCall]);
	useEffect(() => { meRef.current = me; }, [me]);
	useEffect(() => { selectedMicIdRef.current = selectedMicId; }, [selectedMicId]);
	useEffect(() => { noiseSuppressionRef.current = noiseSuppression; }, [noiseSuppression]);
	useEffect(() => { pttEnabledRef.current = pttEnabled; }, [pttEnabled]);
	useEffect(() => { pttActiveRef.current = pttActive; }, [pttActive]);
	useEffect(() => {
		voiceExtrasActions.syncContext({
			activeRoomId,
			dmCallActive: dmCall?.status === "active",
			me,
		});
	}, [activeRoomId, dmCall?.status, me]);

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
		if (rawMicStreamRef.current) {
			rawMicStreamRef.current.getTracks().forEach((t) => {
				try { t.stop(); } catch {}
			});
			rawMicStreamRef.current = null;
		}
		if (micAudioCtxRef.current) {
			try { micAudioCtxRef.current.close(); } catch {}
			micAudioCtxRef.current = null;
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

	const refreshMicDevices = useCallback(async () => {
		try {
			if (!navigator.mediaDevices?.enumerateDevices) return;
			const devs = await navigator.mediaDevices.enumerateDevices();
			const inputs = devs.filter((d) => d.kind === "audioinput");
			setMicDevices(inputs);
			if (!selectedMicIdRef.current && inputs.length > 0 && inputs[0].deviceId) {
				setSelectedMicId(inputs[0].deviceId);
			}
		} catch {}
	}, []);

	useEffect(() => {
		refreshMicDevices();
		const md = navigator.mediaDevices;
		if (md?.addEventListener) {
			md.addEventListener("devicechange", refreshMicDevices);
			return () => md.removeEventListener("devicechange", refreshMicDevices);
		}
	}, [refreshMicDevices]);

	const buildProcessedMicStream = useCallback(async (micIdOverride, nsOverride) => {
		const micId = micIdOverride !== undefined ? micIdOverride : selectedMicIdRef.current;
		const useNs = nsOverride !== undefined ? nsOverride : noiseSuppressionRef.current;
		const rawStream = await navigator.mediaDevices.getUserMedia({
			audio: {
				...(micId ? { deviceId: { exact: micId } } : {}),
				echoCancellation: true,
				noiseSuppression: useNs,
				autoGainControl: true,
			},
		});
		rawMicStreamRef.current = rawStream;
		refreshMicDevices();

		const AudioCtx = window.AudioContext || window.webkitAudioContext;
		let outputStream = rawStream;
		if (useNs && AudioCtx) {
			try {
				const ctx = new AudioCtx();
				if (ctx.state === "suspended") {
					ctx.resume().catch(() => {});
				}
				const source = ctx.createMediaStreamSource(rawStream);
				const highpass = ctx.createBiquadFilter();
				highpass.type = "highpass";
				highpass.frequency.value = 100;

				const compressor = ctx.createDynamicsCompressor();
				compressor.threshold.value = -30;
				compressor.knee.value = 20;
				compressor.ratio.value = 6;
				compressor.attack.value = 0.003;
				compressor.release.value = 0.25;

				const dest = ctx.createMediaStreamDestination();
				source.connect(highpass);
				highpass.connect(compressor);
				compressor.connect(dest);

				micAudioCtxRef.current = ctx;
				outputStream = dest.stream;
			} catch {
				outputStream = rawStream;
			}
		}

		const shouldTransmit = pttEnabledRef.current ? pttActiveRef.current : !mutedRef.current;
		outputStream.getAudioTracks().forEach((t) => {
			t.enabled = shouldTransmit;
		});
		localAudioRef.current = outputStream;
		return outputStream;
	}, [refreshMicDevices]);

	const ensureLocalAudio = useCallback(async () => {
		if (localAudioRef.current) return localAudioRef.current;
		try {
			return await buildProcessedMicStream();
		} catch (err) {
			setVoiceError("Microphone unavailable: " + (err?.message || "Permission denied"));
			setMuted(true);
			return null;
		}
	}, [buildProcessedMicStream]);

	const replaceLocalAudioTrack = useCallback(async (micIdOverride, nsOverride) => {
		if (!localAudioRef.current) return;
		stopLocalAudio();
		try {
			const newStream = await buildProcessedMicStream(micIdOverride, nsOverride);
			const [newTrack] = newStream.getAudioTracks();
			if (newTrack) {
				for (const pc of peersRef.current.values()) {
					const sender = pc.getSenders().find((s) => s.track?.kind === "audio");
					if (sender) {
						try { await sender.replaceTrack(newTrack); } catch {}
					}
				}
			}
		} catch (err) {
			setVoiceError("Failed to switch microphone: " + (err?.message || "Unavailable"));
		}
	}, [buildProcessedMicStream, stopLocalAudio]);

	const selectMic = useCallback(async (deviceId) => {
		setSelectedMicId(deviceId);
		selectedMicIdRef.current = deviceId;
		if (localAudioRef.current) {
			await replaceLocalAudioTrack(deviceId, noiseSuppressionRef.current);
		}
	}, [replaceLocalAudioTrack]);

	const toggleNoiseSuppression = useCallback(async () => {
		const next = !noiseSuppressionRef.current;
		setNoiseSuppression(next);
		noiseSuppressionRef.current = next;
		if (localAudioRef.current) {
			await replaceLocalAudioTrack(selectedMicIdRef.current, next);
		}
	}, [replaceLocalAudioTrack]);

	const setPeerVolume = useCallback((peerId, vol) => {
		const clamped = Math.max(0, Math.min(200, Number(vol) || 0));
		setPeerVolumes((prev) => ({ ...prev, [peerId]: clamped }));
	}, []);

	const sendVoiceMuteUpdate = useCallback((isMuted) => {
		if (activeRoomRef.current) {
			chatRealtime.send({
				type: "voice-update",
				roomId: activeRoomRef.current,
				muted: isMuted,
				screenSharing: screenSharingRef.current,
			});
		} else if (dmCallRef.current.status === "active" && dmCallRef.current.peerId) {
			chatRealtime.send({
				type: "voice-update",
				toUserId: dmCallRef.current.peerId,
				muted: isMuted,
				screenSharing: screenSharingRef.current,
			});
		}
	}, []);

	const togglePtt = useCallback(() => {
		const next = !pttEnabledRef.current;
		setPttEnabled(next);
		pttEnabledRef.current = next;
		setPttActive(false);
		pttActiveRef.current = false;
		const effectiveMuted = next ? true : mutedRef.current;
		if (localAudioRef.current) {
			localAudioRef.current.getAudioTracks().forEach((t) => {
				t.enabled = !effectiveMuted;
			});
		}
		sendVoiceMuteUpdate(effectiveMuted);
	}, [sendVoiceMuteUpdate]);

	// Push-to-Talk keyboard listener (hold Space or V to transmit when enabled)
	useEffect(() => {
		if (!pttEnabled) return;
		const isVoiceActive = () => Boolean(activeRoomRef.current) || dmCallRef.current.status === "active";
		const isEditable = (el) => {
			if (!el) return false;
			const tag = el.tagName;
			return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
		};

		const onKeyDown = (e) => {
			if (e.code !== "Space" && e.code !== "KeyV") return;
			if (!isVoiceActive() || isEditable(document.activeElement)) return;
			e.preventDefault();
			if (pttActiveRef.current) return;
			setPttActive(true);
			pttActiveRef.current = true;
			if (localAudioRef.current) {
				localAudioRef.current.getAudioTracks().forEach((t) => { t.enabled = true; });
			}
			sendVoiceMuteUpdate(false);
		};

		const releasePtt = () => {
			if (!pttActiveRef.current) return;
			setPttActive(false);
			pttActiveRef.current = false;
			if (localAudioRef.current) {
				localAudioRef.current.getAudioTracks().forEach((t) => { t.enabled = false; });
			}
			sendVoiceMuteUpdate(true);
		};

		const onKeyUp = (e) => {
			if (e.code !== "Space" && e.code !== "KeyV") return;
			releasePtt();
		};

		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", releasePtt);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", releasePtt);
		};
	}, [pttEnabled, sendVoiceMuteUpdate]);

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
			for (const track of localScreenRef.current.getTracks()) {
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
				if (stream.getVideoTracks().length > 0) {
					setRemoteScreenStreams((prev) => ({ ...prev, [peerId]: stream }));
				} else {
					setRemoteAudioStreams((prev) => ({ ...prev, [peerId]: stream }));
				}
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
			for (const track of oldStream.getTracks()) {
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
			const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
			localScreenRef.current = stream;
			setLocalScreenStream(stream);
			setScreenSharing(true);
			screenSharingRef.current = true;

			const [videoTrack] = stream.getVideoTracks();
			if (videoTrack) {
				videoTrack.onended = () => {
					stopScreenShare();
				};
			}
			for (const track of stream.getTracks()) {
				for (const pc of peersRef.current.values()) {
					pc.addTrack(track, stream);
				}
			}
			for (const peerId of peersRef.current.keys()) {
				await negotiateWithPeer(peerId);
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
		micDevices,
		selectedMicId,
		noiseSuppression,
		pttEnabled,
		pttActive,
		peerVolumes,
		selectMic,
		toggleNoiseSuppression,
		togglePtt,
		setPeerVolume,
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
	peerVolumes = {},
	onStopScreenShare,
}) {
	const screenEntries = Object.entries(remoteScreenStreams || {});
	const allScreens = [
		...(localScreenStream ? [{ id: "__local__", label: "Your Screen", stream: localScreenStream, isLocal: true }] : []),
		...screenEntries.map(([peerId, stream]) => ({ id: peerId, label: `${peerId} (Screen)`, stream, isLocal: false })),
	];
	const [spotlightId, setSpotlightId] = useState(null);
	const [isFullscreen, setIsFullscreen] = useState(false);
	const spotlightRef = useRef(null);

	useEffect(() => {
		if (allScreens.length === 0) {
			setSpotlightId(null);
			return;
		}
		if (!spotlightId || !allScreens.some((s) => s.id === spotlightId)) {
			setSpotlightId(allScreens[0].id);
		}
	}, [allScreens.length, localScreenStream, remoteScreenStreams]);

	useEffect(() => {
		const onFsChange = () => {
			setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === spotlightRef.current));
		};
		document.addEventListener("fullscreenchange", onFsChange);
		return () => document.removeEventListener("fullscreenchange", onFsChange);
	}, []);

	const toggleFullscreen = async () => {
		const el = spotlightRef.current;
		if (!el) return;
		try {
			if (document.fullscreenElement === el) {
				await document.exitFullscreen();
			} else {
				await el.requestFullscreen();
			}
		} catch {}
	};

	const activeScreen = allScreens.find((s) => s.id === spotlightId) || allScreens[0] || null;

	return (
		<>
			{/* Hidden remote audio playback */}
			<div style={{ display: "none" }} aria-hidden="true">
				{Object.entries(remoteAudioStreams || {}).map(([peerId, stream]) => (
					<RemoteAudio key={peerId} stream={stream} volume={peerVolumes[peerId] ?? 100} />
				))}
			</div>

			{/* Spotlight Screen Share Stage */}
			{activeScreen && (
				<div className="c2-voice-stage-spotlight">
					<div className="c2-voice-spotlight-main" ref={spotlightRef}>
						<RemoteVideo stream={activeScreen.stream} muted={activeScreen.isLocal} />
						<div className="c2-voice-spotlight-overlay">
							<div className="c2-voice-spotlight-badge">
								<span className="c2-voice-spotlight-dot" />
								<span>{activeScreen.label}</span>
							</div>
							<div className="c2-voice-spotlight-actions">
								<button
									type="button"
									className="c2-voice-stage-btn"
									onClick={toggleFullscreen}
									title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
								>
									{isFullscreen ? "⤢ Exit Fullscreen" : "⛶ Fullscreen"}
								</button>
								{activeScreen.isLocal && (
									<button
										type="button"
										className="c2-voice-stage-btn danger"
										onClick={onStopScreenShare}
									>
										Stop Sharing
									</button>
								)}
							</div>
						</div>
					</div>

					{allScreens.length > 1 && (
						<div className="c2-voice-spotlight-thumbs">
							{allScreens.map((scr) => (
								<button
									key={scr.id}
									type="button"
									className={`c2-voice-thumb-btn${scr.id === activeScreen.id ? " active" : ""}`}
									onClick={() => setSpotlightId(scr.id)}
									title={`Spotlight ${scr.label}`}
								>
									<RemoteVideo stream={scr.stream} muted />
									<span className="c2-voice-thumb-label">{scr.label}</span>
								</button>
							))}
						</div>
					)}
				</div>
			)}

			{/* Voice Room Hangouts: Watch Together, Lo-Fi Bot, Soundboard, Live Captions (CC) */}
			<VoiceHangoutDock />
		</>
	);
}

function RemoteAudio({ stream, volume = 100 }) {
	const ref = useRef(null);
	const gainRef = useRef(null);
	const ctxRef = useRef(null);

	useEffect(() => {
		if (!stream) return;
		const AudioCtx = window.AudioContext || window.webkitAudioContext;
		if (AudioCtx) {
			try {
				const ctx = new AudioCtx();
				if (ctx.state === "suspended") ctx.resume().catch(() => {});
				const src = ctx.createMediaStreamSource(stream);
				const gain = ctx.createGain();
				gain.gain.value = Math.max(0, Math.min(2, volume / 100));
				src.connect(gain);
				gain.connect(ctx.destination);
				ctxRef.current = ctx;
				gainRef.current = gain;
				if (ref.current) {
					ref.current.srcObject = stream;
					ref.current.muted = true;
				}
				return () => {
					gainRef.current = null;
					try { ctx.close(); } catch {}
					ctxRef.current = null;
				};
			} catch {}
		}
		if (ref.current) {
			ref.current.srcObject = stream;
			ref.current.muted = false;
			ref.current.volume = Math.max(0, Math.min(1, volume / 100));
		}
	}, [stream]);

	useEffect(() => {
		if (gainRef.current) {
			gainRef.current.gain.value = Math.max(0, Math.min(2, volume / 100));
		} else if (ref.current) {
			ref.current.volume = Math.max(0, Math.min(1, volume / 100));
		}
	}, [volume]);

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
	micDevices = [],
	selectedMicId = "",
	noiseSuppression = true,
	pttEnabled = false,
	pttActive = false,
	onSelectMic,
	onToggleNoiseSuppression,
	onTogglePtt,
	onToggleMute,
	onToggleScreenShare,
	onDisconnect,
}) {
	const [showSettings, setShowSettings] = useState(false);
	const extras = useVoiceExtrasState();
	const isRoom = Boolean(activeRoomId);
	const isDm = dmCall?.status === "active" || dmCall?.status === "outgoing";
	if (!isRoom && !isDm) return null;

	const room = VOICE_ROOMS.find((r) => r.id === activeRoomId);
	const label = isRoom
		? `${room?.name || activeRoomId} / MathLab`
		: `${dmCall.peerUser?.displayName || dmCall.peerUser?.name || "DM Call"}`;

	return (
		<div className="c2-voice-bar-wrap" style={{ position: "relative" }}>
			{showSettings && (
				<div className="c2-voice-settings-popover">
					<div className="c2-voice-settings-title">
						<span>Voice Settings</span>
						<button type="button" onClick={() => setShowSettings(false)} title="Close">
							<Icon name="close" size={14} />
						</button>
					</div>
					<div className="c2-voice-setting-row">
						<label>Microphone</label>
						<select
							className="c2-form-input"
							value={selectedMicId}
							onChange={(e) => onSelectMic?.(e.target.value)}
						>
							{micDevices.length === 0 && <option value="">Default Microphone</option>}
							{micDevices.map((d, i) => (
								<option key={d.deviceId || i} value={d.deviceId}>
									{d.label || `Microphone ${i + 1}`}
								</option>
							))}
						</select>
					</div>
					<label className="c2-voice-setting-check">
						<input
							type="checkbox"
							checked={noiseSuppression}
							onChange={() => onToggleNoiseSuppression?.()}
						/>
						<span>Noise Gate (100Hz) &amp; Compressor</span>
					</label>
					<label className="c2-voice-setting-check">
						<input
							type="checkbox"
							checked={pttEnabled}
							onChange={() => onTogglePtt?.()}
						/>
						<span>Push-to-Talk (Hold Space or V)</span>
					</label>
				</div>
			)}
			<div className="c2-voice-bar">
				<div className="c2-voice-bar-info">
					<div className="c2-voice-bar-status">
						<span className={`c2-voice-signal-dot${pttEnabled && pttActive ? " ptt-tx" : ""}`} />
						<span>
							{dmCall?.status === "outgoing"
								? "Calling…"
								: pttEnabled
								? (pttActive ? "PTT: Transmitting" : "PTT: Hold Space / V")
								: "Voice Connected"}
						</span>
					</div>
					<div className="c2-voice-bar-sub">{label}</div>
				</div>
				<div className="c2-voice-bar-actions">
					<button
						className={`c2-voice-ctrl-btn${pttEnabled ? (pttActive ? " active-green" : " active-ptt") : ""}`}
						onClick={onTogglePtt}
						title={pttEnabled ? "Push-to-Talk Enabled (Hold Space/V)" : "Enable Push-to-Talk"}
					>
						PTT
					</button>
					<button
						className={`c2-voice-ctrl-btn${showSettings ? " active-green" : ""}`}
						onClick={() => setShowSettings((v) => !v)}
						title="Voice Settings (Mic & Noise Gate)"
					>
						<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
							<path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
						</svg>
					</button>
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
			<div className="c2-voice-bar-extras">
				<button
					type="button"
					className={`c2-voice-extra-btn${extras.activePanel === "watch" ? " active" : ""}`}
					onClick={() => voiceExtrasActions.togglePanel("watch")}
					title="Watch Together"
				>
					📺 Watch
				</button>
				<button
					type="button"
					className={`c2-voice-extra-btn${extras.activePanel === "lofi" ? " active" : extras.lofi.playing ? " active-green" : ""}`}
					onClick={() => voiceExtrasActions.togglePanel("lofi")}
					title="Lo-Fi Radio Bot"
				>
					🎧 Lo-Fi
				</button>
				<button
					type="button"
					className={`c2-voice-extra-btn${extras.activePanel === "soundboard" ? " active" : ""}`}
					onClick={() => voiceExtrasActions.togglePanel("soundboard")}
					title="Soundboard"
				>
					🎛️ SFX
				</button>
				<button
					type="button"
					className={`c2-voice-extra-btn${extras.captions.enabled ? " active-green" : ""}`}
					onClick={() => voiceExtrasActions.toggleCaptions()}
					title="Live Subtitles (CC)"
				>
					CC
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
