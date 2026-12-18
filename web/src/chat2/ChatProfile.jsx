import { useState, useRef } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

function colorFor(name) {
	let hash = 0;
	for (const ch of String(name)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 65% 62%)`;
}

export default function ChatProfile({ me, onClose, onSaved }) {
	const [displayName, setDisplayName] = useState(me?.displayName || "");
	const [status, setStatus] = useState(me?.status || "");
	const [pronouns, setPronouns] = useState(me?.pronouns || "");
	const [avatarFileId, setAvatarFileId] = useState(me?.avatarFileId || null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [success, setSuccess] = useState(false);
	const avatarInputRef = useRef(null);

	const handleAvatarChange = async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		try {
			let contentType = file.type || "image/jpeg";
			if (contentType.includes(";")) contentType = contentType.split(";")[0].trim();
			const res = await fetch(`${BASE}/files`, {
				method: "POST",
				credentials: "same-origin",
				headers: {
					"Content-Type": contentType,
					"X-File-Name": encodeURIComponent(file.name),
				},
				body: file,
			});
			if (!res.ok) {
				const data = await res.json().catch(() => ({}));
				throw new Error(data.error || "Upload failed");
			}
			const data = await res.json();
			setAvatarFileId(data.file.id);
		} catch (err) {
			setError("Avatar upload failed: " + err.message);
		}
	};

	const handleSave = async () => {
		setSaving(true);
		setError("");
		setSuccess(false);
		try {
			const user = await api("PUT", `${BASE}/me/profile`, {
				displayName: displayName.trim(),
				status: status.trim(),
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

			<div className="c2-profile-avatar-row">
				<div className="c2-profile-avatar-wrap" onClick={() => avatarInputRef.current?.click()} title="Change avatar">
					<div className="c2-profile-avatar">
						{avatarUrl
							? <img src={avatarUrl} alt="" />
							: <span style={{ color }}>{initials}</span>
						}
					</div>
					<div className="c2-profile-avatar-change"><Icon name="pencil" size={16} /></div>
				</div>
				<input
					ref={avatarInputRef}
					type="file"
					accept="image/png,image/jpeg,image/gif,image/webp"
					style={{ display: "none" }}
					onChange={handleAvatarChange}
				/>
				<div style={{ flex: 1, minWidth: 0 }}>
					<div style={{ color: "#fff", fontWeight: 700, fontSize: 20, overflow: "hidden", textOverflow: "ellipsis" }}>
						{me?.displayName || me?.name}
					</div>
					<div style={{ color: "#8e9297", fontSize: 13 }}>{me?.name}</div>
					{me?.role && me.role !== "member" && (
						<div style={{
							display: "inline-block",
							marginTop: 4,
							fontSize: 11,
							borderRadius: 3,
							padding: "2px 6px",
							textTransform: "uppercase",
							fontWeight: 700,
							color: me.role === "owner" ? "#faa61a" : me.role === "admin" ? "#ed4245" : "#3ba55d",
							background: me.role === "owner" ? "#faa61a22" : me.role === "admin" ? "#ed424522" : "#3ba55d22",
						}}>
							{me.role}
						</div>
					)}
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
				<div className="c2-form-label">Status</div>
				<input
					className="c2-form-input"
					value={status}
					onChange={(e) => setStatus(e.target.value)}
					placeholder="What are you up to?"
					maxLength={80}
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
		</div>
	);
}
