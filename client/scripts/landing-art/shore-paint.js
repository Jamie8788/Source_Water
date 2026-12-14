/**
 * Offline painter for the shoreline background. Runs inside headless Chromium
 * (see bake.mjs). Paints four layers at S× the 1600×900 virtual space:
 *   far   — sky, lit clouds, sun, distant headlands (opaque)
 *   water — the lake: mirrored sky/forest with ripple displacement, Fresnel,
 *           sun glitter, transparent shallows and swash foam (alpha)
 *   land  — left forest, cove point, beach sand (wet/dry), granite, creek,
 *           dock with long shadows, driftwood, pebbles, dune grass (alpha)
 *   fg    — out-of-focus foreground grass (alpha)
 * Everything is procedural: no external images.
 */
import { VW, VH, HOR, SUN, LIGHT, SHADOW_LEN, waterline, shoreLeft, shoreRight, dockPoint, creek } from '/src/pages/landing2/shoreGeom.js'

// ── utilities ────────────────────────────────────────────────────────────
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function makeNoise(seed) {
  const rnd = mulberry32(seed)
  const perm = new Uint8Array(512), G = new Float32Array(512)
  const p = []; for (let i = 0; i < 256; i++) p[i] = i
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t }
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; G[i] = rnd() }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
  function n2(x, y) {
    const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y, xi = X & 255, yi = Y & 255
    const a = G[perm[perm[xi] + yi]], b = G[perm[perm[xi + 1] + yi]], c = G[perm[perm[xi] + yi + 1]], d = G[perm[perm[xi + 1] + yi + 1]]
    const u = fade(xf), v = fade(yf)
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v
  }
  function fbm(x, y, oct = 5, gain = 0.5) { let s = 0, a = 1, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * n2(x * f + i * 17.3, y * f + i * 9.1); n += a; a *= gain; f *= 2.03 } return s / n }
  return { n2, fbm, rnd }
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
function grad(stops, t) {
  if (t <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [t0, c0] = stops[i - 1], [t1, c1] = stops[i]; return mix3(c0, c1, (t - t0) / (t1 - t0)) }
  return stops[stops.length - 1][1]
}

const N = makeNoise(7)
const SKY = [[0, [40, 82, 134]], [0.3, [105, 152, 194]], [0.58, [178, 196, 206]], [0.84, [238, 203, 158]], [1, [255, 218, 170]]]
function skyBase(x, y) {
  const t = clamp(y / HOR, 0, 1)
  let c = grad(SKY, t)
  const d = Math.hypot(x - SUN.x, y - SUN.y)
  const glow = Math.exp(-(d / 560) * (d / 560) * 2.4)
  c = mix3(c, [255, 228, 176], glow * 0.8)
  const core = Math.exp(-(d / 130) * (d / 130) * 2)
  c = mix3(c, [255, 246, 220], core * 0.9)
  const haze = Math.pow(1 - clamp((HOR - y) / 110, 0, 1), 2)
  return mix3(c, [255, 226, 190], haze * 0.45)
}
const HORIZON_COL = skyBase(600, HOR - 1)

// ── main entry ───────────────────────────────────────────────────────────
export async function paintShore({ S = 2, quality = 0.86 } = {}) {
  const W = VW * S, H = VH * S
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c }
  const far = mk(), water = mk(), land = mk(), fg = mk(), above = mk()

  paintSky(far, S)
  paintHeadlands(far.getContext('2d'), S)
  // reflection source = sky + left forest (the forest itself is in the land layer)
  above.getContext('2d').drawImage(far, 0, 0)
  paintLeftForest(above.getContext('2d'), S)
  paintWater(water, above, S)
  const lctx = land.getContext('2d')
  paintLeftForest(lctx, S)
  paintBeach(land, S)
  paintCovePoint(lctx, S)
  paintCreek(lctx, S)
  paintGranite(lctx, S)
  paintDock(lctx, S)
  paintBeachDetails(lctx, S)
  paintForeground(fg.getContext('2d'), S)

  // preview composite at 1× for checking
  const prev = document.createElement('canvas'); prev.width = VW; prev.height = VH
  const pc = prev.getContext('2d')
  for (const c of [far, water, land, fg]) pc.drawImage(c, 0, 0, VW, VH)
  return {
    layers: { far: far.toDataURL('image/webp', quality), water: water.toDataURL('image/webp', quality), land: land.toDataURL('image/webp', quality), fg: fg.toDataURL('image/webp', quality) },
    preview: prev.toDataURL('image/png'),
  }
}

