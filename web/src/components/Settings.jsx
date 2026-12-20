import { useEffect, useMemo, useState } from "react";
import { BookmarkManager } from "./Bookmarks.jsx";
import { CHANGELOG } from "../changelog.js";
import ContactThreads from "./ContactThreads.jsx";
import ShortcutEditor from "./ShortcutEditor.jsx";
import Account from "./Account.jsx";
import { ACCENTS, DNS_PROVIDERS, SEARCH_ENGINES, applyTheme, defaultState, mergeState, saveState } from "../lib/state.js";
import { setCustomBlockDomains } from "../lib/adblock.js";
import { startController } from "../lib/proxy.js";
import "./browser-settings.css";

const NAV_ITEMS = [
	{ id: "appearance", label: "Appearance & New Tab" },
	{ id: "privacy", label: "Privacy & AdBlock" },
	{ id: "search", label: "Search & Omnibox" },
	{ id: "performance", label: "Performance & Proxy" },
	{ id: "shortcuts", label: "Shortcuts & Downloads" },
	{ id: "account", label: "Account" },
];

const NEW_TAB_STYLES = [
	{ id: "opium", title: "Night Sky", desc: "Atmospheric dark launcher with quick search" },
	{ id: "minimal", title: "Minimal Chrome", desc: "Clean search bar and top shortcuts" },
	{ id: "dashboard", title: "School Dashboard", desc: "Widgets, bookmarks, and study tools" },
];

const BANG_SHORTCUTS = [
	{ bang: "!yt", label: "Search YouTube", example: "!yt calculus derivatives" },
	{ bang: "!w", label: "Search Wikipedia", example: "!w quadratic formula" },
	{ bang: "!g", label: "Search Google", example: "!g periodic table" },
	{ bang: "!now", label: "Quick Now.gg lookup", example: "!now roblox" },
];

function NavIcon({ id }) {
	switch (id) {
		case "appearance":
			return (
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
					<circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
					<circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
					<circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
					<circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
					<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
				</svg>
			);
		case "privacy":
			return (
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
					<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
					<path d="m9 12 2 2 4-4" />
				</svg>
			);
		case "search":
			return (
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
					<circle cx="11" cy="11" r="8" />
					<path d="m21 21-4.3-4.3" />
				</svg>
			);
		case "performance":
			return (
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
					<path d="M12 14l4-4" />
					<path d="M3.34 19a10 10 0 1 1 17.32 0" />
				</svg>
			);
		case "shortcuts":
			return (
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
					<rect x="2" y="4" width="20" height="16" rx="2" />
					<path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10" />
				</svg>
			);
		case "account":
		default:
			return (
				<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
					<circle cx="12" cy="8" r="4" />
					<path d="M20 21a8 8 0 1 0-16 0" />
				</svg>
			);
	}
}

function Toggle({ value, onChange }) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={value}
			className={"toggle" + (value ? " on" : "")}
			onClick={() => onChange(!value)}
		/>
	);
}

function SettingRow({ label, hint, children, column = false }) {
	return (
		<div className={"bs-row" + (column ? " bs-row-column" : "")}>
			<div className="bs-row-info">
				<div className="bs-label">{label}</div>
				{hint && <div className="bs-hint">{hint}</div>}
			</div>
			{children && <div className={column ? "" : "bs-control"}>{children}</div>}
		</div>
	);
}

