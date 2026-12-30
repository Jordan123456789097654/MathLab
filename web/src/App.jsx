import { lazy, Suspense, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Icon } from "./components/Icons.jsx";
import { api } from "./lib/api.js";
import ForcePasswordChange from "./components/ForcePasswordChange.jsx";
import ForceUsernameChange from "./components/ForceUsernameChange.jsx";
import LegacyMigrationModal from "./components/LegacyMigrationModal.jsx";
import { applyAppearance, applyRemote, DEFAULT_WORKSPACES, hasPendingPush, loadState, MAX_HISTORY, mergeOnSignIn, mergeState, saveState, setSyncAccount, syncable, toUrl, hostOf } from "./lib/state.js";
import { startController, realUrl } from "./lib/proxy.js";
import { navigateFrame } from "./lib/proxy.js";
import { isAdOrTrackerUrl, recordAdBlocked, getAdBlockCount, setCustomBlockDomains } from "./lib/adblock.js";
import { restoreBrowserState, startBrowserSync, clearBrowserState } from "./lib/browserSync.js";
import { runExtensions, hostMatches } from "./lib/extensions.js";
import { actionFor, comboFrom } from "./lib/shortcuts.js";
import Account from "./components/Account.jsx";
import HolidayPopup from "./components/HolidayPopup.jsx";
import Settings from "./components/Settings.jsx";
import History from "./components/History.jsx";
import Admin from "./components/Admin.jsx";
import Extensions from "./components/Extensions.jsx";
import ScreenshotAnnotator from "./components/ScreenshotAnnotator.jsx";
import { BookmarkBar, BookmarkManager } from "./components/Bookmarks.jsx";
import Pending from "./components/Pending.jsx";
import OSRoot from "./os/OSRoot.jsx";
import SignInScreen from "./components/SignInScreen.jsx";
import "./opium-landing.css";
import Maintenance from "./os/shell/Maintenance.jsx";
import DownloadsPage from "./browser/DownloadsPage.jsx";
import "./browser/browser-features.css";
import { isBlockedHostname, blockInfo, refreshBlocklist } from "./lib/blockedSites.js";
import { getSavedCloakId, applyTabCloak, installCloakObserver, syncTabCloakFromAccount } from "./lib/tabCloak.js";
import DevelopersPortal from "./components/DevelopersPortal.jsx";

const ChatV2App = lazy(() => import("./chat2/ChatV2App.jsx"));

function PanicClassroomOverlay({ onRestore, mode = "classroom" }) {
	const [answers, setAnswers] = useState({});
	const [checked, setChecked] = useState(false);

	if (mode === "docs") {
		return (
			<div style={{ position: "fixed", inset: 0, zIndex: 999999, background: "#f8f9fa", color: "#202124", fontFamily: "Arial, sans-serif", display: "flex", flexDirection: "column" }}>
				<header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 20px", background: "#fff", borderBottom: "1px solid #dadce0" }}>
					<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
						<span style={{ color: "#4285f4", fontWeight: 700, fontSize: 18 }}>Google Docs</span>
						<span style={{ fontSize: 14, color: "#3c4043" }}>Industrial Revolution — Essay Draft</span>
					</div>
					<button type="button" onClick={onRestore} style={{ border: "1px solid #dadce0", background: "#f8f9fa", color: "#5f6368", borderRadius: 6, padding: "5px 10px", fontSize: 12, cursor: "pointer" }}>
						Back
					</button>
				</header>
				<main style={{ maxWidth: 740, width: "100%", margin: "28px auto", background: "#fff", padding: "48px 56px", boxShadow: "0 1px 4px rgba(0,0,0,0.12)", minHeight: 520 }}>
					<h1 style={{ fontSize: 22, marginTop: 0 }}>The Impact of the Industrial Revolution on Urbanization</h1>
					<p style={{ lineHeight: 1.7, fontSize: 14, color: "#3c4043" }}>
						During the late eighteenth and nineteenth centuries, rapid technological innovation transformed agrarian societies into industrial economies. The introduction of mechanized textile manufacturing, steam power, and railway networks accelerated migration from rural communities to emerging urban centers.
					</p>
					<textarea
						defaultValue="While factory production increased overall economic output, early industrial cities faced significant challenges including overcrowding, sanitation issues, and long working hours..."
						style={{ width: "100%", minHeight: 240, border: "none", outline: "none", resize: "none", fontFamily: "inherit", fontSize: 14, lineHeight: 1.7, color: "#202124" }}
					/>
				</main>
			</div>
		);
	}

	if (mode === "canvas") {
		return (
			<div style={{ position: "fixed", inset: 0, zIndex: 999999, background: "#fff", color: "#2d3b45", fontFamily: "Lato, Arial, sans-serif", display: "flex", flexDirection: "column" }}>
				<header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 24px", borderBottom: "1px solid #c7cdd1" }}>
					<span style={{ fontSize: 20, fontWeight: 700, color: "#e13f2b" }}>Canvas · Dashboard</span>
					<button type="button" onClick={onRestore} style={{ border: "1px solid #c7cdd1", background: "#f5f5f5", color: "#2d3b45", borderRadius: 4, padding: "5px 10px", fontSize: 12, cursor: "pointer" }}>
						Close
					</button>
				</header>
				<main style={{ maxWidth: 920, width: "100%", margin: "24px auto", padding: "0 20px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
					{[
						{ title: "Algebra I - Honors", sub: "Period 3 · Unit 4 Quiz Due Friday", color: "#0374b5" },
						{ title: "Earth & Space Science", sub: "Period 2 · Lab Report Draft", color: "#008ee2" },
						{ title: "World History", sub: "Period 5 · Chapter 12 Reading", color: "#8f3985" },
						{ title: "English Language Arts", sub: "Period 1 · Argumentative Essay", color: "#0b874b" },
					].map((c) => (
						<div key={c.title} style={{ border: "1px solid #c7cdd1", borderRadius: 6, overflow: "hidden", boxShadow: "0 2px 4px rgba(0,0,0,0.08)" }}>
							<div style={{ height: 96, background: c.color }} />
							<div style={{ padding: 14 }}>
								<div style={{ fontWeight: 700, fontSize: 15, color: c.color }}>{c.title}</div>
								<div style={{ fontSize: 12, color: "#6b7780", marginTop: 4 }}>{c.sub}</div>
							</div>
						</div>
					))}
				</main>
			</div>
		);
	}

	if (mode === "khan") {
		return (
			<div style={{ position: "fixed", inset: 0, zIndex: 999999, background: "#f7f8fa", color: "#21242c", fontFamily: "Lato, Arial, sans-serif", display: "flex", flexDirection: "column" }}>
				<header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 24px", background: "#0a2a66", color: "#fff" }}>
					<span style={{ fontSize: 18, fontWeight: 700 }}>Khan Academy · Algebra 1</span>
					<button type="button" onClick={onRestore} style={{ border: "1px solid rgba(255,255,255,0.3)", background: "transparent", color: "#fff", borderRadius: 4, padding: "5px 10px", fontSize: 12, cursor: "pointer" }}>
						Exit
					</button>
				</header>
				<main style={{ maxWidth: 680, width: "100%", margin: "32px auto", background: "#fff", border: "1px solid #d6d8da", borderRadius: 8, padding: 28 }}>
					<h2 style={{ marginTop: 0 }}>Systems of equations with substitution</h2>
					<p style={{ fontSize: 15 }}>Solve the system of equations:</p>
					<pre style={{ background: "#f0f2f5", padding: 14, borderRadius: 6, fontSize: 15 }}>y = 2x - 3{"\n"}4x + y = 15</pre>
					<input type="text" placeholder="x = ?" style={{ padding: "8px 12px", borderRadius: 4, border: "1px solid #babec2", fontSize: 14 }} />
				</main>
			</div>
		);
	}

	const problems = [
		{ id: "p1", q: "1. Solve for x:  2x + 7 = 19", ans: "6" },
		{ id: "p2", q: "2. What is the slope of the line  y = 3x - 4?", ans: "3" },
		{ id: "p3", q: "3. Solve for x:  x² - 9 = 0  (positive root)", ans: "3" },
		{ id: "p4", q: "4. Evaluate f(4) for  f(x) = 2x² - 5x + 1", ans: "13" },
	];

	return (
		<div
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 999999,
				background: "#ffffff",
				color: "#202124",
				fontFamily: "'Google Sans', 'Roboto', Arial, sans-serif",
				overflowY: "auto",
				display: "flex",
				flexDirection: "column",
			}}
			role="dialog"
			aria-label="Google Classroom Algebra Practice"
		>
			<header
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					padding: "12px 24px",
					borderBottom: "1px solid #e0e0e0",
					background: "#ffffff",
				}}
			>
				<div style={{ display: "flex", alignItems: "center", gap: 12 }}>
					<span style={{ fontSize: 20, fontWeight: 500, color: "#1e8e3e" }}>Google Classroom</span>
					<span style={{ color: "#5f6368", fontSize: 14 }}>/ Algebra 1 · Period 3</span>
				</div>
				<button
					type="button"
					onClick={onRestore}
					style={{
						border: "1px solid #dadce0",
						background: "#f8f9fa",
						color: "#5f6368",
						borderRadius: 6,
						padding: "5px 10px",
						fontSize: 12,
						cursor: "pointer",
					}}
					title="Press Panic Key again to return"
				>
					Exit Practice
				</button>
			</header>
			<main style={{ maxWidth: 760, width: "100%", margin: "28px auto", padding: "0 20px" }}>
				<div style={{ border: "1px solid #dadce0", borderRadius: 8, padding: 24, marginBottom: 20 }}>
					<h1 style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 500, color: "#1a73e8" }}>
						Unit 4: Linear & Quadratic Equations — Practice Set
					</h1>
					<p style={{ margin: 0, fontSize: 13, color: "#5f6368" }}>
						Complete all 4 problems below and click Check Work before submitting.
					</p>
				</div>
				<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
					{problems.map((p) => {
						const val = (answers[p.id] || "").trim();
						const ok = val === p.ans;
						return (
							<div key={p.id} style={{ border: "1px solid #dadce0", borderRadius: 8, padding: 16 }}>
								<div style={{ fontSize: 15, fontWeight: 500, marginBottom: 10 }}>{p.q}</div>
								<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
									<input
										type="text"
										value={answers[p.id] || ""}
										onChange={(e) => {
											setChecked(false);
											setAnswers((prev) => ({ ...prev, [p.id]: e.target.value }));
										}}
										placeholder="Enter answer..."
										style={{
											padding: "7px 10px",
											borderRadius: 4,
											border: "1px solid #dadce0",
											fontSize: 14,
											width: 180,
										}}
									/>
									{checked && (
										<span style={{ fontSize: 13, fontWeight: 500, color: ok ? "#1e8e3e" : "#d93025" }}>
											{ok ? "Correct" : "Try again"}
										</span>
									)}
								</div>
							</div>
						);
					})}
				</div>
				<div style={{ marginTop: 18, display: "flex", gap: 10 }}>
					<button
						type="button"
						onClick={() => setChecked(true)}
						style={{
							background: "#1a73e8",
							color: "#fff",
							border: "none",
							borderRadius: 6,
							padding: "9px 18px",
							fontSize: 14,
							fontWeight: 500,
							cursor: "pointer",
						}}
					>
						Check Work
					</button>
				</div>
			</main>
		</div>
	);
}

// The blocked host for a web address, or null. Used to show the blocked screen instead of loading the page.
function blockedHostOf(url) {
	try {
		const u = new URL(url);
		if (u.protocol !== "http:" && u.protocol !== "https:") return null;
		return isBlockedHostname(u.hostname) ? u.hostname : null;
	} catch {
		return null;
	}
}

const NEW_TAB = "New Tab";
const INTERNAL = { settings: "Settings", history: "History", downloads: "Downloads", bookmarks: "Bookmarks", admin: "Admin", extensions: "Extensions", chat: "Chat", games: "Games" };
const GROUP_COLORS = ["#8ab4f8", "#81c995", "#fdd663", "#f28b82", "#c58af9", "#78d9ec"];
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

function CustomPage({ data, onOpen, controller }) {
	const [viewing, setViewing] = useState(null);

	// A page with one embedded link is that site: it fills the page, with no cards.
	if (data.links.length === 1 && data.links[0].embed) {
		const only = data.links[0];
		return <EmbedFrame key={only.url} url={only.url} title={only.title} controller={controller} full />;
	}

	// An embedded link opens inside the page, like the chat does. A list link opens in a tab.
	function open(l) {
		if (l.embed) setViewing(l);
		else onOpen(l.url);
	}

	if (viewing) {
		return (
			<div className="custom-viewer">
				<div className="custom-viewer-bar">
					<button type="button" className="blocked-btn" onClick={() => setViewing(null)}>Back</button>
					<span className="custom-viewer-title">{viewing.title}</span>
				</div>
				<EmbedFrame key={viewing.url} url={viewing.url} title={viewing.title} controller={controller} />
			</div>
		);
	}

	return (
		<ul className="custom-links">
			{data.links.map((l) => (
				<li key={l.url}>
					<button type="button" className="custom-link" onClick={() => open(l)}>
						<span className="custom-link-title">{l.title}</span>
						<span className="custom-link-url">
							{hostOf(l.url) || l.url}
							{l.embed ? " · opens inside MathLab" : ""}
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}

// A site shown inside a built-in page. It loads through the same proxy as the browser tabs.
function EmbedFrame({ url, title, controller, full = false }) {
	const ref = useRef(null);
	const createdRef = useRef(false);
	const host = hostOf(url);
	const blocked = isBlockedHostname(host);

	useEffect(() => {
		if (!controller || !ref.current || blocked || createdRef.current) return;
		createdRef.current = true;
		const frame = controller.createFrame(ref.current);
		frame.go(url);
	}, [controller, url, blocked]);

	if (blocked) {
		return <p className="custom-embed-blocked">{title}: {host} is blocked.</p>;
	}
	return <iframe ref={ref} title={title} allowFullScreen allow="fullscreen *; autoplay *; gamepad *; clipboard-read *; clipboard-write *" className={"custom-embed-frame custom-viewer-frame" + (full ? " custom-embed-full" : "")} />;
}

const GLOBE = (
	<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
		<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26zm.81 2h2.95a15.65 15.65 0 0 0 1.38 3.56A8.03 8.03 0 0 1 5.07 16zM8 8H5.07a8.03 8.03 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8 8zm4 11.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.8 14.8 0 0 1 0-4h4.68a14.8 14.8 0 0 1 0 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38z" />
	</svg>
);

const SEARCH_ENGINE_TEMPLATES = {
	ddg: "https://duckduckgo.com/?q=%s",
	duckduckgo: "https://duckduckgo.com/?q=%s",
	brave: "https://search.brave.com/search?q=%s",
	google: "https://www.google.com/search?q=%s",
	startpage: "https://www.startpage.com/sp/search?query=%s",
	bing: "https://www.bing.com/search?q=%s",
};

function resolveSearchOrUrl(input, engineKey) {
	const value = input.trim();
	if (!value) return "";
	const lower = value.toLowerCase();
	if (lower.startsWith("!yt ")) return "https://www.youtube.com/results?search_query=" + encodeURIComponent(value.slice(4).trim());
	if (lower.startsWith("!w ")) return "https://en.wikipedia.org/w/index.php?search=" + encodeURIComponent(value.slice(3).trim());
	if (lower.startsWith("!g ")) return "https://www.google.com/search?q=" + encodeURIComponent(value.slice(3).trim());
	if (lower.startsWith("!now ")) {
		const q = value.slice(5).trim();
		return q ? "https://now.gg/search?q=" + encodeURIComponent(q) : "https://now.gg";
	}
	const resolved = toUrl(value, engineKey);
	// If toUrl fell back to duckduckgo because engineKey is an alias like "ddg" or "startpage", apply our template map.
	if (!/^https?:\/\//i.test(value) && !/^localhost(:\d+)?([/?#]\S*)?$/i.test(value) && !/^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)(:\d+)?([/?#]\S*)?$/.test(value) && !/^(?:[\w-]+\.)+[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(value)) {
		const tpl = SEARCH_ENGINE_TEMPLATES[engineKey] || SEARCH_ENGINE_TEMPLATES.ddg;
		return tpl.replace("%s", encodeURIComponent(value));
	}
	return resolved;
}

function makeTab(id, url = "", incognito = false) {
	return { id, url, title: url || NEW_TAB, loading: false, pinned: false, incognito, favicon: "", group: null, navSeq: 0, lastActiveAt: Date.now(), hibernated: false };
}

function tabsReducer(state, action) {
	const index = (id) => state.tabs.findIndex((t) => t.id === id);
	const now = Date.now();
	switch (action.type) {
		case "open": {
			const tab = makeTab(state.nextId, action.url, action.incognito);
			return { tabs: [...state.tabs, tab], activeId: tab.id, nextId: state.nextId + 1 };
		}
		case "openBackground": {
			const tab = makeTab(state.nextId, action.url, action.incognito);
			return { ...state, tabs: [...state.tabs, tab], nextId: state.nextId + 1 };
		}
		case "close": {
			const i = index(action.id);
			if (i === -1) return state;
			const tabs = state.tabs.filter((t) => t.id !== action.id);
			if (tabs.length === 0) return { tabs: [makeTab(state.nextId)], activeId: state.nextId, nextId: state.nextId + 1 };
			const activeId = state.activeId === action.id ? tabs[Math.min(i, tabs.length - 1)].id : state.activeId;
			return { ...state, tabs, activeId };
		}
		case "activate":
			return {
				...state,
				activeId: action.id,
				tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, lastActiveAt: now } : t)),
			};
		case "navigate": {
			const isWeb = !!action.url && !action.url.startsWith("mathlab://") && !blockedHostOf(action.url);
			return {
				...state,
				tabs: state.tabs.map((t) =>
					t.id === action.id
						? { ...t, url: action.url, title: action.title || action.url || NEW_TAB, loading: isWeb, favicon: "", hibernated: false, lastActiveAt: now, navSeq: (t.navSeq || 0) + 1 }
						: t
				),
			};
		}
		case "hibernate":
			return {
				...state,
				tabs: state.tabs.map((t) => (t.id === action.id && t.id !== state.activeId ? { ...t, hibernated: true, loading: false } : t)),
			};
		case "wake":
			return {
				...state,
				tabs: state.tabs.map((t) =>
					t.id === action.id ? { ...t, hibernated: false, lastActiveAt: now, loading: !!t.url && !t.url.startsWith("mathlab://"), navSeq: (t.navSeq || 0) + 1 } : t
				),
			};
		case "loaded":
			return {
				...state,
				tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, url: action.url, title: action.title, favicon: action.favicon, loading: false } : t)),
			};
		case "loadError":
			return {
				...state,
				tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, loading: false } : t)),
			};
		case "pin": {
			const tabs = state.tabs.map((t) => (t.id === action.id ? { ...t, pinned: !t.pinned } : t));
			tabs.sort((a, b) => Number(b.pinned) - Number(a.pinned));
			return { ...state, tabs };
		}
		case "move": {
			// Drag-to-reorder. Pinned tabs stay with pinned tabs.
			const from = index(action.id);
			const to = index(action.before);
			if (from === -1 || to === -1 || state.tabs[from].pinned !== state.tabs[to].pinned) return state;
			const tabs = [...state.tabs];
			const [moving] = tabs.splice(from, 1);
			tabs.splice(to, 0, moving);
			return { ...state, tabs };
		}
		case "group":
			return { ...state, tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, group: action.group } : t)) };
		case "replaceAll":
			return initialTabs(action.tabs || []);
		case "reset":
			return { tabs: [makeTab(1)], activeId: 1, nextId: 2 };
		default:
			return state;
	}
}

