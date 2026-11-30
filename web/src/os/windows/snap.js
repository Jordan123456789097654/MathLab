// snap.js — pure geometry helpers for window snapping.
// No React dependency.

const EDGE = 20;    // px from edge → left / right / max snap
const CORNER = 100; // px from corner → quarter snap

/**
 * Given a pointer position, return which snap zone (if any) is active.
 * @param {number} pointerX
 * @param {number} pointerY
 * @param {number} viewportW
 * @param {number} viewportH
 * @returns {"left"|"right"|"max"|"tl"|"tr"|"bl"|"br"|null}
 */
export function snapZoneFor(pointerX, pointerY, viewportW, viewportH) {
	const nearLeft   = pointerX < CORNER;
	const nearRight  = pointerX > viewportW - CORNER;
	const nearTop    = pointerY < CORNER;
	const nearBottom = pointerY > viewportH - CORNER;

	// Quarters take priority over edges
	if (nearLeft  && nearTop)    return "tl";
	if (nearRight && nearTop)    return "tr";
	if (nearLeft  && nearBottom) return "bl";
	if (nearRight && nearBottom) return "br";

	if (pointerY < EDGE)              return "max";
	if (pointerX < EDGE)              return "left";
	if (pointerX > viewportW - EDGE)  return "right";

	return null;
}

/**
 * Given a zone, return the rectangle {x, y, w, h} the window should occupy.
 * @param {string} zone
 * @param {number} viewportW
 * @param {number} viewportH
 * @returns {{x:number,y:number,w:number,h:number}}
 */
export function snapRect(zone, viewportW, viewportH) {
	const hw = Math.floor(viewportW / 2);
	const hh = Math.floor(viewportH / 2);
	switch (zone) {
		case "left":  return { x: 0,  y: 0,  w: hw,              h: viewportH      };
		case "right": return { x: hw, y: 0,  w: viewportW - hw,  h: viewportH      };
		case "max":   return { x: 0,  y: 0,  w: viewportW,       h: viewportH      };
		case "tl":    return { x: 0,  y: 0,  w: hw,              h: hh             };
		case "tr":    return { x: hw, y: 0,  w: viewportW - hw,  h: hh             };
		case "bl":    return { x: 0,  y: hh, w: hw,              h: viewportH - hh };
		case "br":    return { x: hw, y: hh, w: viewportW - hw,  h: viewportH - hh };
		default:      return { x: 0,  y: 0,  w: 800,             h: 600            };
	}
}
