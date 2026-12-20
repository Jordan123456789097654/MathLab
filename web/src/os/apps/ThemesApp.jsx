// Dedicated Community Themes & Packs browser app.
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import "./themesApp.css";

const SHELL_KEY = "mathlabos-shell-v1";
const ACCOUNT_KEY = "mathlabos-account-v1";

const FILTER_PILLS = [
	{ id: "all", label: "All" },
	{ id: "custom-icons", label: "Custom Icons" },
	{ id: "animated", label: "Animated" },
	{ id: "floating-shelf", label: "Floating Shelf" },
	{ id: "neon-glow", label: "Neon Glow" },
];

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

function getHeroBackground(t) {
	if (t?.wallpaperImage) {
		return {
			backgroundColor: t.bgColor || "#0b111e",
			backgroundImage: `url(${t.wallpaperImage})`,
			backgroundSize: "cover",
			backgroundPosition: "center",
		};
	}
	return { background: t?.wallpaperCss || t?.bgColor || "#0b111e" };
}

export default function ThemesApp() {
	const [themes, setThemes] = useState([]);
	const [loading, setLoading] = useState(true);
	const [err, setErr] = useState("");
	const [status, setStatus] = useState("");
	const [query, setQuery] = useState("");
	const [activeFilter, setActiveFilter] = useState("all");
	const [busyId, setBusyId] = useState(null);
	const [previewTheme, setPreviewTheme] = useState(null);
	const [showCodeModal, setShowCodeModal] = useState(false);
	const [shellSnapshot, setShellSnapshot] = useState(() => readJson(SHELL_KEY, {}));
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
		return themes.filter((t) => {
			if (activeFilter === "custom-icons") {
				if (!t.customIcons || Object.keys(t.customIcons).length === 0) return false;
			} else if (activeFilter === "animated") {
				if (!t.animatedWallpaper) return false;
			} else if (activeFilter === "floating-shelf") {
				if (t.shelfStyle !== "floating" && t.shelfStyle !== "pill") return false;
			} else if (activeFilter === "neon-glow") {
				if (!t.accentGlow) return false;
			}
			if (!q) return true;
			return (
				(t.name || "").toLowerCase().includes(q) ||
				(t.description || "").toLowerCase().includes(q) ||
				(t.authorName || t.author || "").toLowerCase().includes(q)
			);
		});
	}, [themes, query, activeFilter]);

	async function handleEquip(t) {
		setBusyId(t.id);
		setErr("");
		setStatus("");
		try {
			const res = await api("POST", `/api/themes/${encodeURIComponent(t.id)}/install`);
			const updated = res?.theme || { ...t, installs: (t.installs || 0) + 1 };
			setThemes((prev) => prev.map((x) => (x.id === t.id ? updated : x)));

			const customIcons = t.customIcons && typeof t.customIcons === "object" ? t.customIcons : {};
			const wallpaperImage = t.wallpaperImage || "";
			const windowOpacity = Number(t.windowOpacity ?? 0.92);
			const shelfOpacity = Number(t.shelfOpacity ?? 0.85);
			const shelfStyle = t.shelfStyle || "bar";
			const windowBorderWidth = Number(t.windowBorderWidth ?? 1);
			const accentGlow = Boolean(t.accentGlow);
			const uiAnimationSpeed = t.uiAnimationSpeed || "normal";
			const titlebarStyle = t.titlebarStyle || "chromeos";
			const soundPack = t.soundPack || "default";
			const soundUrls = t.soundUrls && typeof t.soundUrls === "object" ? t.soundUrls : {};
			const cursorPack = t.cursorPack || "default";
			const cursorImage = t.cursorImage || "";
			const bootBgColor = t.bootBgColor || "#060913";
			const bootAccentColor = t.bootAccentColor || "#8ab4f8";
			const bootTagline = t.bootTagline || "MathLabOS";
			const lockBgCss = t.lockBgCss || "";
			const lockCardColor = t.lockCardColor || "";
			const customCss = t.customCss || "";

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
				wallpaperImage,
				customIcons,
				windowOpacity,
				shelfOpacity,
				shelfStyle,
				windowBorderWidth,
				accentGlow,
				uiAnimationSpeed,
				titlebarStyle,
				soundPack,
				soundUrls,
				cursorPack,
				cursorImage,
				bootBgColor,
				bootAccentColor,
				bootTagline,
				lockBgCss,
				lockCardColor,
				customCss,
			};
			shell.glassBlur = Number(t.glassBlur ?? 12);
			shell.cornerRadius = t.cornerRadius || "rounded";
			shell.iconPack = t.iconPack || "default";
			shell.windowShadow = t.windowShadow || "soft";
			shell.wallpaperDim = Number(t.wallpaperDim ?? 0);
			shell.fontFamily = t.fontFamily || "default";
			shell.customIcons = customIcons;
			shell.wallpaperImage = wallpaperImage;
			shell.windowOpacity = windowOpacity;
			shell.shelfOpacity = shelfOpacity;
			shell.shelfStyle = shelfStyle;
			shell.windowBorderWidth = windowBorderWidth;
			shell.accentGlow = accentGlow;
			shell.uiAnimationSpeed = uiAnimationSpeed;
			shell.titlebarStyle = titlebarStyle;
			shell.soundPack = soundPack;
			shell.soundUrls = soundUrls;
			shell.cursorPack = cursorPack;
			shell.cursorImage = cursorImage;
			shell.bootBgColor = bootBgColor;
			shell.bootAccentColor = bootAccentColor;
			shell.bootTagline = bootTagline;
			shell.lockBgCss = lockBgCss;
			shell.lockCardColor = lockCardColor;
			shell.customCss = customCss;

			if (wallpaperImage) {
				shell.wallpaperType = "custom-image";
				shell.customWallpaperImage = wallpaperImage;
				delete shell.customWallpaperCss;
			} else if (t.animatedWallpaper) {
				shell.wallpaperType = "dynamic";
				shell.dynamicWallpaper = t.animatedWallpaper;
				delete shell.customWallpaperCss;
				delete shell.customWallpaperImage;
			} else if (t.wallpaperCss) {
				shell.wallpaperType = "custom";
				shell.customWallpaperCss = t.wallpaperCss;
				delete shell.customWallpaperImage;
			}

			localStorage.setItem(SHELL_KEY, JSON.stringify(shell));
			setShellSnapshot(shell);
			setActiveThemeId(t.id);
			window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: shell }));
			if (wallpaperImage) {
				window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: { type: "custom-image", url: wallpaperImage } }));
			} else if (t.animatedWallpaper) {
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
		delete shell.customIcons;
		delete shell.wallpaperImage;
		delete shell.customWallpaperImage;
		delete shell.windowOpacity;
		delete shell.shelfOpacity;
		delete shell.shelfStyle;
		delete shell.windowBorderWidth;
		delete shell.accentGlow;
		delete shell.uiAnimationSpeed;
		delete shell.titlebarStyle;
		delete shell.soundPack;
		delete shell.soundUrls;
		delete shell.cursorPack;
		delete shell.cursorImage;
		delete shell.bootBgColor;
		delete shell.bootAccentColor;
		delete shell.bootTagline;
		delete shell.lockBgCss;
		delete shell.lockCardColor;
		delete shell.customCss;
		if (shell.wallpaperType === "custom" || shell.wallpaperType === "custom-image") {
			shell.wallpaperType = "gradient";
			shell.wallpaperIndex = Number(shell.wallpaperIndex ?? 0);
			delete shell.customWallpaperCss;
		}
		localStorage.setItem(SHELL_KEY, JSON.stringify(shell));
		setShellSnapshot(shell);
		setActiveThemeId(null);
		window.dispatchEvent(new CustomEvent("mathlabos-shell", { detail: shell }));
		window.dispatchEvent(new CustomEvent("mathlabos-wallpaper", { detail: shell.wallpaperIndex ?? 0 }));
		setStatus("Reset to default OS theme.");
	}

	function buildCurrentThemeCode() {
		const current = readJson(SHELL_KEY, {});
		const ct = current.customTheme || {};
		const configCode = `// theme.config.js\nexport default {\n` +
			`  name: ${JSON.stringify(ct.name || "Default MathLabOS")},\n` +
			`  titlebarStyle: ${JSON.stringify(current.titlebarStyle || ct.titlebarStyle || "chromeos")},\n` +
			`  soundPack: ${JSON.stringify(current.soundPack || ct.soundPack || "default")},\n` +
			`  cursorPack: ${JSON.stringify(current.cursorPack || ct.cursorPack || "default")},\n` +
			`  shelfStyle: ${JSON.stringify(current.shelfStyle || ct.shelfStyle || "bar")},\n` +
			`  uiAnimationSpeed: ${JSON.stringify(current.uiAnimationSpeed || ct.uiAnimationSpeed || "normal")},\n` +
			`  accentGlow: ${Boolean(current.accentGlow ?? ct.accentGlow)},\n` +
			`  boot: { bgColor: ${JSON.stringify(current.bootBgColor || ct.bootBgColor || "#060913")}, accentColor: ${JSON.stringify(current.bootAccentColor || ct.bootAccentColor || "#8ab4f8")}, tagline: ${JSON.stringify(current.bootTagline || ct.bootTagline || "MathLabOS")} },\n` +
			`  lock: { bgCss: ${JSON.stringify(current.lockBgCss || ct.lockBgCss || "")}, cardColor: ${JSON.stringify(current.lockCardColor || ct.lockCardColor || "#161f33")} }\n` +
			`};\n`;
		const tokensCode = `/* styles/tokens.css */\n:root {\n` +
			`  --os-accent: ${ct.accentColor || "#8ab4f8"};\n` +
			`  --os-bg: ${ct.bgColor || "#0b111e"};\n` +
			`  --os-surface: ${ct.surfaceColor || "#161f33"};\n` +
			`  --os-text: ${ct.textColor || "#e8eaed"};\n` +
			`  --os-glass-blur: ${Number(current.glassBlur ?? 12)}px;\n` +
			`  --os-window-opacity: ${Number(current.windowOpacity ?? ct.windowOpacity ?? 0.92)};\n` +
			`  --os-shelf-opacity: ${Number(current.shelfOpacity ?? ct.shelfOpacity ?? 0.85)};\n` +
			`  --os-window-border-width: ${Number(current.windowBorderWidth ?? ct.windowBorderWidth ?? 1)}px;\n` +
			`}\n`;
		const customCss = current.customCss || ct.customCss;
		return customCss
			? `${configCode}\n${tokensCode}\n/* styles/components.css */\n${customCss}\n`
			: `${configCode}\n${tokensCode}`;
	}

	async function handleCopyThemeCode() {
		try {
			await navigator.clipboard.writeText(buildCurrentThemeCode());
			setStatus("Copied theme.config.js & styles/tokens.css to clipboard!");
		} catch {
			setErr("Clipboard copy failed.");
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

	const equippedTheme = shellSnapshot.customTheme;
	const equippedCustomIconCount = Object.keys(shellSnapshot.customIcons || equippedTheme?.customIcons || {}).length;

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

			<section className="thm-equipped-card" aria-label="Currently Equipped Theme">
				<div className="thm-equipped-info">
					<div
						className="thm-equipped-swatch-bar"
						style={
							equippedTheme
								? getHeroBackground(equippedTheme)
								: { background: "linear-gradient(135deg, #0b111e 0%, #162a4f 100%)" }
						}
					>
						{!equippedTheme && "✨"}
					</div>
					<div>
						<div className="thm-equipped-title">
							<span>Currently Equipped: {equippedTheme?.name || "Default MathLabOS"}</span>
							{equippedTheme && <span className="thm-active-pill">Active</span>}
						</div>
						<div className="thm-equipped-meta">
							Shelf: {shellSnapshot.shelfStyle || "bar"} · Blur: {shellSnapshot.glassBlur ?? 12}px
							{shellSnapshot.accentGlow ? " · Neon Glow" : ""}
							{equippedCustomIconCount > 0 ? ` · ${equippedCustomIconCount} Custom Icons` : ""}
							{shellSnapshot.wallpaperImage ? " · Image Wallpaper" : ""}
						</div>
					</div>
				</div>
				<div className="thm-equipped-actions">
					<button type="button" className="thm-btn" onClick={() => setShowCodeModal(true)}>
						View / Copy Code
					</button>
					<button type="button" className="thm-btn" onClick={handleResetTheme}>
						Reset to Default
					</button>
				</div>
			</section>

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

			<div className="thm-filter-pills" role="tablist" aria-label="Filter themes by feature">
				{FILTER_PILLS.map((pill) => (
					<button
						key={pill.id}
						type="button"
						role="tab"
						aria-selected={activeFilter === pill.id}
						className={`thm-filter-pill ${activeFilter === pill.id ? "active" : ""}`}
						onClick={() => setActiveFilter(pill.id)}
					>
						{pill.label}
					</button>
				))}
			</div>

			<main className="thm-body">
				{err && <div className="thm-banner thm-banner--error" role="alert">{err}</div>}
				{status && <div className="thm-banner" role="status">{status}</div>}

				{loading ? (
					<p className="thm-empty">Loading community themes…</p>
				) : filteredThemes.length === 0 ? (
					<p className="thm-empty">
						{query.trim() || activeFilter !== "all"
							? "No themes match your current search or filter."
							: "No community themes yet. Visit /developer to create and upload one!"}
					</p>
				) : (
					<div className="thm-grid">
						{filteredThemes.map((t) => {
							const isActive = activeThemeId === t.id;
							const canDelete = isAdmin || (meEmail && t.author === meEmail);
							const customIconEntries = t.customIcons && typeof t.customIcons === "object" ? Object.entries(t.customIcons) : [];
							const isFloatingDock = t.shelfStyle === "floating" || t.shelfStyle === "pill";
							return (
								<article key={t.id} className={"thm-card" + (isActive ? " is-active" : "")}>
									<div
										className="thm-card-hero"
										style={getHeroBackground(t)}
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
											{isFloatingDock && (
												<span className="thm-badge">Floating Dock</span>
											)}
											{t.accentGlow && (
												<span className="thm-badge thm-badge--glow">Neon Glow</span>
											)}
											{customIconEntries.length > 0 && (
												<span className="thm-badge">Custom Icons ({customIconEntries.length})</span>
											)}
											{t.wallpaperImage && (
												<span className="thm-badge">Image Wallpaper</span>
											)}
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

										{customIconEntries.length > 0 && (
											<div className="thm-icon-thumbs" aria-label="Custom app icon previews">
												{customIconEntries.slice(0, 6).map(([appId, url]) => (
													<span key={appId} className="thm-icon-thumb-wrap" title={appId}>
														<img src={url} alt={appId} className="thm-icon-thumb" />
													</span>
												))}
												{customIconEntries.length > 6 && (
													<span className="thm-icon-thumb-more">+{customIconEntries.length - 6}</span>
												)}
											</div>
										)}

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
							style={getHeroBackground(previewTheme)}
						>
							<div
								className="thm-preview-window"
								style={{
									background: previewTheme.surfaceColor,
									color: previewTheme.textColor,
									borderRadius: previewTheme.cornerRadius === "sharp" ? 4 : previewTheme.cornerRadius === "pill" ? 18 : 10,
									borderWidth: `${previewTheme.windowBorderWidth ?? 1}px`,
									borderStyle: "solid",
									borderColor: previewTheme.accentGlow ? previewTheme.accentColor : "rgba(255, 255, 255, 0.15)",
									boxShadow: previewTheme.accentGlow ? `0 0 18px ${previewTheme.accentColor}66` : undefined,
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
								{(previewTheme.shelfStyle === "floating" || previewTheme.shelfStyle === "pill") && (
									<span className="thm-badge">Floating Dock</span>
								)}
								{previewTheme.accentGlow && (
									<span className="thm-badge thm-badge--glow">Neon Glow</span>
								)}
								{previewTheme.customIcons && Object.keys(previewTheme.customIcons).length > 0 && (
									<span className="thm-badge">Custom Icons ({Object.keys(previewTheme.customIcons).length})</span>
								)}
								{previewTheme.wallpaperImage && (
									<span className="thm-badge">Image Wallpaper</span>
								)}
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
							{previewTheme.customIcons && Object.keys(previewTheme.customIcons).length > 0 && (
								<div className="thm-icon-thumbs" aria-label="Custom app icons in pack">
									{Object.entries(previewTheme.customIcons).map(([appId, url]) => (
										<span key={appId} className="thm-icon-thumb-wrap" title={appId}>
											<img src={url} alt={appId} className="thm-icon-thumb" />
										</span>
									))}
								</div>
							)}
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

			{showCodeModal && (
				<div
					className="thm-modal-backdrop"
					role="dialog"
					aria-modal="true"
					aria-label="Current Theme Code"
					onClick={() => setShowCodeModal(false)}
				>
					<div className="thm-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
						<div className="thm-modal-body">
							<div className="thm-card-top">
								<strong style={{ fontSize: 15 }}>Current Theme Code (theme.config.js &amp; styles/tokens.css)</strong>
							</div>
							<pre
								style={{
									margin: 0,
									padding: 12,
									borderRadius: 8,
									background: "rgba(0,0,0,0.35)",
									border: "1px solid var(--os-border)",
									fontSize: 12,
									lineHeight: 1.45,
									maxHeight: 320,
									overflow: "auto",
									fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
								}}
							>
								{buildCurrentThemeCode()}
							</pre>
							<div className="thm-card-actions">
								<button type="button" className="thm-btn" onClick={() => setShowCodeModal(false)}>
									Close
								</button>
								<button
									type="button"
									className="thm-btn thm-btn--primary"
									style={{ flex: 1 }}
									onClick={handleCopyThemeCode}
								>
									Copy Code
								</button>
							</div>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