// Chrome-style 2-column Settings page. Every change is saved straight away.
export default function Settings({
	state,
	account,
	isAdmin,
	onChange,
	onReplaceState,
	onResetTabs,
	onSignIn,
	onSignOut,
	onDeleteAccount,
	onOpenAdmin,
}) {
	const s = state.settings;
	const set = (key, value) => onChange((draft) => {
		draft.settings[key] = value;
	});

	const [activeSection, setActiveSection] = useState("appearance");
	const [searchQuery, setSearchQuery] = useState("");
	const [statusNote, setStatusNote] = useState("");
	const [confirmAction, setConfirmAction] = useState(null); // "history" | "alldata" | "account" | null
	const [exportingAccount, setExportingAccount] = useState(false);
	const [accountModalOpen, setAccountModalOpen] = useState(false);

	// Custom AdBlock domain state
	const blockedDomains = useMemo(
		() => s.customAdBlockDomains ?? s.customBlockDomains ?? [],
		[s.customAdBlockDomains, s.customBlockDomains]
	);
	const [newDomain, setNewDomain] = useState("");

	// Live Proxy Diagnostics state
	const [swStatus, setSwStatus] = useState({ state: "checking", label: "Checking..." });
	const [wispLatency, setWispLatency] = useState(null);
	const [pingBusy, setPingBusy] = useState(false);
	const [reviveBusy, setReviveBusy] = useState(false);

	useEffect(() => {
		checkServiceWorkerStatus();
	}, []);

	async function checkServiceWorkerStatus() {
		if (!("serviceWorker" in navigator)) {
			setSwStatus({ state: "err", label: "Unsupported in this browser" });
			return;
		}
		try {
			const reg = await navigator.serviceWorker.getRegistration();
			if (navigator.serviceWorker.controller || reg?.active) {
				setSwStatus({ state: "ok", label: "Active & controlling" });
			} else if (reg?.installing || reg?.waiting) {
				setSwStatus({ state: "warn", label: "Installing / Waiting" });
			} else {
				setSwStatus({ state: "err", label: "Inactive (not registered)" });
			}
		} catch {
			setSwStatus({ state: "err", label: "Unavailable" });
		}
	}

	function runWispPing() {
		setPingBusy(true);
		setWispLatency(null);
		const proto = location.protocol === "https:" ? "wss" : "ws";
		const url = `${proto}://${location.host}/wisp/`;
		const start = performance.now();
		let settled = false;

		try {
			const ws = new WebSocket(url);
			const timer = setTimeout(() => {
				if (settled) return;
				settled = true;
				try { ws.close(); } catch {}
				setWispLatency({ ok: false, text: "Timed out (>4s)" });
				setPingBusy(false);
			}, 4000);

			ws.onopen = () => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				const ms = Math.max(1, Math.round(performance.now() - start));
				setWispLatency({ ok: true, text: `${ms} ms` });
				setPingBusy(false);
				try { ws.close(); } catch {}
			};

			ws.onerror = () => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				setWispLatency({ ok: false, text: "Connection failed" });
				setPingBusy(false);
			};
		} catch {
			setWispLatency({ ok: false, text: "WebSocket blocked" });
			setPingBusy(false);
		}
	}

	async function reviveProxyWorker() {
		setReviveBusy(true);
		try {
			if ("serviceWorker" in navigator) {
				const reg = await navigator.serviceWorker.getRegistration();
				if (reg) await reg.update().catch(() => {});
			}
			await startController();
			await checkServiceWorkerStatus();
			setStatusNote("Proxy worker revived and ready.");
		} catch (err) {
			await checkServiceWorkerStatus();
			setStatusNote("Failed to revive proxy worker: " + (err?.message || "Unknown error"));
		} finally {
			setReviveBusy(false);
		}
	}

	function updateBlockedDomains(nextList) {
		const active = setCustomBlockDomains(nextList);
		onChange((draft) => {
			draft.settings.customAdBlockDomains = active;
			draft.settings.customBlockDomains = active;
		});
		return active;
	}

	function handleAddDomain(e) {
		e.preventDefault();
		const trimmed = newDomain.trim();
		if (!trimmed) return;
		const active = updateBlockedDomains([...blockedDomains, trimmed]);
		setNewDomain("");
		setStatusNote(`Updated custom blocklist (${active.length} domain${active.length === 1 ? "" : "s"}).`);
	}

	function handleRemoveDomain(domain) {
		const active = updateBlockedDomains(blockedDomains.filter((d) => d !== domain));
		setStatusNote(`Removed ${domain} (${active.length} remaining).`);
	}

	function importFilterList(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (!file) return;
		file.text().then((text) => {
			const active = updateBlockedDomains([...blockedDomains, ...text.split(/\r?\n/)]);
			setStatusNote(`Imported filter list (${active.length} custom domain${active.length === 1 ? "" : "s"}).`);
		});
	}

	function clearCookies() {
		try {
			document.cookie.split(";").forEach((c) => {
				const eq = c.indexOf("=");
				const name = (eq > -1 ? c.slice(0, eq) : c).trim();
				if (name) {
					document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
				}
			});
		} catch {}
		setStatusNote("Browser cookies cleared.");
	}

	function clearSiteStorage() {
		onChange((draft) => {
			draft.zoom = {};
			draft.extensionData = {};
		});
		try {
			sessionStorage.clear();
		} catch {}
		setStatusNote("Site storage, zoom levels, and extension data cleared.");
	}

	async function exportAccountData() {
		setExportingAccount(true);
		try {
			const res = await fetch("/api/account/export", { credentials: "same-origin" });
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || `Export failed (${res.status})`);
			}
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = `mathlab-account-export-${new Date().toISOString().slice(0, 10)}.json`;
			document.body.appendChild(link);
			link.click();
			link.remove();
			setStatusNote("Full account export downloaded.");
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		} catch (err) {
			setStatusNote("Account export failed: " + err.message);
		} finally {
			setExportingAccount(false);
		}
	}

	function exportData() {
		const blob = new Blob([JSON.stringify({ format: "mathlab-export", version: 1, exportedAt: new Date().toISOString(), state }, null, 2)], {
			type: "application/json",
		});
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `mathlab-export-${new Date().toISOString().slice(0, 10)}.json`;
		document.body.appendChild(link);
		link.click();
		link.remove();
		setStatusNote("Export downloaded.");
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	function importData(event) {
		const file = event.target.files[0];
		event.target.value = "";
		if (!file) return;
		file.text().then((text) => {
			try {
				const data = JSON.parse(text);
				if (!["mathlab-export", "scramjet-export"].includes(data.format) || !data.state) {
					throw new Error("This is not a MathLab export file.");
				}
				onReplaceState(mergeState(data.state));
				setStatusNote("Imported.");
			} catch (err) {
				setStatusNote("Import failed: " + err.message);
			}
		});
	}

	const q = searchQuery.trim().toLowerCase();
	const matchesQuery = (keywords) => !q || keywords.toLowerCase().includes(q);

	const visibleSections = useMemo(() => {
		if (!q) return [activeSection];
		const checks = {
			appearance: "appearance theme dark light midnight system accent color compact tabs new tab style night sky minimal chrome school dashboard bookmarks bar home button startup session",
			privacy: "privacy adblock ad blocker tracker custom blocked domains dns doh cloudflare quad9 adguard clear browsing data history cookies site storage delete all data",
			search: "search omnibox default search engine duckduckgo brave google startpage bing suggestions bang shortcuts !yt !w !g !now",
			performance: "performance proxy memory saver tab hibernation hibernate force dark mode websites diagnostics wisp latency ping service worker revive",
			shortcuts: "shortcuts keyboard downloads extensions bookmarks manager",
			account: "account sign in out security center admin export import delete account contact about changelog legal",
		};
		return NAV_ITEMS.map((item) => item.id).filter((id) => matchesQuery(checks[id]));
	}, [q, activeSection]);

	const normalizedEngine = s.searchEngine === "duckduckgo" ? "ddg" : (s.searchEngine || "ddg");

	return (
		<div className="bs-root">
			<header className="bs-header">
				<div className="bs-brand">
					<div className="bs-brand-icon" aria-hidden="true">
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
							<circle cx="12" cy="12" r="3" />
							<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
						</svg>
					</div>
					<h1 className="bs-title">Settings</h1>
				</div>

				<div className="bs-search-wrap">
					<span className="bs-search-icon" aria-hidden="true">
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
							<circle cx="11" cy="11" r="8" />
							<path d="m21 21-4.3-4.3" />
						</svg>
					</span>
					<input
						type="search"
						className="bs-search-input"
						placeholder="Search settings"
						aria-label="Search settings"
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
					/>
					{searchQuery && (
						<button type="button" className="bs-search-clear" title="Clear search" onClick={() => setSearchQuery("")}>
							×
						</button>
					)}
				</div>

				<div className="bs-header-spacer" />
			</header>

			<div className="bs-layout">
				<nav className="bs-sidebar" aria-label="Settings categories">
					{NAV_ITEMS.map((item) => {
						const isActive = !q && activeSection === item.id;
						return (
							<button
								key={item.id}
								type="button"
								className={"bs-nav-item" + (isActive ? " active" : "")}
								onClick={() => {
									setSearchQuery("");
									setActiveSection(item.id);
								}}
							>
								<span className="bs-nav-icon">
									<NavIcon id={item.id} />
								</span>
								<span>{item.label}</span>
							</button>
						);
					})}
				</nav>

				<main className="bs-content">
					<div className="bs-content-inner">
						{statusNote && (
							<div className="bs-status-banner" role="status">
								{statusNote}
							</div>
						)}

						{visibleSections.length === 0 && (
							<div className="bs-empty-search">
								No settings matched <strong>"{searchQuery}"</strong>. Try searching for theme, adblock, search engine, or proxy.
							</div>
						)}

						{visibleSections.includes("appearance") && (
							<>
								<h2 className="bs-section-heading">Appearance &amp; New Tab</h2>
								<div className="bs-card">
									<SettingRow label="Theme" hint="Choose System, Dark, Light, or Midnight.">
										<select
											className="bs-select"
											value={s.theme ?? "system"}
											onChange={(e) => {
												set("theme", e.target.value);
												applyTheme(e.target.value);
											}}
										>
											<option value="system">System</option>
											<option value="dark">Dark</option>
											<option value="light">Light</option>
											<option value="midnight">Midnight</option>
										</select>
									</SettingRow>
									<SettingRow label="Accent color" hint="Colors buttons, switches, and highlights.">
										<select
											className="bs-select"
											value={s.accent ?? "blue"}
											onChange={(e) => {
												set("accent", e.target.value);
												const c = ACCENTS[e.target.value] ?? ACCENTS.blue;
												document.documentElement.style.setProperty("--accent", c.accent);
												document.documentElement.style.setProperty("--primary", c.primary);
											}}
										>
											{Object.entries(ACCENTS).map(([key, c]) => (
												<option key={key} value={key}>{c.name}</option>
											))}
										</select>
									</SettingRow>
									<SettingRow label="Compact tabs" hint="Reduce tab strip height and padding to fit more open tabs.">
										<Toggle value={Boolean(s.compactTabs)} onChange={(v) => set("compactTabs", v)} />
									</SettingRow>
									<SettingRow label="Show bookmarks bar" hint="Keep your saved bookmarks visible below the address bar.">
										<Toggle value={s.showBookmarksBar !== false} onChange={(v) => set("showBookmarksBar", v)} />
									</SettingRow>
									<SettingRow label="New Tab style" hint="Choose how newly opened tabs look." column>
										<div className="bs-style-grid">
											{NEW_TAB_STYLES.map((style) => {
												const selected = (s.newTabStyle ?? "opium") === style.id;
												return (
													<button
														key={style.id}
														type="button"
														className={"bs-style-card" + (selected ? " selected" : "")}
														onClick={() => set("newTabStyle", style.id)}
													>
														<span className="bs-style-title">{style.title}</span>
														<span className="bs-style-desc">{style.desc}</span>
													</button>
												);
											})}
										</div>
									</SettingRow>
								</div>

								<div className="bs-card">
									<SettingRow label="On startup" hint="What to show when MathLab opens.">
										<select className="bs-select" value={s.onStartup ?? "session"} onChange={(e) => set("onStartup", e.target.value)}>
											<option value="session">Continue where you left off</option>
											<option value="newtab">Open the New Tab page</option>
										</select>
									</SettingRow>
									<SettingRow label="Remember open tabs" hint="Restore your tabs the next time you open MathLab.">
										<Toggle value={s.rememberTabs !== false} onChange={(v) => set("rememberTabs", v)} />
									</SettingRow>
									<SettingRow label="Show home button">
										<Toggle value={s.showHomeButton !== false} onChange={(v) => set("showHomeButton", v)} />
									</SettingRow>
									<SettingRow label="Homepage" hint="Opened by the Home button.">
										<input
											type="text"
											className="bs-input bs-input-wide"
											placeholder="Leave empty for New Tab page"
											value={s.homepage ?? ""}
											onChange={(e) => set("homepage", e.target.value)}
											onBlur={(e) => set("homepage", e.target.value.trim())}
										/>
									</SettingRow>
								</div>
							</>
						)}

						{visibleSections.includes("privacy") && (
							<>
								<h2 className="bs-section-heading">Privacy &amp; AdBlock</h2>
								<div className="bs-card">
									<SettingRow label="Ad & tracker blocker" hint="Block known ad networks and tracking domains before they load.">
										<Toggle value={s.adBlock !== false} onChange={(v) => set("adBlock", v)} />
									</SettingRow>
									<SettingRow label="DNS-over-HTTPS (DoH) resolver" hint="Encrypted DNS resolver used for proxy lookups.">
										<select className="bs-select" value={s.dnsProvider ?? "cloudflare"} onChange={(e) => set("dnsProvider", e.target.value)}>
											{Object.entries(DNS_PROVIDERS).map(([key, info]) => (
												<option key={key} value={key}>{info.name}</option>
											))}
										</select>
									</SettingRow>
									<SettingRow label="Save browsing history" hint="Turn off to stop recording new visits. Existing history is kept.">
										<Toggle value={s.saveHistory !== false} onChange={(v) => set("saveHistory", v)} />
									</SettingRow>
									<SettingRow
										label="Custom blocked domains"
										hint={`Add domains to block (${blockedDomains.length} active). Supports hosts or ||domain^ syntax.`}
										column
									>
										<form className="bs-domain-form" onSubmit={handleAddDomain}>
											<input
												type="text"
												className="bs-input"
												placeholder="e.g. ads.example.com"
												value={newDomain}
												onChange={(e) => setNewDomain(e.target.value)}
											/>
											<button type="submit" className="button">+ Add domain</button>
											<label className="button file-button">
												Import .txt
												<input type="file" accept=".txt,text/plain" onChange={importFilterList} hidden />
											</label>
										</form>
										{blockedDomains.length > 0 && (
											<div className="bs-domain-list">
												{blockedDomains.map((domain) => (
													<span key={domain} className="bs-domain-chip">
														<span>{domain}</span>
														<button
															type="button"
															className="bs-chip-remove"
															title={`Remove ${domain}`}
															onClick={() => handleRemoveDomain(domain)}
														>
															×
														</button>
													</span>
												))}
											</div>
										)}
									</SettingRow>
								</div>

								<h2 className="bs-section-heading">Clear Browsing Data</h2>
								<div className="bs-card">
									<SettingRow label="History" hint={`${state.history.length} saved visits.`}>
										{confirmAction === "history" ? (
											<div className="row-actions">
												<button
													type="button"
													className="button danger"
													onClick={() => {
														onChange((draft) => { draft.history = []; });
														setConfirmAction(null);
														setStatusNote("Browsing history cleared.");
													}}
												>
													Confirm clear
												</button>
												<button type="button" className="button" onClick={() => setConfirmAction(null)}>Cancel</button>
											</div>
										) : (
											<button type="button" className="button danger" onClick={() => setConfirmAction("history")}>
												Clear history
											</button>
										)}
									</SettingRow>
									<SettingRow label="Cookies" hint="Clear stored cookies for this browser session.">
										<button type="button" className="button" onClick={clearCookies}>
											Clear cookies
										</button>
									</SettingRow>
									<SettingRow label="Site Storage" hint="Clear saved per-site zoom levels, extension data, and session storage.">
										<button type="button" className="button" onClick={clearSiteStorage}>
											Clear site storage
										</button>
									</SettingRow>
									<SettingRow label="Delete all data" hint="Removes history, bookmarks, open tabs, and settings from this browser.">
										{confirmAction === "alldata" ? (
											<div className="row-actions">
												<button
													type="button"
													className="button danger"
													onClick={() => {
														onReplaceState(defaultState());
														onResetTabs?.();
														setConfirmAction(null);
														setStatusNote("All browser data deleted.");
													}}
												>
													Confirm delete
												</button>
												<button type="button" className="button" onClick={() => setConfirmAction(null)}>Cancel</button>
											</div>
										) : (
											<button type="button" className="button danger" onClick={() => setConfirmAction("alldata")}>
												Delete all data
											</button>
										)}
									</SettingRow>
								</div>
							</>
						)}

						{visibleSections.includes("search") && (
							<>
								<h2 className="bs-section-heading">Search &amp; Omnibox</h2>
								<div className="bs-card">
									<SettingRow label="Default search engine" hint="Used when you type queries into the address bar.">
										<select
											className="bs-select"
											value={normalizedEngine}
											onChange={(e) => set("searchEngine", e.target.value)}
										>
											{Object.entries(SEARCH_ENGINES).map(([key, info]) => (
												<option key={key} value={key}>{info.name}</option>
											))}
										</select>
									</SettingRow>
									<SettingRow label="Search suggestions" hint="Show matches from history and bookmarks as you type.">
										<Toggle value={s.searchSuggestions !== false} onChange={(v) => set("searchSuggestions", v)} />
									</SettingRow>
									<SettingRow label="Built-in Bang Shortcuts" hint="Prefix any omnibox query with a bang to jump straight to a site." column>
										<div className="bs-bangs-grid">
											{BANG_SHORTCUTS.map((item) => (
												<div key={item.bang} className="bs-bang-item">
													<span className="bs-kbd">{item.bang}</span>
													<div>
														<div className="bs-label">{item.label}</div>
														<div className="bs-hint">{item.example}</div>
													</div>
												</div>
											))}
										</div>
									</SettingRow>
								</div>
							</>
						)}

						{visibleSections.includes("performance") && (
							<>
								<h2 className="bs-section-heading">Performance &amp; Proxy</h2>
								<div className="bs-card">
									<SettingRow label="Memory Saver / Tab Hibernation" hint="Automatically sleep inactive background tabs to free memory.">
										<select
											className="bs-select"
											value={String(s.hibernateMinutes ?? 0)}
											onChange={(e) => set("hibernateMinutes", Number(e.target.value))}
										>
											<option value="0">Off</option>
											<option value="5">5m</option>
											<option value="15">15m</option>
											<option value="30">30m</option>
										</select>
									</SettingRow>
									<SettingRow label="Force Dark Mode on Websites" hint="Apply an automatic dark filter to bright proxied pages.">
										<Toggle value={Boolean(s.forceDark)} onChange={(v) => set("forceDark", v)} />
									</SettingRow>
								</div>

								<div className="bs-card">
									<SettingRow label="Live Proxy Diagnostics" hint="Inspect Wisp transport latency and Scramjet Service Worker health." column>
										<div className="bs-diag-grid">
											<div className="bs-diag-stat">
												<div className="bs-diag-label">Service Worker</div>
												<div className="bs-diag-value">
													<span className={`bs-status-dot ${swStatus.state}`} />
													<span>{swStatus.label}</span>
												</div>
											</div>
											<div className="bs-diag-stat">
												<div className="bs-diag-label">Wisp Latency</div>
												<div className="bs-diag-value">
													<span className={`bs-status-dot ${wispLatency ? (wispLatency.ok ? "ok" : "err") : ""}`} />
													<span>{wispLatency ? wispLatency.text : "Not tested"}</span>
												</div>
											</div>
										</div>
										<div className="row-actions">
											<button type="button" className="button" disabled={pingBusy} onClick={runWispPing}>
												{pingBusy ? "Pinging…" : "Run Wisp Ping Test"}
											</button>
											<button type="button" className="button" disabled={reviveBusy} onClick={reviveProxyWorker}>
												{reviveBusy ? "Reviving…" : "Revive Proxy Worker"}
											</button>
										</div>
									</SettingRow>
								</div>
							</>
						)}

						{visibleSections.includes("shortcuts") && (
							<>
								<h2 className="bs-section-heading">Keyboard Shortcuts</h2>
								<div className="bs-card">
									<div className="bs-row bs-row-column">
										<ShortcutEditor shortcuts={state.settings.shortcuts} onChange={onChange} />
									</div>
								</div>

								<h2 className="bs-section-heading">Downloads &amp; Extensions</h2>
								<div className="bs-card">
									<SettingRow label="Downloads manager" hint="View and manage files downloaded in MathLab.">
										<button
											type="button"
											className="button"
											onClick={() => window.dispatchEvent(new CustomEvent("mathlab:navigate", { detail: { url: "mathlab://downloads" } }))}
										>
											Open Downloads
										</button>
									</SettingRow>
									<SettingRow label="Extensions manager" hint="Enable, configure, or install community browser extensions.">
										<button
											type="button"
											className="button"
											onClick={() => window.dispatchEvent(new CustomEvent("mathlab:navigate", { detail: { url: "mathlab://extensions" } }))}
										>
											Open Extensions
										</button>
									</SettingRow>
								</div>

								<h2 className="bs-section-heading">Bookmarks</h2>
								<div className="bs-card">
									<div className="bs-row bs-row-column">
										<BookmarkManager state={state} onChange={onChange} setStatus={setStatusNote} />
									</div>
								</div>
							</>
						)}

						{visibleSections.includes("account") && (
							<>
								<h2 className="bs-section-heading">Account</h2>
								<div className="bs-card">
									<SettingRow
										label={account ? "Signed in" : "Not signed in"}
										hint={account || "Sign in to sync your history, bookmarks, and settings across devices."}
									>
										{account ? (
											<div className="row-actions">
												<button type="button" className="button" onClick={() => setAccountModalOpen(true)}>
													Manage Account &amp; Security
												</button>
												{isAdmin && (
													<button type="button" className="button" onClick={onOpenAdmin}>
														Admin panel
													</button>
												)}
												<button type="button" className="button" onClick={onSignOut}>
													Sign out
												</button>
											</div>
										) : (
											<div className="row-actions">
												<button type="button" className="button" onClick={onSignIn}>
													Sign in
												</button>
											</div>
										)}
									</SettingRow>
									<SettingRow label="Full account export" hint="Download all data associated with your signed-in account from the server.">
										<button type="button" className="button" disabled={exportingAccount} onClick={exportAccountData}>
											{exportingAccount ? "Exporting…" : "Download account export (.json)"}
										</button>
									</SettingRow>
									<SettingRow label="Export local data" hint="Download your bookmarks, history, settings, and zoom levels as a file.">
										<button type="button" className="button" onClick={exportData}>
											Export
										</button>
									</SettingRow>
									<SettingRow label="Import local data" hint="Replace this browser's data with an exported file.">
										<label className="button file-button">
											Import
											<input type="file" accept="application/json,.json" onChange={importData} hidden />
										</label>
									</SettingRow>
									{account && (
										<SettingRow label="Delete account" hint="Removes your account and everything saved for it on the server.">
											{confirmAction === "account" ? (
												<div className="row-actions">
													<button
														type="button"
														className="button danger"
														onClick={() => {
															setConfirmAction(null);
															onDeleteAccount?.(true);
														}}
													>
														Confirm delete account
													</button>
													<button type="button" className="button" onClick={() => setConfirmAction(null)}>Cancel</button>
												</div>
											) : (
												<button type="button" className="button danger" onClick={() => setConfirmAction("account")}>
													Delete account
												</button>
											)}
										</SettingRow>
									)}
								</div>

								<h2 className="bs-section-heading">Contact &amp; Support</h2>
								<div className="bs-card">
									<div className="bs-row bs-row-column">
										<ContactThreads />
									</div>
								</div>

								<h2 className="bs-section-heading">About MathLab</h2>
								<div className="bs-card">
									<SettingRow label="MathLab Browser" hint="Version 1.0 — Created by Jordan Daniels." />
									<SettingRow label="Changelog" hint="Recent updates and improvements." column>
										{CHANGELOG.slice(0, 3).map((release) => (
											<div key={release.version} className="changelog-release">
												<div className="changelog-head">
													<strong>Version {release.version}</strong> <span className="muted">{release.date}</span>
												</div>
												<ul>{release.changes.map((c) => <li key={c}>{c}</li>)}</ul>
											</div>
										))}
									</SettingRow>
									<SettingRow label="Legal" hint="The rules and policies that apply to MathLab.">
										<div className="row-actions">
											<a className="button" href="/terms.html" target="_blank" rel="noreferrer">Terms of Service</a>
											<a className="button" href="/privacy.html" target="_blank" rel="noreferrer">Privacy Policy</a>
											<a className="button" href="/acceptable-use.html" target="_blank" rel="noreferrer">Acceptable Use</a>
										</div>
									</SettingRow>
								</div>

								<Account
									open={accountModalOpen}
									account={account}
									isAdmin={isAdmin}
									onClose={() => setAccountModalOpen(false)}
									onSignedIn={() => setAccountModalOpen(false)}
									onSignedOut={onSignOut}
									onOpenAdmin={() => {
										setAccountModalOpen(false);
										onOpenAdmin?.();
									}}
								/>
							</>
						)}
					</div>
				</main>
			</div>
		</div>
	);
}

export { saveState };
