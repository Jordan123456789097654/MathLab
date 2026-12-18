// Runs installed extensions on a page once it has loaded. Scripts run inside the page, with a small API object.
import { hostOf, saveState } from "./state.js";

export const PERMISSION_TEXT = {
	"run-script": "run scripts on matching sites",
	"inject-css": "change how matching sites look",
	storage: "save its own data to your account",
};

export function hostMatches(hostname, patterns) {
	const host = String(hostname || "").toLowerCase().replace(/\.$/, "");
	if (!host || !Array.isArray(patterns)) return false;
	return patterns.some((raw) => {
		const p = String(raw || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
		if (!p) return false;
		return p === "*" || host === p || host.endsWith("." + p);
	});
}

// Applies enabled extensions that match this page. Errors are reported through onError.
export function runExtensions({ iframe, url, state, onError }) {
	const host = hostOf(url);
	if (!host) return;
	let doc;
	let win;
	try {
		doc = iframe.contentDocument;
		win = iframe.contentWindow;
	} catch {
		return;
	}
	if (!doc || !win) return;

	for (const ext of Object.values(state.installed)) {
		if (!ext.enabled || !hostMatches(host, ext.matches)) continue;
		try {
			if (ext.css && ext.permissions.includes("inject-css")) {
				doc.querySelectorAll("style[data-extension]").forEach((el) => {
					if (el.dataset.extension === ext.id) el.remove();
				});
				const style = doc.createElement("style");
				style.textContent = ext.css;
				style.dataset.extension = ext.id;
				(doc.head || doc.documentElement).append(style);
			}
			if (ext.js && ext.permissions.includes("run-script")) {
				const run = win.eval(`(function (sj) {\n${ext.js}\n})`);
				run(makeApi(ext, url, state, onError));
			}
		} catch (err) {
			onError(`[${ext.name}] ${err && err.message ? err.message : err}`);
		}
	}
}

// The small API an extension script gets: logging, its own storage (if permitted), and its settings.
function makeApi(ext, url, state, onError) {
	const store = () => {
		if (!ext.permissions.includes("storage")) throw new Error("This extension does not have the storage permission.");
		return (state.extensionData[ext.id] ??= {});
	};
	return {
		id: ext.id,
		name: ext.name,
		url,
		settings: ext.settings ?? {},
		log: (...args) => console.info(`[${ext.name}]`, ...args),
		error: (...args) => onError(`[${ext.name}] ` + args.join(" ")),
		storage: {
			get: (key) => store()[String(key)] ?? null,
			set: (key, value) => {
				store()[String(key)] = value;
				saveState(state);
			},
			remove: (key) => {
				delete store()[String(key)];
				saveState(state);
			},
		},
	};
}
