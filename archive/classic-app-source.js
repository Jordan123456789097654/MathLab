import LibcurlClient from "@mercuryworkshop/libcurl-transport";

// Loaded as classic scripts in index.html before this module runs.
const { Controller } = $scramjetController;
const { defaultConfigDev, unrewriteUrl } = $scramjet;

const MAX_LOG_ENTRIES = 1000;
const MAX_HISTORY = 2000;
const MAX_CLOSED = 25;
const NEW_TAB_TITLE = "New Tab";
const LOCAL_KEY = "scramjet-state-v1";
const SAVE_DELAY_MS = 800;
const INTERNAL_PREFIX = "mathlab://";
const INTERNAL_TITLES = {
	settings: "Settings",
	history: "History",
	bookmarks: "Bookmarks",
	extensions: "Extensions",
	admin: "Admin",
};
const ZOOM_LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

const SEARCH_ENGINES = {
	duckduckgo: { name: "DuckDuckGo", template: "https://duckduckgo.com/?q=%s" },
	bing: { name: "Bing", template: "https://www.bing.com/search?q=%s" },
	brave: { name: "Brave Search", template: "https://search.brave.com/search?q=%s" },
	wikipedia: { name: "Wikipedia", template: "https://en.wikipedia.org/w/index.php?search=%s" },
};

const DEFAULT_BOOKMARKS = [
	{ title: "YouTube", url: "https://www.youtube.com/" },
	{ title: "Wikipedia", url: "https://en.wikipedia.org/" },
	{ title: "Reddit", url: "https://www.reddit.com/" },
	{ title: "Example", url: "https://example.com/" },
];

// The four sample bookmarks used to be added to every new browser. Detect that exact set.
function isSampleBookmarks(list) {
	if (list.length !== DEFAULT_BOOKMARKS.length) return false;
	return DEFAULT_BOOKMARKS.every((sample) => list.some((b) => b && b.url === sample.url));
}

const PERMISSION_TEXT = {
	"run-script": "run scripts on matching sites",
	"inject-css": "change how matching sites look",
	storage: "save its own data to your account",
};

const ICON = {
	globe: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26zm.81 2h2.95a15.65 15.65 0 0 0 1.38 3.56A8.03 8.03 0 0 1 5.07 16zM8 8H5.07a8.03 8.03 0 0 1 4.33-3.56A15.65 15.65 0 0 0 8 8zm4 11.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.8 14.8 0 0 1 0-4h4.68a14.8 14.8 0 0 1 0 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38z"/></svg>',
	close: '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
	search: '<svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>',
	trash: '<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>',
	person: '<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>',
	incognito: '<svg viewBox="0 0 24 24"><path d="M12 4C7.03 4 3 8.03 3 13v3h5l1-2h6l1 2h5v-3c0-4.97-4.03-9-9-9zm-4 9a2 2 0 1 1 0-.01V13zm8 0a2 2 0 1 1 0-.01V13z"/></svg>',
	brand: '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#202124"/><text x="32" y="44" text-anchor="middle" font-family="Segoe UI, system-ui, sans-serif" font-size="30" font-weight="700"><tspan fill="#e8eaed">M</tspan><tspan fill="#8ab4f8">L</tspan></text></svg>',
	pin: '<svg viewBox="0 0 24 24"><path d="M16 9V4h1V2H7v2h1v5l-2 3v2h5v6l1 1 1-1v-6h5v-2l-2-3z"/></svg>',
};

const $ = (id) => document.getElementById(id);
const ui = {
	tabs: $("tabs"),
	tabSearch: $("tab-search"),
	newTab: $("new-tab"),
	back: $("back"),
	forward: $("forward"),
	reload: $("reload"),
	home: $("home"),
	omniboxForm: $("omnibox-form"),
	address: $("address"),
	suggest: $("suggest"),
	incognitoChip: $("incognito-chip"),
	zoomChip: $("zoom-chip"),
	star: $("star"),
	extensions: $("extensions"),
	avatar: $("avatar"),
	menuBtn: $("menu-btn"),
	menu: $("menu"),
	menuAccount: $("menu-account"),
	zoomReset: document.querySelector('[data-action="zoom-reset"]'),
	bookmarks: $("bookmarks"),
	views: $("views"),
	findbar: $("findbar"),
	findInput: $("find-input"),
	findPrev: $("find-prev"),
	findNext: $("find-next"),
	findClose: $("find-close"),
	devtools: $("devtools"),
	resize: $("resize"),
	closeDev: $("close-dev"),
	clearLogs: $("clear-logs"),
	levels: $("levels"),
	filter: $("filter"),
	logs: $("logs"),
	evalForm: $("eval-form"),
	evalInput: $("eval-input"),
	status: $("status-bar"),
	modal: $("account-modal"),
	accountSignedOut: $("account-signed-out"),
	accountSignedIn: $("account-signed-in"),
	accountEmail: $("account-email"),
	emailForm: $("email-form"),
	emailInput: $("email-input"),
	sendCode: $("send-code"),
	codeForm: $("code-form"),
	codeEmail: $("code-email"),
	codeInput: $("code-input"),
	changeEmail: $("change-email"),
	verifyCode: $("verify-code"),
	accountError: $("account-error"),
	signOut: $("sign-out"),
	accountClose: $("account-close"),
};

// ---------- DOM helper ----------

function h(tag, props = {}, ...children) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(props)) {
		if (value === undefined || value === null || value === false) continue;
		if (key === "class") node.className = value;
		else if (key === "text") node.textContent = value;
		else if (key === "html") node.innerHTML = value;
		else if (key === "value") node.value = value;
		else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
		else node.setAttribute(key, value === true ? "" : value);
	}
	for (const child of children.flat()) {
		if (child === null || child === undefined || child === false) continue;
		node.append(child instanceof Node ? child : document.createTextNode(String(child)));
	}
	return node;
}

// ---------- state: saved locally, and on the server when signed in ----------

function defaultState() {
	return {
		settings: {
			searchEngine: "duckduckgo",
			homepage: "",
			showBookmarksBar: true,
			showHomeButton: true,
			onStartup: "session",
			accent: "blue",
			saveHistory: true,
			rememberTabs: true,
			searchSuggestions: true,
		},
		bookmarks: [],
		history: [],
		session: [],
		installed: {},
		extensionData: {},
		zoom: {},
	};
}

function mergeState(raw) {
	const base = defaultState();
	if (!raw || typeof raw !== "object") return base;
	const obj = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
	return {
		settings: { ...base.settings, ...obj(raw.settings) },
		bookmarks: Array.isArray(raw.bookmarks) && !isSampleBookmarks(raw.bookmarks) ? raw.bookmarks : [],
		history: Array.isArray(raw.history) ? raw.history.slice(0, MAX_HISTORY) : [],
		session: Array.isArray(raw.session) ? raw.session : [],
		installed: obj(raw.installed),
		extensionData: obj(raw.extensionData),
		zoom: obj(raw.zoom),
	};
}

function loadLocalState() {
	try {
		return mergeState(JSON.parse(localStorage.getItem(LOCAL_KEY)));
	} catch {
		return defaultState();
	}
}

let state = loadLocalState();
let account = null;
let saveTimer = null;

function saveState() {
	try {
		localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
	} catch {}
	if (account) {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(pushRemote, SAVE_DELAY_MS);
	}
}

async function pushRemote() {
	try {
		await api("PUT", "/api/state", { state });
	} catch (err) {
		setStatus("Could not save to your account: " + err.message);
	}
}

