import { useState, useRef, useEffect } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

export const STATUS_PRESETS = [
	{ id: "Online", label: "Online", color: "#23a55a" },
	{ id: "In Class", label: "In Class", color: "#f0b232" },
	{ id: "Studying", label: "Studying", color: "#5865f2" },
	{ id: "Do Not Disturb", label: "Do Not Disturb", color: "#f23f43" },
];

export const BANNER_SWATCHES = [
	"#5865f2",
	"#3ba55d",
	"#eb459e",
	"#faa61a",
	"#ed4245",
	"#00a8fc",
	"#9b59b6",
	"#2b2d31",
];

export function statusColorOf(preset) {
	const found = STATUS_PRESETS.find((p) => p.id === preset || p.label === preset);
	return found ? found.color : "#23a55a";
}

export const DEFAULT_FLAIR_CATALOG = [
	{ id: "frame-neon", slot: "frame", name: "Neon Pulse", desc: "Glowing electric indigo ring", className: "c2-flair-frame-neon", icon: "💠" },
	{ id: "frame-gold", slot: "frame", name: "Cyber Gold", desc: "Precious gold halo", className: "c2-flair-frame-gold", icon: "👑" },
	{ id: "frame-emerald", slot: "frame", name: "Emerald Aura", desc: "Vibrant green energy ring", className: "c2-flair-frame-emerald", icon: "❇️" },
	{ id: "frame-crimson", slot: "frame", name: "Crimson Flame", desc: "Fiery red-orange border", className: "c2-flair-frame-crimson", icon: "🔥" },
	{ id: "plate-shimmer", slot: "nameplate", name: "Gradient Shimmer", desc: "Animated prism username", className: "c2-flair-plate-shimmer", icon: "✨" },
	{ id: "plate-galaxy", slot: "nameplate", name: "Galaxy Drift", desc: "Cosmic violet-cyan gradient", className: "c2-flair-plate-galaxy", icon: "🌌" },
	{ id: "plate-cyber", slot: "nameplate", name: "Cyber Glitch", desc: "Electric neon text glow", className: "c2-flair-plate-cyber", icon: "⚡" },
	{ id: "badge-arcade", slot: "badge", name: "Arcade Champ", desc: "Multiplayer lobby contender", icon: "🏆", color: "#faa61a" },
	{ id: "badge-bughunter", slot: "badge", name: "Bug Hunter", desc: "Sharp-eyed issue spotter", icon: "🐛", color: "#23a55a" },
	{ id: "badge-wizard", slot: "badge", name: "Math Wizard", desc: "Master of /calc & equations", icon: "🧙", color: "#9b59b6" },
	{ id: "badge-nightowl", slot: "badge", name: "Night Owl", desc: "Late-night study regular", icon: "🦉", color: "#00a8fc" },
];

export function getFlairMeta(user) {
	if (!user) return { frameClass: "", nameplateClass: "", badge: null };
	const eq = user.equippedFlair || user.flair || {};
	const frameId = eq.frameId || user.flairFrame || "";
	const nameplateId = eq.nameplateId || user.flairNameplate || "";
	const badgeId = eq.badgeId || user.flairBadge || "";
	const frameItem = DEFAULT_FLAIR_CATALOG.find((x) => x.id === frameId && x.slot === "frame");
	const plateItem = DEFAULT_FLAIR_CATALOG.find((x) => x.id === nameplateId && x.slot === "nameplate");
	const badgeItem = DEFAULT_FLAIR_CATALOG.find((x) => x.id === badgeId && x.slot === "badge")
		|| (badgeId ? { id: badgeId, name: badgeId, icon: "⭐", color: "#5865f2" } : null);
	return {
		frameClass: frameItem?.className || (frameId ? `c2-flair-${frameId}` : ""),
		nameplateClass: plateItem?.className || (nameplateId ? `c2-flair-${nameplateId}` : ""),
		badge: badgeItem,
	};
}

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

