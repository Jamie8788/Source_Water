/**
 * welcomeScenes — Canvas2D scene: BENEATH THE SURFACE.
 * An explorable Great Lakes bioindicator ecosystem. Pilot a research ROV
 * with the cursor; its headlight reveals the murk. Click any creature to
 * learn what it is — and what its presence (or absence) tells you about the
 * lake's health: native fish, at-risk mussels, clean-water mayflies, and the
 * invasive species monitoring is built to catch. The shoreline hero lives in
 * welcomeShore.js.
 *
 * Art direction (v2): neon "deep-scan" — a bioluminescent abyss, a sleek
 * research sub with a cyan light cone and sonar pings, a soft glowing halo
 * on anything it lights up, and a catalogue counter of the species the
 * visitor has actually scanned. All the educational text is unchanged.
 */
import { VW, VH, vGrad, glow, makeParticles, lerp, clamp } from './welcomeEngine'

const TAU = Math.PI * 2

// ───────────────────────────────────────────────────────────────────────────
// SCENE 2 · Beneath the surface — freshwater world with live sensors
// ───────────────────────────────────────────────────────────────────────────
function fishShape(ctx, len, body, belly, wag) {
  // pointing +x, origin at centre
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(-len * 0.5, 0)
  ctx.quadraticCurveTo(-len * 0.1, -len * 0.24, len * 0.34, -len * 0.1)
  ctx.quadraticCurveTo(len * 0.5, -len * 0.03, len * 0.5, 0)
  ctx.quadraticCurveTo(len * 0.5, len * 0.03, len * 0.34, len * 0.1)
  ctx.quadraticCurveTo(-len * 0.1, len * 0.24, -len * 0.5, 0)
  ctx.closePath(); ctx.fill()
  if (belly) {
    ctx.fillStyle = belly
    ctx.beginPath()
    ctx.moveTo(-len * 0.42, 2)
    ctx.quadraticCurveTo(0, len * 0.2, len * 0.3, len * 0.08)
    ctx.quadraticCurveTo(0, len * 0.13, -len * 0.42, 2)
    ctx.fill()
  }
  // forked caudal tail
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(-len * 0.46, 0)
  ctx.quadraticCurveTo(-len * 0.58, wag * 0.4, -len * 0.72, wag - len * 0.17)
  ctx.quadraticCurveTo(-len * 0.6, wag * 0.5, -len * 0.62, wag)
  ctx.quadraticCurveTo(-len * 0.6, wag * 0.5, -len * 0.72, wag + len * 0.17)
  ctx.quadraticCurveTo(-len * 0.58, wag * 0.4, -len * 0.46, 0)
  ctx.closePath(); ctx.fill()
}

// ── status palette for the bioindicator tags ──────────────────────────────
const STATUS = {
  native:    { c: '#7df5df', label: 'NATIVE' },
  atrisk:    { c: '#ffc15e', label: 'AT RISK' },
  indicator: { c: '#8ee06a', label: 'CLEAN-WATER INDICATOR' },
  invasive:  { c: '#ff7a6b', label: 'INVASIVE' },
}