async function api(method, url, body) {
	const res = await fetch(url, {
		method,
		credentials: "same-origin",
		headers: body ? { "Content-Type": "application/json" } : {},
		body: body ? JSON.stringify(body) : undefined,
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
	return data;
}

function setStatus(text) {
	ui.status.textContent = text;
}

// ---------- console ----------

function pushLog(tab, level, text) {
	const entry = { level, text, time: new Date() };
	tab.logs.push(entry);
	if (tab.logs.length > MAX_LOG_ENTRIES) tab.logs.shift();
	if (tab.id === activeId && !ui.devtools.hidden && matchesFilter(entry)) {
		ui.logs.querySelector(".empty")?.remove();
		ui.logs.append(renderLog(entry));
		ui.logs.scrollTop = ui.logs.scrollHeight;
	}
}

function formatValue(value) {
	if (typeof value === "string") return value;
	if (value instanceof Error) return value.stack || value.message;
	if (value === undefined) return "undefined";
	try {
		const json = JSON.stringify(value, null, 2);
		if (json !== undefined) return json;
	} catch {}
	return String(value);
}

function matchesFilter(entry) {
	const level = ui.levels.value;
	if (level === "log" && !["log", "info", "debug", "input", "result"].includes(entry.level)) return false;
	if (level === "warn" && entry.level !== "warn") return false;
	if (level === "error" && entry.level !== "error") return false;
	const query = ui.filter.value.trim().toLowerCase();
	return !query || entry.text.toLowerCase().includes(query);
}

function renderLog(entry) {
	return h(
		"div",
		{ class: "log " + entry.level },
		h("span", { class: "time", text: entry.time.toLocaleTimeString() }),
		h("span", { text: entry.text })
	);
}

function renderLogs() {
	ui.logs.replaceChildren();
	const tab = activeTab();
	const visible = tab ? tab.logs.filter(matchesFilter) : [];
	if (visible.length === 0) {
		ui.logs.append(
			h("div", {
				class: "log empty",
				text: tab && pageKind(tab) === "web" ? "No console messages match." : "Open a page to see its console.",
			})
		);
		return;
	}
	for (const entry of visible) ui.logs.append(renderLog(entry));
	ui.logs.scrollTop = ui.logs.scrollHeight;
}

// Wraps the page's console and error events so they show up in the panel.
function hookPage(tab) {
	let win;
	try {
		win = tab.iframe.contentWindow;
		if (!win || !win.console) return;
	} catch {
		return;
	}
	for (const level of ["log", "info", "warn", "error", "debug"]) {
		const original = win.console[level];
		if (typeof original !== "function") continue;
		win.console[level] = function (...args) {
			pushLog(tab, level, args.map(formatValue).join(" "));
			return original.apply(this, args);
		};
	}
	win.addEventListener("error", (event) => {
		pushLog(tab, "error", event.message || String(event.error));
	});
	win.addEventListener("unhandledrejection", (event) => {
		pushLog(tab, "error", "Uncaught (in promise) " + formatValue(event.reason));
	});
}

function runEval(code) {
	const tab = activeTab();
	if (!tab || pageKind(tab) !== "web") return;
	pushLog(tab, "input", "> " + code);
	try {
		const result = tab.iframe.contentWindow.eval(code);
		pushLog(tab, "result", "← " + formatValue(result));
	} catch (err) {
		pushLog(tab, "error", String(err && err.message ? err.message : err));
	}
}

// ---------- tabs ----------

let nextTabId = 1;
let activeId = null;
let controller = null;
let dragId = null;
const tabs = [];
const closedTabs = [];

function activeTab() {
	return tabs.find((t) => t.id === activeId) ?? null;
}

// "web" for proxied sites, "internal" for mathlab:// pages, "newtab" for a blank tab.
function pageKind(tab) {
	if (!tab.url) return "newtab";
	if (tab.url.startsWith(INTERNAL_PREFIX)) return "internal";
	return "web";
}

function toUrl(input) {
	const value = input.trim();
	if (/^https?:\/\//i.test(value)) return value;
	if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(value)) return "https://" + value;
	const engine = SEARCH_ENGINES[state.settings.searchEngine] ?? SEARCH_ENGINES.duckduckgo;
	return engine.template.replace("%s", encodeURIComponent(value));
}

function createTab(url, opts = {}) {
	const iframe = h("iframe", { title: "Page" });
	const tab = {
		id: nextTabId++,
		iframe,
		ntp: null,
		internalEl: h("div", { class: "internal" }),
		frame: controller.createFrame(iframe),
		title: NEW_TAB_TITLE,
		url: "",
		favicon: "",
		loading: false,
		pinned: false,
		incognito: !!opts.incognito,
		logs: [],
	};
	tab.ntp = buildNewTabPage(tab);
	iframe.addEventListener("load", () => onPageLoad(tab));
	ui.views.append(iframe, tab.ntp, tab.internalEl);
	tabs.push(tab);

	activate(tab.id);
	if (url) navigate(tab, url);
	persistSession();
	return tab;
}

function showPanel(tab) {
	const kind = pageKind(tab);
	const active = tab.id === activeId;
	tab.iframe.classList.toggle("active", active && kind === "web");
	tab.ntp.classList.toggle("active", active && kind === "newtab");
	tab.internalEl.classList.toggle("active", active && kind === "internal");
}

function onPageLoad(tab) {
	tab.loading = false;
	if (pageKind(tab) !== "web") return;

	let href = "";
	try {
		href = tab.iframe.contentWindow.location.href;
	} catch {
		href = "";
	}

	if (href && href !== "about:blank") {
		try {
			tab.url = unrewriteUrl(href, tab.frame.context);
		} catch {
			tab.url = href;
		}
		try {
			tab.title = tab.iframe.contentDocument.title || tab.url;
		} catch {
			tab.title = tab.url;
		}
		tab.favicon = readFavicon(tab);
		hookPage(tab);
		recordHistory(tab);
		applyZoom(tab, state.zoom[hostOf(tab.url)] ?? 1, false);
		runExtensions(tab);
	}

	renderTabs();
	if (tab.id === activeId) syncChrome();
	persistSession();
}

// Favicon URLs in a proxied page are already rewritten, so they load through the service worker.
function readFavicon(tab) {
	try {
		const link = tab.iframe.contentDocument.querySelector('link[rel~="icon"]');
		return link ? link.href : "";
	} catch {
		return "";
	}
}

function recordHistory(tab) {
	if (tab.incognito || !state.settings.saveHistory) return;
	const last = state.history[0];
	if (last && last.url === tab.url) return;
	state.history.unshift({ title: tab.title, url: tab.url, time: Date.now() });
	if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
	saveState();
}

function navigate(tab, input) {
	const value = input.trim();
	if (!value) return;
	const internal = value.match(/^(?:mathlab|scramjet|chrome):\/\/(\w+)\/?$/i);
	if (internal && INTERNAL_TITLES[internal[1].toLowerCase()]) {
		openInternal(tab, internal[1].toLowerCase());
		return;
	}
	if (INTERNAL_TITLES[value.toLowerCase()]) {
		openInternal(tab, value.toLowerCase());
		return;
	}

	const target = toUrl(value);
	tab.url = target;
	tab.title = target;
	tab.favicon = "";
	tab.loading = true;
	tab.frame.go(target);
	finishNavigation(tab);
}

function openInternal(tab, page) {
	tab.url = INTERNAL_PREFIX + page;
	tab.title = INTERNAL_TITLES[page];
	tab.favicon = "";
	tab.loading = false;
	renderInternal(tab);
	finishNavigation(tab);
}

function goHome(tab) {
	const homepage = state.settings.homepage.trim();
	if (homepage) {
		navigate(tab, homepage);
		return;
	}
	tab.url = "";
	tab.title = NEW_TAB_TITLE;
	tab.favicon = "";
	tab.loading = false;
	finishNavigation(tab);
}

function finishNavigation(tab) {
	showPanel(tab);
	renderTabs();
	if (tab.id === activeId) syncChrome();
	persistSession();
}

function activate(id) {
	activeId = id;
	for (const tab of tabs) showPanel(tab);
	renderTabs();
	syncChrome();
	renderLogs();
	persistSession();
}

function closeTab(id) {
	const index = tabs.findIndex((t) => t.id === id);
	if (index === -1) return;
	const [tab] = tabs.splice(index, 1);
	if (tab.url && !tab.incognito) {
		closedTabs.unshift({ url: tab.url, title: tab.title });
		if (closedTabs.length > MAX_CLOSED) closedTabs.length = MAX_CLOSED;
	}
	tab.iframe.remove();
	tab.ntp.remove();
	tab.internalEl.remove();

	if (tabs.length === 0) {
		createTab();
		return;
	}
	if (id === activeId) {
		activate(tabs[Math.min(index, tabs.length - 1)].id);
	} else {
		renderTabs();
		persistSession();
	}
}

function reopenClosedTab() {
	const entry = closedTabs.shift();
	if (!entry) return;
	createTab(entry.url);
}

function pinTab(tab) {
	tab.pinned = !tab.pinned;
	tabs.sort((a, b) => Number(b.pinned) - Number(a.pinned));
	renderTabs();
	persistSession();
}

// Moves a tab in the strip. Pinned and unpinned tabs stay in their own sections.
function moveTab(fromId, toId) {
	const from = tabs.find((t) => t.id === fromId);
	const to = tabs.find((t) => t.id === toId);
	if (!from || !to || from === to || from.pinned !== to.pinned) return;
	const fromIndex = tabs.indexOf(from);
	const toIndex = tabs.indexOf(to);
	tabs.splice(fromIndex, 1);
	let insertAt = tabs.indexOf(to);
	if (fromIndex < toIndex) insertAt += 1;
	tabs.splice(insertAt, 0, from);
	renderTabs();
	persistSession();
}

// Saves open tabs for the next visit. Incognito tabs are never saved.
function persistSession() {
	state.session = tabs
		.filter((tab) => !tab.incognito && state.settings.rememberTabs)
		.map((tab) => ({ url: tab.url, title: tab.title, pinned: tab.pinned, active: tab.id === activeId }));
	saveState();
}

function renderTabs() {
	ui.tabs.replaceChildren();
	for (const tab of tabs) {
		const favicon = h("span", { class: "favicon" });
		if (tab.incognito) {
			favicon.innerHTML = ICON.incognito;
		} else if (tab.loading) {
			favicon.append(h("span", { class: "spinner" }));
		} else if (tab.favicon) {
			const img = h("img", { src: tab.favicon, alt: "" });
			img.addEventListener("error", () => {
				img.remove();
				favicon.innerHTML = ICON.globe;
			});
			favicon.append(img);
		} else if (pageKind(tab) === 'web') {
			favicon.append(siteIcon(tab.url, 'favicon-img'));
		} else {
			favicon.innerHTML = pageKind(tab) === 'newtab' ? ICON.brand : ICON.globe;
		}

		const classes = ["tab"];
		if (tab.id === activeId) classes.push("active");
		if (tab.pinned) classes.push("pinned");
		if (tab.incognito) classes.push("incognito");

		const children = [favicon];
		if (!tab.pinned) {
			children.push(
				h("span", { class: "title", text: tab.title }),
				h("button", {
					class: "close",
					type: "button",
					title: "Close tab (Ctrl+W)",
					html: ICON.close,
					onclick: (event) => {
						event.stopPropagation();
						closeTab(tab.id);
					},
				})
			);
		}

		const item = h(
			"div",
			{
				class: classes.join(" "),
				role: "tab",
				title: tab.title,
				draggable: "true",
				onclick: () => activate(tab.id),
				onmousedown: (event) => {
					if (event.button === 1) closeTab(tab.id);
				},
				oncontextmenu: (event) => {
					event.preventDefault();
					showTabMenu(tab, event.clientX, event.clientY);
				},
				ondragstart: (event) => {
					dragId = tab.id;
					event.dataTransfer.effectAllowed = "move";
					event.dataTransfer.setData("text/plain", String(tab.id));
				},
				ondragover: (event) => {
					if (dragId !== null) event.preventDefault();
				},
				ondrop: (event) => {
					event.preventDefault();
					moveTab(dragId, tab.id);
					dragId = null;
				},
				ondragend: () => {
					dragId = null;
				},
			},
			...children
		);
		ui.tabs.append(item);
	}
}

function showTabMenu(tab, x, y) {
	const isWeb = pageKind(tab) === "web";
	showMenu(x, y, [
		{ label: "New tab", hint: "Ctrl+T", run: () => createTab() },
		{ label: "Duplicate", disabled: !tab.url, run: () => createTab(tab.url) },
		{ label: "Reload", disabled: !isWeb, run: () => tab.frame.reload() },
		"-",
		{ label: tab.pinned ? "Unpin" : "Pin", run: () => pinTab(tab) },
		"-",
		{ label: "Close", hint: "Ctrl+W", run: () => closeTab(tab.id) },
		{ label: "Close other tabs", disabled: tabs.length < 2, run: () => closeOthers(tab) },
		{ label: "Reopen closed tab", hint: "Ctrl+Shift+T", disabled: closedTabs.length === 0, run: reopenClosedTab },
	]);
}

function closeOthers(keep) {
	for (const tab of [...tabs]) {
		if (tab !== keep && !tab.pinned) closeTab(tab.id);
	}
	activate(keep.id);
}

// Tab search: lists every open tab.
function showTabSearch() {
	const rect = ui.tabSearch.getBoundingClientRect();
	showMenu(
		rect.left,
		rect.bottom + 4,
		tabs.map((tab) => ({
			label: (tab.incognito ? "Incognito · " : "") + tab.title,
			run: () => activate(tab.id),
		}))
	);
}

// ---------- context menu ----------

let openMenu = null;

function showMenu(x, y, items) {
	hideMenus();
	const menu = h(
		"div",
		{ class: "ctx-menu", role: "menu" },
		items.map((item) =>
			item === "-"
				? h("hr")
				: h(
						"button",
						{
							type: "button",
							disabled: item.disabled ? true : null,
							onclick: () => {
								hideMenus();
								item.run();
							},
						},
						h("span", { text: item.label }),
						item.hint ? h("span", { class: "hint", text: item.hint }) : null
				  )
		)
	);
	document.body.append(menu);
	const maxX = window.innerWidth - menu.offsetWidth - 8;
	const maxY = window.innerHeight - menu.offsetHeight - 8;
	menu.style.left = Math.max(8, Math.min(x, maxX)) + "px";
	menu.style.top = Math.max(8, Math.min(y, maxY)) + "px";
	openMenu = menu;
}

function hideMenus() {
	openMenu?.remove();
	openMenu = null;
}

// Keeps the toolbar, omnibox, bookmark star and window title in step with the active tab.
function syncChrome() {
	const tab = activeTab();
	const kind = tab ? pageKind(tab) : "newtab";
	const hasPage = kind !== "newtab";
	ui.back.disabled = kind !== "web";
	ui.forward.disabled = kind !== "web";
	ui.reload.disabled = !hasPage;
	ui.home.disabled = !tab;
	ui.star.disabled = kind !== "web";
	ui.incognitoChip.hidden = !tab?.incognito;

	const zoom = tab?.zoom ?? 1;
	ui.zoomChip.hidden = kind !== "web" || zoom === 1;
	ui.zoomChip.textContent = Math.round(zoom * 100) + "%";
	if (ui.zoomReset) ui.zoomReset.textContent = Math.round(zoom * 100) + "%";

	const bookmarked = !!tab && kind === "web" && state.bookmarks.some((b) => b.url === tab.url);
	ui.star.classList.toggle("on", bookmarked);
	if (document.activeElement !== ui.address) {
		ui.address.value = tab?.url ?? "";
	}
	document.title = tab && hasPage ? tab.title + " - MathLab" : NEW_TAB_TITLE + " - MathLab";
}

function applyChromeSettings() {
	applyAccent();
	ui.home.hidden = !state.settings.showHomeButton;
	renderBookmarksBar();
	syncChrome();
}

function toggleBookmark() {
	const tab = activeTab();
	if (!tab || pageKind(tab) !== "web") return;
	const index = state.bookmarks.findIndex((b) => b.url === tab.url);
	if (index === -1) {
		state.bookmarks.push({ title: tab.title, url: tab.url });
	} else {
		state.bookmarks.splice(index, 1);
	}
	saveState();
	renderBookmarksBar();
	syncChrome();
	renderInternalForActive();
}

function renderBookmarksBar() {
	ui.bookmarks.replaceChildren();
	ui.bookmarks.hidden = !state.settings.showBookmarksBar;
	for (const bookmark of state.bookmarks) {
		ui.bookmarks.append(
			h(
				"button",
				{
					type: "button",
					class: "bookmark",
					title: bookmark.url,
					onclick: () => {
						const tab = activeTab();
						if (tab) navigate(tab, bookmark.url);
					},
				},
				siteIcon(bookmark.url, 'favicon-img'),
				bookmark.title || bookmark.url
			)
		);
	}
}

// Site icons come from the server, so the browser never contacts the site itself.
// Signed-out users, and sites without an icon, get the fallback.
function siteIcon(url, cls, fallbackHtml = ICON.globe) {
	const host = hostOf(url);
	const fallback = () => h("span", { class: cls + " fallback", style: "width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;flex:none;", html: fallbackHtml.replace("<svg ", '<svg width="16" height="16" ') });
	if (!host) return fallback();
	const img = h("img", { class: cls, style: "width:16px;height:16px;object-fit:contain;flex:none;", src: "/api/favicon?host=" + encodeURIComponent(host), alt: "" });
	img.addEventListener("error", () => img.replaceWith(fallback()));
	return img;
}

// Shortcut tile on the new-tab page: the site's icon, or the letter if there is none.
function siteTile(bookmark, letter) {
	const letterTile = () => h("span", { class: "tile", style: "color:" + tileColor(letter), text: letter });
	const host = hostOf(bookmark.url);
	if (!host) return letterTile();
	const img = h("img", { class: "tile", style: "padding:10px;object-fit:contain;", src: "/api/favicon?host=" + encodeURIComponent(host), alt: "" });
	img.addEventListener("error", () => img.replaceWith(letterTile()));
	return img;
}

// ---------- zoom and find ----------

function hostOf(url) {
	try {
		return new URL(url).hostname.toLowerCase();
	} catch {
		return "";
	}
}

// Zooms the page's document. Remembers the level per site unless the tab is incognito.
function applyZoom(tab, zoom, remember = true) {
	tab.zoom = zoom;
	try {
		tab.iframe.contentDocument.documentElement.style.zoom = String(zoom);
	} catch {}
	const host = hostOf(tab.url);
	if (remember && host && !tab.incognito) {
		if (zoom === 1) delete state.zoom[host];
		else state.zoom[host] = zoom;
		saveState();
	}
	syncChrome();
}

function stepZoom(direction) {
	const tab = activeTab();
	if (!tab || pageKind(tab) !== "web") return;
	const current = tab.zoom ?? 1;
	let index = ZOOM_LEVELS.findIndex((z) => z >= current - 0.001);
	if (index === -1) index = ZOOM_LEVELS.length - 1;
	const next = ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index + direction))];
	applyZoom(tab, next);
}

