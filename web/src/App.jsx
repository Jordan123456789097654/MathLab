import { useEffect, useReducer, useRef, useState } from "react";
import { Icon } from "./components/Icons.jsx";
import { api } from "./lib/api.js";
import ForcePasswordChange from "./components/ForcePasswordChange.jsx";
import { ACCENTS, applyTheme, applyRemote, hasPendingPush, loadState, mergeOnSignIn, mergeState, saveState, setSyncAccount, syncable, toUrl, hostOf } from "./lib/state.js";
import { startController, realUrl } from "./lib/proxy.js";
import { restoreBrowserState, startBrowserSync, clearBrowserState } from "./lib/browserSync.js";
import { runExtensions, hostMatches } from "./lib/extensions.js";
import { actionFor, comboFrom } from "./lib/shortcuts.js";
import Account from "./components/Account.jsx";
import Settings from "./components/Settings.jsx";
import History from "./components/History.jsx";
import Admin from "./components/Admin.jsx";
import Extensions from "./components/Extensions.jsx";
import { BookmarkBar, BookmarkManager } from "./components/Bookmarks.jsx";
import ChatV2App from "./chat2/ChatV2App.jsx";
import DirectMessages from "./components/DirectMessages.jsx";
import Pending from "./components/Pending.jsx";
import OSRoot from "./os/OSRoot.jsx";
import SignInScreen from "./components/SignInScreen.jsx";
import Maintenance from "./os/shell/Maintenance.jsx";
import DownloadsPage from "./browser/DownloadsPage.jsx";
import "./browser/browser-features.css";
import { isBlockedHostname, blockInfo, refreshBlocklist } from "./lib/blockedSites.js";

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
const INTERNAL = { settings: "Settings", history: "History", downloads: "Downloads", bookmarks: "Bookmarks", admin: "Admin", extensions: "Extensions", chat: "Chat", messages: "Direct messages" };
const GROUP_COLORS = ["#8ab4f8", "#81c995", "#fdd663", "#f28b82", "#c58af9", "#78d9ec"];

// Admin-made pages (mathlab://<name>), filled from /api/pages. Each one is also added to INTERNAL.
const CUSTOM_PAGES = {};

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
							{new URL(l.url).hostname}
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
	const host = new URL(url).hostname;
	const blocked = isBlockedHostname(host);

	useEffect(() => {
		if (!controller || !ref.current || blocked) return;
		const frame = controller.createFrame(ref.current);
		frame.go(url);
	}, [controller, url, blocked]);

	if (blocked) {
		return <p className="custom-embed-blocked">{title}: {host} is blocked.</p>;
	}
	return <iframe ref={ref} title={title} className={"custom-embed-frame custom-viewer-frame" + (full ? " custom-embed-full" : "")} />;
}

const GLOBE = (
	<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
		<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26zm.81 2h2.95a15.65 15.65 0 0 0 1.38 3.56A8.03 8.03 0 0 1 5.07 16zM8 8H5.07a8.03 8.03 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8 8zm4 11.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.8 14.8 0 0 1 0-4h4.68a14.8 14.8 0 0 1 0 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38z" />
	</svg>
);

function makeTab(id, url = "", incognito = false) {
	return { id, url, title: url || NEW_TAB, loading: false, pinned: false, incognito, favicon: "", group: null };
}

function tabsReducer(state, action) {
	const index = (id) => state.tabs.findIndex((t) => t.id === id);
	switch (action.type) {
		case "open": {
			const tab = makeTab(state.nextId, action.url, action.incognito);
			return { tabs: [...state.tabs, tab], activeId: tab.id, nextId: state.nextId + 1 };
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
			return { ...state, activeId: action.id };
		case "navigate":
			return {
				...state,
				tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, url: action.url, title: action.title || action.url || NEW_TAB, loading: !!action.url, favicon: "" } : t)),
			};
		case "loaded":
			return {
				...state,
				tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, url: action.url, title: action.title, favicon: action.favicon, loading: false } : t)),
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
			tabs.splice(from < to ? to - 1 : to, 0, moving);
			return { ...state, tabs };
		}
		case "group":
			return { ...state, tabs: state.tabs.map((t) => (t.id === action.id ? { ...t, group: action.group } : t)) };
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

