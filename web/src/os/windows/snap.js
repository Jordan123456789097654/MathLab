// snap.js — pure geometry helpers for ChromeOS window snapping.
// No React dependency.

const EDGE = 18;    // px from screen edge required to trigger any snap
const CORNER = 90;  // px from adjacent edge to promote edge snap into quarter snap

/**
 * Given a pointer position, return which snap zone (if any) is active.
 * Requires the pointer to actually touch an edge (within EDGE px) before snapping.
 */
export function snapZoneFor(pointerX, pointerY, viewportW, viewportH) {
	const atLeft = pointerX < EDGE;
	const atRight = pointerX > viewportW - EDGE;
	const atTop = pointerY < EDGE;
	const atBottom = pointerY > viewportH - EDGE;

	if (!atLeft && !atRight && !atTop && !atBottom) return null;

	const nearLeft = pointerX < CORNER;
	const nearRight = pointerX > viewportW - CORNER;
	const nearTop = pointerY < CORNER;
	const nearBottom = pointerY > viewportH - CORNER;

	if ((atLeft && nearTop) || (atTop && nearLeft)) return "tl";
	if ((atRight && nearTop) || (atTop && nearRight)) return "tr";
	if ((atLeft && nearBottom) || (atBottom && nearLeft)) return "bl";
	if ((atRight && nearBottom) || (atBottom && nearRight)) return "br";

	if (atTop) return "max";
	if (atLeft) return "left";
	if (atRight) return "right";

	return null;
}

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
		default:      return { x: 0,  y: 0,  w: 840,             h: 600            };
	}
}
