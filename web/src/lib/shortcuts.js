// Keyboard shortcuts: the actions, their default keys, and matching a key press to an action.
export const ACTIONS = [
	{ id: "newTab", label: "New tab", combo: "ctrl+t" },
	{ id: "newIncognito", label: "New incognito tab", combo: "ctrl+shift+n" },
	{ id: "reopenClosed", label: "Reopen closed tab", combo: "ctrl+shift+t" },
	{ id: "closeTab", label: "Close tab", combo: "ctrl+w" },
	{ id: "nextTab", label: "Next tab", combo: "ctrl+tab" },
	{ id: "focusAddress", label: "Focus the address bar", combo: "ctrl+l" },
	{ id: "find", label: "Find in page", combo: "ctrl+f" },
	{ id: "reload", label: "Reload", combo: "ctrl+r" },
	{ id: "back", label: "Back", combo: "alt+arrowleft" },
	{ id: "forward", label: "Forward", combo: "alt+arrowright" },
	{ id: "history", label: "History", combo: "ctrl+h" },
	{ id: "settings", label: "Settings", combo: "ctrl+," },
	{ id: "bookmark", label: "Bookmark this page", combo: "ctrl+d" },
	{ id: "tabSearch", label: "Search tabs", combo: "ctrl+shift+a" },
];

export function defaultShortcuts() {
	return Object.fromEntries(ACTIONS.map((a) => [a.id, a.combo]));
}

// Turns a key press into a combo string such as "ctrl+shift+t".
export function comboFrom(event) {
	if (!event.key) return "";
	const parts = [];
	if (event.ctrlKey || event.metaKey) parts.push("ctrl");
	if (event.shiftKey) parts.push("shift");
	if (event.altKey) parts.push("alt");
	const key = event.key.toLowerCase();
	if (!["control", "shift", "alt", "meta"].includes(key)) parts.push(key);
	return parts.join("+");
}

// Finds which action a combo belongs to, using the user's settings (falling back to the defaults).
export function actionFor(combo, shortcuts) {
	const map = { ...defaultShortcuts(), ...(shortcuts || {}) };
	return Object.keys(map).find((id) => map[id] === combo) ?? null;
}

// Shows a combo as readable text, such as "Ctrl+Shift+T".
export function prettyCombo(combo) {
	return combo
		.split("+")
		.map((p) => (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
		.join("+");
}