// ── sky + clouds + sun ───────────────────────────────────────────────────
function paintSky(cv, S) {
  const ctx = cv.getContext('2d')
  const W = cv.width, H = cv.height
  // clouds + gradient at half resolution (soft anyway), upscaled
  const hs = Math.max(1, S / 2)
  const cw = Math.round(VW * hs), ch = Math.round(VH * hs)
  const tmp = document.createElement('canvas'); tmp.width = cw; tmp.height = ch
  const tctx = tmp.getContext('2d')
  const img = tctx.createImageData(cw, ch)
  const d = img.data
  for (let py = 0; py < ch; py++) {
    const vy = py / hs
    for (let px = 0; px < cw; px++) {
      const vx = px / hs
      let c = skyBase(vx, Math.min(vy, HOR))
      if (vy < HOR + 2) {
        const nx = vx / VW, ny = vy / HOR
        // high cirrus streaks
        const f1 = N.fbm(nx * 3.1 + 0.7, ny * 13 + 3.1, 5)
        const d1 = smooth(0.56, 0.74, f1) * smooth(0.75, 0.25, ny) * 0.55
        const sunK = Math.exp(-Math.hypot(vx - SUN.x, vy - SUN.y) / 700)
        c = mix3(c, mix3([250, 236, 222], [255, 214, 176], sunK), d1)
        // low stratocumulus bank, flattened toward the horizon, lit from below
        if (ny > 0.42) {
          const q = 1 / (1.06 - ny)
          const sx = nx * 2.6 + ny * 0.3, sy = q * 1.7
          const f = N.fbm(sx, sy, 5, 0.52)
          const band = smooth(0.42, 0.66, ny) * (1 - smooth(0.9, 1, ny) * 0.75)
          const dens = smooth(0.5, 0.64, f) * band
          if (dens > 0.002) {
            const fa = N.fbm(sx, sy - 0.035 * q, 5, 0.52)
            const lit = clamp((fa - f) * 7 + 0.42, 0, 1)
            const litCol = mix3([236, 160, 125], [255, 222, 182], sunK)
            const shadeCol = mix3([118, 104, 132], [150, 128, 140], sunK * 0.5)
            c = mix3(c, mix3(shadeCol, litCol, lit), dens * 0.92)
          }
        }
      } else c = HORIZON_COL
      const i = (py * cw + px) * 4
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
    }
  }
  tctx.putImageData(img, 0, 0)
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(tmp, 0, 0, W, H)
  // sun disc + bloom (over the clouds, slightly veiled)
  ctx.save(); ctx.scale(S, S)
  ctx.globalCompositeOperation = 'lighter'
  let g = ctx.createRadialGradient(SUN.x, SUN.y, 0, SUN.x, SUN.y, 260)
  g.addColorStop(0, 'rgba(255,214,150,0.55)'); g.addColorStop(0.35, 'rgba(255,190,120,0.16)'); g.addColorStop(1, 'rgba(255,170,100,0)')
  ctx.fillStyle = g; ctx.fillRect(SUN.x - 260, SUN.y - 260, 520, 520)
  g = ctx.createRadialGradient(SUN.x, SUN.y, 0, SUN.x, SUN.y, 46)
  g.addColorStop(0, 'rgba(255,250,232,0.95)'); g.addColorStop(0.55, 'rgba(255,236,190,0.8)'); g.addColorStop(1, 'rgba(255,220,160,0)')
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(SUN.x, SUN.y, 46, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

// ── distant headlands + island (atmospheric perspective) ─────────────────
function paintHeadlands(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  const ridge = (x0, x1, topBase, amp, freq, col, seed, fringe = 2.2) => {
    ctx.beginPath(); ctx.moveTo(x0, HOR + 1)
    for (let x = x0; x <= x1; x += 2) {
      const edge = Math.min(1, (x - x0) / 90, (x1 - x) / 90)
      const h = amp * N.fbm(x * freq + seed, seed, 4) * Math.pow(edge, 0.6)
      const fr = (N.n2(x * 0.3 + seed, 0.5) - 0.5) * fringe
      ctx.lineTo(x, topBase - h + fr)
    }
    ctx.lineTo(x1, HOR + 1); ctx.closePath()
    const g = ctx.createLinearGradient(0, topBase - amp, 0, HOR)
    g.addColorStop(0, rgb(col)); g.addColorStop(1, rgb(mix3(col, HORIZON_COL, 0.5)))
    ctx.fillStyle = g; ctx.fill()
  }
  const hz = HORIZON_COL
  ridge(-20, 760, 398, 36, 0.0021, mix3([118, 128, 164], hz, 0.42), 3.3)   // far left range
  ridge(120, 620, 400, 24, 0.0036, mix3([92, 108, 142], hz, 0.3), 8.1)     // nearer left ridge
  ridge(1265, 1500, 401, 11, 0.006, mix3([190, 166, 160], hz, 0.5), 5.7, 1.4)  // island in the sun's haze
  ridge(1500, 1640, 400, 20, 0.004, mix3([126, 120, 150], hz, 0.45), 2.2)  // far right land
  ctx.restore()
}

// ── trees ────────────────────────────────────────────────────────────────
const HAZE = [176, 190, 208]
function spruce(ctx, x, base, h, haze, rnd) {
  // boreal spruce/fir: narrow, irregular, dark; sun catches the right side
  const narrow = rnd() < 0.35
  const w = h * (narrow ? 0.13 + rnd() * 0.05 : 0.2 + rnd() * 0.09)
  const tiers = 6 + Math.round(h / 16)
  const hue = rnd()
  const col = mix3([22, 44, 34], [38, 66, 40], hue)
  const lit = mix3([84, 112, 62], [122, 142, 72], hue)
  const dark = mix3(col, HAZE, haze), light = mix3(lit, [206, 214, 226], haze)
  ctx.fillStyle = rgb(mix3([52, 38, 28], HAZE, haze))
  ctx.fillRect(x - Math.max(0.8, w * 0.06), base - h * 0.4, Math.max(1.6, w * 0.12), h * 0.4)
  const lean = (rnd() - 0.5) * 0.06
  for (let i = 0; i < tiers; i++) {
    const p = i / tiers
    const ty = base - h * p * 0.93
    const cx = x + lean * h * p
    const tw = w * Math.pow(1 - p, 0.8) * (0.7 + rnd() * 0.5)
    const th = (h / tiers) * (1.6 + rnd() * 0.8)
    ctx.fillStyle = rgb(dark)
    ctx.beginPath(); ctx.moveTo(cx - tw, ty + (rnd() - 0.5) * 3)
    const n = 4
    for (let k = 1; k <= n; k++) { const q = k / n; ctx.lineTo(cx - tw + tw * q, ty - th * (q + (rnd() - 0.5) * 0.4)) }
    for (let k = 1; k <= n; k++) { const q = k / n; ctx.lineTo(cx + tw * q, ty - th * (1 - q + (rnd() - 0.5) * 0.4)) }
    ctx.closePath(); ctx.fill()
    if (rnd() < 0.7) { ctx.fillStyle = rgb(light, 0.42); ctx.beginPath(); ctx.moveTo(cx + tw * 0.1, ty - th * 0.9); ctx.lineTo(cx + tw * (0.75 + rnd() * 0.25), ty); ctx.lineTo(cx + tw * 0.35, ty + 1); ctx.closePath(); ctx.fill() }
  }
  // tip
  ctx.fillStyle = rgb(dark); ctx.beginPath(); ctx.moveTo(x + lean * h, base - h * 1.02); ctx.lineTo(x + lean * h - w * 0.12, base - h * 0.9); ctx.lineTo(x + lean * h + w * 0.12, base - h * 0.9); ctx.closePath(); ctx.fill()
}
function birch(ctx, x, base, h, haze, rnd) {
  ctx.strokeStyle = rgb(mix3([214, 210, 200], HAZE, haze)); ctx.lineWidth = Math.max(1, h * 0.028)
  ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x + (rnd() - 0.5) * 5, base - h * 0.78); ctx.stroke()
  const can = mix3([62, 84, 46], HAZE, haze), can2 = mix3([104, 118, 58], [206, 214, 226], haze)
  for (let i = 0; i < 12; i++) {
    const cy = base - h * (0.4 + rnd() * 0.56), cx = x + (rnd() - 0.5) * h * 0.42, r = h * (0.045 + rnd() * 0.06)
    ctx.fillStyle = rgb(cx > x + 2 ? can2 : can, 0.85); ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.3, r, rnd(), 0, Math.PI * 2); ctx.fill()
  }
}
// rows of trees along baseAt(x); hazeAt(x, row) gives atmospheric fade
function treeline(ctx, x0, x1, baseAt, hMin, hMax, rows, hazeAt, seed, S) {
  const rnd = mulberry32(seed)
  ctx.save(); ctx.scale(S, S)
  for (let r = rows - 1; r >= 0; r--) {
    const yOff = r * 9
    for (let x = x0 + rnd() * 10; x < x1; x += 4 + rnd() * 7) {
      const haze = clamp(hazeAt(x, r), 0, 0.85)
      // trees shrink with distance (perspective) — scaleAt is optional
      const k = treeline.scaleAt ? treeline.scaleAt(x) : 1
      const h = lerp(hMin, hMax, Math.pow(rnd(), 0.8)) * (1 - r * 0.12) * k
      const base = baseAt(x) - yOff * k + (rnd() - 0.5) * 5
      if (rnd() < 0.06) birch(ctx, x, base, h * 0.85, haze, rnd)
      else spruce(ctx, x, base, h, haze, rnd)
    }
  }
  ctx.restore()
}