// small creature painters (origin at body centre, facing +x) ---------------
function drawFish2(ctx, len, body, belly, wag, o = {}) {
  // dorsal fin (behind head, on the back) + pectoral fin — drawn under body
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(-len * 0.14, -len * 0.2)
  ctx.quadraticCurveTo(len * 0.02, -len * 0.42, len * 0.16, -len * 0.19)
  ctx.closePath(); ctx.fill()
  fishShape(ctx, len, body, belly, wag)
  // pectoral fin (translucent), mid-body low
  ctx.fillStyle = 'rgba(0,0,0,0.12)'
  ctx.beginPath()
  ctx.moveTo(len * 0.12, len * 0.06)
  ctx.quadraticCurveTo(len * 0.02, len * 0.34, len * 0.24, len * 0.16)
  ctx.closePath(); ctx.fill()
  // darker back / lighter belly for volume
  ctx.fillStyle = 'rgba(0,0,0,0.16)'
  ctx.beginPath(); ctx.ellipse(-len * 0.02, -len * 0.08, len * 0.42, len * 0.11, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.beginPath(); ctx.ellipse(0, len * 0.1, len * 0.4, len * 0.07, 0, 0, TAU); ctx.fill()
  if (o.bars) { ctx.strokeStyle = o.bars; ctx.lineWidth = len * 0.03
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * len * 0.1, -len * 0.16); ctx.lineTo(i * len * 0.1 - wag * 0.1, len * 0.16); ctx.stroke() } }
  if (o.spots) { ctx.fillStyle = o.spots
    for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.arc(-len * 0.3 + (k % 5) * len * 0.13, -len * 0.08 + ((k / 5) | 0) * len * 0.12, len * 0.02, 0, TAU); ctx.fill() } }
  if (o.dorsal) { ctx.strokeStyle = o.dorsal; ctx.lineWidth = len * 0.022
    for (let k = -2; k < 3; k++) { ctx.beginPath(); ctx.moveTo(k * len * 0.07, -len * 0.2); ctx.lineTo(k * len * 0.07 + len * 0.02, -len * 0.32); ctx.stroke() } }
  ctx.fillStyle = '#0e1c22'; ctx.beginPath(); ctx.arc(len * 0.36, -len * 0.03, len * 0.035 + 0.6, 0, TAU); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(len * 0.37, -len * 0.045, len * 0.013 + 0.3, 0, TAU); ctx.fill()
}
function drawSturgeon(ctx, t, wag) {
  ctx.fillStyle = 'rgba(120,140,150,0.95)'
  ctx.beginPath()
  ctx.moveTo(-150, 0)
  for (let i = 0; i <= 16; i++) { const q = i / 16, bx = -150 + q * 300, u = Math.sin(t * 3 - q * 3.4) * 6 * q; ctx.lineTo(bx, u - (13 * Math.sin(Math.PI * Math.min(1, q * 1.24)) + 1)) }
  for (let i = 16; i >= 0; i--) { const q = i / 16, bx = -150 + q * 300, u = Math.sin(t * 3 - q * 3.4) * 6 * q; ctx.lineTo(bx, u + (11 * Math.sin(Math.PI * Math.min(1, q * 1.24)) + 1)) }
  ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(86,104,116,0.95)'
  for (let i = 2; i < 13; i++) { const q = i / 16, bx = -150 + q * 300, u = Math.sin(t * 3 - q * 3.4) * 6 * q; ctx.beginPath(); ctx.moveTo(bx, u - 13 * Math.sin(Math.PI * q * 1.1) - 2); ctx.lineTo(bx + 6, u - 13 * Math.sin(Math.PI * q * 1.1) - 8); ctx.lineTo(bx + 12, u - 13 * Math.sin(Math.PI * q * 1.1) - 2); ctx.closePath(); ctx.fill() }
  const tw = Math.sin(t * 3 - 3.4) * 11
  ctx.beginPath(); ctx.moveTo(146, tw * 0.5); ctx.lineTo(184, tw - 20); ctx.lineTo(176, tw); ctx.lineTo(184, tw + 14); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = 'rgba(86,104,116,0.9)'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(-148, 4); ctx.lineTo(-158, 12); ctx.moveTo(-140, 5); ctx.lineTo(-148, 14); ctx.stroke()
  ctx.fillStyle = '#0e1c22'; ctx.beginPath(); ctx.arc(-130, -4, 2.6, 0, TAU); ctx.fill()
}
function drawMuskie(ctx, t, wag) {
  drawFish2(ctx, 120, '#6b7d54', '#c9c9a0', wag, { bars: 'rgba(40,56,30,0.5)' })
  // long snout
  ctx.fillStyle = '#5d6c48'; ctx.beginPath(); ctx.moveTo(52, -3); ctx.lineTo(66, -1); ctx.lineTo(52, 3); ctx.closePath(); ctx.fill()
}
function drawTurtle2(ctx, t) {
  const st = Math.sin(t * 3.2)
  ctx.fillStyle = '#3e6a4c'
  for (const [lx, ly, d] of [[-16, -12, -1], [-16, 12, 1], [16, -14, -1], [16, 14, 1]]) { ctx.save(); ctx.translate(lx, ly); ctx.rotate(st * 0.5 * d); ctx.beginPath(); ctx.ellipse(0, d * 6, 5, 10, 0, 0, TAU); ctx.fill(); ctx.restore() }
  ctx.fillStyle = '#4a7a56'; ctx.beginPath(); ctx.ellipse(0, 0, 26, 18, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#2c5137'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-18, -8); ctx.quadraticCurveTo(0, -14, 18, -8); ctx.moveTo(-22, 0); ctx.lineTo(22, 0); ctx.moveTo(-18, 8); ctx.quadraticCurveTo(0, 14, 18, 8); ctx.stroke()
  ctx.fillStyle = '#e0a63a'; ctx.beginPath(); ctx.arc(31, -4, 7, 0, TAU); ctx.fill() // painted-turtle red-orange head marks
  ctx.strokeStyle = '#c94a3a'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(28, -8); ctx.lineTo(35, -7); ctx.moveTo(28, -1); ctx.lineTo(35, -2); ctx.stroke()
  ctx.fillStyle = '#12281a'; ctx.beginPath(); ctx.arc(33, -6, 1.5, 0, TAU); ctx.fill()
}
function drawMussel(ctx, t) {
  const gape = 3 + Math.sin(t * 0.8) * 2
  ctx.fillStyle = '#5a4738'; ctx.strokeStyle = '#3a2c22'; ctx.lineWidth = 1.4
  ctx.save(); ctx.rotate(-0.3)
  ctx.beginPath(); ctx.ellipse(0, -gape, 15, 9, 0, Math.PI, TAU); ctx.fill(); ctx.stroke()
  ctx.beginPath(); ctx.ellipse(0, gape, 15, 9, 0, 0, Math.PI); ctx.fill(); ctx.stroke()
  ctx.fillStyle = 'rgba(220,235,240,0.5)'; ctx.beginPath(); ctx.ellipse(0, 0, 9, gape * 0.7, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = 'rgba(40,30,22,0.4)'; ctx.lineWidth = 0.8
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.ellipse(0, -gape, 15 - i * 3.4, 9 - i * 2, 0, Math.PI, TAU); ctx.stroke() }
  ctx.restore()
}
function drawMayfly(ctx, t) {
  ctx.fillStyle = '#b89a5a'; ctx.strokeStyle = '#8a6f3a'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.ellipse(0, 0, 11, 3.4, 0, 0, TAU); ctx.fill()
  // feathery gills wiggle
  ctx.strokeStyle = 'rgba(180,220,200,0.7)'
  for (let i = -2; i <= 2; i++) { const w = Math.sin(t * 8 + i) * 1.6; ctx.beginPath(); ctx.moveTo(i * 3, -2); ctx.lineTo(i * 3 + w, -6); ctx.moveTo(i * 3, 2); ctx.lineTo(i * 3 - w, 6); ctx.stroke() }
  // three tails
  ctx.strokeStyle = '#8a6f3a'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-18, -3); ctx.moveTo(-10, 0); ctx.lineTo(-19, 0); ctx.moveTo(-10, 0); ctx.lineTo(-18, 3); ctx.stroke()
  // head + legs
  ctx.fillStyle = '#8a6f3a'; ctx.beginPath(); ctx.arc(11, 0, 2.4, 0, TAU); ctx.fill()
}
function drawCrayfish(ctx, t) {
  const claw = Math.sin(t * 3) * 0.2
  const tailFlick = Math.sin(t * 2.4) * 3
  ctx.fillStyle = '#8a4a34'; ctx.strokeStyle = '#5a2c1c'; ctx.lineWidth = 1.2
  // segmented abdomen (tail) trailing behind, articulated
  for (let i = 3; i >= 1; i--) {
    const bx = -6 - i * 4
    const by = (i === 1 ? 0 : tailFlick * (i * 0.15))
    ctx.beginPath(); ctx.ellipse(bx, by, 5.4 - i * 0.4, 4.8 - i * 0.5, 0, 0, TAU); ctx.fill()
  }
  // fan-shaped uropod (tail fan) at very back — reads clearly as tail, not head
  ctx.fillStyle = '#7a4028'
  ctx.beginPath(); ctx.moveTo(-22, tailFlick * 0.5)
  ctx.lineTo(-30, tailFlick - 6); ctx.lineTo(-28, tailFlick)
  ctx.lineTo(-30, tailFlick + 6); ctx.closePath(); ctx.fill()
  // main carapace (body)
  ctx.fillStyle = '#8a4a34'
  ctx.beginPath(); ctx.ellipse(0, 0, 12, 6, 0, 0, TAU); ctx.fill()
  // two long antennae from the FRONT (unmistakable head marker)
  ctx.strokeStyle = '#4a2214'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(10, -2); ctx.quadraticCurveTo(20, -10, 26, -14); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(10, 2); ctx.quadraticCurveTo(20, 10, 26, 14); ctx.stroke()
  // two claws sticking forward
  for (const s2 of [-1, 1]) { ctx.save(); ctx.translate(11, s2 * 4); ctx.rotate(s2 * (0.5 + claw))
    ctx.strokeStyle = '#5a2c1c'; ctx.lineWidth = 1.4
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(9, -1); ctx.stroke()
    ctx.fillStyle = '#7a3a26'
    ctx.beginPath(); ctx.moveTo(9, -3); ctx.lineTo(16, -1); ctx.lineTo(9, 1); ctx.closePath(); ctx.fill() // upper pincer
    ctx.beginPath(); ctx.moveTo(9, 1); ctx.lineTo(16, -1); ctx.lineTo(9, 3); ctx.closePath(); ctx.fill() // lower pincer (opens/closes with rotation)
    ctx.restore() }
  // eyes on stalks at head
  ctx.fillStyle = '#0e1c22'
  ctx.beginPath(); ctx.arc(10, -3, 1.2, 0, TAU); ctx.arc(10, 3, 1.2, 0, TAU); ctx.fill()
}
function drawZebra(ctx, t) {
  for (const [zx, zy, zs] of [[0, 0, 1], [8, 3, 0.8], [-6, 4, 0.7], [4, -5, 0.75], [-8, -3, 0.65]]) {
    ctx.save(); ctx.translate(zx, zy); ctx.scale(zs, zs)
    ctx.fillStyle = '#d9c9a0'; ctx.strokeStyle = '#6a5a3a'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(-6, 4); ctx.quadraticCurveTo(-2, -6, 6, -3); ctx.quadraticCurveTo(2, 3, -6, 4); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.strokeStyle = '#3a2c18'; ctx.lineWidth = 0.8
    ctx.beginPath(); ctx.moveTo(-4, 2); ctx.lineTo(3, -3); ctx.moveTo(-3, 3.4); ctx.lineTo(5, -1); ctx.stroke()
    ctx.restore()
  }
}
function drawLamprey(ctx, t, wag) {
  // sucker-mouth head at +x (matches every other creature's convention so
  // face-flipping keeps it swimming in its direction of travel — not backward)
  ctx.fillStyle = 'rgba(90,86,74,0.95)'
  ctx.beginPath()
  ctx.moveTo(70, 0)
  for (let i = 0; i <= 14; i++) { const q = i / 14, bx = 70 - q * 140, u = Math.sin(t * 5 + q * 6) * 8 * (0.4 + q * 0.6); ctx.lineTo(bx, u - (4 + 2 * Math.sin(Math.PI * q))) }
  for (let i = 14; i >= 0; i--) { const q = i / 14, bx = 70 - q * 140, u = Math.sin(t * 5 + q * 6) * 8 * (0.4 + q * 0.6); ctx.lineTo(bx, u + (4 + 2 * Math.sin(Math.PI * q))) }
  ctx.closePath(); ctx.fill()
  // round sucker mouth (now at head, on the +x side)
  const mu = Math.sin(t * 5) * 3.2
  ctx.fillStyle = '#3a3630'; ctx.beginPath(); ctx.arc(70, mu, 6, 0, TAU); ctx.fill()
  ctx.fillStyle = '#6b3a3a'; ctx.beginPath(); ctx.arc(70, mu, 3.4, 0, TAU); ctx.fill()
  ctx.fillStyle = '#7a1e1e'; ctx.beginPath(); ctx.arc(70, mu, 1.4, 0, TAU); ctx.fill() // teeth ring
  // gill pores behind the head
  ctx.fillStyle = '#3a3630'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(56 - i * 5, mu * 0.6 - 2, 1, 0, TAU); ctx.fill() }
  // eye
  ctx.fillStyle = '#0e1c22'; ctx.beginPath(); ctx.arc(62, mu - 3, 1.2, 0, TAU); ctx.fill()
}

