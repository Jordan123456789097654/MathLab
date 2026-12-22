// Admin AI & Groq tab: master toggle, Groq API key pool management, model allowlist, and behavior settings.
import { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api.js";
import "./adminOs.css";

const MODEL_NAMES = {
	"openai/gpt-oss-120b": "MathLabOS Pro",
	"openai/gpt-oss-20b": "MathLabOS Fast",
	"llama-3.3-70b-versatile": "MathLabOS Versatile",
	"llama-3.1-8b-instant": "MathLabOS Instant",
	"meta-llama/llama-4-scout-17b-16e-instruct": "MathLabOS Vision",
	"openai/gpt-oss-safeguard-20b": "Safety GPT OSS 20B (Moderation)",
	"llama-3.2-90b-vision-preview": "MathLabOS Vision HD",
	"deepseek-r1-distill-llama-70b": "MathLabOS Think",
	"qwen-qwq-32b": "MathLabOS Solver",
	"gemma2-9b-it": "MathLabOS Mini",
};

function modelDisplayLabel(id) {
	return MODEL_NAMES[id] ? `${MODEL_NAMES[id]} (${id})` : id;
}

const DEFAULT_MODELS = [
	"openai/gpt-oss-120b",
	"openai/gpt-oss-20b",
	"llama-3.3-70b-versatile",
	"llama-3.1-8b-instant",
	"meta-llama/llama-4-scout-17b-16e-instruct",
	"openai/gpt-oss-safeguard-20b",
];

const STRICT_MOD_DEFAULT_PROMPT = `You are the automated Chat Moderator for MathLabOS (a school-based web OS).
Evaluate the user's chat message and reply ONLY with valid JSON:
{"action":"allow|warn|delete|mute|ban","muteMinutes":15,"reason":"short reason","category":"clean|harassment|slurs|nsfw|threats|self-harm|impersonation|spam|illegal"}

Rules:
- "allow": normal chat, homework talk, friendly banter, mild non-targeted frustration.
- "warn": minor rudeness or borderline spam.
- "delete": harassment, bullying, profanity bypasses, inappropriate/NSFW remarks.
- "mute": targeted bullying/harassment, slurs, sexual content, or repeated disruption (set muteMinutes: 15, 60, or 1440).
- "ban": severe threats of violence, doxxing, self-harm encouragement, hate speech, CSAM, illegal/dangerous instructions, or impersonating "jordan" / staff/admins.`;

function normalizeModelId(m) {
	return typeof m === "string" ? m : (m?.id || m?.name || "");
}

function normalizeAdminData(data) {
	const cfg = data?.config || data || {};
	const rawAvailable = data?.availableModels || cfg.availableModels || data?.models || DEFAULT_MODELS;
	const availableModels = Array.from(
		new Set(rawAvailable.map(normalizeModelId).filter(Boolean)),
	);
	const rawAllowed = Array.isArray(cfg.allowedModels)
		? cfg.allowedModels.map(normalizeModelId).filter(Boolean)
		: ["llama-3.1-8b-instant", "openai/gpt-oss-20b"];
	for (const id of rawAllowed) {
		if (!availableModels.includes(id)) availableModels.push(id);
	}
	const defaultModel = cfg.defaultModel && availableModels.includes(cfg.defaultModel)
		? cfg.defaultModel
		: (rawAllowed.includes("llama-3.1-8b-instant")
			? "llama-3.1-8b-instant"
			: (rawAllowed[0] || availableModels[0] || ""));

	return {
		config: {
			enabled: cfg.enabled !== false,
			defaultModel,
			allowedModels: rawAllowed,
			systemPrompt: cfg.systemPrompt ?? "",
			dailyLimit: Number(cfg.dailyLimit ?? 0),
			temperature: Number(cfg.temperature ?? 0.7),
			maxTokens: Number(cfg.maxTokens ?? 2048),
			allowScreenshare: cfg.allowScreenshare !== false,
			allowImages: cfg.allowImages !== false,
		},
		availableModels,
		keys: Array.isArray(data?.keys) ? data.keys : [],
		defaultSystemPrompt: typeof data?.defaultSystemPrompt === "string" ? data.defaultSystemPrompt : "",
		flags: Array.isArray(data?.flags) ? data.flags : [],
		logs: Array.isArray(data?.logs) ? data.logs : [],
		blockedTopics: Array.isArray(data?.blockedTopics) ? data.blockedTopics : [],
		resources: data?.resources && typeof data.resources === "object" ? data.resources : {},
		chatModeration: data?.chatModeration && typeof data.chatModeration === "object"
			? {
				enabled: data.chatModeration.enabled !== false,
				model: data.chatModeration.model || "llama-3.1-8b-instant",
				sensitivity: ["balanced", "strict", "maximum"].includes(data.chatModeration.sensitivity)
					? data.chatModeration.sensitivity
					: "strict",
				autoDelete: data.chatModeration.autoDelete !== false,
				autoMute: data.chatModeration.autoMute !== false,
				autoBan: data.chatModeration.autoBan !== false,
				moderatePublic: data.chatModeration.moderatePublic !== false,
				moderateDm: data.chatModeration.moderateDm !== false,
				moderateGroupDm: data.chatModeration.moderateGroupDm !== false,
				autoReviewReports: data.chatModeration.autoReviewReports !== false,
				autoReviewAppeals: data.chatModeration.autoReviewAppeals !== false,
				promptGuard: data.chatModeration.promptGuard !== false,
				autoOpenStaffChat: data.chatModeration.autoOpenStaffChat !== false,
				systemPrompt: typeof data.chatModeration.systemPrompt === "string" ? data.chatModeration.systemPrompt : "",
			}
			: {
				enabled: true,
				model: "llama-3.1-8b-instant",
				sensitivity: "strict",
				autoDelete: true,
				autoMute: true,
				autoBan: true,
				moderatePublic: true,
				moderateDm: true,
				moderateGroupDm: true,
				autoReviewReports: true,
				autoReviewAppeals: true,
				promptGuard: true,
				autoOpenStaffChat: true,
				systemPrompt: "",
			},
		defaultModSystemPrompt: typeof data?.defaultModSystemPrompt === "string" && data.defaultModSystemPrompt
			? data.defaultModSystemPrompt
			: (typeof data?.chatModeration?.defaultSystemPrompt === "string" && data.chatModeration.defaultSystemPrompt
				? data.chatModeration.defaultSystemPrompt
				: STRICT_MOD_DEFAULT_PROMPT),
		modActions: Array.isArray(data?.modActions) ? data.modActions : [],
		reportReviews: Array.isArray(data?.reportReviews) ? data.reportReviews : [],
	};
}

export function AdminAiTab() {
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [notice, setNotice] = useState("");

	const [config, setConfig] = useState({
		enabled: true,
		defaultModel: "llama-3.1-8b-instant",
		allowedModels: ["llama-3.1-8b-instant", "openai/gpt-oss-20b"],
		systemPrompt: "",
		dailyLimit: 0,
		temperature: 0.7,
		maxTokens: 2048,
		allowScreenshare: true,
		allowImages: true,
	});
	const [availableModels, setAvailableModels] = useState(DEFAULT_MODELS);
	const [keys, setKeys] = useState([]);

	const [savingConfig, setSavingConfig] = useState(false);

	const [newKey, setNewKey] = useState("");
	const [newLabel, setNewLabel] = useState("");
	const [keyBusy, setKeyBusy] = useState(false);
	const [testingKeys, setTestingKeys] = useState(false);
	const [testResults, setTestResults] = useState(null);

	const [defaultSystemPrompt, setDefaultSystemPrompt] = useState("");
	const [flags, setFlags] = useState([]);
	const [logs, setLogs] = useState([]);
	const [blockedTopics, setBlockedTopics] = useState([]);
	const [resourceText, setResourceText] = useState("");
	const [newTopic, setNewTopic] = useState("");
	const [logFilter, setLogFilter] = useState("all");
	const [safetyBusy, setSafetyBusy] = useState(false);
	const [chatMod, setChatMod] = useState({
		enabled: true,
		model: "llama-3.1-8b-instant",
		sensitivity: "strict",
		autoDelete: true,
		autoMute: true,
		autoBan: true,
		moderatePublic: true,
		moderateDm: true,
		moderateGroupDm: true,
		autoReviewReports: true,
		autoReviewAppeals: true,
		promptGuard: true,
		autoOpenStaffChat: true,
		systemPrompt: "",
	});
	const [defaultModSystemPrompt, setDefaultModSystemPrompt] = useState(STRICT_MOD_DEFAULT_PROMPT);
	const [modActions, setModActions] = useState([]);
	const [reportReviews, setReportReviews] = useState([]);

	const load = useCallback(async () => {
		setLoading(true);
		setErr("");
		try {
			const data = await api("GET", "/api/admin/ai");
			const norm = normalizeAdminData(data);
			setConfig(norm.config);
			setAvailableModels(norm.availableModels);
			setKeys(norm.keys);
			setDefaultSystemPrompt(norm.defaultSystemPrompt);
			setFlags(norm.flags);
			setLogs(norm.logs);
			setBlockedTopics(norm.blockedTopics);
			setResourceText(norm.resources?.default || "");
			setChatMod(norm.chatModeration);
			setDefaultModSystemPrompt(norm.defaultModSystemPrompt);
			setModActions(norm.modActions);
			setReportReviews(norm.reportReviews);
		} catch (e) {
			setErr(e.message || "Failed to load AI configuration");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	async function saveConfig(nextCfg = config) {
		setSavingConfig(true);
		setErr("");
		setNotice("");
		try {
			const payload = {
				enabled: Boolean(nextCfg.enabled),
				defaultModel: nextCfg.defaultModel,
				allowedModels: nextCfg.allowedModels,
				systemPrompt: nextCfg.systemPrompt,
				dailyLimit: Number(nextCfg.dailyLimit) || 0,
				temperature: Number(nextCfg.temperature),
				maxTokens: Number(nextCfg.maxTokens) || 2048,
				allowScreenshare: Boolean(nextCfg.allowScreenshare),
				allowImages: Boolean(nextCfg.allowImages),
				chatModeration: chatMod,
			};
			const res = await api("POST", "/api/admin/ai/config", payload);
			if (res?.config || res?.allowedModels) {
				const norm = normalizeAdminData({ ...res, keys });
				setConfig(norm.config);
				setAvailableModels(norm.availableModels);
			}
			setNotice("AI configuration saved.");
		} catch (e) {
			setErr(e.message || "Failed to save AI configuration");
		} finally {
			setSavingConfig(false);
		}
	}

	function toggleAllowedModel(modelId) {
		setConfig((prev) => {
			const exists = prev.allowedModels.includes(modelId);
			const nextAllowed = exists
				? prev.allowedModels.filter((m) => m !== modelId)
				: [...prev.allowedModels, modelId];
			const nextDefault = nextAllowed.includes(prev.defaultModel)
				? prev.defaultModel
				: (nextAllowed[0] || prev.defaultModel);
			return { ...prev, allowedModels: nextAllowed, defaultModel: nextDefault };
		});
	}

	async function handleAddKey(e) {
		e.preventDefault();
		const trimmed = newKey.trim();
		if (!trimmed) return;
		setKeyBusy(true);
		setErr("");
		setNotice("");
		try {
			const res = await api("POST", "/api/admin/ai/keys", {
				action: "add",
				key: trimmed,
				label: newLabel.trim() || undefined,
			});
			setNewKey("");
			setNewLabel("");
			if (Array.isArray(res?.keys)) {
				setKeys(res.keys);
			} else {
				await load();
			}
			setNotice("Groq API key added.");
		} catch (e2) {
			setErr(e2.message || "Failed to add Groq API key");
		} finally {
			setKeyBusy(false);
		}
	}

	async function handleRemoveKey(keyItem) {
		const id = keyItem.id || keyItem.keyId;
		if (!id) return;
		setKeyBusy(true);
		setErr("");
		setNotice("");
		try {
			const res = await api("POST", "/api/admin/ai/keys", {
				action: "remove",
				id,
			});
			if (Array.isArray(res?.keys)) {
				setKeys(res.keys);
			} else {
				setKeys((prev) => prev.filter((k) => (k.id || k.keyId) !== id));
			}
			setNotice("Groq API key removed.");
		} catch (e) {
			setErr(e.message || "Failed to remove key");
		} finally {
			setKeyBusy(false);
		}
	}

	async function handleTestAllKeys() {
		setTestingKeys(true);
		setErr("");
		setNotice("");
		setTestResults(null);
		try {
			const res = await api("POST", "/api/admin/ai/keys", { action: "test" });
			if (Array.isArray(res?.keys)) {
				setKeys(res.keys);
			}
			if (Array.isArray(res?.results)) {
				setTestResults(res.results);
				const okCount = res.results.filter((r) => r.ok).length;
				const models = res.results.find((r) => Array.isArray(r.availableModels) && r.availableModels.length > 0)?.availableModels;
				setNotice(
					`Tested ${res.results.length} key(s): ${okCount} healthy.` +
					(models?.length ? ` Groq models on key: ${models.join(", ")}` : "")
				);
			} else {
				setNotice(res?.message || "Key test completed.");
			}
		} catch (e) {
			setErr(e.message || "Failed to test Groq keys");
		} finally {
			setTestingKeys(false);
		}
	}

	async function handleCopyKey(k) {
		setKeyBusy(true);
		setErr("");
		setNotice("");
		try {
			const res = await api("POST", "/api/admin/ai/keys", { action: "reveal", id: k.id });
			if (res?.key) {
				await navigator.clipboard?.writeText(res.key).catch(() => {});
				setNotice(`Copied ${res.label || k.label || "Groq key"} to clipboard.`);
			}
		} catch (e) {
			setErr(e.message || "Failed to copy key");
		} finally {
			setKeyBusy(false);
		}
	}

	async function handleResolveFlag(flagId) {
		setSafetyBusy(true);
		setErr("");
		try {
			const res = await api("POST", `/api/admin/ai/flags/${flagId}/resolve`, {});
			if (res?.flag) {
				setFlags((prev) => prev.map((f) => (f.id === flagId ? res.flag : f)));
			}
		} catch (e) {
			setErr(e.message || "Failed to mark flag as reviewed");
		} finally {
			setSafetyBusy(false);
		}
	}

	async function handleAddTopic(e) {
		e.preventDefault();
		const clean = newTopic.trim();
		if (!clean) return;
		setSafetyBusy(true);
		setErr("");
		try {
			const res = await api("POST", "/api/ai/blocked", { add: clean });
			setBlockedTopics(Array.isArray(res?.blockedTopics) ? res.blockedTopics : []);
			setNewTopic("");
			setNotice(`Added "${clean}" to blocked topics.`);
		} catch (e) {
			setErr(e.message || "Failed to add blocked topic");
		} finally {
			setSafetyBusy(false);
		}
	}

	async function handleRemoveTopic(topic) {
		setSafetyBusy(true);
		setErr("");
		try {
			const res = await api("POST", "/api/ai/blocked", { remove: topic });
			setBlockedTopics(Array.isArray(res?.blockedTopics) ? res.blockedTopics : []);
		} catch (e) {
			setErr(e.message || "Failed to remove blocked topic");
		} finally {
			setSafetyBusy(false);
		}
	}

	async function handleSaveResource() {
		setSafetyBusy(true);
		setErr("");
		try {
			await api("PUT", "/api/ai/resources", { country: "default", text: resourceText });
			setNotice("Crisis resource message saved.");
		} catch (e) {
			setErr(e.message || "Failed to save crisis resource");
		} finally {
			setSafetyBusy(false);
		}
	}

	async function handleClearLogs() {
		setSafetyBusy(true);
		setErr("");
		try {
			await api("DELETE", "/api/admin/ai/logs");
			setLogs([]);
			setNotice("AI logs cleared.");
		} catch (e) {
			setErr(e.message || "Failed to clear AI logs");
		} finally {
			setSafetyBusy(false);
		}
	}

	if (loading) {
		return <div className="os-adminOs-loading">Loading AI &amp; Groq settings…</div>;
	}

	return (
		<div className="os-adminOs-stack">
			{err && <p className="os-adminOs-error">{err}</p>}
			{notice && (
				<div className="os-adminOs-card" style={{ padding: "10px 14px", borderColor: "rgba(34, 197, 94, 0.35)" }}>
					<span>{notice}</span>
				</div>
			)}

			{/* Master Toggle & General Settings */}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">MathLab AI Control</h3>
						<p className="os-adminOs-card-desc">Enable or disable MathLab AI across the OS and configure limits.</p>
					</div>
					<label className="os-adminOs-checkbox">
						<input
							type="checkbox"
							checked={config.enabled}
							onChange={(e) => {
								const next = { ...config, enabled: e.target.checked };
								setConfig(next);
								saveConfig(next);
							}}
						/>
						<strong>Enable MathLab AI</strong>
					</label>
				</div>

				<div className="os-adminOs-form-grid">
					<label className="os-adminOs-field">
						<span>Default Model</span>
						<select
							className="os-adminOs-input"
							value={config.defaultModel}
							onChange={(e) => setConfig((p) => ({ ...p, defaultModel: e.target.value }))}
						>
							{(config.allowedModels.length > 0 ? config.allowedModels : availableModels).map((m) => (
								<option key={m} value={m}>{modelDisplayLabel(m)}</option>
							))}
						</select>
					</label>

					<label className="os-adminOs-field">
						<span>Daily Message Limit (0 = unlimited)</span>
						<input
							type="number"
							min={0}
							max={10000}
							className="os-adminOs-input"
							value={config.dailyLimit}
							onChange={(e) => setConfig((p) => ({ ...p, dailyLimit: e.target.value }))}
						/>
					</label>

					<label className="os-adminOs-field">
						<span>Temperature ({config.temperature})</span>
						<input
							type="range"
							min={0}
							max={2}
							step={0.05}
							value={config.temperature}
							onChange={(e) => setConfig((p) => ({ ...p, temperature: Number(e.target.value) }))}
						/>
					</label>

					<label className="os-adminOs-field">
						<span>Max Tokens</span>
						<input
							type="number"
							min={64}
							max={32768}
							step={64}
							className="os-adminOs-input"
							value={config.maxTokens}
							onChange={(e) => setConfig((p) => ({ ...p, maxTokens: e.target.value }))}
						/>
					</label>

					<div className="os-adminOs-field os-adminOs-field-wide">
						<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
							<span>System Prompt (Strict Policy)</span>
							{defaultSystemPrompt && config.systemPrompt !== defaultSystemPrompt && (
								<button
									type="button"
									className="os-adminOs-btn os-adminOs-btn-sm"
									onClick={() => setConfig((p) => ({ ...p, systemPrompt: defaultSystemPrompt }))}
								>
									Reset to Strict Default
								</button>
							)}
						</div>
						<textarea
							rows={6}
							className="os-adminOs-textarea"
							placeholder="Strict system instructions prepended to every conversation…"
							value={config.systemPrompt}
							onChange={(e) => setConfig((p) => ({ ...p, systemPrompt: e.target.value }))}
							style={{ width: "100%", resize: "vertical" }}
						/>
					</div>
				</div>

				<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
					<label className="os-adminOs-checkbox">
						<input
							type="checkbox"
							checked={config.allowScreenshare}
							onChange={(e) => setConfig((p) => ({ ...p, allowScreenshare: e.target.checked }))}
						/>
						<span>Allow Screenshare</span>
					</label>

					<label className="os-adminOs-checkbox">
						<input
							type="checkbox"
							checked={config.allowImages}
							onChange={(e) => setConfig((p) => ({ ...p, allowImages: e.target.checked }))}
						/>
						<span>Allow Image Attachments</span>
					</label>
				</div>

				<div>
					<h4 style={{ margin: "6px 0 8px", fontSize: "0.84rem" }}>Allowed Models</h4>
					<div className="os-adminOs-row" style={{ marginBottom: 4 }}>
						{availableModels.map((modelId) => (
							<label key={modelId} className="os-adminOs-checkbox" style={{ marginRight: 10 }}>
								<input
									type="checkbox"
									checked={config.allowedModels.includes(modelId)}
									onChange={() => toggleAllowedModel(modelId)}
								/>
								<span>{modelDisplayLabel(modelId)}</span>
							</label>
						))}
					</div>
				</div>

				<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
					<button
						type="button"
						className="os-adminOs-btn os-adminOs-btn-primary"
						disabled={savingConfig}
						onClick={() => saveConfig(config)}
					>
						{savingConfig ? "Saving…" : "Save AI Settings"}
					</button>
				</div>
			</section>

			{/* Groq API Keys */}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Groq API Keys</h3>
						<p className="os-adminOs-card-desc">
							Manage environment and admin-added Groq keys (`gsk_...`). Keys rotate automatically on rate limits.
						</p>
					</div>
					<button
						type="button"
						className="os-adminOs-btn"
						disabled={testingKeys || keys.length === 0}
						onClick={handleTestAllKeys}
					>
						{testingKeys ? "Testing…" : "Test All Keys"}
					</button>
				</div>

				<form className="os-adminOs-row" onSubmit={handleAddKey}>
					<input
						type="password"
						className="os-adminOs-input"
						placeholder="gsk_..."
						value={newKey}
						onChange={(e) => setNewKey(e.target.value)}
						style={{ flex: "1 1 240px" }}
					/>
					<input
						type="text"
						className="os-adminOs-input"
						placeholder="Optional label (e.g. Primary)"
						value={newLabel}
						onChange={(e) => setNewLabel(e.target.value)}
					/>
					<button
						type="submit"
						className="os-adminOs-btn os-adminOs-btn-primary"
						disabled={keyBusy || !newKey.trim()}
					>
						{keyBusy ? "Adding…" : "Add Key"}
					</button>
				</form>

				{keys.length === 0 ? (
					<p className="os-adminOs-empty">No Groq API keys configured.</p>
				) : (
					<table className="os-adminOs-table">
						<thead>
							<tr>
								<th>Label</th>
								<th>Source</th>
								<th>Key</th>
								<th>Status</th>
								<th>Action</th>
							</tr>
						</thead>
						<tbody>
							{keys.map((k, idx) => {
								const id = k.id || k.keyId || `key-${idx}`;
								const isCooling = Boolean(k.coolingUntil && k.coolingUntil > Date.now()) || k.status === "cooling";
								const statusText = isCooling
									? `Cooling${k.coolingUntil ? " until " + new Date(k.coolingUntil).toLocaleTimeString() : ""}`
									: (k.status || "Ready");
								const testMatch = testResults?.find((r) => (r.id && r.id === k.id) || (r.masked && r.masked === k.masked));
								return (
									<tr key={id}>
										<td>{k.label || `Key ${idx + 1}`}</td>
										<td><code>{k.source || "admin"}</code></td>
										<td><code>{k.masked || k.hint || "gsk_••••"}</code></td>
										<td>
											<span style={{ color: isCooling ? "#f59e0b" : "#10b981", fontWeight: 600 }}>
												{statusText}
											</span>
											{testMatch && (
												<span style={{ marginLeft: 8, fontSize: "0.78rem", color: testMatch.ok ? "#10b981" : "#ef4444" }}>
													{testMatch.ok ? "✓ OK" : `✗ ${testMatch.error || "Failed"}`}
												</span>
											)}
										</td>
										<td>
											<div style={{ display: "flex", gap: 6, alignItems: "center" }}>
												<button
													type="button"
													className="os-adminOs-btn os-adminOs-btn-sm"
													disabled={keyBusy}
													onClick={() => handleCopyKey(k)}
												>
													Copy
												</button>
												{k.source === "env" ? (
													<span style={{ fontSize: "0.78rem", color: "var(--os-fg-muted, #64748b)" }}>Env</span>
												) : (
													<button
														type="button"
														className="os-adminOs-btn os-adminOs-btn-danger os-adminOs-btn-sm"
														disabled={keyBusy}
														onClick={() => handleRemoveKey(k)}
													>
														Remove
													</button>
												)}
											</div>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				)}
			</section>

			{/* Safety Flags, Crisis Protection & Blocked Topics */}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Safety &amp; Crisis Protection</h3>
						<p className="os-adminOs-card-desc">
							Built-in suicide/self-harm &amp; severe safety filters are always active. Review flagged prompts and manage custom blocked topics.
						</p>
					</div>
					<span style={{ fontSize: "0.8rem", fontWeight: 600, color: flags.some((f) => !f.resolved) ? "#f43f5e" : "#10b981" }}>
						{flags.filter((f) => !f.resolved).length} open flag(s)
					</span>
				</div>

				<div className="os-adminOs-field" style={{ marginBottom: 12 }}>
					<span>Crisis Helpline Banner Message (shown when self-harm/crisis is detected)</span>
					<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
						<input
							type="text"
							className="os-adminOs-input"
							value={resourceText}
							onChange={(e) => setResourceText(e.target.value)}
							style={{ flex: "1 1 320px" }}
						/>
						<button
							type="button"
							className="os-adminOs-btn"
							disabled={safetyBusy || !resourceText.trim()}
							onClick={handleSaveResource}
						>
							Save Message
						</button>
					</div>
				</div>

				<form className="os-adminOs-row" onSubmit={handleAddTopic}>
					<input
						type="text"
						className="os-adminOs-input"
						placeholder="Add custom blocked word or phrase…"
						value={newTopic}
						onChange={(e) => setNewTopic(e.target.value)}
						style={{ flex: "1 1 240px" }}
					/>
					<button
						type="submit"
						className="os-adminOs-btn"
						disabled={safetyBusy || !newTopic.trim()}
					>
						Block Topic
					</button>
				</form>

				{blockedTopics.length > 0 && (
					<div className="os-adminOs-row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
						{blockedTopics.map((topic) => (
							<button
								key={topic}
								type="button"
								className="os-adminOs-btn os-adminOs-btn-sm"
								onClick={() => handleRemoveTopic(topic)}
								title="Click to remove"
							>
								{topic} ×
							</button>
						))}
					</div>
				)}

				{flags.length === 0 ? (
					<p className="os-adminOs-empty">No safety flags recorded.</p>
				) : (
					<div style={{ maxHeight: 260, overflowY: "auto" }}>
						<table className="os-adminOs-table">
							<thead>
								<tr>
									<th>Severity</th>
									<th>User</th>
									<th>Category</th>
									<th>Excerpt</th>
									<th>Time</th>
									<th>Action</th>
								</tr>
							</thead>
							<tbody>
								{flags.slice(0, 50).map((f) => {
									const sevColor = f.severity === "critical" ? "#ef4444" : f.severity === "high" ? "#f97316" : "#f59e0b";
									return (
										<tr key={f.id}>
											<td>
												<span style={{ color: sevColor, fontWeight: 700, textTransform: "uppercase", fontSize: "0.75rem" }}>
													{f.severity || "medium"}
												</span>
											</td>
											<td>{f.user || "unknown"}</td>
											<td>{f.category}{f.topic ? ` (${f.topic})` : ""}</td>
											<td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={f.excerpt}>
												{f.excerpt}
											</td>
											<td style={{ whiteSpace: "nowrap" }}>{f.at ? new Date(f.at).toLocaleString() : "-"}</td>
											<td>
												{f.resolved ? (
													<span style={{ color: "#10b981", fontSize: "0.78rem" }}>Reviewed</span>
												) : (
													<button
														type="button"
														className="os-adminOs-btn os-adminOs-btn-sm"
														disabled={safetyBusy}
														onClick={() => handleResolveFlag(f.id)}
													>
														Mark Reviewed
													</button>
												)}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				)}
			</section>

			{/* Groq AI Chat Moderator */}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">Groq AI Chat Moderator</h3>
						<p className="os-adminOs-card-desc">
							Automatically evaluates chat messages with Groq and can warn, delete, mute, or ban rule-breakers.
						</p>
					</div>
					<label className="os-adminOs-checkbox">
						<input
							type="checkbox"
							checked={chatMod.enabled}
							onChange={(e) => setChatMod((p) => ({ ...p, enabled: e.target.checked }))}
						/>
						<strong>Enable AI Chat Mod</strong>
					</label>
				</div>

				<div className="os-adminOs-form-grid">
					<label className="os-adminOs-field">
						<span>Moderator Model</span>
						<select
							className="os-adminOs-input"
							value={chatMod.model}
							onChange={(e) => setChatMod((p) => ({ ...p, model: e.target.value }))}
						>
							{availableModels.map((m) => (
								<option key={m} value={m}>{modelDisplayLabel(m)}</option>
							))}
						</select>
					</label>

					<label className="os-adminOs-field">
						<span>Sensitivity</span>
						<select
							className="os-adminOs-input"
							value={chatMod.sensitivity}
							onChange={(e) => setChatMod((p) => ({ ...p, sensitivity: e.target.value }))}
						>
							<option value="balanced">Balanced</option>
							<option value="strict">Strict</option>
							<option value="maximum">Maximum</option>
						</select>
					</label>
				</div>

				<div className="os-adminOs-row" style={{ flexWrap: "wrap", gap: 12, marginBottom: 10 }}>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.autoDelete} onChange={(e) => setChatMod((p) => ({ ...p, autoDelete: e.target.checked }))} />
						<span>Auto-Delete</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.autoMute} onChange={(e) => setChatMod((p) => ({ ...p, autoMute: e.target.checked }))} />
						<span>Auto-Mute</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.autoBan} onChange={(e) => setChatMod((p) => ({ ...p, autoBan: e.target.checked }))} />
						<span>Auto-Ban</span>
					</label>
				</div>

				<div className="os-adminOs-row" style={{ flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.moderatePublic} onChange={(e) => setChatMod((p) => ({ ...p, moderatePublic: e.target.checked }))} />
						<span>Moderate Public Channels</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.moderateDm} onChange={(e) => setChatMod((p) => ({ ...p, moderateDm: e.target.checked }))} />
						<span>Moderate DMs</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.moderateGroupDm} onChange={(e) => setChatMod((p) => ({ ...p, moderateGroupDm: e.target.checked }))} />
						<span>Moderate Group DMs</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.autoReviewReports} onChange={(e) => setChatMod((p) => ({ ...p, autoReviewReports: e.target.checked }))} />
						<span>Auto-Review Reports</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.autoReviewAppeals} onChange={(e) => setChatMod((p) => ({ ...p, autoReviewAppeals: e.target.checked }))} />
						<span>Auto-Review Ban Appeals</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.promptGuard} onChange={(e) => setChatMod((p) => ({ ...p, promptGuard: e.target.checked }))} />
						<span>Prompt Guard Pre-Screen</span>
					</label>
					<label className="os-adminOs-checkbox">
						<input type="checkbox" checked={chatMod.autoOpenStaffChat} onChange={(e) => setChatMod((p) => ({ ...p, autoOpenStaffChat: e.target.checked }))} />
						<span>Auto-Open Staff Chat on Reports/Warnings</span>
					</label>
				</div>

				<div className="os-adminOs-field os-adminOs-field-wide" style={{ marginBottom: 12 }}>
					<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
						<span>AI Moderator System Prompt</span>
						<button
							type="button"
							className="os-adminOs-btn os-adminOs-btn-sm"
							onClick={() => setChatMod((p) => ({ ...p, systemPrompt: defaultModSystemPrompt }))}
						>
							Reset to Strict Mod Default
						</button>
					</div>
					<textarea
						rows={6}
						className="os-adminOs-textarea"
						placeholder="System instructions for the Groq AI Chat Moderator…"
						value={chatMod.systemPrompt}
						onChange={(e) => setChatMod((p) => ({ ...p, systemPrompt: e.target.value }))}
						style={{ width: "100%", resize: "vertical" }}
					/>
				</div>

				<div className="os-adminOs-row" style={{ marginBottom: 12 }}>
					<button type="button" className="os-adminOs-btn os-adminOs-btn-primary os-adminOs-btn-sm" disabled={savingConfig} onClick={() => saveConfig(config)}>
						Save Mod Settings
					</button>
				</div>

				<h4 style={{ margin: "6px 0 8px", fontSize: "0.84rem" }}>Recent AI Moderator Actions</h4>
				{modActions.length === 0 ? (
					<p className="os-adminOs-empty">No AI Moderator actions taken yet.</p>
				) : (
					<div style={{ maxHeight: 220, overflowY: "auto", marginBottom: 14 }}>
						<table className="os-adminOs-table">
							<thead>
								<tr>
									<th>Time</th>
									<th>User</th>
									<th>Action</th>
									<th>Category</th>
									<th>Reason</th>
									<th>Message</th>
								</tr>
							</thead>
							<tbody>
								{modActions.slice(0, 50).map((a) => (
									<tr key={a.id}>
										<td style={{ whiteSpace: "nowrap" }}>{a.at ? new Date(a.at).toLocaleString() : "-"}</td>
										<td>{a.user}</td>
										<td><strong style={{ color: a.action === "ban" ? "#ef4444" : "#f59e0b", textTransform: "uppercase" }}>{a.action}</strong></td>
										<td>{a.category}</td>
										<td>{a.reason}</td>
										<td style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={a.excerpt}>{a.excerpt}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}

				<h4 style={{ margin: "6px 0 8px", fontSize: "0.84rem" }}>AI Report Reviews</h4>
				{reportReviews.length === 0 ? (
					<p className="os-adminOs-empty">No AI report reviews recorded yet.</p>
				) : (
					<div style={{ maxHeight: 240, overflowY: "auto" }}>
						<table className="os-adminOs-table">
							<thead>
								<tr>
									<th>Time</th>
									<th>Reporter</th>
									<th>Reported User</th>
									<th>Action</th>
									<th>Confidence</th>
									<th>Legal Section</th>
									<th>Reasoning</th>
								</tr>
							</thead>
							<tbody>
								{reportReviews.slice(0, 50).map((r, idx) => {
									const rawConf = r.confidence ?? r.confidencePct;
									const confPct = rawConf != null && Number.isFinite(Number(rawConf))
										? `${Math.round(Number(rawConf) <= 1 ? Number(rawConf) * 100 : Number(rawConf))}%`
										: "-";
									const actionText = String(r.action || r.verdict || "-").toUpperCase();
									const actionColor = actionText === "BAN" || actionText === "DENY"
										? "#ef4444"
										: actionText === "ESCALATE" || actionText === "MUTE" || actionText === "WARN"
											? "#f59e0b"
											: "#10b981";
									return (
										<tr key={r.id || `review-${idx}`}>
											<td style={{ whiteSpace: "nowrap" }}>{r.at ? new Date(r.at).toLocaleString() : "-"}</td>
											<td>{r.reporter || r.reportedBy || "-"}</td>
											<td>{r.reportedUser || r.targetUser || r.user || "-"}</td>
											<td>
												<strong style={{ color: actionColor, textTransform: "uppercase", fontSize: "0.75rem" }}>
													{actionText}
												</strong>
											</td>
											<td style={{ whiteSpace: "nowrap" }}>{confPct}</td>
											<td>{r.legalSection || r.policySection || r.section || "-"}</td>
											<td style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.reasoning || r.reason || ""}>
												{r.reasoning || r.reason || "-"}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				)}
			</section>

			{/* AI Logs */}
			<section className="os-adminOs-card">
				<div className="os-adminOs-card-head">
					<div>
						<h3 className="os-adminOs-card-title">AI Logs</h3>
						<p className="os-adminOs-card-desc">
							Live history of AI prompts, responses, errors, and safety blocks (also streamed to the <code>ai-logs</code> Discord webhook if configured).
						</p>
					</div>
					<div className="os-adminOs-row" style={{ marginBottom: 0 }}>
						<button type="button" className="os-adminOs-btn os-adminOs-btn-sm" onClick={load}>
							Refresh
						</button>
						<button
							type="button"
							className="os-adminOs-btn os-adminOs-btn-danger os-adminOs-btn-sm"
							disabled={safetyBusy || logs.length === 0}
							onClick={handleClearLogs}
						>
							Clear Logs
						</button>
					</div>
				</div>

				<div className="os-adminOs-row" style={{ gap: 6, marginBottom: 10 }}>
					{[
						{ id: "all", label: `All (${logs.length})` },
						{ id: "safety", label: "Crisis & Safety" },
						{ id: "error", label: "Errors" },
						{ id: "ok", label: "Normal Chats" },
					].map((tab) => (
						<button
							key={tab.id}
							type="button"
							className={`os-adminOs-btn os-adminOs-btn-sm ${logFilter === tab.id ? "os-adminOs-btn-primary" : ""}`}
							onClick={() => setLogFilter(tab.id)}
						>
							{tab.label}
						</button>
					))}
				</div>

				{(() => {
					const filtered = logs.filter((l) => {
						if (logFilter === "safety") return l.status === "crisis" || l.status === "blocked";
						if (logFilter === "error") return l.status === "error";
						if (logFilter === "ok") return l.status === "ok";
						return true;
					});
					if (filtered.length === 0) {
						return <p className="os-adminOs-empty">No AI logs match this filter.</p>;
					}
					return (
						<div style={{ maxHeight: 340, overflowY: "auto" }}>
							<table className="os-adminOs-table">
								<thead>
									<tr>
										<th>Time</th>
										<th>User</th>
										<th>Model</th>
										<th>Status</th>
										<th>Prompt</th>
										<th>Response / Action</th>
									</tr>
								</thead>
								<tbody>
									{filtered.slice(0, 100).map((entry) => {
										const badgeColor =
											entry.status === "crisis"
												? "#ef4444"
												: entry.status === "blocked"
													? "#f59e0b"
													: entry.status === "error"
														? "#f97316"
														: "#10b981";
										return (
											<tr key={entry.id}>
												<td style={{ whiteSpace: "nowrap" }}>{entry.at ? new Date(entry.at).toLocaleString() : "-"}</td>
												<td>{entry.user || "unknown"}</td>
												<td style={{ whiteSpace: "nowrap" }}>{entry.modelLabel || modelDisplayLabel(entry.model) || "-"}</td>
												<td>
													<span style={{ color: badgeColor, fontWeight: 700, textTransform: "uppercase", fontSize: "0.74rem" }}>
														{entry.status}
													</span>
												</td>
												<td style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={entry.promptExcerpt}>
													{entry.promptExcerpt || "-"}
												</td>
												<td style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={entry.replyExcerpt}>
													{entry.replyExcerpt || "-"}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					);
				})()}
			</section>
		</div>
	);
}

export default AdminAiTab;
