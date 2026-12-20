// Admin Safety tab: AI flags for review, the Groq key panel, crisis resources by country and the blocked-topic list.
// Excerpts are short (300 characters). Photos are never kept, so photo flags show only the category.
import { useEffect, useState, useCallback } from "react";
import { api, timeAgo } from "../../lib/api.js";
import "./adminOs.css";

function KeysPanel({ keys }) {
	if (!keys.length) return <p className="os-adminOs-muted">No Groq keys are set (GROQ_API_KEYS).</p>;
	return (
		<ul className="os-adminOs-list">
			{keys.map((k) => (
				<li key={k.number} className="os-adminOs-row">
					<strong>Key {k.number}</strong>
					<code>{k.hint}</code>
					<span className="os-adminOs-muted">
						{k.coolingUntil ? "Cooling down until " + new Date(k.coolingUntil).toLocaleTimeString() : "Ready"}
					</span>
				</li>
			))}
		</ul>
	);
}

function ResourcesEditor({ resources, countries, onSaved, setError }) {
	const [country, setCountry] = useState("default");
	const [text, setText] = useState(resources[country] || "");
	const [saving, setSaving] = useState(false);
	const [saved, setSaved] = useState("");

	useEffect(() => {
		setText(resources[country] || "");
		setSaved("");
	}, [country, resources]);

	async function save() {
		setSaving(true);
		setError("");
		try {
			await api("PUT", "/api/ai/resources", { country, text });
			setSaved("Saved. New replies use it straight away.");
			onSaved();
		} catch (err) {
			setError(err.message);
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="os-adminOs-card">
			<div className="os-adminOs-row">
				<label>
					Country{" "}
					<select value={country} onChange={(e) => setCountry(e.target.value)}>
						{Object.entries(countries).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
					</select>
				</label>
			</div>
			<textarea
				rows={3}
				maxLength={500}
				value={text}
				onChange={(e) => setText(e.target.value)}
				aria-label="Crisis resources text"
				style={{ width: "100%" }}
			/>
			<div className="os-adminOs-row">
				<button className="os-adminOs-btn os-adminOs-btn-sm" disabled={saving || !text.trim()} onClick={save}>
					{saving ? "Saving…" : "Save resources"}
				</button>
				{saved && <span className="os-adminOs-muted">{saved}</span>}
			</div>
		</div>
	);
}

function BlockedEditor({ blocked, onChange, setError }) {
	const [phrase, setPhrase] = useState("");

	async function call(body) {
		setError("");
		try {
			const res = await api("POST", "/api/ai/blocked", body);
			onChange(res.blocked);
		} catch (err) {
			setError(err.message);
		}
	}

	return (
		<div className="os-adminOs-card">
			<p className="os-adminOs-muted">
				The AI refuses any message that contains one of these phrases (not case sensitive). Up to 100 phrases.
			</p>
			<div className="os-adminOs-row">
				<input
					value={phrase}
					maxLength={80}
					placeholder="Phrase or topic"
					aria-label="Blocked phrase"
					onChange={(e) => setPhrase(e.target.value)}
				/>
				<button
					className="os-adminOs-btn os-adminOs-btn-sm"
					disabled={!phrase.trim()}
					onClick={() => { call({ add: phrase.trim() }); setPhrase(""); }}
				>
					Add
				</button>
			</div>
			{blocked.length === 0 && <p className="os-adminOs-muted">No blocked phrases.</p>}
			<ul className="os-adminOs-list">
				{blocked.map((p) => (
					<li key={p} className="os-adminOs-row">
						<code>{p}</code>
						<button className="os-adminOs-btn os-adminOs-btn-sm" onClick={() => call({ remove: p })}>Remove</button>
					</li>
				))}
			</ul>
		</div>
	);
}

export function SafetyTab() {
	const [data, setData] = useState(null);
	const [error, setError] = useState("");
	const [showResolved, setShowResolved] = useState(false);
	const [busyId, setBusyId] = useState("");
	const [appeals, setAppeals] = useState([]);
	const [appealBusyId, setAppealBusyId] = useState("");

	const load = useCallback(async () => {
		setError("");
		try {
			const [aiData, appealData] = await Promise.all([
				api("GET", "/api/ai/admin"),
				api("GET", "/api/admin/ban-appeals").catch(() => ({ appeals: [] })),
			]);
			setData(aiData);
			setAppeals(Array.isArray(appealData?.appeals) ? appealData.appeals : []);
		} catch (err) {
			setError(err.message);
		}
	}, []);

	useEffect(() => {
		load();
	}, [load]);

	async function review(id) {
		setBusyId(id);
		try {
			await api("POST", `/api/ai/flags/${encodeURIComponent(id)}/resolve`, {});
			await load();
		} catch (err) {
			setError(err.message);
		} finally {
			setBusyId("");
		}
	}

	async function toggleAi() {
		try {
			await api("POST", "/api/ai/enabled", { enabled: !data.enabled });
			await load();
		} catch (err) {
			setError(err.message);
		}
	}

	if (error && !data) return <p className="os-adminOs-error">{error}</p>;
	if (!data) return <p className="os-adminOs-loading">Loading safety data…</p>;

	const shown = showResolved ? data.flags : data.flags.filter((f) => !f.resolved);

	return (
		<div className="os-adminOs-section">
			{error && <p className="os-adminOs-error">{error}</p>}

			<div className="os-adminOs-row">
				<h2>Safety</h2>
				<span className="os-adminOs-muted">{data.flaggedThisWeek} flagged this week</span>
				<span className="os-adminOs-muted">{data.openFlags} waiting for review</span>
				<span className="os-adminOs-muted">Daily limit {data.dailyLimit} messages per person</span>
				<button className="os-adminOs-btn os-adminOs-btn-sm" onClick={toggleAi}>
					{data.enabled ? "Switch AI off" : "Switch AI on"}
				</button>
			</div>

			<h3>Flags</h3>
			<div className="os-adminOs-row">
				<button className="os-adminOs-btn os-adminOs-btn-sm" onClick={() => setShowResolved((v) => !v)}>
					{showResolved ? "Hide reviewed" : "Show reviewed"}
				</button>
			</div>
			{shown.length === 0 && <p className="os-adminOs-muted">Nothing to review.</p>}
			<ul className="os-adminOs-list">
				{shown.map((f) => (
					<li key={f.id} className="os-adminOs-card">
						<div className="os-adminOs-row">
							<strong>{f.category}</strong>
							<span className="os-adminOs-muted">{f.severity}</span>
							<span className="os-adminOs-muted">{f.user}</span>
							<span className="os-adminOs-muted">{timeAgo(f.at)}</span>
							{f.resolved ? (
								<span className="os-adminOs-muted">Reviewed by {f.resolvedBy}</span>
							) : (
								<button className="os-adminOs-btn os-adminOs-btn-sm" disabled={busyId === f.id} onClick={() => review(f.id)}>
									Mark reviewed
								</button>
							)}
						</div>
						<pre className="os-adminStore-code">{f.excerpt}</pre>
					</li>
				))}
			</ul>

			<h3>Groq keys</h3>
			<KeysPanel keys={data.keys} />

			<h3>Crisis resources by country</h3>
			<ResourcesEditor resources={data.resources} countries={data.countries} onSaved={load} setError={setError} />

			<h3>Blocked topics</h3>
			<BlockedEditor blocked={data.blocked} onChange={(list) => setData({ ...data, blocked: list })} setError={setError} />

			<h3>Ban Appeals</h3>
			{appeals.length === 0 ? (
				<p className="os-adminOs-muted">No ban appeals submitted.</p>
			) : (
				<ul className="os-adminOs-list">
					{appeals.map((a) => {
						const review = a.aiReview;
						const verdict = String(review?.verdict || review?.decision || review?.recommendation || "").toUpperCase();
						const verdictColor = verdict === "APPROVE"
							? "#10b981"
							: verdict === "DENY"
								? "#ef4444"
								: "#f59e0b";
						const verdictBg = verdict === "APPROVE"
							? "rgba(16, 185, 129, 0.16)"
							: verdict === "DENY"
								? "rgba(239, 68, 68, 0.16)"
								: "rgba(245, 158, 11, 0.16)";
						const rawConf = review?.confidence ?? review?.confidencePct;
						const confText = rawConf != null && Number.isFinite(Number(rawConf))
							? `${Math.round(Number(rawConf) <= 1 ? Number(rawConf) * 100 : Number(rawConf))}%`
							: null;
						const legalSection = review?.legalSection || review?.policySection || review?.section || "";
						const reasoning = review?.reasoning || review?.thinking || review?.summary || review?.reason || "";

						return (
							<li key={a.id} className="os-adminOs-card">
								<div className="os-adminOs-row">
									<strong>{a.username}</strong>
									<span className="os-adminOs-muted">{a.status.toUpperCase()}</span>
									<span className="os-adminOs-muted">Ban reason: {a.banReason || "-"}</span>
									<span className="os-adminOs-muted">{timeAgo(a.createdAt)}</span>
								</div>
								<pre className="os-adminStore-code">{a.message}</pre>
								{review && (
									<div
										style={{
											margin: "8px 0",
											padding: "10px 12px",
											borderRadius: 8,
											border: "1px solid rgba(148, 163, 184, 0.25)",
											background: "rgba(15, 23, 42, 0.35)",
											display: "grid",
											gap: 6,
										}}
									>
										<div className="os-adminOs-row" style={{ marginBottom: 0, gap: 8, flexWrap: "wrap" }}>
											<strong style={{ fontSize: "0.82rem" }}>AI Review</strong>
											{verdict && (
												<span
													style={{
														padding: "2px 8px",
														borderRadius: 999,
														fontSize: "0.74rem",
														fontWeight: 700,
														color: verdictColor,
														background: verdictBg,
														border: `1px solid ${verdictColor}`,
													}}
												>
													{verdict}
												</span>
											)}
											{confText && (
												<span className="os-adminOs-muted" style={{ fontSize: "0.8rem" }}>
													Confidence: <strong>{confText}</strong>
												</span>
											)}
											{legalSection && (
												<span className="os-adminOs-muted" style={{ fontSize: "0.8rem" }}>
													Legal Section: <code>{legalSection}</code>
												</span>
											)}
										</div>
										{reasoning && (
											<div style={{ fontSize: "0.82rem", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
												{reasoning}
											</div>
										)}
									</div>
								)}
								{a.status === "pending" && (
									<div className="os-adminOs-row" style={{ marginTop: 6, marginBottom: 0 }}>
										<button
											className="os-adminOs-btn os-adminOs-btn-sm os-adminOs-btn-primary"
											disabled={appealBusyId === a.id}
											onClick={async () => {
												setAppealBusyId(a.id);
												try {
													await api("POST", `/api/admin/ban-appeals/${encodeURIComponent(a.id)}/review`, { decision: "approved", note: "Appeal approved" });
													load();
												} catch (err) {
													setError(err.message);
												} finally {
													setAppealBusyId("");
												}
											}}
										>
											Approve &amp; Unban
										</button>
										<button
											className="os-adminOs-btn os-adminOs-btn-sm os-adminOs-btn-danger"
											disabled={appealBusyId === a.id}
											onClick={async () => {
												setAppealBusyId(a.id);
												try {
													await api("POST", `/api/admin/ban-appeals/${encodeURIComponent(a.id)}/review`, { decision: "denied", note: "Appeal denied" });
													load();
												} catch (err) {
													setError(err.message);
												} finally {
													setAppealBusyId("");
												}
											}}
										>
											Deny
										</button>
									</div>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