// ── left forested shore ──────────────────────────────────────────────────
function paintLeftForest(ctx, S) {
  // thin rocky shore strip under the trees (the hill itself is all trees)
  ctx.save(); ctx.scale(S, S)
  ctx.beginPath(); ctx.moveTo(-10, shoreLeft(0) - 12)
  for (let x = 0; x <= 560; x += 4) ctx.lineTo(x, shoreLeft(x) + 1)
  for (let x = 560; x >= 0; x -= 4) ctx.lineTo(x, shoreLeft(x) - 10 - 8 * (1 - x / 560))
  ctx.closePath()
  ctx.fillStyle = '#3a3f3a'; ctx.fill()
  ctx.strokeStyle = 'rgba(132,124,112,0.8)'; ctx.lineWidth = 1.6
  ctx.beginPath(); for (let x = 0; x <= 540; x += 3) ctx.lineTo(x, shoreLeft(x) - 1 + (N.n2(x * 0.1, 2) - 0.5) * 2); ctx.stroke()
  ctx.restore()
  // forest: 5 rows, smaller and hazier toward the vanishing point
  treeline.scaleAt = (x) => 1 - 0.62 * Math.pow(clamp(x / 560, 0, 1), 1.3)
  treeline(ctx, -20, 560, (x) => shoreLeft(x) - 2, 40, 100, 5, (x, r) => 0.04 + r * 0.12 + 0.4 * Math.pow(x / 560, 2), 11, S)
  treeline.scaleAt = null
  // low mist lying on the far water by the shore
  ctx.save(); ctx.scale(S, S)
  const g = ctx.createLinearGradient(0, HOR - 6, 0, HOR + 46)
  g.addColorStop(0, rgb([255, 236, 214], 0)); g.addColorStop(0.4, rgb([255, 236, 214], 0.28)); g.addColorStop(1, rgb([255, 236, 214], 0))
  ctx.fillStyle = g; ctx.fillRect(360, HOR - 6, 420, 52)
  ctx.restore()
}

