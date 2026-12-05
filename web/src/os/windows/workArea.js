// The part of the screen windows may use: everything above the shelf.
// Keep SHELF_H in step with the shelf height in chrome-v2.css.
export const SHELF_H = 56;

export function workArea() {
	return {
		w: globalThis.innerWidth || 1280,
		h: Math.max(200, (globalThis.innerHeight || 800) - SHELF_H),
	};
}
