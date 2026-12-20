// Global Tab Cloak utility for MathLabOS and all web routes.
// Persists the active cloak on the user's account (/api/me & /api/me/tab-cloak), not cookies/localStorage.

const EVENT_NAME = "mathlab-tab-cloak";
let activeCloakId = "off";

function svgDataUri(svg) {
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const CLASSROOM_ICON = svgDataUri(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
	'<rect width="32" height="32" rx="6" fill="#0F9D58"/>' +
	'<rect x="4" y="6" width="24" height="18" rx="2" fill="#F4B400"/>' +
	'<rect x="6" y="8" width="20" height="14" rx="1" fill="#0F9D58"/>' +
	'<circle cx="16" cy="13" r="2.6" fill="#fff"/>' +
	'<path d="M11.5 20c0-2.3 2-3.8 4.5-3.8s4.5 1.5 4.5 3.8" fill="#fff"/>' +
	'<rect x="19" y="20" width="5" height="1.8" rx="0.6" fill="#fff"/>' +
	'</svg>'
);

const DOCS_ICON = svgDataUri(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
	'<path d="M7 2h12l7 7v19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#4285F4"/>' +
	'<path d="M19 2l7 7h-5a2 2 0 0 1-2-2V2z" fill="#A1C2FA"/>' +
	'<rect x="9" y="14" width="14" height="2.2" rx="1" fill="#fff"/>' +
	'<rect x="9" y="18.5" width="14" height="2.2" rx="1" fill="#fff"/>' +
	'<rect x="9" y="23" width="9" height="2.2" rx="1" fill="#fff"/>' +
	'</svg>'
);

const DRIVE_ICON = svgDataUri(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
	'<path d="M11.5 4h9l8.5 14.5-4.5 7.5-8.5-14.5z" fill="#FFBA00"/>' +
	'<path d="M11.5 4L3 18.5 7.5 26 16 11.5z" fill="#0066DA"/>' +
	'<path d="M7.5 26h17l4.5-7.5H12z" fill="#00AC47"/>' +
	'</svg>'
);

const CLEVER_ICON = svgDataUri(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
	'<rect width="32" height="32" rx="7" fill="#2563EB"/>' +
	'<path d="M22.2 19.6a6.8 6.8 0 1 1 0-7.2l-3.2 2a3.2 3.2 0 1 0 0 3.2z" fill="#fff"/>' +
	'</svg>'
);

export const CLOAK_PRESETS = [
	{ id: "off", label: "Off (Default)", title: "MathLabOS", icon: "/favicon.svg" },
	{ id: "canvas", label: "Canvas (Dashboard)", title: "Dashboard", icon: "/cloaks/canvas.png" },
	{ id: "classlink", label: "ClassLink (FCS)", title: "FCS", icon: "/cloaks/classlink.png" },
	{ id: "campus", label: "Infinite Campus", title: "Student Profile | Home | Infinite Campus", icon: "/cloaks/infinite-campus.png" },
	{ id: "classroom", label: "Google Classroom", title: "Home - Google Classroom", icon: CLASSROOM_ICON },
	{ id: "docs", label: "Google Docs", title: "Untitled document - Google Docs", icon: DOCS_ICON },
	{ id: "drive", label: "Google Drive", title: "My Drive - Google Drive", icon: DRIVE_ICON },
	{ id: "clever", label: "Clever", title: "Clever | Portal", icon: CLEVER_ICON },
];

export function getCloakPreset(presetId) {
	return CLOAK_PRESETS.find((p) => p.id === presetId) || CLOAK_PRESETS[0];
}

export function getSavedCloakId() {
	return activeCloakId;
}

function applyToDocument(doc, preset) {
	if (!doc) return;
	try {
		if (doc.title !== preset.title) {
			doc.title = preset.title;
		}
		const head = doc.head || doc.getElementsByTagName("head")[0];
		if (!head) return;

		const links = Array.from(doc.querySelectorAll('link[rel~="icon"], link[rel="shortcut icon"]'));
		if (links.length === 0) {
			const link = doc.createElement("link");
			link.rel = "icon";
			link.href = preset.icon;
			head.appendChild(link);
		} else {
			for (const link of links) {
				if (link.getAttribute("href") !== preset.icon) {
					link.setAttribute("href", preset.icon);
				}
			}
		}
	} catch {}
}

function applyPresetToDocuments(preset) {
	applyToDocument(document, preset);
	try {
		if (window.top && window.top !== window && window.top.document) {
			applyToDocument(window.top.document, preset);
		}
	} catch {}
}

/**
 * Apply the selected tab cloak preset across current & top documents and save to the user's account.
 */
export function applyTabCloak(presetId, { syncServer = true } = {}) {
	const preset = getCloakPreset(presetId);
	activeCloakId = preset.id;

	applyPresetToDocuments(preset);

	if (syncServer) {
		try {
			fetch("/api/me/tab-cloak", {
				method: "POST",
				credentials: "same-origin",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id: preset.id }),
			}).catch(() => {});
		} catch {}
	}

	try {
		window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { id: preset.id } }));
	} catch {}

	return preset;
}

/**
 * Load the user's saved tab cloak from their account (/api/me) and apply it globally.
 */
export async function syncTabCloakFromAccount() {
	try {
		const res = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
		if (!res.ok) return activeCloakId;
		const data = await res.json().catch(() => null);
		const id = data?.tabCloak;
		if (typeof id === "string" && CLOAK_PRESETS.some((p) => p.id === id)) {
			applyTabCloak(id, { syncServer: false });
			return id;
		}
	} catch {}
	return activeCloakId;
}

/**
 * Keep document title and favicon locked to the active cloak preset across route/title changes.
 */
export function installCloakObserver() {
	let enforcing = false;

	function enforceActiveCloak() {
		if (enforcing) return;
		const id = getSavedCloakId();
		if (id === "off") return;
		const preset = getCloakPreset(id);
		enforcing = true;
		try {
			applyPresetToDocuments(preset);
		} finally {
			enforcing = false;
		}
	}

	enforceActiveCloak();

	const head = document.head || document.getElementsByTagName("head")[0];
	let headObserver = null;
	if (head && typeof MutationObserver !== "undefined") {
		headObserver = new MutationObserver(() => {
			enforceActiveCloak();
		});
		headObserver.observe(head, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true,
			attributeFilter: ["href", "rel"],
		});
	}

	function onCloakEvent(e) {
		const nextId = e?.detail?.id ?? getSavedCloakId();
		applyPresetToDocuments(getCloakPreset(nextId));
	}

	window.addEventListener(EVENT_NAME, onCloakEvent);

	return () => {
		if (headObserver) headObserver.disconnect();
		window.removeEventListener(EVENT_NAME, onCloakEvent);
	};
}