// ── the lake ─────────────────────────────────────────────────────────────
function paintWater(cv, above, S) {
  const W = cv.width, H = cv.height
  const ctx = cv.getContext('2d')
  const src = above.getContext('2d').getImageData(0, 0, W, H).data
  const yEnd = Math.min(H, Math.ceil(720 * S))
  const img = ctx.createImageData(W, yEnd - HOR * S)
  const d = img.data
  const sunCol = [255, 214, 150]
  for (let py = HOR * S; py < yEnd; py++) {
    const vy = py / S
    for (let px = 0; px < W; px++) {
      const vx = px / S
      const i = ((py - HOR * S) * W + px) * 4
      const wl = waterline(vx)
      const fd = wl - vy                      // distance above the waterline
      if (fd < -7) continue
      if (vx < 560 && vy < shoreLeft(vx)) continue   // left land covers this
      const p = clamp((vy - HOR) / (wl - HOR), 0, 1)
      // displaced mirror sample
      const ampX = 2 + 22 * p * p, ampY = 1.5 + 30 * p * p
      const nx = N.n2(vx * 0.011 + 3.1, vy * 0.085) - 0.5
      const ny = N.n2(vx * 0.028 + 9.3, vy * 0.13 + 2) - 0.5
      const rx = clamp(vx + nx * ampX, 0, VW - 1)
      const ry = clamp(HOR - (vy - HOR) * 0.98 + ny * ampY, 0, HOR - 1)
      const sx = (rx * S) | 0, sy = (ry * S) | 0, sy2 = Math.max(0, sy - ((2 + 6 * p) * S) | 0)
      const j = (sy * W + sx) * 4, j2 = (sy2 * W + sx) * 4
      const refl = [(src[j] + src[j2]) * 0.5, (src[j + 1] + src[j2 + 1]) * 0.5, (src[j + 2] + src[j2 + 2]) * 0.5]
      const R = 0.9 - 0.55 * Math.pow(p, 0.7)
      let base = mix3([20, 66, 92], [44, 104, 116], p)
      if (p > 0.84) { const sh = (p - 0.84) / 0.16; const ca = 0.85 + 0.3 * N.n2(vx * 0.05, vy * 0.08 + 1); base = mix3(base, [146, 132, 98].map(v => v * ca), sh * 0.85) }
      let c = mix3(base, refl, R)
      // wavelets
      const wv = (N.n2(vx * 0.02 + 1, vy * 0.5 + 5) - 0.5) * (0.06 + 0.26 * p)
      c = [c[0] * (1 + wv), c[1] * (1 + wv), c[2] * (1 + wv)]
      // sun glitter path
      const colW = 45 + 170 * p
      const dx = Math.abs(vx - SUN.x)
      if (dx < colW) {
        const fall = 1 - dx / colW
        const gl = N.n2(vx * 0.09 + 1, vy * 0.75)
        const k = Math.max(0, (gl - (0.7 - 0.12 * p)) * 5) * fall
        c = mix3(c, sunCol, Math.min(1, k * 0.95))
        c = mix3(c, [255, 206, 140], 0.14 * fall * (1 - p * 0.55))
      }
      // swash foam
      if (fd < 16) {
        const fo = smooth(16, 1, fd) * (0.45 + 0.55 * N.n2(vx * 0.06, vy * 0.2 + 4))
        c = mix3(c, [242, 241, 236], fo * 0.85)
      }
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]
      d[i + 3] = fd < 0 ? 255 * clamp(1 + fd / 7, 0, 1) : 255
    }
  }
  ctx.putImageData(img, 0, HOR * S)
  // soft horizon blend
  ctx.save(); ctx.scale(S, S)
  const g = ctx.createLinearGradient(0, HOR, 0, HOR + 14)
  g.addColorStop(0, rgb(HORIZON_COL, 0.5)); g.addColorStop(1, rgb(HORIZON_COL, 0))
  ctx.fillStyle = g; ctx.fillRect(0, HOR, VW, 14)
  ctx.restore()
}

// ── beach sand (per-pixel) ───────────────────────────────────────────────
function paintBeach(cv, S) {
  const W = cv.width, H = cv.height
  const ctx = cv.getContext('2d')
  const y0 = Math.floor(540 * S)
  const img = ctx.createImageData(W, H - y0)
  const d = img.data
  const dry = [214, 192, 150], wet = [148, 126, 92]
  for (let py = y0; py < H; py++) {
    const vy = py / S
    for (let px = 0; px < W; px++) {
      const vx = px / S
      const wl = waterline(vx)
      const dd = vy - wl
      if (dd < -4) continue
      const i = ((py - y0) * W + px) * 4
      const w = smooth(85, 0, dd)
      let c = mix3(dry, wet, w)
      c = mix3(c, HORIZON_COL, w * w * 0.3)      // wet sand mirrors the sky
      const g = (N.n2(vx * 0.9, vy * 0.9) - 0.5) * 20 + (N.n2(vx * 0.07, vy * 0.07) - 0.5) * 16
      const rp = Math.sin(vy * 0.35 + N.n2(vx * 0.012, vy * 0.012) * 14) * 3 * (1 - w)
      const light = 0.9 + 0.14 * (vx / VW) - 0.05 * smooth(700, 900, vy)
      c = [(c[0] + g + rp) * light, (c[1] + g + rp) * light, (c[2] + g + rp * 0.6) * light]
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]
      d[i + 3] = 255 * clamp((dd + 4) / 6, 0, 1)
    }
  }
  ctx.putImageData(img, 0, y0)
}

