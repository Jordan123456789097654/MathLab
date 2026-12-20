// App Store: browse approved apps by category, search, see featured apps, read an app's details,
// and install, update, open or uninstall. Installs are saved in mathlabos-installed-v1 and show in the launcher.
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { useWindows } from "../windows/WindowManager.jsx";
import { Icon } from "../icons/OsIcon.jsx";
import "./storeApp.css";

const CATEGORIES = ["Productivity", "Developer tools", "Games", "Education"];
const INSTALLED_KEY = "mathlabos-installed-v1";
const ACCOUNT_KEY = "mathlabos-account-v1";

const PERMISSION_TEXT = {
	"files-pick": "Open files you choose",
	notifications: "Show notifications",
};

function readJson(key, fallback) {
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) : fallback;
	} catch {
		return fallback;
	}
}

function getInstalled() {
	return readJson(INSTALLED_KEY, {});
}

function setInstalled(map) {
	try {
		localStorage.setItem(INSTALLED_KEY, JSON.stringify(map));
	} catch {}
}

function viewerIsAdmin() {
	return readJson(ACCOUNT_KEY, {}).isAdmin === true;
}

function installApp(app) {
	const map = getInstalled();
	map[app.id] = { id: app.id, name: app.name, version: app.version, installedAt: Date.now() };
	setInstalled(map);
}

function uninstallApp(appId) {
	const map = getInstalled();
	delete map[appId];
	setInstalled(map);
	try {
		localStorage.removeItem("mathlabos-appdata-" + appId);
	} catch {}
}

// Status of an app for this device: not installed, installed, or an update is available.
function statusOf(app, installed) {
	const copy = installed[app.id];
	if (!copy) return "none";
	return copy.version === app.version ? "current" : "update";
}

