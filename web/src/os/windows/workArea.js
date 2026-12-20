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

export function getOsZoom() {
	try {
		const root = document.querySelector(".os-root");
		if (root) {
			const z = parseFloat(getComputedStyle(root).zoom);
			if (Number.isFinite(z) && z > 0) return z;
		}
	} catch {}
	return 1;
}

export function workArea() {
	const shelfReserve = isShelfAutoHidden() ? 0 : SHELF_H;
	const z = getOsZoom();
	return {
		w: Math.round((globalThis.innerWidth || 1280) / z),
		h: Math.max(200, Math.round((globalThis.innerHeight || 800) / z) - shelfReserve),
	};
}