function openFind() {
	ui.findbar.hidden = false;
	ui.findInput.focus();
	ui.findInput.select();
}

function closeFind() {
	ui.findbar.hidden = true;
}

function findInPage(backwards = false) {
	const tab = activeTab();
	const query = ui.findInput.value;
	if (!tab || pageKind(tab) !== "web" || !query) return;
	try {
		tab.iframe.contentWindow.find(query, false, backwards, true);
	} catch {}
}

// ---------- address bar suggestions ----------

let suggestItems = [];
let suggestIndex = -1;

function renderSuggest() {
	const q = ui.address.value.trim().toLowerCase();
	suggestItems = [];
	if (q && state.settings.searchSuggestions && document.activeElement === ui.address) {
		const seen = new Set();
		for (const item of [...state.bookmarks, ...state.history]) {
			if (suggestItems.length >= 6) break;
			if (seen.has(item.url)) continue;
			if (item.url.toLowerCase().includes(q) || (item.title || "").toLowerCase().includes(q)) {
				seen.add(item.url);
				suggestItems.push({ title: item.title || item.url, url: item.url });
			}
		}
		suggestItems.unshift({ title: `Search for "${ui.address.value.trim()}"`, url: ui.address.value.trim(), search: true });
	}
	suggestIndex = -1;
	ui.suggest.replaceChildren(
		...suggestItems.map((item, index) =>
			h(
				"div",
				{
					class: "suggest-row",
					onmousedown: (event) => {
						event.preventDefault();
						chooseSuggestion(index);
					},
				},
				item.search ? h("span", { class: "suggest-kind", html: ICON.search }) : siteIcon(item.url, 'favicon-img suggest-kind'),
				h("span", { class: "suggest-title", text: item.title }),
				item.search ? null : h("span", { class: "suggest-url", text: item.url })
			)
		)
	);
	ui.suggest.hidden = suggestItems.length === 0 || document.activeElement !== ui.address;
}

function highlightSuggest() {
	[...ui.suggest.children].forEach((row, i) => row.classList.toggle("active", i === suggestIndex));
}

function chooseSuggestion(index) {
	const item = suggestItems[index];
	const tab = activeTab();
	if (!item || !tab) return;
	ui.suggest.hidden = true;
	navigate(tab, item.search ? ui.address.value.trim() : item.url);
	ui.address.blur();
}

// ---------- new tab page ----------

// Shortcuts on the new-tab page: your bookmarks, or the most-visited sites when you have none.
function newTabSites() {
	if (state.bookmarks.length > 0) return state.bookmarks.slice(0, 8);
	const counts = new Map();
	for (const item of state.history) {
		const entry = counts.get(item.url) ?? { title: item.title || item.url, url: item.url, count: 0 };
		entry.count++;
		counts.set(item.url, entry);
	}
	return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 8);
}

function tileColor(text) {
	let hash = 0;
	for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
	return `hsl(${hash % 360} 70% 70%)`;
}

function buildNewTabPage(tab) {
	const input = h("input", { type: "text", placeholder: "Search or type a URL", spellcheck: false });
	const form = h(
		"form",
		{
			class: "ntp-search",
			autocomplete: "off",
			onsubmit: (event) => {
				event.preventDefault();
				if (input.value.trim()) navigate(tab, input.value);
			},
		},
		h("span", { html: ICON.search }),
		input
	);

	const grid = h("div", { class: "ntp-shortcuts" });
	for (const bookmark of newTabSites()) {
		const letter = (bookmark.title || bookmark.url).charAt(0).toUpperCase();
		grid.append(
			h(
				"button",
				{ type: "button", class: "shortcut", onclick: () => navigate(tab, bookmark.url) },
				siteTile(bookmark, letter),
				h("span", { text: bookmark.title || bookmark.url })
			)
		);
	}

	// Inline SVG so the logo shows even if the server cannot serve .svg files.
	const logo = h("div", {
		class: "ntp-logo",
		role: "img",
		"aria-label": "MathLab",
		html: '<svg xmlns="http://www.w3.org/2000/svg" width="284" height="64" viewBox="0 0 284 64"><text x="142" y="48" text-anchor="middle" font-family="Segoe UI, system-ui, sans-serif" font-size="44" font-weight="600" letter-spacing="-0.5"><tspan fill="#e8eaed">Math</tspan><tspan fill="#8ab4f8">Lab</tspan></text></svg>',
	});
	return h("div", { class: "ntp" }, logo, form, grid);
}

// ---------- internal pages ----------

function renderInternalForActive() {
	const tab = activeTab();
	if (tab && pageKind(tab) === "internal") renderInternal(tab);
}