// creature roster — the star of the scene ----------------------------------
const CREATURES = [
  { id: 'sturgeon', name: 'Lake Sturgeon', latin: 'Acipenser fulvescens', status: 'atrisk', r: 90,
    lines: ['A living fossil — over 100 years old and older', 'than the dinosaurs’ cousins. Needs clean gravel', 'to spawn; its slow return means the lake is healing.'],
    lane: 662, sp: 22, size: 1, kind: 'sturgeon' },
  { id: 'muskie', name: 'Muskellunge', latin: 'Esox masquinongy', status: 'native', r: 70,
    lines: ['The apex ambush predator, "the fish of 10,000', 'casts." A healthy muskie population sits on top', 'of a healthy, balanced food web.'],
    lane: 596, sp: 30, dirBase: -1, kind: 'muskie' },
  { id: 'trout', name: 'Lake Trout', latin: 'Salvelinus namaycush', status: 'native', r: 52,
    lines: ['Wants cold, oxygen-rich deep water. It is the', 'first to struggle when the lake warms or', 'oxygen runs low near the bottom.'],
    lane: 470, sp: 42, dirBase: -1, kind: 'trout' },
  { id: 'walleye', name: 'Walleye', latin: 'Sander vitreus', status: 'native', r: 44,
    lines: ['Hunts by low light with mirror-like eyes.', 'Sensitive to clarity — algae blooms and silt', 'crowd out the light it needs to feed.'],
    x: 520, y: 726, hover: true, kind: 'walleye' },
  { id: 'perch', name: 'Yellow Perch', latin: 'Perca flavescens', status: 'native', r: 40,
    lines: ['Schools through the shallows in tiger stripes —', 'the forage fish that feeds nearly everything', 'larger in the lake.'],
    lane: 540, sp: 66, school: 3, kind: 'perch' },
  { id: 'turtle', name: 'Painted Turtle', latin: 'Chrysemys picta', status: 'native', r: 40,
    lines: ['Basks to warm up, then hunts in the weeds.', 'A sign of a healthy shoreline wetland with', 'plenty of aquatic plants.'],
    lane: 232, sp: 34, kind: 'turtle' },
  { id: 'mussel', name: 'Freshwater Mussel', latin: 'Unionidae', status: 'atrisk', r: 44,
    lines: ['Filters dozens of litres of water a day. So', 'sensitive to pollution that biologists use', 'mussel beds as a living early-warning system.'],
    x: 430, kind: 'mussel', benthic: true },
  { id: 'mayfly', name: 'Mayfly Nymph', latin: 'Hexagenia', status: 'indicator', r: 34,
    lines: ['Burrows in clean sediment and breathes through', 'feathery gills. Its famous return to Lake Erie', 'proved decades of cleanup were finally working.'],
    x: 770, kind: 'mayfly', benthic: true },
  { id: 'crayfish', name: 'Crayfish', latin: 'Faxonius', status: 'native', r: 40,
    lines: ['Scavenges the lakebed and recycles nutrients.', 'One of the first to vanish when heavy metals', 'build up in the sediment.'],
    x: 995, kind: 'crayfish', benthic: true },
  { id: 'zebra', name: 'Zebra Mussel', latin: 'Dreissena polymorpha', status: 'invasive', r: 40,
    lines: ['Invasive. Clears the water by filtering — but', 'strips the food web and clogs water intakes.', 'A cautionary tale of a hitchhiker gone wild.'],
    x: 1320, y: 806, kind: 'zebra', benthic: true },
  { id: 'lamprey', name: 'Sea Lamprey', latin: 'Petromyzon marinus', status: 'invasive', r: 52,
    lines: ['Invasive jawless parasite that latches onto fish.', 'It nearly collapsed the trout fishery — now held', 'back by a binational control program.',
            'Source: Great Lakes Fishery Commission.'],
    lane: 792, sp: 26, dirBase: -1, kind: 'lamprey' },
  { id: 'whitefish', name: 'Lake Whitefish', latin: 'Coregonus clupeaformis', status: 'atrisk', r: 52,
    lines: ['A commercial cornerstone since the 1800s. Its',
            'young now starve because invasive mussels have',
            'stripped the plankton they eat — a cascade failure.',
            'Source: DFO Great Lakes assessments.'],
    lane: 720, sp: 34, dirBase: -1, kind: 'whitefish' },
  { id: 'brooktrout', name: 'Brook Trout', latin: 'Salvelinus fontinalis', status: 'indicator', r: 46,
    lines: ['Ontario\'s wild jewel. Needs cold, clean, oxygen-rich',
            'tributary streams — if brookies vanish from a creek,',
            'that watershed is warming or silting in.',
            'Source: Ontario Ministry of Natural Resources.'],
    lane: 396, sp: 46, kind: 'brooktrout' },
  { id: 'cisco', name: 'Cisco / "Ghost of the Lakes"', latin: 'Coregonus artedi', status: 'atrisk', r: 44,
    lines: ['Once the biomass king of the deep-lake food web.',
            '18 native cisco/chub forms have been extirpated',
            'from at least one Great Lake — a warning we heed.',
            'Source: Great Lakes Fishery Commission.'],
    lane: 604, sp: 30, dirBase: -1, kind: 'cisco' },
]

