// The part of the screen windows may use: everything above the ChromeOS shelf.
// When shelf auto-hide is enabled, windows may use the full viewport height.
export const SHELF_H = 56;

export function isShelfAutoHidden() {
	try {
		const all = JSON.parse(localStorage.getItem("mathlabos-shell-v1") ?? "{}");
		return Boolean(all.autoHide);
	} catch {
		return false;
	}
}

export function workArea() {
	const shelfReserve = isShelfAutoHidden() ? 0 : SHELF_H;
	return {
		w: globalThis.innerWidth || 1280,
		h: Math.max(200, (globalThis.innerHeight || 800) - shelfReserve),
	};
}
