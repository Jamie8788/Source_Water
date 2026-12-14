/**
 * figure.js — painterly human figures for the landing scenes.
 *
 * A small forward-kinematic rig (hips → torso → head, shoulders → arms,
 * hips → legs) with real adult proportions (≈7.5 heads), drawn as shaded
 * tapered capsules with a warm rim light from the low sun on the right.
 * The same renderer paints the figure's long ground shadow (mode 'shadow')
 * and its water reflection (mode 'reflect').
 *
 * Units inside a pose are fractions of the figure's height H; the feet are
 * at (0,0) and up is negative y. `face` is +1 (facing right) or −1.
 */
import { LIGHT, SHADOW_LEN } from './shoreGeom.js'

export const SKIN = ['#f1d2b6', '#e8bd95', '#d9a67c', '#c78e63', '#a86b45', '#7c5236', '#5a3a26']
export const HAIR = ['#1b1512', '#2e2119', '#4a3320', '#6a4a2a', '#8a6a44', '#b58a5a', '#c9c4ba', '#7a7a7a']
export const TOPS = ['#3b4a6b', '#6b4a3b', '#44584a', '#8a2f3a', '#5b6b7a', '#c8a04a', '#2d6b6b', '#8c6b4a', '#d9d2c5', '#2a2a2e', '#b85c38', '#7a9bb3', '#5e4b7a']
export const PANTS = ['#2e3340', '#4a4a50', '#5c5244', '#3a4a3a', '#6b5a48', '#2a3a55', '#8a7a66']
export const WADERS = ['#4f5a3e', '#5c4a3a', '#3d4a4a']
export const HIVIS = ['#f2a11a', '#e3e23a']