// Most recently visited pages, one per address, for the new tab page.
function recentFor(state) {
	const seen = new Set();
	const out = [];
	for (const h of state.history) {
		if (seen.has(h.url)) continue;
		seen.add(h.url);
		out.push({ title: h.title || h.url, url: h.url });
		if (out.length === 8) break;
	}
	return out;
}

function initialTabs(saved) {
	const entries = saved.filter((e) => e && typeof e === "object");
	if (entries.length === 0) return { tabs: [makeTab(1)], activeId: 1, nextId: 2 };
	const tabs = entries.map((e, i) => ({ ...makeTab(i + 1, e.url || ""), title: e.title || e.url || NEW_TAB, pinned: !!e.pinned, group: e.group ?? null }));
	const active = entries.findIndex((e) => e.active);
	return { tabs, activeId: tabs[active === -1 ? tabs.length - 1 : active].id, nextId: tabs.length + 1 };
}

function shortcutsFor(state) {
	if (state.bookmarks.length > 0) return state.bookmarks.slice(0, 8);
	const counts = new Map();
	for (const item of state.history) {
		const entry = counts.get(item.url) ?? { title: item.title || item.url, url: item.url, count: 0 };
		entry.count++;
		counts.set(item.url, entry);
	}
	return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 8);
}

// "mathlab://settings", "mathlab://games/<id>", "chrome://history", or just "settings" all open an internal page.
function internalPageFor(input, customPages = {}) {
	const trimmed = input.trim().toLowerCase();
	const gameMatch = trimmed.match(/^(?:mathlab|scramjet|chrome):\/\/games\/([a-f0-9]+)\/?$/);
	if (gameMatch) return `games/${gameMatch[1]}`;
	const match = trimmed.match(/^(?:mathlab|scramjet|chrome):\/\/(\w+)\/?$/);
	const name = match ? match[1] : trimmed;
	return INTERNAL[name] || customPages[name] ? name : null;
}


// Error pages from the proxy are short and contain one of these phrases. Real pages are much longer.
const PAGE_ERROR_RE = /Service Worker Error|Internal Service Worker|SSL connect error|Request failed with error code|ERR_[A-Z_]+|This site can.t be reached|Failed to fetch|Proxy error/i;

// Returns the error line if the loaded frame shows a proxy or network error page, otherwise null.
function pageErrorOf(iframe) {
	try {
		const text = (iframe.contentDocument?.body?.innerText || "").trim();
		if (!text || text.length > 1500 || !PAGE_ERROR_RE.test(text)) return null;
		const line = text.split("\n").map((l) => l.trim()).find((l) => PAGE_ERROR_RE.test(l));
		return line || text.slice(0, 200);
	} catch {
		return null;
	}
}

// The screen shown when a page fails to load, in place of the proxy's own error page.
function PageErrorScreen({ detail, onRetry }) {
	return (
		<div className="blocked-page" role="alert">
			<div className="blocked-icon" aria-hidden="true"><Icon name="info" size={56} /></div>
			<h1>This page could not load</h1>
			<p className="blocked-note">{detail}</p>
			<div className="blocked-actions">
				<button type="button" className="blocked-btn primary" onClick={onRetry}>Try again</button>
			</div>
		</div>
	);
}

// The screen shown instead of a blocked site: a first page, then the details page.
function BlockedPage({ host, onStartPage }) {
	const [details, setDetails] = useState(false);
	const [open, setOpen] = useState(false);
	const [note, setNote] = useState("");
	const [status, setStatus] = useState("");
	const [code, setCode] = useState("");
	const [bypassMsg, setBypassMsg] = useState("");
	const info = blockInfo(host);

	async function report() {
		const message = `Blocked site report: ${host}${note.trim() ? " - " + note.trim() : ""}`;
		setStatus("Sending…");
		try {
			const res = await fetch("/api/feedback", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ message }),
			});
			setStatus(res.ok ? "Thanks. The admins will review it." : "Could not send. Try again.");
		} catch {
			setStatus("Could not send. Check your connection.");
		}
	}

	async function unlock(e) {
		e.preventDefault();
		setBypassMsg("Checking…");
		try {
			const res = await fetch("/api/blocklist/bypass", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ host, code }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				setBypassMsg(data.error || "Could not unblock this site.");
				return;
			}
			setCode("");
			await refreshBlocklist();
			window.dispatchEvent(new Event("mathlab-unblocked"));
		} catch {
			setBypassMsg("Could not reach the server.");
		}
	}

	if (!details) {
		return (
			<div className="blocked-page" role="alert">
				<div className="blocked-card blocked-first">
					<img className="blocked-logo" src="/mathlabos-logo.svg" alt="MathLab" />
					<img className="blocked-art" src="/blocked-art.png" alt="" aria-hidden="true" />
					<h1>Content Blocked</h1>
					<p className="blocked-lead">Access to <strong>{host}</strong> has been blocked</p>
					<button type="button" className="blocked-btn see-why" onClick={() => setDetails(true)}>See why it's blocked</button>
				</div>
			</div>
		);
	}

	return (
		<div className="blocked-page" role="alert">
			<div className="blocked-card blocked-details">
				<h1>Content Blocked</h1>
				<p className="blocked-lead">Access to <strong>{host}</strong> has been blocked</p>

				<table className="blocked-table">
					<tbody>
						<tr><th scope="row">Website</th><td>{host}</td></tr>
						<tr><th scope="row">Path</th><td></td></tr>
						<tr><th scope="row">Policy Name</th><td>{info.policyName}</td></tr>
						<tr><th scope="row">Rule Type</th><td>{info.ruleType}</td></tr>
						<tr><th scope="row">Application/Category</th><td>{info.category}</td></tr>
						<tr><th scope="row">Reason</th><td>{info.reason}</td></tr>
					</tbody>
				</table>

				<p className="blocked-help">
					If you believe this site has been incorrectly blocked,{" "}
					<button type="button" className="blocked-link" onClick={() => setOpen((v) => !v)} aria-expanded={open}>report it to the admins</button>.
				</p>

				{open && (
					<div className="blocked-report">
						<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Why should this site be allowed? (optional)" aria-label="Why should this site be allowed" />
						<button type="button" className="blocked-btn" onClick={report}>Send to admins</button>
						{status && <p className="blocked-help">{status}</p>}
					</div>
				)}

				<form className="blocked-bypass" onSubmit={unlock}>
					<p className="blocked-bypass-title">Enter your bypass code to unblock this link</p>
					<div className="blocked-bypass-row">
						<input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Bypass code" aria-label="Bypass code" autoComplete="off" />
						<button type="submit" className="blocked-btn primary" disabled={!code}>Unblock</button>
					</div>
					{bypassMsg && <p className="blocked-help" role="status">{bypassMsg}</p>}
				</form>

				<div className="blocked-actions">
					<button type="button" className="blocked-btn" onClick={() => setDetails(false)}>Back</button>
					<button type="button" className="blocked-btn" onClick={onStartPage}>Start page</button>
				</div>
			</div>
		</div>
	);
}

function UpdatingScreen() {
	const [seconds, setSeconds] = useState(5);
	const steps = [
		"Downloading new MathLabOS build…",
		"Updating desktop & system apps…",
		"Finishing update…",
	];
	const stepIdx = seconds >= 4 ? 0 : seconds >= 2 ? 1 : 2;
	const pct = Math.min(100, Math.round(((5 - seconds) / 5) * 100));

	useEffect(() => {
		const id = setInterval(() => {
			setSeconds((s) => {
				if (s <= 1) {
					clearInterval(id);
					window.location.reload();
					return 0;
				}
				return s - 1;
			});
		}, 1000);
		return () => clearInterval(id);
	}, []);

	return (
		<div
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 99999,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: "radial-gradient(circle at 50% 35%, #16223d 0%, #0a0d16 70%)",
				color: "#e8eaed",
				fontFamily: "system-ui, -apple-system, sans-serif",
				padding: 24,
			}}
		>
			<div
				style={{
					width: 420,
					maxWidth: "100%",
					background: "rgba(22, 26, 36, 0.92)",
					border: "1px solid rgba(255,255,255,0.1)",
					borderRadius: 18,
					padding: "32px 28px",
					textAlign: "center",
					boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
				}}
			>
				<div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.5px", marginBottom: 8 }}>
					<span>MathLab</span>
					<span style={{ color: "#8ab4f8" }}>OS</span>
				</div>
				<h1 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 700 }}>MathLabOS is updating</h1>
				<p style={{ margin: "0 0 20px", fontSize: 13, color: "#9aa0a6" }}>
					A new deployment is ready. {steps[stepIdx]}
				</p>
				<div
					style={{
						width: "100%",
						height: 6,
						borderRadius: 999,
						background: "rgba(255,255,255,0.1)",
						overflow: "hidden",
						marginBottom: 14,
					}}
				>
					<div
						style={{
							width: `${Math.max(12, pct)}%`,
							height: "100%",
							borderRadius: 999,
							background: "linear-gradient(90deg, #8ab4f8, #c58af9)",
							transition: "width 0.4s ease",
						}}
					/>
				</div>
				<div style={{ fontSize: 12, color: "#9aa0a6", marginBottom: 18 }}>
					Restarting automatically in {seconds}s…
				</div>
				<button
					type="button"
					onClick={() => window.location.reload()}
					style={{
						padding: "9px 20px",
						borderRadius: 999,
						border: "none",
						background: "#8ab4f8",
						color: "#111",
						fontSize: 13,
						fontWeight: 700,
						cursor: "pointer",
					}}
				>
					Restart now
				</button>
			</div>
		</div>
	);
}

function MaintenanceBanner({ scheduledMaintenance }) {
	const startAt = scheduledMaintenance?.startAt;
	const targetMs = typeof startAt === "number" ? startAt : startAt ? Date.parse(startAt) : NaN;
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		if (!Number.isFinite(targetMs) || targetMs <= Date.now()) return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [targetMs]);

	if (!Number.isFinite(targetMs)) return null;
	const remainingMs = targetMs - now;
	if (remainingMs <= 0) return null;

	const totalSecs = Math.max(1, Math.ceil(remainingMs / 1000));
	const totalMins = Math.floor(totalSecs / 60);
	const secs = totalSecs % 60;
	const timeText = totalMins >= 60 ? `${Math.floor(totalMins / 60)}h ${totalMins % 60}m ${secs}s` : `${totalMins}m ${secs}s`;
	const message = scheduledMaintenance?.message;

	return (
		<div className="maintenance-banner" role="status">
			<Icon name="info" size={16} />
			<span>
				Scheduled maintenance in <strong>{timeText}</strong>
				{message ? ` — ${message}` : ""}
			</span>
		</div>
	);
}