function dateText(ts) {
	if (!ts) return "";
	return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function AppIcon({ icon, name, size = 56 }) {
	const [failed, setFailed] = useState(false);
	const isImg = icon && !failed && (
		icon.startsWith("data:image/png;base64,") ||
		icon.startsWith("data:image/jpeg;base64,") ||
		icon.startsWith("https://")
	);
	if (isImg) {
		return (
			<img
				className="st-icon"
				src={icon}
				alt=""
				width={size}
				height={size}
				loading="lazy"
				onError={() => setFailed(true)}
			/>
		);
	}
	return (
		<div className="st-icon st-icon--placeholder" style={{ width: size, height: size }} aria-hidden="true">
			{(name || "?").charAt(0).toUpperCase()}
		</div>
	);
}

function StarRating({ avgRating, ratingCount, compact = false }) {
	const count = Number(ratingCount || 0);
	const avg = Number(avgRating || 0);
	const rounded = Math.round(avg);
	return (
		<span
			className="st-rating"
			style={{
				display: "inline-flex",
				alignItems: "center",
				gap: 4,
				fontSize: compact ? 11 : 13,
				color: "var(--os-muted, #9aa0a6)",
			}}
			aria-label={count > 0 ? `${avg.toFixed(1)} out of 5 stars (${count} ratings)` : "No ratings yet"}
		>
			<span style={{ color: "#fbbc04", letterSpacing: 1 }} aria-hidden="true">
				{[1, 2, 3, 4, 5].map((n) => (n <= rounded ? "★" : "☆")).join("")}
			</span>
			{count > 0 ? (
				<span>{avg.toFixed(1)} ({count})</span>
			) : (
				<span>{compact ? "New" : "No ratings yet"}</span>
			)}
		</span>
	);
}

function getAppPermissions(app) {
	const list = [];
	const privacy = app?.privacy || {};
	if (privacy.usesFiles) list.push("Files");
	if (privacy.usesNotifications) list.push("Notifications");
	if (Array.isArray(app?.permissions)) {
		for (const p of app.permissions) {
			const label = PERMISSION_TEXT[p] || p;
			if (label && !list.includes(label)) list.push(label);
		}
	}
	return list;
}

// One app in a grid or row.
function AppCard({ app, installed, onOpen }) {
	const status = statusOf(app, installed);
	const perms = getAppPermissions(app);
	return (
		<button className="st-card" onClick={() => onOpen(app.id)} aria-label={"Details for " + app.name}>
			<AppIcon icon={app.icon} name={app.name} size={48} />
			<span className="st-card-body">
				<span className="st-card-name">{app.name}</span>
				<span className="st-card-dev">{app.developer}</span>
				<StarRating avgRating={app.avgRating} ratingCount={app.ratingCount} compact />
				<span className="st-card-summary">{app.summary}</span>
				<span
					style={{
						display: "inline-block",
						marginTop: 4,
						fontSize: 10,
						padding: "1px 7px",
						borderRadius: 999,
						border: "1px solid var(--os-border, rgba(128,128,128,0.25))",
						color: perms.length === 0 ? "#81c995" : "#fdd663",
						background: perms.length === 0 ? "rgba(129,201,149,0.1)" : "rgba(253,214,99,0.1)",
						width: "fit-content",
					}}
					title={perms.length === 0 ? "Permissions Audit: No special permissions" : "Permissions Audit: " + perms.join(", ")}
				>
					{perms.length === 0 ? "Audit: No permissions" : "Audit: " + perms.join(", ")}
				</span>
			</span>
			{status !== "none" && (
				<span
					className={"st-card-badge" + (status === "update" ? " st-card-badge--update" : "")}
					style={status === "update" ? { background: "#fbbc04", color: "#111" } : undefined}
				>
					{status === "update" ? "Update available" : "Installed"}
				</span>
			)}
		</button>
	);
}

function Row({ title, apps, installed, onOpen, onSeeAll }) {
	if (apps.length === 0) return null;
	return (
		<section className="st-section">
			<div className="st-section-head">
				<h2>{title}</h2>
				{onSeeAll && <button className="st-link" onClick={onSeeAll}>See all</button>}
			</div>
			<div className="st-row">
				{apps.map((app) => <AppCard key={app.id} app={app} installed={installed} onOpen={onOpen} />)}
			</div>
		</section>
	);
}

function Grid({ apps, installed, onOpen, empty }) {
	const [limit, setLimit] = useState(60);
	useEffect(() => { setLimit(60); }, [apps.length]);
	if (apps.length === 0) return <p className="st-empty">{empty}</p>;
	const visible = apps.slice(0, limit);
	return (
		<>
			<div className="st-grid">
				{visible.map((app) => <AppCard key={app.id} app={app} installed={installed} onOpen={onOpen} />)}
			</div>
			{apps.length > limit && (
				<div style={{ display: "flex", justifyContent: "center", marginTop: 16 }}>
					<button type="button" className="st-btn" onClick={() => setLimit((n) => n + 60)}>
						Show more ({apps.length - limit} remaining)
					</button>
				</div>
			)}
		</>
	);
}

// Full details for one app.
function Detail({ appId, installed, onChange, onBack, onOpenApp, onRemoveApp, onUpdateApp }) {
	const [app, setApp] = useState(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [confirmUninstall, setConfirmUninstall] = useState(false);
	const [removePromptOpen, setRemovePromptOpen] = useState(false);
	const [removeReason, setRemoveReason] = useState("");
	const [ratingInput, setRatingInput] = useState(0);
	const [hoverRating, setHoverRating] = useState(0);
	const [reviewText, setReviewText] = useState("");
	const [rateBusy, setRateBusy] = useState(false);
	const [rateMsg, setRateMsg] = useState("");
	const [rateErr, setRateErr] = useState("");
	const [galleryIdx, setGalleryIdx] = useState(null);
	const isAdmin = viewerIsAdmin();

	useEffect(() => {
		let cancelled = false;
		setApp(null);
		setError("");
		setConfirmUninstall(false);
		setRemovePromptOpen(false);
		setRemoveReason("");
		setRatingInput(0);
		setHoverRating(0);
		setReviewText("");
		setRateMsg("");
		setRateErr("");
		setGalleryIdx(null);
		api("GET", "/api/store/apps/" + encodeURIComponent(appId))
			.then((res) => !cancelled && setApp(res.app))
			.catch((err) => !cancelled && setError(err.message));
		return () => { cancelled = true; };
	}, [appId]);

	useEffect(() => {
		if (galleryIdx === null || !app?.screenshots?.length) return undefined;
		function onKey(e) {
			if (e.key === "Escape") setGalleryIdx(null);
			else if (e.key === "ArrowRight") setGalleryIdx((i) => (i + 1) % app.screenshots.length);
			else if (e.key === "ArrowLeft") setGalleryIdx((i) => (i - 1 + app.screenshots.length) % app.screenshots.length);
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [galleryIdx, app?.screenshots]);

	async function submitRating(e) {
		e.preventDefault();
		if (!ratingInput) {
			setRateErr("Select 1 to 5 stars first.");
			return;
		}
		setRateBusy(true);
		setRateErr("");
		setRateMsg("");
		try {
			const res = await api("POST", "/api/store/apps/" + encodeURIComponent(app.id) + "/rate", {
				rating: ratingInput,
				review: reviewText.trim(),
			});
			const updated = res.app || {
				...app,
				avgRating: res.avgRating ?? app.avgRating,
				ratingCount: res.ratingCount ?? app.ratingCount,
				reviews: res.reviews ?? app.reviews,
			};
			setApp(updated);
			onUpdateApp?.(updated);
			setReviewText("");
			setRateMsg("Thanks! Your rating has been saved.");
		} catch (err) {
			setRateErr(err.message);
		} finally {
			setRateBusy(false);
		}
	}

	if (error) return <div className="st-page"><BackButton onBack={onBack} /><p className="st-error">{error}</p></div>;
	if (!app) return <div className="st-page"><BackButton onBack={onBack} /><p className="st-empty">Loading…</p></div>;

	const status = statusOf(app, installed);
	const latest = (app.versions || []).slice().reverse();
	const permissions = (app.privacy || {});
	const permList = [];
	if (permissions.usesFiles) permList.push(PERMISSION_TEXT["files-pick"]);
	if (permissions.usesNotifications) permList.push(PERMISSION_TEXT.notifications);

	async function adminAction(path, body) {
		setBusy(true);
		try {
			const res = await api("POST", "/api/store/apps/" + app.id + path, body);
			if (path === "/remove") {
				onRemoveApp?.(app.id);
				return;
			}
			setApp(res.app);
			if (res.app) onUpdateApp?.(res.app);
		} catch (err) {
			setError(err.message);
		} finally {
			setBusy(false);
		}
	}

	function doInstall() {
		installApp(app);
		onChange();
	}

	function doUninstall() {
		uninstallApp(app.id);
		setConfirmUninstall(false);
		onChange();
	}

	return (
		<div className="st-page">
			<BackButton onBack={onBack} />
			<header className="st-hero">
				<AppIcon icon={app.icon} name={app.name} size={96} />
				<div className="st-hero-text">
					<div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
						<h1 style={{ margin: 0 }}>{app.name}</h1>
						{status === "update" && (
							<span
								className="st-card-badge st-card-badge--update"
								style={{ position: "static", background: "#fbbc04", color: "#111" }}
							>
								Update available
							</span>
						)}
					</div>
					<p className="st-dev">{app.developer} · {app.category}</p>
					<div style={{ margin: "4px 0 8px" }}>
						<StarRating avgRating={app.avgRating} ratingCount={app.ratingCount} />
					</div>
					<p className="st-summary">{app.summary}</p>
					{app.category === "Games" && (
						<div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, fontSize: 12, color: "var(--os-muted, #9aa0a6)" }}>
							<code>mathlab://games/{app.id}</code>
							<button
								type="button"
								className="st-btn"
								style={{ padding: "2px 8px", fontSize: 11 }}
								onClick={() => navigator.clipboard?.writeText?.(`mathlab://games/${app.id}`).catch(() => {})}
							>
								Copy link
							</button>
						</div>
					)}
					<div className="st-actions">
						{app.category === "Games" && (
							<button className="st-btn st-btn--primary" onClick={() => onOpenApp(app.id, app)}>
								Play in Browser
							</button>
						)}
						{status === "none" && <button className="st-btn st-btn--primary" onClick={doInstall}>Install</button>}
						{status === "update" && <button className="st-btn st-btn--primary" onClick={doInstall}>Update to {app.version}</button>}
						{status !== "none" && app.category !== "Games" && <button className="st-btn st-btn--primary" onClick={() => onOpenApp(app.id, app)}>Open</button>}
						{status !== "none" && !confirmUninstall && (
							<button className="st-btn" onClick={() => setConfirmUninstall(true)}>Uninstall</button>
						)}
						{status !== "none" && confirmUninstall && (
							<span className="st-confirm" style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
								<span className="st-muted">Uninstall {app.name} and delete its saved data?</span>
								<button className="st-btn st-btn--danger" onClick={doUninstall}>Confirm uninstall</button>
								<button className="st-btn" onClick={() => setConfirmUninstall(false)}>Cancel</button>
							</span>
						)}
					</div>
					{isAdmin && (
						<div className="st-actions st-admin">
							<button className="st-btn" disabled={busy} onClick={() => adminAction("/feature", { featured: !app.featured })}>
								{app.featured ? "Remove from featured" : "Feature this app"}
							</button>
							{!removePromptOpen ? (
								<button className="st-btn st-btn--danger" disabled={busy} onClick={() => { setRemoveReason(""); setRemovePromptOpen(true); }}>
									Remove from store
								</button>
							) : (
								<form
									className="st-confirm"
									style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
									onSubmit={(e) => {
										e.preventDefault();
										adminAction("/remove", { reason: removeReason.trim() });
									}}
								>
									<input
										type="text"
										value={removeReason}
										onChange={(e) => setRemoveReason(e.target.value)}
										placeholder="Reason for removal"
										aria-label={"Reason for removing " + app.name + " from the store"}
										autoFocus
										disabled={busy}
									/>
									<button type="submit" className="st-btn st-btn--danger" disabled={busy}>
										{busy ? "Removing…" : "Confirm remove"}
									</button>
									<button type="button" className="st-btn" disabled={busy} onClick={() => setRemovePromptOpen(false)}>
										Cancel
									</button>
								</form>
							)}
						</div>
					)}
				</div>
			</header>

			{app.screenshots && app.screenshots.length > 0 && (
				<section className="st-block">
					<h2>Screenshots</h2>
					<div className="st-shots">
						{app.screenshots.map((src, i) => (
							<button
								key={i}
								type="button"
								onClick={() => setGalleryIdx(i)}
								aria-label={`Preview ${app.name} screenshot ${i + 1}`}
								style={{ padding: 0, border: "none", background: "transparent", cursor: "pointer" }}
							>
								<img src={src} alt={app.name + " screenshot " + (i + 1)} />
							</button>
						))}
					</div>
				</section>
			)}

			{galleryIdx !== null && app.screenshots?.[galleryIdx] && (
				<div
					role="dialog"
					aria-modal="true"
					aria-label={`${app.name} screenshot preview`}
					onClick={() => setGalleryIdx(null)}
					style={{
						position: "fixed",
						inset: 0,
						background: "rgba(0,0,0,0.82)",
						display: "flex",
						flexDirection: "column",
						alignItems: "center",
						justifyContent: "center",
						zIndex: 1000,
						padding: 20,
						gap: 12,
					}}
				>
					<div onClick={(e) => e.stopPropagation()} style={{ maxWidth: "90%", maxHeight: "80vh", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
						<img
							src={app.screenshots[galleryIdx]}
							alt={`${app.name} screenshot ${galleryIdx + 1}`}
							style={{ maxWidth: "100%", maxHeight: "72vh", borderRadius: 10, boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}
						/>
						<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
							{app.screenshots.length > 1 && (
								<>
									<button type="button" className="st-btn" onClick={() => setGalleryIdx((i) => (i - 1 + app.screenshots.length) % app.screenshots.length)}>
										Prev
									</button>
									<span className="st-muted">{galleryIdx + 1} / {app.screenshots.length}</span>
									<button type="button" className="st-btn" onClick={() => setGalleryIdx((i) => (i + 1) % app.screenshots.length)}>
										Next
									</button>
								</>
							)}
							<button type="button" className="st-btn st-btn--primary" onClick={() => setGalleryIdx(null)}>
								Close
							</button>
						</div>
					</div>
				</div>
			)}

			<section className="st-block">
				<h2>About this app</h2>
				<p className="st-description">{app.description}</p>
			</section>

			<section className="st-block">
				<h2>Permissions</h2>
				{permList.length === 0 ? (
					<p className="st-muted">This app asks for no special permissions.</p>
				) : (
					<ul className="st-list">{permList.map((p) => <li key={p}>{p}</li>)}</ul>
				)}
			</section>

			<section className="st-block">
				<h2>Ratings &amp; Reviews</h2>
				<div style={{ marginBottom: 12 }}>
					<StarRating avgRating={app.avgRating} ratingCount={app.ratingCount} />
				</div>
				<form onSubmit={submitRating} style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 460, marginBottom: 16 }}>
					<div style={{ display: "flex", alignItems: "center", gap: 4 }} role="radiogroup" aria-label="Rate this app">
						{[1, 2, 3, 4, 5].map((star) => {
							const active = (hoverRating || ratingInput) >= star;
							return (
								<button
									key={star}
									type="button"
									aria-label={`Rate ${star} star${star === 1 ? "" : "s"}`}
									aria-pressed={ratingInput === star}
									onMouseEnter={() => setHoverRating(star)}
									onMouseLeave={() => setHoverRating(0)}
									onClick={() => setRatingInput(star)}
									style={{
										background: "transparent",
										border: "none",
										cursor: "pointer",
										fontSize: 22,
										lineHeight: 1,
										padding: "2px 4px",
										color: active ? "#fbbc04" : "var(--os-muted, #666)",
									}}
								>
									{active ? "★" : "☆"}
								</button>
							);
						})}
						{ratingInput > 0 && <span className="st-muted" style={{ marginLeft: 6 }}>{ratingInput} / 5</span>}
					</div>
					<textarea
						rows={2}
						maxLength={500}
						value={reviewText}
						onChange={(e) => setReviewText(e.target.value)}
						placeholder="Write a review (optional)…"
						aria-label="Review text"
						disabled={rateBusy}
						style={{ width: "100%", padding: 8, borderRadius: 6, border: "1px solid var(--os-border, #3c4043)", background: "var(--os-surface, #202124)", color: "inherit", resize: "vertical" }}
					/>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						<button type="submit" className="st-btn st-btn--primary" disabled={rateBusy}>
							{rateBusy ? "Submitting…" : "Submit rating"}
						</button>
						{rateMsg && <span className="st-muted" role="status">{rateMsg}</span>}
						{rateErr && <span className="st-error" role="alert">{rateErr}</span>}
					</div>
				</form>
				{Array.isArray(app.reviews) && app.reviews.length > 0 && (
					<ul className="st-versions">
						{app.reviews.slice(0, 15).map((r, i) => (
							<li key={r.id || `${r.user || r.username || "u"}-${i}`}>
								<strong>{r.username || r.user || "User"}</strong>
								<span style={{ color: "#fbbc04", marginLeft: 8 }}>{"★".repeat(Math.max(1, Math.min(5, Number(r.rating || 5))))}</span>
								{r.createdAt && <span className="st-muted"> · {dateText(r.createdAt)}</span>}
								{r.review && <p className="st-muted" style={{ marginTop: 4 }}>{r.review}</p>}
							</li>
						))}
					</ul>
				)}
			</section>

			<section className="st-block">
				<h2>Versions</h2>
				<ul className="st-versions">
					{latest.map((v) => (
						<li key={v.version + v.createdAt}>
							<strong>{v.version}</strong>
							<span className="st-muted"> · {dateText(v.createdAt)}</span>
							{v.changelog && <p className="st-muted">{v.changelog}</p>}
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}

function BackButton({ onBack }) {
	return (
		<button className="st-back" onClick={onBack}>
			<Icon name="back" size={16} /> Back
		</button>
	);
}

function LeaderboardsView({ installedCount }) {
	const [data, setData] = useState(null);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		api("GET", "/api/games/leaderboard")
			.then((res) => { if (!cancelled) { setData(res); setLoading(false); } })
			.catch((e) => { if (!cancelled) { setErr(e.message); setLoading(false); } });
		return () => { cancelled = true; };
	}, []);

	const entries = Array.isArray(data) ? data : (data?.leaderboard || data?.scores || data?.entries || []);
	const serverAchievements = Array.isArray(data?.achievements) ? data.achievements : [];
	const localBadges = [
		{ id: "explorer", title: "App Explorer", desc: "Installed at least 1 Store app", earned: installedCount >= 1 },
		{ id: "collector", title: "App Collector", desc: "Installed 3+ Store apps", earned: installedCount >= 3 },
		{ id: "challenger", title: "Arcade Challenger", desc: "Posted a score on the leaderboard", earned: entries.length > 0 },
	];
	const badges = serverAchievements.length > 0 ? serverAchievements : localBadges;

	return (
		<section className="st-section" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
			<div>
				<h2 style={{ marginBottom: 10 }}>Achievement Badges</h2>
				<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
					{badges.map((b, i) => {
						const earned = b.earned !== false;
						return (
							<div
								key={b.id || i}
								style={{
									padding: "12px 14px",
									borderRadius: 12,
									border: "1px solid var(--os-border, rgba(128,128,128,0.2))",
									background: earned ? "rgba(138, 180, 248, 0.1)" : "var(--os-surface2, rgba(128,128,128,0.06))",
									opacity: earned ? 1 : 0.6,
								}}
							>
								<div style={{ fontWeight: 600, fontSize: 13 }}>
									{earned ? "🏆 " : "🔒 "}{b.title || b.name}
								</div>
								<div className="st-muted" style={{ fontSize: 12, marginTop: 4 }}>{b.desc || b.description}</div>
							</div>
						);
					})}
				</div>
			</div>

			<div>
				<h2 style={{ marginBottom: 10 }}>Top Arcade Leaderboards</h2>
				{loading && <p className="st-empty">Loading leaderboards…</p>}
				{!loading && err && <p className="st-muted">Leaderboard unavailable: {err}</p>}
				{!loading && !err && entries.length === 0 && (
					<p className="st-empty">No arcade scores recorded yet. Play a game to claim #1!</p>
				)}
				{!loading && entries.length > 0 && (
					<table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
						<thead>
							<tr style={{ textAlign: "left", borderBottom: "1px solid var(--os-border)" }}>
								<th style={{ padding: "8px 10px" }}>Rank</th>
								<th style={{ padding: "8px 10px" }}>Player</th>
								<th style={{ padding: "8px 10px" }}>Game</th>
								<th style={{ padding: "8px 10px", textAlign: "right" }}>Score</th>
							</tr>
						</thead>
						<tbody>
							{entries.slice(0, 20).map((row, idx) => (
								<tr key={row.id || `${row.username || row.user}-${idx}`} style={{ borderBottom: "1px solid rgba(128,128,128,0.12)" }}>
									<td style={{ padding: "8px 10px", fontWeight: 600 }}>#{idx + 1}</td>
									<td style={{ padding: "8px 10px" }}>{row.username || row.player || row.user || "Player"}</td>
									<td style={{ padding: "8px 10px" }} className="st-muted">{row.game || row.gameId || "Arcade"}</td>
									<td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 600 }}>{row.score ?? 0}</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</div>
		</section>
	);
}

const SHELL_KEY = "mathlabos-shell-v1";

function ThemesView({ onOpenGames }) {
	const [themes, setThemes] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [status, setStatus] = useState("");
	const [showPublish, setShowPublish] = useState(false);
	const [busyId, setBusyId] = useState(null);
	const [activeThemeId, setActiveThemeId] = useState(() => readJson(SHELL_KEY, {}).customTheme?.id || null);

	// Publish form state
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [accentColor, setAccentColor] = useState("#8ab4f8");
	const [bgColor, setBgColor] = useState("#202124");
	const [surfaceColor, setSurfaceColor] = useState("#2d2f34");
	const [textColor, setTextColor] = useState("#e8eaed");
	const [glassBlur, setGlassBlur] = useState(12);
	const [cornerRadius, setCornerRadius] = useState("rounded");
	const [iconPack, setIconPack] = useState("default");
	const [wallpaperName, setWallpaperName] = useState("");
	const [wallpaperCss, setWallpaperCss] = useState("linear-gradient(145deg, #0b1e3d 0%, #0d4c7a 50%, #06b6c8 100%)");
	const [publishing, setPublishing] = useState(false);

	const meEmail = readJson(ACCOUNT_KEY, {}).email || "";
	const isAdmin = viewerIsAdmin();

	async function loadThemes() {
		setLoading(true);
		setErr("");
		try {
			const res = await api("GET", "/api/themes");
			setThemes(Array.isArray(res?.themes) ? res.themes : []);
		} catch (e) {
			setErr(e.message || "Could not load community themes.");
		} finally {
			setLoading(false);
		}
	}

	useEffect(() => {
		loadThemes();
	}, []);

	async function handleInstall(t) {
		setBusyId(t.id);
		setErr("");
		setStatus("");
		try {
			const res = await api("POST", `/api/themes/${encodeURIComponent(t.id)}/install`);
			const updated = res?.theme || { ...t, installs: (t.installs || 0) + 1 };
			setThemes((prev) => prev.map((x) => (x.id === t.id ? updated : x)));

			const shell = readJson(SHELL_KEY, {});
			shell.customTheme = {
				id: t.id,
				name: t.name,
				accentColor: t.accentColor,
				bgColor: t.bgColor,
				surfaceColor: t.surfaceColor,
				textColor: t.textColor,
				wallpaperCss: t.wallpaperCss || "",
			};
			shell.glassBlur = Number(t.glassBlur ?? 12);
			shell.cornerRadius = t.cornerRadius || "rounded";
			shell.iconPack = t.iconPack || "default";
			if (t.wallpaperCss) {
				shell.wallpaperType = "custom";
				shell.customWallpaperCss = t.wallpaperCss;
			}
			localStorage.setItem(SHELL_KEY, JSON.stringify(shell));
			setActiveThemeId(t.id);
			window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: shell }));
			if (t.wallpaperCss) {
				window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: { type: "custom", css: t.wallpaperCss } }));
			}
			setStatus(`Applied "${t.name}".`);
		} catch (e) {
			setErr(e.message || "Failed to apply theme.");
		} finally {
			setBusyId(null);
		}
	}

	function handleResetTheme() {
		const shell = readJson(SHELL_KEY, {});
		delete shell.customTheme;
		if (shell.wallpaperType === "custom") {
			shell.wallpaperType = "gradient";
			shell.wallpaperIndex = Number(shell.wallpaperIndex ?? 0);
			delete shell.customWallpaperCss;
		}
		localStorage.setItem(SHELL_KEY, JSON.stringify(shell));
		setActiveThemeId(null);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: shell }));
		window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: shell.wallpaperIndex ?? 0 }));
		setStatus("Reset to default OS theme.");
	}

	async function handlePublish(e) {
		e.preventDefault();
		setPublishing(true);
		setErr("");
		setStatus("");
		try {
			const res = await api("POST", "/api/themes", {
				name,
				description,
				accentColor,
				bgColor,
				surfaceColor,
				textColor,
				glassBlur: Number(glassBlur),
				cornerRadius,
				iconPack,
				wallpaperName,
				wallpaperCss,
			});
			if (res?.theme) {
				setThemes((prev) => [res.theme, ...prev]);
			} else {
				await loadThemes();
			}
			setName("");
			setDescription("");
			setWallpaperName("");
			setShowPublish(false);
			setStatus("Theme published to the community store.");
		} catch (e) {
			setErr(e.message || "Could not publish theme.");
		} finally {
			setPublishing(false);
		}
	}

	async function handleDelete(t) {
		setBusyId(t.id);
		setErr("");
		setStatus("");
		try {
			await api("DELETE", `/api/themes/${encodeURIComponent(t.id)}`);
			setThemes((prev) => prev.filter((x) => x.id !== t.id));
			if (activeThemeId === t.id) {
				handleResetTheme();
			}
			setStatus(`Deleted "${t.name}".`);
		} catch (e) {
			setErr(e.message || "Could not delete theme.");
		} finally {
			setBusyId(null);
		}
	}

	return (
		<section className="st-section">
			<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
				<div>
					<h2 style={{ margin: 0 }}>Themes &amp; Icon Packs</h2>
					<p className="st-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
						Community OS color themes, gradient wallpapers, and icon packs.
					</p>
				</div>
				<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
					<button type="button" className="st-btn" onClick={handleResetTheme}>
						Reset to Default Theme
					</button>
					<button
						type="button"
						className="st-btn st-btn--primary"
						onClick={() => setShowPublish((v) => !v)}
					>
						{showPublish ? "Close Form" : "Publish Theme"}
					</button>
				</div>
			</div>

			{err && <p className="st-error" style={{ marginBottom: 12 }}>{err}</p>}
			{status && <p className="st-muted" role="status" style={{ marginBottom: 12 }}>{status}</p>}

			{onOpenGames && (
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 12,
						flexWrap: "wrap",
						padding: "10px 14px",
						borderRadius: 10,
						border: "1px solid var(--os-border, rgba(128,128,128,0.2))",
						background: "var(--os-surface, rgba(255,255,255,0.03))",
						marginBottom: 14,
					}}
				>
					<span className="st-muted" style={{ fontSize: 13 }}>
						Looking for games? Launch the MathLab Games hub in the browser.
					</span>
					<button type="button" className="st-btn" onClick={onOpenGames}>
						Open Games
					</button>
				</div>
			)}

			{showPublish && (
				<form
					onSubmit={handlePublish}
					style={{
						background: "var(--os-surface, rgba(255,255,255,0.04))",
						border: "1px solid var(--os-border, rgba(128,128,128,0.2))",
						borderRadius: 12,
						padding: 16,
						marginBottom: 18,
						display: "grid",
						gap: 12,
					}}
				>
					<h3 style={{ margin: 0, fontSize: 15 }}>Publish Community Theme</h3>
					<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
						<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
							<span>Theme Name *</span>
							<input
								type="text"
								required
								maxLength={60}
								value={name}
								onChange={(e) => setName(e.target.value)}
								placeholder="Midnight Cyan"
								style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)" }}
							/>
						</label>
						<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
							<span>Wallpaper Name</span>
							<input
								type="text"
								maxLength={60}
								value={wallpaperName}
								onChange={(e) => setWallpaperName(e.target.value)}
								placeholder="Oceanic Glow"
								style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)" }}
							/>
						</label>
					</div>

					<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
						<span>Description</span>
						<input
							type="text"
							maxLength={240}
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="Crisp dark surfaces with vibrant cyan accents."
							style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)" }}
						/>
					</label>

					<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
						{[
							["Accent", accentColor, setAccentColor],
							["Background", bgColor, setBgColor],
							["Surface", surfaceColor, setSurfaceColor],
							["Text", textColor, setTextColor],
						].map(([label, val, setter]) => (
							<label key={label} style={{ display: "grid", gap: 4, fontSize: 12 }}>
								<span>{label}</span>
								<div style={{ display: "flex", gap: 6, alignItems: "center" }}>
									<input type="color" value={val} onChange={(e) => setter(e.target.value)} style={{ width: 32, height: 28, padding: 0, border: "none", background: "none" }} />
									<input
										type="text"
										value={val}
										onChange={(e) => setter(e.target.value)}
										pattern="^#[0-9a-fA-F]{6}$"
										style={{ width: "100%", padding: "5px 8px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)", fontFamily: "monospace", fontSize: 12 }}
									/>
								</div>
							</label>
						))}
					</div>

					<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
						<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
							<span>Glass Blur: {glassBlur}px</span>
							<input type="range" min={0} max={24} value={glassBlur} onChange={(e) => setGlassBlur(Number(e.target.value))} />
						</label>
						<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
							<span>Corner Radius</span>
							<select value={cornerRadius} onChange={(e) => setCornerRadius(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)" }}>
								<option value="sharp">Sharp</option>
								<option value="rounded">Rounded</option>
								<option value="pill">Pill</option>
							</select>
						</label>
						<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
							<span>Icon Pack</span>
							<select value={iconPack} onChange={(e) => setIconPack(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)" }}>
								<option value="default">Default</option>
								<option value="monochrome">Monochrome</option>
								<option value="vibrant">Vibrant</option>
							</select>
						</label>
					</div>

					<label style={{ display: "grid", gap: 4, fontSize: 12 }}>
						<span>Wallpaper Gradient CSS (linear-gradient / radial-gradient / hex)</span>
						<input
							type="text"
							maxLength={500}
							value={wallpaperCss}
							onChange={(e) => setWallpaperCss(e.target.value)}
							placeholder="linear-gradient(145deg, #0b1e3d 0%, #06b6c8 100%)"
							style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--os-border, rgba(128,128,128,0.3))", background: "var(--os-bg, #111)", color: "var(--os-text, #eee)", fontFamily: "monospace", fontSize: 12 }}
						/>
					</label>

					<div
						style={{
							height: 54,
							borderRadius: 8,
							background: wallpaperCss || bgColor,
							border: "1px solid rgba(128,128,128,0.25)",
							display: "flex",
							alignItems: "center",
							justifyContent: "space-between",
							padding: "0 14px",
						}}
					>
						<span style={{ background: surfaceColor, color: textColor, padding: "4px 10px", borderRadius: 6, fontSize: 12, fontWeight: 600 }}>
							{name || "Preview"}
						</span>
						<span style={{ background: accentColor, color: "#111", padding: "4px 10px", borderRadius: 6, fontSize: 12, fontWeight: 600 }}>
							Accent
						</span>
					</div>

					<div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
						<button type="button" className="st-btn" onClick={() => setShowPublish(false)}>Cancel</button>
						<button type="submit" className="st-btn st-btn--primary" disabled={publishing}>
							{publishing ? "Publishing…" : "Publish"}
						</button>
					</div>
				</form>
			)}

			{loading ? (
				<p className="st-muted">Loading community themes…</p>
			) : themes.length === 0 ? (
				<p className="st-empty">No community themes yet. Be the first to publish one!</p>
			) : (
				<div className="st-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
					{themes.map((t) => {
						const isActive = activeThemeId === t.id;
						const canDelete = isAdmin || (meEmail && t.author === meEmail);
						return (
							<div
								key={t.id}
								className="st-card"
								style={{
									display: "flex",
									flexDirection: "column",
									overflow: "hidden",
									padding: 0,
									cursor: "default",
									borderColor: isActive ? "var(--os-accent)" : undefined,
								}}
							>
								<div
									style={{
										height: 76,
										background: t.wallpaperCss || t.bgColor,
										position: "relative",
										display: "flex",
										alignItems: "flex-end",
										justifyContent: "space-between",
										padding: 10,
									}}
								>
									<div style={{ display: "flex", gap: 5 }}>
										{[t.bgColor, t.surfaceColor, t.accentColor, t.textColor].map((c, idx) => (
											<span
												key={idx}
												title={c}
												style={{
													width: 16,
													height: 16,
													borderRadius: "50%",
													background: c,
													border: "1.5px solid rgba(255,255,255,0.65)",
													boxShadow: "0 1px 3px rgba(0,0,0,0.4)",
												}}
											/>
										))}
									</div>
									{t.wallpaperName && (
										<span style={{ fontSize: 10, background: "rgba(0,0,0,0.55)", color: "#fff", padding: "2px 6px", borderRadius: 4 }}>
											{t.wallpaperName}
										</span>
									)}
								</div>

								<div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
									<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
										<strong style={{ fontSize: 14 }}>{t.name}</strong>
										<span className="st-muted" style={{ fontSize: 11 }}>{t.installs || 0} installs</span>
									</div>
									<div className="st-muted" style={{ fontSize: 11 }}>
										by {t.authorName || t.author || "Community"}
									</div>
									{t.description && (
										<p className="st-muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.35 }}>
											{t.description}
										</p>
									)}
									<div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11, marginTop: 2 }}>
										<span style={{ padding: "2px 6px", borderRadius: 4, background: "rgba(128,128,128,0.14)" }}>
											Icons: {t.iconPack || "default"}
										</span>
										<span style={{ padding: "2px 6px", borderRadius: 4, background: "rgba(128,128,128,0.14)" }}>
											{t.cornerRadius || "rounded"}
										</span>
										<span style={{ padding: "2px 6px", borderRadius: 4, background: "rgba(128,128,128,0.14)" }}>
											Blur: {t.glassBlur ?? 12}px
										</span>
									</div>

									<div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 8 }}>
										<button
											type="button"
											className="st-btn st-btn--primary"
											style={{ flex: 1 }}
											disabled={busyId === t.id}
											onClick={() => handleInstall(t)}
										>
											{busyId === t.id ? "Applying…" : isActive ? "Re-apply" : "Install & Apply"}
										</button>
										{canDelete && (
											<button
												type="button"
												className="st-btn st-btn--danger"
												disabled={busyId === t.id}
												onClick={() => handleDelete(t)}
											>
												Delete
											</button>
										)}
									</div>
								</div>
							</div>
						);
					})}
				</div>
			)}
		</section>
	);
}

