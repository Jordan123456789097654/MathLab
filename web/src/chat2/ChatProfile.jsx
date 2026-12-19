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

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

function AvatarCropModal({ src, fileName, onCancel, onApply, onUseOriginal, busy }) {
	const canvasRef = useRef(null);
	const imgRef = useRef(null);
	const dragRef = useRef(null);
	const [loaded, setLoaded] = useState(false);
	const [zoom, setZoom] = useState(1);
	const [rotation, setRotation] = useState(0);
	const [offset, setOffset] = useState({ x: 0, y: 0 });

	const SIZE = 240;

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

	const drawToCanvas = (canvas, outSize) => {
		const img = imgRef.current;
		if (!canvas || !img) return;
		const ctx = canvas.getContext("2d");
		ctx.clearRect(0, 0, outSize, outSize);
		ctx.fillStyle = "#1e1f22";
		ctx.fillRect(0, 0, outSize, outSize);

		const scaleRatio = outSize / SIZE;
		const rotated = rotation % 180 !== 0;
		const iw = rotated ? img.height : img.width;
		const ih = rotated ? img.width : img.height;
		const baseScale = Math.max(outSize / iw, outSize / ih);
		const totalScale = baseScale * zoom;

		ctx.save();
		ctx.translate(outSize / 2 + offset.x * scaleRatio, outSize / 2 + offset.y * scaleRatio);
		ctx.rotate((rotation * Math.PI) / 180);
		ctx.scale(totalScale, totalScale);
		ctx.drawImage(img, -img.width / 2, -img.height / 2);
		ctx.restore();
	};

	useEffect(() => {
		if (!loaded) return;
		drawToCanvas(canvasRef.current, SIZE);
	}, [loaded, zoom, rotation, offset]);

	const handleApply = () => {
		const out = document.createElement("canvas");
		out.width = 256;
		out.height = 256;
		drawToCanvas(out, 256);
		out.toBlob((blob) => {
			if (!blob) return;
			const cleanName = (fileName || "avatar.png").replace(/\.[^.]+$/, "") + ".png";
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
					<strong style={{ fontSize: 16 }}>Crop Avatar</strong>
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
						width: SIZE,
						height: SIZE,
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
							x: Math.max(-180, Math.min(180, e.clientX - dragRef.current.x)),
							y: Math.max(-180, Math.min(180, e.clientY - dragRef.current.y)),
						});
					}}
					onPointerUp={() => { dragRef.current = null; }}
					onPointerCancel={() => { dragRef.current = null; }}
					onWheel={(e) => {
						e.preventDefault();
						setZoom((z) => Math.max(1, Math.min(3.5, +(z + (e.deltaY < 0 ? 0.12 : -0.12)).toFixed(2))));
					}}
				>
					<canvas ref={canvasRef} width={SIZE} height={SIZE} style={{ display: "block", width: SIZE, height: SIZE }} />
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