// ── cove point on the right: grass slope + trees ─────────────────────────
function paintCovePoint(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  // land mass from the far shore edge down to the beach
  ctx.beginPath(); ctx.moveTo(1230, waterline(1230) + 2)
  for (let x = 1230; x <= 1610; x += 4) ctx.lineTo(x, waterline(x))
  ctx.lineTo(1610, 760); ctx.lineTo(1300, 720); ctx.closePath()
  const g = ctx.createLinearGradient(0, 545, 0, 740)
  g.addColorStop(0, '#5c6b3e'); g.addColorStop(0.5, '#8a9450'); g.addColorStop(1, '#b7ad78')
  ctx.fillStyle = g; ctx.fill()
  // shore edge: cobbles / darker wet band along the far edge
  ctx.strokeStyle = 'rgba(96,88,76,0.85)'; ctx.lineWidth = 3
  ctx.beginPath(); for (let x = 1300; x <= 1610; x += 3) ctx.lineTo(x, waterline(x) + 1 + (N.n2(x * 0.12, 3) - 0.5) * 2); ctx.stroke()
  ctx.restore()
  treeline(ctx, 1300, 1620, (x) => shoreRight(x) - 2, 58, 128, 3, (x, r) => r * 0.1, 23, S)
  // meadow texture on the slope: thousands of short blade strokes, darker
  // under the trees, drier and paler toward the sand
  ctx.save(); ctx.scale(S, S); ctx.lineCap = 'round'
  const rnd = mulberry32(31)
  for (let i = 0; i < 2600; i++) {
    const x = 1240 + rnd() * 380, y = 560 + Math.pow(rnd(), 0.8) * 200
    if (y < waterline(x) + 4 || (x < 1330 && y > 700)) continue
    const t = clamp((y - 580) / 160, 0, 1)
    const col = mix3(rnd() < 0.3 ? [150, 160, 84] : [78, 98, 50], [196, 180, 122], t * 0.8)
    ctx.strokeStyle = rgb(col, 0.9); ctx.lineWidth = 0.8 + rnd() * 1.2 * (0.5 + t)
    const h = (5 + rnd() * 9) * (0.5 + t)
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.3) * 4, y - h); ctx.stroke()
  }
  // a few low juniper/alder shrubs, built from many small leaf clusters
  for (let s = 0; s < 9; s++) {
    const sx = 1330 + rnd() * 250, sy = 605 + rnd() * 70, R = 12 + rnd() * 16
    ctx.fillStyle = 'rgba(40,44,30,0.3)'; ctx.beginPath(); ctx.ellipse(sx - R * 0.6, sy + R * 0.3, R * 1.5, R * 0.5, 0, 0, Math.PI * 2); ctx.fill()
    for (let k = 0; k < 40; k++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * R
      const px = sx + Math.cos(a) * d * 1.4, py = sy - Math.abs(Math.sin(a)) * d * 0.9
      const lit = px > sx + R * 0.2 && py < sy - R * 0.2
      ctx.fillStyle = rgb(lit ? [120, 136, 70] : [48, 66, 40], 0.9); ctx.beginPath(); ctx.ellipse(px, py, 2.2 + rnd() * 2.5, 1.6 + rnd() * 1.6, rnd() * 3, 0, Math.PI * 2); ctx.fill()
    }
  }
  ctx.restore()
}