export function ProfileBanner({ bannerColor = "#5865f2", bannerFileId = null, height = 92, className = "", children }) {
	const [imgFailed, setImgFailed] = useState(false);
	useEffect(() => { setImgFailed(false); }, [bannerFileId]);
	const hasImg = Boolean(bannerFileId && !imgFailed);
	const bg = `linear-gradient(135deg, ${bannerColor || "#5865f2"}dd 0%, #101626 100%)`;

	return (
		<div
			className={className}
			style={{
				position: "relative",
				height,
				width: "100%",
				overflow: "hidden",
				background: bg,
			}}
		>
			{hasImg ? (
				<img
					src={`${BASE}/files/${bannerFileId}`}
					alt=""
					onError={() => setImgFailed(true)}
					style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
				/>
			) : (
				<div
					aria-hidden="true"
					style={{
						position: "absolute",
						inset: 0,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						backgroundImage: "radial-gradient(circle at 80% 25%, rgba(255,255,255,0.16), transparent 48%), linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
						backgroundSize: "100% 100%, 24px 24px, 24px 24px",
						pointerEvents: "none",
					}}
				>
					<div style={{ display: "inline-flex", alignItems: "center", gap: 6, opacity: 0.28, fontFamily: "system-ui, sans-serif", fontWeight: 800, fontSize: 18, letterSpacing: "-0.3px", color: "#fff" }}>
						<span>MathLab</span>
						<span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 5, background: "rgba(255,255,255,0.22)", letterSpacing: "0.06em" }}>OS</span>
					</div>
				</div>
			)}
			{children}
		</div>
	);
}