function renderInternal(tab) {
	const page = tab.url.slice(INTERNAL_PREFIX.length);
	const builders = {
		settings: buildSettings,
		history: buildHistory,
		bookmarks: buildBookmarks,
		extensions: buildExtensions,
		admin: buildAdmin,
	};
	const body = (builders[page] ?? buildSettings)();
	tab.internalEl.replaceChildren(
		h("div", { class: "internal-header" }, h("h1", { text: INTERNAL_TITLES[page] ?? "Settings" })),
		body
	);
	tab.title = INTERNAL_TITLES[page] ?? tab.title;
	renderTabs();
	if (tab.id === activeId) syncChrome();
}

function setting(label, hint, control) {
	return h(
		"div",
		{ class: "setting" },
		h("div", {}, h("div", { class: "label", text: label }), hint ? h("div", { class: "hint", text: hint }) : null),
		control
	);
}

function toggle(initial, onChange) {
	const el = h("button", {
		type: "button",
		class: "toggle" + (initial ? " on" : ""),
		role: "switch",
		"aria-checked": String(initial),
	});
	el.addEventListener("click", () => {
		const next = !el.classList.contains("on");
		el.classList.toggle("on", next);
		el.setAttribute("aria-checked", String(next));
		onChange(next);
	});
	return el;
}