export default function App() {
	const devPath = window.location.pathname;
	if (devPath === "/developers" || devPath === "/developer" || devPath === "/developers/" || devPath === "/developer/") {
		return <DevelopersPortal />;
	}

	const embedded = new URLSearchParams(window.location.search).get("embed") === "browser";
	const onDesktopPath = !embedded && (window.location.pathname === "/" || window.location.pathname === "/os");

	const stateRef = useRef(null);
	if (stateRef.current === null) stateRef.current = loadState();
	// Timestamp of the account copy this device last saw or wrote. Used to pick up changes from other devices.
	const remoteStamp = useRef(0);
	const state = stateRef.current;

	const [, bump] = useReducer((n) => n + 1, 0);
	const [tabs, dispatch] = useReducer(tabsReducer, state.settings.onStartup === "session" ? state.session : [], initialTabs);
	const [controller, setController] = useState(null);
	const [status, setStatus] = useState("Starting…");
	const [customPages, setCustomPages] = useState({});
	const frames = useRef(new Map());
	const closedRef = useRef([]);
	const didMountTabsRef = useRef(false);
	const addressRef = useRef(null);
	const [address, setAddress] = useState("");
	const [addrFocused, setAddrFocused] = useState(false);
	const [suggestIndex, setSuggestIndex] = useState(-1);
	const dragId = useRef(null);
	const [siteOpen, setSiteOpen] = useState(false);
	const [hover, setHover] = useState(null); // the tab under the pointer, for the hover card
	// Address bar suggestions: bookmarks first, then history, matching what is typed.
	const suggestions = addrFocused ? suggestionsFor(address) : [];
	function suggestionsFor(text) {
		const q = text.trim().toLowerCase();
		if (!q || !stateRef.current.settings.searchSuggestions) return [];
		const bookmarkUrls = new Set(state.bookmarks.map((b) => b.url));
		const seen = new Set();
		const out = [];
		for (const item of [...state.bookmarks, ...state.history]) {
			if (seen.has(item.url)) continue;
			if (!((item.title || "") + " " + item.url).toLowerCase().includes(q)) continue;
			seen.add(item.url);
			out.push({ title: item.title || item.url, url: item.url, bookmark: bookmarkUrls.has(item.url) });
			if (out.length === 6) break;
		}
		return out;
	}
	// Tab search: lists every open tab in a menu.
	function openTabSearch() {
		setMenu({
			x: Math.max(8, window.innerWidth / 2 - 160),
			y: 90,
			items: tabs.tabs.map((t) => ({ label: t.pinned ? <><Icon name="pin" size={12} /> {t.title || t.url || "New tab"}</> : (t.title || t.url || "New tab"), run: () => dispatch({ type: "activate", id: t.id }) })),
		});
	}
	const [account, setAccount] = useState(null);
	const syncStopRef = useRef(null); // stops the browser-state sync for the signed-in account
	const [auth, setAuth] = useState("checking");
	const [isAdmin, setIsAdmin] = useState(false);
	const [mustChangeUsername, setMustChangeUsername] = useState(false);
	const [accountOpen, setAccountOpen] = useState(false);
	const [menu, setMenu] = useState(null);
	const [find, setFind] = useState({ open: false, query: "", count: 0, index: 0 });
	// null = reader mode off; "" = unavailable; non-empty string = text to display
	const [readerMode, setReaderMode] = useState(null);
	const [splitTabId, setSplitTabId] = useState(null);
	const [pipTabId, setPipTabId] = useState(null);
	const [pipPos, setPipPos] = useState(null);
	const [adBlockCount, setAdBlockCount] = useState(() => getAdBlockCount());
	const [wsOpen, setWsOpen] = useState(false);
	const [newWsName, setNewWsName] = useState("");
	const [annotator, setAnnotator] = useState({ open: false, capture: null });
	const [sidePanelOpen, setSidePanelOpen] = useState(false);
	const [sidePanelTab, setSidePanelTab] = useState("bookmarks");
	const [downloadsList, setDownloadsList] = useState(() => {
		try {
			return JSON.parse(localStorage.getItem("mathlabos-browser-downloads-v1") || "[]");
		} catch {
			return [];
		}
	});

	const workspaces = state.workspaces?.length ? state.workspaces : DEFAULT_WORKSPACES;
	const activeWorkspace = workspaces.find((w) => w.id === state.activeWorkspace) ?? workspaces[0];

	useEffect(() => {
		setCustomBlockDomains(state.settings.customBlockDomains);
	}, [state.settings.customBlockDomains]);

	const adBlockEnabled = state.settings.adBlock !== false;
	const splitTab = splitTabId && splitTabId !== tabs.activeId ? tabs.tabs.find((t) => t.id === splitTabId) ?? null : null;
	const pipTab = pipTabId ? tabs.tabs.find((t) => t.id === pipTabId) ?? null : null;

	useEffect(() => {
		if (splitTabId !== null && !splitTab) setSplitTabId(null);
	}, [splitTabId, splitTab]);

	useEffect(() => {
		if (pipTabId !== null && !pipTab) {
			setPipTabId(null);
			setPipPos(null);
		}
	}, [pipTabId, pipTab]);

	const activeTab = tabs.tabs.find((t) => t.id === tabs.activeId) ?? null;
	const activeInternal = activeTab && activeTab.url.startsWith("mathlab://") ? activeTab.url.slice("mathlab://".length) : null;
	const activeKind = !activeTab || !activeTab.url ? "newtab" : activeInternal ? "internal" : "web";
	const activeHost = activeKind === "web" ? hostOf(activeTab?.url) : "";
	const currentZoom = activeHost ? (state.zoom[activeHost] ?? 1) : 1;

	// Save state and tabs whenever tabs change (skipping initial mount and desktop mode).
	useEffect(() => {
		if (onDesktopPath) return;
		if (!didMountTabsRef.current) {
			didMountTabsRef.current = true;
			return;
		}
		const s = stateRef.current;
		const serialized = tabs.tabs
			.filter((t) => !t.incognito && s.settings.rememberTabs)
			.map((t) => ({ url: t.url, title: t.title, pinned: t.pinned, group: t.group, active: t.id === tabs.activeId }));
		s.session = serialized;
		if (Array.isArray(s.workspaces)) {
			const ws = s.workspaces.find((w) => w.id === s.activeWorkspace);
			if (ws) ws.tabs = serialized;
		}
		saveState(s);
	}, [tabs, onDesktopPath]);

	// Reset reader mode and find-in-page when switching tabs or navigating.
	useEffect(() => {
		setReaderMode(null);
		setFind({ open: false, query: "", count: 0, index: 0 });
	}, [tabs.activeId, activeTab?.url, activeTab?.navSeq]);

	// Keep the address bar in step with the active tab, unless the user is typing in it.
	useEffect(() => {
		if (document.activeElement !== addressRef.current) setAddress(activeTab?.url ?? "");
	}, [activeTab?.url, tabs.activeId]);

	useEffect(() => {
		const savedCloak = getSavedCloakId();
		if (savedCloak && savedCloak !== "off") {
			applyTabCloak(savedCloak, { syncServer: false });
		}
		syncTabCloakFromAccount();
		const stopObserver = installCloakObserver();
		return () => {
			if (typeof stopObserver === "function") stopObserver();
		};
	}, []);

	useEffect(() => {
		const refreshDownloads = () => {
			try {
				setDownloadsList(JSON.parse(localStorage.getItem("mathlabos-browser-downloads-v1") || "[]"));
			} catch {
				setDownloadsList([]);
			}
		};
		window.addEventListener("mathlab-downloads-changed", refreshDownloads);
		return () => window.removeEventListener("mathlab-downloads-changed", refreshDownloads);
	}, []);

	useEffect(() => {
		const minutes = Number(state.settings.hibernateMinutes || 0);
		if (!minutes || minutes <= 0) return;
		const threshold = minutes * 60 * 1000;
		const timer = setInterval(() => {
			const now = Date.now();
			for (const t of tabs.tabs) {
				if (
					t.id !== tabs.activeId &&
					t.url &&
					!t.url.startsWith("mathlab://") &&
					!t.hibernated &&
					!t.pinned &&
					now - (t.lastActiveAt || now) >= threshold
				) {
					dispatch({ type: "hibernate", id: t.id });
				}
			}
		}, 15000);
		return () => clearInterval(timer);
	}, [state.settings.hibernateMinutes, tabs.tabs, tabs.activeId]);

	// Load admin-made pages and refresh the blocklist once authenticated.
	useEffect(() => {
		if (auth !== "ok" || onDesktopPath) return;
		refreshBlocklist();
		fetch("/api/pages", { credentials: "same-origin" })
			.then((r) => (r.ok ? r.json() : { pages: [] }))
			.then((d) => {
				const map = {};
				for (const p of d.pages || []) map[p.slug] = p;
				setCustomPages(map);
			})
			.catch(() => {});
	}, [auth, onDesktopPath]);

	// Re-render immediately when a bypass code unlocks a blocked site.
	useEffect(() => {
		if (onDesktopPath) return;
		const onUnblock = () => bump();
		window.addEventListener("mathlab-unblocked", onUnblock);
		return () => window.removeEventListener("mathlab-unblocked", onUnblock);
	}, [onDesktopPath]);

	useEffect(() => applyAppearance(stateRef.current.settings), []);

	// Global Panic Key / Boss-Key Shortcut
	const [panicActive, setPanicActive] = useState(false);
	const [panicScreenMode, setPanicScreenMode] = useState("classroom");
	const lastEscRef = useRef(0);
	const lastTickRef = useRef(0);
	const prevTitleRef = useRef("");
	const prevVolRef = useRef(null);

	useEffect(() => {
		function readPanicCfg() {
			try {
				const s = JSON.parse(localStorage.getItem("mathlabos-shell-v1") || "{}");
				return {
					enabled: s.panicEnabled !== false,
					shortcut: s.panicShortcut || "ctrl+shift+x",
					screen: s.panicScreen || "classroom",
					redirectUrl: s.panicRedirectUrl || "https://classroom.google.com",
				};
			} catch {
				return { enabled: true, shortcut: "ctrl+shift+x", screen: "classroom", redirectUrl: "https://classroom.google.com" };
			}
		}

		function triggerPanic(cfg) {
			if (cfg.screen === "redirect") {
				const target = /^https?:\/\//i.test(cfg.redirectUrl) ? cfg.redirectUrl : "https://classroom.google.com";
				window.location.href = target;
				return;
			}
			setPanicScreenMode(cfg.screen);
			setPanicActive((v) => !v);
		}

		function onKeyDown(e) {
			const cfg = readPanicCfg();
			if (!cfg.enabled) return;
			if (cfg.shortcut === "double-esc") {
				if (e.key === "Escape") {
					const now = Date.now();
					if (now - lastEscRef.current < 450) {
						lastEscRef.current = 0;
						e.preventDefault();
						triggerPanic(cfg);
					} else {
						lastEscRef.current = now;
					}
				}
			} else if (cfg.shortcut === "double-backtick") {
				if (e.key === "`") {
					const now = Date.now();
					if (now - lastTickRef.current < 450) {
						lastTickRef.current = 0;
						e.preventDefault();
						triggerPanic(cfg);
					} else {
						lastTickRef.current = now;
					}
				}
			} else if (cfg.shortcut === "ctrl+shift+q") {
				if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "q") {
					e.preventDefault();
					triggerPanic(cfg);
				}
			} else if (cfg.shortcut === "alt+q") {
				if (e.altKey && e.key.toLowerCase() === "q") {
					e.preventDefault();
					triggerPanic(cfg);
				}
			} else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "x") {
				e.preventDefault();
				triggerPanic(cfg);
			}
		}

		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, []);

	useEffect(() => {
		if (panicActive) {
			prevTitleRef.current = document.title;
			prevVolRef.current = window.mathlabosVolume;
			window.mathlabosVolume = 0;
			document.title = "Algebra 1 - Practice Problems | Google Classroom";
			document.querySelectorAll("audio, video").forEach((el) => {
				el.dataset.panicPrevMuted = el.muted ? "1" : "0";
				el.muted = true;
			});
		} else {
			if (prevTitleRef.current) document.title = prevTitleRef.current;
			if (prevVolRef.current !== null && prevVolRef.current !== undefined) {
				window.mathlabosVolume = prevVolRef.current;
			}
			document.querySelectorAll("audio, video").forEach((el) => {
				if (el.dataset.panicPrevMuted === "0") el.muted = false;
				delete el.dataset.panicPrevMuted;
			});
		}
	}, [panicActive]);

	// Signed in: pick up changes saved from another device, every 30 seconds and when this window gets focus.
	useEffect(() => {
		if (auth !== "ok" || onDesktopPath) return;
		let busy = false;
		async function pull() {
			if (busy || hasPendingPush() || document.hidden) return;
			busy = true;
			try {
				const { state: remote, updatedAt } = await api("GET", "/api/state");
				if (remote && updatedAt > remoteStamp.current) {
					remoteStamp.current = updatedAt;
					replaceState(applyRemote(mergeState(remote), stateRef.current), { push: false });
				}
			} catch {
				// Offline or signed out: try again on the next pass.
			} finally {
				busy = false;
			}
		}
		const timer = setInterval(pull, 30000);
		window.addEventListener("focus", pull);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", pull);
		};
	}, [auth, onDesktopPath]);

	// Open ?url=... on launch and listen for mathlab-open-url messages from BrowserApp.
	useEffect(() => {
		const initialUrl = new URLSearchParams(window.location.search).get("url");
		if (initialUrl) {
			const page = internalPageFor(initialUrl, customPages);
			const target = page ? `mathlab://${page}` : initialUrl;
			dispatch({ type: "new", url: target, title: page?.startsWith("games/") ? "Game" : (customPages[page]?.title || INTERNAL[page] || target) });
		}
		const onMsg = (e) => {
			const d = e.data;
			if (!d || d.type !== "mathlab-open-url" || typeof d.url !== "string" || !d.url.trim()) return;
			const page = internalPageFor(d.url, customPages);
			const target = page ? `mathlab://${page}` : d.url.trim();
			dispatch({ type: "new", url: target, title: page?.startsWith("games/") ? "Game" : (customPages[page]?.title || INTERNAL[page] || target) });
		};
		window.addEventListener("message", onMsg);
		return () => window.removeEventListener("message", onMsg);
	}, []);

	// Site status (maintenance, announcement, and live deployment buildId). Checked every 20 seconds.
	const [site, setSite] = useState(null);
	const [updateReady, setUpdateReady] = useState(false);
	const [adminMaintenanceBypass, setAdminMaintenanceBypass] = useState(false);
	const initialBuildIdRef = useRef(null);
	useEffect(() => {
		const check = () =>
			api("GET", "/api/config")
				.then((d) => {
					setSite(d);
					if (d?.buildId) {
						if (!initialBuildIdRef.current) {
							initialBuildIdRef.current = d.buildId;
						} else if (d.buildId !== initialBuildIdRef.current) {
							setUpdateReady(true);
						}
					}
				})
				.catch(() => {});
		check();
		const timer = setInterval(check, 20000);
		return () => clearInterval(timer);
	}, []);

	// Counts new chat messages/DMs/requests via /api/v2/chat/unread. Checked every 20 seconds.
	const [chatUnread, setChatUnread] = useState(0);
	useEffect(() => {
		if (auth !== "ok" || !account || onDesktopPath) return;
		let alive = true;
		async function check() {
			try {
				const d = await api("GET", "/api/v2/chat/unread");
				if (!alive) return;
				const seen = Number(localStorage.getItem("chat-last-seen") || 0);
				const unreadChannel = d.latestMessageAt && d.latestMessageAt > seen ? 1 : 0;
				setChatUnread((d.unreadDms || 0) + (d.pendingFriendRequests || 0) + unreadChannel);
			} catch {}
		}
		check();
		const timer = setInterval(check, 20000);
		return () => {
			alive = false;
			clearInterval(timer);
		};
	}, [auth, account, onDesktopPath]);
	useEffect(() => {
		if (activeInternal === "chat") {
			localStorage.setItem("chat-last-seen", String(Date.now()));
			setChatUnread(0);
		}
	}, [activeInternal]);

	function recordDownload(entry) {
		const DOWNLOADS_KEY = "mathlabos-browser-downloads-v1";
		try {
			const existing = JSON.parse(localStorage.getItem(DOWNLOADS_KEY) || "[]");
			existing.unshift(entry);
			if (existing.length > 100) existing.length = 100;
			localStorage.setItem(DOWNLOADS_KEY, JSON.stringify(existing));
			window.dispatchEvent(new Event("mathlab-downloads-changed"));
		} catch {}
	}

	// Start the proxy, then restore any signed-in account.
	useEffect(() => {
		if (!onDesktopPath) {
			startController()
				.then((c) => {
					setController(c);
					setStatus("");
				})
				.catch((err) => setStatus("Browsing is unavailable: " + err.message));
		}
		api("GET", "/api/me")
			.then((me) => adoptAccount(me.email, me.isAdmin, me.status, me.mustChangePassword === true, me.mustChangeUsername === true, me.needsMigration === true))
			.catch(() => setAuth("out"));
	}, []);

	// Replaces local state with the account's saved state, or uploads local state on first sign-in.
	async function adoptAccount(email, admin, status = "approved", mustChangePassword = false, mustChangeUsername = false, needsMigration = false) {
		// A temporary password must be replaced before anything else loads.
		if (mustChangePassword) {
			setAccount(email);
			setIsAdmin(!!admin);
			setAuth("changepw");
			return;
		}
		if (needsMigration) {
			setAccount(email);
			setIsAdmin(!!admin);
			setMustChangeUsername(!!mustChangeUsername);
			setAuth("migrate");
			return;
		}
		if (mustChangeUsername) {
			setAccount(email);
			setIsAdmin(!!admin);
			setAuth("changeusername");
			return;
		}
		setMustChangeUsername(false);
		setAccount(email);
		setIsAdmin(!!admin);
		if (status === "pending") {
			setAuth("pending");
			return;
		}
		setAuth("ok");
		if (onDesktopPath) return;
		// The account's browser cookies and site storage follow the account, not this device.
		startController().then(async (c) => {
			try {
				await restoreBrowserState(c);
			} catch {}
			await syncStopRef.current?.();
			syncStopRef.current = startBrowserSync(c);
		}).catch(() => {});
		setSyncAccount(email, (stamp) => {
			if (stamp) remoteStamp.current = stamp;
		});
		try {
			const { state: remote, updatedAt } = await api("GET", "/api/state");
			if (remote && Object.keys(remote).length > 0) {
				remoteStamp.current = updatedAt || 0;
				replaceState(mergeOnSignIn(stateRef.current, mergeState(remote)));
			} else {
				const res = await api("PUT", "/api/state", { state: syncable(stateRef.current) });
				remoteStamp.current = res.updatedAt || 0;
			}
		} catch (err) {
			setStatus("Could not load your account data: " + err.message);
		}
	}

	async function signOut() {
		// Save the browser state while still signed in, then remove this device's copy.
		try {
			await syncStopRef.current?.();
		} catch {}
		syncStopRef.current = null;
		try {
			const c = controller ?? (onDesktopPath ? null : await startController().catch(() => null));
			clearBrowserState(c);
		} catch {
			clearBrowserState(null);
		}
		setCustomPages({});
		setAuth("out");
		try {
			await api("POST", "/api/auth/logout");
		} catch {}
		setAccount(null);
		setIsAdmin(false);
		setSyncAccount(null);
	}

	async function deleteAccount(skipConfirm = false) {
		if (!skipConfirm && !confirm(`Delete the account ${account}? Your saved history, bookmarks, settings and published extensions will be removed from the server. This cannot be undone.`)) return;
		try {
			await api("DELETE", "/api/account");
		} catch (err) {
			setStatus(err.message);
			return;
		}
		try {
			await syncStopRef.current?.();
		} catch {}
		syncStopRef.current = null;
		clearBrowserState(controller);
		setCustomPages({});
		setAuth("out");
		setAccount(null);
		setIsAdmin(false);
		setSyncAccount(null);
	}

	// Applies a change to the saved state, stores it, and redraws.
	function change(mutate) {
		mutate(stateRef.current);
		applyAppearance(stateRef.current.settings);
		saveState(stateRef.current);
		bump();
	}

	function replaceState(next, { push = true } = {}) {
		stateRef.current = next;
		saveState(next, { push });
		applyAppearance(next.settings);
		bump();
	}

	function go(id, input) {
		const value = input.trim();
		if (!value) return;
		const page = internalPageFor(value, customPages);
		if (page) {
			dispatch({ type: "navigate", id, url: "mathlab://" + page, title: customPages[page]?.title || INTERNAL[page] });
			return;
		}
		const targetUrl = resolveSearchOrUrl(value, stateRef.current.settings.searchEngine);
		if (stateRef.current.settings.adBlock !== false && isAdOrTrackerUrl(targetUrl)) {
			const count = recordAdBlocked();
			setAdBlockCount(count);
			const blockedHost = hostOf(targetUrl) || targetUrl;
			setStatus(`Blocked ad/tracker URL: ${blockedHost}`);
			setTimeout(() => setStatus((cur) => (cur.startsWith("Blocked ad/tracker URL:") ? "" : cur)), 4000);
			return;
		}
		const targetTab = tabs.tabs.find((t) => t.id === id);
		const isIncognito = Boolean(
			targetTab?.incognito ||
			new URLSearchParams(window.location.search).get("incognito") === "1"
		);
		fetch("/api/logs/proxy", {
			method: "POST",
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ url: targetUrl, query: value, incognito: isIncognito }),
		}).catch(() => {});
		dispatch({ type: "navigate", id, url: targetUrl });
	}

	function switchWorkspace(targetId) {
		const s = stateRef.current;
		if (!Array.isArray(s.workspaces)) s.workspaces = DEFAULT_WORKSPACES.map((w) => ({ ...w, tabs: [] }));
		if (targetId === s.activeWorkspace) {
			setWsOpen(false);
			return;
		}
		const outgoing = s.workspaces.find((w) => w.id === s.activeWorkspace);
		if (outgoing) {
			outgoing.tabs = tabs.tabs
				.filter((t) => !t.incognito)
				.map((t) => ({ url: t.url, title: t.title, pinned: t.pinned, group: t.group, active: t.id === tabs.activeId }));
		}
		const incoming = s.workspaces.find((w) => w.id === targetId);
		if (!incoming) return;
		s.activeWorkspace = incoming.id;
		s.session = Array.isArray(incoming.tabs) ? incoming.tabs : [];
		saveState(s);
		setSplitTabId(null);
		setPipTabId(null);
		setWsOpen(false);
		dispatch({ type: "replaceAll", tabs: s.session });
		bump();
	}

	function createWorkspace(e) {
		e.preventDefault();
		const name = newWsName.trim();
		if (!name) return;
		const s = stateRef.current;
		if (!Array.isArray(s.workspaces)) s.workspaces = DEFAULT_WORKSPACES.map((w) => ({ ...w, tabs: [] }));
		const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
		let id = baseSlug;
		let suffix = 2;
		while (s.workspaces.some((w) => w.id === id)) {
			id = `${baseSlug}-${suffix++}`;
		}
		s.workspaces = [...s.workspaces, { id, name, tabs: [] }];
		setNewWsName("");
		switchWorkspace(id);
	}

	function openAnnotator() {
		let previewText = "";
		try {
			const doc = frameOf()?.frame?.contentDocument;
			previewText = (doc?.body?.innerText || "").trim().slice(0, 1400);
		} catch {}
		setAnnotator({
			open: true,
			capture: {
				title: activeTab?.title || NEW_TAB,
				url: activeTab?.url || "mathlab://newtab",
				previewText,
			},
		});
	}

	function toggleSplitView() {
		if (splitTab) {
			setSplitTabId(null);
			return;
		}
		const other = tabs.tabs.find((t) => t.id !== tabs.activeId && t.id !== pipTabId);
		if (other) {
			setSplitTabId(other.id);
		} else {
			const newId = tabs.nextId;
			dispatch({ type: "openBackground" });
			setSplitTabId(newId);
		}
	}

	function togglePip(targetId = tabs.activeId) {
		if (pipTabId === targetId || (targetId === tabs.activeId && pipTab)) {
			setPipTabId(null);
			setPipPos(null);
			return;
		}
		if (!targetId) return;
		if (splitTabId === targetId) setSplitTabId(null);
		setPipPos(null);
		setPipTabId(targetId);
		if (targetId === tabs.activeId) {
			const other = tabs.tabs.find((t) => t.id !== targetId);
			if (other) dispatch({ type: "activate", id: other.id });
		}
	}

	function startPipDrag(e) {
		if (e.button !== 0 || e.target.closest("button")) return;
		const win = e.currentTarget.closest(".pip-pane");
		if (!win) return;
		const rect = win.getBoundingClientRect();
		const offsetX = e.clientX - rect.left;
		const offsetY = e.clientY - rect.top;
		const onMove = (ev) => {
			const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
			const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
			setPipPos({
				left: Math.max(8, Math.min(maxLeft, ev.clientX - offsetX)),
				top: Math.max(8, Math.min(maxTop, ev.clientY - offsetY)),
			});
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	function openInternal(page) {
		const title = customPages[page]?.title || INTERNAL[page];
		if (activeTab) dispatch({ type: "navigate", id: activeTab.id, url: "mathlab://" + page, title });
		else dispatch({ type: "open", url: "mathlab://" + page });
	}

	function closeTab(tab) {
		if (tab.url && !tab.incognito) {
			closedRef.current.unshift({ url: tab.url, title: tab.title });
			if (closedRef.current.length > 25) closedRef.current.length = 25;
		}
		dispatch({ type: "close", id: tab.id });
	}

	function reopenClosed() {
		const entry = closedRef.current.shift();
		if (entry) dispatch({ type: "open", url: entry.url });
	}

	function recordHistory(tab, url, title) {
		const s = stateRef.current;
		if (tab?.incognito || !s.settings.saveHistory) return;
		if (s.history[0]?.url === url) return;
		s.history.unshift({ title: title || url, url, time: Date.now() });
		if (s.history.length > MAX_HISTORY) s.history.length = MAX_HISTORY;
		saveState(s);
	}

	function setHostZoom(host, nextZoom) {
		if (!host) return;
		const clamped = Math.max(0.5, Math.min(2, Math.round(nextZoom * 100) / 100));
		change((s) => {
			if (clamped === 1) delete s.zoom[host];
			else s.zoom[host] = clamped;
		});
	}

	function stepZoom(delta) {
		if (!activeHost) return;
		const cur = stateRef.current.zoom[activeHost] ?? 1;
		if (delta > 0) {
			const next = ZOOM_STEPS.find((z) => z > cur + 0.01) ?? 2;
			setHostZoom(activeHost, next);
		} else {
			const next = [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.01) ?? 0.5;
			setHostZoom(activeHost, next);
		}
	}

	function onLoaded(id, url, title, favicon) {
		recordHistory(tabs.tabs.find((t) => t.id === id), url, title);
		dispatch({ type: "loaded", id, url, title, favicon });
	}

	function toggleBookmark() {
		if (!activeTab || activeKind !== "web") return;
		change((s) => {
			const i = s.bookmarks.findIndex((b) => b.url === activeTab.url);
			if (i === -1) s.bookmarks.push({ title: activeTab.title, url: activeTab.url, folder: "" });
			else s.bookmarks.splice(i, 1);
		});
	}

	const frameOf = () => (activeTab ? frames.current.get(activeTab.id) : null);
	const bookmarked = activeKind === "web" && state.bookmarks.some((b) => b.url === activeTab?.url);

	function toggleReaderMode() {
		if (readerMode !== null) { setReaderMode(null); return; }
		if (activeKind !== "web") return;
		const frame = frameOf();
		if (!frame) return;
		try {
			const text = frame.element?.contentDocument?.body?.innerText ?? "";
			setReaderMode(text || "");
		} catch {
			setReaderMode(""); // cross-origin or inaccessible
		}
	}

	// ----- find in page -----

	function countMatches(query) {
		const frame = frameOf();
		try {
			const text = frame.element.contentDocument.body.innerText.toLowerCase();
			const needle = query.toLowerCase();
			if (!needle) return 0;
			return text.split(needle).length - 1;
		} catch {
			return 0;
		}
	}

	function openFind() {
		setFind((f) => ({ ...f, open: true }));
		setTimeout(() => document.getElementById("find-input")?.focus(), 0);
	}

	function runFind(query, backwards) {
		const frame = frameOf();
		if (!frame || !query) {
			setFind((f) => ({ ...f, count: 0, index: 0 }));
			return;
		}
		try {
			frame.element.contentWindow.find(query, false, backwards, true);
		} catch {}
		const count = countMatches(query);
		setFind((f) => {
			const step = backwards ? -1 : 1;
			const index = count === 0 ? 0 : ((f.index - 1 + step + count) % count) + 1;
			return { ...f, query, count, index: query !== f.query ? (count ? 1 : 0) : index };
		});
	}

	function closeFind() {
		setFind({ open: false, query: "", count: 0, index: 0 });
		frameOf()?.element?.contentWindow?.getSelection?.()?.removeAllRanges?.();
	}

	// ----- keyboard shortcuts (the user can change these in Settings) -----

	useEffect(() => {
		function onKey(event) {
			if (event.key === "Escape") {
				if (accountOpen) setAccountOpen(false);
				else if (find.open) closeFind();
				setMenu(null);
				return;
			}
			if ((event.ctrlKey || event.metaKey) && !event.altKey && activeKind === "web") {
				if (event.key === "=" || event.key === "+") {
					event.preventDefault();
					stepZoom(1);
					return;
				}
				if (event.key === "-" || event.key === "_") {
					event.preventDefault();
					stepZoom(-1);
					return;
				}
				if (event.key === "0") {
					event.preventDefault();
					setHostZoom(activeHost, 1);
					return;
				}
			}
			const action = actionFor(comboFrom(event), stateRef.current.settings.shortcuts);
			if (!action) return;
			event.preventDefault();
			switch (action) {
				case "newTab":
					dispatch({ type: "open" });
					break;
				case "newIncognito":
					dispatch({ type: "open", incognito: true });
					break;
				case "reopenClosed":
					reopenClosed();
					break;
				case "closeTab":
					if (activeTab) closeTab(activeTab);
					break;
				case "nextTab": {
					const i = tabs.tabs.findIndex((t) => t.id === tabs.activeId);
					dispatch({ type: "activate", id: tabs.tabs[(i + 1) % tabs.tabs.length].id });
					break;
				}
				case "focusAddress":
					addressRef.current?.focus();
					addressRef.current?.select();
					break;
				case "tabSearch":
					openTabSearch();
					break;
				case "find":
					if (activeKind === "web") openFind();
					break;
				case "reload":
					if (activeKind === "web") frameOf()?.reload();
					break;
				case "back":
					if (activeKind === "web") frameOf()?.back();
					break;
				case "forward":
					if (activeKind === "web") frameOf()?.forward();
					break;
				case "history":
					openInternal("history");
					break;
				case "settings":
					openInternal("settings");
					break;
				case "bookmark":
					toggleBookmark();
					break;
				default:
					break;
			}
		}
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	});

	// ----- tab groups and the tab menu -----

	function groupsInUse() {
		const seen = new Map();
		for (const t of tabs.tabs) if (t.group) seen.set(t.group.name, t.group);
		return [...seen.values()];
	}

	function newGroupFor(tabId) {
		const name = prompt("Name for the new group");
		if (!name || !name.trim()) return;
		const color = GROUP_COLORS[groupsInUse().length % GROUP_COLORS.length];
		dispatch({ type: "group", id: tabId, group: { name: name.trim(), color } });
	}

	function tabMenuItems(tab) {
		const items = [
			{ label: tab.pinned ? "Unpin" : "Pin", run: () => dispatch({ type: "pin", id: tab.id }) },
			{ label: "Duplicate", disabled: !tab.url, run: () => dispatch({ type: "open", url: tab.url }) },
			{ label: "Reload", disabled: pageKindOf(tab) !== "web", run: () => frames.current.get(tab.id)?.reload() },
			{
				label: splitTabId === tab.id ? "Close split view" : "Open in split view",
				disabled: tab.id === tabs.activeId && splitTabId !== tab.id,
				run: () => setSplitTabId(splitTabId === tab.id ? null : tab.id),
			},
			{
				label: pipTabId === tab.id ? "Close Picture-in-Picture" : "Picture-in-Picture",
				run: () => togglePip(tab.id),
			},
			"-",
			{ label: "Add to new group…", run: () => newGroupFor(tab.id) },
		];
		for (const g of groupsInUse()) {
			if (tab.group?.name === g.name) continue;
			items.push({ label: "Add to group: " + g.name, run: () => dispatch({ type: "group", id: tab.id, group: g }) });
		}
		if (tab.group) items.push({ label: "Remove from group", run: () => dispatch({ type: "group", id: tab.id, group: null }) });
		items.push(
			"-",
			{ label: "Close", run: () => closeTab(tab) },
			{
				label: "Close other tabs",
				disabled: tabs.tabs.filter((t) => t.id !== tab.id && !t.pinned).length === 0,
				run: () => tabs.tabs.filter((t) => t.id !== tab.id && !t.pinned).forEach(closeTab),
			}
		);
		return items;
	}

	function pageKindOf(tab) {
		if (!tab.url) return "newtab";
		return tab.url.startsWith("mathlab://") ? "internal" : "web";
	}

	const avatarLabel = account ? account.charAt(0).toUpperCase() : "";

	// Nobody sees the browser until they are signed in and approved.
	async function recheck() {
		try {
			const me = await api("GET", "/api/me");
			adoptAccount(me.email, me.isAdmin, me.status, me.mustChangePassword === true, me.mustChangeUsername === true, me.needsMigration === true);
		} catch {
			setAuth("out");
		}
	}
	if (auth === "checking") return <div className="gate-screen"><div className="gate-msg">Loading MathLab…</div></div>;
	if (auth === "changepw") return <ForcePasswordChange onDone={recheck} onSignOut={signOut} />;
	if (auth === "migrate") {
		return (
			<LegacyMigrationModal
				account={account}
				mustChangeUsername={mustChangeUsername}
				onMigrated={(d) => adoptAccount(d.username ?? d.email, d.isAdmin, d.status, false, false, false)}
				onSignOut={signOut}
			/>
		);
	}
	if (auth === "changeusername") return <ForceUsernameChange currentUsername={account} onDone={recheck} onSignOut={signOut} />;
	if (auth === "pending") return <Pending email={account} onRecheck={recheck} onSignOut={signOut} />;
	if (updateReady) return <UpdatingScreen />;
	// Maintenance: blocks everyone (even before Sign-In) except admins.
	if (site?.maintenance && !isAdmin && !adminMaintenanceBypass) {
		return (
			<Maintenance
				site={site}
				onRecheck={() => window.location.reload()}
				onAdminSignIn={() => setAdminMaintenanceBypass(true)}
			/>
		);
	}
	if (!account) {
		return (
			<SignInScreen
				onSignedIn={(email, admin, status, mustChange, mustChangeUsernameFlag, needsMigration) =>
					adoptAccount(email, admin, status, mustChange, mustChangeUsernameFlag, needsMigration)
				}
			/>
		);
	}
	if (auth === "ok" && onDesktopPath) {
		return (
			<>
				<OSRoot account={account} isAdmin={isAdmin} onExit={signOut} />
				{panicActive && <PanicClassroomOverlay mode={panicScreenMode} onRestore={() => setPanicActive(false)} />}
			</>
		);
	}

	return (
		<>
		{panicActive && <PanicClassroomOverlay mode={panicScreenMode} onRestore={() => setPanicActive(false)} />}
		<div
			id="browser"
			className={
				(activeTab?.incognito ? "incognito-mode" : "") +
				(state.settings.compactTabs ? " compact-tabs" : "") +
				(new URLSearchParams(window.location.search).get("minimal") === "1" ? " is-minimal" : "")
			}
			onClick={() => { setMenu(null); setSiteOpen(false); setWsOpen(false); }}
		>
			<MaintenanceBanner scheduledMaintenance={site?.scheduledMaintenance} />
			{new URLSearchParams(window.location.search).get("minimal") === "1" && (
				<style>{`.is-minimal #tabstrip, .is-minimal #toolbar, .is-minimal .bookmarks-bar, .is-minimal #bookmarks-bar { display: none !important; }`}</style>
			)}
			<div id="tabstrip">
				<div className="workspace-picker" onClick={(e) => e.stopPropagation()}>
					<button
						type="button"
						className={"workspace-pill" + (wsOpen ? " open" : "")}
						title={`Workspace: ${activeWorkspace.name}`}
						onClick={() => setWsOpen((v) => !v)}
					>
						<span className="workspace-dot" />
						<span className="workspace-pill-name">{activeWorkspace.name}</span>
						<span className="workspace-caret" aria-hidden="true">▾</span>
					</button>
					{wsOpen && (
						<div className="workspace-menu" role="menu" aria-label="Browser workspaces">
							<div className="workspace-menu-title">Workspaces</div>
							{workspaces.map((ws) => (
								<button
									key={ws.id}
									type="button"
									className={"workspace-item" + (ws.id === activeWorkspace.id ? " active" : "")}
									onClick={() => switchWorkspace(ws.id)}
								>
									<span className="workspace-item-name">{ws.name}</span>
									<span className="workspace-item-count">
										{ws.id === activeWorkspace.id ? tabs.tabs.length : (ws.tabs?.length || 0)}
									</span>
								</button>
							))}
							<form className="workspace-create" onSubmit={createWorkspace}>
								<input
									type="text"
									placeholder="New workspace…"
									value={newWsName}
									onChange={(e) => setNewWsName(e.target.value)}
									maxLength={24}
								/>
								<button type="submit" className="button">Add</button>
							</form>
						</div>
					)}
				</div>
				<div id="tabs" role="tablist">
					{tabs.tabs.map((tab, index) => {
						const prev = tabs.tabs[index - 1];
						const startsGroup = tab.group && (!prev?.group || prev.group.name !== tab.group.name);
						return (
							<span key={tab.id} className="tab-slot">
								{startsGroup && (
									<span className="group-chip" style={{ background: tab.group.color }} title="Tab group">
										{tab.group.name}
									</span>
								)}
								<div
									className={
										"tab" +
										(tab.id === tabs.activeId ? " active" : "") +
										(tab.pinned ? " pinned" : "") +
										(tab.incognito ? " incognito" : "") +
										(tab.group ? " grouped" : "") +
										(tab.hibernated ? " hibernated" : "")
									}
									title={tab.hibernated ? `${tab.title || tab.url} (Sleeping to save memory)` : undefined}
									style={tab.group ? { "--group": tab.group.color } : undefined}
									role="tab"
										draggable
										onDragStart={(e) => {
											dragId.current = tab.id;
											e.dataTransfer.effectAllowed = "move";
											e.dataTransfer.setData("text/plain", String(tab.id));
										}}
										onDragOver={(e) => {
											if (dragId.current !== null) e.preventDefault();
										}}
										onDrop={(e) => {
											e.preventDefault();
											if (dragId.current !== null && dragId.current !== tab.id) dispatch({ type: "move", id: dragId.current, before: tab.id });
											dragId.current = null;
										}}
										onDragEnd={() => {
											dragId.current = null;
										}}
									onMouseEnter={(e) => {
											const r = e.currentTarget.getBoundingClientRect();
											setHover({ left: Math.min(r.left, window.innerWidth - 300), top: r.bottom + 6, title: tab.title || "New tab", url: tab.url });
										}}
										onMouseLeave={() => setHover(null)}
									onClick={() => dispatch({ type: "activate", id: tab.id })}
									onContextMenu={(e) => {
										e.preventDefault();
										setMenu({ x: e.clientX, y: e.clientY, items: tabMenuItems(tab) });
									}}
									onMouseDown={(e) => {
										if (e.button === 1 && !tab.pinned) {
											e.preventDefault();
											closeTab(tab);
										}
									}}
								>
									<TabFavicon tab={tab} />
									{!tab.pinned && <span className="title">{tab.title}</span>}
									{!tab.pinned && (
										<button
											className="close"
											title="Close tab (Ctrl+W)"
											onClick={(e) => {
												e.stopPropagation();
												closeTab(tab);
											}}
										>
											<Icon name="close" size={14} />
										</button>
									)}
								</div>
							</span>
						);
					})}
				</div>
				<button className="icon-btn" title="Search tabs (Ctrl+Shift+A)" onClick={openTabSearch}>
						▾
					</button>
					<button id="new-tab" className="icon-btn" title="New tab (Ctrl+T)" onClick={() => dispatch({ type: "open" })}>
					<Icon name="add" />
				</button>
			</div>

			{hover && (
				<div className="tab-hover-card" style={{ left: hover.left, top: hover.top }}>
					<strong>{hover.title}</strong>
					<small>{hover.url || "Start page"}</small>
				</div>
			)}
			<div id="toolbar">
				<button id="back" className="icon-btn" title="Back" disabled={activeKind !== "web"} onClick={() => frameOf()?.back()}>
					<Icon name="back" />
				</button>
				<button id="forward" className="icon-btn" title="Forward" disabled={activeKind !== "web"} onClick={() => frameOf()?.forward()}>
					<Icon name="forward" />
				</button>
				<button id="reload" className="icon-btn" title="Reload (Ctrl+R)" disabled={activeKind !== "web"} onClick={() => frameOf()?.reload()}>
					<Icon name="reload" />
				</button>
				<button
					id="home"
					className="icon-btn"
					title="Home"
					hidden={!state.settings.showHomeButton}
					onClick={() => {
						if (!activeTab) return;
						const homepage = stateRef.current.settings.homepage.trim();
						if (homepage) go(activeTab.id, homepage);
						else dispatch({ type: "navigate", id: activeTab.id, url: "" });
					}}
				>
					<Icon name="home" />
				</button>

				<div id="omnibox-wrap">
					<form
						id="omnibox-form"
						autoComplete="off"
						onSubmit={(e) => {
							e.preventDefault();
							if (activeTab) go(activeTab.id, address);
							addressRef.current?.blur();
						}}
					>
						<div id="omnibox">
							<button id="site-icon" type="button" title="Site information" onClick={(e) => { e.stopPropagation(); setSiteOpen((o) => !o); }}>
								<Icon name={activeKind === "web" && activeTab?.url?.startsWith("https://") ? "lock" : "info"} size={15} />
							</button>
							<input
								id="address"
								ref={addressRef}
								type="text"
								placeholder="Search or type a URL"
								spellCheck={false}
								value={address}
								onChange={(e) => {
									setAddress(e.target.value);
									setSuggestIndex(-1);
								}}
								onFocus={(e) => {
									e.target.select();
									setAddrFocused(true);
								}}
								onBlur={() => {
									setAddrFocused(false);
									setSuggestIndex(-1);
								}}
								onKeyDown={(e) => {
									if (e.key === "ArrowDown" || e.key === "ArrowUp") {
										if (suggestions.length === 0) return;
										e.preventDefault();
										const step = e.key === "ArrowDown" ? 1 : -1;
										setSuggestIndex((i) => (i + step + suggestions.length) % suggestions.length);
										return;
									}
									if (e.key === "Enter" && suggestIndex >= 0 && suggestions[suggestIndex] && activeTab) {
										e.preventDefault();
										go(activeTab.id, suggestions[suggestIndex].url);
										e.target.blur();
										return;
									}
									if (e.key === "Escape") {
										setAddress(activeTab?.url ?? "");
										e.target.blur();
									}
								}}
							/>
							{activeTab?.incognito && <span id="incognito-chip" className="chip">Incognito</span>}
							{adBlockEnabled && (
								<span
									id="adblock-badge"
									className="chip adblock-chip"
									title={adBlockCount > 0 ? `Ad & tracker blocker active (${adBlockCount} blocked)` : "Ad & tracker blocker active"}
								>
									<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
										<path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z" />
									</svg>
									{adBlockCount > 0 && <span>{adBlockCount}</span>}
								</span>
							)}
							<button
								id="force-dark-btn"
								type="button"
								className={"icon-btn" + (state.settings.forceDark ? " on" : "")}
								title={state.settings.forceDark ? "Force Dark Mode: On" : "Force Dark Mode: Off"}
								onClick={() => change((draft) => { draft.settings.forceDark = !draft.settings.forceDark; })}
							>
								<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
									<path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z" />
								</svg>
							</button>
							{activeKind === "web" && currentZoom !== 1 && (
								<button
									id="zoom-chip"
									type="button"
									className="chip"
									title="Reset zoom (Ctrl+0)"
									onClick={() => setHostZoom(activeHost, 1)}
								>
									{Math.round(currentZoom * 100)}%
								</button>
							)}
							<button id="star" type="button" className={"icon-btn" + (bookmarked ? " on" : "")} title="Bookmark (Ctrl+D)" disabled={activeKind !== "web"} onClick={toggleBookmark}>
								<Icon name={bookmarked ? "starFilled" : "starOutline"} size={18} />
							</button>
							<button id="reader-btn" type="button" className={"icon-btn" + (readerMode !== null ? " on" : "")} title="Reader mode" disabled={activeKind !== "web"} onClick={(e) => { e.preventDefault(); toggleReaderMode(); }}>
								<Icon name="reader" size={18} />
							</button>
							{activeKind === "web" && activeTab?.url && (
								<button
									id="share-url-btn"
									type="button"
									className="icon-btn"
									title="Copy page URL"
									onClick={() => {
										navigator.clipboard?.writeText(activeTab.url).catch(() => {});
									}}
								>
									<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
										<path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/>
									</svg>
								</button>
							)}
						</div>
					</form>

					{siteOpen && activeKind === "web" && activeTab && (() => {
						const host = hostOf(activeTab.url);
						const exts = Object.values(state.installed).filter((x) => x.enabled && hostMatches(host, x.matches));
						return (
							<div id="site-panel" onClick={(e) => e.stopPropagation()}>
								<strong>{host}</strong>
								<p className="muted">Pages load through MathLab’s proxy, which fetches the site for you.</p>
								<p className="muted">The address uses {activeTab.url.startsWith("https://") ? "HTTPS (encrypted)" : "HTTP (not encrypted)"}.</p>
								<div className="site-panel-section">Extensions running here</div>
								{exts.length === 0 && <p className="muted">None.</p>}
								{exts.map((x) => (
									<div key={x.id} className="site-panel-row">
										<span>{x.name}</span>
										<small className="muted">{x.permissions.join(", ") || "no permissions"}</small>
									</div>
								))}
								<div className="row-actions">
									<button type="button" className="button" onClick={() => { window.open(activeTab.url, "_blank", "noopener,noreferrer"); setSiteOpen(false); }}>Open Direct</button>
									<button type="button" className="button" onClick={() => { setSiteOpen(false); openInternal("extensions"); }}>Manage extensions</button>
									<button type="button" className="button" onClick={() => { change((draft) => { draft.history = draft.history.filter((h) => hostOf(h.url) !== host); }); setSiteOpen(false); }}>Remove from history</button>
								</div>
							</div>
						);
					})()}
					{addrFocused && suggestions.length > 0 && (
						<div id="suggest" role="listbox">
							{suggestions.map((s, i) => (
								<button
									type="button"
									key={s.url}
									className={"suggest-row" + (i === suggestIndex ? " active" : "")}
									onMouseDown={(e) => {
										e.preventDefault();
										if (activeTab) go(activeTab.id, s.url);
										addressRef.current?.blur();
									}}
								>
									<span className="suggest-kind">
										<Icon name={s.bookmark ? "starOutline" : "history"} size={16} />
									</span>
									<span className="suggest-title">{s.title}</span>
									<span className="suggest-url">{s.url}</span>
								</button>
							))}
						</div>
					)}
				</div>

				<button className="icon-btn chat-btn" title={chatUnread ? `Chat (${chatUnread} new)` : "Chat"} onClick={() => openInternal("chat")}>
					<Icon name="chat" />
					{chatUnread > 0 && <span className="dm-badge">{chatUnread > 9 ? "9+" : chatUnread}</span>}
				</button>
				<button
					id="split-view-btn"
					type="button"
					className={"icon-btn" + (splitTab ? " on" : "")}
					title={splitTab ? "Close split view" : "Split view"}
					onClick={toggleSplitView}
				>
					<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
						<path d="M3 5v14a2 2 0 0 0 2 2h6V3H5a2 2 0 0 0-2 2zm10-2v18h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-6z" />
					</svg>
				</button>
				<button
					id="pip-btn"
					type="button"
					className={"icon-btn" + (pipTab ? " on" : "")}
					title={pipTab ? "Close Picture-in-Picture" : "Picture-in-Picture"}
					onClick={() => togglePip(tabs.activeId)}
				>
					<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
						<path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14z" />
					</svg>
				</button>
				<button
					id="annotate-btn"
					type="button"
					className="icon-btn"
					title="Annotate / Capture"
					onClick={openAnnotator}
				>
					<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
						<path d="M4 5h4l2-2h4l2 2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm8 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z" />
					</svg>
				</button>
				<button
					id="side-panel-btn"
					type="button"
					className={"icon-btn" + (sidePanelOpen ? " on" : "")}
					title="Show side panel"
					onClick={() => setSidePanelOpen((v) => !v)}
				>
					<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
						<path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 16H5V5h9v14zm5 0h-3V5h3v14z" />
					</svg>
				</button>
				<button className="icon-btn" title="Downloads" onClick={() => openInternal("downloads")}>
					<Icon name="download" />
				</button>
				<button className="icon-btn" title="Extensions" onClick={() => openInternal("extensions")}>
					<Icon name="extension" />
				</button>
				<button
					id="incognito-btn"
					type="button"
					className={"icon-btn" + (activeTab?.incognito ? " on" : "")}
					title="New Incognito Tab"
					onClick={() => dispatch({ type: "open", url: "", incognito: true })}
				>
					<Icon name="incognito" size={18} />
				</button>
				<button id="avatar" className={"avatar" + (account ? " signed-in" : "")} title={account ?? "Not signed in"} onClick={() => setAccountOpen(true)}>
					{account ? avatarLabel : <Icon name="person" size={18} />}
				</button>
				<button
					id="chrome-menu-btn"
					type="button"
					className="icon-btn"
					title="Customize and control Chrome"
					onClick={(e) => {
						e.stopPropagation();
						const r = e.currentTarget.getBoundingClientRect();
						setMenu({
							x: Math.max(8, r.right - 220),
							y: r.bottom + 6,
							items: [
								{ label: "New tab", shortcut: "Ctrl+T", run: () => dispatch({ type: "open" }) },
								{ label: "New Incognito tab", run: () => dispatch({ type: "open", url: "", incognito: true }) },
								"sep",
								{ label: "Bookmarks", run: () => openInternal("bookmarks") },
								{ label: "History", shortcut: "Ctrl+H", run: () => openInternal("history") },
								{ label: "Downloads", run: () => openInternal("downloads") },
								{ label: "Extensions", run: () => openInternal("extensions") },
								{ label: sidePanelOpen ? "Hide side panel" : "Show side panel", run: () => setSidePanelOpen((v) => !v) },
								"sep",
								{ label: state.settings.forceDark ? "Force Dark Mode: On" : "Force Dark Mode: Off", run: () => change((d) => { d.settings.forceDark = !d.settings.forceDark; }) },
								{ label: state.settings.compactTabs ? "Compact Tabs: On" : "Compact Tabs: Off", run: () => change((d) => { d.settings.compactTabs = !d.settings.compactTabs; }) },
								"sep",
								{ label: "Settings", shortcut: "Ctrl+,", run: () => openInternal("settings") },
							],
						});
					}}
				>
					<Icon name="more" size={18} />
				</button>
			</div>

			{status && <div id="announce">{status}</div>}

			<BookmarkBar
				bookmarks={state.bookmarks}
				showBookmarks={state.settings.showBookmarksBar}
				onOpen={(url) => activeTab && go(activeTab.id, url)}
				chatUnread={chatUnread}
				chatActive={activeInternal === "chat"}
				onChat={() => openInternal("chat")}
			/>

			<div id="browser-body">
			<main id="views" className={splitTab ? "split-active" : ""}>
				{activeTab && blockedHostOf(activeTab.url) && (
					<BlockedPage
						host={blockedHostOf(activeTab.url)}
						onStartPage={() => dispatch({ type: "navigate", id: activeTab.id, url: "", title: "New tab" })}
					/>
				)}
				<div id="findbar" hidden={!find.open}>
					<input
						id="find-input"
						type="text"
						placeholder="Find in page"
						spellCheck={false}
						value={find.query}
						onChange={(e) => runFind(e.target.value, false)}
						onKeyDown={(e) => {
							if (e.key === "Enter") runFind(find.query, e.shiftKey);
							if (e.key === "Escape") closeFind();
						}}
					/>
					<span className="find-count">{find.query ? (find.count ? `${find.index} of ${find.count}` : "No matches") : ""}</span>
					<button className="icon-btn" title="Previous (Shift+Enter)" onClick={() => runFind(find.query, true)}>
						<Icon name="back" size={16} />
					</button>
					<button className="icon-btn" title="Next (Enter)" onClick={() => runFind(find.query, false)}>
						<Icon name="forward" size={16} />
					</button>
					<button className="icon-btn" title="Close (Esc)" onClick={closeFind}>
						<Icon name="close" size={14} />
					</button>
				</div>

				{tabs.tabs.map((tab) => {
					const isPip = pipTab?.id === tab.id;
					const isSplitPane = splitTab?.id === tab.id;
					const isPrimary = tab.id === tabs.activeId && !isPip;
					const paneActive = isPrimary || isSplitPane || isPip;
					const paneClass =
						"tab-pane" +
						(isPrimary ? " active primary" : "") +
						(isSplitPane ? " active split-pane" : "") +
						(isPip ? " active pip-pane" : "");

					return (
						<div
							key={tab.id}
							className={paneClass}
							style={isPip && pipPos ? { left: pipPos.left, top: pipPos.top, right: "auto", bottom: "auto" } : undefined}
						>
							{isSplitPane && (
								<div className="split-pane-header">
									<span className="split-pane-title" title={tab.url || tab.title}>{tab.title || tab.url || NEW_TAB}</span>
									<button
										type="button"
										className="split-focus-btn"
										title="Focus this tab"
										onClick={() => {
											const prevActive = tabs.activeId;
											dispatch({ type: "activate", id: tab.id });
											if (prevActive && prevActive !== tab.id) setSplitTabId(prevActive);
											else setSplitTabId(null);
										}}
									>
										Focus
									</button>
									<button
										type="button"
										className="split-close-btn"
										title="Close split view"
										onClick={() => setSplitTabId(null)}
									>
										×
									</button>
								</div>
							)}
							{isPip && (
								<div className="pip-header" onPointerDown={startPipDrag}>
									<span className="pip-title" title={tab.url || tab.title}>{tab.title || tab.url || NEW_TAB}</span>
									<div className="pip-actions">
										<button
											type="button"
											className="pip-action-btn"
											title="Expand to tab"
											onClick={() => {
												dispatch({ type: "activate", id: tab.id });
												setPipTabId(null);
												setPipPos(null);
											}}
										>
											⤢
										</button>
										<button
											type="button"
											className="pip-action-btn"
											title="Close Picture-in-Picture"
											onClick={() => {
												setPipTabId(null);
												setPipPos(null);
											}}
										>
											×
										</button>
									</div>
								</div>
							)}
							<div className="tab-pane-body">
								<TabPage
									tab={tab}
									active={paneActive}
									controller={controller}
									state={state}
									customPages={customPages}
									onFrame={(frame) => {
										if (frame) frames.current.set(tab.id, frame);
										else frames.current.delete(tab.id);
									}}
									onLoaded={onLoaded}
									onLoadFailed={() => dispatch({ type: "loadError", id: tab.id })}
									onDownload={recordDownload}
									onNavigate={(url) => go(tab.id, url)}
									onOpenInternal={openInternal}
									shortcuts={shortcutsFor(state)}
									recent={recentFor(state)}
									change={change}
									onReplaceState={replaceState}
									onResetTabs={() => dispatch({ type: "reset" })}
									account={account}
									isAdmin={isAdmin}
									onSignIn={() => setAccountOpen(true)}
									onSignOut={signOut}
									onDeleteAccount={deleteAccount}
									onOpenAdmin={() => openInternal("admin")}
									onOpenHistoryUrl={(url) => go(tab.id, url)}
									onWake={() => dispatch({ type: "wake", id: tab.id })}
									forceDark={!!state.settings.forceDark}
									newTabStyle={state.settings.newTabStyle || "opium"}
									bookmarks={state.bookmarks}
								/>
							</div>
						</div>
					);
				})}

				{readerMode !== null && (
					<div className="reader-panel">
						<div className="reader-panel-header">
							<h2>Reader View</h2>
							<button className="icon-btn" title="Close reader view" onClick={() => setReaderMode(null)}>
								<Icon name="close" size={18} />
							</button>
						</div>
						{readerMode ? (
							<div className="reader-content">{readerMode}</div>
						) : (
							<div className="reader-unavailable">
								<p>Reader mode is not available for this page.</p>
								<p>The page may be cross-origin or its content cannot be accessed from this frame.</p>
							</div>
						)}
					</div>
				)}
			</main>

			{sidePanelOpen && (
				<aside id="side-panel" aria-label="Chrome Side Panel">
					<div className="side-panel-header">
						<div className="side-panel-tabs" role="tablist">
							{[
								{ id: "bookmarks", label: "Bookmarks" },
								{ id: "history", label: "History" },
								{ id: "downloads", label: "Downloads" },
							].map((item) => (
								<button
									key={item.id}
									type="button"
									role="tab"
									aria-selected={sidePanelTab === item.id}
									className={"side-panel-tab" + (sidePanelTab === item.id ? " active" : "")}
									onClick={() => setSidePanelTab(item.id)}
								>
									{item.label}
								</button>
							))}
						</div>
						<button type="button" className="icon-btn" title="Close side panel" onClick={() => setSidePanelOpen(false)}>
							<Icon name="close" size={16} />
						</button>
					</div>
					<div className="side-panel-body">
						{sidePanelTab === "bookmarks" && (
							state.bookmarks.length === 0 ? (
								<div className="side-panel-empty">No bookmarks yet. Click the star in the address bar to save a page.</div>
							) : (
								<div className="side-panel-list">
									{state.bookmarks.map((b, idx) => (
										<button
											key={`${b.url}-${idx}`}
											type="button"
											className="side-panel-item"
											onClick={() => activeTab && go(activeTab.id, b.url)}
										>
											<Icon name="starFilled" size={14} />
											<span className="side-panel-item-text">
												<strong>{b.title || hostOf(b.url) || b.url}</strong>
												<small>{b.url}</small>
											</span>
										</button>
									))}
								</div>
							)
						)}
						{sidePanelTab === "history" && (
							state.history.length === 0 ? (
								<div className="side-panel-empty">No browsing history yet.</div>
							) : (
								<div className="side-panel-list">
									{state.history.slice(0, 60).map((h, idx) => (
										<button
											key={`${h.url}-${idx}`}
											type="button"
											className="side-panel-item"
											onClick={() => activeTab && go(activeTab.id, h.url)}
										>
											<Icon name="history" size={14} />
											<span className="side-panel-item-text">
												<strong>{h.title || hostOf(h.url) || h.url}</strong>
												<small>{h.url}</small>
											</span>
										</button>
									))}
								</div>
							)
						)}
						{sidePanelTab === "downloads" && (
							downloadsList.length === 0 ? (
								<div className="side-panel-empty">No recent downloads.</div>
							) : (
								<div className="side-panel-list">
									{downloadsList.map((d, idx) => (
										<button
											key={`${d.id || d.url}-${idx}`}
											type="button"
											className="side-panel-item"
											onClick={() => activeTab && d.url && go(activeTab.id, d.url)}
										>
											<Icon name="download" size={14} />
											<span className="side-panel-item-text">
												<strong>{d.name || "Download"}</strong>
												<small>{d.url || ""}</small>
											</span>
										</button>
									))}
								</div>
							)
						)}
					</div>
				</aside>
			)}
			</div>

			{menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}

			<HolidayPopup account={account} />

			<Account
				open={accountOpen}
				account={account}
				isAdmin={isAdmin}
				onClose={() => setAccountOpen(false)}
				onSignedIn={(email, admin) => {
					setAccountOpen(false);
					adoptAccount(email, admin);
				}}
				onSignedOut={signOut}
				onOpenAdmin={() => {
					setAccountOpen(false);
					openInternal("admin");
				}}
			/>

			<ScreenshotAnnotator
				open={annotator.open}
				capture={annotator.capture}
				onClose={() => setAnnotator({ open: false, capture: null })}
			/>
		</div>
		</>
	);
}

function TabFavicon({ tab }) {
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		setFailed(false);
	}, [tab.favicon]);
	return (
		<span className="favicon">
			{tab.loading ? (
				<span className="spinner" />
			) : tab.favicon && !failed ? (
				<img src={tab.favicon} alt="" width="16" height="16" onError={() => setFailed(true)} />
			) : (
				GLOBE
			)}
		</span>
	);
}