function AvatarCropModal({ src, fileName, mode = "avatar", onCancel, onApply, onUseOriginal, busy }) {
	const canvasRef = useRef(null);
	const imgRef = useRef(null);
	const dragRef = useRef(null);
	const [loaded, setLoaded] = useState(false);
	const [zoom, setZoom] = useState(1);
	const [rotation, setRotation] = useState(0);
	const [offset, setOffset] = useState({ x: 0, y: 0 });

	const isBanner = mode === "banner";
	const VIEW_W = isBanner ? 318 : 240;
	const VIEW_H = isBanner ? 106 : 240;
	const OUT_W = isBanner ? 600 : 256;
	const OUT_H = isBanner ? 200 : 256;

	useEffect(() => {
		setLoaded(false);
		setZoom(1);
		setRotation(0);
		setOffset({ x: 0, y: 0 });
		const img = new Image();
		img.crossOrigin = "anonymous";
		img.onload = () => {
			imgRef.current = img;
			setLoaded(true);
		};
		img.src = src;
	}, [src]);

	const drawToCanvas = (canvas, outW, outH) => {
		const img = imgRef.current;
		if (!canvas || !img) return;
		const ctx = canvas.getContext("2d");
		ctx.clearRect(0, 0, outW, outH);
		ctx.fillStyle = "#1e1f22";
		ctx.fillRect(0, 0, outW, outH);

		const scaleRatio = outW / VIEW_W;
		const rotated = rotation % 180 !== 0;
		const iw = rotated ? img.height : img.width;
		const ih = rotated ? img.width : img.height;
		const baseScale = Math.max(outW / iw, outH / ih);
		const totalScale = baseScale * zoom;

		ctx.save();
		ctx.translate(outW / 2 + offset.x * scaleRatio, outH / 2 + offset.y * scaleRatio);
		ctx.rotate((rotation * Math.PI) / 180);
		ctx.scale(totalScale, totalScale);
		ctx.drawImage(img, -img.width / 2, -img.height / 2);
		ctx.restore();
	};

	useEffect(() => {
		if (!loaded) return;
		drawToCanvas(canvasRef.current, VIEW_W, VIEW_H);
	}, [loaded, zoom, rotation, offset, VIEW_W, VIEW_H]);

	const handleApply = () => {
		const out = document.createElement("canvas");
		out.width = OUT_W;
		out.height = OUT_H;
		drawToCanvas(out, OUT_W, OUT_H);
		out.toBlob((blob) => {
			if (!blob) return;
			const cleanName = (fileName || (isBanner ? "banner.png" : "avatar.png")).replace(/\.[^.]+$/, "") + ".png";
			onApply(new File([blob], cleanName, { type: "image/png" }));
		}, "image/png");
	};

	return (
		<div
			onClick={onCancel}
			style={{
				position: "fixed",
				inset: 0,
				background: "rgba(0,0,0,0.72)",
				zIndex: 1000,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				padding: 16,
			}}
		>
			<div
				onClick={(e) => e.stopPropagation()}
				style={{
					width: 360,
					maxWidth: "100%",
					background: "#2b2d31",
					border: "1px solid #3f4147",
					borderRadius: 12,
					padding: 18,
					color: "#f2f3f5",
					boxShadow: "0 18px 48px rgba(0,0,0,0.6)",
					display: "flex",
					flexDirection: "column",
					gap: 14,
				}}
			>
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
					<strong style={{ fontSize: 16 }}>{isBanner ? "Crop Banner" : "Crop Avatar"}</strong>
					<button
						type="button"
						onClick={onCancel}
						style={{ background: "none", border: "none", color: "#949ba4", cursor: "pointer" }}
					>
						<Icon name="close" size={18} />
					</button>
				</div>

				<div
					style={{
						position: "relative",
						width: VIEW_W,
						height: VIEW_H,
						margin: "0 auto",
						borderRadius: 10,
						overflow: "hidden",
						background: "#1e1f22",
						cursor: "grab",
						touchAction: "none",
					}}
					onPointerDown={(e) => {
						e.currentTarget.setPointerCapture(e.pointerId);
						dragRef.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
					}}
					onPointerMove={(e) => {
						if (!dragRef.current) return;
						setOffset({
							x: Math.max(-220, Math.min(220, e.clientX - dragRef.current.x)),
							y: Math.max(-220, Math.min(220, e.clientY - dragRef.current.y)),
						});
					}}
					onPointerUp={() => { dragRef.current = null; }}
					onPointerCancel={() => { dragRef.current = null; }}
					onWheel={(e) => {
						e.preventDefault();
						setZoom((z) => Math.max(1, Math.min(3.5, +(z + (e.deltaY < 0 ? 0.12 : -0.12)).toFixed(2))));
					}}
				>
					<canvas ref={canvasRef} width={VIEW_W} height={VIEW_H} style={{ display: "block", width: VIEW_W, height: VIEW_H }} />
					{!isBanner && (
						<div
							style={{
								position: "absolute",
								inset: 0,
								borderRadius: "50%",
								boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.55)",
								border: "2px solid rgba(255,255,255,0.65)",
								pointerEvents: "none",
							}}
						/>
					)}
				</div>

				<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
					<span style={{ fontSize: 12, color: "#949ba4" }}>Zoom</span>
					<input
						type="range"
						min={1}
						max={3.5}
						step={0.05}
						value={zoom}
						onChange={(e) => setZoom(Number(e.target.value))}
						style={{ flex: 1 }}
					/>
					<button
						type="button"
						className="c2-btn-secondary"
						style={{ padding: "4px 9px", fontSize: 12 }}
						onClick={() => setRotation((r) => (r + 90) % 360)}
					>
						Rotate
					</button>
					<button
						type="button"
						className="c2-btn-secondary"
						style={{ padding: "4px 9px", fontSize: 12 }}
						onClick={() => { setZoom(1); setRotation(0); setOffset({ x: 0, y: 0 }); }}
					>
						Reset
					</button>
				</div>

				<div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
					{onUseOriginal && (
						<button type="button" className="c2-btn-secondary" onClick={onUseOriginal} disabled={busy}>
							Use Original
						</button>
					)}
					<button type="button" className="c2-btn-secondary" onClick={onCancel} disabled={busy}>
						Cancel
					</button>
					<button type="button" className="c2-btn-primary" onClick={handleApply} disabled={!loaded || busy}>
						{busy ? "Uploading…" : "Apply & Upload"}
					</button>
				</div>
			</div>
		</div>
	);
}