function exportData() {
	const blob = new Blob(
		[JSON.stringify({ format: "mathlab-export", version: 1, exportedAt: new Date().toISOString(), state }, null, 2)],
		{ type: "application/json" }
	);
	const url = URL.createObjectURL(blob);
	const link = h("a", { href: url, download: `mathlab-export-${new Date().toISOString().slice(0, 10)}.json` });
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importDataFromFile() {
	const input = h("input", { type: "file", accept: "application/json,.json" });
	input.addEventListener("change", async () => {
		const file = input.files[0];
		if (!file) return;
		try {
			const data = JSON.parse(await file.text());
			if (!["mathlab-export", "scramjet-export"].includes(data.format) || !data.state) throw new Error("This is not a MathLab export file.");
			state = mergeState(data.state);
			saveState();
			applyChromeSettings();
			renderInternalForActive();
			alert("Imported.");
		} catch (err) {
			alert("Import failed: " + err.message);
		}
	});
	input.click();
}

async function deleteAccount() {
	if (!account) return;
	if (!confirm(`Delete the account ${account}? Your saved history, bookmarks, settings and published extensions will be removed from the server. This cannot be undone.`)) return;
	try {
		await api("DELETE", "/api/account");
	} catch (err) {
		alert(err.message);
		return;
	}
	account = null;
	clearTimeout(saveTimer);
	renderAccount();
	renderInternalForActive();
	setStatus("Account deleted.");
}

function buildSettings() {
	const section = (title, ...rows) => h("section", { class: "internal-section" }, h("h2", { text: title }), ...rows);

	const accountRow = setting(
		account ? "Signed in" : "Not signed in",
		account ? account : "Sign in to save your history, bookmarks and settings to your account.",
		h("button", {
			type: "button",
			class: "button",
			text: account ? "Sign out" : "Sign in",
			onclick: () => (account ? signOut() : openAccountDialog()),
		})
	);

	const startup = h(
		"select",
		{ onchange: (event) => ((state.settings.onStartup = event.target.value), saveState()) },
		h("option", { value: "session", text: "Continue where you left off", selected: state.settings.onStartup === "session" }),
		h("option", { value: "newtab", text: "Open the New Tab page", selected: state.settings.onStartup === "newtab" })
	);

	const engine = h(
		"select",
		{ onchange: (event) => ((state.settings.searchEngine = event.target.value), saveState()) },
		...Object.entries(SEARCH_ENGINES).map(([key, info]) =>
			h("option", { value: key, text: info.name, selected: state.settings.searchEngine === key })
		)
	);

	const homepage = h("input", {
		type: "text",
		placeholder: "Leave empty to use the New Tab page",
		value: state.settings.homepage,
		spellcheck: false,
		onchange: (event) => {
			state.settings.homepage = event.target.value.trim();
			saveState();
		},
	});

	const bookmarksToggle = toggle(state.settings.showBookmarksBar, (on) => {
		state.settings.showBookmarksBar = on;
		saveState();
		renderBookmarksBar();
	});

	const homeToggle = toggle(state.settings.showHomeButton, (on) => {
		state.settings.showHomeButton = on;
		saveState();
		applyChromeSettings();
	});

	return h(
		"div",
		{ class: "internal-body" },
		section("You and MathLab", accountRow),
		section("On startup", setting("On startup", "What to show when MathLab opens.", startup)),
		section(
			"Search and home",
			setting("Search engine", "Used when you type words instead of a URL.", engine),
			setting("Homepage", "Opened by the Home button.", homepage),
			setting("Show home button", null, homeToggle)
		),
		section("Appearance", setting("Show bookmarks bar", null, bookmarksToggle)),
		section(
			"Privacy and data",
			setting("Browsing history", `${state.history.length} saved visits.`, h("button", {
				type: "button",
				class: "button danger",
				text: "Clear history",
				onclick: () => {
					if (!confirm("Clear all browsing history?")) return;
					state.history = [];
					saveState();
					renderInternalForActive();
				},
			})),
			setting("Export data", "Download your bookmarks, history, settings and zoom levels as a file.", h("button", {
				type: "button",
				class: "button",
				text: "Export",
				onclick: exportData,
			})),
			setting("Import data", "Replace this browser's data with an exported file.", h("button", {
				type: "button",
				class: "button",
				text: "Import",
				onclick: importDataFromFile,
			})),
			setting("Delete all data", "Removes history, bookmarks, open tabs and settings from this browser.", h("button", {
				type: "button",
				class: "button danger",
				text: "Delete",
				onclick: () => {
					if (!confirm("Delete history, bookmarks, open tabs and settings in this browser?")) return;
					state = defaultState();
					saveState();
					applyChromeSettings();
					renderInternalForActive();
				},
			})),
			account
				? setting("Delete account", "Removes your account and everything saved for it on the server.", h("button", {
						type: "button",
						class: "button danger",
						text: "Delete account",
						onclick: deleteAccount,
				  }))
				: null
		),
		buildExtraSettings(),
		section("About", setting("MathLab", "A Chrome-style browser.", null))
	);
}

function buildHistory() {
	const query = h("input", { type: "text", class: "search-field", placeholder: "Search history", spellcheck: false });
	const list = h("section", { class: "internal-section" });

	const render = () => {
		list.replaceChildren(h("h2", { text: "Visits" }));
		const q = query.value.trim().toLowerCase();
		const items = state.history.filter((item) => !q || item.title.toLowerCase().includes(q) || item.url.toLowerCase().includes(q));
		if (items.length === 0) {
			list.append(h("p", { class: "empty-note", text: state.history.length ? "No matches." : "No history yet. Pages you visit appear here." }));
			return;
		}
		for (const item of items.slice(0, 500)) {
			list.append(
				h(
					"div",
					{ class: "list-row" },
					siteIcon(item.url, 'favicon-img'),
					h("span", { class: "when", text: new Date(item.time).toLocaleString() }),
					h("span", { class: "what" }, h("span", { text: item.title || item.url }), h("small", { text: item.url })),
					h("button", {
						type: "button",
						class: "icon-btn",
						title: "Remove from history",
						html: ICON.trash,
						onclick: () => {
							state.history = state.history.filter((x) => x !== item);
							saveState();
							render();
						},
					})
				)
			);
		}
	};

	query.addEventListener("input", render);
	render();

	return h(
		"div",
		{ class: "internal-body" },
		h(
			"div",
			{ class: "row-tools" },
			query,
			h("span", { class: "spacer-flex" }),
			h("button", {
				type: "button",
				class: "button danger",
				text: "Clear browsing history",
				onclick: () => {
					if (!confirm("Clear all browsing history?")) return;
					state.history = [];
					saveState();
					render();
				},
			})
		),
		list
	);
}

function buildBookmarks() {
	const list = h("section", { class: "internal-section" });

	const render = () => {
		list.replaceChildren(h("h2", { text: "All bookmarks" }));
		if (state.bookmarks.length === 0) {
			list.append(h("p", { class: "empty-note", text: "No bookmarks yet. Click the star in the address bar to add one." }));
			return;
		}
		state.bookmarks.forEach((bookmark, index) => {
			list.append(
				h(
					"div",
					{ class: "list-row" },
					siteIcon(bookmark.url, 'favicon-img'),
					h("span", { class: "what" }, h("span", { text: bookmark.title || bookmark.url }), h("small", { text: bookmark.url })),
					h("button", {
						type: "button",
						class: "icon-btn",
						title: "Remove bookmark",
						html: ICON.trash,
						onclick: () => {
							state.bookmarks.splice(index, 1);
							saveState();
							renderBookmarksBar();
							render();
						},
					})
				)
			);
		});
	};

	render();
	return h("div", { class: "internal-body" }, list);
}

// ---------- extensions: runtime ----------

function hostMatches(hostname, patterns) {
	return patterns.some((p) => p === "*" || hostname === p || hostname.endsWith("." + p));
}

// Applies installed, enabled extensions to a page once it has loaded.
function runExtensions(tab) {
	const host = hostOf(tab.url);
	if (!host) return;
	let doc;
	let win;
	try {
		doc = tab.iframe.contentDocument;
		win = tab.iframe.contentWindow;
	} catch {
		return;
	}
	if (!doc || !win) return;

	for (const ext of Object.values(state.installed)) {
		if (!ext.enabled || !hostMatches(host, ext.matches)) continue;
		try {
			if (ext.css && ext.permissions.includes("inject-css")) {
				const style = doc.createElement("style");
				style.textContent = ext.css;
				style.dataset.extension = ext.id;
				(doc.head || doc.documentElement).append(style);
			}
			if (ext.js && ext.permissions.includes("run-script")) {
				const run = win.eval(`(function (sj) {\n${ext.js}\n})`);
				run(makeExtensionApi(tab, ext));
			}
		} catch (err) {
			pushLog(tab, "error", `[${ext.name}] ${err && err.message ? err.message : err}`);
		}
	}
}

function makeExtensionApi(tab, ext) {
	const store = () => {
		if (!ext.permissions.includes("storage")) {
			throw new Error("This extension does not have the storage permission.");
		}
		return (state.extensionData[ext.id] ??= {});
	};
	return {
		id: ext.id,
		name: ext.name,
		url: tab.url,
		log: (...args) => pushLog(tab, "log", `[${ext.name}] ` + args.map(formatValue).join(" ")),
		storage: {
			get: (key) => store()[String(key)] ?? null,
			set: (key, value) => {
				store()[String(key)] = value;
				saveState();
			},
			remove: (key) => {
				delete store()[String(key)];
				saveState();
			},
		},
	};
}

async function installExtension(summary) {
	const { extension } = await api("GET", `/api/extensions/${summary.id}`);
	const details = extension.permissions.map((p) => "- " + (PERMISSION_TEXT[p] ?? p)).join("\n");
	const ok = confirm(
		`Install "${extension.name}" v${extension.version} by ${extension.author}?\n\n` +
			`It will be able to:\n${details || "- do nothing extra"}\n\n` +
			`Runs on: ${extension.matches.join(", ")}`
	);
	if (!ok) return false;

	const previous = state.installed[extension.id];
	state.installed[extension.id] = {
		id: extension.id,
		name: extension.name,
		author: extension.author,
		version: extension.version,
		matches: extension.matches,
		permissions: extension.permissions,
		js: extension.js,
		css: extension.css,
		enabled: previous ? previous.enabled : true,
		installedAt: Date.now(),
	};
	saveState();
	return true;
}

// ---------- extensions page ----------

function buildExtensions() {
	const installedSection = h("section", { class: "internal-section" });
	const communitySection = h("section", { class: "internal-section" });
	const publishSection = h("section", { class: "internal-section" });

	const renderInstalled = () => {
		installedSection.replaceChildren(h("h2", { text: "Installed" }));
		const list = Object.values(state.installed);
		if (list.length === 0) {
			installedSection.append(h("p", { class: "empty-note", text: "Nothing installed yet. Install something from the community list below." }));
			return;
		}
		for (const ext of list) {
			installedSection.append(
				h(
					"div",
					{ class: "list-row" },
					h("span", { class: "when", text: "v" + ext.version }),
					h("span", { class: "what" }, h("span", { text: ext.name }), h("small", { text: `by ${ext.author} · runs on ${ext.matches.join(", ")}` })),
					h(
						"span",
						{ class: "row-actions" },
						toggle(ext.enabled, (on) => {
							ext.enabled = on;
							saveState();
						}),
						h("button", {
							type: "button",
							class: "icon-btn",
							title: "Remove",
							html: ICON.trash,
							onclick: () => {
								if (!confirm(`Remove "${ext.name}"?`)) return;
								delete state.installed[ext.id];
								saveState();
								renderInstalled();
								renderCommunity();
							},
						})
					)
				)
			);
		}
	};

	const renderCommunity = async () => {
		communitySection.replaceChildren(h("h2", { text: "Community" }));
		if (!account) {
			communitySection.append(h("p", { class: "empty-note", text: "Sign in to browse and install community extensions." }));
			return;
		}
		let list;
		try {
			({ extensions: list } = await api("GET", "/api/extensions"));
		} catch (err) {
			communitySection.append(h("p", { class: "empty-note", text: err.message }));
			return;
		}
		if (list.length === 0) {
			communitySection.append(h("p", { class: "empty-note", text: "No extensions published yet. Publish the first one below." }));
			return;
		}
		for (const ext of list) {
			const installed = state.installed[ext.id];
			const label = !installed ? "Install" : installed.version !== ext.version ? "Update" : "Installed";
			const mine = account === ext.author;
			communitySection.append(
				h(
					"div",
					{ class: "list-row" },
					h("span", { class: "when", text: "v" + ext.version }),
					h(
						"span",
						{ class: "what" },
						h("span", { text: ext.name }),
						h("small", { text: `${ext.description || "No description"} · by ${ext.author} · runs on ${ext.matches.join(", ")}` }),
						ext.changelog ? h("small", { class: "changelog", text: "Changelog: " + ext.changelog }) : null
					),
					h(
						"span",
						{ class: "row-actions" },
						h("button", {
							type: "button",
							class: "button",
							text: label,
							disabled: label === "Installed" ? true : null,
							onclick: async (event) => {
								event.currentTarget.disabled = true;
								try {
									if (await installExtension(ext)) renderInstalled();
								} catch (err) {
									alert(err.message);
								} finally {
									renderCommunity();
								}
							},
						}),
						mine ? h("button", { type: "button", class: "button", text: "Edit", onclick: () => loadIntoForm(ext.id) }) : null,
						mine
							? h("button", {
									type: "button",
									class: "button danger",
									text: "Delete",
									onclick: async () => {
										if (!confirm(`Delete "${ext.name}" for everyone?`)) return;
										try {
											await api("DELETE", `/api/extensions/${ext.id}`);
											renderCommunity();
										} catch (err) {
											alert(err.message);
										}
									},
							  })
							: h("button", {
									type: "button",
									class: "button",
									text: "Report",
									onclick: async () => {
										const reason = prompt(`Why are you reporting "${ext.name}"?`);
										if (!reason) return;
										try {
											await api("POST", `/api/extensions/${ext.id}/report`, { reason });
											alert("Thanks, the report was sent.");
										} catch (err) {
											alert(err.message);
										}
									},
							  })
					)
				)
			);
		}
	};

	// Publish / edit form
	const nameInput = h("input", { type: "text", placeholder: "Name" });
	const versionInput = h("input", { type: "text", placeholder: "1.0", value: "1.0" });
	const descInput = h("input", { type: "text", placeholder: "What does it do?" });
	const matchInput = h("input", { type: "text", placeholder: "youtube.com, reddit.com   (or * for every site)" });
	const changelogInput = h("textarea", { rows: 2, placeholder: "What changed in this version?", spellcheck: false });
	const permBoxes = Object.keys(PERMISSION_TEXT).map((key) =>
		h("label", { class: "check" }, h("input", { type: "checkbox", value: key, name: "perm" }), " " + PERMISSION_TEXT[key])
	);
	const jsArea = h("textarea", { rows: 8, placeholder: "// JavaScript. `sj` gives you sj.log(...) and sj.storage.get/set/remove.", spellcheck: false });
	const cssArea = h("textarea", { rows: 4, placeholder: "/* CSS */", spellcheck: false });
	const formError = h("p", { class: "error" });
	const formTitle = h("h2", { text: "Publish an extension" });
	const submitBtn = h("button", { type: "submit", class: "primary", text: "Publish" });
	const clearBtn = h("button", { type: "button", class: "button", text: "Clear", onclick: () => resetForm() });

	let editingId = null;

	const resetForm = () => {
		editingId = null;
		formTitle.textContent = "Publish an extension";
		submitBtn.textContent = "Publish";
		for (const el of [nameInput, descInput, matchInput, changelogInput, jsArea, cssArea]) el.value = "";
		versionInput.value = "1.0";
		for (const box of permBoxes) box.querySelector("input").checked = false;
		formError.textContent = "";
	};

	const form = h(
		"form",
		{
			class: "ext-form",
			onsubmit: async (event) => {
				event.preventDefault();
				formError.textContent = "";
				if (!account) {
					formError.textContent = "Sign in to publish.";
					return;
				}
				const body = {
					name: nameInput.value,
					version: versionInput.value,
					description: descInput.value,
					changelog: changelogInput.value,
					matches: matchInput.value.split(",").map((s) => s.trim()).filter(Boolean),
					permissions: [...form.querySelectorAll('input[name="perm"]:checked')].map((el) => el.value),
					js: jsArea.value,
					css: cssArea.value,
				};
				submitBtn.disabled = true;
				try {
					if (editingId) await api("PUT", `/api/extensions/${editingId}`, body);
					else await api("POST", "/api/extensions", body);
					resetForm();
					renderCommunity();
				} catch (err) {
					formError.textContent = err.message;
				} finally {
					submitBtn.disabled = false;
				}
			},
		},
		h("label", {}, "Name", nameInput),
		h("label", {}, "Version", versionInput),
		h("label", {}, "Description", descInput),
		h("label", {}, "Sites", matchInput),
		h("div", { class: "checks" }, permBoxes),
		h("label", {}, "JavaScript (needs run-script)", jsArea),
		h("label", {}, "CSS (needs inject-css)", cssArea),
		h("label", {}, "Changelog", changelogInput),
		h("div", { class: "row" }, clearBtn, submitBtn),
		formError
	);

	async function loadIntoForm(id) {
		try {
			const { extension } = await api("GET", `/api/extensions/${id}`);
			editingId = id;
			formTitle.textContent = "Edit " + extension.name;
			submitBtn.textContent = "Save changes";
			nameInput.value = extension.name;
			versionInput.value = extension.version;
			descInput.value = extension.description;
			matchInput.value = extension.matches.join(", ");
			changelogInput.value = extension.changelog || "";
			jsArea.value = extension.js;
			cssArea.value = extension.css;
			for (const box of permBoxes) {
				const input = box.querySelector("input");
				input.checked = extension.permissions.includes(input.value);
			}
			publishSection.scrollIntoView({ behavior: "smooth" });
		} catch (err) {
			alert(err.message);
		}
	}

	publishSection.append(formTitle, account ? form : h("p", { class: "empty-note", text: "Sign in to publish extensions." }));

	renderInstalled();
	renderCommunity();

	return h(
		"div",
		{ class: "internal-body" },
		installedSection,
		communitySection,
		publishSection,
		h("p", { class: "muted", text: "Extensions run only on pages you have installed them for, and only with the permissions shown at install." })
	);
}

// ---------- account: sign in, sessions, admin ----------

let isAdminUser = false;
let pendingEmail = "";
let resendTimer = null;
let expiryTimer = null;
let codeExpiresAt = 0;

function setAdmin(value) {
	isAdminUser = !!value;
	$("menu-admin").hidden = !isAdminUser;
}

async function adoptAccount(email, admin) {
	account = email;
	setAdmin(admin);
	const { state: remote } = await api("GET", "/api/state");
	if (remote && Object.keys(remote).length > 0) {
		state = mergeState(remote);
		try {
			localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
		} catch {}
	} else {
		// First sign-in on this account: upload what this browser already has.
		await api("PUT", "/api/state", { state });
	}
	renderAccount();
	applyChromeSettings();
	renderInternalForActive();
}

async function loadAccount() {
	try {
		const me = await api("GET", "/api/me");
		await adoptAccount(me.email, me.isAdmin);
	} catch {
		account = null;
		setAdmin(false);
	}
}

async function signOut() {
	try {
		await api("POST", "/api/auth/logout");
	} catch {}
	account = null;
	setAdmin(false);
	clearTimeout(saveTimer);
	renderAccount();
	renderInternalForActive();
}

function renderAccount() {
	if (account) {
		ui.avatar.classList.add("signed-in");
		ui.avatar.title = account;
		ui.avatar.textContent = account.charAt(0).toUpperCase();
		ui.menuAccount.textContent = "Manage account";
	} else {
		ui.avatar.classList.remove("signed-in");
		ui.avatar.title = "Not signed in";
		ui.avatar.innerHTML = ICON.person;
		ui.menuAccount.textContent = "Sign in";
	}
}

function timeAgo(ts) {
	if (!ts) return "never";
	const seconds = Math.round((Date.now() - ts) / 1000);
	if (seconds < 60) return "just now";
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return minutes + " min ago";
	const hours = Math.round(minutes / 60);
	if (hours < 24) return hours + " h ago";
	return new Date(ts).toLocaleDateString();
}

function clockText(seconds) {
	const m = Math.floor(seconds / 60);
	const s = String(seconds % 60).padStart(2, "0");
	return `${m}:${s}`;
}

// ----- sign-in dialog -----

function showStep(step) {
	$("step-email").hidden = step !== "email";
	$("step-code").hidden = step !== "code";
	$("acct-error").textContent = "";
	$("acct-hint").textContent = "";
}

function startResendCountdown(seconds) {
	clearInterval(resendTimer);
	const button = $("acct-resend");
	let left = seconds;
	const tick = () => {
		if (left <= 0) {
			clearInterval(resendTimer);
			button.disabled = false;
			button.textContent = "Resend code";
			return;
		}
		button.disabled = true;
		button.textContent = `Resend in ${left}s`;
		left--;
	};
	tick();
	resendTimer = setInterval(tick, 1000);
}

function startExpiryCountdown(seconds) {
	clearInterval(expiryTimer);
	codeExpiresAt = Date.now() + seconds * 1000;
	const timer = $("code-timer");
	const tick = () => {
		const left = Math.max(0, Math.round((codeExpiresAt - Date.now()) / 1000));
		if (left === 0) {
			clearInterval(expiryTimer);
			timer.textContent = "Code expired. Request a new one.";
			return;
		}
		timer.textContent = "Code expires in " + clockText(left);
	};
	tick();
	expiryTimer = setInterval(tick, 1000);
}

async function requestCode(email) {
	const data = await api("POST", "/api/auth/code", { email });
	startResendCountdown(data.resendIn || 30);
	startExpiryCountdown(data.expiresIn || 600);
}

function openAccountDialog() {
	hideMenus();
	ui.menu.hidden = true;
	if (account) {
		$("acct-signed-out").hidden = true;
		$("acct-signed-in").hidden = false;
		$("acct-email").textContent = account;
		$("acct-initial").textContent = account.charAt(0).toUpperCase();
		$("acct-badge").hidden = !isAdminUser;
		$("acct-admin").hidden = !isAdminUser;
		loadSessions();
	} else {
		$("acct-signed-out").hidden = false;
		$("acct-signed-in").hidden = true;
		showStep("email");
		$("acct-email-input").value = "";
	}
	ui.modal.hidden = false;
	setTimeout(() => (account ? $("acct-revoke-others") : $("acct-email-input")).focus(), 0);
}

function closeAccountDialog() {
	ui.modal.hidden = true;
	clearInterval(resendTimer);
	clearInterval(expiryTimer);
}

async function loadSessions() {
	const list = $("acct-sessions");
	list.replaceChildren(h("p", { class: "muted", text: "Loading…" }));
	try {
		const { sessions } = await api("GET", "/api/sessions");
		list.replaceChildren();
		for (const session of sessions) {
			list.append(
				h(
					"div",
					{ class: "session-row" },
					h(
						"div",
						{ class: "session-info" },
						h("strong", { text: session.device }),
						session.current ? h("span", { class: "pill", text: "This device" }) : null,
						h("small", { text: `Last active ${timeAgo(session.lastSeen)} · signed in ${new Date(session.createdAt).toLocaleDateString()}` })
					),
					session.current
						? null
						: h("button", {
								type: "button",
								class: "button danger",
								text: "Sign out",
								onclick: async () => {
									try {
										await api("DELETE", `/api/sessions/${session.id}`);
										loadSessions();
									} catch (err) {
										$("acct-signed-in-error").textContent = err.message;
									}
								},
						  })
				)
			);
		}
	} catch (err) {
		list.replaceChildren(h("p", { class: "error", text: err.message }));
	}
}

// Submits once six digits are entered. Pasting a full code fills the field and submits.
async function verifyCode() {
	const code = $("acct-code").value.trim();
	if (!/^\d{6}$/.test(code)) return;
	$("acct-error").textContent = "";
	try {
		const data = await api("POST", "/api/auth/verify", { email: pendingEmail, code });
		clearInterval(expiryTimer);
		clearInterval(resendTimer);
		await adoptAccount(data.email, data.isAdmin);
		closeAccountDialog();
		setStatus("Signed in as " + data.email);
		setTimeout(() => setStatus(""), 3000);
	} catch (err) {
		const box = $("code-box");
		box.classList.remove("shake");
		void box.offsetWidth;
		box.classList.add("shake");
		$("acct-error").textContent = err.message;
		$("acct-code").value = "";
		$("acct-code").focus();
		if (err.expired) {
			clearInterval(expiryTimer);
			$("code-timer").textContent = "Code expired. Request a new one.";
			startResendCountdown(0);
		}
	}
}

// ----- admin panel -----

function openAdminPage() {
	closeAccountDialog();
	const tab = activeTab();
	if (tab) openInternal(tab, "admin");
	else createTab(INTERNAL_PREFIX + "admin");
}

function adminRow(main, ...actions) {
	return h("div", { class: "list-row admin-row" }, main, h("span", { class: "row-actions" }, ...actions));
}

function adminButton(text, onclick, danger = false) {
	return h("button", { type: "button", class: "button" + (danger ? " danger" : ""), text, onclick });
}

async function runAdmin(fn, reload) {
	try {
		await fn();
		reload();
	} catch (err) {
		alert(err.message);
	}
}

const ADMIN_VIEWS = {
	overview: renderAdminOverview,
	users: renderAdminUsers,
	extensions: renderAdminExtensions,
	reports: renderAdminReports,
	audit: renderAdminAudit,
	settings: renderAdminSettings,
	feedback: renderAdminFeedback,
};

function buildAdmin() {
	if (!isAdminUser) {
		return h("div", { class: "internal-body" }, h("p", { class: "empty-note", text: "Admins only." }));
	}

	const content = h("div", { class: "admin-content" });
	const tabButtons = {};

	const show = async (name) => {
		for (const [key, btn] of Object.entries(tabButtons)) btn.classList.toggle("active", key === name);
		content.replaceChildren(h("p", { class: "empty-note", text: "Loading…" }));
		try {
			content.replaceChildren(await ADMIN_VIEWS[name]());
		} catch (err) {
			content.replaceChildren(h("p", { class: "empty-note error", text: err.message }));
		}
	};

	const nav = h(
		"div",
		{ class: "admin-tabs" },
		...Object.keys(ADMIN_VIEWS).map((name) => {
			const btn = h("button", { type: "button", class: "admin-tab", text: name[0].toUpperCase() + name.slice(1), onclick: () => show(name) });
			tabButtons[name] = btn;
			return btn;
		})
	);

	setTimeout(() => show("overview"), 0);
	return h("div", { class: "internal-body" }, nav, content);
}

async function renderAdminOverview() {
	const s = await api("GET", "/api/admin/overview");
	const stat = (label, value) => h("div", { class: "stat" }, h("div", { class: "stat-value", text: String(value) }), h("div", { class: "stat-label", text: label }));
	return h(
		"div",
		{ class: "stats" },
		stat("Users", s.users),
		stat("Suspended", s.suspended),
		stat("Extensions", s.extensions),
		stat("Open reports", s.openReports),
		stat("Active sessions", s.activeSessions),
		stat("Sign-ins (24h)", s.signInsToday)
	);
}

async function renderAdminUsers() {
	const { users } = await api("GET", "/api/admin/users");
	const wrap = h("section", { class: "internal-section" }, h("h2", { text: `Users (${users.length})` }));
	const reload = () => renderAdminInto("users");
	for (const u of users) {
		const status = [u.isAdmin ? "Admin" : null, u.suspended ? "Suspended" : null].filter(Boolean).join(" · ") || "Active";
		const email = encodeURIComponent(u.email);
		const actions = [];
		if (!u.isAdmin) {
			actions.push(
				adminButton(u.suspended ? "Unsuspend" : "Suspend", () =>
					runAdmin(() => api("POST", `/api/admin/users/${email}/suspend`, { suspended: !u.suspended }), reload)
				),
				adminButton("Sign out everywhere", () => runAdmin(() => api("POST", `/api/admin/users/${email}/sign-out`), reload)),
				adminButton(
					"Delete",
					() => {
						if (!confirm(`Delete ${u.email} and everything they saved or published? This cannot be undone.`)) return;
						runAdmin(() => api("DELETE", `/api/admin/users/${email}`), reload);
					},
					true
				)
			);
		}
		wrap.append(
			adminRow(
				h(
					"span",
					{ class: "what" },
					h("span", { text: u.email }),
					h("small", {
						text: `${status} · ${u.sessions} sessions · ${u.extensions} extensions · last sign-in ${timeAgo(u.lastSignInAt)} · joined ${new Date(u.createdAt).toLocaleDateString()}`,
					})
				),
				...actions
			)
		);
	}
	return wrap;
}

async function renderAdminExtensions() {
	const { extensions } = await api("GET", "/api/admin/extensions");
	const wrap = h("section", { class: "internal-section" }, h("h2", { text: `Extensions (${extensions.length})` }));
	if (extensions.length === 0) wrap.append(h("p", { class: "empty-note", text: "No extensions published yet." }));
	for (const ext of extensions) {
		wrap.append(
			adminRow(
				h("span", { class: "what" }, h("span", { text: `${ext.name} v${ext.version}` }), h("small", { text: `by ${ext.author} · runs on ${ext.matches.join(", ")} · ${ext.openReports} open reports` })),
				adminButton(
					"Delete",
					() => {
						if (!confirm(`Delete "${ext.name}" for everyone?`)) return;
						runAdmin(() => api("DELETE", `/api/extensions/${ext.id}`), () => renderAdminInto("extensions"));
					},
					true
				)
			)
		);
	}
	return wrap;
}

async function renderAdminReports() {
	const { reports } = await api("GET", "/api/admin/reports");
	const wrap = h("section", { class: "internal-section" }, h("h2", { text: `Reports (${reports.length})` }));
	if (reports.length === 0) wrap.append(h("p", { class: "empty-note", text: "No reports." }));
	const reload = () => renderAdminInto("reports");
	for (const r of reports) {
		const open = r.status === "open";
		wrap.append(
			adminRow(
				h("span", { class: "what" }, h("span", { text: `${r.extensionName} · ${r.status}` }), h("small", { text: `"${r.reason}" · reported by ${r.reporter} · ${timeAgo(r.createdAt)}` })),
				open ? adminButton("Dismiss", () => runAdmin(() => api("POST", `/api/admin/reports/${r.id}/dismiss`), reload)) : null,
				open
					? adminButton(
							"Remove extension",
							() => {
								if (!confirm(`Remove "${r.extensionName}" for everyone?`)) return;
								runAdmin(() => api("POST", `/api/admin/reports/${r.id}/remove`), reload);
							},
							true
					  )
					: null
			)
		);
	}
	return wrap;
}

async function renderAdminAudit() {
	const { entries } = await api("GET", "/api/admin/audit");
	const wrap = h("section", { class: "internal-section" }, h("h2", { text: "Recent activity" }));
	if (entries.length === 0) wrap.append(h("p", { class: "empty-note", text: "Nothing logged yet." }));
	for (const e of entries) {
		wrap.append(
			h(
				"div",
				{ class: "list-row" },
				h("span", { class: "when", text: new Date(e.at).toLocaleString() }),
				h("span", { class: "what" }, h("span", { text: e.action }), h("small", { text: `${e.actor}${e.target ? " → " + e.target : ""}` }))
			)
		);
	}
	return wrap;
}

// Re-renders whichever admin tab is open, after an action.
function renderAdminInto(name) {
	const container = document.querySelector(".admin-content");
	if (!container) return;
	ADMIN_VIEWS[name]()
		.then((node) => container.replaceChildren(node))
		.catch((err) => container.replaceChildren(h("p", { class: "empty-note error", text: err.message })));
}

// ----- wiring for the sign-in dialog -----

$("acct-email-form").addEventListener("submit", async (event) => {
	event.preventDefault();
	const email = $("acct-email-input").value.trim();
	const button = $("acct-continue");
	button.disabled = true;
	try {
		pendingEmail = email;
		await requestCode(email);
		showStep("code");
		$("code-sent").textContent = email;
		$("acct-code").value = "";
		setTimeout(() => $("acct-code").focus(), 0);
	} catch (err) {
		// A cooldown or rate-limit message still takes the user to the code step.
		$("acct-error").textContent = err.message;
		const match = err.message.match(/(\d+) seconds/);
		if (match) {
			pendingEmail = email;
			showStep("code");
			$("code-sent").textContent = email;
			startResendCountdown(Number(match[1]));
		}
	} finally {
		button.disabled = false;
	}
});

$("acct-code").addEventListener("input", () => {
	const digits = $("acct-code").value.replace(/\D/g, "").slice(0, 6);
	$("acct-code").value = digits;
	if (digits.length === 6) verifyCode();
});

$("acct-resend").addEventListener("click", async () => {
	$("acct-error").textContent = "";
	try {
		await requestCode(pendingEmail);
		$("acct-hint").textContent = "A new code is on its way.";
	} catch (err) {
		$("acct-error").textContent = err.message;
	}
});

$("acct-back").addEventListener("click", () => {
	clearInterval(resendTimer);
	clearInterval(expiryTimer);
	showStep("email");
	$("acct-email-input").focus();
});

$("acct-revoke-others").addEventListener("click", async () => {
	try {
		await api("POST", "/api/sessions/revoke-others");
		$("acct-signed-in-error").textContent = "";
		loadSessions();
		setStatus("Signed out of your other devices.");
		setTimeout(() => setStatus(""), 3000);
	} catch (err) {
		$("acct-signed-in-error").textContent = err.message;
	}
});

$("acct-admin").addEventListener("click", openAdminPage);

ui.signOut.addEventListener("click", async () => {
	await signOut();
	closeAccountDialog();
});

ui.accountClose.addEventListener("click", closeAccountDialog);
ui.modal.addEventListener("click", (event) => {
	if (event.target === ui.modal) closeAccountDialog();
});

// ---------- DevTools panel ----------

function setDevtools(open) {
	ui.devtools.hidden = !open;
	if (open) {
		renderLogs();
		ui.evalInput.focus();
	}
}

// ---------- startup ----------

async function startController() {
	setStatus("Registering service worker…");
	const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
	await navigator.serviceWorker.ready;

	const wispUrl = (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host + "/wisp/";
	const serviceworker = navigator.serviceWorker.controller ?? registration.active;

	setStatus("Starting…");
	controller = new Controller({
		serviceworker,
		transport: new LibcurlClient({ wisp: wispUrl }),
		scramjetConfig: defaultConfigDev,
	});
	await controller.wait();
	setStatus("");
}

function restoreSession() {
	const saved = (state.settings.onStartup === "session" ? state.session : []).map((entry) => ({ ...entry, url: (entry.url || "").replace(/^scramjet:\/\//, INTERNAL_PREFIX) }));
	if (saved.length === 0) {
		createTab();
		return;
	}
	let activeIndex = saved.findIndex((entry) => entry.active);
	if (activeIndex === -1) activeIndex = saved.length - 1;
	const created = saved.map((entry) => {
		const tab = createTab(entry.url || undefined);
		tab.pinned = !!entry.pinned;
		return tab;
	});
	tabs.sort((a, b) => Number(b.pinned) - Number(a.pinned));
	activate(created[activeIndex].id);
}

// ---------- wiring ----------

ui.omniboxForm.addEventListener("submit", (event) => {
	event.preventDefault();
	const tab = activeTab();
	if (!tab) return;
	if (suggestIndex >= 0 && suggestItems[suggestIndex]) {
		chooseSuggestion(suggestIndex);
		return;
	}
	navigate(tab, ui.address.value);
	ui.suggest.hidden = true;
	ui.address.blur();
});

ui.address.addEventListener("focus", () => {
	ui.address.select();
	renderSuggest();
});
ui.address.addEventListener("input", renderSuggest);
ui.address.addEventListener("blur", () => {
	setTimeout(() => (ui.suggest.hidden = true), 150);
});
ui.address.addEventListener("keydown", (event) => {
	if (event.key === "Escape") {
		ui.address.value = activeTab()?.url ?? "";
		ui.suggest.hidden = true;
		ui.address.blur();
	} else if (event.key === "ArrowDown" && suggestItems.length) {
		event.preventDefault();
		suggestIndex = (suggestIndex + 1) % suggestItems.length;
		highlightSuggest();
	} else if (event.key === "ArrowUp" && suggestItems.length) {
		event.preventDefault();
		suggestIndex = suggestIndex <= 0 ? suggestItems.length - 1 : suggestIndex - 1;
		highlightSuggest();
	}
});

ui.zoomChip.addEventListener("click", () => {
	const tab = activeTab();
	if (tab) applyZoom(tab, 1);
});

ui.back.addEventListener("click", () => activeTab()?.frame.back());
ui.forward.addEventListener("click", () => activeTab()?.frame.forward());
ui.reload.addEventListener("click", () => {
	const tab = activeTab();
	if (!tab) return;
	if (pageKind(tab) === "web") tab.frame.reload();
	else if (pageKind(tab) === "internal") renderInternal(tab);
});
ui.home.addEventListener("click", () => {
	const tab = activeTab();
	if (tab) goHome(tab);
});
ui.newTab.addEventListener("click", () => createTab());
ui.star.addEventListener("click", toggleBookmark);
ui.tabSearch.addEventListener("click", showTabSearch);
ui.extensions.addEventListener("click", () => {
	const tab = activeTab();
	if (tab) openInternal(tab, "extensions");
	else createTab(INTERNAL_PREFIX + "extensions");
});
ui.avatar.addEventListener("click", openAccountDialog);

ui.menuBtn.addEventListener("click", (event) => {
	event.stopPropagation();
	ui.menu.hidden = !ui.menu.hidden;
});

document.addEventListener("mousedown", (event) => {
	if (openMenu && !openMenu.contains(event.target)) hideMenus();
});

document.addEventListener("click", (event) => {
	if (!ui.menu.hidden && !ui.menu.contains(event.target) && event.target !== ui.menuBtn) ui.menu.hidden = true;
});

ui.menu.addEventListener("click", (event) => {
	const button = event.target.closest("button[data-action]");
	if (!button) return;
	ui.menu.hidden = true;
	runAction(button.dataset.action);
});

function runAction(action) {
	const tab = activeTab();
	const openPage = (page) => (tab ? openInternal(tab, page) : createTab(INTERNAL_PREFIX + page));
	switch (action) {
		case "new-tab":
			createTab();
			break;
		case "new-incognito":
			createTab(undefined, { incognito: true });
			break;
		case "reopen":
			reopenClosedTab();
			break;
		case "find":
			openFind();
			break;
		case "zoom-in":
			stepZoom(1);
			break;
		case "zoom-out":
			stepZoom(-1);
			break;
		case "zoom-reset":
			if (tab) applyZoom(tab, 1);
			break;
		case "history":
			openPage("history");
			break;
		case "bookmarks":
			openPage("bookmarks");
			break;
		case "extensions":
			openPage("extensions");
			break;
		case "settings":
			openPage("settings");
			break;
		case "reload":
			if (tab && pageKind(tab) === "web") tab.frame.reload();
			break;
		case "devtools":
			setDevtools(ui.devtools.hidden);
			break;
		case "admin":
			if (isAdminUser) openAdminPage();
			break;
		case "account":
			openAccountDialog();
			break;
	}
}

ui.findInput.addEventListener("input", () => findInPage(false));
ui.findInput.addEventListener("keydown", (event) => {
	if (event.key === "Enter") {
		event.preventDefault();
		findInPage(event.shiftKey);
	} else if (event.key === "Escape") {
		closeFind();
	}
});
ui.findNext.addEventListener("click", () => findInPage(false));
ui.findPrev.addEventListener("click", () => findInPage(true));
ui.findClose.addEventListener("click", closeFind);

ui.closeDev.addEventListener("click", () => setDevtools(false));
ui.clearLogs.addEventListener("click", () => {
	const tab = activeTab();
	if (tab) tab.logs = [];
	renderLogs();
});
ui.levels.addEventListener("change", renderLogs);
ui.filter.addEventListener("input", renderLogs);

ui.evalForm.addEventListener("submit", (event) => {
	event.preventDefault();
	const code = ui.evalInput.value.trim();
	if (!code) return;
	runEval(code);
	ui.evalInput.value = "";
});

// Drag the top edge of the console to resize it.
ui.resize.addEventListener("pointerdown", (event) => {
	event.preventDefault();
	ui.resize.setPointerCapture(event.pointerId);
	const onMove = (e) => {
		const height = window.innerHeight - e.clientY;
		ui.devtools.style.height = Math.max(120, Math.min(height, window.innerHeight - 160)) + "px";
	};
	const onUp = () => {
		ui.resize.removeEventListener("pointermove", onMove);
		ui.resize.removeEventListener("pointerup", onUp);
	};
	ui.resize.addEventListener("pointermove", onMove);
	ui.resize.addEventListener("pointerup", onUp);
});

document.addEventListener("keydown", (event) => {
	if (!ui.modal.hidden) {
		if (event.key === "Escape") closeAccountDialog();
		return;
	}
	if (event.key === "Escape") {
		hideMenus();
		closeFind();
		return;
	}

	const ctrl = event.ctrlKey || event.metaKey;
	const key = event.key.toLowerCase();
	const tab = activeTab();
	const isWeb = tab && pageKind(tab) === "web";

	if (event.key === "F12" || (ctrl && event.shiftKey && key === "i")) {
		event.preventDefault();
		setDevtools(ui.devtools.hidden);
	} else if (ctrl && event.shiftKey && key === "n") {
		event.preventDefault();
		createTab(undefined, { incognito: true });
	} else if (ctrl && event.shiftKey && key === "t") {
		event.preventDefault();
		reopenClosedTab();
	} else if (ctrl && event.shiftKey && key === "o") {
		event.preventDefault();
		if (tab) openInternal(tab, "bookmarks");
	} else if (ctrl && key === "t") {
		event.preventDefault();
		createTab();
	} else if (ctrl && key === "w") {
		event.preventDefault();
		if (activeId !== null) closeTab(activeId);
	} else if (ctrl && key === "l") {
		event.preventDefault();
		ui.address.focus();
	} else if (ctrl && key === "f") {
		event.preventDefault();
		openFind();
	} else if (ctrl && key === "r") {
		event.preventDefault();
		if (isWeb) tab.frame.reload();
	} else if (ctrl && key === "h") {
		event.preventDefault();
		if (tab) openInternal(tab, "history");
	} else if (ctrl && key === "d") {
		event.preventDefault();
		toggleBookmark();
	} else if (ctrl && event.key === ",") {
		event.preventDefault();
		if (tab) openInternal(tab, "settings");
	} else if (ctrl && (event.key === "=" || event.key === "+")) {
		event.preventDefault();
		stepZoom(1);
	} else if (ctrl && event.key === "-") {
		event.preventDefault();
		stepZoom(-1);
	} else if (ctrl && event.key === "0") {
		event.preventDefault();
		if (tab) applyZoom(tab, 1);
	} else if (ctrl && /^[1-8]$/.test(event.key)) {
		event.preventDefault();
		const target = tabs[Number(event.key) - 1];
		if (target) activate(target.id);
	} else if (ctrl && event.key === "Tab") {
		event.preventDefault();
		const index = tabs.findIndex((t) => t.id === activeId);
		const step = event.shiftKey ? -1 : 1;
		activate(tabs[(index + step + tabs.length) % tabs.length].id);
	} else if (event.altKey && event.key === "ArrowLeft") {
		event.preventDefault();
		if (isWeb) tab.frame.back();
	} else if (event.altKey && event.key === "ArrowRight") {
		event.preventDefault();
		if (isWeb) tab.frame.forward();
	} else if (event.altKey && event.key === "Home") {
		event.preventDefault();
		if (tab) goHome(tab);
	}
});

// ---------- appearance, banner, admin settings and feedback ----------

const ACCENTS = {
	blue: { name: "Blue", accent: "#8ab4f8", primary: "#1a73e8" },
	green: { name: "Green", accent: "#81c995", primary: "#188038" },
	purple: { name: "Purple", accent: "#c58af9", primary: "#8430ce" },
	red: { name: "Red", accent: "#f28b82", primary: "#c5221f" },
};

function applyAccent() {
	const c = ACCENTS[state.settings.accent] ?? ACCENTS.blue;
	document.documentElement.style.setProperty("--accent", c.accent);
	document.documentElement.style.setProperty("--primary", c.primary);
}

function buildExtraSettings() {
	const accent = h(
		"select",
		{
			onchange: (event) => {
				state.settings.accent = event.target.value;
				saveState();
				applyAccent();
			},
		},
		...Object.entries(ACCENTS).map(([key, c]) => h("option", { value: key, text: c.name, selected: state.settings.accent === key }))
	);

	const feedbackBox = h("textarea", { rows: 3, placeholder: "Tell us what's broken or what you'd like", spellcheck: false });
	const feedbackStatus = h("span", { class: "muted" });
	const send = h("button", {
		type: "button",
		class: "button",
		text: "Send feedback",
		onclick: async () => {
			try {
				await api("POST", "/api/feedback", { message: feedbackBox.value });
				feedbackBox.value = "";
				feedbackStatus.textContent = "Thanks, sent.";
			} catch (err) {
				feedbackStatus.textContent = err.message;
			}
		},
	});

	return h(
		"section",
		{ class: "internal-section" },
		h("h2", { text: "Appearance and behavior" }),
		setting("Accent color", "Colors buttons and highlights.", accent),
		setting(
			"Save browsing history",
			"Turn off to stop recording new visits. Existing history is kept.",
			toggle(state.settings.saveHistory, (on) => {
				state.settings.saveHistory = on;
				saveState();
			})
		),
		setting(
			"Remember open tabs",
			"Restore your tabs the next time you open MathLab.",
			toggle(state.settings.rememberTabs, (on) => {
				state.settings.rememberTabs = on;
				saveState();
			})
		),
		setting(
			"Search suggestions",
			"Show matches from history and bookmarks as you type.",
			toggle(state.settings.searchSuggestions, (on) => {
				state.settings.searchSuggestions = on;
				saveState();
			})
		),
		setting(
			"Send feedback",
			"Goes to the MathLab admins.",
			h("div", { class: "feedback-box" }, feedbackBox, h("div", { class: "feedback-row" }, feedbackStatus, send))
		)
	);
}

// Shows the announcement, or the maintenance notice, at the top of the window.
async function loadBanner() {
	try {
		const data = await fetch("/api/config", { credentials: "same-origin" }).then((r) => r.json());
		const text = [data.maintenance ? "MathLab is in maintenance mode. New sign-ins are paused." : "", data.announcement]
			.filter(Boolean)
			.join(" · ");
		const bar = $("announce");
		bar.textContent = text;
		bar.hidden = !text;
	} catch {}
}

async function renderAdminSettings() {
	const { config } = await api("GET", "/api/admin/config");
	const status = h("span", { class: "muted" });

	const mode = h(
		"select",
		{},
		h("option", { value: "open", text: "Open: anyone can sign up", selected: config.signupMode === "open" }),
		h("option", { value: "invite", text: "Invite only", selected: config.signupMode === "invite" })
	);
	const invited = h("textarea", { rows: 5, placeholder: "One email per line", spellcheck: false });
	invited.value = config.invited.join("\n");
	const maintenance = toggle(config.maintenance, () => {});
	const announcement = h("textarea", { rows: 2, placeholder: "Shown to everyone at the top of the page", spellcheck: false });
	announcement.value = config.announcement;

	const save = h("button", {
		type: "button",
		class: "primary",
		text: "Save settings",
		onclick: async () => {
			try {
				await api("PUT", "/api/admin/config", {
					signupMode: mode.value,
					invited: invited.value.split(/[\n,]/).map((s) => s.trim()).filter(Boolean),
					maintenance: maintenance.classList.contains("on"),
					announcement: announcement.value,
				});
				status.className = "muted";
				status.textContent = "Saved.";
				loadBanner();
			} catch (err) {
				status.className = "error";
				status.textContent = err.message;
			}
		},
	});

	const testEmail = h("button", {
		type: "button",
		class: "button",
		text: "Send test email to me",
		onclick: async () => {
			try {
				await api("POST", "/api/admin/test-email");
				status.className = "muted";
				status.textContent = "Test email sent. Check your inbox.";
			} catch (err) {
				status.className = "error";
				status.textContent = err.message;
			}
		},
	});

	return h(
		"div",
		{},
		h(
			"section",
			{ class: "internal-section" },
			h("h2", { text: "Sign-ups and access" }),
			setting("Sign-up mode", "Invite only means only the emails below, and existing users, can sign in.", mode),
			setting("Invited emails", "Used when sign-ups are invite only.", invited),
			setting("Maintenance mode", "Pauses sign-ins for everyone except admins.", maintenance)
		),
		h(
			"section",
			{ class: "internal-section" },
			h("h2", { text: "Announcement" }),
			setting("Banner message", "Leave empty to hide the banner.", announcement)
		),
		h(
			"section",
			{ class: "internal-section" },
			h("h2", { text: "Tools" }),
			setting("Email", "Check that sign-in codes can be delivered.", testEmail)
		),
		h("div", { class: "row save-row" }, status, save)
	);
}

async function renderAdminFeedback() {
	const { feedback } = await api("GET", "/api/admin/feedback");
	const wrap = h("section", { class: "internal-section" }, h("h2", { text: `Feedback (${feedback.length})` }));
	if (feedback.length === 0) wrap.append(h("p", { class: "empty-note", text: "No feedback yet." }));
	for (const item of feedback) {
		wrap.append(
			adminRow(
				h("span", { class: "what" }, h("span", { text: item.message }), h("small", { text: `${item.from} · ${timeAgo(item.createdAt)}` })),
				adminButton(
					"Delete",
					() => runAdmin(() => api("DELETE", `/api/admin/feedback/${item.id}`), () => renderAdminInto("feedback")),
					true
				)
			)
		);
	}
	return wrap;
}

async function main() {
	loadBanner();
	applyChromeSettings();
	renderAccount();

	if (!("serviceWorker" in navigator)) {
		setStatus("This browser does not support service workers.");
		return;
	}
	try {
		await startController();
		ui.newTab.disabled = false;
		await loadAccount();
		restoreSession();
		ui.address.focus();
	} catch (err) {
		console.error(err);
		setStatus("Setup failed: " + err.message);
	}
}

main();