// A small menu at the mouse position. Clamped to viewport, closes on any click outside it.
function ContextMenu({ x, y, items, onClose }) {
	const ref = useRef(null);
	const [pos, setPos] = useState({ left: x, top: y });

	useLayoutEffect(() => {
		if (!ref.current) return;
		const rect = ref.current.getBoundingClientRect();
		setPos({
			left: Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)),
			top: Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)),
		});
	}, [x, y, items.length]);

	return (
		<div ref={ref} className="ctx-menu" style={{ left: pos.left, top: pos.top }} onClick={(e) => e.stopPropagation()}>
			{items.map((item, i) =>
				item === "-" ? (
					<hr key={i} />
				) : (
					<button
						key={i}
						disabled={item.disabled}
						onClick={() => {
							onClose();
							item.run();
						}}
					>
						{item.label}
					</button>
				)
			)}
		</div>
	);
}

// One page per tab. Web pages keep their iframe mounted so each tab keeps its place.
function TabPage({
	tab,
	active,
	controller,
	state,
	customPages,
	onFrame,
	onLoaded,
	onLoadFailed,
	onDownload,
	onNavigate,
	onOpenInternal,
	shortcuts,
	recent,
	change,
	onReplaceState,
	onResetTabs,
	account,
	isAdmin,
	onSignIn,
	onSignOut,
	onDeleteAccount,
	onOpenAdmin,
	onOpenHistoryUrl,
	onWake,
	forceDark,
	newTabStyle,
	bookmarks,
}) {
	const iframeRef = useRef(null);
	const frameCreatedRef = useRef(false);
	const [frame, setFrame] = useState(null);
	const lastUrl = useRef("");
	const lastNavSeq = useRef(-1);
	const [query, setQuery] = useState("");
	const isInternal = tab.url.startsWith("mathlab://");
	const page = isInternal ? tab.url.slice("mathlab://".length) : null;
	const isGamePage = Boolean(isInternal && page && page.startsWith("games/"));
	const gameId = isGamePage ? page.slice("games/".length) : null;
	const host = !isInternal && tab.url ? hostOf(tab.url) : "";
	const zoom = host ? (state.zoom[host] ?? 1) : 1;

	const [pageError, setPageError] = useState(null);

	// After a bypass code unblocks this site, load it.
	useEffect(() => {
		const onUnblock = () => {
			if (!frame || !tab.url || tab.url.startsWith("mathlab://") || blockedHostOf(tab.url)) return;
			lastUrl.current = tab.url;
			lastNavSeq.current = tab.navSeq;
			setPageError(null);
			frame.go(tab.url);
		};
		window.addEventListener("mathlab-unblocked", onUnblock);
		return () => window.removeEventListener("mathlab-unblocked", onUnblock);
	}, [frame, tab.url, tab.navSeq]);

	// Create the Scramjet frame once the proxy is ready, and clean up on unmount.
	useEffect(() => {
		if (!controller || !iframeRef.current) return;
		if (!frameCreatedRef.current) {
			frameCreatedRef.current = true;
			const created = controller.createFrame(iframeRef.current);
			onFrame(created);
			setFrame(created);
		}
		return () => {
			onFrame(null);
		};
	}, [controller]);

	// Load the tab's web address whenever it changes or navSeq bumps.
	useEffect(() => {
		if (tab.hibernated) {
			lastUrl.current = "";
			try {
				if (iframeRef.current && iframeRef.current.src !== "about:blank") {
					iframeRef.current.src = "about:blank";
				}
			} catch {}
			return;
		}
		if (!frame || !tab.url || isInternal || blockedHostOf(tab.url)) return;
		if (lastUrl.current === tab.url && lastNavSeq.current === tab.navSeq) return;
		lastUrl.current = tab.url;
		lastNavSeq.current = tab.navSeq;
		setPageError(null);
		navigateFrame(frame, tab.url, { adBlock: state.settings.adBlock !== false });
	}, [frame, tab.url, tab.navSeq, tab.hibernated, isInternal, state.settings.adBlock]);

	// Apply or remove Force Dark Mode immediately when toggled.
	useEffect(() => {
		try {
			const doc = iframeRef.current?.contentDocument;
			if (!doc) return;
			const existing = doc.getElementById("ml-force-dark");
			if (!forceDark) {
				if (existing) existing.remove();
			} else if (!existing) {
				const style = doc.createElement("style");
				style.id = "ml-force-dark";
				style.textContent = "html { filter: invert(0.92) hue-rotate(180deg); background: #fff; } img, video, canvas, picture, svg { filter: invert(1) hue-rotate(180deg); }";
				(doc.head || doc.documentElement)?.appendChild(style);
			}
		} catch {}
	}, [forceDark]);

	// Apply per-host zoom whenever zoom changes.
	useEffect(() => {
		try {
			const doc = iframeRef.current?.contentDocument;
			if (doc?.documentElement) doc.documentElement.style.zoom = zoom === 1 ? "" : String(zoom);
		} catch {}
	}, [zoom]);

	function handleLoad() {
		if (!frame || isInternal) return;
		let href = "";
		try {
			href = iframeRef.current.contentWindow.location.href;
		} catch {
			return;
		}
		if (!href || href === "about:blank") return;
		const failure = pageErrorOf(iframeRef.current);
		if (failure) {
			setPageError(failure);
			onLoadFailed();
			return;
		}
		setPageError(null);
		let url;
		try {
			url = realUrl(href, frame);
		} catch {
			url = href;
		}
		lastUrl.current = url;
		let title = url;
		let favicon = "";
		try {
			const doc = iframeRef.current.contentDocument;
			title = doc.title || url;
			favicon = doc.querySelector('link[rel~="icon"]')?.href ?? "";
			const pageHost = hostOf(url);
			const pageZoom = pageHost ? (state.zoom[pageHost] ?? 1) : 1;
			if (doc.documentElement) doc.documentElement.style.zoom = pageZoom === 1 ? "" : String(pageZoom);
			const existingDark = doc.getElementById("ml-force-dark");
			if (forceDark && !existingDark) {
				const style = doc.createElement("style");
				style.id = "ml-force-dark";
				style.textContent = "html { filter: invert(0.92) hue-rotate(180deg); background: #fff; } img, video, canvas, picture, svg { filter: invert(1) hue-rotate(180deg); }";
				(doc.head || doc.documentElement)?.appendChild(style);
			} else if (!forceDark && existingDark) {
				existingDark.remove();
			}
		} catch {}
		onLoaded(tab.id, url, title, favicon);
		runExtensions({ iframe: iframeRef.current, url, state, onError: (msg) => console.error(msg) });
		// Inject a listener for <a download> clicks so they appear in the downloads list.
		try {
			const doc = iframeRef.current?.contentDocument;
			if (doc && doc.body && !doc.body.dataset.mlDl) {
				doc.body.dataset.mlDl = "1";
				doc.addEventListener("click", (e) => {
					const a = e.target.closest("a");
					if (!a || !a.hasAttribute("download")) return;
					const rawName = a.getAttribute("download");
					let realHref = a.href;
					try {
						realHref = realUrl(a.href, frame);
					} catch {}
					const name = rawName || realHref.split("/").pop().split("?")[0] || "file";
					onDownload({
						id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
						name,
						url: realHref,
						time: Date.now(),
					});
				}, true);
			}
		} catch {}
	}

	const showWeb = active && !!tab.url && !isInternal && !tab.hibernated;
	const showHibernated = active && !!tab.url && !isInternal && !!tab.hibernated;
	const showNewTab = active && !tab.url;
	const showInternal = active && isInternal;

	return (
		<>
			<iframe
				ref={iframeRef}
				title="Page"
				onLoad={handleLoad}
				allowFullScreen
				allow="fullscreen *; autoplay *; gamepad *; clipboard-read *; clipboard-write *; microphone *; camera *; display-capture *; accelerometer *; gyroscope *"
				className={showWeb ? "active" : ""}
			/>
			{showHibernated && (
				<div className="hibernated-view" onClick={onWake} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onWake(); }}>
					<div className="hibernated-card">
						<div className="hibernated-icon">
							<svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor" aria-hidden="true">
								<path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z" />
							</svg>
						</div>
						<h2>Tab sleeping to save memory</h2>
						<p>{tab.title || tab.url}</p>
						<button type="button" className="button primary" onClick={(e) => { e.stopPropagation(); onWake(); }}>
							Click to wake
						</button>
					</div>
				</div>
			)}
			{showWeb && pageError && (
				<PageErrorScreen
					detail={pageError}
					onRetry={() => {
						setPageError(null);
						frame?.go(tab.url);
					}}
				/>
			)}
			{showNewTab && (
				<OpiumLanding
					query={query}
					setQuery={setQuery}
					shortcuts={shortcuts}
					onNavigate={onNavigate}
					onOpenInternal={onOpenInternal}
					newTabStyle={newTabStyle}
					bookmarks={bookmarks}
				/>
			)}
			{showInternal && (
				<div className="internal active" style={isGamePage || page === "games" ? { padding: 0, display: "flex", flexDirection: "column", height: "100%" } : undefined}>
					{page !== "chat" && page !== "games" && !isGamePage && (
						<div className="internal-header">
							<h1>{customPages[page]?.title || INTERNAL[page]}</h1>
						</div>
					)}
					{page === "games" && <GamesHubPage onOpenGame={(url) => onNavigate(url)} />}
					{isGamePage && <StoreGameFrame gameId={gameId} onBack={() => onNavigate("mathlab://games")} />}
					{page === "settings" && (
						<Settings
							state={state}
							account={account}
							isAdmin={isAdmin}
							onChange={change}
							onReplaceState={onReplaceState}
							onResetTabs={onResetTabs}
							onSignIn={onSignIn}
							onSignOut={onSignOut}
							onDeleteAccount={onDeleteAccount}
							onOpenAdmin={onOpenAdmin}
						/>
					)}
					{page === "history" && <History state={state} onChange={change} onOpen={onOpenHistoryUrl} />}
					{page === "downloads" && <DownloadsPage />}
					{page === "bookmarks" && <BookmarkManager state={state} onChange={change} onOpen={(url) => onNavigate(url)} setStatus={() => {}} />}
					{page === "admin" && <Admin isAdmin={isAdmin} />}
					{customPages[page] && <CustomPage data={customPages[page]} onOpen={(url) => onNavigate(url)} controller={controller} />}
					{page === "extensions" && <Extensions state={state} account={account} change={change} onSignIn={onSignIn} />}
					{page === "chat" && <Suspense fallback={<div role="status">Loading chat…</div>}><ChatV2App windowId="browser-chat" /></Suspense>}
				</div>
			)}
		</>
	);
}