// ── creek ────────────────────────────────────────────────────────────────
function paintCreek(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  const rnd = mulberry32(41)
  // channel
  ctx.beginPath()
  for (let t = 0; t <= 1.001; t += 0.05) { const c = creek(t); ctx.lineTo(c.x - c.hw, c.y) }
  for (let t = 1; t >= -0.001; t -= 0.05) { const c = creek(t); ctx.lineTo(c.x + c.hw, c.y) }
  ctx.closePath()
  // bed: dark wet gravel, seen through clear tea-coloured water
  const g = ctx.createLinearGradient(0, 632, 0, 900)
  g.addColorStop(0, '#5e6b5c'); g.addColorStop(1, '#4a5244')
  ctx.fillStyle = g; ctx.fill()
  ctx.save(); ctx.clip()
  for (let i = 0; i < 220; i++) {
    const t = rnd(); const c = creek(t); const x = c.x + (rnd() - 0.5) * 2 * c.hw, y = c.y + (rnd() - 0.5) * 20
    const r = 2 + rnd() * 5 * (0.5 + t)
    ctx.fillStyle = rgb([96 + rnd() * 30, 90 + rnd() * 24, 78 + rnd() * 18], 0.6); ctx.beginPath(); ctx.ellipse(x, y, r * 1.3, r * 0.8, 0, 0, Math.PI * 2); ctx.fill()
  }
  // the water surface: reflects the warm sky, deeper tone mid-channel,
  // shadow of the sunlit right bank along the right edge
  const surf = ctx.createLinearGradient(0, 632, 0, 900)
  surf.addColorStop(0, 'rgba(236,214,186,0.55)'); surf.addColorStop(1, 'rgba(170,176,166,0.5)')
  ctx.fillStyle = surf; ctx.fillRect(1100, 600, 500, 320)
  for (let t = 0; t <= 1.001; t += 0.02) {
    const c = creek(t)
    const sh = ctx.createLinearGradient(c.x - c.hw, 0, c.x + c.hw, 0)
    sh.addColorStop(0, 'rgba(30,36,30,0.0)'); sh.addColorStop(0.55, 'rgba(30,36,30,0.08)'); sh.addColorStop(1, 'rgba(30,36,30,0.42)')
    ctx.fillStyle = sh; ctx.fillRect(c.x - c.hw, c.y - 3, c.hw * 2, 8)
  }
  // flow lines and small riffles
  for (let i = 0; i < 120; i++) {
    const t = rnd(); const c = creek(t); const x = c.x + (rnd() - 0.5) * 1.5 * c.hw, y = c.y
    ctx.strokeStyle = `rgba(255,244,226,${(0.25 + rnd() * 0.4).toFixed(2)})`; ctx.lineWidth = 0.8 + t * 1.4
    ctx.beginPath(); ctx.moveTo(x - 5 - 12 * t, y + 1); ctx.quadraticCurveTo(x, y - 2 - 2 * t, x + 5 + 12 * t, y + 1); ctx.stroke()
  }
  ctx.restore()
  // wet banks + cobbles along the edges
  for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 60; i++) {
    const t = rnd(); const c = creek(t); const x = c.x + side * (c.hw + 2 + rnd() * 18), y = c.y + (rnd() - 0.5) * 16
    const r = 3 + rnd() * 5 * (0.5 + t)
    const base = [150 + rnd() * 40, 140 + rnd() * 30, 125 + rnd() * 25]
    ctx.fillStyle = rgb(mix3(base, [60, 52, 44], 0.5), 0.6); ctx.beginPath(); ctx.ellipse(x - r * 0.5, y + r * 0.35, r * 1.3, r * 0.6, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = rgb(base); ctx.beginPath(); ctx.ellipse(x, y, r * 1.2, r * 0.8, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = rgb(mix3(base, [255, 236, 200], 0.5), 0.8); ctx.beginPath(); ctx.ellipse(x + r * 0.35, y - r * 0.3, r * 0.5, r * 0.3, 0, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
  // grass and cattails along the banks
  grassClumps(ctx, S, 45, (rnd) => { const t = 0.15 + rnd() * 0.85; const c = creek(t); const side = rnd() < 0.5 ? -1 : 1; return { x: c.x + side * (c.hw + 14 + rnd() * 40), y: c.y + 4, s: 0.7 + t * 0.9 } }, 47)
  cattails(ctx, S, [[1192, 648], [1186, 662], [1205, 640], [1262, 690], [1276, 704], [1250, 676]], 53)
}

// ── granite outcrop (Canadian Shield) at the near left ───────────────────
function paintGranite(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  const rnd = mulberry32(61)
  // cast shadow on the sand (long, to the lower left)
  ctx.fillStyle = 'rgba(70,58,60,0.28)'
  ctx.beginPath(); ctx.moveTo(-10, 760); ctx.lineTo(60, 700); ctx.lineTo(250, 690); ctx.lineTo(270, 712); ctx.lineTo(120, 740); ctx.lineTo(-10, 790); ctx.closePath(); ctx.fill()
  // facets: each is a plane with its own value — lit tops warm, fronts mid,
  // shaded sides cool. Drawn back to front.
  const TOP = [214, 186, 168], FRONT = [160, 140, 136], SIDE = [96, 86, 96], DEEP = [68, 60, 70]
  const facets = [
    // back slab
    { pts: [[-10, 604], [50, 582], [130, 586], [200, 618], [214, 650], [150, 640], [60, 636], [-10, 650]], col: TOP, v: 0.85 },
    { pts: [[-10, 650], [60, 636], [150, 640], [214, 650], [226, 676], [160, 684], [70, 690], [-10, 700]], col: FRONT, v: 0.95 },
    // middle boulder
    { pts: [[80, 640], [130, 616], [196, 626], [236, 652], [230, 676], [180, 680], [96, 670]], col: TOP, v: 1 },
    { pts: [[96, 670], [180, 680], [230, 676], [244, 696], [196, 708], [110, 702]], col: FRONT, v: 0.9 },
    { pts: [[80, 640], [96, 670], [110, 702], [84, 710], [58, 690], [60, 660]], col: SIDE, v: 1 },
    // front low rock at the waterline
    { pts: [[-10, 690], [30, 668], [96, 676], [120, 704], [92, 724], [20, 730], [-10, 736]], col: TOP, v: 0.9 },
    { pts: [[-10, 736], [20, 730], [92, 724], [120, 704], [136, 720], [100, 740], [20, 746], [-10, 748]], col: DEEP, v: 1 },
    { pts: [[150, 700], [200, 708], [244, 696], [258, 712], [220, 724], [160, 722]], col: SIDE, v: 0.9 },
  ]
  for (const f of facets) {
    ctx.beginPath(); f.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath()
    const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1])
    const g = ctx.createLinearGradient(Math.max(...xs), Math.min(...ys), Math.min(...xs), Math.max(...ys))
    g.addColorStop(0, rgb(f.col.map(c => c * f.v * 1.06))); g.addColorStop(1, rgb(f.col.map(c => c * f.v * 0.82)))
    ctx.fillStyle = g; ctx.fill()
    ctx.strokeStyle = 'rgba(40,32,40,0.35)'; ctx.lineWidth = 0.8; ctx.stroke()
  }
  // whole-rock texture: mineral speckle, lichen, cracks, warm rim light
  ctx.save()
  ctx.beginPath(); ctx.moveTo(-10, 580); ctx.lineTo(260, 580); ctx.lineTo(260, 750); ctx.lineTo(-10, 750); ctx.closePath(); ctx.clip()
  for (let i = 0; i < 900; i++) {
    const x = -10 + rnd() * 270, y = 580 + rnd() * 170
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,240,230,0.22)' : 'rgba(30,24,30,0.22)'
    ctx.fillRect(x, y, 1 + rnd() * 1.8, 0.8 + rnd() * 1.2)
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd() * 230, y = 590 + rnd() * 110, r = 4 + rnd() * 10
    ctx.fillStyle = rnd() < 0.6 ? 'rgba(150,170,110,0.4)' : 'rgba(214,150,80,0.35)'
    for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.ellipse(x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r * 0.6, r * 0.5, r * 0.35, rnd(), 0, Math.PI * 2); ctx.fill() }
  }
  ctx.strokeStyle = 'rgba(40,32,40,0.5)'; ctx.lineWidth = 1.2
  for (let i = 0; i < 7; i++) {
    let x = rnd() * 220, y = 600 + rnd() * 100
    ctx.beginPath(); ctx.moveTo(x, y)
    for (let k = 0; k < 5; k++) { x += (rnd() - 0.3) * 26; y += (rnd() - 0.4) * 18; ctx.lineTo(x, y) }
    ctx.stroke()
  }
  ctx.restore()
  ctx.strokeStyle = 'rgba(255,224,186,0.6)'; ctx.lineWidth = 1.8; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(50, 582); ctx.lineTo(130, 586); ctx.lineTo(200, 618); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(130, 616); ctx.lineTo(196, 626); ctx.lineTo(236, 652); ctx.stroke()
  // wet dark band where the water laps the rock
  ctx.fillStyle = 'rgba(30,30,40,0.35)'
  ctx.beginPath(); ctx.moveTo(-10, 748); ctx.lineTo(100, 740); ctx.lineTo(136, 720); ctx.lineTo(258, 712); ctx.lineTo(262, 724); ctx.lineTo(140, 736); ctx.lineTo(104, 752); ctx.lineTo(-10, 760); ctx.closePath(); ctx.fill()
  ctx.restore()
}

