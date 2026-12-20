// Admin AI & Groq tab: master toggle, Groq API key pool management, model allowlist, and behavior settings.
import { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api.js";
import "./adminOs.css";

const MODEL_NAMES = {
	"llama-3.3-70b-versatile": "MathLabOS Pro",
	"llama-3.1-8b-instant": "MathLabOS Fast",
	"meta-llama/llama-4-scout-17b-16e-instruct": "MathLabOS Vision",
	"llama-3.2-90b-vision-preview": "MathLabOS Vision HD",
	"deepseek-r1-distill-llama-70b": "MathLabOS Think",
	"qwen-qwq-32b": "MathLabOS Solver",
	"gemma2-9b-it": "MathLabOS Mini",
};

function modelDisplayLabel(id) {
	return MODEL_NAMES[id] ? `${MODEL_NAMES[id]} (${id})` : id;
}

const DEFAULT_MODELS = [
	"llama-3.3-70b-versatile",
	"llama-3.1-8b-instant",
	"meta-llama/llama-4-scout-17b-16e-instruct",
	"meta-llama/llama-4-maverick-17b-128e-instruct",
	"qwen/qwen3-32b",
	"gemma2-9b-it",
];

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
		: availableModels;
	for (const id of rawAllowed) {
		if (!availableModels.includes(id)) availableModels.push(id);
	}
	const defaultModel = cfg.defaultModel && availableModels.includes(cfg.defaultModel)
		? cfg.defaultModel
		: (rawAllowed[0] || availableModels[0] || "");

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
	};
}

export function AdminAiTab() {
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [notice, setNotice] = useState("");

	const [config, setConfig] = useState({
		enabled: true,
		defaultModel: DEFAULT_MODELS[0],
		allowedModels: [DEFAULT_MODELS[0], DEFAULT_MODELS[1]],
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

	const load = useCallback(async () => {
		setLoading(true);
		setErr("");
		try {
			const data = await api("GET", "/api/admin/ai");
			const norm = normalizeAdminData(data);
			setConfig(norm.config);
			setAvailableModels(norm.availableModels);
			setKeys(norm.keys);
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
				setNotice(`Tested ${res.results.length} key(s): ${okCount} healthy.`);
			} else {
				setNotice(res?.message || "Key test completed.");
			}
		} catch (e) {
			setErr(e.message || "Failed to test Groq keys");
		} finally {
			setTestingKeys(false);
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
						<span>System Prompt</span>
						<textarea
							rows={3}
							className="os-adminOs-textarea"
							placeholder="Optional system instructions prepended to every conversation…"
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
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				)}
			</section>
		</div>
	);
}

export default AdminAiTab;