const OPIUM_QUICK_APPS = [
	{ title: "YouTube", url: "https://www.youtube.com", host: "youtube.com", brand: "youtube" },
	{ title: "TikTok", url: "https://www.tiktok.com", host: "tiktok.com", brand: "tiktok" },
	{ title: "Now.gg", url: "https://now.gg", host: "now.gg", brand: "nowgg" },
	{ title: "Kick", url: "https://kick.com", host: "kick.com", brand: "kick" },
	{ title: "Twitch", url: "https://www.twitch.tv", host: "twitch.tv", brand: "twitch" },
	{ title: "Snapchat", url: "https://web.snapchat.com", host: "snapchat.com", brand: "snapchat" },
	{ title: "Instagram", url: "https://www.instagram.com", host: "instagram.com", brand: "instagram" },
	{ title: "Discord", url: "https://discord.com/app", host: "discord.com", brand: "discord" },
	{ title: "Spotify", url: "https://open.spotify.com", host: "spotify.com", brand: "spotify" },
	{ title: "GitHub", url: "https://github.com", host: "github.com", brand: "github" },
	{ title: "Chat", internal: "chat", icon: "chat" },
	{ title: "Games", internal: "games", icon: "starFilled" },
];

const OPIUM_BRAND_SVGS = {
	youtube: (
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
			<path fill="#FF0000" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8z" />
			<path fill="#FFF" d="M9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
		</svg>
	),
	tiktok: (
		<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
			<path fill="#25F4EE" d="M16.6 5.8A4.8 4.8 0 0 1 14 2h-3.2v13.2a2.8 2.8 0 1 1-2-2.7V9.2a6 6 0 1 0 5.2 6V8.5a8 8 0 0 0 4.6 1.5V6.8a4.8 4.8 0 0 1-2-.9z" />
			<path fill="#FE2C55" d="M17.4 6.5a4.8 4.8 0 0 1-2.6-3.8h-1.2v13.2a2.8 2.8 0 1 1-2-2.7v-1a6 6 0 1 0 4.8 5.9V9.2a8 8 0 0 0 4.6 1.5V7.5a4.8 4.8 0 0 1-3.6-1z" />
			<path fill="#FFF" d="M16.6 6.2a4.8 4.8 0 0 1-2.6-3.8h-2.4v13.2a2.8 2.8 0 1 1-2-2.7V9.6a5.6 5.6 0 1 0 4.8 5.6V8.8a8 8 0 0 0 4.6 1.5V7.2a4.8 4.8 0 0 1-2.4-1z" />
		</svg>
	),
	nowgg: (
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
			<rect x="2" y="4" width="20" height="16" rx="4" fill="#FF3E7F" />
			<path fill="#FFF" d="M7.5 16V8h2.1l3.3 4.8V8h2.1v8h-2.1l-3.3-4.8V16H7.5z" />
		</svg>
	),
	kick: (
		<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
			<path fill="#53FC18" d="M4 3h5v6l5-6h6l-6 7.5L20 21h-6l-5-6.5V21H4V3z" />
		</svg>
	),
	twitch: (
		<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
			<path fill="#9146FF" d="M4.3 2 2 5.6v14.2h5.2V22h2.8l2.6-2.2h3.8L22 14.2V2H4.3zm15.5 11.2-3 3H12l-2.6 2.2v-2.2H5.8V4.2h14v9z" />
			<path fill="#FFF" d="M11 7.2h2v5h-2zm5 0h2v5h-2z" />
		</svg>
	),
	snapchat: (
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
			<rect x="2" y="2" width="20" height="20" rx="5" fill="#FFFC00" />
			<path fill="#FFF" stroke="#000" strokeWidth="1.2" d="M12 5.5c-2.5 0-4.2 1.8-4.2 4.3 0 .8.1 1.4.2 1.9-.4.2-.8.3-1.2.2-.3 0-.5.2-.5.4 0 .4.6.8 1.4 1.1.3.1.4.4.3.7-.3.8-1.2 1.6-2.3 1.9-.3.1-.4.4-.2.6.5.5 1.5.9 2.6 1 .2.4.5.9 1.1 1.1.6.2 1.3.1 2.8.1s2.2.1 2.8-.1c.6-.2.9-.7 1.1-1.1 1.1-.1 2.1-.5 2.6-1 .2-.2.1-.5-.2-.6-1.1-.3-2-1.1-2.3-1.9-.1-.3 0-.6.3-.7.8-.3 1.4-.7 1.4-1.1 0-.2-.2-.4-.5-.4-.4.1-.8 0-1.2-.2.1-.5.2-1.1.2-1.9 0-2.5-1.7-4.3-4.2-4.3z" />
		</svg>
	),
	instagram: (
		<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
			<defs>
				<linearGradient id="igGrad" x1="0" y1="1" x2="1" y2="0">
					<stop offset="0%" stopColor="#F58529" />
					<stop offset="50%" stopColor="#DD2A7B" />
					<stop offset="100%" stopColor="#8134AF" />
				</linearGradient>
			</defs>
			<rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igGrad)" />
			<circle cx="12" cy="12" r="4.2" fill="none" stroke="#FFF" strokeWidth="1.8" />
			<circle cx="17.2" cy="6.8" r="1.2" fill="#FFF" />
		</svg>
	),
	discord: (
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
			<path fill="#5865F2" d="M20.3 4.4A18.5 18.5 0 0 0 15.7 3l-.6 1.3a17 17 0 0 0-6.2 0L8.3 3A18.5 18.5 0 0 0 3.7 4.4C.8 8.8 0 13 .4 17.2a18.7 18.7 0 0 0 5.6 2.8l1.2-1.9a12 12 0 0 1-1.9-.9l.5-.4c3.8 1.8 8 1.8 11.8 0l.5.4a12 12 0 0 1-1.9.9l1.2 1.9a18.7 18.7 0 0 0 5.6-2.8c.5-4.8-.8-9-2.7-12.8zM8.7 14.5c-1.1 0-2-1-2-2.2s.9-2.2 2-2.2c1.1 0 2 1 2 2.2s-.9 2.2-2 2.2zm6.6 0c-1.1 0-2-1-2-2.2s.9-2.2 2-2.2c1.1 0 2 1 2 2.2s-.9 2.2-2 2.2z" />
		</svg>
	),
	spotify: (
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
			<circle cx="12" cy="12" r="10" fill="#1DB954" />
			<path fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" d="M7.2 9.4c3.3-1 7-.8 9.9.6M7.9 12.6c2.7-.8 5.7-.6 8.1.5M8.6 15.6c2.1-.6 4.4-.5 6.3.4" />
		</svg>
	),
	github: (
		<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
			<path fill="#F0F6FC" d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.2-3.4-1.2-.5-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.6.3-1.1.6-1.3-2.2-.2-4.6-1.1-4.6-4.9 0-1.1.4-2 1-2.7-.1-.2-.4-1.2.1-2.6 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c2-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.6 1 2.7 0 3.8-2.4 4.7-4.6 4.9.4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" />
		</svg>
	),
};

