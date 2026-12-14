/**
 * cast-paint.js — the people and animals of the shoreline, painted offline
 * into their own layer. Few figures, each at the quality of the landscape.
 *
 * A figure = pose from the rig (figure.js) + generated garments (jacket,
 * sleeves with cuffs, trousers or chest waders, boots, hair/hat) painted
 * with painterly.js as backlit masses with rim light, texture and folds.
 * Everyone is seen from the side or three-quarter back, at work.
 */
import { solve, POSES } from '/src/pages/landing2/figure.js'
import { LIGHT, SHADOW_LEN, waterline, dockPoint, creek, personScale } from '/src/pages/landing2/shoreGeom.js'
import { paintPart, strip, softShadow, smoothPath, hex, mix3, rgb, mulberry32, clamp } from '/scripts/landing-art/painterly.js'

const H0 = 136 // standing height at the waterline (virtual px)

// ── garments over the rig ─────────────────────────────────────────────────
function paintFigure(ctx, spec, mode = 'full') {
  const H = spec.h, face = spec.face
  const pose = typeof spec.pose === 'string' ? POSES[spec.pose] : spec.pose
  const J = solve(pose, H, face)
  const L = spec.look
  const rnd = mulberry32(spec.seed || 3)
  const col = (h) => hex(h)
  const flat = mode === 'shadow'
  const part = (pts, o) => {
    if (flat) { ctx.fillStyle = 'rgba(26,22,36,0.34)'; smoothPath(ctx, pts, true, o.tension ?? 0.5); ctx.fill(); return }
    paintPart(ctx, pts, { size: H, ...o })
  }
  ctx.save(); ctx.translate(spec.x, spec.y)
  if (flat) ctx.transform(0.8, 0, -LIGHT.dx * SHADOW_LEN, -LIGHT.dy * SHADOW_LEN, 0, 0)

  const top = col(L.top), pants = col(L.pants), skin = col(L.skin), hair = col(L.hair)
  const waders = L.waders ? col(L.waders) : null
  const legCol = waders || pants
  const bootCol = L.boots ? col(L.boots) : waders ? waders.map(v => v * 0.75) : [40, 36, 34]
  const { nearArm: na, farArm: fa, nearLeg: nl, farLeg: fl, shC, hipC, dirT, neck, head, headD } = J
  const px = -dirT.y, py = dirT.x
  const wS = 0.135 * H, wHip = 0.105 * H
  const isWaders = !!waders

  const sleeve = (A, dim) => {
    // upper arm + forearm with a loose cuff, elbow crease
    const up = strip(A.sh, A.el, 0.082 * H, 0.072 * H, { bulge: 0.1 })
    const lo = strip(A.el, A.wr, 0.072 * H, L.sleeves === 'short' ? 0.05 * H : 0.08 * H, { bulge: 0.04 })
    part(up, { col: top, dim, folds: [[[A.el.x - face * 0.03 * H, A.el.y - 0.02 * H], [A.el.x, A.el.y + 0.01 * H]]] })
    part(lo, { col: L.sleeves === 'short' ? skin : top, dim, rim: 0.9, folds: L.sleeves === 'short' ? null : [[[A.wr.x - (A.wr.x - A.el.x) * 0.2, A.wr.y - (A.wr.y - A.el.y) * 0.2 - 0.03 * H], [A.wr.x - (A.wr.x - A.el.x) * 0.15, A.wr.y - (A.wr.y - A.el.y) * 0.15 + 0.03 * H]]] })
    // hand
    const d = A.dir
    const hp = strip({ x: A.wr.x, y: A.wr.y }, { x: A.wr.x + d.x * 0.055 * H, y: A.wr.y + d.y * 0.055 * H }, 0.046 * H, 0.03 * H, { bulge: 0.15 })
    part(hp, { col: L.gloves ? col(L.gloves) : skin, dim, rim: 0.7, texture: 0.08 })
  }
  const leg = (Lg, dim) => {
    const th = strip(Lg.hp, Lg.kn, 0.13 * H, 0.1 * H, { bulge: 0.08 })
    const sh = strip(Lg.kn, Lg.an, 0.1 * H, 0.085 * H, { bulge: 0.03 })
    part(th, { col: legCol, dim, sheen: isWaders ? 0.5 : 0, folds: [[[Lg.kn.x - face * 0.03 * H, Lg.kn.y - 0.03 * H], [Lg.kn.x + face * 0.01 * H, Lg.kn.y + 0.01 * H]]] })
    part(sh, { col: legCol, dim, sheen: isWaders ? 0.5 : 0 })
    // boot: heel behind the ankle, toe ahead, a little height
    const a = Lg.an, bh = isWaders ? 0.06 * H : 0.05 * H
    const kneelBack = pose.hip < 0.3 && Lg === nl && pose.near.leg[1] > 1.4
    const pts = kneelBack
      ? [[a.x + face * 0.02 * H, a.y - 0.03 * H], [a.x - face * 0.05 * H, a.y - 0.035 * H], [a.x - face * 0.08 * H, a.y - 0.01 * H], [a.x - face * 0.06 * H, a.y + 0.02 * H], [a.x + face * 0.03 * H, a.y + 0.015 * H]]
      : [[a.x - face * 0.035 * H, a.y - bh], [a.x + face * 0.035 * H, a.y - bh], [a.x + face * 0.06 * H, a.y - bh * 0.4], [a.x + face * 0.095 * H, a.y + 0.005 * H], [a.x + face * 0.08 * H, a.y + 0.028 * H], [a.x - face * 0.045 * H, a.y + 0.03 * H], [a.x - face * 0.05 * H, a.y - bh * 0.4]]
    part(pts, { col: bootCol, dim, sheen: 0.35, rim: 0.6, texture: 0.1 })
  }

  // ── far side ──
  sleeve(fa, 0.78)
  leg(fl, 0.8)
  // ── torso / jacket ──
  const hem = { x: hipC.x - dirT.x * 0.06 * H, y: hipC.y - dirT.y * 0.06 * H }
  const jacket = [
    [shC.x - px * wS * 0.95, shC.y - py * wS * 0.95 - 0.01 * H],
    [shC.x + dirT.x * 0.035 * H, shC.y + dirT.y * 0.035 * H],
    [shC.x + px * wS, shC.y + py * wS - 0.005 * H],
    [shC.x + px * wS * 1.02 - dirT.x * 0.12 * H, shC.y + py * wS * 1.02 - dirT.y * 0.12 * H],
    [hem.x + px * wHip * 1.3, hem.y + py * wHip * 1.3],
    [hem.x + px * wHip * 0.6 + dirT.x * 0.0 * H, hem.y + py * wHip * 0.6 + 0.012 * H],
    [hem.x - px * wHip * 0.7, hem.y - py * wHip * 0.7 + 0.01 * H],
    [hem.x - px * wHip * 1.25, hem.y - py * wHip * 1.25],
    [shC.x - px * wS * 1.0 - dirT.x * 0.13 * H, shC.y - py * wS * 1.0 - dirT.y * 0.13 * H],
  ]
  // backpack behind
  if (L.pack) {
    const bx = shC.x - face * wS * 0.95 - dirT.x * 0.05 * H, by = shC.y + 0.03 * H
    part([[bx + face * 0.02 * H, by - 0.08 * H], [bx - face * 0.07 * H, by - 0.06 * H], [bx - face * 0.1 * H, by + 0.05 * H], [bx - face * 0.07 * H, by + 0.16 * H], [bx + face * 0.03 * H, by + 0.17 * H]], { col: col(L.pack), dim: 0.85 })
  }
  part(jacket, {
    col: top, folds: [
      [[shC.x + px * wS * 0.55, shC.y + py * wS * 0.55 + 0.05 * H], [hipC.x + px * wHip * 0.4, hipC.y + py * wHip * 0.4 + 0.02 * H]],
      [[shC.x - px * wS * 0.6, shC.y - py * wS * 0.6 + 0.06 * H], [hem.x - px * wHip * 0.5, hem.y - py * wHip * 0.5 - 0.04 * H]],
    ],
  })
  // waders bib + straps
  if (isWaders) {
    const bt = { x: hipC.x + dirT.x * 0.24 * H, y: hipC.y + dirT.y * 0.24 * H }
    part([[bt.x - px * wS * 0.62, bt.y - py * wS * 0.62], [bt.x + dirT.x * 0.015 * H, bt.y + dirT.y * 0.015 * H], [bt.x + px * wS * 0.62, bt.y + py * wS * 0.62],
      [hem.x + px * wHip * 1.32, hem.y + py * wHip * 1.32 + 0.02 * H], [hem.x - px * wHip * 1.28, hem.y - py * wHip * 1.28 + 0.02 * H]], { col: waders, sheen: 0.45, texture: 0.08 })
    if (!flat) {
      ctx.strokeStyle = rgb(waders.map(v => v * 0.55)); ctx.lineWidth = 0.022 * H; ctx.lineCap = 'round'
      for (const s of [-0.38, 0.38]) { ctx.beginPath(); ctx.moveTo(bt.x + px * wS * s, bt.y + py * wS * s); ctx.lineTo(shC.x + px * wS * s * 0.85, shC.y + py * wS * s * 0.85 - 0.005 * H); ctx.stroke() }
    }
  }
  // hi-vis vest
  if (L.vest) {
    const v = col(L.vest)
    const vt = { x: shC.x - dirT.x * 0.02 * H, y: shC.y - dirT.y * 0.02 * H }, vb = { x: hipC.x + dirT.x * 0.08 * H, y: hipC.y + dirT.y * 0.08 * H }
    part([[vt.x - px * wS * 0.85, vt.y - py * wS * 0.85], [vt.x + px * wS * 0.85, vt.y + py * wS * 0.85], [vb.x + px * wHip * 1.15, vb.y + py * wHip * 1.15], [vb.x - px * wHip * 1.15, vb.y - py * wHip * 1.15]], { col: v, texture: 0.1, lit: 0.6 })
    if (!flat) {
      const b = { x: hipC.x + dirT.x * 0.17 * H, y: hipC.y + dirT.y * 0.17 * H }
      ctx.strokeStyle = 'rgba(225,228,235,0.8)'; ctx.lineWidth = 0.02 * H
      ctx.beginPath(); ctx.moveTo(b.x - px * wS * 0.85, b.y - py * wS * 0.85); ctx.lineTo(b.x + px * wS * 0.85, b.y + py * wS * 0.85); ctx.stroke()
    }
  }
  // collar / hood bunched behind the neck
  const hood = L.hood !== false
  if (hood) {
    const hx = neck.x - face * 0.035 * H, hy = neck.y + 0.01 * H
    part([[hx + face * 0.06 * H, hy - 0.03 * H], [hx + face * 0.01 * H, hy - 0.05 * H], [hx - face * 0.06 * H, hy - 0.035 * H], [hx - face * 0.07 * H, hy + 0.02 * H], [hx - face * 0.02 * H, hy + 0.05 * H], [hx + face * 0.06 * H, hy + 0.03 * H]], { col: top.map(v => v * 0.9), rim: 0.8 })
  }
  // ── near side ──
  leg(nl, 1)
  // neck + head (seen from the side/back: skull, hair mass, hat; no face)
  part(strip({ x: neck.x, y: neck.y + 0.01 * H }, { x: head.x, y: head.y + 0.03 * H }, 0.055 * H, 0.05 * H), { col: skin, rim: 0.6, texture: 0.06 })
  const rx = 0.06 * H, ry = 0.073 * H
  const tilt = Math.atan2(headD.x, -headD.y)
  ctx.save(); ctx.translate(head.x, head.y); ctx.rotate(tilt)
  const skull = []
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; skull.push([Math.cos(a) * rx * (a > Math.PI ? 1 : 1.02), Math.sin(a) * ry]) }
  part(skull, { col: skin, rim: 0.7, texture: 0.05, folds: null })
  // ear
  if (!flat) { ctx.fillStyle = rgb(skin.map(v => v * 0.7)); ctx.beginPath(); ctx.ellipse(face * rx * 0.12, ry * 0.08, rx * 0.17, ry * 0.2, 0, 0, Math.PI * 2); ctx.fill() }
  const style = L.hairStyle || 'short'
  const back = -face
  if (style !== 'bald') {
    const hairPts = style === 'long'
      ? [[face * rx * 0.75, -ry * 0.55], [face * rx * 0.1, -ry * 1.02], [back * rx * 0.75, -ry * 0.85], [back * rx * 1.12, -ry * 0.1], [back * rx * 1.2, ry * 1.6], [back * rx * 0.5, ry * 1.9], [back * rx * 0.25, ry * 0.9], [face * rx * 0.1, ry * 0.0], [face * rx * 0.55, -ry * 0.25]]
      : style === 'ponytail'
        ? [[face * rx * 0.8, -ry * 0.5], [face * rx * 0.1, -ry * 1.02], [back * rx * 0.75, -ry * 0.85], [back * rx * 1.1, -ry * 0.15], [back * rx * 1.45, ry * 0.5], [back * rx * 1.35, ry * 1.45], [back * rx * 1.0, ry * 1.1], [back * rx * 0.95, ry * 0.45], [back * rx * 0.55, ry * 0.5], [face * rx * 0.2, -ry * 0.05], [face * rx * 0.6, -ry * 0.2]]
        : style === 'bun'
          ? [[face * rx * 0.8, -ry * 0.5], [face * rx * 0.1, -ry * 1.02], [back * rx * 0.75, -ry * 0.85], [back * rx * 1.1, -ry * 0.1], [back * rx * 1.0, ry * 0.5], [back * rx * 0.5, ry * 0.55], [face * rx * 0.2, -ry * 0.05], [face * rx * 0.6, -ry * 0.2]]
          : [[face * rx * 0.85, -ry * 0.45], [face * rx * 0.15, -ry * 1.03], [back * rx * 0.75, -ry * 0.88], [back * rx * 1.1, -ry * 0.1], [back * rx * 0.98, ry * 0.55], [back * rx * 0.5, ry * 0.6], [face * rx * 0.3, -ry * 0.02], [face * rx * 0.65, -ry * 0.12]]
    part(hairPts, { col: hair, rim: 0.9, texture: 0.22, tension: 0.6, folds: [[[back * rx * 0.3, -ry * 0.9], [back * rx * 0.75, -ry * 0.2]]] })
    if (style === 'bun') part([[back * rx * 0.55, -ry * 0.85], [back * rx * 1.05, -ry * 1.0], [back * rx * 1.35, -ry * 0.6], [back * rx * 1.15, -ry * 0.15], [back * rx * 0.7, -ry * 0.3]], { col: hair, rim: 0.9, texture: 0.2 })
    if (style === 'curly') for (let i = 0; i < 9; i++) { const a = Math.PI * 0.9 + i * 0.36; part([[Math.cos(a) * rx * 1.05 - rx * 0.25, -ry * 0.1 + Math.sin(a) * ry * 1.02 - ry * 0.2], [Math.cos(a) * rx * 1.05 + rx * 0.25, -ry * 0.1 + Math.sin(a) * ry * 1.02 - ry * 0.2], [Math.cos(a) * rx * 1.05 + rx * 0.2, -ry * 0.1 + Math.sin(a) * ry * 1.02 + ry * 0.25], [Math.cos(a) * rx * 1.05 - rx * 0.2, -ry * 0.1 + Math.sin(a) * ry * 1.02 + ry * 0.25]], { col: hair, rim: 0.6, texture: 0.25, edge: 0.1 }) }
  }
  if (L.hat === 'cap') {
    const c = col(L.hatColor || '#2b3a4a')
    part([[face * rx * 1.0, -ry * 0.42], [face * rx * 0.6, -ry * 0.95], [0, -ry * 1.12], [back * rx * 0.7, -ry * 0.95], [back * rx * 1.08, -ry * 0.4], [back * rx * 1.0, -ry * 0.25], [face * rx * 0.9, -ry * 0.3]].map(p => p), { col: c, texture: 0.1, folds: [[[face * rx * 0.1, -ry * 1.05], [face * rx * 0.2, -ry * 0.45]]] })
    part([[face * rx * 0.3, -ry * 0.42], [face * rx * 1.75, -ry * 0.42], [face * rx * 1.85, -ry * 0.28], [face * rx * 1.6, -ry * 0.18], [face * rx * 0.3, -ry * 0.22]], { col: c.map(v => v * 0.9), rim: 0.8, texture: 0.1 })
  } else if (L.hat === 'toque') {
    const c = col(L.hatColor || '#8a2f3a')
    part([[face * rx * 1.05, -ry * 0.28], [face * rx * 0.95, -ry * 0.75], [face * rx * 0.3, -ry * 1.15], [back * rx * 0.5, -ry * 1.18], [back * rx * 1.08, -ry * 0.7], [back * rx * 1.12, -ry * 0.25], [0, -ry * 0.15]], { col: c, texture: 0.3, folds: [[[face * rx * 0.3, -ry * 0.9], [face * rx * 0.35, -ry * 0.35]], [[back * rx * 0.3, -ry * 0.95], [back * rx * 0.35, -ry * 0.35]]] })
  } else if (L.hat === 'sun' || L.hat === 'bucket') {
    const c = col(L.hatColor || '#c9b48a'); const br = L.hat === 'sun' ? 1.95 : 1.5
    part([[face * rx * 1.0, -ry * 0.4], [face * rx * 0.75, -ry * 1.0], [0, -ry * 1.12], [back * rx * 0.8, -ry * 0.98], [back * rx * 1.05, -ry * 0.38]], { col: c, texture: 0.14 })
    part([[face * rx * br, -ry * 0.36], [face * rx * br * 0.6, -ry * 0.5], [0, -ry * 0.52], [back * rx * br * 0.6, -ry * 0.5], [back * rx * br, -ry * 0.34], [back * rx * br * 0.6, -ry * 0.2], [0, -ry * 0.17], [face * rx * br * 0.6, -ry * 0.2]], { col: c.map(v => v * 0.92), texture: 0.14, rim: 0.9 })
  } else if (L.hat === 'hoodup') {
    part([[face * rx * 1.15, -ry * 0.1], [face * rx * 0.95, -ry * 0.9], [face * rx * 0.2, -ry * 1.3], [back * rx * 0.8, -ry * 1.25], [back * rx * 1.35, -ry * 0.5], [back * rx * 1.35, ry * 0.8], [back * rx * 0.6, ry * 1.1], [face * rx * 0.9, ry * 0.8]], { col: top, folds: [[[back * rx * 0.2, -ry * 1.1], [back * rx * 0.6, ry * 0.2]]] })
  }
  ctx.restore()
  // near arm last (in front of the body)
  sleeve(na, 1)
  if (spec.prop && !flat) spec.prop(ctx, J, spec)
  ctx.restore()
  return J
}