export default function StoreApp() {
	const { openApp } = useWindows();
	return (
		<div className="st-root" style={{ alignItems: "center", justifyContent: "center", padding: 28 }}>
			<div
				style={{
					maxWidth: 440,
					width: "100%",
					padding: 24,
					borderRadius: 14,
					border: "1px solid var(--os-border)",
					background: "var(--os-surface2)",
					display: "flex",
					flexDirection: "column",
					gap: 12,
					textAlign: "center",
				}}
			>
				<div style={{ display: "inline-flex", justifyContent: "center", color: "var(--os-accent)" }}>
					<Icon name="store" size={32} />
				</div>
				<h2 style={{ margin: 0, fontSize: 18 }}>App Store is Disabled</h2>
				<p className="st-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
					Third-party app installs are currently disabled. You can still browse and equip Community Themes &amp; Packs in the <strong>Themes</strong> app, or play games at <code>mathlab://games</code>.
				</p>
				<div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 6 }}>
					<button
						type="button"
						className="st-btn st-btn--primary"
						onClick={() => openApp("themes")}
					>
						Open Themes
					</button>
					<button
						type="button"
						className="st-btn"
						onClick={() => openApp("browser", { url: "mathlab://games" })}
					>
						Open mathlab://games
					</button>
				</div>
			</div>
		</div>
	);
}