// "mathlab://settings", "chrome://history", or just "settings" all open an internal page.
function internalPageFor(input) {
	const match = input.trim().toLowerCase().match(/^(?:mathlab|scramjet|chrome):\/\/(\w+)\/?$/);
	const name = match ? match[1] : input.trim().toLowerCase();
	return INTERNAL[name] ? name : null;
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

export default function App() {
	const stateRef = useRef(null);
	if (stateRef.current === null) stateRef.current = loadState();
	// Timestamp of the account copy this device last saw or wrote. Used to pick up changes from other devices.
	const remoteStamp = useRef(0);
	const state = stateRef.current;

	const [, bump] = useReducer((n) => n + 1, 0);
	const [tabs, dispatch] = useReducer(tabsReducer, state.settings.onStartup === "session" ? state.session : [], initialTabs);
	const [controller, setController] = useState(null);
	const [status, setStatus] = useState("Starting…");
	const frames = useRef(new Map());
	const closedRef = useRef([]);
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
	const [accountOpen, setAccountOpen] = useState(false);
	const [menu, setMenu] = useState(null);
	const [find, setFind] = useState({ open: false, query: "", count: 0, index: 0 });
	// null = reader mode off; "" = unavailable; non-empty string = text to display
	const [readerMode, setReaderMode] = useState(null);

	const activeTab = tabs.tabs.find((t) => t.id === tabs.activeId) ?? null;
	const activeInternal = activeTab && activeTab.url.startsWith("mathlab://") ? activeTab.url.slice("mathlab://".length) : null;
	const activeKind = !activeTab || !activeTab.url ? "newtab" : activeInternal ? "internal" : "web";

	// Save state and tabs whenever tabs change.
	useEffect(() => {
		const s = stateRef.current;
		s.session = tabs.tabs
			.filter((t) => !t.incognito && s.settings.rememberTabs)
			.map((t) => ({ url: t.url, title: t.title, pinned: t.pinned, group: t.group, active: t.id === tabs.activeId }));
		saveState(s);
	}, [tabs]);

	// Keep the address bar in step with the active tab, unless the user is typing in it.
	useEffect(() => {
		if (document.activeElement !== addressRef.current) setAddress(activeTab?.url ?? "");
	}, [activeTab?.url, tabs.activeId]);

	useEffect(() => {
		// The window title always says New Tab, so a site's own title never shows.
		document.title = NEW_TAB;
	}, []);

	// Load the admin-made pages so mathlab://<name> opens them.
	useEffect(() => {
		fetch("/api/pages", { credentials: "same-origin" })
			.then((r) => (r.ok ? r.json() : { pages: [] }))
			.then((d) => {
				for (const p of d.pages || []) {
					CUSTOM_PAGES[p.slug] = p;
					INTERNAL[p.slug] = p.title;
				}
			})
			.catch(() => {});
	}, []);

	useEffect(() => applyTheme(stateRef.current.settings.theme), []);

	// Signed in: pick up changes saved from another device, every 30 seconds and when this window gets focus.
	useEffect(() => {
		if (auth !== "ok") return;
		let busy = false;
		async function pull() {
			if (busy || hasPendingPush() || document.hidden) return;
			busy = true;
			try {
				const { state: remote, updatedAt } = await api("GET", "/api/state");
				if (remote && updatedAt > remoteStamp.current) {
					remoteStamp.current = updatedAt;
					replaceState(applyRemote(mergeState(remote), stateRef.current));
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
	}, [auth]);

	// Site status (maintenance and announcement). Checked every 30 seconds, so a maintenance switch reaches open pages.
	const [site, setSite] = useState(null);
	useEffect(() => {
		const check = () =>
			api("GET", "/api/config")
				.then(setSite)
				.catch(() => {});
		check();
		const timer = setInterval(check, 30000);
		return () => clearInterval(timer);
	}, []);

	// Conversations with unread direct messages. Checked every 20 seconds, and again when you open or leave Direct messages.
	const [dmUnread, setDmUnread] = useState(0);
	useEffect(() => {
		if (auth !== "ok") return;
		const check = () =>
			api("GET", "/api/dm")
				.then((d) => setDmUnread(d.threads.filter((t) => t.unread).length))
				.catch(() => {});
		check();
		const timer = setInterval(check, 20000);
		return () => clearInterval(timer);
	}, [auth, activeInternal]);

	// Counts new chat messages since the chat was last open. Checked every 20 seconds.
	const [chatUnread, setChatUnread] = useState(0);
	useEffect(() => {
		if (auth !== "ok" || !account) return;
		let alive = true;
		async function check() {
			try {
				const d = await api("GET", "/api/chat");
				if (!alive) return;
				// Use server-side lastReadAt when available, fall back to localStorage
				const seen = d.lastReadAt || Number(localStorage.getItem("chat-last-seen") || 0);
				const me = account.toLowerCase();
				setChatUnread(d.messages.filter((m) => !m.deleted && m.author !== me && m.createdAt > seen).length);
			} catch {}
		}
		check();
		const timer = setInterval(check, 20000);
		return () => {
			alive = false;
			clearInterval(timer);
		};
	}, [auth, account]);
	useEffect(() => {
		if (activeInternal === "chat") {
			localStorage.setItem("chat-last-seen", String(Date.now()));
			setChatUnread(0);
		}
	}, [activeInternal]);

	// Record downloads signalled by injected listeners inside proxy iframes.
	useEffect(() => {
		const DOWNLOADS_KEY = "mathlabos-browser-downloads-v1";
		function onMessage(event) {
			if (!event.data || event.data.type !== "mathlab-download") return;
			const { name, url } = event.data;
			try {
				const existing = JSON.parse(localStorage.getItem(DOWNLOADS_KEY) || "[]");
				existing.unshift({ name: name || "file", url: url || "", time: Date.now() });
				if (existing.length > 100) existing.length = 100;
				localStorage.setItem(DOWNLOADS_KEY, JSON.stringify(existing));
			} catch {}
		}
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);

	// Start the proxy, then restore any signed-in account.
	useEffect(() => {
		startController()
			.then((c) => {
				setController(c);
				setStatus("");
			})
			.catch((err) => setStatus("Browsing is unavailable: " + err.message));
		api("GET", "/api/me")
			.then((me) => adoptAccount(me.email, me.isAdmin, me.status, me.mustChangePassword === true))
			.catch(() => setAuth("out"));
	}, []);

	// Replaces local state with the account's saved state, or uploads local state on first sign-in.
	async function adoptAccount(email, admin, status = "approved", mustChangePassword = false) {
			// A temporary password must be replaced before anything else loads.
			if (mustChangePassword) {
				setAccount(email);
				setIsAdmin(!!admin);
				setAuth("changepw");
				return;
			}
		setAccount(email);
		setIsAdmin(!!admin);
		if (status === "pending") {
			setAuth("pending");
			return;
		}
		setAuth("ok");
		// The account's browser cookies and site storage follow the account, not this device.
		startController().then(async (c) => {
			try {
				await restoreBrowserState(c);
			} catch {}
			syncStopRef.current?.();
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
		syncStopRef.current?.();
		syncStopRef.current = null;
		startController().then((c) => clearBrowserState(c)).catch(() => clearBrowserState(null));
		setAuth("out");
		try {
			await api("POST", "/api/auth/logout");
		} catch {}
		setAccount(null);
		setIsAdmin(false);
		setSyncAccount(null);
	}

	async function deleteAccount() {
		if (!confirm(`Delete the account ${account}? Your saved history, bookmarks, settings and published extensions will be removed from the server. This cannot be undone.`)) return;
		try {
			await api("DELETE", "/api/account");
		} catch (err) {
			alert(err.message);
			return;
		}
		setAccount(null);
		setIsAdmin(false);
		setSyncAccount(null);
	}

	// Applies a change to the saved state, stores it, and redraws.
	function change(mutate) {
		mutate(stateRef.current);
		applyTheme(stateRef.current.settings.theme);
		saveState(stateRef.current);
		bump();
	}

	function replaceState(next) {
		stateRef.current = next;
		saveState(next);
		document.documentElement.style.setProperty("--accent", (ACCENTS[next.settings.accent] ?? ACCENTS.blue).accent);
		document.documentElement.style.setProperty("--primary", (ACCENTS[next.settings.accent] ?? ACCENTS.blue).primary);
		bump();
	}

	function go(id, input) {
		const value = input.trim();
		if (!value) return;
		const page = internalPageFor(value);
		if (page) {
			dispatch({ type: "navigate", id, url: "mathlab://" + page, title: INTERNAL[page] });
			return;
		}
		dispatch({ type: "navigate", id, url: toUrl(value, stateRef.current.settings.searchEngine) });
	}

	function openInternal(page) {
		if (activeTab) dispatch({ type: "navigate", id: activeTab.id, url: "mathlab://" + page, title: INTERNAL[page] });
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
		if (s.history.length > 500) s.history.length = 500;
		saveState(s);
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
			{ label: "Close other tabs", disabled: tabs.tabs.length < 2, run: () => tabs.tabs.filter((t) => t.id !== tab.id).forEach(closeTab) }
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
			adoptAccount(me.email, me.isAdmin, me.status, me.mustChangePassword === true);
		} catch {
			setAuth("out");
		}
	}
	if (auth === "checking") return <div className="gate-screen"><div className="gate-msg">Loading MathLab…</div></div>;
	if (auth === "changepw") return <ForcePasswordChange onDone={recheck} onSignOut={signOut} />;
		if (auth === "pending") return <Pending email={account} onRecheck={recheck} onSignOut={signOut} />;
	// Maintenance: signed-in people other than admins see the maintenance screen.
	if (auth === "ok" && site?.maintenance && !isAdmin) return <Maintenance site={site} onRecheck={() => window.location.reload()} />;
	// The MathLabOS desktop, at /os.
	// The desktop is the landing page: "/" and "/os" open MathLabOS. The classic browser is at "/browser".
	// The browser runs inside the Browser app as a frame: ?embed=browser. Everything else at "/" or "/os" is the desktop.
	const embedded = new URLSearchParams(window.location.search).get("embed") === "browser";
	const onDesktopPath = !embedded && (window.location.pathname === "/" || window.location.pathname === "/os");
	if (!account) {
		return <SignInScreen onSignedIn={(email, admin, status, mustChange) => adoptAccount(email, admin, status, mustChange)} />;
	}
	if (auth === "ok" && onDesktopPath) {
		return <OSRoot account={account} isAdmin={isAdmin} onExit={signOut} />;
	}

	return (
		<div id="browser" onClick={() => { setMenu(null); setSiteOpen(false); }}>
			<div id="tabstrip">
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
										(tab.group ? " grouped" : "")
									}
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
										if (e.button === 1) closeTab(tab);
									}}
								>
									<span className="favicon">
										{tab.loading ? <span className="spinner" /> : tab.favicon ? <img src={tab.favicon} alt="" width="16" height="16" /> : GLOBE}
									</span>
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

				<form
					id="omnibox-form"
					autoComplete="off"
					onSubmit={(e) => {
						e.preventDefault();
						if (activeTab) go(activeTab.id, address);
						addressRef.current?.blur();
					}}
				>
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
										<button className="button" onClick={() => { setSiteOpen(false); openInternal("extensions"); }}>Manage extensions</button>
										<button className="button" onClick={() => { change((draft) => { draft.history = draft.history.filter((h) => hostOf(h.url) !== host); }); setSiteOpen(false); }}>Remove from history</button>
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
						<div id="omnibox">
						<span id="site-icon" role="button" tabIndex={0} title="Site information" onClick={(e) => { e.stopPropagation(); setSiteOpen((o) => !o); }}>
							<Icon name="info" size={16} />
						</span>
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
						<button id="star" type="button" className={"icon-btn" + (bookmarked ? " on" : "")} title="Bookmark (Ctrl+D)" disabled={activeKind !== "web"} onClick={toggleBookmark}>
							<Icon name={bookmarked ? "starFilled" : "starOutline"} size={18} />
						</button>
						<button id="reader-btn" type="button" className={"icon-btn" + (readerMode !== null ? " on" : "")} title="Reader mode" disabled={activeKind !== "web"} onClick={(e) => { e.preventDefault(); toggleReaderMode(); }}>
							<Icon name="reader" size={18} />
						</button>
					</div>
				</form>

				<button className="icon-btn chat-btn" title={chatUnread ? `Chat (${chatUnread} new)` : "Chat"} onClick={() => openInternal("chat")}>
					<Icon name="chat" />
					{chatUnread > 0 && <span className="dm-badge">{chatUnread > 9 ? "9+" : chatUnread}</span>}
				</button>
				<button className="icon-btn dm-button" title={dmUnread ? `Direct messages (${dmUnread} unread)` : "Direct messages"} onClick={() => openInternal("messages")}>
					✉{dmUnread > 0 && <span className="dm-badge">{dmUnread > 9 ? "9+" : dmUnread}</span>}
				</button>
				<button className="icon-btn" title="Extensions" onClick={() => openInternal("extensions")}>
					<Icon name="extension" />
				</button>
				<button className="icon-btn" title="Downloads" onClick={() => openInternal("downloads")}>
					<Icon name="download" />
				</button>
				<button className="icon-btn" title="Bookmarks manager" onClick={() => openInternal("bookmarks")}>
					<Icon name="book" />
				</button>
				<button className="icon-btn" title="History (Ctrl+H)" onClick={() => openInternal("history")}>
					<Icon name="history" />
				</button>
				<button className="icon-btn" title="Settings (Ctrl+,)" onClick={() => openInternal("settings")}>
					<Icon name="settings" />
				</button>
				<button id="avatar" className={"avatar" + (account ? " signed-in" : "")} title={account ?? "Not signed in"} onClick={() => setAccountOpen(true)}>
					{account ? avatarLabel : <Icon name="person" size={18} />}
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

			<main id="views">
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

				{tabs.tabs.map((tab) => (
					<TabPage
						key={tab.id}
						tab={tab}
						active={tab.id === tabs.activeId}
						controller={controller}
						state={state}
						onFrame={(frame) => frames.current.set(tab.id, frame)}
						onLoaded={onLoaded}
						onNavigate={(url) => go(tab.id, url)}
						onOpenInternal={openInternal}
						shortcuts={shortcutsFor(state)}
						recent={recentFor(state)}
						change={change}
						onReplaceState={replaceState}
						account={account}
						isAdmin={isAdmin}
						onSignIn={() => setAccountOpen(true)}
						onSignOut={signOut}
						onDeleteAccount={deleteAccount}
						onOpenAdmin={() => openInternal("admin")}
						onOpenHistoryUrl={(url) => go(tab.id, url)}
					/>
				))}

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

			{menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}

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
		</div>
	);
}

// A small menu at the mouse position. Closes on any click outside it.
function ContextMenu({ x, y, items, onClose }) {
	return (
		<div className="ctx-menu" style={{ left: x, top: y }} onClick={(e) => e.stopPropagation()}>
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
	onFrame,
	onLoaded,
	onNavigate,
	onOpenInternal,
	shortcuts,
	recent,
	change,
	onReplaceState,
	account,
	isAdmin,
	onSignIn,
	onSignOut,
	onDeleteAccount,
	onOpenAdmin,
	onOpenHistoryUrl,
}) {
	const iframeRef = useRef(null);
	const [frame, setFrame] = useState(null);
	const lastUrl = useRef("");
	const [query, setQuery] = useState("");
	const isInternal = tab.url.startsWith("mathlab://");
	const page = isInternal ? tab.url.slice("mathlab://".length) : null;

	const [pageError, setPageError] = useState(null);

	// After a bypass code unblocks this site, load it.
	useEffect(() => {
		const onUnblock = () => {
			if (!frame || !tab.url || tab.url.startsWith("mathlab://") || blockedHostOf(tab.url)) return;
			lastUrl.current = tab.url;
			setPageError(null);
			frame.go(tab.url);
		};
		window.addEventListener("mathlab-unblocked", onUnblock);
		return () => window.removeEventListener("mathlab-unblocked", onUnblock);
	}, [frame, tab.url]);

	// Create the Scramjet frame once the proxy is ready.
	useEffect(() => {
		if (!controller || !iframeRef.current) return;
		const created = controller.createFrame(iframeRef.current);
		onFrame(created);
		setFrame(created);
	}, [controller]);

	// Load the tab's web address whenever it changes.
	useEffect(() => {
		if (!frame || !tab.url || isInternal || lastUrl.current === tab.url || blockedHostOf(tab.url)) return;
		lastUrl.current = tab.url;
		setPageError(null);
		frame.go(tab.url);
	}, [frame, tab.url]);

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
					const name = rawName || a.href.split("/").pop().split("?")[0] || "file";
					try { window.parent.postMessage({ type: "mathlab-download", name, url: a.href }, "*"); } catch {}
				}, true);
			}
		} catch {}
	}

	const showWeb = active && !!tab.url && !isInternal;
	const showNewTab = active && !tab.url;
	const showInternal = active && isInternal;

	return (
		<>
			<iframe ref={iframeRef} title="Page" onLoad={handleLoad} className={showWeb ? "active" : ""} />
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
				<div className="landing active">
					<div className="landing-hero">
						<ClockGreeting />

						<div className="landing-logo" role="img" aria-label="MathLab">
							<svg xmlns="http://www.w3.org/2000/svg" width="300" height="68" viewBox="0 0 300 68">
								<text x="150" y="50" textAnchor="middle" fontFamily="Segoe UI, system-ui, sans-serif" fontSize="48" fontWeight="600" letterSpacing="-0.5">
									<tspan fill="#e8eaed">Math</tspan>
									<tspan fill="#8ab4f8">Lab</tspan>
								</text>
							</svg>
						</div>

						<form
							className="landing-search"
							autoComplete="off"
							onSubmit={(e) => {
								e.preventDefault();
								if (query.trim()) onNavigate(query);
							}}
						>
							<Icon name="search" size={20} />
							<input type="text" placeholder="Search or enter an address" spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search or enter an address" />
							<button type="submit" className="landing-go" aria-label="Go">
								<Icon name="forward" size={18} />
							</button>
						</form>

						{shortcuts.length > 0 && (
							<div className="landing-links">
								{shortcuts.map((site) => (
									<SiteLink key={site.url} site={site} onOpen={() => onNavigate(site.url)} />
								))}
							</div>
						)}
						{recent.length > 0 && (
							<>
								<h3 className="landing-section">Recently visited</h3>
								<div className="landing-links">
									{recent.map((site) => (
										<SiteLink key={site.url} site={site} onOpen={() => onNavigate(site.url)} />
									))}
								</div>
							</>
						)}
					</div>

					<button className="landing-customize" onClick={() => onOpenInternal("settings")}>
						<Icon name="settings" size={16} />
						<span>Customize</span>
					</button>
				</div>
			)}
			{showInternal && (
				<div className="internal active">
					{page !== "chat" && (
						<div className="internal-header">
							<h1>{INTERNAL[page]}</h1>
						</div>
					)}
					{page === "settings" && (
						<Settings
							state={state}
							account={account}
							isAdmin={isAdmin}
							onChange={change}
							onReplaceState={onReplaceState}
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
					{CUSTOM_PAGES[page] && <CustomPage data={CUSTOM_PAGES[page]} onOpen={(url) => onNavigate(url)} controller={controller} />}
					{page === "extensions" && <Extensions state={state} account={account} change={change} onSignIn={onSignIn} />}
					{page === "chat" && <ChatV2App windowId="browser-chat" />}
					{page === "messages" && <DirectMessages account={account} />}
				</div>
			)}
		</>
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