// ── props ─────────────────────────────────────────────────────────────────
function secchiProp(ctx, J, spec) {
  const H = spec.h, wr = J.nearArm.wr
  // marked line from the hands down into the water, disk below the surface
  ctx.strokeStyle = 'rgba(240,236,220,0.9)'; ctx.lineWidth = 0.012 * H
  ctx.beginPath(); ctx.moveTo(wr.x, wr.y + 0.02 * H); ctx.lineTo(wr.x + spec.face * 0.02 * H, wr.y + 0.42 * H); ctx.stroke()
  for (let k = 1; k < 5; k++) { ctx.fillStyle = '#c33'; ctx.fillRect(wr.x - 0.01 * H + spec.face * 0.02 * H * k / 5, wr.y + 0.02 * H + 0.09 * H * k, 0.02 * H, 0.012 * H) }
  // disk (quartered black/white) seen through water, slightly blurred
  ctx.save(); ctx.filter = 'blur(0.6px)'; ctx.globalAlpha = 0.85
  const dx = wr.x + spec.face * 0.02 * H, dy = wr.y + 0.44 * H, r = 0.075 * H
  for (let q = 0; q < 4; q++) { ctx.fillStyle = q % 2 ? '#1a1a1a' : '#f2f2ee'; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.ellipse(dx, dy, r, r * 0.42, 0, q * Math.PI / 2, (q + 1) * Math.PI / 2); ctx.closePath(); ctx.fill() }
  ctx.restore()
}
function tubeProp(ctx, J, spec) {
  const H = spec.h, wr = J.nearArm.wr, f = spec.face
  // clear turbidity tube, graduated, held angled up to the eye
  const x0 = wr.x - f * 0.02 * H, y0 = wr.y + 0.26 * H, x1 = wr.x + f * 0.06 * H, y1 = wr.y - 0.12 * H
  ctx.save(); ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgba(200,225,235,0.55)'; ctx.lineWidth = 0.05 * H; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.012 * H; ctx.beginPath(); ctx.moveTo(x0 + f * 0.012 * H, y0 - 0.01 * H); ctx.lineTo(x1 + f * 0.012 * H, y1 - 0.005 * H); ctx.stroke()
  ctx.strokeStyle = 'rgba(40,40,50,0.6)'; ctx.lineWidth = 0.006 * H
  for (let k = 1; k < 9; k++) { const t = k / 9; const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; ctx.beginPath(); ctx.moveTo(x - 0.015 * H, y + 0.004 * H); ctx.lineTo(x + 0.015 * H, y - 0.004 * H); ctx.stroke() }
  ctx.restore()
}
function netProp(ctx, J, spec) {
  const H = spec.h, f = spec.face, a = J.nearArm.wr, b = J.farArm.wr
  // D-frame kick net: pole in both hands, frame on the creek bed downstream
  const px0 = b.x - f * 0.0 * H, py0 = b.y, px1 = a.x + f * 0.42 * H, py1 = a.y + 0.36 * H
  ctx.save(); ctx.lineCap = 'round'
  ctx.strokeStyle = '#6a5a48'; ctx.lineWidth = 0.022 * H; ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px1, py1); ctx.stroke()
  ctx.strokeStyle = '#2b2b30'; ctx.lineWidth = 0.014 * H
  ctx.beginPath(); ctx.moveTo(px1 - f * 0.12 * H, py1 + 0.06 * H); ctx.arc(px1 + f * 0.0 * H, py1 + 0.06 * H, 0.12 * H, Math.PI, 0, f < 0); ctx.stroke()
  const g = ctx.createLinearGradient(px1, py1 - 0.06 * H, px1, py1 + 0.3 * H); g.addColorStop(0, 'rgba(230,230,220,0.35)'); g.addColorStop(1, 'rgba(230,230,220,0.12)')
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(px1 - 0.12 * H, py1 + 0.06 * H); ctx.quadraticCurveTo(px1 - f * 0.04 * H, py1 + 0.34 * H, px1 + 0.12 * H, py1 + 0.06 * H); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 0.004 * H
  for (let k = 1; k < 6; k++) { ctx.beginPath(); ctx.moveTo(px1 - 0.12 * H + 0.04 * H * k, py1 + 0.06 * H); ctx.lineTo(px1 - 0.02 * H + 0.01 * H * k, py1 + 0.3 * H - 0.03 * H * Math.abs(k - 3)); ctx.stroke() }
  ctx.restore()
}
function meterProp(ctx, J, spec) {
  const H = spec.h, f = spec.face, a = J.nearArm.wr, b = J.farArm.wr
  ctx.save()
  // handheld meter in the near hand, cable to a probe in the water
  ctx.fillStyle = '#2a2d33'; ctx.beginPath(); ctx.roundRect(a.x - 0.028 * H, a.y - 0.02 * H, 0.056 * H, 0.1 * H, 0.012 * H); ctx.fill()
  ctx.fillStyle = '#9fd3c7'; ctx.fillRect(a.x - 0.018 * H, a.y - 0.008 * H, 0.036 * H, 0.03 * H)
  ctx.strokeStyle = '#1b1b20'; ctx.lineWidth = 0.008 * H
  ctx.beginPath(); ctx.moveTo(a.x, a.y + 0.08 * H); ctx.quadraticCurveTo(a.x + f * 0.1 * H, a.y + 0.25 * H, b.x + f * 0.05 * H, b.y + 0.14 * H); ctx.stroke()
  ctx.fillStyle = '#3a3f48'; ctx.fillRect(b.x + f * 0.04 * H, b.y + 0.1 * H, 0.02 * H, 0.09 * H)
  ctx.restore()
}
function bottleProp(ctx, J, spec) {
  const H = spec.h, a = J.nearArm.wr
  ctx.save()
  ctx.fillStyle = 'rgba(214,232,238,0.7)'; ctx.beginPath(); ctx.roundRect(a.x - 0.03 * H, a.y - 0.01 * H, 0.06 * H, 0.13 * H, 0.015 * H); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(a.x - 0.018 * H, a.y + 0.01 * H, 0.012 * H, 0.09 * H)
  ctx.fillStyle = '#d1552f'; ctx.fillRect(a.x - 0.022 * H, a.y - 0.03 * H, 0.044 * H, 0.025 * H)
  ctx.restore()
}
function tabletProp(ctx, J, spec) {
  const H = spec.h, f = spec.face, a = J.nearArm.wr, b = J.farArm.wr
  const cx = (a.x + b.x) / 2 + f * 0.02 * H, cy = (a.y + b.y) / 2 - 0.01 * H
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(f * -0.35)
  ctx.fillStyle = '#1e2126'; ctx.beginPath(); ctx.roundRect(-0.1 * H, -0.065 * H, 0.2 * H, 0.13 * H, 0.012 * H); ctx.fill()
  const g = ctx.createLinearGradient(-0.1 * H, 0, 0.1 * H, 0); g.addColorStop(0, '#dfe9ee'); g.addColorStop(1, '#f6fbfc')
  ctx.fillStyle = g; ctx.fillRect(-0.088 * H, -0.054 * H, 0.176 * H, 0.108 * H)
  ctx.fillStyle = '#3a8fb0'; for (let k = 0; k < 5; k++) ctx.fillRect(-0.07 * H + k * 0.03 * H, 0.03 * H - (0.02 + 0.012 * ((k * 7) % 4)) * H, 0.018 * H, (0.02 + 0.012 * ((k * 7) % 4)) * H)
  ctx.restore()
}
function clipboardProp(ctx, J, spec) {
  const H = spec.h, f = spec.face, a = J.nearArm.wr
  ctx.save(); ctx.translate(a.x + f * 0.03 * H, a.y - 0.02 * H); ctx.rotate(f * 0.5)
  ctx.fillStyle = '#6b4f36'; ctx.fillRect(-0.075 * H, -0.1 * H, 0.15 * H, 0.2 * H)
  ctx.fillStyle = '#f3f1ea'; ctx.fillRect(-0.065 * H, -0.085 * H, 0.13 * H, 0.18 * H)
  ctx.fillStyle = '#5a5a60'; ctx.fillRect(-0.03 * H, -0.105 * H, 0.06 * H, 0.025 * H)
  ctx.strokeStyle = 'rgba(60,60,70,0.5)'; ctx.lineWidth = 0.004 * H; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(-0.05 * H, -0.05 * H + k * 0.025 * H); ctx.lineTo(0.04 * H, -0.05 * H + k * 0.025 * H); ctx.stroke() }
  ctx.restore()
}

