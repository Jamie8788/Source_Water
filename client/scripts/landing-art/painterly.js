/**
 * painterly.js — shared "paint" helpers for the offline scene painters.
 * Shapes are smooth closed paths; each is painted as a backlit mass
 * (the sun is behind the subject, upper right): shadowed body, ambient
 * gradient, a warm rim of light along the sun-facing contour, fabric
 * texture, fold strokes and a faint soft edge.
 */
export const LIGHT_DIR = { x: 0.78, y: -0.62 }   // towards the sun (screen space)
export const RIM = [255, 216, 164]
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
export const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
export function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

// Catmull-Rom → bezier smooth closed path through pts [[x,y],...]
export function smoothPath(ctx, pts, closed = true, tension = 0.5) {
  const n = pts.length
  if (n < 2) return
  const P = (i) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)]
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1])
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2)
    const c1x = p1[0] + (p2[0] - p0[0]) * tension / 3, c1y = p1[1] + (p2[1] - p0[1]) * tension / 3
    const c2x = p2[0] - (p3[0] - p1[0]) * tension / 3, c2y = p2[1] - (p3[1] - p1[1]) * tension / 3
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1])
  }
  if (closed) ctx.closePath()
}

let noisePat = null
export function noisePattern(ctx) {
  if (noisePat) return noisePat
  const c = document.createElement('canvas'); c.width = c.height = 96
  const g = c.getContext('2d'); const im = g.createImageData(96, 96); const rnd = mulberry32(5)
  for (let i = 0; i < im.data.length; i += 4) { const v = 96 + rnd() * 64; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 }
  g.putImageData(im, 0, 0)
  noisePat = ctx.createPattern(c, 'repeat')
  return noisePat
}

/**
 * paintPart(ctx, pts, opts)
 *  pts   : closed outline (smoothed)
 *  col   : base [r,g,b]
 *  size  : reference size (e.g. figure height) for rim/edge widths
 *  rim   : 0..1 rim strength (default 1)
 *  sheen : 0..1 glossy highlight (rubber/wet)
 *  dim   : 0..1 darkening for far-side parts
 *  folds : [[[x,y],...], ...] open polylines drawn as soft dark creases
 *  lit   : 0..1 how much the top catches skylight (default .4)
 *  tension: path tension
 */
export function paintPart(ctx, pts, o) {
  const { col, size } = o
  const rim = o.rim ?? 1, dim = o.dim ?? 1, tens = o.tension ?? 0.5
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  ctx.save()
  smoothPath(ctx, pts, true, tens)
  ctx.clip()
  // backlit mass: shadow tones, a little skylight on top, darker at the bottom
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  const top = mix3(col, [190, 205, 225], 0.1 * (o.lit ?? 0.4) * 2).map(v => v * 0.86 * dim)
  const bot = col.map(v => v * 0.6 * dim)
  g.addColorStop(0, rgb(top)); g.addColorStop(0.55, rgb(col.map(v => v * 0.74 * dim))); g.addColorStop(1, rgb(bot))
  ctx.fillStyle = g
  ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4)
  // fabric / surface texture
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = o.texture ?? 0.16
  ctx.fillStyle = noisePattern(ctx); ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4)
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
  // folds: soft dark creases with a thin light edge
  if (o.folds) for (const f of o.folds) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.strokeStyle = rgb([0, 0, 0], 0.22); ctx.lineWidth = size * 0.012
    smoothPath(ctx, f, false, 0.6); ctx.stroke()
    ctx.strokeStyle = rgb(mix3(col, [255, 255, 255], 0.35), 0.18); ctx.lineWidth = size * 0.005
    smoothPath(ctx, f.map(([x, y]) => [x + size * 0.006, y - size * 0.004]), false, 0.6); ctx.stroke()
  }
  // rim light: stroke the outline, then cover everything but the sun-side
  // crescent with the shape shifted away from the light
  if (rim > 0) {
    const w = size * (o.rimWidth ?? 0.016)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = rgb(RIM, 0.95 * rim); ctx.lineWidth = w * 2
    smoothPath(ctx, pts, true, tens); ctx.stroke()
    ctx.strokeStyle = rgb([255, 240, 215], 0.6 * rim); ctx.lineWidth = w * 0.7
    smoothPath(ctx, pts, true, tens); ctx.stroke()
    ctx.save()
    ctx.translate(-LIGHT_DIR.x * w, -LIGHT_DIR.y * w)
    smoothPath(ctx, pts, true, tens); ctx.clip()
    ctx.translate(LIGHT_DIR.x * w, LIGHT_DIR.y * w)
    ctx.fillStyle = g; ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4)
    ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = o.texture ?? 0.16
    ctx.fillStyle = noisePattern(ctx); ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4)
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
    if (o.folds) for (const f of o.folds) { ctx.strokeStyle = rgb([0, 0, 0], 0.22); ctx.lineWidth = size * 0.012; smoothPath(ctx, f, false, 0.6); ctx.stroke() }
    ctx.restore()
  }
  // glossy sheen (rubber, wet skin)
  if (o.sheen) {
    const sg = ctx.createLinearGradient(x0, 0, x1, 0)
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.62, `rgba(255,250,240,${0.18 * o.sheen})`); sg.addColorStop(0.72, `rgba(255,250,240,${0.3 * o.sheen})`); sg.addColorStop(0.85, 'rgba(255,255,255,0)')
    ctx.fillStyle = sg; ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4)
  }
  ctx.restore()
  // faint soft edge
  ctx.save()
  ctx.strokeStyle = rgb([20, 16, 24], o.edge ?? 0.22); ctx.lineWidth = size * 0.004; ctx.lineJoin = 'round'
  smoothPath(ctx, pts, true, tens); ctx.stroke()
  ctx.restore()
}

// soft ambient-occlusion shadow (ellipse with blur) — contact shadows
export function softShadow(ctx, x, y, rx, ry, alpha = 0.35, blur = 6) {
  ctx.save(); ctx.filter = `blur(${blur}px)`
  ctx.fillStyle = `rgba(30,24,34,${alpha})`
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

// a thick strip from p1 to p2 with width profile w(t) and optional sway; returns outline pts
export function strip(p1, p2, w1, w2, opts = {}) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y, L = Math.hypot(dx, dy) || 1
  const nx = -dy / L, ny = dx / L
  const n = opts.segments ?? 6
  const bulge = opts.bulge ?? 0.08, bend = opts.bend ?? 0
  const left = [], right = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const w = (w1 + (w2 - w1) * t) * (1 + bulge * Math.sin(t * Math.PI))
    const cx = p1.x + dx * t + nx * bend * Math.sin(t * Math.PI) * L, cy = p1.y + dy * t + ny * bend * Math.sin(t * Math.PI) * L
    left.push([cx + nx * w / 2, cy + ny * w / 2]); right.push([cx - nx * w / 2, cy - ny * w / 2])
  }
  // rounded ends
  const capA = [p1.x - (dx / L) * w1 * 0.35, p1.y - (dy / L) * w1 * 0.35]
  const capB = [p2.x + (dx / L) * w2 * 0.35, p2.y + (dy / L) * w2 * 0.35]
  return [capA, ...left, capB, ...right.reverse()]
}
