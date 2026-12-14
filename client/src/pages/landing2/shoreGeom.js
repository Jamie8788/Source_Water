/**
 * Shared geometry of the golden-hour shoreline (virtual 1600×900 space).
 * Used by the offline painter (scripts/landing-art) that bakes the background
 * layers AND by the live scene, so people, shadows and hotspots sit exactly
 * on the baked sand, dock and water.
 */
export const VW = 1600
export const VH = 900
export const HOR = 400                      // lake horizon
export const SUN = { x: 1180, y: 336 }      // low sun, upper right
export const LIGHT = { dx: -1, dy: 0.18 }   // ground-shadow direction (away from the sun)
export const SHADOW_LEN = 2.6               // shadow length ÷ object height

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// Beach waterline (sand meets lake) for the open beach, x ≤ ~1230.
function wlBeach(x) {
  const u = x / VW
  return 650 - 26 * Math.sin(u * Math.PI) + 14 * Math.sin(u * 6.3 + 1.2) + 6 * Math.sin(u * 17 + 0.4)
}
// Far edge of the cove point (land meets water), x ≥ ~1310.
export function shoreRight(x) {
  return 545 + 30 * Math.min(1, Math.max(0, (x - 1310) / 290))
}
// The actual waterline across the whole frame: the beach, then it bends away
// from the viewer along the cove point on the right.
export function waterline(x) {
  const t = smooth(1230, 1330, x)
  return wlBeach(x) * (1 - t) + shoreRight(x) * t
}
// Left forested shore: where land meets water, x ≤ 560 (reaches the horizon).
export function shoreLeft(x) {
  if (x >= 560) return HOR
  return 462 - 62 * Math.pow(x / 560, 1.5)
}

// Dock: from the sand (A) out into the lake (B), narrowing with perspective.
export const DOCK = { ax: 870, ay: 614, bx: 1040, by: 452, wA: 112, wB: 46 }
export function dockPoint(t) { // 0 = on the sand, 1 = lake end
  return { x: DOCK.ax + (DOCK.bx - DOCK.ax) * t, y: DOCK.ay + (DOCK.by - DOCK.ay) * t, w: DOCK.wA + (DOCK.wB - DOCK.wA) * t }
}

// Creek entering the lake at the corner of the cove. Centre line + half width.
export function creek(t) { // t: 0 = mouth at the lake, 1 = bottom of frame
  const x = 1215 + 60 * t + 55 * t * t
  const y = 632 + 268 * t
  const hw = 28 + 34 * t
  return { x, y, hw }
}

// Perspective scale for a standing person whose feet are at y.
export function personScale(y) {
  // 0.42 at the far shore (y≈455) … 1.0 at the waterline … 1.55 at the bottom
  if (y < 620) return 0.42 + 0.58 * Math.max(0, (y - 455) / 165)
  return 1 + 0.55 * Math.min(1, (y - 620) / 280)
}