// ── animals + objects ─────────────────────────────────────────────────────
function heron(ctx, x, y, s) {
  // great blue heron wading, side view facing left, backlit in the glitter
  const P = (pts) => pts.map(([px, py]) => [x + px * s, y + py * s])
  const body = [60, 72, 80]
  // legs
  ctx.strokeStyle = '#3a3630'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(x + 4 * s, y - 40 * s); ctx.lineTo(x + 6 * s, y - 20 * s); ctx.lineTo(x + 3 * s, y); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(x + 12 * s, y - 40 * s); ctx.lineTo(x + 16 * s, y - 22 * s); ctx.lineTo(x + 14 * s, y - 2 * s); ctx.stroke()
  paintPart(ctx, P([[-30, -56], [-6, -72], [24, -70], [40, -58], [36, -42], [12, -36], [-18, -40]]), { col: body, size: 120 * s, texture: 0.2, folds: [[[x - 10 * s, y - 60 * s], [x + 20 * s, y - 52 * s]]] })
  // neck (S curve) + head + bill
  paintPart(ctx, P([[-22, -62], [-36, -80], [-40, -100], [-30, -112], [-20, -110], [-24, -96], [-18, -80], [-8, -70]]), { col: [92, 100, 108], size: 120 * s, texture: 0.15 })
  paintPart(ctx, P([[-40, -118], [-26, -122], [-16, -116], [-20, -108], [-34, -108]]), { col: [220, 222, 226], size: 120 * s, rim: 0.8 })
  ctx.fillStyle = '#2a2a2e'; ctx.beginPath(); ctx.moveTo(x - 30 * s, y - 118 * s); ctx.lineTo(x - 18 * s, y - 122 * s); ctx.lineTo(x - 20 * s, y - 114 * s); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#c9a44a'; ctx.beginPath(); ctx.moveTo(x - 40 * s, y - 116 * s); ctx.lineTo(x - 72 * s, y - 112 * s); ctx.lineTo(x - 40 * s, y - 108 * s); ctx.closePath(); ctx.fill()
  // ripples
  ctx.strokeStyle = 'rgba(255,250,240,0.5)'; ctx.lineWidth = 1 * s
  for (const [lx, r] of [[3, 14], [14, 10]]) { ctx.beginPath(); ctx.ellipse(x + lx * s, y, r * s, r * 0.25 * s, 0, 0, Math.PI * 2); ctx.stroke() }
}
function loon(ctx, x, y, s) {
  // common loon on the water: black head, checkered back, low profile
  const body = [[-40, -4], [-30, -14], [0, -18], [26, -14], [38, -6], [34, 2], [-36, 2]].map(([px, py]) => [x + px * s, y + py * s])
  paintPart(ctx, body, { col: [40, 42, 48], size: 90 * s, texture: 0.2 })
  // white checks
  ctx.fillStyle = 'rgba(240,240,236,0.8)'; for (let i = 0; i < 14; i++) ctx.fillRect(x + (-26 + (i % 7) * 7) * s, y + (-13 + Math.floor(i / 7) * 4) * s, 2.2 * s, 1.6 * s)
  paintPart(ctx, [[18, -14], [22, -32], [28, -36], [36, -34], [38, -20], [34, -14]].map(([px, py]) => [x + px * s, y + py * s]), { col: [22, 22, 28], size: 90 * s, texture: 0.1 })
  ctx.fillStyle = '#1a1a1e'; ctx.beginPath(); ctx.moveTo(x + 36 * s, y - 30 * s); ctx.lineTo(x + 52 * s, y - 27 * s); ctx.lineTo(x + 36 * s, y - 24 * s); ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(250,250,246,0.9)'; ctx.fillRect(x + 20 * s, y - 24 * s, 12 * s, 2 * s)
  // wake
  ctx.strokeStyle = 'rgba(255,245,230,0.45)'; ctx.lineWidth = 1.2 * s
  ctx.beginPath(); ctx.moveTo(x - 40 * s, y); ctx.lineTo(x - 90 * s, y - 6 * s); ctx.moveTo(x - 40 * s, y + 1 * s); ctx.lineTo(x - 92 * s, y + 7 * s); ctx.stroke()
  // reflection
  ctx.save(); ctx.globalAlpha = 0.35; ctx.translate(0, y * 2 + 4 * s); ctx.scale(1, -0.8)
  paintPart(ctx, body, { col: [40, 42, 48], size: 90 * s, rim: 0, edge: 0 }); ctx.restore()
}
function buoy(ctx, x, y, s) {
  // yellow monitoring buoy with solar panel, mast + sensor cage below
  softShadow(ctx, x + 2 * s, y + 4 * s, 26 * s, 6 * s, 0.3, 3)
  paintPart(ctx, [[-22, 0], [-20, -16], [-10, -24], [10, -24], [20, -16], [22, 0], [14, 8], [-14, 8]].map(([px, py]) => [x + px * s, y + py * s]), { col: [222, 170, 40], size: 80 * s, sheen: 0.5, texture: 0.08 })
  ctx.fillStyle = '#3a3f48'; ctx.fillRect(x - 3 * s, y - 60 * s, 6 * s, 38 * s)
  ctx.fillStyle = '#20314a'; ctx.beginPath(); ctx.moveTo(x - 12 * s, y - 50 * s); ctx.lineTo(x + 12 * s, y - 54 * s); ctx.lineTo(x + 12 * s, y - 40 * s); ctx.lineTo(x - 12 * s, y - 36 * s); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = '#7fa3c6'; ctx.lineWidth = 0.8 * s; ctx.beginPath(); ctx.moveTo(x - 12 * s, y - 45 * s); ctx.lineTo(x + 12 * s, y - 47 * s); ctx.moveTo(x, y - 52 * s); ctx.lineTo(x, y - 38 * s); ctx.stroke()
  ctx.fillStyle = '#e8e8ea'; ctx.fillRect(x - 1 * s, y - 72 * s, 2 * s, 14 * s)
  ctx.fillStyle = '#e03a2f'; ctx.beginPath(); ctx.arc(x, y - 74 * s, 2.4 * s, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#1b1b20'; ctx.fillRect(x - 10 * s, y - 32 * s, 20 * s, 6 * s)
  // reflection
  ctx.save(); ctx.globalAlpha = 0.35; ctx.translate(0, 2 * y + 6 * s); ctx.scale(1, -0.7)
  ctx.fillStyle = '#b08a2a'; ctx.beginPath(); ctx.ellipse(x, y, 20 * s, 12 * s, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#3a3f48'; ctx.fillRect(x - 3 * s, y - 60 * s, 6 * s, 50 * s); ctx.restore()
}
function boat(ctx, x, y, s, angler) {
  // small aluminium fishing boat, side view, with an angler casting
  softShadow(ctx, x - 10 * s, y + 3 * s, 70 * s, 7 * s, 0.25, 4)
  // reflection first
  ctx.save(); ctx.globalAlpha = 0.32; ctx.translate(0, 2 * y + 4 * s); ctx.scale(1, -0.75)
  ctx.fillStyle = '#6a7470'; ctx.beginPath(); ctx.moveTo(x - 70 * s, y - 14 * s); ctx.lineTo(x + 66 * s, y - 16 * s); ctx.lineTo(x + 50 * s, y); ctx.lineTo(x - 52 * s, y); ctx.closePath(); ctx.fill(); ctx.restore()
  paintPart(ctx, [[-72, -14], [-50, -20], [40, -20], [68, -18], [60, -2], [44, 2], [-50, 2], [-64, -4]].map(([px, py]) => [x + px * s, y + py * s]), { col: [150, 158, 150], size: 150 * s, sheen: 0.4, texture: 0.1 })
  ctx.fillStyle = 'rgba(40,46,50,0.7)'; ctx.fillRect(x - 46 * s, y - 20 * s, 102 * s, 3 * s)
  ctx.fillStyle = '#3a4046'; ctx.fillRect(x + 52 * s, y - 34 * s, 10 * s, 16 * s) // outboard
  if (angler) paintFigure(ctx, angler)
  // rod + line
  if (angler) {
    const a = angler
    ctx.strokeStyle = '#2a2a2e'; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.moveTo(a.x - 6 * s, a.y - a.h * 0.55); ctx.quadraticCurveTo(a.x - a.h * 0.6, a.y - a.h * 1.05, a.x - a.h * 1.15, a.y - a.h * 1.15); ctx.stroke()
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.6 * s; ctx.beginPath(); ctx.moveTo(a.x - a.h * 1.15, a.y - a.h * 1.15); ctx.quadraticCurveTo(a.x - a.h * 1.5, a.y - a.h * 0.5, a.x - a.h * 1.75, a.y + 2 * s); ctx.stroke()
  }
}
function goose(ctx, x, y, s, face = 1) {
  const P = (pts) => pts.map(([px, py]) => [x + px * s * face, y + py * s])
  softShadow(ctx, x - 6 * s, y + 1 * s, 16 * s, 3 * s, 0.3, 2)
  paintPart(ctx, P([[-22, -8], [-12, -18], [10, -20], [24, -14], [26, -6], [12, 0], [-14, 0]]), { col: [112, 96, 76], size: 60 * s, texture: 0.2 })
  paintPart(ctx, P([[8, -10], [10, -4], [22, -2], [26, -8]]), { col: [236, 232, 220], size: 60 * s, rim: 0.5, edge: 0.1 })
  paintPart(ctx, P([[16, -18], [18, -38], [24, -42], [28, -38], [26, -16]]), { col: [26, 26, 28], size: 60 * s, texture: 0.1 })
  ctx.fillStyle = '#f2f2ee'; ctx.beginPath(); ctx.ellipse(x + 25 * s * face, y - 36 * s, 3 * s, 2.2 * s, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#1a1a1c'; ctx.beginPath(); ctx.moveTo(x + 28 * s * face, y - 40 * s); ctx.lineTo(x + 36 * s * face, y - 38 * s); ctx.lineTo(x + 28 * s * face, y - 35 * s); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = '#2a2a2c'; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.moveTo(x - 2 * s * face, y - 1 * s); ctx.lineTo(x - 1 * s * face, y + 5 * s); ctx.moveTo(x + 6 * s * face, y - 1 * s); ctx.lineTo(x + 8 * s * face, y + 5 * s); ctx.stroke()
}
function turtle(ctx, x, y, s) {
  softShadow(ctx, x, y + 2 * s, 22 * s, 4 * s, 0.35, 2)
  paintPart(ctx, [[-22, 0], [-18, -10], [-4, -16], [12, -15], [22, -8], [22, 0]].map(([px, py]) => [x + px * s, y + py * s]), { col: [54, 66, 48], size: 60 * s, sheen: 0.5, texture: 0.25, folds: [[[x - 10 * s, y - 12 * s], [x + 10 * s, y - 12 * s]], [[x - 2 * s, y - 15 * s], [x + 2 * s, y - 2 * s]]] })
  ctx.fillStyle = '#c4452a'; ctx.fillRect(x - 20 * s, y - 2 * s, 40 * s, 2 * s)
  paintPart(ctx, [[22, -6], [32, -9], [36, -5], [32, -1], [22, 0]].map(([px, py]) => [x + px * s, y + py * s]), { col: [60, 70, 48], size: 60 * s, rim: 0.6 })
  ctx.strokeStyle = '#e2c04a'; ctx.lineWidth = 0.8 * s; ctx.beginPath(); ctx.moveTo(x + 24 * s, y - 5 * s); ctx.lineTo(x + 34 * s, y - 6 * s); ctx.stroke()
}

// ── the cast: positions, looks, props and the hotspot list ────────────────
export const CAST = [
  { id: 'secchi', n: 1, title: 'Water clarity · Secchi disk', at: [948, 541], scale: 0.78, face: 1, pose: 'kneel',
    look: { skin: '#c78e63', hair: '#1b1512', hairStyle: 'short', top: '#3b4a6b', pants: '#4a4a50', hat: 'cap', hatColor: '#2b3a4a' }, prop: secchiProp, onDock: true },
  { id: 'temp', n: 26, title: 'Water temperature & sample', at: [700, 600], scale: 0.95, face: -1, pose: 'crouch', water: true,
    look: { skin: '#e8bd95', hair: '#6a4a2a', hairStyle: 'ponytail', top: '#8a2f3a', pants: '#2e3340', waders: '#4f5a3e' }, prop: bottleProp },
  { id: 'turbidity', n: 4, title: 'Turbidity tube', at: [556, 692], scale: 1.14, face: 1, pose: 'holdup',
    look: { skin: '#a86b45', hair: '#1b1512', hairStyle: 'curly', top: '#2d6b6b', pants: '#5c5244', pack: '#5a4a3a' }, prop: tubeProp },
  { id: 'kicknet', n: 5, title: 'Benthic kick-net', at: [1246, 742], scale: 1.2, face: -1, pose: 'net', water: true,
    look: { skin: '#d9a67c', hair: '#4a3320', hairStyle: 'short', top: '#c8a04a', pants: '#2a3a55', waders: '#5c4a3a', hat: 'bucket', hatColor: '#8a8a7a' }, prop: netProp },
  { id: 'log', n: 8, title: 'Logging the readings', at: [992, 744], scale: 1.22, face: -1, pose: 'sit', seat: 'cooler',
    look: { skin: '#7c5236', hair: '#1b1512', hairStyle: 'bun', top: '#d9d2c5', pants: '#3a4a3a', vest: '#f2a11a' }, prop: tabletProp },
  { id: 'meter', n: 3, title: 'Conductivity', at: [424, 676], scale: 1.1, face: 1, pose: 'crouch',
    look: { skin: '#f1d2b6', hair: '#c9c4ba', hairStyle: 'short', top: '#44584a', pants: '#6b5a48', hat: 'sun', hatColor: '#c9b48a' }, prop: meterProp },
  { id: 'training', n: 13, title: 'Volunteer training', at: [790, 858], scale: 1.46, face: -1, pose: 'point',
    look: { skin: '#a86b45', hair: '#2e2119', hairStyle: 'short', top: '#b85c38', pants: '#2e3340', hat: 'cap', hatColor: '#334455' }, group: true },
]
export const WILDLIFE = [
  { id: 'heron', n: 24, title: 'Great blue heron', at: [1152, 588] },
  { id: 'loon', n: 14, title: 'Common loon', at: [330, 522] },
  { id: 'buoy', n: 6, title: 'Monitoring buoy', at: [780, 470] },
  { id: 'boat', n: 15, title: 'Angler catch log', at: [520, 508] },
  { id: 'geese', n: 20, title: 'Canada geese', at: [1420, 692] },
  { id: 'turtle', n: 21, title: 'Painted turtle', at: [188, 700] },
]

export function paintCast(ctx, S) {
  ctx.save(); ctx.scale(S, S)
  const hot = []
  // wildlife + objects (far to near)
  buoy(ctx, 780, 470, 0.5); hot.push({ id: 'buoy', x: 780, y: 445, r: 34 })
  loon(ctx, 330, 522, 0.42); hot.push({ id: 'loon', x: 330, y: 514, r: 30 })
  const anglerSpec = { x: 520 - 10, y: 508 - 10, h: 44, face: -1, pose: 'cast', look: { skin: '#e8bd95', hair: '#4a3320', hairStyle: 'short', top: '#7a9bb3', pants: '#2e3340', hat: 'cap', hatColor: '#3a2a1a' } }
  boat(ctx, 520, 508, 0.46, anglerSpec); hot.push({ id: 'boat', x: 520, y: 490, r: 44 })
  heron(ctx, 1152, 588, 0.78); hot.push({ id: 'heron', x: 1132, y: 530, r: 48 })
  const gs = 0.62; [[1400, 696, 1], [1440, 704, -1], [1474, 690, 1], [1420, 716, -1]].forEach(([gx, gy, f]) => goose(ctx, gx, gy, gs, f)); hot.push({ id: 'geese', x: 1436, y: 690, r: 50 })
  turtle(ctx, 188, 700, 0.9); hot.push({ id: 'turtle', x: 188, y: 694, r: 30 })

  // people, far to near
  const people = [...CAST].sort((a, b) => a.at[1] - b.at[1])
  for (const c of people) {
    const h = H0 * c.scale
    const spec = { x: c.at[0], y: c.at[1], h, face: c.face, pose: c.pose, look: c.look, prop: c.prop, seed: c.n }
    if (c.seat === 'cooler') {
      // a cooler box under the sitter + a kit bag beside it
      const bx = spec.x - c.face * 0.02 * h, by = spec.y
      softShadow(ctx, bx - 0.25 * h, by + 0.02 * h, 0.45 * h, 0.08 * h, 0.35, 5)
      paintPart(ctx, [[bx - 0.22 * h, by - 0.3 * h], [bx + 0.2 * h, by - 0.3 * h], [bx + 0.22 * h, by + 0.01 * h], [bx - 0.2 * h, by + 0.02 * h]], { col: [226, 228, 230], size: h, sheen: 0.3, texture: 0.06 })
      paintPart(ctx, [[bx - 0.24 * h, by - 0.33 * h], [bx + 0.22 * h, by - 0.33 * h], [bx + 0.22 * h, by - 0.27 * h], [bx - 0.24 * h, by - 0.27 * h]], { col: [40, 90, 150], size: h, sheen: 0.4, texture: 0.06 })
      const kx = bx - c.face * 0.55 * h
      softShadow(ctx, kx - 0.1 * h, by + 0.01 * h, 0.22 * h, 0.05 * h, 0.3, 4)
      paintPart(ctx, [[kx - 0.18 * h, by - 0.02 * h], [kx - 0.14 * h, by - 0.2 * h], [kx + 0.02 * h, by - 0.24 * h], [kx + 0.18 * h, by - 0.18 * h], [kx + 0.16 * h, by]], { col: [78, 68, 58], size: h, texture: 0.2 })
    }
    if (c.water) {
      // reflection below the waterline, then the figure, then the water overlay
      const wl = waterline(spec.x) - (c.id === 'kicknet' ? 0 : 0)
      const surf = c.id === 'kicknet' ? spec.y - 0.22 * h : spec.y - 0.26 * h
      ctx.save(); ctx.globalAlpha = 0.3; ctx.translate(0, 2 * surf); ctx.scale(1, -0.9)
      paintFigure(ctx, spec, 'full'); ctx.restore()
      paintFigure(ctx, spec, 'full')
      ctx.save()
      ctx.fillStyle = c.id === 'kicknet' ? 'rgba(150,160,150,0.62)' : 'rgba(70,118,132,0.6)'
      ctx.beginPath(); ctx.moveTo(spec.x - 0.6 * h, surf)
      for (let xx = -0.6 * h; xx <= 0.6 * h; xx += 5) ctx.lineTo(spec.x + xx, surf + Math.sin(xx * 0.15) * 1.4)
      ctx.lineTo(spec.x + 0.6 * h, spec.y + 0.1 * h); ctx.lineTo(spec.x - 0.6 * h, spec.y + 0.1 * h); ctx.closePath(); ctx.fill()
      ctx.strokeStyle = 'rgba(255,250,240,0.6)'; ctx.lineWidth = 1.4
      ctx.beginPath(); ctx.ellipse(spec.x, surf + 1, 0.2 * h, 0.045 * h, 0, 0, Math.PI * 2); ctx.stroke()
      ctx.restore()
      void wl
    } else {
      // long shadow on the ground, contact shadow, figure
      paintFigure(ctx, spec, 'shadow')
      softShadow(ctx, spec.x, spec.y + 0.01 * h, 0.2 * h, 0.045 * h, 0.4, 4)
      paintFigure(ctx, spec, 'full')
    }
    if (c.group) {
      // a second person listening, holding a clipboard
      const s2 = { x: spec.x + 0.55 * h, y: spec.y - 0.04 * h, h: h * 0.93, face: -1, pose: 'clip', look: { skin: '#f1d2b6', hair: '#8a6a44', hairStyle: 'long', top: '#5b6b7a', pants: '#4a4a50', hat: 'toque', hatColor: '#8a2f3a' }, prop: clipboardProp, seed: 99 }
      POSES.clip = { hip: 0.5, lean: 0.04, head: 0.2, near: { arm: [0.75, 1.55], leg: [0.06, 0.02] }, far: { arm: [0.7, 1.6], leg: [-0.06, 0.02] } }
      paintFigure(ctx, s2, 'shadow'); softShadow(ctx, s2.x, s2.y + 0.01 * h, 0.2 * h, 0.045 * h, 0.4, 4); paintFigure(ctx, s2, 'full')
    }
    hot.push({ id: c.id, x: spec.x + (c.group ? 0.25 * h : 0), y: spec.y - 0.5 * h, r: 0.55 * h })
  }
  ctx.restore()
  return hot
}

export function paintCastSheet(ctx) {
  // large check: three figures at 3× for scrutiny
  const specs = [
    { x: 260, y: 820, h: 560, face: 1, pose: 'holdup', look: CAST[2].look, prop: tubeProp },
    { x: 760, y: 820, h: 560, face: -1, pose: 'crouch', look: CAST[1].look, prop: bottleProp },
    { x: 1250, y: 820, h: 560, face: -1, pose: 'point', look: CAST[6].look },
  ]
  for (const s of specs) { paintFigure(ctx, s, 'shadow'); softShadow(ctx, s.x, s.y, 0.2 * s.h, 0.045 * s.h, 0.4, 10); paintFigure(ctx, s, 'full') }
  heron(ctx, 1500, 800, 2.2)
}
