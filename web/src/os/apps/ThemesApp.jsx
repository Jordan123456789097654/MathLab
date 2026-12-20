// Dedicated Community Themes & Packs browser app.
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import "./themesApp.css";

const SHELL_KEY = "mathlabos-shell-v1";
const ACCOUNT_KEY = "mathlabos-account-v1";

function readJson(key, fallback) {
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) : fallback;
	} catch {
		return fallback;
	}
}

function viewerIsAdmin() {
	return readJson(ACCOUNT_KEY, {}).isAdmin === true;
}

export default function ThemesApp() {
	const [themes, setThemes] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [status, setStatus] = useState("");
	const [query, setQuery] = useState("");
	const [busyId, setBusyId] = useState(null);
	const [previewTheme, setPreviewTheme] = useState(null);
	const [activeThemeId, setActiveThemeId] = useState(() => readJson(SHELL_KEY, {}).customTheme?.id || null);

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

	const filteredThemes = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return themes;
		return themes.filter((t) =>
			(t.name || "").toLowerCase().includes(q) ||
			(t.description || "").toLowerCase().includes(q) ||
			(t.authorName || t.author || "").toLowerCase().includes(q)
		);
	}, [themes, query]);

	async function handleEquip(t) {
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
				borderColor: t.borderColor || "",
				mutedTextColor: t.mutedTextColor || "",
				shelfBgColor: t.shelfBgColor || "",
				windowTitlebarColor: t.windowTitlebarColor || "",
				wallpaperCss: t.wallpaperCss || "",
			};
			shell.glassBlur = Number(t.glassBlur ?? 12);
			shell.cornerRadius = t.cornerRadius || "rounded";
			shell.iconPack = t.iconPack || "default";
			shell.windowShadow = t.windowShadow || "soft";
			shell.wallpaperDim = Number(t.wallpaperDim ?? 0);
			shell.fontFamily = t.fontFamily || "default";
			if (t.animatedWallpaper) {
				shell.wallpaperType = "dynamic";
				shell.dynamicWallpaper = t.animatedWallpaper;
				delete shell.customWallpaperCss;
			} else if (t.wallpaperCss) {
				shell.wallpaperType = "custom";
				shell.customWallpaperCss = t.wallpaperCss;
			}
			localStorage.setItem(SHELL_KEY, JSON.stringify(shell));
			setActiveThemeId(t.id);
			window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: shell }));
			if (t.animatedWallpaper) {
				window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: { type: "dynamic", preset: t.animatedWallpaper } }));
			} else if (t.wallpaperCss) {
				window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: { type: "custom", css: t.wallpaperCss } }));
			}
			setStatus(`Equipped "${t.name}".`);
		} catch (e) {
			setErr(e.message || "Failed to equip theme.");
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
			if (previewTheme?.id === t.id) {
				setPreviewTheme(null);
			}
			setStatus(`Deleted "${t.name}".`);
		} catch (e) {
			setErr(e.message || "Could not delete theme.");
		} finally {
			setBusyId(null);
		}
	}

	function handleOpenDeveloperPortal() {
		window.open("/developer", "_blank", "noopener,noreferrer");
	}

	return (
		<div className="thm-root">
			<header className="thm-header">
				<div className="thm-title-wrap">
					<h1>Community Themes &amp; Packs</h1>
					<p className="thm-subtitle">
						Browse, preview, and equip OS color themes, gradient wallpapers, and icon packs.
					</p>
				</div>
				<div className="thm-actions">
					<button type="button" className="thm-btn" onClick={handleResetTheme}>
						Reset to Default Theme
					</button>
					<button type="button" className="thm-btn thm-btn--primary" onClick={handleOpenDeveloperPortal}>
						Create / Upload Theme (/developer)
					</button>
				</div>
			</header>

			<div className="thm-toolbar">
				<input
					type="search"
					className="thm-search"
					value={query}
					onChange={(e) => setQuery(e.target.value)}
					placeholder="Search themes by name, author, or description…"
					aria-label="Search themes"
				/>
				<span className="thm-count">
					{filteredThemes.length} {filteredThemes.length === 1 ? "theme" : "themes"}
				</span>
			</div>

			<main className="thm-body">
				{err && <div className="thm-banner thm-banner--error" role="alert">{err}</div>}
				{status && <div className="thm-banner" role="status">{status}</div>}

				{loading ? (
					<p className="thm-empty">Loading community themes…</p>
				) : filteredThemes.length === 0 ? (
					<p className="thm-empty">
						{query.trim()
							? `No themes match "${query.trim()}".`
							: "No community themes yet. Visit /developer to create and upload one!"}
					</p>
				) : (
					<div className="thm-grid">
						{filteredThemes.map((t) => {
							const isActive = activeThemeId === t.id;
							const canDelete = isAdmin || (meEmail && t.author === meEmail);
							return (
								<article key={t.id} className={"thm-card" + (isActive ? " is-active" : "")}>
									<div
										className="thm-card-hero"
										style={{ background: t.wallpaperCss || t.bgColor }}
									>
										<div className="thm-swatches">
											{[
												t.bgColor,
												t.surfaceColor,
												t.accentColor,
												t.textColor,
												t.borderColor,
												t.mutedTextColor,
												t.shelfBgColor,
												t.windowTitlebarColor,
											].filter(Boolean).map((c, idx) => (
												<span
													key={idx}
													className="thm-swatch"
													title={c}
													style={{ background: c }}
												/>
											))}
										</div>
										{isActive && <span className="thm-active-pill">Equipped</span>}
									</div>

									<div className="thm-card-content">
										<div className="thm-card-top">
											<span className="thm-card-name">{t.name}</span>
											<span className="thm-card-meta">{t.installs || 0} equips</span>
										</div>
										<div className="thm-card-meta">
											by {t.authorName || t.author || "Community"}
										</div>
										{t.description && <p className="thm-card-desc">{t.description}</p>}

										<div className="thm-tags">
											<span className="thm-tag">Icons: {t.iconPack || "default"}</span>
											<span className="thm-tag">{t.cornerRadius || "rounded"}</span>
											<span className="thm-tag">Blur: {t.glassBlur ?? 12}px</span>
											{t.windowShadow && t.windowShadow !== "soft" && (
												<span className="thm-tag">Shadow: {t.windowShadow}</span>
											)}
											{t.fontFamily && t.fontFamily !== "default" && (
												<span className="thm-tag">Font: {t.fontFamily}</span>
											)}
											{Number(t.wallpaperDim) > 0 && (
												<span className="thm-tag">Dim: {t.wallpaperDim}%</span>
											)}
											{t.animatedWallpaper && (
												<span className="thm-tag">Live: {t.animatedWallpaper}</span>
											)}
										</div>

										<div className="thm-card-actions">
											<button
												type="button"
												className="thm-btn"
												onClick={() => setPreviewTheme(t)}
											>
												Preview
											</button>
											<button
												type="button"
												className="thm-btn thm-btn--primary"
												style={{ flex: 1 }}
												disabled={busyId === t.id}
												onClick={() => handleEquip(t)}
											>
												{busyId === t.id ? "Equipping…" : isActive ? "Re-equip" : "Equip"}
											</button>
											{canDelete && (
												<button
													type="button"
													className="thm-btn thm-btn--danger"
													disabled={busyId === t.id}
													onClick={() => handleDelete(t)}
												>
													Delete
												</button>
											)}
										</div>
									</div>
								</article>
							);
						})}
					</div>
				)}
			</main>

			{previewTheme && (
				<div
					className="thm-modal-backdrop"
					role="dialog"
					aria-modal="true"
					aria-label={`Preview ${previewTheme.name}`}
					onClick={() => setPreviewTheme(null)}
				>
					<div className="thm-modal" onClick={(e) => e.stopPropagation()}>
						<div
							className="thm-preview-stage"
							style={{ background: previewTheme.wallpaperCss || previewTheme.bgColor }}
						>
							<div
								className="thm-preview-window"
								style={{
									background: previewTheme.surfaceColor,
									color: previewTheme.textColor,
									borderRadius: previewTheme.cornerRadius === "sharp" ? 4 : previewTheme.cornerRadius === "pill" ? 18 : 10,
								}}
							>
								<div>
									<div style={{ fontWeight: 600, fontSize: 14 }}>{previewTheme.name}</div>
									<div style={{ fontSize: 11, opacity: 0.78 }}>
										Sample OS window surface
									</div>
								</div>
								<span
									style={{
										background: previewTheme.accentColor,
										color: "#111",
										padding: "5px 10px",
										borderRadius: 6,
										fontSize: 12,
										fontWeight: 600,
									}}
								>
									Accent
								</span>
							</div>
							<div className="thm-swatches">
								{[
									previewTheme.bgColor,
									previewTheme.surfaceColor,
									previewTheme.accentColor,
									previewTheme.textColor,
									previewTheme.borderColor,
									previewTheme.mutedTextColor,
									previewTheme.shelfBgColor,
									previewTheme.windowTitlebarColor,
								].filter(Boolean).map((c, idx) => (
									<span key={idx} className="thm-swatch" title={c} style={{ background: c }} />
								))}
							</div>
						</div>
						<div className="thm-modal-body">
							<div className="thm-card-top">
								<strong style={{ fontSize: 16 }}>{previewTheme.name}</strong>
								<span className="thm-card-meta">by {previewTheme.authorName || previewTheme.author || "Community"}</span>
							</div>
							{previewTheme.description && <p className="thm-card-desc">{previewTheme.description}</p>}
							<div className="thm-tags">
								<span className="thm-tag">Icons: {previewTheme.iconPack || "default"}</span>
								<span className="thm-tag">Corners: {previewTheme.cornerRadius || "rounded"}</span>
								<span className="thm-tag">Glass Blur: {previewTheme.glassBlur ?? 12}px</span>
								{previewTheme.windowShadow && previewTheme.windowShadow !== "soft" && (
									<span className="thm-tag">Shadow: {previewTheme.windowShadow}</span>
								)}
								{previewTheme.fontFamily && previewTheme.fontFamily !== "default" && (
									<span className="thm-tag">Font: {previewTheme.fontFamily}</span>
								)}
								{Number(previewTheme.wallpaperDim) > 0 && (
									<span className="thm-tag">Dim: {previewTheme.wallpaperDim}%</span>
								)}
								{previewTheme.animatedWallpaper && (
									<span className="thm-tag">Live: {previewTheme.animatedWallpaper}</span>
								)}
							</div>
							<div className="thm-card-actions">
								<button type="button" className="thm-btn" onClick={() => setPreviewTheme(null)}>
									Close
								</button>
								<button
									type="button"
									className="thm-btn thm-btn--primary"
									style={{ flex: 1 }}
									disabled={busyId === previewTheme.id}
									onClick={() => {
										handleEquip(previewTheme);
										setPreviewTheme(null);
									}}
								>
									{activeThemeId === previewTheme.id ? "Re-equip Theme" : "Equip Theme"}
								</button>
							</div>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
