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

export default function ChatProfile({ me, onClose, onSaved }) {
	const [displayName, setDisplayName] = useState(me?.displayName || "");
	const [statusPreset, setStatusPreset] = useState(me?.statusPreset || "Online");
	const [status, setStatus] = useState(me?.status || "");
	const [bio, setBio] = useState(me?.bio || "");
	const [bannerColor, setBannerColor] = useState(me?.bannerColor || "#5865f2");
	const [pronouns, setPronouns] = useState(me?.pronouns || "");
	const [avatarFileId, setAvatarFileId] = useState(me?.avatarFileId || null);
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
		</div>
	);
}