function DisabledStoreAppLegacy({ betaUnlocked = false }) {
	const { openApp } = useWindows();
	const [apps, setApps] = useState(null);
	const [error, setError] = useState("");
	const [view, setView] = useState({ name: "themes" }); // themes | home | category | search | installed | leaderboards | detail
	const [previousView, setPreviousView] = useState({ name: "themes" });
	const [query, setQuery] = useState("");
	const [installed, setInstalledState] = useState(() => getInstalled());
	const [updateBusy, setUpdateBusy] = useState(false);
	const [updateMsg, setUpdateMsg] = useState("");

	useEffect(() => {
		api("GET", "/api/store/apps")
			.then((res) => setApps(res.apps || []))
			.catch((err) => setError(err.message));
	}, []);

	const installedApps = useMemo(() => {
		if (!apps) return [];
		return apps.filter((a) => installed[a.id]);
	}, [apps, installed]);

	function refreshInstalled() {
		setInstalledState(getInstalled());
	}

	async function handleCheckAndUpdateAll() {
		setUpdateBusy(true);
		setUpdateMsg("");
		try {
			let serverUpdates = [];
			try {
				const res = await api("GET", "/api/store/updates");
				serverUpdates = Array.isArray(res) ? res : (res?.updates || res?.apps || []);
			} catch {
				// Fallback to loaded catalog comparison if /api/store/updates is unavailable
			}

			const currentInstalled = getInstalled();
			const byId = new Map((apps || []).map((a) => [a.id, a]));
			for (const u of serverUpdates) {
				if (u && u.id) byId.set(u.id, { ...(byId.get(u.id) || {}), ...u });
			}

			let updatedCount = 0;
			for (const [id, copy] of Object.entries(currentInstalled)) {
				const latest = byId.get(id);
				if (latest && latest.version && latest.version !== copy.version) {
					installApp(latest);
					updatedCount++;
				}
			}
			refreshInstalled();
			setUpdateMsg(
				updatedCount > 0
					? `Updated ${updatedCount} app${updatedCount === 1 ? "" : "s"} to the latest version.`
					: "All installed apps are up to date."
			);
		} catch (e) {
			setUpdateMsg(e.message || "Could not check for updates.");
		} finally {
			setUpdateBusy(false);
		}
	}

	function openDetail(id) {
		if (view.name !== "detail") setPreviousView(view);
		setView({ name: "detail", id });
	}

	function search(e) {
		e.preventDefault();
		setView({ name: "search" });
	}

	if (error) return <div className="st-root"><p className="st-error">Could not load the store: {error}</p></div>;
	if (!apps) return <div className="st-root"><p className="st-empty">Loading the store…</p></div>;

	const lower = query.trim().toLowerCase();
	const featured = apps.filter((a) => a.featured);
	const searchResults = lower
		? apps.filter((a) => a.name.toLowerCase().includes(lower) || (a.summary || "").toLowerCase().includes(lower) || (a.developer || "").toLowerCase().includes(lower))
		: [];
	const categoryApps = view.name === "category" ? apps.filter((a) => a.category === view.category) : [];

	return (
		<div className="st-root">
			<aside className="st-nav" aria-label="Store sections">
				<div className="st-brand">
					<span className="st-brand-icon"><Icon name="store" size={20} /></span>
					<span>Store</span>
				</div>
				<form className="st-search" onSubmit={search} role="search">
					<input
						type="search"
						value={query}
						onChange={(e) => { setQuery(e.target.value); setView({ name: "search" }); }}
						placeholder="Search apps"
						aria-label="Search apps"
					/>
				</form>
				<button className={"st-nav-item" + (view.name === "home" ? " is-active" : "")} onClick={() => setView({ name: "home" })}>Home</button>
				<button className={"st-nav-item" + (view.name === "installed" ? " is-active" : "")} onClick={() => { refreshInstalled(); setView({ name: "installed" }); }}>
					Installed <span className="st-count">{installedApps.length}</span>
				</button>
				<button className={"st-nav-item" + (view.name === "leaderboards" ? " is-active" : "")} onClick={() => setView({ name: "leaderboards" })}>
					Leaderboards
				</button>
				{betaUnlocked && (
					<button className={"st-nav-item" + (view.name === "themes" ? " is-active" : "")} onClick={() => setView({ name: "themes" })}>
						Themes &amp; Packs
					</button>
				)}
				<div className="st-nav-label">Categories</div>
				{CATEGORIES.map((c) => (
					<button
						key={c}
						className={"st-nav-item" + (view.name === "category" && view.category === c ? " is-active" : "")}
						onClick={() => setView({ name: "category", category: c })}
					>
						{c}
					</button>
				))}
			</aside>

			<main className="st-main">
				{view.name === "home" && (
					<>
						<Row title="Featured" apps={featured} installed={installed} onOpen={openDetail} />
						{CATEGORIES.map((c) => (
							<Row
								key={c}
								title={c}
								apps={apps.filter((a) => a.category === c).slice(0, 8)}
								installed={installed}
								onOpen={openDetail}
								onSeeAll={() => setView({ name: "category", category: c })}
							/>
						))}
						{apps.length === 0 && <p className="st-empty">No apps in the store yet.</p>}
					</>
				)}

				{view.name === "category" && (
					<section className="st-section">
						<h2>{view.category}</h2>
						<Grid apps={categoryApps} installed={installed} onOpen={openDetail} empty="No apps in this category yet." />
					</section>
				)}

				{view.name === "search" && (
					<section className="st-section">
						<h2>{lower ? "Results for “" + query.trim() + "”" : "Search"}</h2>
						{lower ? (
							<Grid apps={searchResults} installed={installed} onOpen={openDetail} empty="No apps match that search." />
						) : (
							<p className="st-empty">Type a name, a summary or a developer.</p>
						)}
					</section>
				)}

				{view.name === "installed" && (
					<section className="st-section">
						<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
							<h2 style={{ margin: 0 }}>Installed on this device</h2>
							<button
								type="button"
								className="st-btn st-btn--primary"
								onClick={handleCheckAndUpdateAll}
								disabled={updateBusy}
							>
								{updateBusy ? "Checking…" : "Check & Update All"}
							</button>
						</div>
						{updateMsg && <p className="st-muted" role="status" style={{ marginBottom: 10 }}>{updateMsg}</p>}
						{installedApps.length === 0 && <p className="st-empty">You have not installed any apps yet.</p>}
						<ul className="st-installed">
							{installedApps.map((app) => (
								<li key={app.id}>
									<AppIcon icon={app.icon} name={app.name} size={40} />
									<button className="st-installed-name" onClick={() => openDetail(app.id)}>{app.name}</button>
									<span className="st-muted">{installed[app.id].version}</span>
									{installed[app.id].version !== app.version && (
										<span className="st-card-badge st-card-badge--update" style={{ position: "static", background: "#fbbc04", color: "#111" }}>
											Update available
										</span>
									)}
									<button
										className="st-btn"
										onClick={() => app.category === "Games" ? openApp("browser", { url: `mathlab://games/${app.id}` }) : openApp("store:" + app.id)}
									>
										Open
									</button>
								</li>
							))}
						</ul>
					</section>
				)}

				{view.name === "leaderboards" && (
					<LeaderboardsView installedCount={installedApps.length} />
				)}

				{view.name === "themes" && betaUnlocked && (
					<ThemesView onOpenGames={() => openApp("browser", { url: "mathlab://games" })} />
				)}

				{view.name === "detail" && (
					<Detail
						appId={view.id}
						installed={installed}
						onChange={refreshInstalled}
						onBack={() => setView(previousView)}
						onOpenApp={(id, appObj) => {
							const target = appObj || (apps || []).find((a) => a.id === id);
							if (target?.category === "Games") {
								openApp("browser", { url: `mathlab://games/${id}` });
							} else {
								openApp("store:" + id);
							}
						}}
						onRemoveApp={(id) => {
							setApps((prev) => (prev || []).filter((a) => a.id !== id));
							setView(previousView);
						}}
						onUpdateApp={(updated) => {
							setApps((prev) => (prev || []).map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
						}}
					/>
				)}
			</main>
		</div>
	);
}