function creaturePos(c, t) {
  if (c.benthic) return { x: c.x, y: c.y != null ? c.y : bedY(c.x) - 6, face: 1, list: [{ x: c.x, y: c.y != null ? c.y : bedY(c.x) - 6 }] }
  if (c.hover) return { x: c.x + Math.sin(t * 0.4) * 30, y: c.y + Math.sin(t * 0.8) * 5, face: Math.cos(t * 0.4) > 0 ? 1 : -1 }
  const dir = c.dirBase || 1
  const span = VW + 360
  if (c.school) {
    const list = []
    for (let i = 0; i < c.school; i++) {
      const fx = (((t * c.sp * dir + i * 46 * dir) % span) + span) % span - 180
      list.push({ x: fx, y: c.lane + (i - 1) * 26 + Math.sin(fx * 0.012 + i) * 16, face: dir })
    }
    return { x: list[0].x, y: list[0].y, face: dir, list }
  }
  const fx = (((t * c.sp * dir) % span) + span) % span - 180
  return { x: fx, y: c.lane + Math.sin(fx * 0.008 + (c.id.length)) * 18, face: dir }
}
function bedY(x) {
  // matches the lakebed curve below
  if (x < 300) return 812 - (300 - x) * 0.02
  if (x < 1000) return 812 - Math.sin((x - 300) / 700 * Math.PI) * 20
  return 806 + (x - 1000) * 0.01
}
function drawCreature(ctx, c, t) {
  const wag = Math.sin(t * (c.benthic ? 2 : 6) + c.x * 0.01) * 6
  if (c.kind === 'sturgeon') drawSturgeon(ctx, t, wag)
  else if (c.kind === 'muskie') drawMuskie(ctx, t, wag)
  else if (c.kind === 'trout') drawFish2(ctx, 90, '#5e7484', '#aebfc9', wag, { spots: 'rgba(220,232,240,0.5)' })
  else if (c.kind === 'walleye') drawFish2(ctx, 62, '#8a8a52', '#d8d2a0', wag, { dorsal: '#5d6a46' })
  else if (c.kind === 'perch') drawFish2(ctx, 40, '#c2a83a', '#e8dca0', wag, { bars: 'rgba(60,50,20,0.6)', dorsal: '#8a6a2a' })
  else if (c.kind === 'whitefish') drawFish2(ctx, 78, '#8a94a0', '#e0e6ea', wag, { dorsal: '#5d6a72' })
  else if (c.kind === 'brooktrout') drawFish2(ctx, 62, '#4a6a4a', '#d8b26a', wag, { spots: 'rgba(210,88,60,0.72)' })
  else if (c.kind === 'cisco') drawFish2(ctx, 60, '#a8b6c0', '#e8ecf0', wag, { spots: 'rgba(255,255,255,0.3)' })
  else if (c.kind === 'turtle') drawTurtle2(ctx, t)
  else if (c.kind === 'mussel') drawMussel(ctx, t)
  else if (c.kind === 'mayfly') drawMayfly(ctx, t)
  else if (c.kind === 'crayfish') drawCrayfish(ctx, t)
  else if (c.kind === 'zebra') drawZebra(ctx, t)
  else if (c.kind === 'lamprey') drawLamprey(ctx, t, wag)
}

// cut-corner neon panel path
function cutRect(ctx, x, y, w, h, k) {
  ctx.beginPath()
  ctx.moveTo(x, y); ctx.lineTo(x + w - k, y); ctx.lineTo(x + w, y + k)
  ctx.lineTo(x + w, y + h); ctx.lineTo(x + k, y + h); ctx.lineTo(x, y + h - k)
  ctx.closePath()
}
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'

function speciesBubble(ctx, c, x, y, alpha) {
  const st = STATUS[c.status]
  ctx.save(); ctx.globalAlpha = alpha
  ctx.font = '700 20px "DM Sans", system-ui, sans-serif'
  let w = ctx.measureText(c.name).width
  ctx.font = 'italic 15px Georgia, serif'; w = Math.max(w, ctx.measureText(c.latin).width)
  ctx.font = `700 11px ${MONO}`; w = Math.max(w, ctx.measureText(`BIOSCAN // ${st.label}`).width + 10)
  ctx.font = '400 17px "DM Sans", system-ui, sans-serif'
  for (const l of c.lines) w = Math.max(w, ctx.measureText(l).width)
  w += 48
  const ch = 98 + c.lines.length * 25
  const cx = clamp(x + 26, 20, VW - w - 20), cy = clamp(y - ch - 30, 18, VH - ch - 18)
  // leader line from the target to the panel
  ctx.strokeStyle = `${st.c}aa`; ctx.lineWidth = 1.2
  const lx = clamp(x, cx + 22, cx + w - 22)
  ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(lx, cy + ch + 12); ctx.lineTo(lx, cy + ch); ctx.stroke()
  // panel
  ctx.fillStyle = 'rgba(5,4,20,0.92)'; ctx.strokeStyle = `${st.c}cc`; ctx.lineWidth = 1.4
  cutRect(ctx, cx, cy, w, ch, 16); ctx.fill(); ctx.stroke()
  ctx.fillStyle = st.c; ctx.fillRect(cx, cy, 4, ch - 16)
  // header strip
  ctx.fillStyle = `${st.c}22`; ctx.fillRect(cx + 4, cy, w - 20, 24)
  ctx.fillStyle = st.c; ctx.font = `700 11px ${MONO}`
  ctx.fillText(`BIOSCAN // ${st.label}`, cx + 22, cy + 16)
  ctx.fillStyle = '#f4f8ff'; ctx.font = '700 20px "DM Sans", system-ui, sans-serif'
  ctx.fillText(c.name, cx + 22, cy + 50)
  ctx.fillStyle = '#a6a9d8'; ctx.font = 'italic 15px Georgia, serif'
  ctx.fillText(c.latin, cx + 22, cy + 70)
  ctx.fillStyle = '#dfe6fb'; ctx.font = '400 17px "DM Sans", system-ui, sans-serif'
  c.lines.forEach((l, i) => ctx.fillText(l, cx + 22, cy + 100 + i * 25))
  ctx.restore()
}