// ── dock with perspective, posts, reflections and a long shadow ──────────
function paintDock(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  const A = dockPoint(0), B = dockPoint(1)
  const dir = { x: B.x - A.x, y: B.y - A.y }
  const len = Math.hypot(dir.x, dir.y)
  const deckH = 10 // deck height above the water
  // long shadow on sand + water (towards lower-left)
  ctx.fillStyle = 'rgba(40,36,52,0.26)'
  ctx.beginPath()
  for (let t = 0; t <= 1; t += 0.1) { const p = dockPoint(t); ctx.lineTo(p.x - p.w / 2 + LIGHT.dx * 46 * (1 - t * 0.5), p.y + 8 + LIGHT.dy * 46) }
  for (let t = 1; t >= 0; t -= 0.1) { const p = dockPoint(t); ctx.lineTo(p.x - p.w / 2, p.y + 6) }
  ctx.closePath(); ctx.fill()
  // posts (pairs) + their reflections
  const nPosts = 6
  for (let i = 0; i <= nPosts; i++) {
    const t = i / nPosts, p = dockPoint(t)
    const ph = 26 * (1 - t * 0.5), pw = 7 * (1 - t * 0.45)
    for (const side of [-1, 1]) {
      const x = p.x + side * (p.w / 2 - pw)
      // reflection streak (wobbly, fading)
      if (t > 0.05) {
        for (let k = 0; k < 14; k++) {
          const yy = p.y + deckH + k * 3.2, wob = Math.sin(k * 1.3 + i) * 1.6
          ctx.fillStyle = `rgba(52,44,40,${(0.5 - k * 0.034).toFixed(3)})`
          ctx.fillRect(x - pw / 2 + wob, yy, pw, 2.4)
        }
      }
      const g = ctx.createLinearGradient(x - pw / 2, 0, x + pw / 2, 0)
      g.addColorStop(0, '#4a3b30'); g.addColorStop(0.55, '#7a644f'); g.addColorStop(1, '#5a4838')
      ctx.fillStyle = g; ctx.fillRect(x - pw / 2, p.y - deckH - ph + deckH, pw, ph + 2)
      ctx.fillStyle = 'rgba(30,26,30,0.5)'; ctx.fillRect(x - pw / 2, p.y + deckH - 4, pw, 4) // wet foot
    }
  }
  // deck underside shadow band
  ctx.fillStyle = 'rgba(30,26,34,0.55)'
  ctx.beginPath()
  for (let t = 0; t <= 1; t += 0.1) { const p = dockPoint(t); ctx.lineTo(p.x - p.w / 2, p.y + 2) }
  for (let t = 1; t >= 0; t -= 0.1) { const p = dockPoint(t); ctx.lineTo(p.x + p.w / 2, p.y + 2 + 4 * (1 - t)) }
  ctx.closePath(); ctx.fill()
  // planks
  const planks = 34
  for (let i = 0; i < planks; i++) {
    const t0 = i / planks, t1 = (i + 0.86) / planks
    const p0 = dockPoint(t0), p1 = dockPoint(t1)
    const shade = 0.82 + 0.18 * N.n2(i * 0.7, 1) + 0.1 * t0
    const base = [150 + 20 * N.n2(i, 3), 122 + 14 * N.n2(i, 5), 96]
    ctx.fillStyle = rgb(base.map(v => v * shade))
    ctx.beginPath(); ctx.moveTo(p0.x - p0.w / 2, p0.y - deckH); ctx.lineTo(p0.x + p0.w / 2, p0.y - deckH); ctx.lineTo(p1.x + p1.w / 2, p1.y - deckH); ctx.lineTo(p1.x - p1.w / 2, p1.y - deckH); ctx.closePath(); ctx.fill()
    // warm sun catch on the right edge of each plank
    ctx.fillStyle = 'rgba(255,220,170,0.22)'
    ctx.beginPath(); ctx.moveTo(p0.x + p0.w / 2 - 6, p0.y - deckH); ctx.lineTo(p0.x + p0.w / 2, p0.y - deckH); ctx.lineTo(p1.x + p1.w / 2, p1.y - deckH); ctx.lineTo(p1.x + p1.w / 2 - 6, p1.y - deckH); ctx.closePath(); ctx.fill()
  }
  // side face (near edge, in shadow)
  ctx.fillStyle = '#5b4a3c'
  ctx.beginPath(); ctx.moveTo(A.x - A.w / 2, A.y - deckH); ctx.lineTo(B.x - B.w / 2, B.y - deckH); ctx.lineTo(B.x - B.w / 2, B.y - deckH + 5); ctx.lineTo(A.x - A.w / 2, A.y - deckH + 9); ctx.closePath(); ctx.fill()
  ctx.restore()
}