const OPIUM_STARS = Array.from({ length: 48 }, (_, i) => ({
	left: `${(i * 37 + 13) % 100}%`,
	top: `${(i * 23 + 7) % 85}%`,
	size: i % 5 === 0 ? 3 : i % 2 === 0 ? 2 : 1.5,
	dur: `${3 + (i % 4)}s`,
	delay: `${(i % 7) * 0.45}s`,
}));

const OPIUM_FLAKES = Array.from({ length: 24 }, (_, i) => ({
	left: `${(i * 41 + 5) % 100}%`,
	size: i % 3 === 0 ? 4 : 2.5,
	dur: `${7 + (i % 6)}s`,
	delay: `${(i % 8) * 0.9}s`,
}));

function OpiumAppTile({ app, onClick }) {
	const [failed, setFailed] = useState(false);
	const letter = (app.title || "?").charAt(0).toUpperCase();
	return (
		<button type="button" className="opium-app-tile" onClick={onClick} title={app.url || `mathlab://${app.internal}`}>
			<div className="opium-app-icon-box">
				{app.brand && OPIUM_BRAND_SVGS[app.brand] ? (
					OPIUM_BRAND_SVGS[app.brand]
				) : app.icon ? (
					<Icon name={app.icon} size={22} />
				) : !failed && app.host ? (
					<img
						src={`/api/favicon?host=${encodeURIComponent(app.host)}`}
						alt=""
						onError={() => setFailed(true)}
					/>
				) : (
					<span>{letter}</span>
				)}
			</div>
			<span className="opium-app-label">{app.title}</span>
		</button>
	);
}

function getBellScheduleStatus(now = new Date()) {
	const day = now.getDay();
	if (day === 0 || day === 6) {
		return { period: "Weekend", detail: "No school schedule today", next: "Monday 8:00 AM" };
	}
	const mins = now.getHours() * 60 + now.getMinutes();
	const periods = [
		{ start: 480, end: 530, name: "Period 1", detail: "8:00 AM – 8:50 AM" },
		{ start: 535, end: 585, name: "Period 2", detail: "8:55 AM – 9:45 AM" },
		{ start: 590, end: 640, name: "Period 3", detail: "9:50 AM – 10:40 AM" },
		{ start: 645, end: 695, name: "Period 4", detail: "10:45 AM – 11:35 AM" },
		{ start: 695, end: 730, name: "Lunch", detail: "11:35 AM – 12:10 PM" },
		{ start: 735, end: 785, name: "Period 5", detail: "12:15 PM – 1:05 PM" },
		{ start: 790, end: 840, name: "Period 6", detail: "1:10 PM – 2:00 PM" },
		{ start: 845, end: 895, name: "Period 7", detail: "2:05 PM – 2:55 PM" },
	];
	if (mins < 480) return { period: "Before School", detail: "First bell at 8:00 AM", next: "Period 1" };
	if (mins >= 895) return { period: "After School", detail: "Dismissal complete", next: "Tomorrow 8:00 AM" };
	for (let i = 0; i < periods.length; i++) {
		const p = periods[i];
		if (mins >= p.start && mins < p.end) {
			const left = p.end - mins;
			return {
				period: p.name,
				detail: `${p.detail} · ${left}m left`,
				next: periods[i + 1] ? periods[i + 1].name : "Dismissal",
			};
		}
		if (i + 1 < periods.length && mins >= p.end && mins < periods[i + 1].start) {
			return {
				period: "Passing Period",
				detail: `${periods[i + 1].start - mins}m until ${periods[i + 1].name}`,
				next: periods[i + 1].name,
			};
		}
	}
	return { period: "In Session", detail: "Regular Bell Schedule", next: "" };
}