export const underScene = {
  setup({ rnd }) {
    return {
      rov: { x: 800, y: 300, face: 1, prop: 0 },
      motes: makeParticles(90, () => ({ x: rnd() * VW, y: rnd() * VH, v: 3 + rnd() * 8, r: 0.8 + rnd() * 1.8, ph: rnd() * TAU, m: rnd() < 0.3 })),
      kelp: makeParticles(16, (i) => ({ x: 40 + i * 102 + rnd() * 40, h: 90 + rnd() * 150, ph: rnd() * TAU, hue: rnd() < 0.3 ? 'm' : rnd() < 0.5 ? 'g' : 'c' })),
      scanned: new Set(), scanFlash: 0, scanLast: '', sonar: 0,
      bubbles: makeParticles(14, () => ({ x: rnd() * VW, y: VH + rnd() * VH, v: 30 + rnd() * 40, r: 2 + rnd() * 4, wob: rnd() * TAU })),
      plume: makeParticles(16, () => ({ life: rnd() })),
      sel: null, selT: 0, hit: [],
    }
  },
  draw(ctx, t, dt, s, env) {
    const p = env.pointer
    const rov = s.rov
    s.hit = []

    ctx.fillStyle = vGrad(ctx, 0, 0, VH, [[0, '#0b3556'], [0.3, '#0a1d44'], [0.65, '#080e2c'], [1, '#04041a']])
    ctx.fillRect(0, 0, VW, VH)

    // surface: a neon ripple line + tinted god-rays
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = 'rgba(0,240,255,0.35)'; ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let x = -20; x <= VW + 20; x += 20) { const y = 26 + Math.sin(x * 0.012 + t * 1.4) * 6 + Math.sin(x * 0.031 - t) * 3; x < 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y) }
    ctx.stroke()
    for (let i = 0; i < 5; i++) {
      const bx = 160 + i * 330 + Math.sin(t * 0.3 + i * 2) * 40
      const col = i % 2 ? '255,62,205' : '0,240,255'
      const g = ctx.createLinearGradient(bx, 0, bx + 150, VH * 0.85); g.addColorStop(0, `rgba(${col},0.07)`); g.addColorStop(1, `rgba(${col},0)`)
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx, -10); ctx.lineTo(bx + 90, -10); ctx.lineTo(bx + 280, VH * 0.9); ctx.lineTo(bx + 70, VH * 0.9); ctx.closePath(); ctx.fill()
    }
    // bioluminescent plankton
    for (const m of s.motes) {
      m.y -= m.v * dt * 0.4; m.x += Math.sin(t * 0.6 + m.ph) * 6 * dt; if (m.y < -6) { m.y = VH + 6; m.x = Math.random() * VW }
      const a = 0.18 + 0.16 * Math.sin(t * 1.3 + m.ph)
      ctx.fillStyle = m.m ? `rgba(255,62,205,${a.toFixed(3)})` : `rgba(0,240,255,${a.toFixed(3)})`
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, TAU); ctx.fill()
    }
    ctx.restore()

    // lakebed with a neon survey grid
    ctx.fillStyle = vGrad(ctx, 0, 740, VH, [[0, '#0e1530'], [1, '#05061a']])
    ctx.beginPath(); ctx.moveTo(-40, VH); ctx.lineTo(-40, 812); ctx.bezierCurveTo(300, 784, 700, 822, 1000, 798); ctx.bezierCurveTo(1240, 780, 1460, 812, 1640, 796); ctx.lineTo(1640, VH); ctx.closePath(); ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = 'rgba(0,240,255,0.16)'; ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = -14; i <= 14; i++) { ctx.moveTo(VW / 2 + i * 60, 790); ctx.lineTo(VW / 2 + i * 190, VH) }
    const gOff = (t * 14) % 22
    for (let k = 0; k < 6; k++) { const y = 800 + Math.pow(k + gOff / 22, 1.6) * 9; ctx.moveTo(0, y); ctx.lineTo(VW, y) }
    ctx.stroke()
    ctx.restore()
    ctx.strokeStyle = 'rgba(255,62,205,0.45)'; ctx.lineWidth = 1.4
    ctx.beginPath(); ctx.moveTo(-40, 812); ctx.bezierCurveTo(300, 784, 700, 822, 1000, 798); ctx.bezierCurveTo(1240, 780, 1460, 812, 1640, 796); ctx.stroke()
    for (const [rx, ry, rw, rh] of [[160, 820, 44, 18], [560, 832, 30, 13], [1080, 816, 40, 16], [1320, 826, 60, 24]]) {
      ctx.fillStyle = '#121a36'; ctx.beginPath(); ctx.ellipse(rx, ry, rw, rh, 0, 0, TAU); ctx.fill()
      ctx.strokeStyle = 'rgba(0,240,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(rx, ry, rw, rh, 0, Math.PI * 1.05, Math.PI * 1.7); ctx.stroke()
    }
    // bioluminescent kelp with glowing tips
    ctx.lineCap = 'round'
    for (const k of s.kelp) {
      const sway = Math.sin(t * 1.1 + k.ph) * 16, bx = k.x, bh = k.h
      const col = k.hue === 'm' ? '255,62,205' : k.hue === 'g' ? '120,255,170' : '0,240,255'
      ctx.strokeStyle = `rgba(${col},0.22)`; ctx.lineWidth = 5
      ctx.beginPath(); ctx.moveTo(bx, 832); ctx.bezierCurveTo(bx - 8, 832 - bh * 0.4, bx + sway * 0.5, 832 - bh * 0.7, bx + sway, 832 - bh); ctx.stroke()
      ctx.strokeStyle = `rgba(${col},0.6)`; ctx.lineWidth = 1.4; ctx.stroke()
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      glow(ctx, bx + sway, 832 - bh, 9 + 3 * Math.sin(t * 2 + k.ph), `rgba(${col},0.6)`, `rgba(${col},0)`)
      ctx.restore()
    }

    // ═══ AWARENESS LAYER — the real threats to the Great Lakes, each with
    //     its authoritative Canadian source. These are clickable story
    //     touch-points that turn the scene into a public-education tool.

    // Outfall + chloride plume (road-salt runoff from streets, storm drains)
    ctx.fillStyle = '#1a2040'; ctx.beginPath(); ctx.roundRect(-20, 548, 100, 38, 6); ctx.fill()
    ctx.strokeStyle = 'rgba(255,193,94,0.6)'; ctx.lineWidth = 1.2; ctx.stroke()
    ctx.fillStyle = '#1c2429'; ctx.beginPath(); ctx.ellipse(80, 567, 4.4, 13, 0, 0, TAU); ctx.fill()
    for (const pp of s.plume) { pp.life += dt * 0.16; if (pp.life > 1) pp.life -= 1; const q = pp.life
      ctx.fillStyle = `rgba(190,230,255,${(0.14 * (1 - q)).toFixed(3)})`; ctx.beginPath(); ctx.arc(84 + q * 240 + Math.sin(q * 9) * 14, 567 + q * 130 + Math.sin(q * 13) * 10, 4 + q * 15, 0, TAU); ctx.fill() }
    s.hit.push({ x: 40, y: 567, r: 60, story: { name: 'Road-Salt Chloride Runoff',
      latin: 'a rising, permanent threat',
      status: 'invasive',
      lines: [
        'Every winter, salted roads wash chloride into',
        'the lake through storm drains. Chloride levels',
        'have been rising for over a century and now',
        'stress fish, insects and drinking-water intakes.',
        'Source: USGS Upper Midwest Water Science Center;',
        'Canada-Ontario Agreement on GL Water Quality.'
      ] } })

    // Toxic algae bloom drifting near the surface (phosphorus + warming)
    const bloomX = 780 + Math.sin(t * 0.05) * 90
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 24; i++) {
      const bx = bloomX + Math.cos(i * 1.31 + t * 0.2) * (30 + (i % 5) * 22)
      const by = 96 + Math.sin(i * 0.7 + t * 0.15) * 18
      const br = 26 + (i % 4) * 10
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br)
      g.addColorStop(0, 'rgba(150,255,80,0.16)')
      g.addColorStop(1, 'rgba(150,255,80,0)')
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU); ctx.fill()
    }
    ctx.restore()
    s.hit.push({ x: bloomX, y: 96, r: 80, story: { name: 'Harmful Algae Bloom',
      latin: 'cyanobacteria · Microcystis',
      status: 'invasive',
      lines: [
        'Phosphorus from farm & city runoff, plus warmer',
        'water, feed cyanobacteria blooms. They release',
        'toxins (microcystin) that can shut drinking-water',
        'plants — as Toledo learned in 2014.',
        'Blooms now recur in Erie, Huron, Ontario and are',
        'beginning to appear in Lake Superior.',
        'Source: Canada Water Agency — Preventing Toxic',
        'and Nuisance Algae (canada.ca).'
      ] } })

    // Plastic pollution — micro-plastic drifting particles + a floating bottle
    for (let i = 0; i < 14; i++) {
      const mx = ((i * 137 + t * 20) % (VW + 40)) - 20
      const my = 220 + ((i * 53) % 380) + Math.sin(t * 0.4 + i) * 8
      ctx.fillStyle = `rgba(230,230,240,${(0.28 - (i % 4) * 0.05).toFixed(3)})`
      ctx.fillRect(mx, my, 3 + (i % 3), 1.4)
    }
    const bottleX = 1180 + Math.sin(t * 0.24) * 40, bottleY = 78 + Math.sin(t * 0.9) * 3
    ctx.save(); ctx.translate(bottleX, bottleY); ctx.rotate(Math.sin(t * 0.5) * 0.4)
    ctx.fillStyle = 'rgba(210,230,238,0.65)'; ctx.beginPath(); ctx.roundRect(-14, -5, 28, 10, 3); ctx.fill()
    ctx.fillStyle = 'rgba(60,100,80,0.75)'; ctx.fillRect(14, -3, 4, 6) // green cap
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-10, -3); ctx.lineTo(10, -3); ctx.stroke()
    ctx.restore()
    s.hit.push({ x: bottleX, y: bottleY, r: 40, story: { name: 'Plastic Pollution',
      latin: 'up to 22 million lb / year',
      status: 'invasive',
      lines: [
        'An estimated 10,000+ tonnes of plastic enter the',
        'Great Lakes every year — bottles, packaging,',
        'clothing fibres and tire dust. It breaks into',
        'microplastic that fish and mussels eat, and moves',
        'up the food web to us.',
        'The 2021 Canada-Ontario Agreement names plastic',
        'as a listed Great Lakes priority.',
        'Source: Environment & Climate Change Canada;',
        'Ontario.ca — Protecting the Great Lakes.'
      ] } })

    // Warming water — a thermocline haze band that visibly wobbles
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    const thermY = 340
    for (let i = 0; i < 6; i++) {
      const wob = Math.sin(t * 0.6 + i) * 8
      ctx.fillStyle = `rgba(200,150,100,${(0.05 - i * 0.006).toFixed(3)})`
      ctx.fillRect(0, thermY + i * 6 + wob, VW, 5)
    }
    ctx.restore()
    s.hit.push({ x: 300, y: thermY, r: 40, story: { name: 'Warming Water · Thermocline',
      latin: 'summer stratification',
      status: 'atrisk',
      lines: [
        'Warmer summers stretch the "thermocline" — the',
        'layer separating warm surface water from cold',
        'oxygen-rich deep water. Cold-water species like',
        'lake trout and cisco get squeezed into a thinner',
        'and thinner strip of habitat each decade.',
        'Source: Environment & Climate Change Canada —',
        'State of the Great Lakes reporting.'
      ] } })

    // Agricultural / phosphorus runoff — a farm-brown plume from the right
    ctx.save()
    const rg = ctx.createLinearGradient(VW, 480, VW - 380, 720)
    rg.addColorStop(0, 'rgba(140,110,60,0.22)')
    rg.addColorStop(1, 'rgba(140,110,60,0)')
    ctx.fillStyle = rg
    ctx.beginPath(); ctx.moveTo(VW, 480); ctx.lineTo(VW, 780); ctx.lineTo(VW - 380, 780); ctx.quadraticCurveTo(VW - 250, 620, VW, 480); ctx.closePath(); ctx.fill()
    ctx.restore()
    s.hit.push({ x: VW - 120, y: 620, r: 90, story: { name: 'Phosphorus Runoff',
      latin: 'the algae-bloom fuel',
      status: 'atrisk',
      lines: [
        'Phosphorus from farm fertilizer, manure and city',
        'wastewater runs off into the lake and feeds the',
        'algae blooms above. Canada & the US committed',
        'under the GL Water Quality Agreement to a 40%',
        'reduction in Lake Erie phosphorus loading.',
        'Source: Canada-Ontario Agreement on Great Lakes',
        'Water Quality and Ecosystem Health, 2021.'
      ] } })

    // Ballast-water invader pathway — a ghost ship silhouette on the surface
    const shipX = ((t * 20) % (VW + 400)) - 200
    ctx.save(); ctx.globalAlpha = 0.35
    ctx.fillStyle = '#0e1c22'
    ctx.beginPath(); ctx.moveTo(shipX - 60, 46); ctx.lineTo(shipX + 60, 46); ctx.lineTo(shipX + 50, 58); ctx.lineTo(shipX - 50, 58); ctx.closePath(); ctx.fill()
    ctx.fillRect(shipX - 20, 32, 30, 14)
    ctx.restore()
    s.hit.push({ x: shipX, y: 52, r: 70, story: { name: 'Ballast-Water Pathway',
      latin: 'how the zebra mussel arrived',
      status: 'invasive',
      lines: [
        'Ocean ships take on water in one port and dump',
        'it in another — carrying live species with it.',
        'Zebra & quagga mussels, round goby and the sea',
        'lamprey all reached the Great Lakes this way.',
        'Since 2006 all ocean-going vessels entering the',
        'St. Lawrence must exchange or treat ballast.',
        'Source: Transport Canada; Great Lakes Fishery',
        'Commission — Sea Lamprey Control Program.'
      ] } })

    // sensor station
    // (a solid instrument pod on legs, with its data cable to the surface)
    ctx.strokeStyle = 'rgba(0,240,255,0.25)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(1180, 738); ctx.quadraticCurveTo(1200, 500, 1170, 40); ctx.stroke()
    ctx.strokeStyle = '#3a4a6a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(1162, 790); ctx.lineTo(1152, 804); ctx.moveTo(1198, 790); ctx.lineTo(1208, 804); ctx.stroke()
    const pod = ctx.createLinearGradient(1156, 0, 1204, 0); pod.addColorStop(0, '#1d2a4e'); pod.addColorStop(1, '#0f1630')
    ctx.fillStyle = pod; ctx.beginPath(); ctx.roundRect(1156, 750, 48, 42, 10); ctx.fill()
    ctx.strokeStyle = 'rgba(0,240,255,0.55)'; ctx.lineWidth = 1.4; ctx.stroke()
    ctx.fillStyle = 'rgba(0,240,255,0.12)'; ctx.beginPath(); ctx.roundRect(1164, 762, 32, 10, 4); ctx.fill()
    ctx.fillStyle = '#9aa5ad'; ctx.fillRect(1178.8, 738, 2.4, 12)
    const blink = (t % 1.8) < 0.24; ctx.fillStyle = blink ? '#7df5df' : '#256156'; ctx.beginPath(); ctx.arc(1180, 746, 3.4, 0, TAU); ctx.fill()
    if (blink) glow(ctx, 1180, 746, 16, 'rgba(125,245,223,0.5)', 'rgba(125,245,223,0)')
    const ping = (t % 3.2) / 3.2; ctx.strokeStyle = `rgba(125,245,223,${(0.3 * (1 - ping)).toFixed(3)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(1180, 760, 12 + ping * 110, 0, TAU); ctx.stroke()
    s.hit.push({ x: 1180, y: 760, r: 46, story: { name: 'Continuous Logger', latin: 'the reason we monitor', status: 'indicator', lines: ['Anchored to the bed, it records temperature,', 'conductivity and dissolved oxygen every 15', 'minutes — open data anyone can read.'] } })

    // ── creatures (record hit boxes; draw dim, brightened by ROV light) ──
    for (const c of CREATURES) {
      const pos = creaturePos(c, t)
      const inst = pos.list || [pos]
      for (const q of inst) {
        s.hit.push({ x: q.x, y: q.y, r: c.r, creature: c })
        ctx.save(); ctx.translate(q.x, q.y); ctx.scale((q.face || 1), 1)
        const near = Math.hypot(q.x - rov.x, q.y - rov.y) < 200
        ctx.globalAlpha = near || s.sel === c ? 1 : 0.5
        drawCreature(ctx, c, t)
        ctx.restore()
      }
    }

    // ── ROV pilot + headlight ──
    const target = p.inside ? { x: clamp(p.x, 40, VW - 40), y: clamp(p.y, 90, VH - 70) } : { x: 800 + Math.sin(t * 0.28) * 460, y: 380 + Math.sin(t * 0.42) * 150 }
    const vx = target.x - rov.x, vy = target.y - rov.y
    rov.x += vx * Math.min(1, dt * 2.6); rov.y += vy * Math.min(1, dt * 2.6)
    rov.face = rov.x < target.x - 6 ? 1 : (rov.x > target.x + 6 ? -1 : rov.face)
    rov.prop += dt * (6 + Math.min(30, Math.hypot(vx, vy) * 0.4))

    ctx.save()
    ctx.fillStyle = 'rgba(3,3,18,0.5)'; ctx.fillRect(-200, -200, VW + 400, VH + 400)
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, rov.x, rov.y, 150, 'rgba(0,240,255,0.12)', 'rgba(0,240,255,0)')
    ctx.save(); ctx.translate(rov.x, rov.y); ctx.scale(rov.face, 1)
    const cg = ctx.createLinearGradient(0, 0, 360, 0); cg.addColorStop(0, 'rgba(0,240,255,0.30)'); cg.addColorStop(0.5, 'rgba(0,200,255,0.10)'); cg.addColorStop(1, 'rgba(0,200,255,0)')
    ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(74, -6); ctx.lineTo(380, -150); ctx.lineTo(380, 150); ctx.lineTo(74, 6); ctx.closePath(); ctx.fill()
    // scan wavefronts travelling down the cone
    ctx.strokeStyle = 'rgba(0,240,255,0.22)'; ctx.lineWidth = 1.2
    for (let k = 0; k < 4; k++) {
      const d = 90 + ((t * 120 + k * 75) % 290), half = 6 + (d - 74) * 0.47
      ctx.globalAlpha = 1 - d / 360
      ctx.beginPath(); ctx.arc(0, 0, d, -Math.atan2(half, d), Math.atan2(half, d)); ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'rgba(0,240,255,0.45)'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(74, -6); ctx.lineTo(380, -150); ctx.moveTo(74, 6); ctx.lineTo(380, 150); ctx.stroke()
    ctx.restore()
    // sonar ping ring from the sub
    s.sonar = (s.sonar + dt / 2.6) % 1
    const sr = 30 + s.sonar * 420
    ctx.strokeStyle = `rgba(255,62,205,${(0.4 * (1 - s.sonar)).toFixed(3)})`; ctx.lineWidth = 1.6
    ctx.beginPath(); ctx.arc(rov.x, rov.y, sr, 0, TAU); ctx.stroke()
    ctx.restore()

    // creatures caught in the light: re-drawn lit, haloed and named
    for (const h of s.hit) {
      if (!h.creature) continue
      const dxr = h.x - rov.x
      const inCone = (rov.face > 0 ? dxr > -30 : dxr < 30) && Math.abs(h.y - rov.y) < 210 && Math.abs(dxr) < 360
      const dSon = Math.abs(Math.hypot(h.x - rov.x, h.y - rov.y) - sr)
      if (inCone || Math.hypot(h.x - rov.x, h.y - rov.y) < 150) {
        const c = h.creature, pos = creaturePos(c, t), st = STATUS[c.status]
        if (!s.scanned.has(c.id)) { s.scanned.add(c.id); s.scanFlash = 1; s.scanLast = c.name; s.lock = { id: c.id, t: 0 } }
        for (const q of (pos.list || [pos])) { ctx.save(); ctx.translate(q.x, q.y); ctx.scale((q.face || 1), 1); drawCreature(ctx, c, t); ctx.restore() }
        const br = Math.min(70, h.r * 0.75)
        // soft bioluminescent halo around the lit creature
        ctx.save(); ctx.globalCompositeOperation = 'lighter'
        glow(ctx, h.x, h.y, br * 1.25, `${st.c}33`, `${st.c}00`)
        ctx.restore()
        ctx.strokeStyle = `${st.c}99`; ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.arc(h.x, h.y, br, 0, TAU); ctx.stroke()
        // first sighting: a ripple spreads out + "NEW SPECIES"
        if (s.lock && s.lock.id === c.id && s.lock.t < 1.4) {
          const q = Math.min(1, s.lock.t / 1.2)
          ctx.globalAlpha = 1 - Math.max(0, (s.lock.t - 0.9) / 0.5)
          ctx.strokeStyle = st.c; ctx.lineWidth = 2
          for (const k of [0, 0.25]) { const r = br + Math.max(0, q - k) * 80; ctx.globalAlpha *= 0.9; ctx.beginPath(); ctx.arc(h.x, h.y, r, 0, TAU); ctx.stroke() }
          ctx.globalAlpha = 1 - Math.max(0, (s.lock.t - 0.9) / 0.5)
          ctx.font = `700 11px ${MONO}`; ctx.fillStyle = st.c; ctx.textAlign = 'center'
          ctx.fillText('NEW SPECIES', h.x, h.y + br + 20); ctx.textAlign = 'left'
          ctx.globalAlpha = 1
        }
        // cyber name tag
        ctx.font = `700 12px ${MONO}`
        const label = c.name.toUpperCase(), tw = ctx.measureText(label).width + 18
        const tx = h.x - tw / 2, ty = h.y - br - 26
        ctx.fillStyle = 'rgba(5,4,20,0.85)'; ctx.strokeStyle = `${st.c}aa`; ctx.lineWidth = 1
        cutRect(ctx, tx, ty, tw, 18, 6); ctx.fill(); ctx.stroke()
        ctx.fillStyle = st.c; ctx.fillRect(tx, ty, 3, 18)
        ctx.fillText(label, tx + 10, ty + 13)
      } else if (dSon < 14) {
        // sonar return blip
        ctx.save(); ctx.globalCompositeOperation = 'lighter'
        glow(ctx, h.x, h.y, 16, 'rgba(255,62,205,0.5)', 'rgba(255,62,205,0)')
        ctx.restore()
      }
    }

    // ── ROV: a sleek graphite research sub with neon trim, a glowing canopy,
    //    stabiliser fins and a vectored thruster ──
    ctx.save(); ctx.translate(rov.x, rov.y); ctx.scale(rov.face * 1.4, 1.4); ctx.rotate(Math.sin(t * 1.5) * 0.02 + clamp(vy * 0.002, -0.12, 0.12) * rov.face)
    // thruster wash
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    const tw2 = 30 + Math.min(40, Math.hypot(vx, vy) * 0.3)
    const tg = ctx.createLinearGradient(-50, 0, -50 - tw2 * 2, 0); tg.addColorStop(0, 'rgba(255,62,205,0.55)'); tg.addColorStop(1, 'rgba(255,62,205,0)')
    ctx.fillStyle = tg; ctx.beginPath(); ctx.moveTo(-50, -6); ctx.lineTo(-50 - tw2 * 2, -2); ctx.lineTo(-50 - tw2 * 2, 2); ctx.lineTo(-50, 6); ctx.closePath(); ctx.fill()
    glow(ctx, -52, 0, 14, 'rgba(255,62,205,0.7)', 'rgba(255,62,205,0)')
    ctx.restore()
    // fins
    ctx.fillStyle = '#1b2140'; ctx.strokeStyle = 'rgba(255,62,205,0.85)'; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.moveTo(-30, -9); ctx.lineTo(-50, -22); ctx.lineTo(-44, -8); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(-30, 9); ctx.lineTo(-50, 22); ctx.lineTo(-44, 8); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(4, 12); ctx.lineTo(-8, 22); ctx.lineTo(18, 22); ctx.lineTo(22, 12); ctx.closePath(); ctx.fill(); ctx.stroke()
    // hull: faceted wedge
    const hg = ctx.createLinearGradient(0, -16, 0, 16)
    hg.addColorStop(0, '#3a4470'); hg.addColorStop(0.45, '#1c2246'); hg.addColorStop(1, '#0b0e24')
    ctx.fillStyle = hg; ctx.strokeStyle = 'rgba(0,240,255,0.9)'; ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(-48, -4); ctx.lineTo(-38, -14); ctx.lineTo(18, -16); ctx.lineTo(44, -7); ctx.lineTo(54, 0)
    ctx.lineTo(44, 8); ctx.lineTo(18, 14); ctx.lineTo(-38, 12); ctx.lineTo(-48, 4)
    ctx.closePath(); ctx.fill(); ctx.stroke()
    // neon trim line
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = 'rgba(0,240,255,0.85)'; ctx.lineWidth = 1.6
    ctx.beginPath(); ctx.moveTo(-40, 4); ctx.lineTo(40, 3); ctx.stroke()
    ctx.strokeStyle = 'rgba(255,62,205,0.75)'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(-36, -9); ctx.lineTo(-6, -10); ctx.stroke()
    ctx.restore()
    // canopy (glowing visor)
    const vg2 = ctx.createLinearGradient(14, -14, 44, -2)
    vg2.addColorStop(0, 'rgba(0,240,255,0.95)'); vg2.addColorStop(1, 'rgba(120,80,255,0.7)')
    ctx.fillStyle = vg2
    ctx.beginPath(); ctx.moveTo(14, -15); ctx.lineTo(36, -9); ctx.lineTo(46, -2); ctx.lineTo(20, -3); ctx.closePath(); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.moveTo(18, -13); ctx.lineTo(30, -10); ctx.lineTo(22, -9); ctx.closePath(); ctx.fill()
    // running lights + nose emitter
    const blinkR = (t % 1.2) < 0.15
    ctx.fillStyle = blinkR ? '#ff3ecd' : '#5a1a4a'; ctx.fillRect(-34, -16, 4, 3)
    ctx.fillStyle = '#eaffff'; ctx.beginPath(); ctx.arc(53, 0, 2.6, 0, TAU); ctx.fill()
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(ctx, 54, 0, 14, 'rgba(0,240,255,0.8)', 'rgba(0,240,255,0)'); ctx.restore()
    // panel lines + id
    ctx.strokeStyle = 'rgba(0,240,255,0.25)'; ctx.lineWidth = 0.8
    ctx.beginPath(); ctx.moveTo(-20, -14); ctx.lineTo(-22, 12); ctx.moveTo(2, -15); ctx.lineTo(0, 14); ctx.stroke()
    ctx.restore()
    if (Math.random() < dt * 8) s.bubbles.push({ x: rov.x - 30 * rov.face, y: rov.y + 4, v: 40, r: 1.4 + Math.random() * 2, wob: Math.random() * TAU })
    if (s.bubbles.length > 50) s.bubbles.splice(0, s.bubbles.length - 50)
    for (const b of s.bubbles) { b.y -= b.v * dt; b.x += Math.sin(t * 2 + b.wob) * 8 * dt; if (b.y < 24) { b.y = VH + 10; b.x = Math.random() * VW }
      ctx.strokeStyle = 'rgba(140,240,255,0.4)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke() }

    // glowing markers on the threat & sensor story points (clickable)
    for (const h of s.hit) {
      if (!h.story) continue
      const col = STATUS[h.story.status].c, pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + h.x)
      // a soft glowing orb with a slow ripple
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      glow(ctx, h.x, h.y, 16, `${col}66`, `${col}00`)
      ctx.restore()
      ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.2
      ctx.globalAlpha = 0.5 + pulse * 0.4; ctx.beginPath(); ctx.arc(h.x, h.y, 7, 0, TAU); ctx.stroke()
      ctx.globalAlpha = 0.35 * (1 - pulse); ctx.beginPath(); ctx.arc(h.x, h.y, 7 + pulse * 12, 0, TAU); ctx.stroke()
      ctx.restore()
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(h.x, h.y, 2, 0, TAU); ctx.fill()
    }

    // HUD: what this dive has actually scanned (counts only real roster items)
    {
      const total = CREATURES.length, got = s.scanned.size
      s.scanFlash = Math.max(0, s.scanFlash - dt * 0.8)
      if (s.lock) s.lock.t += dt
      const hx = VW - 470, hy = 96, hw = 300, hh = 78
      ctx.fillStyle = 'rgba(5,4,20,0.72)'; ctx.strokeStyle = 'rgba(0,240,255,0.5)'; ctx.lineWidth = 1
      cutRect(ctx, hx, hy, hw, hh, 12); ctx.fill(); ctx.stroke()
      ctx.fillStyle = '#ff3ecd'; ctx.fillRect(hx, hy, 3, hh - 12)
      ctx.font = `700 11px ${MONO}`; ctx.fillStyle = '#ff3ecd'
      ctx.fillText('SUB-01 // BIOSCAN', hx + 16, hy + 20)
      ctx.fillStyle = '#7b86b8'; ctx.fillText(`${String(got).padStart(2, '0')} / ${total} SPECIES`, hx + hw - 128, hy + 20)
      for (let i = 0; i < total; i++) {
        ctx.fillStyle = i < got ? '#00f0ff' : 'rgba(0,240,255,0.14)'
        ctx.fillRect(hx + 16 + i * ((hw - 32) / total), hy + 32, (hw - 32) / total - 3, 6)
      }
      ctx.font = `600 12px ${MONO}`
      ctx.fillStyle = s.scanFlash > 0 ? `rgba(0,240,255,${(0.5 + s.scanFlash * 0.5).toFixed(3)})` : '#a6b2dc'
      const msg = got === 0 ? 'STEER INTO THE DARK TO SCAN' : got === total ? 'CATALOGUE COMPLETE' : `NEW: ${s.scanLast.toUpperCase()}`
      ctx.fillText(msg.slice(0, 34), hx + 16, hy + 62)
    }

    // ── click handling: pick the nearest hit under the cursor ──
    if (p.click) {
      const cl = p.click; p.click = null
      let best = null, bd = 1e9
      for (const h of s.hit) { const d = Math.hypot(cl.x - h.x, cl.y - h.y); if (d < h.r && d < bd) { best = h; bd = d } }
      const key = best && (best.creature || best.story)
      s.sel = key && s.sel !== key ? key : null
      s.selT = 0
    }

    // ── info bubble ──
    if (s.sel) {
      s.selT = Math.min(1, s.selT + dt * 4)
      // find its live position
      let hx = VW / 2, hy = VH / 2
      for (const h of s.hit) { if (h.creature === s.sel || h.story === s.sel) { hx = h.x; hy = h.y; break } }
      speciesBubble(ctx, s.sel, hx, hy, s.selT)
    }

    const vg = ctx.createRadialGradient(VW / 2, VH * 0.4, VH * 0.42, VW / 2, VH * 0.45, VH)
    vg.addColorStop(0, 'rgba(2,2,14,0)'); vg.addColorStop(1, 'rgba(2,2,14,0.6)')
    ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH)
    // CRT scanlines (pattern built once)
    if (!s.scanPat) {
      const c = document.createElement('canvas'); c.width = 4; c.height = 4
      const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, 0, 4, 1)
      s.scanPat = ctx.createPattern(c, 'repeat')
    }
    ctx.fillStyle = s.scanPat; ctx.fillRect(0, 0, VW, VH)
  },
}