// ── driftwood, pebbles, wrack line, dune grass ───────────────────────────
function paintBeachDetails(ctx, S) {
  const rnd = mulberry32(71)
  ctx.save(); ctx.scale(S, S)
  // wrack line: darker organic debris band parallel to the water
  for (let i = 0; i < 150; i++) {
    const x = 260 + rnd() * 900; const y = waterline(x) + 28 + (rnd() - 0.5) * 12
    ctx.fillStyle = rgb([92 + rnd() * 30, 76 + rnd() * 24, 54 + rnd() * 16], 0.22 + rnd() * 0.2)
    ctx.beginPath(); ctx.ellipse(x, y, 1.2 + rnd() * 3, 0.6 + rnd() * 1, rnd() * 3, 0, Math.PI * 2); ctx.fill()
  }
  // pebbles: greys and tans only, denser near the water
  for (let i = 0; i < 420; i++) {
    const x = 230 + rnd() * 1050; const y = waterline(x) + 10 + Math.pow(rnd(), 1.6) * 230
    if (x > 1150 && x < 1360 && y > 620) continue // creek
    const r = (1.2 + rnd() * 3) * (0.6 + (y - 600) / 300)
    const k = rnd(), base = mix3([118, 112, 104], [172, 156, 130], k)
    ctx.fillStyle = 'rgba(40,36,44,0.28)'; ctx.beginPath(); ctx.ellipse(x - r * 0.9, y + r * 0.4, r * 1.6, r * 0.6, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = rgb(base); ctx.beginPath(); ctx.ellipse(x, y, r * 1.25, r * 0.85, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = rgb(mix3(base, [255, 236, 205], 0.55), 0.8); ctx.beginPath(); ctx.ellipse(x + r * 0.35, y - r * 0.3, r * 0.5, r * 0.3, 0, 0, Math.PI * 2); ctx.fill()
  }
  // driftwood log
  const lx = 560, ly = 790
  ctx.fillStyle = 'rgba(40,36,44,0.3)'; ctx.beginPath(); ctx.ellipse(lx - 60, ly + 14, 150, 12, 0.03, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(lx - 120, ly - 4); ctx.bezierCurveTo(lx - 60, ly - 22, lx + 60, ly - 20, lx + 128, ly - 10)
  ctx.lineTo(lx + 132, ly + 6); ctx.bezierCurveTo(lx + 60, ly + 14, lx - 60, ly + 16, lx - 122, ly + 10); ctx.closePath()
  let g = ctx.createLinearGradient(0, ly - 22, 0, ly + 16); g.addColorStop(0, '#cfc3b1'); g.addColorStop(0.55, '#9d8f7c'); g.addColorStop(1, '#5e5347')
  ctx.fillStyle = g; ctx.fill()
  ctx.strokeStyle = 'rgba(70,60,50,0.4)'; ctx.lineWidth = 1
  for (let k = 0; k < 7; k++) { ctx.beginPath(); ctx.moveTo(lx - 110, ly - 8 + k * 3.2); ctx.bezierCurveTo(lx - 40, ly - 16 + k * 3, lx + 50, ly - 14 + k * 3, lx + 120, ly - 6 + k * 2.4); ctx.stroke() }
  // branch stub
  ctx.fillStyle = '#8f8270'; ctx.beginPath(); ctx.moveTo(lx + 20, ly - 16); ctx.lineTo(lx + 48, ly - 44); ctx.lineTo(lx + 58, ly - 40); ctx.lineTo(lx + 36, ly - 14); ctx.closePath(); ctx.fill()
  ctx.restore()
  // dune grass on the upper beach
  grassClumps(ctx, S, 38, (rnd) => { const x = 250 + rnd() * 850; return { x, y: 760 + rnd() * 130, s: 0.9 + rnd() * 0.8 } }, 83)
  grassClumps(ctx, S, 14, (rnd) => ({ x: 1330 + rnd() * 260, y: 700 + rnd() * 70, s: 0.8 + rnd() * 0.6 }), 89)
}

function grassClumps(ctx, S, count, place, seed) {
  const rnd = mulberry32(seed)
  ctx.save(); ctx.scale(S, S); ctx.lineCap = 'round'
  for (let c = 0; c < count; c++) {
    const { x, y, s } = place(rnd)
    // ground shadow
    ctx.fillStyle = 'rgba(60,50,40,0.22)'; ctx.beginPath(); ctx.ellipse(x - 8 * s, y + 2, 16 * s, 4 * s, 0, 0, Math.PI * 2); ctx.fill()
    const blades = 22 + (rnd() * 16) | 0
    for (let i = 0; i < blades; i++) {
      const a = (rnd() - 0.5) * 1.5, h = (22 + rnd() * 30) * s
      const lit = Math.sin(a) > 0.15
      const dry = rnd() < 0.3
      const col = dry ? [190, 172, 118] : lit ? [146, 150, 84] : [88, 102, 54]
      ctx.strokeStyle = rgb(mix3(col, [226, 212, 150], lit ? rnd() * 0.3 : 0), 0.95); ctx.lineWidth = (0.8 + rnd() * 1.1) * s
      ctx.beginPath(); ctx.moveTo(x + (rnd() - 0.5) * 6 * s, y)
      ctx.quadraticCurveTo(x + Math.sin(a) * h * 0.5, y - h * 0.65, x + Math.sin(a) * h * 1.15 + h * 0.12, y - h * (0.85 + rnd() * 0.25))
      ctx.stroke()
    }
  }
  ctx.restore()
}
function cattails(ctx, S, pts, seed) {
  const rnd = mulberry32(seed)
  ctx.save(); ctx.scale(S, S); ctx.lineCap = 'round'
  for (const [x, y] of pts) {
    const h = 70 + rnd() * 40
    ctx.strokeStyle = '#6d7a3a'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 4, y - h * 0.5, x + 2, y - h); ctx.stroke()
    for (let i = 0; i < 3; i++) { ctx.strokeStyle = i ? '#8b9a44' : '#5e6e32'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (i - 1) * 14, y - h * 0.5, x + (i - 1) * 26, y - h * (0.7 + rnd() * 0.3)); ctx.stroke() }
    ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.ellipse(x + 2, y - h + 16, 3.6, 16, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = 'rgba(255,220,170,0.4)'; ctx.beginPath(); ctx.ellipse(x + 3.2, y - h + 14, 1.2, 12, 0, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
}

// ── foreground: out-of-focus grass in the near corners ───────────────────
function paintForeground(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  ctx.filter = `blur(${2.2 * S}px)`
  const rnd = mulberry32(97)
  ctx.lineCap = 'round'
  const corner = (x0, x1, dark, n) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rnd() * (x1 - x0), h = 90 + rnd() * 150, a = (rnd() - 0.5) * 0.9
      ctx.strokeStyle = rgb(dark ? [52, 64, 34] : [128, 136, 64], 0.85); ctx.lineWidth = 2 + rnd() * 3
      ctx.beginPath(); ctx.moveTo(x, VH + 10); ctx.quadraticCurveTo(x + Math.sin(a) * h * 0.4, VH - h * 0.6, x + Math.sin(a) * h + 20, VH - h); ctx.stroke()
    }
  }
  corner(-40, 200, true, 34); corner(1460, 1660, true, 40); corner(-20, 140, false, 14)
  ctx.restore()
}
