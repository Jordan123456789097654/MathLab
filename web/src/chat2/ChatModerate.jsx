import { useState, useEffect, useRef } from "react";
import { api } from "../lib/api.js";
import { Icon } from "../components/Icons.jsx";

const BASE = "/api/v2/chat";

const ROLE_PERMISSIONS = [
	{ key: "sendMessages", label: "Send Messages" },
	{ key: "manageMessages", label: "Manage Messages" },
	{ key: "manageChannels", label: "Manage Channels" },
	{ key: "manageRoles", label: "Manage Roles" },
	{ key: "kickBan", label: "Kick / Ban" },
	{ key: "useWhiteboard", label: "Use Whiteboard" },
];

const CHANNEL_PERMISSIONS = [
	{ key: "canView", label: "View Channel" },
	{ key: "canSend", label: "Send Messages" },
	{ key: "canAttach", label: "Attach Files" },
	{ key: "canThread", label: "Create Threads" },
];

function timeStr(ts) {
	if (!ts) return "";
	return new Date(ts).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
}

export default function ChatModerate({ myRole, channels: propChannels = [], onRolesChanged, onClose }) {
	const [tab, setTab] = useState("reports"); // reports | actions | automod | emojis | roles | audit
	const [reports, setReports] = useState([]);
	const [audit, setAudit] = useState([]);
	const [mutes, setMutes] = useState([]);
	const [bans, setBans] = useState([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [success, setSuccess] = useState("");
	const [muteTarget, setMuteTarget] = useState("");
	const [muteMinutes, setMuteMinutes] = useState("30");
	const [banTarget, setBanTarget] = useState("");
	const [banMinutes, setBanMinutes] = useState("");
	const [kickTarget, setKickTarget] = useState("");
	const [kickReason, setKickReason] = useState("");
	const [purgeUserTarget, setPurgeUserTarget] = useState("");
	const [purgeChannelId, setPurgeChannelId] = useState("");
	const [slowmodeChannelId, setSlowmodeChannelId] = useState("");
	const [slowmodeSeconds, setSlowmodeSeconds] = useState("0");
	const [savingSlowmode, setSavingSlowmode] = useState(false);

	// Auto-Mod state
	const [automod, setAutomod] = useState({
		enabled: true,
		blockedPhrases: [],
		blockedRegexes: [],
		burstLimit: 5,
		burstWindowSec: 5,
		autoMuteMinutes: 10,
	});
	const [phraseInput, setPhraseInput] = useState("");
	const [regexInput, setRegexInput] = useState("");
	const [savingAutomod, setSavingAutomod] = useState(false);

	// Custom Emojis & Stickers state
	const [emojis, setEmojis] = useState([]);
	const [emojiName, setEmojiName] = useState("");
	const [emojiUrl, setEmojiUrl] = useState("");
	const [emojiFileId, setEmojiFileId] = useState(null);
	const [emojiKind, setEmojiKind] = useState("emoji");
	const [uploadingEmoji, setUploadingEmoji] = useState(false);
	const emojiFileRef = useRef(null);

	// Roles & Channel Permissions state
	const [roles, setRoles] = useState([]);
	const [channels, setChannels] = useState(propChannels);
	const [newRoleName, setNewRoleName] = useState("");
	const [newRoleColor, setNewRoleColor] = useState("#5865f2");
	const [newRoleIcon, setNewRoleIcon] = useState("");
	const [uploadingRoleIcon, setUploadingRoleIcon] = useState(false);
	const roleIconFileRef = useRef(null);
	const roleIconTargetIdRef = useRef(null);
	const [newRoleHoist, setNewRoleHoist] = useState(true);
	const [newRolePerms, setNewRolePerms] = useState({ sendMessages: true, useWhiteboard: true });
	const [assignUserId, setAssignUserId] = useState("");
	const [assignRoleId, setAssignRoleId] = useState("");
	const [permChannelId, setPermChannelId] = useState("");
	const [permRoleId, setPermRoleId] = useState("");
	const [channelPerms, setChannelPerms] = useState({ canView: true, canSend: true, canAttach: true, canThread: true });

	const canBan = myRole === "owner" || myRole === "admin";
	const canMod = canBan || myRole === "moderator" || myRole === "mod";

	const refresh = () => {
		if (!canMod) return;
		setLoading(true);
		setError("");
		Promise.all([
			api("GET", `${BASE}/mod/reports`).then((d) => setReports(d.reports || [])),
			api("GET", `${BASE}/mod/punishments`).then((d) => {
				setMutes(d.mutes || []);
				setBans(d.bans || []);
			}).catch(() => {}),
			api("GET", `${BASE}/mod/automod`).then((d) => {
				const cfg = d?.automod || d?.config || d;
				if (cfg && typeof cfg === "object") {
					setAutomod((prev) => ({
						...prev,
						enabled: cfg.enabled !== undefined ? !!cfg.enabled : prev.enabled,
						blockedPhrases: Array.isArray(cfg.blockedPhrases) ? cfg.blockedPhrases : (Array.isArray(cfg.phrases) ? cfg.phrases : prev.blockedPhrases),
						blockedRegexes: Array.isArray(cfg.blockedRegexes) ? cfg.blockedRegexes : (Array.isArray(cfg.regexes) ? cfg.regexes : prev.blockedRegexes),
						burstLimit: Number(cfg.burstLimit ?? cfg.spamBurstLimit ?? prev.burstLimit) || 5,
						burstWindowSec: Number(cfg.burstWindowSec ?? cfg.spamWindowSec ?? prev.burstWindowSec) || 5,
						autoMuteMinutes: Number(cfg.autoMuteMinutes ?? cfg.muteMinutes ?? prev.autoMuteMinutes) || 10,
					}));
				}
			}).catch(() => {}),
			api("GET", `${BASE}/emojis`).then((d) => {
				setEmojis(Array.isArray(d) ? d : (d?.emojis || []));
			}).catch(() => {}),
			api("GET", `${BASE}/roles`).then((d) => {
				const list = Array.isArray(d) ? d : (d?.roles || []);
				setRoles(list);
				if (list.length > 0 && !assignRoleId) setAssignRoleId(list[0].id);
				if (list.length > 0 && !permRoleId) setPermRoleId(list[0].id);
			}).catch(() => {}),
			api("GET", `${BASE}/channels`).then((d) => {
				const chs = d?.channels || [];
				setChannels(chs);
				if (chs.length > 0 && !permChannelId) setPermChannelId(chs[0].id);
				if (chs.length > 0 && !slowmodeChannelId) {
					setSlowmodeChannelId(chs[0].id);
					setSlowmodeSeconds(String(chs[0].slowmodeSeconds ?? chs[0].slowmode ?? 0));
				}
			}).catch(() => {}),
			canBan ? api("GET", `${BASE}/admin/audit`).then((d) => setAudit(d.entries || [])) : Promise.resolve(),
		]).catch((e) => setError(e.message)).finally(() => setLoading(false));
	};

	useEffect(() => {
		refresh();
	}, [canMod, canBan]);

	const resolveReport = async (report, action, minutes) => {
		try {
			await api("POST", `${BASE}/mod/reports/${report.id}/resolve`, {
				action,
				...(minutes !== undefined ? { minutes } : {}),
			});
			setReports((prev) => prev.filter((r) => r.id !== report.id));
		} catch (e) {
			setError(e.message);
		}
	};

	const muteUser = async () => {
		if (!muteTarget.trim()) return;
		const mins = parseInt(muteMinutes, 10);
		if (isNaN(mins) || mins <= 0) { setError("Enter a valid number of minutes."); return; }
		try {
			await api("POST", `${BASE}/mod/users/${encodeURIComponent(muteTarget.trim())}/mute`, { minutes: mins });
			setMuteTarget("");
			setMuteMinutes("30");
			setError("");
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const unmuteUser = async (userId) => {
		try {
			await api("DELETE", `${BASE}/mod/users/${encodeURIComponent(userId)}/mute`);
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const banUser = async () => {
		if (!banTarget.trim()) return;
		const mins = banMinutes.trim() ? parseInt(banMinutes, 10) : null;
		if (mins !== null && (isNaN(mins) || mins <= 0)) { setError("Enter minutes or leave blank for permanent."); return; }
		if (!window.confirm(`Ban ${banTarget.trim()}${mins ? ` for ${mins} minutes` : " permanently"}?`)) return;
		try {
			await api("POST", `${BASE}/mod/users/${encodeURIComponent(banTarget.trim())}/ban`, { minutes: mins });
			setBanTarget("");
			setBanMinutes("");
			setError("");
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const unbanUser = async (userId) => {
		try {
			await api("DELETE", `${BASE}/mod/users/${encodeURIComponent(userId)}/ban`);
			refresh();
		} catch (e) {
			setError(e.message);
		}
	};

	const kickUser = async () => {
		const target = kickTarget.trim();
		if (!target) return;
		setError("");
		setSuccess("");
		try {
			await api("POST", `${BASE}/mod/kick`, {
				userId: target,
				...(kickReason.trim() ? { reason: kickReason.trim() } : {}),
			});
			setKickTarget("");
			setKickReason("");
			setSuccess(`Kicked ${target}.`);
			setTimeout(() => setSuccess(""), 3000);
		} catch (e) {
			setError(e.message);
		}
	};

	const purgeUserMessages = async () => {
		const target = purgeUserTarget.trim();
		if (!target) return;
		const chName = purgeChannelId ? (channels.find((c) => c.id === purgeChannelId)?.name || purgeChannelId) : "all channels";
		if (!window.confirm(`Purge all messages from ${target} in ${chName}?`)) return;
		setError("");
		setSuccess("");
		try {
			const res = await api("POST", `${BASE}/mod/purge-user`, {
				userId: target,
				...(purgeChannelId ? { channelId: purgeChannelId } : {}),
			});
			const count = res?.removed ?? res?.purged ?? res?.count;
			setPurgeUserTarget("");
			setSuccess(`Purged ${count !== undefined ? `${count} ` : ""}message(s) from ${target}.`);
			setTimeout(() => setSuccess(""), 3000);
		} catch (e) {
			setError(e.message);
		}
	};

	const handleSlowmodeChange = async (nextVal) => {
		if (!slowmodeChannelId) return;
		const seconds = parseInt(nextVal, 10) || 0;
		setSlowmodeSeconds(String(seconds));
		setSavingSlowmode(true);
		setError("");
		setSuccess("");
		try {
			await api("PUT", `${BASE}/channels/${encodeURIComponent(slowmodeChannelId)}/slowmode`, {
				seconds,
				slowmodeSeconds: seconds,
			});
			setChannels((prev) => prev.map((c) => (c.id === slowmodeChannelId ? { ...c, slowmodeSeconds: seconds, slowmode: seconds } : c)));
			onRolesChanged?.();
			const ch = channels.find((c) => c.id === slowmodeChannelId);
			setSuccess(`Slowmode for #${ch?.name || slowmodeChannelId} set to ${seconds === 0 ? "Off" : `${seconds}s`}.`);
			setTimeout(() => setSuccess(""), 3000);
		} catch (e) {
			setError(e.message);
		} finally {
			setSavingSlowmode(false);
		}
	};

	const addPhrase = () => {
		const p = phraseInput.trim();
		if (!p) return;
		if (!automod.blockedPhrases.includes(p)) {
			setAutomod((prev) => ({ ...prev, blockedPhrases: [...prev.blockedPhrases, p] }));
		}
		setPhraseInput("");
	};

	const removePhrase = (phrase) => {
		setAutomod((prev) => ({
			...prev,
			blockedPhrases: prev.blockedPhrases.filter((x) => x !== phrase),
		}));
	};

	const addRegex = () => {
		const r = regexInput.trim();
		if (!r) return;
		try {
			new RegExp(r, "i");
		} catch (e) {
			setError("Invalid regular expression: " + e.message);
			return;
		}
		setError("");
		if (!automod.blockedRegexes.includes(r)) {
			setAutomod((prev) => ({ ...prev, blockedRegexes: [...prev.blockedRegexes, r] }));
		}
		setRegexInput("");
	};

	const removeRegex = (rx) => {
		setAutomod((prev) => ({
			...prev,
			blockedRegexes: prev.blockedRegexes.filter((x) => x !== rx),
		}));
	};

	const saveAutomod = async () => {
		setSavingAutomod(true);
		setError("");
		setSuccess("");
		try {
			await api("PUT", `${BASE}/mod/automod`, {
				enabled: automod.enabled,
				blockedPhrases: automod.blockedPhrases,
				blockedRegexes: automod.blockedRegexes,
				burstLimit: Math.max(2, Number(automod.burstLimit) || 5),
				burstWindowSec: Math.max(1, Number(automod.burstWindowSec) || 5),
				autoMuteMinutes: Math.max(1, Number(automod.autoMuteMinutes) || 10),
			});
			setSuccess("Auto-Mod settings saved!");
			setTimeout(() => setSuccess(""), 2500);
		} catch (e) {
			setError(e.message);
		} finally {
			setSavingAutomod(false);
		}
	};

	const uploadImageFile = async (file) => {
		let contentType = file.type || "image/png";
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
		return res.json();
	};

	const handleEmojiFileUpload = async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		setUploadingEmoji(true);
		setError("");
		try {
			const data = await uploadImageFile(file);
			setEmojiFileId(data.file.id);
			setEmojiUrl(`${BASE}/files/${data.file.id}`);
			if (!emojiName.trim()) {
				setEmojiName(file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_+-]/g, "_").slice(0, 32));
			}
		} catch (err) {
			setError("Emoji upload failed: " + err.message);
		} finally {
			setUploadingEmoji(false);
		}
	};

	const handleRoleIconUpload = async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		e.target.value = "";
		const targetRoleId = roleIconTargetIdRef.current;
		roleIconTargetIdRef.current = null;
		setUploadingRoleIcon(true);
		setError("");
		try {
			const data = await uploadImageFile(file);
			const iconUrl = `${BASE}/files/${data.file.id}`;
			if (targetRoleId) {
				const res = await api("PUT", `${BASE}/roles/${encodeURIComponent(targetRoleId)}`, { icon: iconUrl });
				const updated = res?.role;
				if (updated) setRoles((prev) => prev.map((x) => (x.id === targetRoleId ? updated : x)));
				onRolesChanged?.();
				setSuccess("Role icon updated!");
				setTimeout(() => setSuccess(""), 2500);
			} else {
				setNewRoleIcon(iconUrl);
			}
		} catch (err) {
			setError("Role icon upload failed: " + err.message);
		} finally {
			setUploadingRoleIcon(false);
		}
	};

	const createEmoji = async (e) => {
		e.preventDefault();
		const cleanName = emojiName.trim().replace(/^:+|:+$/g, "").replace(/[^a-zA-Z0-9_+-]/g, "_");
		if (!cleanName) { setError("Enter an emoji name."); return; }
		if (!emojiUrl.trim() && !emojiFileId) { setError("Upload an image or provide an image URL."); return; }
		setError("");
		setSuccess("");
		try {
			const res = await api("POST", `${BASE}/emojis`, {
				name: cleanName,
				url: emojiUrl.trim() || `${BASE}/files/${emojiFileId}`,
				...(emojiFileId ? { fileId: emojiFileId } : {}),
				kind: emojiKind,
			});
			const created = res?.emoji || res;
			if (created) setEmojis((prev) => [...prev, created]);
			else refresh();
			setEmojiName("");
			setEmojiUrl("");
			setEmojiFileId(null);
			setSuccess(`Added :${cleanName}:`);
			setTimeout(() => setSuccess(""), 2500);
		} catch (err) {
			setError(err.message);
		}
	};

	const deleteEmoji = async (id) => {
		try {
			await api("DELETE", `${BASE}/emojis/${encodeURIComponent(id)}`);
			setEmojis((prev) => prev.filter((item) => item.id !== id));
		} catch (err) {
			setError(err.message);
		}
	};

	const createRole = async (e) => {
		e.preventDefault();
		if (!newRoleName.trim()) return;
		setError("");
		setSuccess("");
		try {
			const res = await api("POST", `${BASE}/roles`, {
				name: newRoleName.trim(),
				color: newRoleColor,
				icon: newRoleIcon.trim(),
				hoist: newRoleHoist,
				permissions: newRolePerms,
			});
			const created = res?.role || res;
			if (created) setRoles((prev) => [...prev, created]);
			else refresh();
			setNewRoleName("");
			setNewRoleIcon("");
			onRolesChanged?.();
			setSuccess("Role created!");
			setTimeout(() => setSuccess(""), 2500);
		} catch (err) {
			setError(err.message);
		}
	};

	const deleteRole = async (roleId) => {
		if (!window.confirm("Delete this role?")) return;
		try {
			await api("DELETE", `${BASE}/roles/${encodeURIComponent(roleId)}`);
			setRoles((prev) => prev.filter((r) => r.id !== roleId));
			onRolesChanged?.();
		} catch (err) {
			setError(err.message);
		}
	};

	const assignRole = async () => {
		if (!assignUserId.trim() || !assignRoleId) return;
		setError("");
		setSuccess("");
		try {
			await api("POST", `${BASE}/roles/${encodeURIComponent(assignRoleId)}/members`, {
				userId: assignUserId.trim(),
			});
			setAssignUserId("");
			onRolesChanged?.();
			refresh();
			setSuccess("Role assigned!");
			setTimeout(() => setSuccess(""), 2500);
		} catch (err) {
			setError(err.message);
		}
	};

	const removeRoleMember = async (roleId, userId) => {
		try {
			await api("DELETE", `${BASE}/roles/${encodeURIComponent(roleId)}/members/${encodeURIComponent(userId)}`);
			onRolesChanged?.();
			refresh();
		} catch (err) {
			setError(err.message);
		}
	};

	const saveChannelPerms = async () => {
		if (!permChannelId || !permRoleId) return;
		setError("");
		setSuccess("");
		try {
			await api("PUT", `${BASE}/channels/${encodeURIComponent(permChannelId)}/permissions`, {
				roleId: permRoleId,
				permissions: channelPerms,
			});
			setSuccess("Channel permissions updated!");
			setTimeout(() => setSuccess(""), 2500);
		} catch (err) {
			setError(err.message);
		}
	};

	if (!canMod) {
		return (
			<div className="c2-mod-panel">
				<div style={{ color: "#8e9297", fontSize: 14 }}>You do not have moderator permissions.</div>
			</div>
		);
	}

	return (
		<div className="c2-mod-panel">
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
				<h2 style={{ color: "#fff", margin: 0, fontSize: 18 }}>Moderation</h2>
				<button
					style={{ background: "none", border: "none", cursor: "pointer", color: "#8e9297", padding: 4 }}
					onClick={onClose}
				>
					<Icon name="close" size={20} />
				</button>
			</div>

			{error && <div className="c2-banner error">{error}</div>}
			{success && <div className="c2-banner info">{success}</div>}

			<div className="c2-mod-tabs">
				<button className={`c2-mod-tab${tab === "reports" ? " active" : ""}`} onClick={() => setTab("reports")}>
					Reports {reports.length > 0 && `(${reports.length})`}
				</button>
				<button className={`c2-mod-tab${tab === "actions" ? " active" : ""}`} onClick={() => setTab("actions")}>
					Actions
				</button>
				<button className={`c2-mod-tab${tab === "automod" ? " active" : ""}`} onClick={() => setTab("automod")}>
					Auto-Mod
				</button>
				<button className={`c2-mod-tab${tab === "emojis" ? " active" : ""}`} onClick={() => setTab("emojis")}>
					Custom Emojis
				</button>
				{canBan && (
					<button className={`c2-mod-tab${tab === "roles" ? " active" : ""}`} onClick={() => setTab("roles")}>
						Roles &amp; Perms
					</button>
				)}
				{canBan && (
					<button className={`c2-mod-tab${tab === "audit" ? " active" : ""}`} onClick={() => setTab("audit")}>
						Audit Log
					</button>
				)}
			</div>

			{loading && <div style={{ color: "#8e9297", fontSize: 13 }}>Loading…</div>}

			{/* Reports tab */}
			{tab === "reports" && !loading && (
				<div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
					{reports.length === 0 && (
						<div style={{ color: "#8e9297", fontSize: 13 }}>No pending reports.</div>
					)}
					{reports.map((r) => (
						<div key={r.id} className="c2-mod-report">
							<div className="c2-mod-report-meta">
								Reported by <strong>{typeof r.reporter === "string" ? r.reporter : (r.reporter?.displayName || r.reporter?.name || r.reporterId || "Unknown")}</strong> · {timeStr(r.createdAt)}
							</div>
							{r.reason && (
								<div style={{ fontSize: 12, color: "#faa61a" }}>Reason: {r.reason}</div>
							)}
							{r.message && (
								<div className="c2-mod-report-text">
									<strong>{r.message.author?.displayName || r.message.author?.name}:</strong>{" "}
									{r.message.text?.slice(0, 200)}
								</div>
							)}
							<div className="c2-mod-report-actions">
								<button className="c2-mod-btn" onClick={() => resolveReport(r, "dismiss")}>
									Dismiss
								</button>
								<button className="c2-mod-btn danger" onClick={() => resolveReport(r, "delete")}>
									Delete message
								</button>
								<button className="c2-mod-btn" onClick={() => {
									const mins = parseInt(window.prompt("Mute for how many minutes?") || "", 10);
									if (mins > 0) resolveReport(r, "mute", mins);
								}}>
									Mute user
								</button>
							</div>
						</div>
					))}
				</div>
			)}

			{/* Actions tab */}
			{tab === "actions" && (
				<div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
					{/* Mute */}
					<div>
						<div className="c2-form-label">Mute user</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
							<input
								className="c2-form-input"
								style={{ flex: 2, minWidth: 120 }}
								placeholder="Username or ID"
								value={muteTarget}
								onChange={(e) => setMuteTarget(e.target.value)}
							/>
							<input
								className="c2-form-input"
								style={{ flex: 1, minWidth: 80 }}
								placeholder="Minutes"
								type="number"
								min={1}
								value={muteMinutes}
								onChange={(e) => setMuteMinutes(e.target.value)}
							/>
							<button className="c2-btn-primary" onClick={muteUser}>
								Mute
							</button>
						</div>
					</div>

					{/* Ban (admin+) */}
					{canBan && (
						<div>
							<div className="c2-form-label">Ban user</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
								<input
									className="c2-form-input"
									style={{ flex: 2, minWidth: 120 }}
									placeholder="Username or ID"
									value={banTarget}
									onChange={(e) => setBanTarget(e.target.value)}
								/>
								<input
									className="c2-form-input"
									style={{ flex: 1, minWidth: 80 }}
									placeholder="Minutes (blank = permanent)"
									type="number"
									min={1}
									value={banMinutes}
									onChange={(e) => setBanMinutes(e.target.value)}
								/>
								<button
									className="c2-btn-primary"
									style={{ background: "#ed4245" }}
									onClick={banUser}
								>
									Ban
								</button>
							</div>
						</div>
					)}

					{/* Mod Actions (Kick, Purge User Messages, Channel Slowmode) */}
					<div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 16 }}>
						<div className="c2-form-label" style={{ color: "#f2f3f5", fontSize: 13 }}>Mod Actions</div>

						<div>
							<div className="c2-form-label">Kick user</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
								<input
									className="c2-form-input"
									style={{ flex: "2 1 130px" }}
									placeholder="Username or ID"
									value={kickTarget}
									onChange={(e) => setKickTarget(e.target.value)}
								/>
								<input
									className="c2-form-input"
									style={{ flex: "2 1 150px" }}
									placeholder="Reason (optional)"
									value={kickReason}
									onChange={(e) => setKickReason(e.target.value)}
								/>
								<button
									type="button"
									className="c2-btn-primary"
									style={{ background: "#f0b232", color: "#1e1f22" }}
									onClick={kickUser}
									disabled={!kickTarget.trim()}
								>
									Kick
								</button>
							</div>
						</div>

						<div>
							<div className="c2-form-label">Purge user&apos;s messages</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
								<input
									className="c2-form-input"
									style={{ flex: "2 1 140px" }}
									placeholder="Username or ID"
									value={purgeUserTarget}
									onChange={(e) => setPurgeUserTarget(e.target.value)}
								/>
								<select
									className="c2-form-input"
									style={{ flex: "1 1 130px" }}
									value={purgeChannelId}
									onChange={(e) => setPurgeChannelId(e.target.value)}
								>
									<option value="">All channels</option>
									{channels.map((ch) => (
										<option key={ch.id} value={ch.id}>#{ch.name}</option>
									))}
								</select>
								<button
									type="button"
									className="c2-btn-primary"
									style={{ background: "#ed4245" }}
									onClick={purgeUserMessages}
									disabled={!purgeUserTarget.trim()}
								>
									Purge User
								</button>
							</div>
						</div>

						<div>
							<div className="c2-form-label">Channel Slowmode</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
								<select
									className="c2-form-input"
									style={{ flex: "2 1 160px" }}
									value={slowmodeChannelId}
									onChange={(e) => {
										const id = e.target.value;
										setSlowmodeChannelId(id);
										const ch = channels.find((c) => c.id === id);
										setSlowmodeSeconds(String(ch?.slowmodeSeconds ?? ch?.slowmode ?? 0));
									}}
								>
									{channels.map((ch) => (
										<option key={ch.id} value={ch.id}>#{ch.name}</option>
									))}
								</select>
								<select
									className="c2-form-input"
									style={{ flex: "1 1 120px" }}
									value={slowmodeSeconds}
									disabled={!slowmodeChannelId || savingSlowmode}
									onChange={(e) => handleSlowmodeChange(e.target.value)}
								>
									<option value="0">Off</option>
									<option value="5">5s</option>
									<option value="10">10s</option>
									<option value="30">30s</option>
									<option value="60">60s</option>
								</select>
							</div>
						</div>
					</div>

					{mutes.length > 0 && (
						<div>
							<div className="c2-form-label">Active mutes ({mutes.length})</div>
							{mutes.map((m) => (
								<div key={m.userId} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 }}>
									<span style={{ flex: 1, color: "#dcddde" }}>{m.user?.displayName || m.userId} (until {timeStr(m.until)})</span>
									<button className="c2-btn-secondary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => unmuteUser(m.userId)}>Unmute</button>
								</div>
							))}
						</div>
					)}

					{canBan && bans.length > 0 && (
						<div>
							<div className="c2-form-label">Active bans ({bans.length})</div>
							{bans.map((b) => (
								<div key={b.userId} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13 }}>
									<span style={{ flex: 1, color: "#dcddde" }}>{b.user?.displayName || b.userId} ({b.until ? `until ${timeStr(b.until)}` : "permanent"})</span>
									<button className="c2-btn-secondary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => unbanUser(b.userId)}>Unban</button>
								</div>
							))}
						</div>
					)}

					{canBan && (
						<div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 14 }}>
							<div className="c2-form-label" style={{ color: "#ed4245" }}>Manual Chat Purge</div>
							<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
								<button
									className="c2-btn-secondary"
									style={{ padding: "6px 12px", fontSize: 12 }}
									onClick={async () => {
										if (!window.confirm("Purge all channel messages (keeping pinned)?")) return;
										try {
											const r = await api("POST", `${BASE}/admin/purge`, { scope: "channels", keepPinned: true });
											setError(`Purged ${r.removed || 0} channel message(s).`);
										} catch (e) { setError(e.message); }
									}}
								>
									Purge Channels (keep pinned)
								</button>
								<button
									className="c2-btn-secondary"
									style={{ padding: "6px 12px", fontSize: 12 }}
									onClick={async () => {
										if (!window.confirm("Purge ALL DM conversations and messages?")) return;
										try {
											const r = await api("POST", `${BASE}/admin/purge`, { scope: "dms" });
											setError(`Purged ${r.removed || 0} DM message(s).`);
										} catch (e) { setError(e.message); }
									}}
								>
									Purge All DMs
								</button>
								<button
									className="c2-btn-primary"
									style={{ background: "#ed4245", padding: "6px 12px", fontSize: 12 }}
									onClick={async () => {
										if (!window.confirm("Purge EVERYTHING (all channel messages, DMs, attachments, and reports)?")) return;
										try {
											const r = await api("POST", `${BASE}/admin/purge`, { scope: "all", keepPinned: false });
											setError(`Purged ${r.removed || 0} total message(s).`);
											refresh();
										} catch (e) { setError(e.message); }
									}}
								>
									Purge Everything
								</button>
							</div>
						</div>
					)}
				</div>
			)}

			{/* Auto-Mod tab */}
			{tab === "automod" && !loading && (
				<div className="c2-automod-panel">
					<label className="c2-automod-toggle">
						<input
							type="checkbox"
							checked={automod.enabled}
							onChange={(e) => setAutomod((prev) => ({ ...prev, enabled: e.target.checked }))}
						/>
						<span>Enable Auto-Moderation (blocked words, regexes &amp; spam burst protection)</span>
					</label>

					<div>
						<div className="c2-form-label">Custom Blocked Phrases ({automod.blockedPhrases.length})</div>
						<div className="c2-automod-input-row">
							<input
								className="c2-form-input"
								placeholder="Add blocked phrase…"
								value={phraseInput}
								onChange={(e) => setPhraseInput(e.target.value)}
								onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPhrase(); } }}
							/>
							<button type="button" className="c2-btn-secondary" onClick={addPhrase}>
								Add Phrase
							</button>
						</div>
						<div className="c2-automod-chips">
							{automod.blockedPhrases.length === 0 && (
								<span style={{ color: "#949ba4", fontSize: 12 }}>No custom blocked phrases.</span>
							)}
							{automod.blockedPhrases.map((p) => (
								<span key={p} className="c2-automod-chip">
									<span>{p}</span>
									<button type="button" onClick={() => removePhrase(p)} title="Remove">×</button>
								</span>
							))}
						</div>
					</div>

					<div>
						<div className="c2-form-label">Custom Regex Filters ({automod.blockedRegexes.length})</div>
						<div className="c2-automod-input-row">
							<input
								className="c2-form-input"
								placeholder="e.g. (free|cheap)\s+nitro"
								value={regexInput}
								onChange={(e) => setRegexInput(e.target.value)}
								onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addRegex(); } }}
							/>
							<button type="button" className="c2-btn-secondary" onClick={addRegex}>
								Add Regex
							</button>
						</div>
						<div className="c2-automod-chips">
							{automod.blockedRegexes.length === 0 && (
								<span style={{ color: "#949ba4", fontSize: 12 }}>No custom regexes.</span>
							)}
							{automod.blockedRegexes.map((rx) => (
								<span key={rx} className="c2-automod-chip regex">
									<code>/{rx}/i</code>
									<button type="button" onClick={() => removeRegex(rx)} title="Remove">×</button>
								</span>
							))}
						</div>
					</div>

					<div className="c2-automod-thresholds">
						<div>
							<div className="c2-form-label">Burst Limit (msgs)</div>
							<input
								className="c2-form-input"
								type="number"
								min={2}
								max={50}
								value={automod.burstLimit}
								onChange={(e) => setAutomod((prev) => ({ ...prev, burstLimit: e.target.value }))}
							/>
						</div>
						<div>
							<div className="c2-form-label">Window (seconds)</div>
							<input
								className="c2-form-input"
								type="number"
								min={1}
								max={120}
								value={automod.burstWindowSec}
								onChange={(e) => setAutomod((prev) => ({ ...prev, burstWindowSec: e.target.value }))}
							/>
						</div>
						<div>
							<div className="c2-form-label">Auto-Mute (minutes)</div>
							<input
								className="c2-form-input"
								type="number"
								min={1}
								max={1440}
								value={automod.autoMuteMinutes}
								onChange={(e) => setAutomod((prev) => ({ ...prev, autoMuteMinutes: e.target.value }))}
							/>
						</div>
					</div>

					<div>
						<button className="c2-btn-primary" onClick={saveAutomod} disabled={savingAutomod}>
							{savingAutomod ? "Saving…" : "Save Auto-Mod Settings"}
						</button>
					</div>
				</div>
			)}

			{/* Custom Emojis & Stickers tab */}
			{tab === "emojis" && !loading && (
				<div className="c2-mod-section">
					<form className="c2-emoji-mgr-form" onSubmit={createEmoji}>
						<div className="c2-form-label">Add Custom Emoji or Sticker</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
							<input
								className="c2-form-input"
								style={{ flex: "1 1 140px" }}
								placeholder="Name (e.g. math_cat)"
								value={emojiName}
								onChange={(e) => setEmojiName(e.target.value)}
								maxLength={32}
							/>
							<select
								className="c2-form-input"
								style={{ width: "auto" }}
								value={emojiKind}
								onChange={(e) => setEmojiKind(e.target.value)}
							>
								<option value="emoji">Emoji</option>
								<option value="sticker">Sticker</option>
							</select>
							<input
								className="c2-form-input"
								style={{ flex: "2 1 200px" }}
								placeholder="Image URL (or upload below)"
								value={emojiUrl}
								onChange={(e) => { setEmojiUrl(e.target.value); setEmojiFileId(null); }}
							/>
							<input
								ref={emojiFileRef}
								type="file"
								accept="image/png,image/jpeg,image/gif,image/webp"
								style={{ display: "none" }}
								onChange={handleEmojiFileUpload}
							/>
							<button
								type="button"
								className="c2-btn-secondary"
								onClick={() => emojiFileRef.current?.click()}
								disabled={uploadingEmoji}
							>
								{uploadingEmoji ? "Uploading…" : "Upload Image"}
							</button>
							<button type="submit" className="c2-btn-primary">
								Add
							</button>
						</div>
					</form>

					<div className="c2-emoji-mgr-list">
						{emojis.length === 0 && (
							<div style={{ color: "#8e9297", fontSize: 13 }}>No custom emojis or stickers yet.</div>
						)}
						{emojis.map((item) => {
							const url = item.url || (item.fileId ? `${BASE}/files/${item.fileId}` : "");
							return (
								<div key={item.id || item.name} className="c2-emoji-mgr-item">
									<img src={url} alt={item.name} />
									<div className="c2-emoji-mgr-meta">
										<span className="c2-emoji-mgr-name">:{item.name}:</span>
										<span className="c2-emoji-mgr-kind">{item.kind || (item.isSticker ? "sticker" : "emoji")}</span>
									</div>
									<button
										type="button"
										className="c2-mod-btn danger"
										onClick={() => deleteEmoji(item.id || item.name)}
									>
										Delete
									</button>
								</div>
							);
						})}
					</div>
				</div>
			)}

			{/* Roles & Channel Permissions tab (admin+) */}
			{tab === "roles" && canBan && !loading && (
				<div className="c2-mod-section">
					<form className="c2-role-create-form" onSubmit={createRole}>
						<div className="c2-form-label">Create Custom Role</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
							<input
								className="c2-form-input"
								style={{ flex: "1 1 160px" }}
								placeholder="Role name (e.g. Tutor)"
								value={newRoleName}
								onChange={(e) => setNewRoleName(e.target.value)}
								maxLength={32}
							/>
							<input
								className="c2-form-input"
								style={{ flex: "0 1 130px" }}
								placeholder="Icon (👑 / URL)"
								value={newRoleIcon}
								onChange={(e) => setNewRoleIcon(e.target.value)}
								maxLength={128}
							/>
							<input
								ref={roleIconFileRef}
								type="file"
								accept="image/*"
								hidden
								onChange={handleRoleIconUpload}
							/>
							<button
								type="button"
								className="c2-btn-secondary"
								disabled={uploadingRoleIcon}
								onClick={() => {
									roleIconTargetIdRef.current = null;
									roleIconFileRef.current?.click();
								}}
							>
								{uploadingRoleIcon ? "Uploading…" : "Upload Icon"}
							</button>
							<input
								type="color"
								value={newRoleColor}
								onChange={(e) => setNewRoleColor(e.target.value)}
								title="Role color"
								style={{ width: 38, height: 34, border: "none", background: "transparent", cursor: "pointer" }}
							/>
							<label className="c2-automod-toggle" style={{ margin: 0 }}>
								<input
									type="checkbox"
									checked={newRoleHoist}
									onChange={(e) => setNewRoleHoist(e.target.checked)}
								/>
								<span>Hoist in member list</span>
							</label>
							<button type="submit" className="c2-btn-primary">Create Role</button>
						</div>
						<div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
							<span style={{ fontSize: 11, color: "#949ba4" }}>Quick icons:</span>
							{["👑", "🛡️", "⚙️", "📢", "⚡", "🔥", "💎", "🎮", "⭐", "❤️"].map((ic) => (
								<button
									key={ic}
									type="button"
									className="c2-mod-btn"
									style={{ padding: "2px 6px" }}
									onClick={() => setNewRoleIcon(ic)}
								>
									{ic}
								</button>
							))}
						</div>
						<div className="c2-role-perms-grid">
							{ROLE_PERMISSIONS.map((p) => (
								<label key={p.key} className="c2-role-perm-check">
									<input
										type="checkbox"
										checked={!!newRolePerms[p.key]}
										onChange={(e) => setNewRolePerms((prev) => ({ ...prev, [p.key]: e.target.checked }))}
									/>
									<span>{p.label}</span>
								</label>
							))}
						</div>
					</form>

					<div>
						<div className="c2-form-label">Existing Roles ({roles.length})</div>
						{roles.length === 0 && (
							<div style={{ color: "#8e9297", fontSize: 13 }}>No custom roles created yet.</div>
						)}
						<div className="c2-role-list">
							{roles.map((r) => (
								<div key={r.id} className="c2-role-card">
									<div className="c2-role-card-head">
										<span className="c2-role-dot" style={{ background: r.color || "#5865f2" }} />
										{r.icon && (
											/^(https?:\/\/|\/api\/|data:image\/)/i.test(r.icon)
												? <img src={r.icon} alt="" style={{ width: 16, height: 16, borderRadius: 3, objectFit: "cover" }} />
												: <span style={{ fontSize: 15 }}>{r.icon}</span>
										)}
										<strong style={{ color: r.color || "#f2f3f5" }}>{r.name}</strong>
										{r.hoist && <span className="c2-role-hoist-badge">Hoisted</span>}
										<button
											type="button"
											className="c2-mod-btn"
											style={{ marginLeft: "auto" }}
											disabled={uploadingRoleIcon}
											onClick={() => {
												roleIconTargetIdRef.current = r.id;
												roleIconFileRef.current?.click();
											}}
										>
											Upload Icon
										</button>
										<button
											type="button"
											className="c2-mod-btn"
											onClick={async () => {
												const nextIcon = window.prompt(`Set icon (emoji or image URL) for ${r.name}:`, r.icon || "");
												if (nextIcon === null) return;
												try {
													const res = await api("PUT", `${BASE}/roles/${encodeURIComponent(r.id)}`, { icon: nextIcon.trim() });
													const updated = res?.role;
													if (updated) setRoles((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
													onRolesChanged?.();
												} catch (err) {
													setError(err.message);
												}
											}}
										>
											Set Icon
										</button>
										<button
											type="button"
											className="c2-mod-btn danger"
											onClick={() => deleteRole(r.id)}
										>
											Delete
										</button>
									</div>
									{Array.isArray(r.members) && r.members.length > 0 && (
										<div className="c2-role-members-chips">
											{r.members.map((uid) => (
												<span key={uid} className="c2-automod-chip">
													<span>{uid}</span>
													<button type="button" onClick={() => removeRoleMember(r.id, uid)} title="Remove">×</button>
												</span>
											))}
										</div>
									)}
								</div>
							))}
						</div>
					</div>

					<div>
						<div className="c2-form-label">Assign Role to User</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
							<input
								className="c2-form-input"
								style={{ flex: "1 1 150px" }}
								placeholder="Username or User ID"
								value={assignUserId}
								onChange={(e) => setAssignUserId(e.target.value)}
							/>
							<select
								className="c2-form-input"
								style={{ flex: "1 1 140px" }}
								value={assignRoleId}
								onChange={(e) => setAssignRoleId(e.target.value)}
							>
								{roles.map((r) => (
									<option key={r.id} value={r.id}>{r.name}</option>
								))}
							</select>
							<button type="button" className="c2-btn-primary" onClick={assignRole} disabled={!roles.length}>
								Assign
							</button>
						</div>
					</div>

					<div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 14 }}>
						<div className="c2-form-label">Channel Permission Matrix</div>
						<div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
							<select
								className="c2-form-input"
								style={{ flex: "1 1 150px" }}
								value={permChannelId}
								onChange={(e) => setPermChannelId(e.target.value)}
							>
								{channels.map((ch) => (
									<option key={ch.id} value={ch.id}>#{ch.name}</option>
								))}
							</select>
							<select
								className="c2-form-input"
								style={{ flex: "1 1 150px" }}
								value={permRoleId}
								onChange={(e) => setPermRoleId(e.target.value)}
							>
								{roles.map((r) => (
									<option key={r.id} value={r.id}>{r.name}</option>
								))}
							</select>
						</div>
						<div className="c2-role-perms-grid" style={{ marginBottom: 10 }}>
							{CHANNEL_PERMISSIONS.map((p) => (
								<label key={p.key} className="c2-role-perm-check">
									<input
										type="checkbox"
										checked={!!channelPerms[p.key]}
										onChange={(e) => setChannelPerms((prev) => ({ ...prev, [p.key]: e.target.checked }))}
									/>
									<span>{p.label}</span>
								</label>
							))}
						</div>
						<button
							type="button"
							className="c2-btn-primary"
							onClick={saveChannelPerms}
							disabled={!permChannelId || !permRoleId}
						>
							Save Channel Permissions
						</button>
					</div>
				</div>
			)}

			{/* Audit log tab (admin+) */}
			{tab === "audit" && canBan && !loading && (
				<div style={{ display: "flex", flexDirection: "column" }}>
					{audit.length === 0 && (
						<div style={{ color: "#8e9297", fontSize: 13 }}>No audit entries.</div>
					)}
					{audit.map((entry, i) => (
						<div key={i} className="c2-audit-entry">
							<span className="c2-audit-time">{timeStr(entry.at)}</span>
							<span className="c2-audit-action">
								<strong>{entry.by}</strong> {entry.action}{" "}
								{entry.target && <strong>{entry.target}</strong>}
								{entry.detail ? ` — ${entry.detail}` : ""}
							</span>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