// ── colour helpers ────────────────────────────────────────────────────────
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const RIM = [255, 222, 176]
const shade = (c, k) => `rgb(${(c[0] * k) | 0},${(c[1] * k) | 0},${(c[2] * k) | 0})`
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const toCss = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`

// ── proportions (fractions of H) ──────────────────────────────────────────
const P = {
  hip: 0.5, torso: 0.32, neck: 0.045, headR: 0.058, headRy: 0.072,
  upperArm: 0.17, foreArm: 0.15, thigh: 0.26, shin: 0.24,
  wShoulder: 0.25, wHip: 0.19, wUpper: 0.062, wFore: 0.05, wWrist: 0.038,
  wThigh: 0.1, wShin: 0.072, wAnkle: 0.052, wNeck: 0.05,
}

// ── pose library ──────────────────────────────────────────────────────────
// arm: [upper angle from vertical (+ forward), elbow bend (+ forward/up)]
// leg: [thigh angle from vertical (+ forward), knee bend (≥0 folds shin back)]
export const POSES = {
  stand:   { hip: 0.5, lean: 0.02, head: 0.0, near: { arm: [0.12, 0.25], leg: [0.03, 0.02] }, far: { arm: [-0.1, 0.2], leg: [-0.04, 0.02] } },
  relax:   { hip: 0.5, lean: -0.02, head: 0.05, near: { arm: [0.05, 0.1], leg: [0.1, 0.04] }, far: { arm: [-0.15, 0.3], leg: [-0.02, 0.0] } },
  holdup:  { hip: 0.5, lean: 0.03, head: -0.15, near: { arm: [1.9, 2.42], leg: [0.05, 0.02] }, far: { arm: [1.7, 2.5], leg: [-0.05, 0.02] } },
  photo:   { hip: 0.5, lean: 0.06, head: 0.0, near: { arm: [1.55, 2.55], leg: [0.08, 0.03] }, far: { arm: [1.35, 2.7], leg: [-0.04, 0.02] } },
  binos:   { hip: 0.5, lean: 0.0, head: -0.1, near: { arm: [1.6, 2.5], leg: [0.1, 0.04] }, far: { arm: [1.45, 2.6], leg: [-0.08, 0.03] } },
  cast:    { hip: 0.5, lean: -0.08, head: -0.05, near: { arm: [1.25, 0.6], leg: [0.12, 0.05] }, far: { arm: [0.55, 1.0], leg: [-0.1, 0.03] } },
  point:   { hip: 0.5, lean: 0.03, head: 0.0, near: { arm: [1.5, -0.02], leg: [0.06, 0.02] }, far: { arm: [0.05, 0.25], leg: [-0.06, 0.02] } },
  teach:   { hip: 0.5, lean: 0.0, head: 0.05, near: { arm: [1.05, 0.5], leg: [0.1, 0.03] }, far: { arm: [-0.45, 1.5], leg: [-0.05, 0.02] } },
  carry:   { hip: 0.5, lean: 0.03, head: 0.02, near: { arm: [0.12, 0.08], leg: [0.1, 0.03] }, far: { arm: [0.0, 0.3], leg: [-0.08, 0.03] } },
  tablet:  { hip: 0.5, lean: 0.04, head: 0.18, near: { arm: [0.9, 1.55], leg: [0.05, 0.02] }, far: { arm: [0.85, 1.6], leg: [-0.05, 0.02] } },
  net:     { hip: 0.48, lean: 0.25, head: 0.1, near: { arm: [0.65, 0.35], leg: [0.25, 0.12] }, far: { arm: [0.3, 0.35], leg: [-0.3, 0.08] } },
  kneel:   { hip: 0.27, lean: 0.22, head: 0.18, near: { arm: [0.95, 0.4], leg: [0.0, 1.57] }, far: { arm: [0.75, 0.55], leg: [1.57, 1.57] } },
  crouch:  { hip: 0.31, lean: 0.55, head: 0.1, near: { arm: [0.95, 0.35], leg: [1.2, 1.2] }, far: { arm: [0.8, 0.45], leg: [1.1, 1.15] } },
  sit:     { hip: 0.3, lean: 0.08, head: 0.15, near: { arm: [1.05, 1.35], leg: [1.57, 1.57] }, far: { arm: [0.95, 1.45], leg: [1.5, 1.57] } },
  sitlog:  { hip: 0.3, lean: -0.02, head: 0.05, near: { arm: [0.45, 0.9], leg: [1.4, 1.3] }, far: { arm: [0.3, 0.8], leg: [1.3, 1.25] } },
  walk:    { hip: 0.49, lean: 0.04, head: 0.02, near: { arm: [0.35, 0.3], leg: [0.4, 0.2] }, far: { arm: [-0.3, 0.35], leg: [-0.35, 0.35] } },
}

// walking cycle: swings legs/arms by phase φ
export function walkPose(phi) {
  const s = Math.sin(phi), c = Math.cos(phi)
  return {
    hip: 0.49 - 0.006 * Math.abs(c), lean: 0.05, head: 0.02,
    near: { arm: [-0.45 * s, 0.35], leg: [0.45 * s, Math.max(0, 0.75 * -c) + 0.05] },
    far: { arm: [0.45 * s, 0.35], leg: [-0.45 * s, Math.max(0, 0.75 * c) + 0.05] },
  }
}

// ── forward kinematics ────────────────────────────────────────────────────
export function solve(pose, H, face) {
  const hipY = -pose.hip * H
  const dirT = { x: Math.sin(pose.lean) * face, y: -Math.cos(pose.lean) }
  const hipC = { x: 0, y: hipY }
  const shC = { x: hipC.x + dirT.x * P.torso * H, y: hipC.y + dirT.y * P.torso * H }
  const neck = { x: shC.x + dirT.x * P.neck * H, y: shC.y + dirT.y * P.neck * H }
  const ht = pose.lean + pose.head
  const headD = { x: Math.sin(ht) * face, y: -Math.cos(ht) }
  const head = { x: neck.x + headD.x * P.headRy * H * 1.05, y: neck.y + headD.y * P.headRy * H * 1.05 }
  const arm = (side, a) => {
    const sh = { x: shC.x + side * face * P.wShoulder * H * 0.42, y: shC.y + (side > 0 ? 0 : -0.01 * H) }
    const a1 = a[0], a2 = a[0] + a[1]
    const el = { x: sh.x + Math.sin(a1) * face * P.upperArm * H, y: sh.y + Math.cos(a1) * P.upperArm * H }
    const wr = { x: el.x + Math.sin(a2) * face * P.foreArm * H, y: el.y + Math.cos(a2) * P.foreArm * H }
    return { sh, el, wr, dir: { x: Math.sin(a2) * face, y: Math.cos(a2) } }
  }
  const leg = (side, l) => {
    const hp = { x: hipC.x + side * face * P.wHip * H * 0.3, y: hipC.y }
    const l1 = l[0], l2 = l[0] - l[1]
    const kn = { x: hp.x + Math.sin(l1) * face * P.thigh * H, y: hp.y + Math.cos(l1) * P.thigh * H }
    const an = { x: kn.x + Math.sin(l2) * face * P.shin * H, y: kn.y + Math.cos(l2) * P.shin * H }
    return { hp, kn, an }
  }
  return {
    H, face, hipC, shC, neck, head, headD, dirT,
    nearArm: arm(1, pose.near.arm), farArm: arm(-1, pose.far.arm),
    nearLeg: leg(1, pose.near.leg), farLeg: leg(-1, pose.far.leg),
  }
}

// ── drawing primitives ────────────────────────────────────────────────────
// tapered capsule from p1 (width w1) to p2 (width w2) as a path
function capsulePath(ctx, p1, p2, w1, w2) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y, L = Math.hypot(dx, dy) || 1
  const nx = -dy / L, ny = dx / L
  const a = Math.atan2(dy, dx)
  ctx.beginPath()
  ctx.arc(p1.x, p1.y, w1 / 2, a + Math.PI / 2, a - Math.PI / 2)
  ctx.lineTo(p2.x - nx * w2 / 2, p2.y - ny * w2 / 2)
  ctx.arc(p2.x, p2.y, w2 / 2, a - Math.PI / 2, a + Math.PI / 2)
  ctx.closePath()
}
// volume shading: dark on the left, lit + warm rim on the right (sun side)
function volumeFill(ctx, cx, cy, w, col, flat, rimK = 1) {
  if (flat) { ctx.fillStyle = flat; ctx.fill(); return }
  const g = ctx.createLinearGradient(cx - w / 2, cy, cx + w / 2, cy)
  g.addColorStop(0, shade(col, 0.66)); g.addColorStop(0.45, toCss(col)); g.addColorStop(0.82, shade(col, 1.08))
  g.addColorStop(0.93, toCss(mixc(col, RIM, 0.55 * rimK))); g.addColorStop(1, toCss(mixc(col, RIM, 0.3 * rimK)))
  ctx.fillStyle = g; ctx.fill()
}
function limb(ctx, p1, p2, w1, w2, col, flat, dim = 1) {
  capsulePath(ctx, p1, p2, w1, w2)
  const c = dim < 1 ? col.map(v => v * dim) : col
  volumeFill(ctx, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, Math.max(w1, w2) * 1.1 + Math.abs(p1.x - p2.x), c, flat, dim)
}

// ── the figure ────────────────────────────────────────────────────────────
/**
 * drawFigure(ctx, spec, mode)
 *  spec: { x, y, h, face, pose (object or POSES key), look: {...}, prop(ctx, J, spec) }
 *  mode: 'full' | 'shadow' | 'reflect'
 */
export function drawFigure(ctx, spec, mode = 'full') {
  const H = spec.h, face = spec.face || 1
  const pose = typeof spec.pose === 'string' ? POSES[spec.pose] : spec.pose
  const J = solve(pose, H, face)
  const L = spec.look
  const flat = mode === 'shadow' ? 'rgba(28,24,38,0.32)' : mode === 'reflect' ? 'rgba(24,30,40,0.38)' : null

  ctx.save()
  ctx.translate(spec.x, spec.y)
  if (mode === 'shadow') {
    // ground projection: a point at height h above the feet lands at
    // feet + (LIGHT.dx, LIGHT.dy) · SHADOW_LEN · h, laterally compressed
    ctx.transform(0.8, 0, -LIGHT.dx * SHADOW_LEN, -LIGHT.dy * SHADOW_LEN, 0, 0)
  } else if (mode === 'reflect') {
    ctx.transform(1, 0, 0, -0.92, 0, 0)
  }

  const skin = hex(L.skin), hair = hex(L.hair), top = hex(L.top), pants = hex(L.pants)
  const waders = L.waders ? hex(L.waders) : null
  const legCol = waders || pants
  const boot = waders ? waders.map(v => v * 0.7) : hex(L.boots || '#2a2622')
  const near = J.nearArm, far = J.farArm, nl = J.nearLeg, fl = J.farLeg

  // far arm + far leg (behind the body, slightly darker)
  limb(ctx, far.sh, far.el, P.wUpper * H, P.wUpper * H * 0.9, top, flat, 0.82)
  limb(ctx, far.el, far.wr, P.wFore * H, P.wWrist * H, L.sleeves === 'short' ? skin : top, flat, 0.82)
  hand(ctx, far.wr, H, skin, flat, 0.82)
  limb(ctx, fl.hp, fl.kn, P.wThigh * H, P.wThigh * H * 0.85, legCol, flat, 0.8)
  limb(ctx, fl.kn, fl.an, P.wShin * H, P.wAnkle * H, legCol, flat, 0.8)
  foot(ctx, fl.an, H, face, boot, flat, pose, 'far')

  // torso: shoulders → hips, a slight waist
  torso(ctx, J, H, face, top, waders, L, flat)

  // head + hair + hat
  headDraw(ctx, J, H, face, skin, hair, L, flat)

  // near leg + near arm (in front)
  limb(ctx, nl.hp, nl.kn, P.wThigh * H, P.wThigh * H * 0.85, legCol, flat, 1)
  limb(ctx, nl.kn, nl.an, P.wShin * H, P.wAnkle * H, legCol, flat, 1)
  foot(ctx, nl.an, H, face, boot, flat, pose, 'near')
  limb(ctx, near.sh, near.el, P.wUpper * H, P.wUpper * H * 0.9, top, flat, 1)
  limb(ctx, near.el, near.wr, P.wFore * H, P.wWrist * H, L.sleeves === 'short' ? skin : top, flat, 1)
  hand(ctx, near.wr, H, skin, flat, 1)

  if (spec.prop && mode === 'full') spec.prop(ctx, J, spec)
  ctx.restore()
  return J
}

function hand(ctx, p, H, skin, flat, dim) {
  ctx.beginPath(); ctx.arc(p.x, p.y + 0.012 * H, 0.026 * H, 0, Math.PI * 2)
  volumeFill(ctx, p.x, p.y, 0.05 * H, dim < 1 ? skin.map(v => v * dim) : skin, flat, dim)
}
function foot(ctx, an, H, face, boot, flat, pose, which) {
  // a boot: short wedge pointing in the facing direction
  const kneelFlat = pose.hip < 0.3 && which === 'near' && pose.near.leg[1] > 1.4 // kneeling: foot behind on the ground
  const len = 0.085 * H, h = 0.045 * H
  ctx.beginPath()
  if (kneelFlat) { ctx.ellipse(an.x - face * len * 0.3, an.y, len * 0.55, h * 0.6, 0, 0, Math.PI * 2) }
  else {
    ctx.moveTo(an.x - face * len * 0.3, an.y - h * 0.6)
    ctx.lineTo(an.x + face * len * 0.7, an.y - h * 0.25)
    ctx.quadraticCurveTo(an.x + face * len * 0.78, an.y + h * 0.5, an.x + face * len * 0.5, an.y + h * 0.5)
    ctx.lineTo(an.x - face * len * 0.35, an.y + h * 0.5)
    ctx.closePath()
  }
  volumeFill(ctx, an.x, an.y, len, boot, flat, 0.6)
}
function torso(ctx, J, H, face, top, waders, L, flat) {
  const { hipC, shC, dirT } = J
  const px = -dirT.y, py = dirT.x           // perpendicular (across the body)
  const ws = P.wShoulder * H / 2, wh = P.wHip * H / 2, ww = ws * 0.82
  const mid = { x: hipC.x + dirT.x * P.torso * H * 0.45, y: hipC.y + dirT.y * P.torso * H * 0.45 }
  ctx.beginPath()
  ctx.moveTo(shC.x - px * ws, shC.y - py * ws)
  ctx.quadraticCurveTo(shC.x + dirT.x * 0.03 * H, shC.y + dirT.y * 0.03 * H, shC.x + px * ws, shC.y + py * ws)
  ctx.quadraticCurveTo(mid.x + px * ww, mid.y + py * ww, hipC.x + px * wh, hipC.y + py * wh + 0.03 * H)
  ctx.lineTo(hipC.x - px * wh, hipC.y - py * wh + 0.03 * H)
  ctx.quadraticCurveTo(mid.x - px * ww, mid.y - py * ww, shC.x - px * ws, shC.y - py * ws)
  ctx.closePath()
  volumeFill(ctx, mid.x, mid.y, ws * 2.2, top, flat, 1)
  if (flat) return
  // chest waders bib over the torso
  if (waders) {
    ctx.save(); ctx.clip()
    const bibTop = { x: hipC.x + dirT.x * P.torso * H * 0.72, y: hipC.y + dirT.y * P.torso * H * 0.72 }
    ctx.beginPath(); ctx.moveTo(bibTop.x - px * ws * 0.62, bibTop.y - py * ws * 0.62); ctx.lineTo(bibTop.x + px * ws * 0.62, bibTop.y + py * ws * 0.62)
    ctx.lineTo(hipC.x + px * wh * 1.4, hipC.y + py * wh * 1.4 + 0.06 * H); ctx.lineTo(hipC.x - px * wh * 1.4, hipC.y - py * wh * 1.4 + 0.06 * H); ctx.closePath()
    volumeFill(ctx, mid.x, mid.y, ws * 2.2, waders, null, 1)
    ctx.strokeStyle = shade(waders, 0.7); ctx.lineWidth = 0.02 * H
    for (const s of [-0.35, 0.35]) { ctx.beginPath(); ctx.moveTo(bibTop.x + px * ws * s, bibTop.y + py * ws * s); ctx.lineTo(shC.x + px * ws * s * 0.9 - dirT.x * 0.02 * H, shC.y + py * ws * s * 0.9) ; ctx.stroke() }
    ctx.restore()
  }
  // hi-vis vest with reflective bands
  if (L.vest) {
    ctx.save(); ctx.clip()
    const v = hex(L.vest)
    ctx.beginPath()
    ctx.moveTo(shC.x - px * ws * 0.9, shC.y - py * ws * 0.9 + 0.02 * H); ctx.lineTo(shC.x + px * ws * 0.9, shC.y + py * ws * 0.9 + 0.02 * H)
    ctx.lineTo(mid.x + px * ww * 0.95 - dirT.x * 0.04 * H, mid.y + py * ww * 0.95 - dirT.y * 0.04 * H); ctx.lineTo(mid.x - px * ww * 0.95 - dirT.x * 0.04 * H, mid.y - py * ww * 0.95 - dirT.y * 0.04 * H); ctx.closePath()
    volumeFill(ctx, mid.x, mid.y, ws * 2.2, v, null, 0.8)
    ctx.strokeStyle = 'rgba(230,230,235,0.85)'; ctx.lineWidth = 0.018 * H
    const b = { x: hipC.x + dirT.x * P.torso * H * 0.55, y: hipC.y + dirT.y * P.torso * H * 0.55 }
    ctx.beginPath(); ctx.moveTo(b.x - px * ws, b.y - py * ws); ctx.lineTo(b.x + px * ws, b.y + py * ws); ctx.stroke()
    ctx.restore()
  }
  // collar / neckline shadow
  ctx.fillStyle = 'rgba(20,16,24,0.28)'
  ctx.beginPath(); ctx.ellipse(shC.x, shC.y + 0.01 * H, 0.05 * H, 0.022 * H, 0, 0, Math.PI * 2); ctx.fill()
}
function headDraw(ctx, J, H, face, skin, hair, L, flat) {
  const { neck, head, headD } = J
  const rx = P.headR * H, ry = P.headRy * H
  // neck
  limb(ctx, { x: neck.x - headD.x * 0.01 * H, y: neck.y - headD.y * 0.01 * H }, { x: head.x, y: head.y + ry * 0.4 }, P.wNeck * H, P.wNeck * H * 0.9, skin, flat, 0.85)
  const tilt = Math.atan2(headD.x, -headD.y)
  ctx.save(); ctx.translate(head.x, head.y); ctx.rotate(tilt)
  // skull
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
  if (flat) { ctx.fillStyle = flat; ctx.fill() }
  else {
    const g = ctx.createLinearGradient(-rx, 0, rx, 0)
    g.addColorStop(0, shade(skin, 0.68)); g.addColorStop(0.5, toCss(skin)); g.addColorStop(0.88, shade(skin, 1.06)); g.addColorStop(1, toCss(mixc(skin, RIM, 0.55)))
    ctx.fillStyle = g; ctx.fill()
    // jaw shadow + ear hint (no cartoon face: the light does the work)
    ctx.fillStyle = 'rgba(40,24,20,0.16)'; ctx.beginPath(); ctx.ellipse(face * rx * 0.1, ry * 0.42, rx * 0.8, ry * 0.3, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = shade(skin, 0.9); ctx.beginPath(); ctx.ellipse(-face * rx * 0.86, ry * 0.05, rx * 0.17, ry * 0.2, 0, 0, Math.PI * 2); ctx.fill()
    if (L.beard) { ctx.fillStyle = toCss(hair); ctx.beginPath(); ctx.ellipse(face * rx * 0.2, ry * 0.62, rx * 0.72, ry * 0.36, 0, 0, Math.PI * 2); ctx.fill() }
  }
  // hair: a cap over the top and back of the skull, style variants
  const hc = flat ? flat : toCss(hair)
  const style = L.hairStyle || 'short'
  if (style !== 'bald') {
    ctx.fillStyle = hc
    ctx.beginPath()
    ctx.ellipse(-face * rx * 0.08, -ry * 0.12, rx * 1.06, ry * 0.95, 0, Math.PI + (face > 0 ? 0.25 : 0.9), Math.PI * 2 + (face > 0 ? -0.9 : -0.25))
    ctx.lineTo(face * rx * 0.55, -ry * 0.25); ctx.lineTo(-face * rx * 0.55, -ry * 0.1); ctx.closePath(); ctx.fill()
    // back of head volume
    ctx.beginPath(); ctx.ellipse(-face * rx * 0.3, -ry * 0.05, rx * 0.8, ry * 0.75, 0, Math.PI * 0.5, Math.PI * 1.5, face < 0); ctx.fill()
    if (style === 'long') { ctx.beginPath(); ctx.moveTo(-face * rx * 1.0, -ry * 0.2); ctx.quadraticCurveTo(-face * rx * 1.35, ry * 0.9, -face * rx * 0.9, ry * 1.9); ctx.lineTo(-face * rx * 0.2, ry * 1.6); ctx.lineTo(-face * rx * 0.55, 0); ctx.closePath(); ctx.fill() }
    if (style === 'ponytail') { ctx.beginPath(); ctx.moveTo(-face * rx * 0.95, -ry * 0.1); ctx.quadraticCurveTo(-face * rx * 1.7, ry * 0.5, -face * rx * 1.25, ry * 1.5); ctx.lineTo(-face * rx * 0.95, ry * 1.1); ctx.quadraticCurveTo(-face * rx * 1.1, ry * 0.4, -face * rx * 0.8, ry * 0.2); ctx.closePath(); ctx.fill() }
    if (style === 'bun') { ctx.beginPath(); ctx.arc(-face * rx * 0.75, -ry * 0.55, rx * 0.4, 0, Math.PI * 2); ctx.fill() }
    if (style === 'curly') { for (let i = 0; i < 7; i++) { const a = Math.PI + i * 0.45; ctx.beginPath(); ctx.arc(Math.cos(a) * rx * 0.95, -ry * 0.1 + Math.sin(a) * ry * 0.95, rx * 0.3, 0, Math.PI * 2); ctx.fill() } }
    if (!flat) { ctx.fillStyle = 'rgba(255,225,180,0.28)'; ctx.beginPath(); ctx.ellipse(rx * 0.5, -ry * 0.55, rx * 0.35, ry * 0.3, 0.5, 0, Math.PI * 2); ctx.fill() }
  }
  // hats
  if (L.hat === 'cap') {
    const c = flat ? flat : L.hatColor || '#2b3a4a'
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, -ry * 0.42, rx * 1.08, ry * 0.62, 0, Math.PI, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.moveTo(-face * rx * 0.3, -ry * 0.42); ctx.lineTo(face * rx * 1.75, -ry * 0.3); ctx.lineTo(face * rx * 1.7, -ry * 0.12); ctx.lineTo(-face * rx * 0.3, -ry * 0.25); ctx.closePath(); ctx.fill()
  } else if (L.hat === 'toque') {
    const c = flat ? flat : L.hatColor || '#8a2f3a'
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, -ry * 0.35, rx * 1.1, ry * 0.8, 0, Math.PI, Math.PI * 2); ctx.fill()
    ctx.fillRect(-rx * 1.1, -ry * 0.5, rx * 2.2, ry * 0.3)
  } else if (L.hat === 'bucket' || L.hat === 'sun') {
    const c = flat ? flat : L.hatColor || '#c9b48a'
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, -ry * 0.45, rx * 1.05, ry * 0.6, 0, Math.PI, Math.PI * 2); ctx.fill()
    const brim = L.hat === 'sun' ? 1.9 : 1.45
    ctx.beginPath(); ctx.ellipse(0, -ry * 0.3, rx * brim, ry * 0.22, 0, 0, Math.PI * 2); ctx.fill()
  } else if (L.hat === 'hardhat') {
    const c = flat ? flat : L.hatColor || '#e8e03a'
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, -ry * 0.4, rx * 1.12, ry * 0.75, 0, Math.PI, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.ellipse(0, -ry * 0.38, rx * 1.3, ry * 0.18, 0, 0, Math.PI * 2); ctx.fill()
  }
  if (L.glasses && !flat) { ctx.strokeStyle = 'rgba(30,26,30,0.7)'; ctx.lineWidth = 0.008 * H; ctx.beginPath(); ctx.moveTo(-face * rx * 0.2, -ry * 0.05); ctx.lineTo(face * rx * 1.0, -ry * 0.08); ctx.stroke() }
  ctx.restore()
}

// Water overlay for someone standing in water: tints the submerged part and
// adds a ripple ring at the surface. depthY = y of the water surface (virtual).
export function submerge(ctx, spec, depthY, t = 0) {
  if (depthY >= spec.y) return
  const H = spec.h
  ctx.save()
  ctx.fillStyle = 'rgba(46,96,116,0.58)'
  ctx.beginPath()
  ctx.moveTo(spec.x - H * 0.5, depthY)
  for (let x = -H * 0.5; x <= H * 0.5; x += 6) ctx.lineTo(spec.x + x, depthY + Math.sin(x * 0.12 + t * 2) * 1.2)
  ctx.lineTo(spec.x + H * 0.5, spec.y + 8); ctx.lineTo(spec.x - H * 0.5, spec.y + 8); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgba(255,250,240,0.55)'; ctx.lineWidth = 1.2
  ctx.beginPath(); ctx.ellipse(spec.x, depthY, H * 0.16, H * 0.035, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.restore()
}