export default function ChatProfile({ me, onClose, onSaved, readReceiptsEnabled = true, onToggleReadReceipts }) {
	const [profileTab, setProfileTab] = useState("profile"); // "profile" | "flair"
	const [displayName, setDisplayName] = useState(me?.displayName || "");
	const [statusPreset, setStatusPreset] = useState(me?.statusPreset || "Online");
	const [status, setStatus] = useState(me?.status || "");
	const [bio, setBio] = useState(me?.bio || "");
	const [bannerColor, setBannerColor] = useState(me?.bannerColor || "#5865f2");
	const [pronouns, setPronouns] = useState(me?.pronouns || "");
	const [avatarFileId, setAvatarFileId] = useState(me?.avatarFileId || null);
	const [bannerFileId, setBannerFileId] = useState(me?.bannerFileId || null);
	const [avatarFailed, setAvatarFailed] = useState(false);
	const [cropState, setCropState] = useState(null); // { src, file, isObjectUrl, mode }
	const [uploadingAvatar, setUploadingAvatar] = useState(false);
	const bannerInputRef = useRef(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [success, setSuccess] = useState(false);
	const avatarInputRef = useRef(null);

	// Privacy & Blocked Users state
	const [dmPolicy, setDmPolicy] = useState("everyone");
	const [friendPolicy, setFriendPolicy] = useState("everyone");
	const [readReceipts, setReadReceipts] = useState(readReceiptsEnabled);
	const [blockedUsers, setBlockedUsers] = useState([]);
	const [savingPrivacy, setSavingPrivacy] = useState(false);
	const [privacySuccess, setPrivacySuccess] = useState(false);

	// Flair Shop state
	const [flairCatalog, setFlairCatalog] = useState(DEFAULT_FLAIR_CATALOG);
	const [equippedFlair, setEquippedFlair] = useState(() => ({
		frameId: me?.equippedFlair?.frameId || me?.flairFrame || "",
		nameplateId: me?.equippedFlair?.nameplateId || me?.flairNameplate || "",
		badgeId: me?.equippedFlair?.badgeId || me?.flairBadge || "",
	}));
	const [equipBusy, setEquipBusy] = useState(false);
	const [flairNotice, setFlairNotice] = useState("");

	useEffect(() => {
		api("GET", `${BASE}/privacy`)
			.then((data) => {
				const p = data?.privacy || data || {};
				if (p.dmPolicy) setDmPolicy(p.dmPolicy);
				if (p.friendPolicy) setFriendPolicy(p.friendPolicy);
				if (typeof p.readReceipts === "boolean") {
					setReadReceipts(p.readReceipts);
					onToggleReadReceipts?.(p.readReceipts);
				}
				if (Array.isArray(p.blockedUsers)) setBlockedUsers(p.blockedUsers);
				else if (Array.isArray(data?.blocked)) setBlockedUsers(data.blocked);
			})
			.catch(() => {});

		api("GET", "/api/v2/flair")
			.then((data) => {
				const items = Array.isArray(data) ? data : (data?.items || data?.flair || []);
				if (items.length > 0) setFlairCatalog(items);
				if (data?.equipped) {
					setEquippedFlair((prev) => ({ ...prev, ...data.equipped }));
				}
			})
			.catch(() => {});
	}, []);

	const handleSavePrivacy = async () => {
		setSavingPrivacy(true);
		setError("");
		setPrivacySuccess(false);
		try {
			await api("PUT", `${BASE}/privacy`, { dmPolicy, friendPolicy, readReceipts });
			onToggleReadReceipts?.(readReceipts);
			setPrivacySuccess(true);
			setTimeout(() => setPrivacySuccess(false), 2500);
		} catch (e) {
			setError(e.message);
		} finally {
			setSavingPrivacy(false);
		}
	};

	const handleEquipFlair = async (slot, itemId) => {
		const nextId = equippedFlair[`${slot}Id`] === itemId ? "" : itemId;
		const next = { ...equippedFlair, [`${slot}Id`]: nextId };
		setEquippedFlair(next);
		setEquipBusy(true);
		setFlairNotice("");
		try {
			const res = await api("POST", "/api/v2/flair/equip", {
				slot,
				itemId: nextId || null,
				...next,
			}).catch(() => null);
			const updatedFlair = res?.equipped || res?.equippedFlair || next;
			onSaved?.({
				equippedFlair: updatedFlair,
				flairFrame: updatedFlair.frameId || "",
				flairNameplate: updatedFlair.nameplateId || "",
				flairBadge: updatedFlair.badgeId || "",
			});
			setFlairNotice(nextId ? "Flair equipped!" : "Flair unequipped.");
			setTimeout(() => setFlairNotice(""), 2000);
		} catch (e) {
			setError(e.message);
		} finally {
			setEquipBusy(false);
		}
	};

	const handleUnblock = async (userId) => {
		try {
			await api("DELETE", `${BASE}/blocks/${encodeURIComponent(userId)}`);
			setBlockedUsers((prev) => prev.filter((u) => (u.id || u.userId || u) !== userId));
		} catch (e) {
			setError(e.message);
		}
	};

	const uploadMediaBlob = async (file, mode = "avatar") => {
		setUploadingAvatar(true);
		setError("");
		try {
			let contentType = file.type || "image/png";
			if (contentType.includes(";")) contentType = contentType.split(";")[0].trim();
			const res = await fetch(`${BASE}/files`, {
				method: "POST",
				credentials: "same-origin",
				headers: {
					"Content-Type": contentType,
					"X-File-Name": encodeURIComponent(file.name || `${mode}.png`),
				},
				body: file,
			});
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error(data.error || "Upload failed");
			}
			const data = await res.json();
			if (mode === "banner") {
				setBannerFileId(data.file.id);
			} else {
				setAvatarFileId(data.file.id);
				setAvatarFailed(false);
			}
			if (cropState?.isObjectUrl && cropState.src) {
				try { URL.revokeObjectURL(cropState.src); } catch {}
			}
			setCropState(null);
		} catch (err) {
			setError((mode === "banner" ? "Banner" : "Avatar") + " upload failed: " + err.message);
		} finally {
			setUploadingAvatar(false);
		}
	};

	const handleAvatarChange = (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		const objUrl = URL.createObjectURL(file);
		setCropState({ src: objUrl, file, isObjectUrl: true, mode: "avatar" });
	};

	const handleBannerChange = (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		const objUrl = URL.createObjectURL(file);
		setCropState({ src: objUrl, file, isObjectUrl: true, mode: "banner" });
	};

	const handleSave = async () => {
		setSaving(true);
		setError("");
		setSuccess(false);
		try {
			const user = await api("PUT", `${BASE}/me/profile`, {
				displayName: displayName.trim(),
				status: status.trim(),
				statusPreset,
				bio: bio.slice(0, 160).trim(),
				bannerColor,
				bannerFileId: bannerFileId ?? null,
				pronouns: pronouns.trim(),
				avatarFileId: avatarFileId ?? null,
			});
			setSuccess(true);
			onSaved?.(user.user || user);
			setTimeout(() => setSuccess(false), 2500);
		} catch (e) {
			setError(e.message);
		} finally {
			setSaving(false);
		}
	};

	const avatarUrl = avatarFileId ? `${BASE}/files/${avatarFileId}` : null;
	const initials = (displayName || me?.displayName || me?.name || "?")[0]?.toUpperCase() || "?";
	const color = colorFor(me?.name || "?");

	const flairMeta = getFlairMeta({ equippedFlair });

	return (
		<div className="c2-profile-panel">
			<div className="c2-profile-inner">
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #3f4147", paddingBottom: 10 }}>
					<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
						<h2 style={{ color: "#fff", margin: 0, fontSize: 18 }}>User Settings</h2>
						<div className="c2-profile-tabs">
							<button
								type="button"
								className={`c2-friends-tab${profileTab === "profile" ? " active" : ""}`}
								onClick={() => setProfileTab("profile")}
							>
								Profile &amp; Privacy
							</button>
							<button
								type="button"
								className={`c2-friends-tab${profileTab === "flair" ? " active" : ""}`}
								onClick={() => setProfileTab("flair")}
							>
								✨ Flair Shop
							</button>
						</div>
					</div>
					<button
						style={{ background: "none", border: "none", cursor: "pointer", color: "#8e9297", padding: 4 }}
						onClick={onClose}
						title="Close"
					>
						<Icon name="close" size={20} />
					</button>
				</div>

				{profileTab === "flair" ? (
					<div className="c2-flair-shop">
						<div className="c2-flair-preview-bar">
							<div className={`c2-flair-avatar-demo ${flairMeta.frameClass}`}>
								{avatarUrl && !avatarFailed
									? <img src={avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
									: <span style={{ color, fontWeight: 700, fontSize: 20 }}>{initials}</span>
								}
							</div>
							<div>
								<div style={{ display: "flex", alignItems: "center", gap: 6 }}>
									<span className={`c2-flair-name-demo ${flairMeta.nameplateClass}`}>
										{displayName || me?.name || "You"}
									</span>
									{flairMeta.badge && (
										<span className="c2-flair-badge-pill" style={{ background: `${flairMeta.badge.color || "#5865f2"}24`, color: flairMeta.badge.color || "#dbdee1" }}>
											{flairMeta.badge.icon} {flairMeta.badge.name}
										</span>
									)}
								</div>
								<div style={{ fontSize: 12, color: "#949ba4", marginTop: 2 }}>
									Live flair preview — click any item below to equip or unequip
								</div>
							</div>
							{flairNotice && <span style={{ marginLeft: "auto", color: "#23a55a", fontSize: 12, fontWeight: 600 }}>{flairNotice}</span>}
						</div>

						{["frame", "nameplate", "badge"].map((slot) => {
							const items = flairCatalog.filter((it) => it.slot === slot);
							const slotTitle = slot === "frame" ? "Avatar Frames" : slot === "nameplate" ? "Animated Nameplates" : "Achievement Flair Badges";
							const currentId = equippedFlair[`${slot}Id`] || "";
							return (
								<div key={slot} className="c2-flair-section">
									<div className="c2-form-label">{slotTitle}</div>
									<div className="c2-flair-grid">
										{items.map((item) => {
											const active = currentId === item.id;
											return (
												<button
													key={item.id}
													type="button"
													disabled={equipBusy}
													className={`c2-flair-card${active ? " active" : ""}`}
													onClick={() => handleEquipFlair(slot, item.id)}
												>
													<span className="c2-flair-card-icon">{item.icon || "✨"}</span>
													<div style={{ textAlign: "left", flex: 1, minWidth: 0 }}>
														<div className={`c2-flair-card-name ${slot === "nameplate" ? (item.className || "") : ""}`}>{item.name}</div>
														<div className="c2-flair-card-desc">{item.desc}</div>
													</div>
													<span className={`c2-flair-equip-tag${active ? " equipped" : ""}`}>
														{active ? "Equipped" : "Equip"}
													</span>
												</button>
											);
										})}
									</div>
								</div>
							);
						})}
					</div>
				) : (
				<div className="c2-profile-grid">
					<div className="c2-profile-form-col">
						<div className="c2-profile-row-2">
							<div>
								<div className="c2-form-label">Display name</div>
								<input
									className="c2-form-input"
									value={displayName}
									onChange={(e) => setDisplayName(e.target.value)}
									placeholder={me?.name || "Display name"}
									maxLength={32}
								/>
							</div>
							<div>
								<div className="c2-form-label">Pronouns</div>
								<input
									className="c2-form-input"
									value={pronouns}
									onChange={(e) => setPronouns(e.target.value)}
									placeholder="e.g. they/them"
									maxLength={20}
								/>
							</div>
						</div>

						<div>
							<div className="c2-form-label">Status Preset</div>
							<div className="c2-status-preset-grid">
								{STATUS_PRESETS.map((p) => (
									<button
										key={p.id}
										type="button"
										className={`c2-status-preset-btn${statusPreset === p.id ? " active" : ""}`}
										onClick={() => setStatusPreset(p.id)}
									>
										<span className="c2-status-dot" style={{ background: p.color }} />
										<span>{p.label}</span>
									</button>
								))}
							</div>
						</div>

						<div>
							<div className="c2-form-label">Custom Status</div>
							<input
								className="c2-form-input"
								value={status}
								onChange={(e) => setStatus(e.target.value)}
								placeholder="What are you up to?"
								maxLength={80}
							/>
						</div>

						<div>
							<div className="c2-form-label" style={{ display: "flex", justifyContent: "space-between" }}>
								<span>About Me (Bio)</span>
								<span style={{ color: "#949ba4", fontWeight: 400 }}>{bio.length}/160</span>
							</div>
							<textarea
								className="c2-form-input"
								value={bio}
								onChange={(e) => setBio(e.target.value.slice(0, 160))}
								placeholder="Tell others a bit about yourself…"
								maxLength={160}
								rows={2}
								style={{ resize: "vertical", fontFamily: "inherit" }}
							/>
						</div>

						<div>
							<div className="c2-form-label">Profile Banner (Custom Image or Color)</div>
							<div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
								<input
									ref={bannerInputRef}
									type="file"
									accept="image/png,image/jpeg,image/gif,image/webp"
									style={{ display: "none" }}
									onChange={handleBannerChange}
								/>
								<button
									type="button"
									className="c2-btn-secondary"
									style={{ fontSize: 12, padding: "5px 10px" }}
									onClick={() => bannerInputRef.current?.click()}
								>
									Upload Banner
								</button>
								{bannerFileId && (
									<>
										<button
											type="button"
											className="c2-btn-secondary"
											style={{ fontSize: 12, padding: "5px 10px" }}
											onClick={() => setCropState({ src: `${BASE}/files/${bannerFileId}`, file: null, isObjectUrl: false, mode: "banner" })}
										>
											Crop Banner
										</button>
										<button
											type="button"
											className="c2-btn-secondary"
											style={{ fontSize: 12, padding: "5px 10px" }}
											onClick={() => setBannerFileId(null)}
										>
											Default Banner
										</button>
									</>
								)}
							</div>
							<div className="c2-banner-picker">
								{BANNER_SWATCHES.map((c) => (
									<button
										key={c}
										type="button"
										className={`c2-banner-swatch${bannerColor === c ? " active" : ""}`}
										style={{ background: c }}
										onClick={() => setBannerColor(c)}
										title={c}
									/>
								))}
								<label className="c2-banner-custom" title="Custom banner color">
									<input
										type="color"
										value={bannerColor || "#5865f2"}
										onChange={(e) => setBannerColor(e.target.value)}
									/>
									<span>Custom</span>
								</label>
							</div>
						</div>

						{error && <div className="c2-banner error">{error}</div>}
						{success && <div className="c2-banner info">Profile saved!</div>}

						<div style={{ display: "flex", gap: 8 }}>
							<button className="c2-btn-primary" onClick={handleSave} disabled={saving}>
								{saving ? "Saving…" : "Save changes"}
							</button>
							<button className="c2-btn-secondary" onClick={onClose}>
								Cancel
							</button>
						</div>

						{/* Privacy & Blocked Users */}
						<div className="c2-privacy-section">
							<h3 className="c2-privacy-heading">Privacy &amp; Blocked Users</h3>
							<div className="c2-privacy-grid">
								<div>
									<div className="c2-form-label">Who can send me DMs</div>
									<select
										className="c2-form-input"
										value={dmPolicy}
										onChange={(e) => setDmPolicy(e.target.value)}
									>
										<option value="everyone">Everyone</option>
										<option value="friends">Friends only</option>
										<option value="none">No one</option>
									</select>
								</div>
								<div>
									<div className="c2-form-label">Who can send friend requests</div>
									<select
										className="c2-form-input"
										value={friendPolicy}
										onChange={(e) => setFriendPolicy(e.target.value)}
									>
										<option value="everyone">Everyone</option>
										<option value="none">No one</option>
									</select>
								</div>
							</div>
							<label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, cursor: "pointer", fontSize: 13, color: "#dbdee1" }}>
								<input
									type="checkbox"
									checked={readReceipts}
									onChange={(e) => setReadReceipts(e.target.checked)}
								/>
								<span>Send &amp; display Read Receipts (&quot;Seen&quot;) in DMs &amp; Group DMs</span>
							</label>
							{privacySuccess && <div className="c2-banner info">Privacy settings saved!</div>}
							<div>
								<button
									type="button"
									className="c2-btn-secondary"
									onClick={handleSavePrivacy}
									disabled={savingPrivacy}
								>
									{savingPrivacy ? "Saving…" : "Save Privacy Settings"}
								</button>
							</div>

							<div>
								<div className="c2-form-label">Blocked Users ({blockedUsers.length})</div>
								{blockedUsers.length === 0 ? (
									<div style={{ color: "#949ba4", fontSize: 12 }}>You haven&apos;t blocked anyone.</div>
								) : (
									<div className="c2-blocked-list">
										{blockedUsers.map((u) => {
											const uid = typeof u === "string" ? u : (u.id || u.userId);
											const label = typeof u === "string" ? u : (u.displayName || u.name || uid);
											return (
												<div key={uid} className="c2-blocked-row">
													<span className="c2-blocked-name">{label}</span>
													<button
														type="button"
														className="c2-btn-secondary"
														style={{ padding: "3px 10px", fontSize: 12 }}
														onClick={() => handleUnblock(uid)}
													>
														Unblock
													</button>
												</div>
											);
										})}
									</div>
								)}
							</div>
						</div>
					</div>

					<div className="c2-profile-preview-col">
						<div className="c2-form-label" style={{ marginBottom: 0 }}>Preview</div>
						<div
							style={{
								background: "#111214",
								border: "1px solid #2b2d31",
								borderRadius: 10,
								overflow: "hidden",
							}}
						>
							<ProfileBanner bannerColor={bannerColor || color} bannerFileId={bannerFileId} height={84} />
							<div style={{ padding: "0 14px 14px", marginTop: -30, position: "relative", zIndex: 2 }}>
								<div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
									<div className="c2-profile-avatar-wrap" onClick={() => avatarInputRef.current?.click()} title="Change & crop avatar" style={{ border: "4px solid #111214", borderRadius: "50%" }}>
										<div className="c2-profile-avatar" style={{ width: 68, height: 68, fontSize: 26 }}>
											{avatarUrl && !avatarFailed
												? <img src={avatarUrl} alt="" onError={() => setAvatarFailed(true)} />
												: <span style={{ color }}>{initials}</span>
											}
										</div>
										<div className="c2-profile-avatar-change"><Icon name="pencil" size={14} /></div>
									</div>
									<div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-end", paddingBottom: 4 }}>
										<button
											type="button"
											className="c2-btn-secondary"
											style={{ fontSize: 11, padding: "4px 8px" }}
											onClick={() => avatarInputRef.current?.click()}
										>
											Avatar
										</button>
										{avatarUrl && !avatarFailed && (
											<button
												type="button"
												className="c2-btn-secondary"
												style={{ fontSize: 11, padding: "4px 8px" }}
												onClick={() => setCropState({ src: avatarUrl, file: null, isObjectUrl: false })}
											>
												Crop
											</button>
										)}
										{avatarFileId && (
											<button
												type="button"
												className="c2-btn-secondary"
												style={{ fontSize: 11, padding: "4px 8px" }}
												onClick={() => setAvatarFileId(null)}
												title="Remove avatar"
											>
												Remove
											</button>
										)}
									</div>
								</div>
								<input
									ref={avatarInputRef}
									type="file"
									accept="image/png,image/jpeg,image/gif,image/webp"
									style={{ display: "none" }}
									onChange={handleAvatarChange}
								/>
								<div style={{ marginTop: 8 }}>
									<div style={{ color: "#f2f3f5", fontWeight: 700, fontSize: 16 }}>
										{displayName.trim() || me?.displayName || me?.name}
									</div>
									<div style={{ color: "#949ba4", fontSize: 12 }}>
										{me?.name}{pronouns.trim() ? ` • ${pronouns.trim()}` : ""}
									</div>
									<div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 6, background: "#1e1f22", padding: "3px 8px", borderRadius: 6, fontSize: 11, color: "#dbdee1" }}>
										<span style={{ width: 8, height: 8, borderRadius: "50%", background: statusColorOf(statusPreset) }} />
										<span>{statusPreset}</span>
										{status.trim() && <span style={{ color: "#949ba4" }}>— {status.trim()}</span>}
									</div>
									{bio.trim() && (
										<div style={{ marginTop: 8, fontSize: 12, color: "#dbdee1", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
											{bio.trim()}
										</div>
									)}
								</div>
							</div>
						</div>
					</div>
				</div>
				)}
			</div>

			{cropState && (
				<AvatarCropModal
					src={cropState.src}
					fileName={cropState.file?.name}
					mode={cropState.mode || "avatar"}
					busy={uploadingAvatar}
					onCancel={() => {
						if (cropState.isObjectUrl && cropState.src) {
							try { URL.revokeObjectURL(cropState.src); } catch {}
						}
						setCropState(null);
					}}
					onUseOriginal={cropState.file ? () => uploadMediaBlob(cropState.file, cropState.mode || "avatar") : null}
					onApply={(croppedFile) => uploadMediaBlob(croppedFile, cropState.mode || "avatar")}
				/>
			)}
		</div>
	);
}