export default function ChatProfile({ me, onClose, onSaved }) {
	const [displayName, setDisplayName] = useState(me?.displayName || "");
	const [statusPreset, setStatusPreset] = useState(me?.statusPreset || "Online");
	const [status, setStatus] = useState(me?.status || "");
	const [bio, setBio] = useState(me?.bio || "");
	const [bannerColor, setBannerColor] = useState(me?.bannerColor || "#5865f2");
	const [pronouns, setPronouns] = useState(me?.pronouns || "");
	const [avatarFileId, setAvatarFileId] = useState(me?.avatarFileId || null);
	const [avatarFailed, setAvatarFailed] = useState(false);
	const [cropState, setCropState] = useState(null); // { src, file, isObjectUrl }
	const [uploadingAvatar, setUploadingAvatar] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [success, setSuccess] = useState(false);
	const avatarInputRef = useRef(null);

	// Privacy & Blocked Users state
	const [dmPolicy, setDmPolicy] = useState("everyone");
	const [friendPolicy, setFriendPolicy] = useState("everyone");
	const [blockedUsers, setBlockedUsers] = useState([]);
	const [savingPrivacy, setSavingPrivacy] = useState(false);
	const [privacySuccess, setPrivacySuccess] = useState(false);

	useEffect(() => {
		api("GET", `${BASE}/privacy`)
			.then((data) => {
				const p = data?.privacy || data || {};
				if (p.dmPolicy) setDmPolicy(p.dmPolicy);
				if (p.friendPolicy) setFriendPolicy(p.friendPolicy);
				if (Array.isArray(p.blockedUsers)) setBlockedUsers(p.blockedUsers);
				else if (Array.isArray(data?.blocked)) setBlockedUsers(data.blocked);
			})
			.catch(() => {});
	}, []);

	const handleSavePrivacy = async () => {
		setSavingPrivacy(true);
		setError("");
		setPrivacySuccess(false);
		try {
			await api("PUT", `${BASE}/privacy`, { dmPolicy, friendPolicy });
			setPrivacySuccess(true);
			setTimeout(() => setPrivacySuccess(false), 2500);
		} catch (e) {
			setError(e.message);
		} finally {
			setSavingPrivacy(false);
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

	const uploadAvatarBlob = async (file) => {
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
					"X-File-Name": encodeURIComponent(file.name || "avatar.png"),
				},
				body: file,
			});
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error(data.error || "Upload failed");
			}
			const data = await res.json();
			setAvatarFileId(data.file.id);
			setAvatarFailed(false);
			if (cropState?.isObjectUrl && cropState.src) {
				try { URL.revokeObjectURL(cropState.src); } catch {}
			}
			setCropState(null);
		} catch (err) {
			setError("Avatar upload failed: " + err.message);
		} finally {
			setUploadingAvatar(false);
		}
	};

	const handleAvatarChange = (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		const objUrl = URL.createObjectURL(file);
		setCropState({ src: objUrl, file, isObjectUrl: true });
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

	return (
		<div className="c2-profile-panel">
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
				<h2 style={{ color: "#fff", margin: 0, fontSize: 18 }}>Edit Profile</h2>
				<button
					style={{ background: "none", border: "none", cursor: "pointer", color: "#8e9297", padding: 4 }}
					onClick={onClose}
				>
					<Icon name="close" size={20} />
				</button>
			</div>

			<div
				style={{
					background: "#111214",
					border: "1px solid #2b2d31",
					borderRadius: 10,
					overflow: "hidden",
					marginBottom: 4,
				}}
			>
				<div style={{ height: 56, background: bannerColor || color }} />
				<div style={{ padding: "0 14px 12px", marginTop: -30 }}>
					<div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
						<div className="c2-profile-avatar-wrap" onClick={() => avatarInputRef.current?.click()} title="Change & crop avatar" style={{ border: "4px solid #111214", borderRadius: "50%" }}>
							<div className="c2-profile-avatar">
								{avatarUrl && !avatarFailed
									? <img src={avatarUrl} alt="" onError={() => setAvatarFailed(true)} />
									: <span style={{ color }}>{initials}</span>
								}
							</div>
							<div className="c2-profile-avatar-change"><Icon name="pencil" size={16} /></div>
						</div>
						<div style={{ display: "flex", gap: 6, paddingBottom: 4 }}>
							<button
								type="button"
								className="c2-btn-secondary"
								style={{ fontSize: 11, padding: "4px 9px" }}
								onClick={() => avatarInputRef.current?.click()}
							>
								Upload Avatar
							</button>
							{avatarUrl && !avatarFailed && (
								<button
									type="button"
									className="c2-btn-secondary"
									style={{ fontSize: 11, padding: "4px 9px" }}
									onClick={() => setCropState({ src: avatarUrl, file: null, isObjectUrl: false })}
								>
									Crop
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
						<div style={{ color: "#f2f3f5", fontWeight: 700, fontSize: 17 }}>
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
							<div style={{ marginTop: 8, fontSize: 12, color: "#dbdee1", whiteSpace: "pre-wrap" }}>
								{bio.trim()}
							</div>
						)}
					</div>
				</div>
			</div>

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
					rows={3}
					style={{ resize: "vertical", fontFamily: "inherit" }}
				/>
			</div>

			<div>
				<div className="c2-form-label">Profile Banner Color</div>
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

			{avatarFileId && (
				<div>
					<button
						type="button"
						className="c2-btn-secondary"
						style={{ fontSize: 12, padding: "4px 10px" }}
						onClick={() => setAvatarFileId(null)}
					>
						Remove avatar
					</button>
				</div>
			)}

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

			{cropState && (
				<AvatarCropModal
					src={cropState.src}
					fileName={cropState.file?.name}
					busy={uploadingAvatar}
					onCancel={() => {
						if (cropState.isObjectUrl && cropState.src) {
							try { URL.revokeObjectURL(cropState.src); } catch {}
						}
						setCropState(null);
					}}
					onUseOriginal={cropState.file ? () => uploadAvatarBlob(cropState.file) : null}
					onApply={(croppedFile) => uploadAvatarBlob(croppedFile)}
				/>
			)}
		</div>
	);
}
