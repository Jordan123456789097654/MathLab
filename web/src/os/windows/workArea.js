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

export function getOsScale() {
	try {
		const val = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--os-font-scale"));
		if (Number.isFinite(val) && val >= 0.5 && val <= 2) return val;
	} catch {}
	return 1;
}

export function workArea() {
	const scale = getOsScale();
	const shelfReserve = isShelfAutoHidden() ? 0 : SHELF_H;
	return {
		w: Math.round((globalThis.innerWidth || 1280) / scale),
		h: Math.max(200, Math.round((globalThis.innerHeight || 800) / scale) - shelfReserve),
	};
}