function OpiumLanding({ query, setQuery, shortcuts, onNavigate, onOpenInternal, newTabStyle = "opium", bookmarks = [] }) {
	const [effectsOn, setEffectsOn] = useState(() => {
		try { return localStorage.getItem("mathlab-opium-effects") !== "0"; } catch { return true; }
	});
	const [pingMs, setPingMs] = useState(null);
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		if (newTabStyle !== "dashboard") return;
		const id = setInterval(() => setNow(new Date()), 30000);
		return () => clearInterval(id);
	}, [newTabStyle]);

	useEffect(() => {
		let alive = true;
		const measure = async () => {
			const t0 = performance.now();
			try {
				await fetch("/api/config", { cache: "no-store" });
				if (alive) setPingMs(Math.max(1, Math.round(performance.now() - t0)));
			} catch {}
		};
		measure();
		const id = setInterval(measure, 15000);
		return () => { alive = false; clearInterval(id); };
	}, []);

	const toggleEffects = () => {
		setEffectsOn((prev) => {
			const next = !prev;
			try { localStorage.setItem("mathlab-opium-effects", next ? "1" : "0"); } catch {}
			return next;
		});
	};

	const extraApps = (shortcuts || [])
		.slice(0, 6)
		.map((s) => ({ title: s.title || hostOf(s.url), url: s.url, host: hostOf(s.url) }));
	const tiles = extraApps.length > 0
		? [...OPIUM_QUICK_APPS.slice(0, 12 - Math.min(4, extraApps.length)), ...extraApps.slice(0, 4)]
		: OPIUM_QUICK_APPS;

	if (newTabStyle === "minimal") {
		const minimalShortcuts = tiles.slice(0, 8);
		return (
			<div className="chrome-ntp minimal-ntp active">
				<div className="chrome-ntp-center">
					<div className="chrome-ntp-logo" aria-label="MathLab">MathLab</div>
					<form
						className="chrome-ntp-search"
						autoComplete="off"
						onSubmit={(e) => {
							e.preventDefault();
							if (query.trim()) onNavigate(query);
						}}
					>
						<Icon name="search" size={18} />
						<input
							type="text"
							placeholder="Search Google or type a URL"
							spellCheck={false}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							aria-label="Search Google or type a URL"
						/>
						<button type="submit" className="chrome-ntp-go" aria-label="Go">
							<Icon name="forward" size={16} />
						</button>
					</form>
					<div className="chrome-ntp-shortcuts">
						{minimalShortcuts.map((app, i) => (
							<button
								key={`${app.title}-${i}`}
								type="button"
								className="chrome-ntp-tile"
								onClick={() => (app.internal ? onOpenInternal(app.internal) : onNavigate(app.url))}
							>
								<span className="chrome-ntp-circle">
									<OpiumBrandIcon brand={app.brand} />
									{!app.brand && (
										app.host ? (
											<img
												src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(app.host)}&sz=64`}
												alt=""
												onError={(e) => { e.currentTarget.style.display = "none"; }}
											/>
										) : (
											<span>{(app.title || "?").charAt(0).toUpperCase()}</span>
										)
									)}
								</span>
								<span className="chrome-ntp-label">{app.title}</span>
							</button>
						))}
					</div>
				</div>
			</div>
		);
	}

	if (newTabStyle === "dashboard") {
		const bell = getBellScheduleStatus(now);
		const dateStr = now.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
		const timeStr = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
		return (
			<div className="chrome-ntp dashboard-ntp active">
				<div className="dashboard-ntp-inner">
					<header className="dashboard-ntp-header">
						<div>
							<div className="dashboard-ntp-date">{dateStr}</div>
							<h1 className="dashboard-ntp-time">{timeStr}</h1>
						</div>
						<form
							className="chrome-ntp-search"
							autoComplete="off"
							onSubmit={(e) => {
								e.preventDefault();
								if (query.trim()) onNavigate(query);
							}}
						>
							<Icon name="search" size={18} />
							<input
								type="text"
								placeholder="Search or enter URL"
								spellCheck={false}
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								aria-label="Search or enter URL"
							/>
						</form>
					</header>

					<div className="dashboard-ntp-grid">
						<section className="dashboard-card bell-card">
							<div className="dashboard-card-title">Bell Schedule</div>
							<div className="bell-period">{bell.period}</div>
							<div className="bell-detail">{bell.detail}</div>
							{bell.next && <div className="bell-next">Next: {bell.next}</div>}
						</section>

						<section className="dashboard-card">
							<div className="dashboard-card-title">Quick Apps</div>
							<div className="dashboard-apps">
								{OPIUM_QUICK_APPS.slice(0, 8).map((app, i) => (
									<button
										key={`${app.title}-${i}`}
										type="button"
										className="dashboard-app-btn"
										onClick={() => (app.internal ? onOpenInternal(app.internal) : onNavigate(app.url))}
									>
										<OpiumBrandIcon brand={app.brand} />
										<span>{app.title}</span>
									</button>
								))}
							</div>
						</section>

						<section className="dashboard-card">
							<div className="dashboard-card-title">Bookmarks</div>
							{bookmarks.length === 0 ? (
								<div className="dashboard-empty">No bookmarks saved yet.</div>
							) : (
								<div className="dashboard-bookmarks">
									{bookmarks.slice(0, 8).map((b, idx) => (
										<button
											key={`${b.url}-${idx}`}
											type="button"
											className="dashboard-bookmark-row"
											onClick={() => onNavigate(b.url)}
										>
											<Icon name="starFilled" size={14} />
											<span>{b.title || hostOf(b.url) || b.url}</span>
										</button>
									))}
								</div>
							)}
						</section>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="opium-landing active">
			<div className="opium-sky" aria-hidden="true">
				{OPIUM_STARS.map((s, idx) => (
					<span
						key={idx}
						className="opium-star"
						style={{ left: s.left, top: s.top, width: s.size, height: s.size, "--dur": s.dur, "--delay": s.delay }}
					/>
				))}
				<div className="opium-moon" />
				{effectsOn && OPIUM_FLAKES.map((f, idx) => (
					<span
						key={idx}
						className="opium-snow"
						style={{ left: f.left, width: f.size, height: f.size, "--dur": f.dur, "--delay": f.delay }}
					/>
				))}
				<div className="opium-horizon" />
			</div>

			<div className="opium-center">
				<div className="opium-brand" role="img" aria-label="MathLab">MathLab</div>

				<form
					className="opium-search"
					autoComplete="off"
					onSubmit={(e) => {
						e.preventDefault();
						if (query.trim()) onNavigate(query);
					}}
				>
					<Icon name="search" size={18} />
					<input
						type="text"
						placeholder="Search or enter URL"
						spellCheck={false}
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						aria-label="Search or enter URL"
					/>
					<button type="submit" className="opium-search-go" aria-label="Go">
						<Icon name="forward" size={18} />
					</button>
				</form>

				<div className="opium-apps-grid">
					{tiles.map((app, i) => (
						<OpiumAppTile
							key={`${app.title}-${i}`}
							app={app}
							onClick={() => (app.internal ? onOpenInternal(app.internal) : onNavigate(app.url))}
						/>
					))}
				</div>
			</div>

			<footer className="opium-footer">
				<div className="opium-footer-stats">
					<span>MathLabOS</span>
					<span>ping: {pingMs !== null ? `${pingMs}ms` : "—"}</span>
					<span>base: {typeof window !== "undefined" ? window.location.host : "mathlab"}</span>
				</div>
				<div className="opium-footer-dock">
					<button type="button" className="opium-dock-btn" onClick={() => onOpenInternal("games")}>
						<Icon name="starFilled" size={16} />
						<span>Games</span>
					</button>
					<button type="button" className="opium-dock-btn" onClick={() => onOpenInternal("chat")}>
						<Icon name="chat" size={16} />
						<span>Chat</span>
					</button>
					<button type="button" className={`opium-dock-btn${effectsOn ? " active" : ""}`} onClick={toggleEffects}>
						<Icon name="starOutline" size={16} />
						<span>Effects</span>
					</button>
					<button type="button" className="opium-dock-btn" onClick={() => onOpenInternal("settings")}>
						<Icon name="settings" size={16} />
						<span>Settings</span>
					</button>
				</div>
			</footer>
		</div>
	);
}

const GAME_FAVS_KEY = "mathlab-game-favs-v1";
const GAME_RECENT_KEY = "mathlab-game-recent-v1";

function loadGameIdList(key) {
	try {
		const raw = localStorage.getItem(key);
		const arr = raw ? JSON.parse(raw) : [];
		return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
	} catch {
		return [];
	}
}

function recordRecentGame(id) {
	if (!id) return;
	const next = [id, ...loadGameIdList(GAME_RECENT_KEY).filter((x) => x !== id)].slice(0, 24);
	try { localStorage.setItem(GAME_RECENT_KEY, JSON.stringify(next)); } catch {}
}

function toggleFavGame(id) {
	const cur = loadGameIdList(GAME_FAVS_KEY);
	const next = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
	try { localStorage.setItem(GAME_FAVS_KEY, JSON.stringify(next)); } catch {}
	return next;
}

function GameHubCard({ game, isFav, onToggleFav, onOpen }) {
	const [imgFailed, setImgFailed] = useState(false);
	const letter = (game.name || "?").charAt(0).toUpperCase();
	let hue = 0;
	for (const ch of String(game.name || "?")) hue = (hue * 31 + ch.charCodeAt(0)) >>> 0;
	return (
		<div
			style={{
				position: "relative",
				display: "flex",
				flexDirection: "column",
				alignItems: "stretch",
				background: "#1e2028",
				border: "1px solid rgba(255,255,255,0.08)",
				borderRadius: 12,
				overflow: "hidden",
				transition: "transform 0.12s, border-color 0.12s",
			}}
		>
			<button
				type="button"
				onClick={() => onOpen(`mathlab://games/${game.id}`)}
				style={{
					display: "flex",
					flexDirection: "column",
					alignItems: "stretch",
					background: "none",
					border: "none",
					cursor: "pointer",
					padding: 0,
					textAlign: "left",
					color: "#e8eaed",
				}}
				title={`Play ${game.name}`}
			>
				<div style={{ width: "100%", aspectRatio: "16 / 10", background: "#14161c", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
					{game.icon && !imgFailed ? (
						<img
							src={game.icon}
							alt=""
							loading="lazy"
							onError={() => setImgFailed(true)}
							style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
						/>
					) : (
						<div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: `hsl(${hue % 360} 45% 28%)`, fontSize: 32, fontWeight: 700, color: "#fff" }}>
							{letter}
						</div>
					)}
				</div>
				<div style={{ padding: "10px 36px 10px 12px" }}>
					<div style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
						{game.name}
					</div>
					<div style={{ fontSize: 11, color: "#9aa0a6", marginTop: 2 }}>
						{game.developer || "MathLab Games"}
					</div>
				</div>
			</button>
			<button
				type="button"
				onClick={(e) => { e.stopPropagation(); onToggleFav?.(game.id); }}
				title={isFav ? "Remove from Favorites" : "Add to Favorites"}
				style={{
					position: "absolute",
					right: 8,
					bottom: 10,
					width: 26,
					height: 26,
					borderRadius: "50%",
					border: "none",
					background: "rgba(255,255,255,0.06)",
					color: isFav ? "#fdd663" : "#9aa0a6",
					cursor: "pointer",
					fontSize: 14,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				{isFav ? "★" : "☆"}
			</button>
		</div>
	);
}

function GameReportModal({ open, onClose, initialType = "request", initialTitle = "", initialGameId = "" }) {
	const [type, setType] = useState(initialType);
	const [title, setTitle] = useState(initialTitle);
	const [gameId, setGameId] = useState(initialGameId);
	const [details, setDetails] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState("");
	const [submitted, setSubmitted] = useState(false);

	useEffect(() => {
		if (!open) return;
		setType(initialType || "request");
		setTitle(initialTitle || "");
		setGameId(initialGameId || "");
		setDetails("");
		setError("");
		setSubmitted(false);
	}, [open, initialType, initialTitle, initialGameId]);

	useEffect(() => {
		if (!open) return;
		const onKey = (e) => {
			if (e.key === "Escape") onClose?.();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, onClose]);

	if (!open) return null;

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (submitting) return;
		const trimmedTitle = title.trim();
		if (!trimmedTitle) {
			setError("Please enter a game title.");
			return;
		}
		setSubmitting(true);
		setError("");
		try {
			await api("POST", "/api/games/report", {
				type,
				title: trimmedTitle,
				gameId: gameId.trim() || undefined,
				details: details.trim(),
			});
			setSubmitted(true);
		} catch (err) {
			setError(err?.message || "Failed to submit report.");
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div
			onClick={onClose}
			style={{
				position: "fixed",
				inset: 0,
				zIndex: 9999,
				background: "rgba(0,0,0,0.65)",
				backdropFilter: "blur(4px)",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				padding: 16,
			}}
		>
			<div
				onClick={(e) => e.stopPropagation()}
				style={{
					width: "100%",
					maxWidth: 440,
					background: "#1e2028",
					border: "1px solid rgba(255,255,255,0.12)",
					borderRadius: 14,
					padding: 20,
					color: "#e8eaed",
					boxShadow: "0 20px 50px rgba(0,0,0,0.5)",
				}}
			>
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
					<h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
						{type === "broken" ? "Report Broken Game" : "Request a Game"}
					</h3>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						style={{
							background: "transparent",
							border: "none",
							color: "#9aa0a6",
							fontSize: 18,
							cursor: "pointer",
							padding: "2px 6px",
						}}
					>
						×
					</button>
				</div>

				{submitted ? (
					<div>
						<div style={{ padding: "12px 14px", borderRadius: 10, background: "rgba(129,201,149,0.14)", border: "1px solid rgba(129,201,149,0.35)", color: "#81c995", fontSize: 13, marginBottom: 16 }}>
							{type === "broken"
								? "Thanks! Your broken-game report has been sent to the admins."
								: "Thanks! Your game request has been added to the admin queue."}
						</div>
						<div style={{ display: "flex", justifyContent: "flex-end" }}>
							<button
								type="button"
								onClick={onClose}
								style={{
									padding: "8px 16px",
									borderRadius: 8,
									border: "none",
									background: "#8ab4f8",
									color: "#111",
									fontSize: 13,
									fontWeight: 700,
									cursor: "pointer",
								}}
							>
								Done
							</button>
						</div>
					</div>
				) : (
					<form onSubmit={handleSubmit}>
						<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
							<button
								type="button"
								onClick={() => setType("request")}
								style={{
									padding: "8px 10px",
									borderRadius: 8,
									border: "1px solid " + (type === "request" ? "#8ab4f8" : "rgba(255,255,255,0.12)"),
									background: type === "request" ? "rgba(138,180,248,0.16)" : "#14161c",
									color: type === "request" ? "#8ab4f8" : "#bdc1c6",
									fontSize: 12,
									fontWeight: 600,
									cursor: "pointer",
								}}
							>
								Request a New Game
							</button>
							<button
								type="button"
								onClick={() => setType("broken")}
								style={{
									padding: "8px 10px",
									borderRadius: 8,
									border: "1px solid " + (type === "broken" ? "#f28b82" : "rgba(255,255,255,0.12)"),
									background: type === "broken" ? "rgba(242,139,130,0.16)" : "#14161c",
									color: type === "broken" ? "#f28b82" : "#bdc1c6",
									fontSize: 12,
									fontWeight: 600,
									cursor: "pointer",
								}}
							>
								Report Broken Game
							</button>
						</div>

						<label style={{ display: "block", fontSize: 12, color: "#bdc1c6", marginBottom: 6 }}>
							Game Title
						</label>
						<input
							type="text"
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							placeholder={type === "request" ? "e.g., Slope, Retro Bowl, Geometry Dash…" : "Name of the broken game"}
							required
							style={{
								width: "100%",
								boxSizing: "border-box",
								padding: "9px 12px",
								borderRadius: 8,
								border: "1px solid rgba(255,255,255,0.14)",
								background: "#14161c",
								color: "#e8eaed",
								fontSize: 13,
								outline: "none",
								marginBottom: 12,
							}}
						/>

						{gameId && (
							<div style={{ fontSize: 11, color: "#9aa0a6", marginBottom: 12 }}>
								Game ID: <code style={{ color: "#e8eaed" }}>{gameId}</code>
							</div>
						)}

						<label style={{ display: "block", fontSize: 12, color: "#bdc1c6", marginBottom: 6 }}>
							Details {type === "broken" ? "(what went wrong?)" : "(optional link or notes)"}
						</label>
						<textarea
							value={details}
							onChange={(e) => setDetails(e.target.value)}
							rows={3}
							placeholder={type === "broken" ? "Blank screen, infinite loading, broken controls…" : "Any helpful link or version notes…"}
							style={{
								width: "100%",
								boxSizing: "border-box",
								padding: "9px 12px",
								borderRadius: 8,
								border: "1px solid rgba(255,255,255,0.14)",
								background: "#14161c",
								color: "#e8eaed",
								fontSize: 13,
								outline: "none",
								resize: "vertical",
								marginBottom: 12,
							}}
						/>

						{error && <div style={{ color: "#f28b82", fontSize: 12, marginBottom: 10 }}>{error}</div>}

						<div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
							<button
								type="button"
								onClick={onClose}
								style={{
									padding: "8px 14px",
									borderRadius: 8,
									border: "1px solid rgba(255,255,255,0.14)",
									background: "transparent",
									color: "#bdc1c6",
									fontSize: 13,
									fontWeight: 600,
									cursor: "pointer",
								}}
							>
								Cancel
							</button>
							<button
								type="submit"
								disabled={submitting}
								style={{
									padding: "8px 16px",
									borderRadius: 8,
									border: "none",
									background: type === "broken" ? "#f28b82" : "#8ab4f8",
									color: "#111",
									fontSize: 13,
									fontWeight: 700,
									cursor: submitting ? "wait" : "pointer",
									opacity: submitting ? 0.7 : 1,
								}}
							>
								{submitting ? "Submitting…" : "Submit"}
							</button>
						</div>
					</form>
				)}
			</div>
		</div>
	);
}

function GamesHubPage({ onOpenGame }) {
	const [games, setGames] = useState(null);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all"); // all | featured | favorites | recent | ckv | ugs
	const [favIds, setFavIds] = useState(() => loadGameIdList(GAME_FAVS_KEY));
	const [recentIds] = useState(() => loadGameIdList(GAME_RECENT_KEY));
	const [limit, setLimit] = useState(60);
	const [reportOpen, setReportOpen] = useState(false);

	useEffect(() => {
		let cancelled = false;
		api("GET", "/api/store/games")
			.then((d) => { if (!cancelled) setGames(d?.games || []); })
			.catch((e) => { if (!cancelled) setError(e?.message || "Failed to load games."); });
		return () => { cancelled = true; };
	}, []);

	useEffect(() => { setLimit(60); }, [query, filter]);

	const favSet = new Set(favIds);
	const recentSet = new Set(recentIds);
	const q = query.trim().toLowerCase();

	const filtered = (games || []).filter((g) => {
		if (q && !g.name.toLowerCase().includes(q)) return false;
		if (filter === "featured") return !!g.featured;
		if (filter === "favorites") return favSet.has(g.id);
		if (filter === "recent") return recentSet.has(g.id);
		if (filter === "ckv") return g.developer === "CKV Arcade";
		if (filter === "ugs") return g.developer === "UGS Arcade";
		return true;
	});

	const ordered = filter === "recent"
		? [...filtered].sort((a, b) => recentIds.indexOf(a.id) - recentIds.indexOf(b.id))
		: filtered;
	const featured = !q && filter === "all" ? (games || []).filter((g) => g.featured) : [];
	const recentGames = !q && filter === "all"
		? recentIds.map((id) => (games || []).find((g) => g.id === id)).filter(Boolean).slice(0, 6)
		: [];
	const visible = ordered.slice(0, limit);

	const handleSurprise = () => {
		if (!games || games.length === 0) return;
		const pick = games[Math.floor(Math.random() * games.length)];
		if (pick) onOpenGame(`mathlab://games/${pick.id}`);
	};

	const TABS = [
		{ id: "all", label: "All Games" },
		{ id: "featured", label: "Featured" },
		{ id: "favorites", label: `Favorites (${favIds.length})` },
		{ id: "recent", label: `Recently Played (${recentIds.length})` },
		{ id: "ckv", label: "CKV Arcade" },
		{ id: "ugs", label: "UGS Arcade" },
	];

	return (
		<div style={{ flex: 1, overflowY: "auto", padding: "24px 28px", background: "#14161c", color: "#e8eaed" }}>
			<div style={{ maxWidth: 1200, margin: "0 auto" }}>
				<div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
					<div>
						<h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>MathLab Games</h1>
						<div style={{ fontSize: 13, color: "#9aa0a6", marginTop: 4 }}>
							{games ? `${ordered.length} games available at mathlab://games` : "Loading games…"}
						</div>
					</div>
					<div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
						<button
							type="button"
							onClick={() => setReportOpen(true)}
							style={{
								padding: "9px 14px",
								borderRadius: 999,
								border: "1px solid rgba(255,255,255,0.16)",
								background: "#1e2028",
								color: "#e8eaed",
								fontSize: 13,
								fontWeight: 600,
								cursor: "pointer",
							}}
						>
							Request Game / Report Broken
						</button>
						<button
							type="button"
							onClick={handleSurprise}
							disabled={!games || games.length === 0}
							style={{
								padding: "9px 14px",
								borderRadius: 999,
								border: "1px solid rgba(138,180,248,0.35)",
								background: "rgba(138,180,248,0.14)",
								color: "#8ab4f8",
								fontSize: 13,
								fontWeight: 600,
								cursor: "pointer",
							}}
						>
							Surprise Me
						</button>
						<input
							type="search"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Search 1,994 games…"
							style={{
								width: 260,
								maxWidth: "100%",
								padding: "9px 14px",
								borderRadius: 999,
								border: "1px solid rgba(255,255,255,0.14)",
								background: "#1e2028",
								color: "#e8eaed",
								fontSize: 13,
								outline: "none",
							}}
						/>
					</div>
				</div>

				<div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
					{TABS.map((t) => (
						<button
							key={t.id}
							type="button"
							onClick={() => setFilter(t.id)}
							style={{
								padding: "6px 14px",
								borderRadius: 999,
								border: "1px solid " + (filter === t.id ? "#8ab4f8" : "rgba(255,255,255,0.12)"),
								background: filter === t.id ? "rgba(138,180,248,0.18)" : "#1e2028",
								color: filter === t.id ? "#8ab4f8" : "#bdc1c6",
								fontSize: 12,
								fontWeight: 600,
								cursor: "pointer",
							}}
						>
							{t.label}
						</button>
					))}
				</div>

				{error && <div style={{ color: "#f28b82", marginBottom: 16 }}>{error}</div>}

				{recentGames.length > 0 && (
					<div style={{ marginBottom: 28 }}>
						<h2 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 12px", color: "#bdc1c6" }}>Recently Played</h2>
						<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 14 }}>
							{recentGames.map((g) => (
								<GameHubCard
									key={g.id}
									game={g}
									isFav={favSet.has(g.id)}
									onToggleFav={(id) => setFavIds(toggleFavGame(id))}
									onOpen={onOpenGame}
								/>
							))}
						</div>
					</div>
				)}

				{featured.length > 0 && (
					<div style={{ marginBottom: 28 }}>
						<h2 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 12px", color: "#bdc1c6" }}>Featured</h2>
						<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 14 }}>
							{featured.map((g) => (
								<GameHubCard
									key={g.id}
									game={g}
									isFav={favSet.has(g.id)}
									onToggleFav={(id) => setFavIds(toggleFavGame(id))}
									onOpen={onOpenGame}
								/>
							))}
						</div>
					</div>
				)}

				{games && (
					<div>
						<h2 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 12px", color: "#bdc1c6" }}>
							{q ? `Results (${ordered.length})` : (TABS.find((t) => t.id === filter)?.label || "All Games")}
						</h2>
						{ordered.length === 0 ? (
							<div style={{ color: "#9aa0a6", fontSize: 14, padding: "24px 0" }}>
								{filter === "favorites"
									? "No favorite games yet. Click ☆ on any game card to save it here."
									: filter === "recent"
									? "You haven't played any games yet."
									: `No games match "${query}".`}
							</div>
						) : (
							<>
								<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 14 }}>
									{visible.map((g) => (
										<GameHubCard
											key={g.id}
											game={g}
											isFav={favSet.has(g.id)}
											onToggleFav={(id) => setFavIds(toggleFavGame(id))}
											onOpen={onOpenGame}
										/>
									))}
								</div>
								{ordered.length > limit && (
									<div style={{ display: "flex", justifyContent: "center", marginTop: 22 }}>
										<button
											type="button"
											onClick={() => setLimit((n) => n + 60)}
											style={{
												padding: "9px 20px",
												borderRadius: 999,
												border: "1px solid rgba(255,255,255,0.16)",
												background: "#1e2028",
												color: "#e8eaed",
												fontSize: 13,
												fontWeight: 600,
												cursor: "pointer",
											}}
										>
											Show more ({ordered.length - limit} remaining)
										</button>
									</div>
								)}
							</>
						)}
					</div>
				)}
			</div>
			<GameReportModal open={reportOpen} onClose={() => setReportOpen(false)} initialType="request" />
		</div>
	);
}

function isInternalGameStorageKey(key) {
	return (
		typeof key === "string" &&
		(key.startsWith("mathlabos-") || key.startsWith("sj_") || key.startsWith("scramjet"))
	);
}

function isInternalGameDbName(name) {
	return (
		!name ||
		name.startsWith("mathlabos") ||
		name.startsWith("scramjet") ||
		name.startsWith("workbox")
	);
}

function serializeSaveValue(val) {
	if (val instanceof Uint8Array) {
		return { __mlBin: "u8", data: Array.from(val) };
	}
	if (val instanceof ArrayBuffer) {
		return { __mlBin: "ab", data: Array.from(new Uint8Array(val)) };
	}
	if (Array.isArray(val)) {
		return val.map(serializeSaveValue);
	}
	if (val && typeof val === "object" && Object.getPrototypeOf(val) === Object.prototype) {
		const out = {};
		for (const [k, v] of Object.entries(val)) {
			out[k] = serializeSaveValue(v);
		}
		return out;
	}
	return val;
}

function deserializeSaveValue(val) {
	if (val && typeof val === "object" && !Array.isArray(val)) {
		if (val.__mlBin === "u8" && Array.isArray(val.data)) {
			return new Uint8Array(val.data);
		}
		if (val.__mlBin === "ab" && Array.isArray(val.data)) {
			return new Uint8Array(val.data).buffer;
		}
		const out = {};
		for (const [k, v] of Object.entries(val)) {
			out[k] = deserializeSaveValue(v);
		}
		return out;
	}
	if (Array.isArray(val)) {
		return val.map(deserializeSaveValue);
	}
	return val;
}

function snapshotLocalStorageSync(win) {
	try {
		if (!win) return null;
		const ls = win.localStorage;
		const out = {};
		for (let i = 0; i < ls.length; i++) {
			const k = ls.key(i);
			if (k && !isInternalGameStorageKey(k)) {
				out[k] = ls.getItem(k);
			}
		}
		return out;
	} catch {
		return null;
	}
}

async function snapshotGameStorage(win) {
	try {
		if (!win) return null;
		const localStorageData = snapshotLocalStorageSync(win);
		if (localStorageData === null) return null;

		const indexedDBData = {};
		const idb = win.indexedDB;
		if (idb && typeof idb.databases === "function") {
			const dbs = await idb.databases().catch(() => []);
			for (const info of dbs || []) {
				if (!info?.name || isInternalGameDbName(info.name)) continue;
				try {
					const dbDump = await new Promise((resolve) => {
						const req = idb.open(info.name);
						req.onerror = () => resolve(null);
						req.onblocked = () => resolve(null);
						req.onsuccess = () => {
							const db = req.result;
							const storeNames = Array.from(db.objectStoreNames || []);
							if (storeNames.length === 0) {
								db.close();
								resolve(null);
								return;
							}
							const stores = {};
							try {
								const tx = db.transaction(storeNames, "readonly");
								let pending = storeNames.length;
								for (const storeName of storeNames) {
									const store = tx.objectStore(storeName);
									const entries = [];
									const cursorReq = store.openCursor();
									cursorReq.onsuccess = (ev) => {
										const cursor = ev.target.result;
										if (cursor) {
											entries.push({
												key: serializeSaveValue(cursor.key),
												value: serializeSaveValue(cursor.value),
											});
											cursor.continue();
										} else {
											stores[storeName] = {
												keyPath: store.keyPath ?? null,
												autoIncrement: !!store.autoIncrement,
												entries,
											};
											pending -= 1;
											if (pending === 0) {
												db.close();
												resolve({ version: db.version, stores });
											}
										}
									};
									cursorReq.onerror = () => {
										pending -= 1;
										if (pending === 0) {
											db.close();
											resolve({ version: db.version, stores });
										}
									};
								}
							} catch {
								db.close();
								resolve(null);
							}
						};
					});
					if (dbDump && Object.keys(dbDump.stores || {}).length > 0) {
						indexedDBData[info.name] = dbDump;
					}
				} catch {
					// Ignore individual DB snapshot errors
				}
			}
		}

		return {
			localStorage: localStorageData,
			indexedDB: indexedDBData,
			savedAt: Date.now(),
		};
	} catch {
		return null;
	}
}

async function restoreGameStorage(win, rawSave) {
	try {
		if (!win || !rawSave) return false;
		const saveData = rawSave?.save || rawSave?.data || rawSave;
		if (!saveData || typeof saveData !== "object") return false;

		let restoredAny = false;
		const lsData = saveData.localStorage;
		if (lsData && typeof lsData === "object") {
			const ls = win.localStorage;
			for (const [k, v] of Object.entries(lsData)) {
				if (!isInternalGameStorageKey(k) && v !== undefined && v !== null) {
					ls.setItem(k, String(v));
					restoredAny = true;
				}
			}
		}

		const idbData = saveData.indexedDB;
		const idb = win.indexedDB;
		if (idb && idbData && typeof idbData === "object") {
			for (const [dbName, dbDump] of Object.entries(idbData)) {
				if (!dbDump?.stores || isInternalGameDbName(dbName)) continue;
				const storeEntries = Object.entries(dbDump.stores);
				if (storeEntries.length === 0) continue;

				try {
					await new Promise((resolve) => {
						const probeReq = idb.open(dbName);
						probeReq.onerror = () => resolve();
						probeReq.onblocked = () => resolve();
						probeReq.onupgradeneeded = () => {
							const db = probeReq.result;
							for (const [storeName, storeDump] of storeEntries) {
								if (!db.objectStoreNames.contains(storeName)) {
									const opts = { autoIncrement: !!storeDump.autoIncrement };
									if (storeDump.keyPath !== null && storeDump.keyPath !== undefined) {
										opts.keyPath = storeDump.keyPath;
									}
									db.createObjectStore(storeName, opts);
								}
							}
						};
						probeReq.onsuccess = () => {
							const db = probeReq.result;
							const missing = storeEntries.filter(([name]) => !db.objectStoreNames.contains(name));
							if (missing.length > 0) {
								const nextVer = (db.version || 1) + 1;
								db.close();
								const upgReq = idb.open(dbName, nextVer);
								upgReq.onerror = () => resolve();
								upgReq.onblocked = () => resolve();
								upgReq.onupgradeneeded = () => {
									const udb = upgReq.result;
									for (const [storeName, storeDump] of missing) {
										const opts = { autoIncrement: !!storeDump.autoIncrement };
										if (storeDump.keyPath !== null && storeDump.keyPath !== undefined) {
											opts.keyPath = storeDump.keyPath;
										}
										udb.createObjectStore(storeName, opts);
									}
								};
								upgReq.onsuccess = () => writeStores(upgReq.result, storeEntries, resolve);
							} else {
								writeStores(db, storeEntries, resolve);
							}
						};
					});
					restoredAny = true;
				} catch {
					// Ignore individual DB restore errors
				}
			}
		}

		return restoredAny;
	} catch {
		return false;
	}
}

function writeStores(db, storeEntries, done) {
	try {
		const names = storeEntries.map(([n]) => n).filter((n) => db.objectStoreNames.contains(n));
		if (names.length === 0) {
			db.close();
			done();
			return;
		}
		const tx = db.transaction(names, "readwrite");
		tx.oncomplete = () => {
			db.close();
			done();
		};
		tx.onerror = () => {
			db.close();
			done();
		};
		for (const [storeName, storeDump] of storeEntries) {
			if (!db.objectStoreNames.contains(storeName)) continue;
			const store = tx.objectStore(storeName);
			store.clear();
			for (const entry of storeDump.entries || []) {
				const val = deserializeSaveValue(entry.value);
				if (storeDump.keyPath !== null && storeDump.keyPath !== undefined) {
					store.put(val);
				} else {
					store.put(val, deserializeSaveValue(entry.key));
				}
			}
		}
	} catch {
		try { db.close(); } catch {}
		done();
	}
}

function StoreGameFrame({ gameId, onBack }) {
	const wrapRef = useRef(null);
	const iframeRef = useRef(null);
	const [srcDoc, setSrcDoc] = useState("");
	const [error, setError] = useState("");
	const [title, setTitle] = useState("Loading game…");
	const [reloadNonce, setReloadNonce] = useState(0);
	const [isFav, setIsFav] = useState(() => loadGameIdList(GAME_FAVS_KEY).includes(gameId));
	const [syncStatus, setSyncStatus] = useState("Synced"); // Synced | Syncing... | Restored
	const [reportOpen, setReportOpen] = useState(false);

	useEffect(() => {
		setIsFav(loadGameIdList(GAME_FAVS_KEY).includes(gameId));
	}, [gameId]);

	useEffect(() => {
		let cancelled = false;
		setSrcDoc("");
		setError("");
		setTitle("Loading game…");
		setSyncStatus("Syncing...");
		api("GET", `/api/store/apps/${encodeURIComponent(gameId)}`)
			.then(async (res) => {
				const app = res?.app;
				if (!app) throw new Error("Game not found.");
				if (!cancelled) {
					setTitle(app.name || "Game");
					recordRecentGame(app.id);
				}
				const [pkgRes, saveRes] = await Promise.all([
					fetch(`/api/store/apps/${encodeURIComponent(app.id)}/package/${encodeURIComponent(app.version)}`, {
						credentials: "same-origin",
					}),
					api("GET", `/api/games/${encodeURIComponent(gameId)}/save`).catch(() => null),
				]);
				if (!pkgRes.ok) throw new Error(`HTTP ${pkgRes.status}`);
				const pkg = await pkgRes.json();
				if (cancelled) return;
				const restored = await restoreGameStorage(window, saveRes);
				if (!cancelled) {
					setSyncStatus(restored ? "Restored" : "Synced");
					setSrcDoc(pkg.html || "");
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setError(err?.message || "Failed to load game.");
					setSyncStatus("Synced");
				}
			});
		return () => { cancelled = true; };
	}, [gameId, reloadNonce]);

	useEffect(() => {
		if (!srcDoc) return;
		let unmounted = false;

		const syncSave = async (useKeepalive = false) => {
			const win = iframeRef.current?.contentWindow || window;
			if (useKeepalive) {
				const lsOnly = snapshotLocalStorageSync(win);
				if (lsOnly) {
					fetch(`/api/games/${encodeURIComponent(gameId)}/save`, {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						credentials: "same-origin",
						keepalive: true,
						body: JSON.stringify({
							localStorage: lsOnly,
							savedAt: Date.now(),
						}),
					}).catch(() => {});
				}
				return;
			}

			if (!unmounted) setSyncStatus("Syncing...");
			const payload = await snapshotGameStorage(win);
			if (!payload) {
				if (!unmounted) setSyncStatus("Synced");
				return;
			}
			try {
				await api("POST", `/api/games/${encodeURIComponent(gameId)}/save`, payload);
			} catch {
				// Ignore transient sync failures
			} finally {
				if (!unmounted) setSyncStatus("Synced");
			}
		};

		const interval = setInterval(() => {
			syncSave(false);
		}, 30000);

		const handleBeforeUnload = () => {
			syncSave(true);
		};
		window.addEventListener("beforeunload", handleBeforeUnload);

		return () => {
			unmounted = true;
			clearInterval(interval);
			window.removeEventListener("beforeunload", handleBeforeUnload);
			// Snapshot full storage (including IndexedDB) on unmount with keepalive fallback
			const win = iframeRef.current?.contentWindow || window;
			snapshotGameStorage(win).then((payload) => {
				if (!payload) return;
				fetch(`/api/games/${encodeURIComponent(gameId)}/save`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					credentials: "same-origin",
					keepalive: true,
					body: JSON.stringify(payload),
				}).catch(() => {});
			});
		};
	}, [gameId, srcDoc]);

	const toggleFullscreen = () => {
		const el = wrapRef.current;
		if (!el) return;
		if (document.fullscreenElement) {
			document.exitFullscreen?.().catch(() => {});
		} else {
			el.requestFullscreen?.().catch(() => {});
		}
	};

	const syncDotColor =
		syncStatus === "Syncing..." ? "#fdd663" : syncStatus === "Restored" ? "#8ab4f8" : "#81c995";

	return (
		<div ref={wrapRef} style={{ display: "flex", flexDirection: "column", flex: 1, height: "100%", background: "#0b0d12" }}>
			<div style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 12,
				padding: "8px 14px",
				background: "#181a20",
				borderBottom: "1px solid rgba(255,255,255,0.08)",
				color: "#e8eaed",
				fontSize: 13,
			}}>
				<div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
					{onBack && (
						<button
							type="button"
							onClick={onBack}
							style={{
								background: "rgba(255,255,255,0.08)",
								border: "none",
								color: "#e8eaed",
								borderRadius: 6,
								padding: "5px 10px",
								fontSize: 12,
								fontWeight: 600,
								cursor: "pointer",
							}}
						>
							← All Games
						</button>
					)}
					<strong style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</strong>
					<span
						title="Per-game account Cloud Save Sync (auto-syncs every 30s and on exit)"
						style={{
							display: "inline-flex",
							alignItems: "center",
							gap: 5,
							padding: "3px 8px",
							borderRadius: 999,
							background: "rgba(255,255,255,0.07)",
							color: "#bdc1c6",
							fontSize: 11,
							fontWeight: 600,
							whiteSpace: "nowrap",
						}}
					>
						<span style={{ width: 6, height: 6, borderRadius: "50%", background: syncDotColor }} />
						Cloud: {syncStatus}
					</span>
				</div>
				<div style={{ display: "flex", alignItems: "center", gap: 8 }}>
					<button
						type="button"
						onClick={() => setReportOpen(true)}
						style={{
							background: "rgba(242,139,130,0.14)",
							border: "1px solid rgba(242,139,130,0.28)",
							color: "#f28b82",
							borderRadius: 6,
							padding: "5px 10px",
							fontSize: 12,
							fontWeight: 600,
							cursor: "pointer",
						}}
					>
						Report Broken
					</button>
					<button
						type="button"
						onClick={() => {
							const next = toggleFavGame(gameId);
							setIsFav(next.includes(gameId));
						}}
						style={{
							background: "rgba(255,255,255,0.08)",
							border: "none",
							color: isFav ? "#fdd663" : "#e8eaed",
							borderRadius: 6,
							padding: "5px 10px",
							fontSize: 12,
							fontWeight: 600,
							cursor: "pointer",
						}}
					>
						{isFav ? "★ Favorited" : "☆ Favorite"}
					</button>
					<button
						type="button"
						onClick={() => setReloadNonce((n) => n + 1)}
						style={{
							background: "rgba(255,255,255,0.08)",
							border: "none",
							color: "#e8eaed",
							borderRadius: 6,
							padding: "5px 10px",
							fontSize: 12,
							fontWeight: 600,
							cursor: "pointer",
						}}
					>
						Reload
					</button>
					<button
						type="button"
						onClick={toggleFullscreen}
						style={{
							background: "#8ab4f8",
							border: "none",
							color: "#111",
							borderRadius: 6,
							padding: "5px 12px",
							fontSize: 12,
							fontWeight: 700,
							cursor: "pointer",
						}}
					>
						Fullscreen
					</button>
				</div>
			</div>
			{error ? (
				<div style={{ padding: 24, color: "#f28b82", fontSize: 14 }}>
					Could not load game ({gameId}): {error}
				</div>
			) : !srcDoc ? (
				<div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1, color: "#9aa0a6", fontSize: 14 }}>
					Loading {title}…
				</div>
			) : (
				<iframe
					ref={iframeRef}
					key={reloadNonce}
					title={title}
					srcDoc={srcDoc}
					sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-popups"
					style={{ width: "100%", height: "100%", flex: 1, border: "none", display: "block", background: "#0b0d12" }}
				/>
			)}
			<GameReportModal
				open={reportOpen}
				onClose={() => setReportOpen(false)}
				initialType="broken"
				initialTitle={title === "Loading game…" ? "" : title}
				initialGameId={gameId}
			/>
		</div>
	);
}

// Clock and greeting for the new tab page. Updates every second.
function ClockGreeting() {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const timer = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(timer);
	}, []);
	const hour = now.getHours();
	const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
	const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
	return (
		<>
			<div className="ntp-clock">{timeStr}</div>
			<div className="ntp-greeting">{greeting}</div>
		</>
	);
}

// A quick-link tile: the site's real icon, or its first letter if the site has none.
function SiteLink({ site, onOpen }) {
	const [failed, setFailed] = useState(false);
	const host = hostOf(site.url);
	const letter = (site.title || host || "?").charAt(0).toUpperCase();
	return (
		<button type="button" className="landing-link" onClick={onOpen} title={site.url}>
			<span className="landing-link-icon">
				{failed || !host ? (
					<span className="landing-letter">{letter}</span>
				) : (
					<img src={"/api/favicon?host=" + encodeURIComponent(host)} alt="" width="28" height="28" onError={() => setFailed(true)} />
				)}
			</span>
			<span className="landing-link-label">{site.title || host}</span>
		</button>
	);
}
