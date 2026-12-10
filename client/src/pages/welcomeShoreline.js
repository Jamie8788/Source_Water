/**
 * welcomeShoreline — the shoreline scene as a clean, editorial illustration.
 *
 * A calm Great Lakes shoreline drawn in a modern flat style (solid shapes,
 * soft gradients, no outlines) where every figure is visibly performing a
 * real water-monitoring method: a Secchi disk off the dock, a kick-net in
 * the creek, turbidity, dissolved oxygen, conductivity, eDNA, a research
 * sonde, a mapping drone, a training station for new volunteers and more.
 *
 * A light field-guide layer marks each activity: a glowing numbered pin, a detail card on hover / tap, an auto tour when idle and an
 * "explored" counter (same field-protocol text as the earlier scene).
 *
 * Static layers are baked once; each frame draws one image plus the people,
 * water motion and HUD.
 */
import { VW, VH, clamp, lerp } from './welcomeEngine'

const TAU = Math.PI * 2
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const CY = '0,240,255', MG = '255,62,205'
const FUT = '"Orbitron", "DM Sans", system-ui, sans-serif'

// "Enter the platform": an uplink pulse from the data station to the buoy.
let trailT = -1
export function fireLightTrail() { trailT = 0 }

// ── layout ────────────────────────────────────────────────────────────────
const HZ = 300                                                    // horizon
const SUN = { x: 1010, y: 192, r: 46 }                            // sun (clear of the info panel)
const shoreY = (x) => 600 - x * 0.035 + 10 * Math.sin(x * 0.005)  // waterline
const sc = (y) => clamp(0.42 + (y - 430) * 0.0021, 0.36, 1.3)      // depth scale
const CREEK = [[1600, 905], [1530, 820], [1470, 735], [1440, 650], [1415, 560]]
const DOCK = { nl: [1050, 580], nr: [1165, 580], fl: [902, 470], fr: [952, 470] }
const dockPt = (q, side = 0.5) => [lerp(lerp(DOCK.nl[0], DOCK.nr[0], side), lerp(DOCK.fl[0], DOCK.fr[0], side), q), lerp(580, 470, q)]

// ── palette ───────────────────────────────────────────────────────────────
const C = {
  skyTop: '#a9d3e6', skyBot: '#f7e7cf', sun: '#fff3d6',
  hillFar: '#a4c3cc', hillMid: '#7fa7a6', forest: '#3f6f62', forestDark: '#2f5a50',
  waterFar: '#79acc0', waterMid: '#3f8aa8', waterNear: '#3a93ad', shallow: '#6cc2c0',
  sand: '#ead8b2', sandShade: '#dcc495', wetSand: '#cdb68a',
  grass: '#86ad6c', grassDark: '#6a9658', dune: '#4f7f4c',
  wood: '#a77d55', woodDark: '#7c5a3c',
}
const SKIN = ['#8d5b3c', '#c98f66', '#e6b993', '#6a4128', '#f1caa6', '#a8704a']
const HAIR = ['#1f1612', '#3f281a', '#6c4a2b', '#c9c2b6', '#2b1d15', '#8f5d30']

// ── touch points (real monitoring methods) ────────────────────────────────
const KIND = { m: 'FIELD METHOD', w: 'WILDLIFE INDICATOR', c: 'COMMUNITY' }
const WILD = new Set([14, 19, 20, 21, 24]), COMM = new Set([13, 18, 22])
const TP = [
  { n: 1, title: 'WATER CLARITY · SECCHI DISK', lines: ['What: how far light reaches into the water.', 'How: lower the black-&-white disk on a marked line', 'until it disappears — read the depth off the line.', 'Why: falling clarity signals an algae bloom or storm', 'runoff. No training needed but a steady hand.'] },
  { n: 2, title: 'DISSOLVED OXYGEN', lines: ['What: the oxygen fish and insects breathe.', 'How: snap a sealed glass ampoule under water and', 'match its colour against the reference chart.', 'Why: low oxygen warns of pollution, warm water or', 'rotting algae. (Adults handle the glass.)'] },
  { n: 3, title: 'CONDUCTIVITY', lines: ['What: dissolved salts/minerals in the water.', 'How: dip the calibrated sensor, read the meter.', 'Why: a spike flags road-salt or chloride runoff —', 'one of the biggest threats to urban creeks.'] },
  { n: 4, title: 'TURBIDITY TUBE', lines: ['What: how muddy/cloudy the water is.', 'How: fill the clear tube and sight straight down', 'until the pattern at the bottom fades from view.', 'Why: sediment smothers fish eggs and weed beds.'] },
  { n: 5, title: 'BENTHIC KICK-NET', lines: ['What: the streambed insect community.', 'How: disturb the bottom and catch what drifts', 'into the net; sort and count the critters.', 'Why: mayflies & stoneflies = clean water; only', 'worms & leeches = trouble. A living test kit.'] },
  { n: 6, title: 'MONITORING BUOY', lines: ['A moored sensor station logging 24/7.', 'It records temperature, pH and dissolved oxygen', 'around the clock, so the lake can be followed', 'between volunteer site visits.'] },
  { n: 7, title: 'RESEARCH SONDE', lines: ['A multi-sensor instrument on a cable.', 'The crew lowers it from surface to bottom,', 'profiling temperature, oxygen and clarity at', 'every depth — the lake in cross-section.'] },
  { n: 8, title: 'SHORE DATA STATION', lines: ['Where the day\'s readings get logged.', 'Every value uploads to the open SOURCE Water', 'network — public site, public numbers, so a', 'community can hold decisions to account.'] },
  { n: 9, title: 'DOCK GRAB SAMPLE', lines: ['Sampling open water without a boat.', 'A weighted bucket is cast from the dock past', 'wading depth, then hauled up to fill bottles.', 'Rinse three times before you keep the sample.'] },
  { n: 10, title: 'AERIAL DRONE SURVEY', lines: ['The big-picture view of the shoreline.', 'A mapping drone flies transects to spot algae', 'blooms, erosion and outfalls from above —', 'aerial imagery ground-truthed by the field crew.'] },
  { n: 11, title: 'SHORELINE TRANSECT', lines: ['How you make results comparable over years.', 'A measuring tape fixes the exact sample points', 'so every visit repeats the same spots.', 'Consistency is what turns data into a trend.'] },
  { n: 12, title: 'eDNA / BACTERIA SAMPLE', lines: ['Detecting life you can\'t see.', 'Water is sealed in a sterile bag and lab-tested', 'for E. coli (is it safe to swim?) or the DNA', 'traces of fish and invasive species.'] },
  { n: 13, title: 'VOLUNTEER TRAINING', lines: ['This is how everyone here started.', 'An experienced ranger walks newcomers through', 'each test hands-on. No science degree required —', 'a half-day of training and you\'re monitoring.'] },
  { n: 14, title: 'COMMON LOON', lines: ['Gavia immer — a clean-water indicator.', 'Loons need clear water to hunt fish by sight and', 'quiet, undeveloped shores to nest. Where they', 'thrive, the lake is doing well.'] },
  { n: 15, title: 'ANGLER CATCH LOG', lines: ['Citizen science while out fishing.', 'Anglers record species, size and location.', 'Catch logs track fish populations and flag', 'contaminant advisories across the lakes.'] },
  { n: 16, title: 'WILDLIFE PHOTO LOG', lines: ['A camera is a monitoring tool too.', 'Dated, geotagged photos of shoreline, ice,', 'blooms and wildlife build a visual record', 'that catches slow changes numbers miss.'] },
  { n: 17, title: 'SHORELINE BIRD COUNT', lines: ['Birds read the whole food web.', 'A simple count of loons, gulls, herons and', 'ducks over time reveals whether the fish and', 'insects they eat are still there.'] },
  { n: 18, title: 'COMMUNITY KNOWLEDGE', lines: ['The longest dataset on this lake.', 'Elders hold decades of first-hand memory —', 'when the ice came, where the fish spawned.', 'Two-eyed seeing pairs it with the instruments.'] },
  { n: 19, title: 'AQUATIC PLANTS', lines: ['Weed beds are a living gauge.', 'Healthy native plants shelter fish fry and', 'oxygenate the water; a sudden algae takeover', 'or bare bottom both signal a problem.'] },
  { n: 20, title: 'CANADA GEESE', lines: ['Branta canadensis — abundant, and telling.', 'Big resident flocks can spike bacteria and', 'nutrients at popular beaches, so counts feed', 'straight into water-safety decisions.'] },
  { n: 21, title: 'PAINTED TURTLE', lines: ['Chrysemys picta, basking on a log.', 'Turtles need clean water, basking logs and', 'insect prey. They\'re slow to recover, so their', 'presence signals a shoreline left intact.'] },
  { n: 22, title: 'SHORELINE CLEANUP', lines: ['Litter is picked up and logged by type.', 'Tallies of plastics, cigarette filters and foam', 'feed national shoreline-litter datasets and', 'show where the trash is coming from.'] },
  { n: 23, title: 'SAMPLES ON ICE', lines: ['A sample is only as good as its handling.', 'Bottles are labelled with site, date and time,', 'kept cold in a cooler and rushed to the lab —', 'bacteria tests have strict holding times.'] },
  { n: 24, title: 'GREAT BLUE HERON', lines: ['Ardea herodias — a patient fish hunter.', 'Herons wade the shallows for small fish and', 'frogs; their nesting colonies are counted year', 'to year as a sign of healthy wetlands.'] },
  { n: 25, title: 'pH TEST', lines: ['What: how acidic or basic the water is.', 'How: dip a pH indicator paper for a few seconds', 'and compare its colour to the chart on the vial.', 'Why: most aquatic life needs a pH of roughly', '6.5–8.5; acid rain or runoff can push it out.'] },
  { n: 26, title: 'WATER TEMPERATURE', lines: ['The single most-recorded reading.', 'A thermometer is held just under the surface,', 'out of direct sun, until the number settles.', 'Temperature sets how much oxygen water can hold', '— and which fish can live there.'] },
].map(tp => ({ ...tp, kind: WILD.has(tp.n) ? KIND.w : COMM.has(tp.n) ? KIND.c : KIND.m }))

// ═══════════════════════════════════════════════════════════════════════════
// PEOPLE — flat editorial figures. 100 units tall at s = 1, feet at origin,
// facing +x (face = -1 mirrors). Angles: hip/shoulder 0 = straight down,
// positive = forward; knee positive bends the shin back; elbow positive
// folds the forearm forward/up.
// ═══════════════════════════════════════════════════════════════════════════
const POSES = {
  stand: { drop: 0, lean: 0.02, hipB: -0.06, kneeB: 0.06, hipF: 0.07, kneeF: 0.04 },
  kneel: { drop: 23, lean: 0.12, hipB: 0.1, kneeB: 1.67, hipF: 1.35, kneeF: 1.35 },
  sit: { drop: 24, lean: -0.04, hipB: 1.45, kneeB: 1.45, hipF: 1.55, kneeF: 1.5 },
  bend: { drop: 4, lean: 0.55, hipB: -0.12, kneeB: 0.15, hipF: 0.12, kneeF: 0.2 },
}
function limb(ctx, pts, w, col) {
  ctx.strokeStyle = col; ctx.lineWidth = w
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.stroke()
}
const darker = (hex, k = 0.82) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${((n >> 16) * k) | 0},${(((n >> 8) & 255) * k) | 0},${((n & 255) * k) | 0})`
}

function figure(ctx, o, t) {
  const s = o.s, f = o.face || 1
  const P = { ...POSES[o.pose || 'stand'] }
  const ph = o.ph || 0
  if (o.walk != null) {
    const w = o.walk
    P.hipF = Math.sin(w) * 0.42; P.hipB = -Math.sin(w) * 0.42
    P.kneeF = Math.max(0, -Math.sin(w + 0.5)) * 0.8 + 0.05; P.kneeB = Math.max(0, Math.sin(w + 0.5)) * 0.8 + 0.05
    P.drop = -Math.abs(Math.cos(w)) * 1.5
  }
  const breathe = Math.sin(t * 1.7 + ph) * 0.6
  const skin = SKIN[o.skin % SKIN.length], hair = HAIR[o.hair % HAIR.length]
  const top = o.top || '#2f5d86', pants = o.pants || '#2d3f55', shoe = o.shoe || '#2a2522'

  ctx.save(); ctx.translate(o.x, o.y); ctx.scale(s * f, s)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  if (!o.noShadow) { ctx.fillStyle = 'rgba(40,52,60,0.16)'; ctx.beginPath(); ctx.ellipse(o.pose === 'kneel' ? 4 : 2, 0, 24, 4.2, 0, 0, TAU); ctx.fill() }

  const H = [0, -50 + P.drop]
  const leg = (hip, knee) => {
    const K = [H[0] + Math.sin(hip) * 24, H[1] + Math.cos(hip) * 24]
    const A = [K[0] + Math.sin(hip - knee) * 24, K[1] + Math.cos(hip - knee) * 24]
    return [H, K, A]
  }
  const LB = leg(P.hipB, P.kneeB), LF = leg(P.hipF, P.kneeF)
  const lean = P.lean + (o.lean || 0)
  const S = [H[0] + Math.sin(lean) * 30, H[1] - Math.cos(lean) * 30 + breathe * 0.3]
  const nx = Math.cos(lean), ny = Math.sin(lean)
  const head = [S[0] + Math.sin(lean) * 13 + 1.5 + (o.look || 0), S[1] - Math.cos(lean) * 13 + (o.nod || 0)]
  const arm = (a, e) => {
    const E = [S[0] + Math.sin(a) * 17, S[1] + Math.cos(a) * 17]
    const Hd = [E[0] + Math.sin(a + e) * 16, E[1] + Math.cos(a + e) * 16]
    return [S, E, Hd]
  }
  const A = o.arms ? o.arms(t) : { b: [0.05, 0.25], f: [-0.05, 0.2] }
  const AB = arm(A.b[0], A.b[1]), AF = arm(A.f[0], A.f[1])
  const sleeve = o.vest ? top : top

  // back arm, back leg
  limb(ctx, AB.slice(0, 2), 7.6, darker(sleeve, 0.78)); limb(ctx, AB.slice(1), 6.6, darker(sleeve, 0.78))
  ctx.fillStyle = darker(skin, 0.88); ctx.beginPath(); ctx.arc(AB[2][0], AB[2][1], 3.2, 0, TAU); ctx.fill()
  limb(ctx, LB.slice(0, 2), 11, darker(pants, 0.8)); limb(ctx, LB.slice(1), 9.4, darker(pants, 0.8))
  const shoeAt = (A2, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(A2[0] + 4, A2[1] + 1, 7.4, 3.6, 0, 0, TAU); ctx.fill() }
  shoeAt(LB[2], darker(shoe, 0.8))
  if (o.pack) { ctx.fillStyle = o.pack; ctx.beginPath(); ctx.roundRect(S[0] - 18 * nx + 2, S[1] + 3, 9, 22, 4); ctx.fill() }

  // torso
  ctx.fillStyle = pants
  ctx.beginPath(); ctx.ellipse(H[0] + 1, H[1] - 1, 9.5, 7, 0, 0, TAU); ctx.fill()
  const tp = [[S[0] + nx * 10, S[1] + ny * 10], [S[0] - nx * 9, S[1] - ny * 9], [H[0] - nx * 8.5, H[1] - ny * 8.5 + 2], [H[0] + nx * 9.5, H[1] + ny * 9.5 + 2]]
  ctx.fillStyle = top
  ctx.beginPath()
  ctx.moveTo(tp[0][0], tp[0][1]); ctx.quadraticCurveTo(S[0], S[1] - 4, tp[1][0], tp[1][1])
  ctx.quadraticCurveTo(tp[1][0] - nx * 2, (tp[1][1] + tp[2][1]) / 2, tp[2][0], tp[2][1])
  ctx.lineTo(tp[3][0], tp[3][1])
  ctx.quadraticCurveTo(tp[0][0] + nx * 3 + breathe * 0.4, (tp[0][1] + tp[3][1]) / 2, tp[0][0], tp[0][1])
  ctx.closePath(); ctx.fill()
  ctx.save(); ctx.clip()
  ctx.fillStyle = 'rgba(20,30,50,0.16)'; ctx.fillRect(tp[1][0] - 20, S[1] - 20, nx * 7 + 20, 60)
  if (o.bib) { ctx.fillStyle = pants; ctx.fillRect(H[0] - 6, S[1] + 8, 16, 40) }
  if (o.vest) {
    ctx.fillStyle = o.vest
    ctx.beginPath(); ctx.moveTo(tp[0][0] - nx * 1, tp[0][1] + 2); ctx.lineTo(tp[1][0] + nx * 3, tp[1][1] + 2); ctx.lineTo(tp[2][0], tp[2][1] + 2); ctx.lineTo(tp[3][0], tp[3][1] + 2); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = 'rgba(236,242,246,0.95)'; ctx.lineWidth = 2.2
    for (const k of [0.45, 0.72]) { const y = lerp(S[1], H[1], k); ctx.beginPath(); ctx.moveTo(-20, y + 2); ctx.lineTo(20, y - 1); ctx.stroke() }
  }
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.ellipse(tp[0][0] - nx * 4, S[1] + 8, 3, 10, lean, 0, TAU); ctx.fill()

  // front leg + shoe
  limb(ctx, LF.slice(0, 2), 11, pants); limb(ctx, LF.slice(1), 9.4, pants)
  shoeAt(LF[2], shoe)

  // neck + head
  ctx.fillStyle = darker(skin, 0.9); ctx.fillRect(S[0] - 2.5 + Math.sin(lean) * 4, S[1] - 7, 5.5, 8)
  drawHead(ctx, head, skin, hair, o)

  // held item (drawn before the front arm so the hand wraps it)
  if (o.item) o.item(ctx, { S, AF, AB, head, H, t, s })
  // front arm
  limb(ctx, AF.slice(0, 2), 7.6, sleeve); limb(ctx, AF.slice(1), 6.6, sleeve)
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(AF[2][0], AF[2][1], 3.3, 0, TAU); ctx.fill()
  if (o.after) o.after(ctx, { S, AF, AB, head, H, t, s })
  ctx.restore()
}

function drawHead(ctx, [hx, hy], skin, hair, o) {
  ctx.fillStyle = skin
  ctx.beginPath(); ctx.ellipse(hx, hy, 8, 9.4, 0, 0, TAU); ctx.fill()
  // (faces are left featureless on purpose: a clean, modern editorial look)
  const hs = o.hairStyle || 'short'
  ctx.fillStyle = hair
  if (hs !== 'bald') {
    ctx.beginPath(); ctx.ellipse(hx - 1.2, hy - 2.6, 8.6, 7.8, 0, Math.PI * 0.92, Math.PI * 2.04); ctx.fill()
    ctx.beginPath(); ctx.ellipse(hx - 4.2, hy - 0.5, 4.6, 7.6, 0.1, 0, TAU); ctx.fill()
  }
  if (hs === 'bun') { ctx.beginPath(); ctx.arc(hx - 7, hy - 8, 4.2, 0, TAU); ctx.fill() }
  if (hs === 'pony') { ctx.beginPath(); ctx.moveTo(hx - 7, hy - 5); ctx.quadraticCurveTo(hx - 16, hy + 2, hx - 12, hy + 12); ctx.quadraticCurveTo(hx - 9, hy + 3, hx - 5, hy - 2); ctx.fill() }
  if (hs === 'long') { ctx.beginPath(); ctx.moveTo(hx - 8, hy - 4); ctx.quadraticCurveTo(hx - 11, hy + 10, hx - 6, hy + 15); ctx.lineTo(hx + 1, hy + 8); ctx.lineTo(hx - 1, hy - 4); ctx.fill() }
  if (hs === 'curly') for (const [a, r] of [[3.3, 4], [3.9, 4.4], [4.5, 4.2], [5.1, 4], [5.7, 3.6], [2.8, 3.4]]) { ctx.beginPath(); ctx.arc(hx - 1 + Math.cos(a) * 7, hy - 1 + Math.sin(a) * 7.4, r, 0, TAU); ctx.fill() }
  if (o.hat === 'cap') {
    ctx.fillStyle = o.hatCol || '#1f3b57'
    ctx.beginPath(); ctx.ellipse(hx - 0.5, hy - 4.4, 8.6, 6.4, 0, Math.PI, TAU); ctx.fill()
    ctx.beginPath(); ctx.ellipse(hx + 8, hy - 4.6, 6.4, 1.8, -0.05, 0, TAU); ctx.fill()
  } else if (o.hat === 'sun') {
    ctx.fillStyle = o.hatCol || '#d9c08c'
    ctx.beginPath(); ctx.ellipse(hx, hy - 5.6, 15, 2.6, 0, 0, TAU); ctx.fill()
    ctx.beginPath(); ctx.ellipse(hx - 0.4, hy - 7, 7.6, 6, 0, Math.PI, TAU); ctx.fill()
    ctx.fillStyle = '#7d4a32'; ctx.fillRect(hx - 7.6, hy - 8, 15.2, 2)
  } else if (o.hat === 'toque') {
    ctx.fillStyle = o.hatCol || '#b34a3a'
    ctx.beginPath(); ctx.ellipse(hx - 0.5, hy - 4.4, 8.8, 8.4, 0, Math.PI, TAU); ctx.fill()
    ctx.fillStyle = darker(o.hatCol || '#b34a3a', 0.8); ctx.fillRect(hx - 9.3, hy - 5.4, 17.6, 3.2)
    ctx.fillStyle = '#f1ece2'; ctx.beginPath(); ctx.arc(hx - 1, hy - 13.6, 2.8, 0, TAU); ctx.fill()
  }
}

// ── held items (local figure coords) ──────────────────────────────────────
const items = {
  secchi: (ctx, { AF, t }) => {
    const [hx, hy] = AF[2], depth = 46 + Math.sin(t * 0.5) * 10
    ctx.strokeStyle = 'rgba(245,240,226,0.95)'; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 2, hy + depth); ctx.stroke()
    for (let k = 1; k < 5; k++) { ctx.fillStyle = '#d83a2a'; ctx.fillRect(hx + 0.4, hy + k * 9, 2, 1.6) }
    ctx.save(); ctx.globalAlpha = 0.85; ctx.translate(hx + 2, hy + depth)
    ctx.fillStyle = '#f6f6f2'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 3, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = '#16181a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.ellipse(0, 0, 10, 3, 0, 0, Math.PI / 2); ctx.closePath(); ctx.fill()
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.ellipse(0, 0, 10, 3, 0, Math.PI, Math.PI * 1.5); ctx.closePath(); ctx.fill()
    ctx.restore()
  },
  bucket: (ctx, { AF, t }) => {
    const [hx, hy] = AF[2], cast = (Math.sin(t * 0.7) + 1) / 2
    const bx = hx + 20 + cast * 40, by = hy + 50 - cast * 10
    ctx.strokeStyle = 'rgba(240,228,196,0.95)'; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo(hx + (bx - hx) * 0.6, hy + 4, bx, by - 8); ctx.stroke()
    ctx.fillStyle = '#e9e6de'; ctx.beginPath(); ctx.moveTo(bx - 7, by - 8); ctx.lineTo(bx + 7, by - 8); ctx.lineTo(bx + 5.5, by + 4); ctx.lineTo(bx - 5.5, by + 4); ctx.closePath(); ctx.fill()
    ctx.fillStyle = '#d24a2a'; ctx.fillRect(bx - 7, by - 9, 14, 2.4)
  },
  tube: (ctx, { AF }) => {
    const [hx, hy] = AF[2]
    ctx.fillStyle = 'rgba(214,236,246,0.75)'; ctx.beginPath(); ctx.roundRect(hx - 3.5, hy - 34, 7, 70, 3); ctx.fill()
    ctx.fillStyle = 'rgba(150,130,90,0.42)'; ctx.fillRect(hx - 3, hy - 20, 6, 55)
    ctx.fillStyle = '#1d2024'; ctx.fillRect(hx - 3, hy + 32, 6, 2)
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx - 1.6, hy - 30); ctx.lineTo(hx - 1.6, hy + 30); ctx.stroke()
  },
  ampoule: (ctx, { AF, AB, t }) => {
    const [hx, hy] = AF[2]
    ctx.fillStyle = 'rgba(150,200,240,0.9)'; ctx.beginPath(); ctx.roundRect(hx - 1.6, hy - 14, 3.2, 14, 1.5); ctx.fill()
    ctx.fillStyle = 'rgba(90,150,210,0.9)'; ctx.fillRect(hx - 1.2, hy - 8, 2.4, 7)
    const [bx, by] = AB[2]
    ctx.fillStyle = '#f2f0ea'; ctx.fillRect(bx - 2, by - 16, 12, 18)
    for (let k = 0; k < 4; k++) { ctx.fillStyle = ['#e8f2fb', '#b8d8f0', '#7fb2de', '#3f7cbc'][k]; ctx.fillRect(bx - 0.5, by - 14 + k * 4, 9, 3) }
  },
  probe: (ctx, { AF, AB, t }) => {
    const [bx, by] = AB[2]
    ctx.fillStyle = '#f0b330'; ctx.beginPath(); ctx.roundRect(bx - 4, by - 12, 11, 15, 2.5); ctx.fill()
    ctx.fillStyle = '#1c2a2e'; ctx.fillRect(bx - 2, by - 10, 7, 5)
    ctx.fillStyle = '#7cf2d6'; ctx.fillRect(bx - 1, by - 9, 5, 3)
    const [hx, hy] = AF[2]
    ctx.strokeStyle = '#1e1e22'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx + 3, by + 3); ctx.quadraticCurveTo(bx + 8, by + 30, hx, hy); ctx.stroke()
    ctx.fillStyle = '#d6dadd'; ctx.beginPath(); ctx.roundRect(hx - 1.6, hy - 2, 3.2, 26, 1.5); ctx.fill()
  },
  bag: (ctx, { AF }) => {
    const [hx, hy] = AF[2]
    ctx.fillStyle = 'rgba(244,248,252,0.95)'; ctx.beginPath(); ctx.roundRect(hx - 1, hy - 2, 9, 14, 2); ctx.fill()
    ctx.fillStyle = '#2c7cb8'; ctx.fillRect(hx - 1, hy - 2, 9, 2.6)
    ctx.fillStyle = 'rgba(120,180,200,0.5)'; ctx.fillRect(hx, hy + 5, 7, 6)
  },
  binoc: (ctx, { head }) => { ctx.fillStyle = '#1e2328'; ctx.beginPath(); ctx.roundRect(head[0] + 5, head[1] - 4, 9, 6, 2); ctx.fill() },
  clip: (ctx, { AF }) => { const [hx, hy] = AF[2]; ctx.fillStyle = '#8a6a44'; ctx.fillRect(hx - 2, hy - 12, 11, 15); ctx.fillStyle = '#f6f4ee'; ctx.fillRect(hx - 1, hy - 10, 9, 12); ctx.fillStyle = '#c9ccd0'; ctx.fillRect(hx + 1, hy - 13, 5, 2.4) },
  bottle: (ctx, { AF }) => { const [hx, hy] = AF[2]; ctx.fillStyle = 'rgba(220,240,250,0.9)'; ctx.beginPath(); ctx.roundRect(hx - 3, hy - 16, 6, 14, 2); ctx.fill(); ctx.fillStyle = '#2c7cb8'; ctx.fillRect(hx - 2.4, hy - 19, 4.8, 3.4); ctx.fillStyle = 'rgba(120,170,190,0.6)'; ctx.fillRect(hx - 2.4, hy - 10, 4.8, 7.4) },
  reel: (ctx, { AF }) => { const [hx, hy] = AF[2]; ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.arc(hx + 2, hy, 5.4, 0, TAU); ctx.fill(); ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(hx + 2, hy, 1.8, 0, TAU); ctx.fill() },
  net: (ctx, { AF, AB, t }) => {
    const sweep = Math.sin(t * 1.2) * 4
    const [hx, hy] = AF[2], ex = hx - 2, ey = hy + 40 + sweep
    ctx.strokeStyle = '#c3a372'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(hx + 18, hy - 26); ctx.lineTo(ex, ey); ctx.stroke()
    ctx.fillStyle = 'rgba(236,232,220,0.7)'; ctx.beginPath(); ctx.moveTo(ex, ey - 12); ctx.quadraticCurveTo(ex - 16, ey + 2, ex - 4, ey + 16); ctx.lineTo(ex + 2, ey + 12); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(ex, ey - 13); ctx.lineTo(ex + 1, ey + 13); ctx.stroke()
  },
  // kick-net from the bank: long pole reaching out into the creek, D-frame
  // and mesh bag in the water, small ripples where it meets the current
  bankNet: (ctx, { AF, t }) => {
    const sweep = Math.sin(t * 1.1) * 3
    const [hx, hy] = AF[2], ex = hx + 40 + sweep, ey = hy + 34
    ctx.strokeStyle = '#c3a372'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(hx - 8, hy - 8); ctx.lineTo(ex, ey - 6); ctx.stroke()
    ctx.fillStyle = 'rgba(236,232,220,0.75)'; ctx.beginPath(); ctx.moveTo(ex - 1, ey - 12); ctx.quadraticCurveTo(ex + 18, ey - 4, ex + 12, ey + 8); ctx.lineTo(ex + 1, ey + 4); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(ex - 1, ey - 13); ctx.lineTo(ex + 1, ey + 5); ctx.stroke()
    const k = (t * 0.8) % 1
    ctx.strokeStyle = `rgba(235,250,255,${0.55 * (1 - k)})`; ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.ellipse(ex + 2, ey + 4, 6 + k * 10, 2 + k * 3, 0, 0, TAU); ctx.stroke()
  },
  strip: (ctx, { AF, AB }) => {
    const [hx, hy] = AF[2]
    ctx.fillStyle = '#f6f6f2'; ctx.fillRect(hx - 1, hy, 2.6, 16)
    for (let k = 0; k < 3; k++) { ctx.fillStyle = ['#e0a030', '#7ab84a', '#3a8ac0'][k]; ctx.fillRect(hx - 1, hy + 8 + k * 2.6, 2.6, 2) }
    const [bx, by] = AB[2]
    ctx.fillStyle = '#f2f0ea'; ctx.beginPath(); ctx.roundRect(bx - 3, by - 14, 7, 15, 2); ctx.fill()
    for (let k = 0; k < 4; k++) { ctx.fillStyle = ['#e05a3a', '#e0a030', '#7ab84a', '#3a6ac0'][k]; ctx.fillRect(bx - 2, by - 12 + k * 3.2, 5, 2.4) }
  },
  thermo: (ctx, { AF, t }) => {
    const [hx, hy] = AF[2], d = 30 + Math.sin(t * 0.6) * 3
    ctx.strokeStyle = 'rgba(245,240,226,0.95)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 3, hy + d); ctx.stroke()
    ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = '#eef3f6'; ctx.beginPath(); ctx.roundRect(hx + 1.6, hy + d, 3, 13, 1.5); ctx.fill()
    ctx.fillStyle = '#d83a2a'; ctx.beginPath(); ctx.arc(hx + 3.1, hy + d + 13, 2.2, 0, TAU); ctx.fill(); ctx.restore()
  },
  picker: (ctx, { AF, AB }) => {
    const [hx, hy] = AF[2]
    ctx.strokeStyle = '#7a8a94'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 20, -1); ctx.stroke()
    ctx.strokeStyle = '#2a2f36'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(hx + 18, -4); ctx.lineTo(hx + 24, 0); ctx.moveTo(hx + 21, -5); ctx.lineTo(hx + 26, -2); ctx.stroke()
    const [bx, by] = AB[2]
    ctx.fillStyle = 'rgba(236,240,244,0.92)'; ctx.beginPath(); ctx.moveTo(bx - 4, by); ctx.lineTo(bx + 4, by); ctx.quadraticCurveTo(bx + 10, by + 14, bx + 6, by + 22); ctx.lineTo(bx - 6, by + 22); ctx.quadraticCurveTo(bx - 10, by + 14, bx - 4, by); ctx.fill()
    ctx.fillStyle = 'rgba(60,140,90,0.5)'; ctx.fillRect(bx - 5, by + 12, 10, 7)
  },
  cooler: (ctx, { AF }) => {
    const [hx, hy] = AF[2]
    ctx.fillStyle = '#d24a2a'; ctx.beginPath(); ctx.roundRect(hx - 10, hy + 1, 22, 15, 2.5); ctx.fill()
    ctx.fillStyle = '#f4f2ec'; ctx.fillRect(hx - 10, hy + 1, 22, 4)
    ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(hx - 3, hy + 1); ctx.lineTo(hx, hy - 1); ctx.lineTo(hx + 4, hy + 1); ctx.stroke()
  },
}

// ── animals, craft, props ─────────────────────────────────────────────────
function goose(ctx, x, y, s, face, t, ph) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * face, s)
  ctx.fillStyle = 'rgba(40,52,60,0.14)'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 3, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#2a2622'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(-3, 0); ctx.moveTo(3, -8); ctx.lineTo(3, 0); ctx.stroke()
  ctx.fillStyle = '#8a7b6a'; ctx.beginPath(); ctx.ellipse(0, -13, 15, 7.5, -0.08, 0, TAU); ctx.fill()
  ctx.fillStyle = '#5d5045'; ctx.beginPath(); ctx.ellipse(-3, -15, 11, 5, -0.15, 0, TAU); ctx.fill()
  ctx.fillStyle = '#f0ebe2'; ctx.beginPath(); ctx.ellipse(-12, -11, 5, 3.6, 0.3, 0, TAU); ctx.fill()
  const graze = Math.sin(t * 0.7 + ph) > 0.35
  ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(11, -16)
  if (graze) ctx.quadraticCurveTo(20, -14, 22, -3); else ctx.quadraticCurveTo(15, -24, 15, -32)
  ctx.stroke()
  const hx = graze ? 23 : 16, hy = graze ? -2 : -33
  ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.ellipse(hx, hy, 4.4, 3.2, graze ? 1.2 : 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#f2f0ea'; ctx.beginPath(); ctx.ellipse(hx - 0.6, hy + (graze ? -1 : 1), 1.6, 2, 0, 0, TAU); ctx.fill()
  ctx.restore()
}
function heron(ctx, x, y, s, t) {
  // standing in the shallows; every few seconds a quick strike at a fish
  const k = (t % 7.5) / 7.5, strike = k > 0.9 ? Math.sin((k - 0.9) / 0.1 * Math.PI) : 0
  ctx.save(); ctx.translate(x, y); ctx.scale(-s, s)
  ctx.strokeStyle = '#4c5560'; ctx.lineWidth = 2; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(-2, -32); ctx.lineTo(-4, 0); ctx.moveTo(2, -32); ctx.lineTo(4, -1); ctx.stroke()
  ctx.fillStyle = '#7f93a6'; ctx.beginPath(); ctx.ellipse(0, -40, 17, 8.5, -0.4, 0, TAU); ctx.fill()
  ctx.fillStyle = '#5f7488'; ctx.beginPath(); ctx.ellipse(-4, -42, 13, 5.5, -0.45, 0, TAU); ctx.fill()
  ctx.beginPath(); ctx.moveTo(-14, -34); ctx.lineTo(-24, -28); ctx.lineTo(-12, -31); ctx.fill()
  const hx = 14 + strike * 12, hy = -70 + strike * 40
  ctx.strokeStyle = '#a9b8c6'; ctx.lineWidth = 4.2
  ctx.beginPath(); ctx.moveTo(11, -45); ctx.quadraticCurveTo(4 + strike * 10, -60 + strike * 12, hx, hy); ctx.stroke()
  ctx.fillStyle = '#e9eef2'; ctx.beginPath(); ctx.ellipse(hx, hy, 5, 3.6, 0, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#1e2328'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(hx - 1, hy - 2.4); ctx.lineTo(hx - 12, hy - 5); ctx.stroke()
  ctx.fillStyle = '#d9b44a'; ctx.beginPath(); ctx.moveTo(hx + 3, hy - 1.6); ctx.lineTo(hx + 19, hy + 1 + strike * 6); ctx.lineTo(hx + 3, hy + 1.6); ctx.fill()
  ctx.restore()
  waterLine(ctx, x, y, 12 * s, t)
}
function kayak(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y + Math.sin(t * 1.4) * 0.6); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(20,60,80,0.18)'; ctx.beginPath(); ctx.ellipse(0, 3, 50, 3.5, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#2a3a4a'; ctx.beginPath(); ctx.roundRect(-6, -30, 12, 22, 5); ctx.fill()
  ctx.fillStyle = '#c98f66'; ctx.beginPath(); ctx.arc(1, -36, 6, 0, TAU); ctx.fill()
  ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.ellipse(1, -40, 6.4, 3, 0, Math.PI, TAU); ctx.fill()
  const a = Math.sin(t * 2.6) * 0.75
  ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * -26, -18 + Math.sin(a) * 14); ctx.lineTo(Math.cos(a) * 26, -18 - Math.sin(a) * 14); ctx.stroke()
  ctx.fillStyle = '#e04a2a'
  for (const sg of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sg * Math.cos(a) * 28, -18 - sg * Math.sin(a) * 15, 4.5, 2.2, -sg * a, 0, TAU); ctx.fill() }
  ctx.fillStyle = '#e8732a'; ctx.beginPath(); ctx.moveTo(-48, -8); ctx.quadraticCurveTo(0, 2, 48, -8); ctx.quadraticCurveTo(0, -14, -48, -8); ctx.fill()
  ctx.restore()
}
function boatResearch(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y + Math.sin(t * 0.9) * 1.2); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(20,60,80,0.18)'; ctx.beginPath(); ctx.ellipse(0, 6, 92, 6, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#f3f5f6'
  ctx.beginPath(); ctx.moveTo(-84, -14); ctx.lineTo(80, -14); ctx.quadraticCurveTo(96, -14, 100, -24); ctx.lineTo(92, 4); ctx.lineTo(-76, 4); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#1f3e5c'; ctx.beginPath(); ctx.moveTo(-82, -2); ctx.lineTo(94, -2); ctx.lineTo(92, 4); ctx.lineTo(-76, 4); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#d0533a'; ctx.fillRect(-82, -6, 176, 3)
  ctx.fillStyle = '#e1e6ea'; ctx.beginPath(); ctx.roundRect(4, -46, 52, 32, 4); ctx.fill()
  ctx.fillStyle = '#28465e'; ctx.fillRect(10, -40, 40, 10)
  ctx.fillStyle = '#9aa5ad'; ctx.fillRect(28, -60, 3, 14); ctx.fillRect(18, -62, 22, 3)
  // A-frame + cable to the sonde
  ctx.strokeStyle = '#8e99a2'; ctx.lineWidth = 3
  ctx.beginPath(); ctx.moveTo(-70, -14); ctx.lineTo(-86, -52); ctx.lineTo(-62, -14); ctx.stroke()
  ctx.strokeStyle = 'rgba(30,30,34,0.85)'; ctx.lineWidth = 1.2
  const dep = 56 + Math.sin(t * 0.4) * 14
  ctx.beginPath(); ctx.moveTo(-86, -52); ctx.lineTo(-96, 6 + dep); ctx.stroke()
  ctx.globalAlpha = 0.7; ctx.fillStyle = '#f0b330'; ctx.beginPath(); ctx.roundRect(-100, dep, 8, 20, 3); ctx.fill(); ctx.globalAlpha = 1
  ctx.restore()
}
function canoe(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y + Math.sin(t * 1.1) * 0.8); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(20,60,80,0.18)'; ctx.beginPath(); ctx.ellipse(0, 4, 60, 4, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#2f6e52'
  ctx.beginPath(); ctx.moveTo(-62, -14); ctx.quadraticCurveTo(-50, 4, 0, 4); ctx.quadraticCurveTo(50, 4, 62, -14); ctx.quadraticCurveTo(0, -6, -62, -14); ctx.fill()
  ctx.fillStyle = '#d7b98a'; ctx.beginPath(); ctx.moveTo(-58, -13); ctx.quadraticCurveTo(0, -7, 58, -13); ctx.quadraticCurveTo(0, -9, -58, -13); ctx.fill()
  ctx.restore()
}
function loon(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y + Math.sin(t * 1.3) * 0.6); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(20,60,80,0.16)'; ctx.beginPath(); ctx.ellipse(0, 2, 24, 3, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#16191c'; ctx.beginPath(); ctx.moveTo(-24, -4); ctx.quadraticCurveTo(-10, -16, 12, -10); ctx.quadraticCurveTo(20, -8, 18, 0); ctx.lineTo(-20, 0); ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(240,244,248,0.85)'; for (let i = 0; i < 6; i++) ctx.fillRect(-14 + i * 4, -9 + (i % 2), 1.6, 1.6)
  ctx.fillStyle = '#0f1d17'; ctx.beginPath(); ctx.moveTo(10, -9); ctx.quadraticCurveTo(13, -22, 18, -24); ctx.quadraticCurveTo(24, -24, 24, -19); ctx.lineTo(17, -8); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#16191c'; ctx.beginPath(); ctx.moveTo(23, -21); ctx.lineTo(32, -19); ctx.lineTo(23, -18); ctx.fill()
  ctx.fillStyle = '#b0302a'; ctx.beginPath(); ctx.arc(20, -21, 0.9, 0, TAU); ctx.fill()
  ctx.restore()
}
function buoy(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 0.9) * 0.05); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(20,60,80,0.2)'; ctx.beginPath(); ctx.ellipse(0, 3, 30, 4, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.roundRect(-22, -14, 44, 16, 6); ctx.fill()
  ctx.fillStyle = '#d9a51c'; ctx.fillRect(-22, -4, 44, 6)
  ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.moveTo(-9, -14); ctx.lineTo(-5, -50); ctx.lineTo(5, -50); ctx.lineTo(9, -14); ctx.fill()
  ctx.fillStyle = '#1f3a5a'; ctx.save(); ctx.translate(0, -36); ctx.rotate(-0.4); ctx.fillRect(-12, -4, 24, 7); ctx.restore()
  ctx.fillStyle = '#9aa5ad'; ctx.fillRect(-1, -66, 2, 16)
  const on = (t % 2) < 0.25
  ctx.fillStyle = on ? '#fff6c2' : '#8a7a4a'; ctx.beginPath(); ctx.arc(0, -68, 3.4, 0, TAU); ctx.fill()
  if (on) { ctx.fillStyle = 'rgba(255,246,194,0.35)'; ctx.beginPath(); ctx.arc(0, -68, 10, 0, TAU); ctx.fill() }
  ctx.restore()
}
function drone(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.fillStyle = '#e9edf0'; ctx.beginPath(); ctx.roundRect(-14, -5, 28, 10, 4); ctx.fill()
  ctx.fillStyle = '#2a2f36'; ctx.fillRect(-26, -7, 52, 3)
  for (const px of [-26, 26]) {
    ctx.fillStyle = '#2a2f36'; ctx.fillRect(px - 1.5, -11, 3, 5)
    const w = 12 * Math.abs(Math.sin(t * 30 + px))
    ctx.fillStyle = 'rgba(60,70,80,0.5)'; ctx.fillRect(px - w, -12, w * 2, 1.6)
  }
  ctx.fillStyle = '#1c2228'; ctx.beginPath(); ctx.arc(0, 7, 3.4, 0, TAU); ctx.fill()
  ctx.fillStyle = (t % 1) < 0.5 ? '#ff4a3a' : '#3ae07a'; ctx.fillRect(12, -2, 2.4, 2.4)
  ctx.restore()
}
function tent(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(40,52,60,0.14)'; ctx.beginPath(); ctx.ellipse(0, 2, 118, 9, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#c9d0d4'; for (const px of [-96, 96]) ctx.fillRect(px - 2, -118, 4, 118)
  ctx.fillStyle = '#16879f'; ctx.beginPath(); ctx.moveTo(-110, -118); ctx.lineTo(0, -158); ctx.lineTo(110, -118); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#106a7d'; ctx.beginPath(); ctx.moveTo(0, -158); ctx.lineTo(110, -118); ctx.lineTo(40, -118); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#eaf1f3'; ctx.fillRect(-110, -120, 220, 16)
  ctx.fillStyle = '#16879f'; ctx.font = `800 8.5px ${FUT}`; ctx.textAlign = 'center'
  ctx.fillText('VOLUNTEER TRAINING', 0, -109); ctx.textAlign = 'left'
  ctx.restore()
}
function table(ctx, x, y, s, w = 110) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.fillStyle = '#9ba5ab'; ctx.fillRect(-w / 2 + 6, -40, 3, 40); ctx.fillRect(w / 2 - 9, -40, 3, 40)
  ctx.fillStyle = '#eef0ee'; ctx.beginPath(); ctx.roundRect(-w / 2, -44, w, 6, 2); ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(-w / 2, -38, w, 2)
  ctx.restore()
}
function bench(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.fillStyle = 'rgba(40,52,60,0.14)'; ctx.beginPath(); ctx.ellipse(0, 2, 92, 6, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = C.woodDark; ctx.fillRect(-76, -24, 5, 24); ctx.fillRect(71, -24, 5, 24)
  ctx.fillStyle = C.wood; ctx.beginPath(); ctx.roundRect(-86, -28, 172, 7, 3); ctx.fill()
  ctx.restore()
}
function reeds(ctx, x, y, s, t, n = 9) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  for (let i = 0; i < n; i++) {
    const bx = (i - n / 2) * 7, h = 50 + (i * 37) % 30, sw = Math.sin(t * 1.1 + i) * 3
    ctx.strokeStyle = i % 2 ? '#5f8a4a' : '#4f7a40'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(bx, 0); ctx.quadraticCurveTo(bx + sw * 0.4, -h * 0.5, bx + sw, -h); ctx.stroke()
    if (i % 3 === 0) { ctx.fillStyle = '#6b4a2c'; ctx.beginPath(); ctx.roundRect(bx + sw - 2.6, -h + 2, 5.2, 14, 2.6); ctx.fill() }
  }
  ctx.restore()
}
function waterLine(ctx, x, y, w, t) {
  // ripple rings where a wader's legs meet the water
  const k = (t * 0.6) % 1
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.2, 0, 0, TAU); ctx.stroke()
  ctx.strokeStyle = `rgba(255,255,255,${(0.5 * (1 - k)).toFixed(3)})`
  ctx.beginPath(); ctx.ellipse(x, y, w * (1 + k * 0.9), w * 0.2 * (1 + k * 0.9), 0, 0, TAU); ctx.stroke()
}

// ── HUD helpers ───────────────────────────────────────────────────────────
// a water drop with its point at the bottom, centred on the round part
function dropPath(ctx, x, y, r) {
  ctx.beginPath()
  ctx.moveTo(x, y + r * 1.9)
  ctx.bezierCurveTo(x - r * 0.35, y + r * 1.35, x - r, y + r * 0.75, x - r, y)
  ctx.arc(x, y, r, Math.PI, 0)
  ctx.bezierCurveTo(x + r, y + r * 0.75, x + r * 0.35, y + r * 1.35, x, y + r * 1.9)
  ctx.closePath()
}
function cutRect(ctx, x, y, w, h, k) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w - k, y); ctx.lineTo(x + w, y + k); ctx.lineTo(x + w, y + h); ctx.lineTo(x + k, y + h); ctx.lineTo(x, y + h - k); ctx.closePath()
}
function infoCard(ctx, tp, x, y, A, prog, avoid) {
  ctx.save()
  ctx.font = '500 15px "DM Sans", system-ui, sans-serif'
  let w = 0; for (const l of tp.lines) w = Math.max(w, ctx.measureText(l).width)
  ctx.font = `700 16px ${FUT}`; w = Math.max(w, ctx.measureText(tp.title).width)
  w += 44
  const h = 70 + tp.lines.length * 21
  // A = the area the card may use; avoid = the page's text panel
  const k = Math.min(1, (A.x1 - A.x0) / w, (A.y1 - A.y0) / h)
  let cx = clamp(x + 30, A.x0, A.x1 - w * k), cy = clamp(y - h * k - 28, A.y0, A.y1 - h * k)
  if (avoid && cx < avoid.x1 && cy < avoid.y1) cx = Math.min(avoid.x1 + 12, A.x1 - w * k)
  ctx.strokeStyle = `rgba(${MG},0.8)`; ctx.lineWidth = 1.2
  const lx = clamp(x, cx + 10, cx + w * k - 10), by = y > cy + h * k ? cy + h * k : cy
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, by); ctx.stroke()
  ctx.translate(cx, cy); ctx.scale(k, k); ctx.translate(-cx, -cy)
  ctx.fillStyle = 'rgba(7,10,26,0.92)'; ctx.strokeStyle = `rgba(${CY},0.75)`; ctx.lineWidth = 1.3
  cutRect(ctx, cx, cy, w, h, 14); ctx.fill(); ctx.stroke()
  ctx.fillStyle = `rgb(${MG})`; ctx.fillRect(cx, cy, 4, h - 14)
  ctx.fillStyle = `rgba(${CY},0.12)`; ctx.fillRect(cx + 4, cy, w - 18, 22)
  ctx.font = `700 9.5px ${FUT}`; ctx.fillStyle = `rgb(${MG})`
  ctx.fillText(`${tp.kind} · ${String(tp.n).padStart(2, '0')}`, cx + 20, cy + 15)
  ctx.font = `700 16px ${FUT}`; ctx.fillStyle = `rgb(${CY})`
  ctx.fillText(tp.title, cx + 20, cy + 46)
  ctx.font = '500 15px "DM Sans", system-ui, sans-serif'; ctx.fillStyle = '#e2e8fa'
  tp.lines.forEach((l, i) => ctx.fillText(l, cx + 20, cy + 70 + i * 21))
  if (prog >= 0) { ctx.fillStyle = `rgba(${CY},0.25)`; ctx.fillRect(cx + 4, cy + h - 3, w - 18, 3); ctx.fillStyle = `rgb(${CY})`; ctx.fillRect(cx + 4, cy + h - 3, (w - 18) * clamp(prog, 0, 1), 3) }
  ctx.restore()
}

// ═══════════════════════════════════════════════════════════════════════════
// static layers (sky → far shore → lake → beach → grass), baked once
// ═══════════════════════════════════════════════════════════════════════════
function bake(rnd) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const bs = clamp(Math.max(window.innerWidth * dpr / VW, window.innerHeight * dpr / VH), 1, 2)
  const c = document.createElement('canvas'); c.width = Math.round(VW * bs); c.height = Math.round(VH * bs)
  const g = c.getContext('2d'); g.scale(bs, bs)
  // sky
  let gr = g.createLinearGradient(0, 0, 0, HZ)
  gr.addColorStop(0, C.skyTop); gr.addColorStop(1, C.skyBot)
  g.fillStyle = gr; g.fillRect(0, 0, VW, HZ + 2)
  gr = g.createRadialGradient(SUN.x, SUN.y, 10, SUN.x, SUN.y, 420)
  gr.addColorStop(0, 'rgba(255,240,210,0.9)'); gr.addColorStop(0.12, 'rgba(255,236,200,0.45)'); gr.addColorStop(1, 'rgba(255,236,200,0)')
  g.fillStyle = gr; g.fillRect(0, 0, VW, HZ + 2)
  // far hills (two layers) with a pine treeline
  const ridge = (col, base, amp, f, ph, trees) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, HZ + 1)
    for (let x = 0; x <= VW; x += 8) g.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(x * f + ph)) - amp * 0.4 * Math.sin(x * f * 2.7 + ph * 2))
    g.lineTo(VW, HZ + 1); g.closePath(); g.fill()
    if (trees) for (let x = 0; x < VW; x += 6 + rnd() * 8) {
      const y = base - amp * (0.5 + 0.5 * Math.sin(x * f + ph)) - amp * 0.4 * Math.sin(x * f * 2.7 + ph * 2)
      const h = trees * (0.6 + rnd() * 0.7)
      g.beginPath(); g.moveTo(x - h * 0.28, y + 2); g.lineTo(x, y - h); g.lineTo(x + h * 0.28, y + 2); g.fill()
    }
  }
  ridge(C.hillFar, 286, 30, 0.004, 1.2, 0)
  ridge(C.hillMid, 296, 16, 0.007, 3.1, 12)
  // left headland, a little nearer
  g.fillStyle = C.forest; g.beginPath(); g.moveTo(0, HZ + 4); g.lineTo(0, 250)
  for (let x = 0; x <= 260; x += 5) g.lineTo(x, 250 + Math.pow(x / 260, 2) * 52 - ((x * 7) % 11) * 1.2)
  g.lineTo(270, HZ + 4); g.closePath(); g.fill()
  for (let x = 4; x < 250; x += 9) { const y = 250 + Math.pow(x / 260, 2) * 52; const h = 14 + rnd() * 18; g.beginPath(); g.moveTo(x - 6, y + 4); g.lineTo(x, y - h); g.lineTo(x + 6, y + 4); g.fill() }
  // lake
  gr = g.createLinearGradient(0, HZ, 0, 620)
  gr.addColorStop(0, C.waterFar); gr.addColorStop(0.35, C.waterMid); gr.addColorStop(1, C.waterNear)
  g.fillStyle = gr; g.fillRect(0, HZ, VW, 330)
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, HZ, VW, 1.5)
  // shallows band near the beach
  g.beginPath(); g.moveTo(0, shoreY(0)); for (let x = 0; x <= VW; x += 10) g.lineTo(x, shoreY(x)); g.lineTo(VW, shoreY(VW) - 40); for (let x = VW; x >= 0; x -= 10) g.lineTo(x, shoreY(x) - 34 - 8 * Math.sin(x * 0.01)); g.closePath()
  gr = g.createLinearGradient(0, 520, 0, 610); gr.addColorStop(0, 'rgba(108,194,192,0)'); gr.addColorStop(1, 'rgba(120,204,196,0.9)')
  g.fillStyle = gr; g.fill()
  // beach
  g.fillStyle = C.sand; g.beginPath(); g.moveTo(0, VH); g.lineTo(0, shoreY(0)); for (let x = 0; x <= VW; x += 10) g.lineTo(x, shoreY(x)); g.lineTo(VW, VH); g.closePath(); g.fill()
  g.fillStyle = C.wetSand; g.beginPath(); for (let x = 0; x <= VW; x += 10) g.lineTo(x, shoreY(x) - 1); for (let x = VW; x >= 0; x -= 10) g.lineTo(x, shoreY(x) + 10 + 3 * Math.sin(x * 0.03)); g.closePath(); g.fill()
  for (let i = 0; i < 260; i++) { const x = rnd() * VW, y = shoreY(x) + 16 + rnd() * 240; g.fillStyle = rnd() < 0.5 ? 'rgba(170,140,100,0.18)' : 'rgba(255,255,255,0.22)'; g.fillRect(x, y, 2 + rnd() * 3, 1.2) }
  // grass / dune foreground band
  const grassTop = (x) => 742 + 22 * Math.sin(x * 0.006 + 1) + 10 * Math.sin(x * 0.021)
  g.fillStyle = C.grass; g.beginPath(); g.moveTo(0, VH); for (let x = 0; x <= VW; x += 8) g.lineTo(x, grassTop(x)); g.lineTo(VW, VH); g.closePath(); g.fill()
  g.fillStyle = C.grassDark; g.beginPath(); g.moveTo(0, VH); for (let x = 0; x <= VW; x += 8) g.lineTo(x, grassTop(x) + 46 + 10 * Math.sin(x * 0.013)); g.lineTo(VW, VH); g.closePath(); g.fill()
  for (let i = 0; i < 520; i++) {
    const x = rnd() * VW, y = grassTop(x) + 2 + rnd() * 150, h = 6 + rnd() * 12
    g.strokeStyle = rnd() < 0.5 ? '#5e8f52' : '#9cbf78'; g.lineWidth = 1.6; g.lineCap = 'round'
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 2, y - h * 0.6, x + (rnd() - 0.5) * 8, y - h); g.stroke()
  }
  // creek
  const creekPath = () => { g.beginPath(); g.moveTo(CREEK[0][0], CREEK[0][1]); for (let i = 1; i < CREEK.length; i++) { const [x0, y0] = CREEK[i - 1], [x1, y1] = CREEK[i]; g.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2) } g.lineTo(CREEK[CREEK.length - 1][0], CREEK[CREEK.length - 1][1]) }
  g.lineCap = 'round'; g.lineJoin = 'round'
  creekPath(); g.strokeStyle = '#b79c70'; g.lineWidth = 92; g.stroke()
  creekPath(); g.strokeStyle = '#4f9fb0'; g.lineWidth = 70; g.stroke()
  creekPath(); g.strokeStyle = 'rgba(130,200,210,0.55)'; g.lineWidth = 26; g.stroke()
  // turtle log at the creek mouth, rocks
  g.fillStyle = C.woodDark; g.beginPath(); g.roundRect(1300, 548, 74, 12, 6); g.fill()
  g.fillStyle = C.wood; g.fillRect(1304, 549, 66, 3)
  for (const [x, y, r] of [[240, 560, 16], [262, 566, 10], [1560, 640, 22], [1520, 660, 13], [80, 820, 26]]) {
    g.fillStyle = '#8f8a86'; g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0, Math.PI, TAU); g.fill()
    g.fillStyle = '#a9a39d'; g.beginPath(); g.ellipse(x - r * 0.2, y - r * 0.3, r * 0.5, r * 0.22, 0, 0, TAU); g.fill()
  }
  // dock: posts, deck in perspective
  const { nl, nr, fl, fr } = DOCK
  g.fillStyle = C.woodDark
  for (let q = 0.15; q <= 1.001; q += 0.17) { for (const side of [0.06, 0.94]) { const [x, y] = dockPt(q, side); const ps = sc(y); g.fillRect(x - 2.2 * ps, y, 4.4 * ps, 26 * ps) } }
  g.fillStyle = C.wood; g.beginPath(); g.moveTo(nl[0], nl[1]); g.lineTo(nr[0], nr[1]); g.lineTo(fr[0], fr[1]); g.lineTo(fl[0], fl[1]); g.closePath(); g.fill()
  g.fillStyle = C.woodDark; g.beginPath(); g.moveTo(nl[0], nl[1]); g.lineTo(nr[0], nr[1]); g.lineTo(nr[0], nr[1] + 7); g.lineTo(nl[0], nl[1] + 7); g.closePath(); g.fill()
  g.beginPath(); g.moveTo(nl[0], nl[1]); g.lineTo(fl[0], fl[1]); g.lineTo(fl[0], fl[1] + 3.5); g.lineTo(nl[0], nl[1] + 7); g.closePath(); g.fill()
  g.strokeStyle = 'rgba(90,62,38,0.45)'; g.lineWidth = 1
  for (let q = 0; q <= 1; q += 0.045) { const a = dockPt(q, 0), b = dockPt(q, 1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke() }
  return c
}

// ═══════════════════════════════════════════════════════════════════════════
export const shorelineScene = {
  clean: true,
  setup({ rnd }) {
    const P = (o) => ({ skin: 0, hair: 0, ph: rnd() * TAU, ...o, s: o.s ?? sc(o.y) })
    // arm presets
    const holdUp = () => ({ b: [0.55, 1.55], f: [0.75, 1.5] })
    const cast = (t) => { const k = (Math.sin(t * 0.7) + 1) / 2; return { b: [0.2, 0.5], f: [0.4 + k * 1.2, 0.2] } }
    const lower = (t) => ({ b: [0.35, 0.6], f: [0.9, 0.15 + Math.sin(t * 0.5) * 0.05] })
    const sw = (t) => ({ b: [0.9, 0.7], f: [0.75, 0.55] })
    const d1 = dockPt(0.94, 0.5), d2 = dockPt(0.5, 0.22), d3 = dockPt(0.3, 0.82)
    const people = [
      // 1 Secchi disk — kneeling at the end of the dock
      P({ id: 1, x: d1[0], y: d1[1], face: -1, pose: 'kneel', top: '#1f8a8a', pants: '#2d3f55', vest: '#f28c28', hat: 'cap', hatCol: '#1d2f45', skin: 1, hair: 1, arms: lower, item: items.secchi }),
      // 9 grab sample — casting a bucket from the dock
      P({ id: 9, x: d2[0], y: d2[1], face: -1, top: '#c84b3c', pants: '#3b5577', hat: 'toque', hatCol: '#2f6c8a', skin: 3, arms: cast, item: items.bucket }),
      // 26 water temperature — thermometer on a cord off the dock's edge
      P({ id: 26, x: d3[0], y: d3[1], face: 1, pose: 'kneel', top: '#e0a63a', pants: '#2d3f55', skin: 4, hair: 4, hairStyle: 'bun', arms: lower, item: items.thermo }),
      // 25 pH — kneeling at the water's edge with indicator paper and vial
      P({ id: 25, x: 652, y: 600, face: -1, pose: 'kneel', top: '#c84b3c', pants: '#30424e', skin: 1, hair: 0, hairStyle: 'curly', arms: () => ({ b: [0.9, 1.1], f: [0.35, 0.1] }), item: items.strip }),
      // 12 eDNA — kneeling at the waterline with a sterile bag
      P({ id: 12, x: 214, y: 612, face: 1, pose: 'kneel', top: '#5b4a9a', pants: '#2f3842', skin: 2, hair: 5, hairStyle: 'pony', arms: lower, item: items.bag }),
      // 3 conductivity — wading with probe + meter
      P({ id: 3, x: 352, y: 584, face: 1, top: '#e8e4da', pants: '#4f5d3a', bib: true, skin: 4, hair: 3, hat: 'sun', arms: () => ({ b: [0.7, 1.0], f: [0.65, 0.1] }), item: items.probe, wade: 20 }),
      // 2 dissolved oxygen — wading, matching an ampoule to the colour chart
      P({ id: 2, x: 474, y: 580, face: -1, top: '#2f6c9a', pants: '#4f5d3a', bib: true, vest: '#c6f03a', skin: 2, hair: 2, hairStyle: 'bun', arms: holdUp, item: items.ampoule, wade: 20 }),
      // 4 turbidity tube — sighting down the tube on the sand
      P({ id: 4, x: 566, y: 690, face: 1, top: '#d9a441', pants: '#30424e', skin: 5, hair: 0, hairStyle: 'curly', pack: '#3d5a46', nod: 2.4, look: 0.6, arms: () => ({ b: [0.75, 1.2], f: [0.6, 1.0] }), item: items.tube }),
      // 17 bird count — binoculars toward the loon
      P({ id: 17, x: 872, y: 624, face: 1, top: '#3b7a4e', pants: '#5a5046', skin: 2, hair: 3, hat: 'sun', hatCol: '#cdb27a', arms: () => ({ b: [1.25, 1.75], f: [1.35, 1.65] }), item: items.binoc }),
      // 8 data station — logging readings at the laptop
      P({ id: 8, x: 1006, y: 708, face: -1, pose: 'sit', top: '#46505e', pants: '#2d3f55', skin: 3, hair: 0, hairStyle: 'short', arms: (t) => ({ b: [1.05, 0.45 + Math.sin(t * 9) * 0.04], f: [1.15, 0.4 + Math.sin(t * 11 + 1) * 0.04] }), noShadow: false }),
      // 11 transect — tape between two people
      P({ id: 11, x: 1190, y: 618, face: 1, top: '#f07a2a', pants: '#3a3a3a', vest: '#c6f03a', skin: 0, hair: 1, arms: () => ({ b: [0.15, 0.4], f: [0.6, 0.5] }), item: items.clip }),
      P({ id: 111, x: 1286, y: 790, face: -1, top: '#2a9ab0', pants: '#4a3a2c', skin: 4, hair: 4, hairStyle: 'long', arms: () => ({ b: [0.2, 0.3], f: [0.7, 0.4] }), item: items.reel }),
      // 5 kick-net — standing on the creek bank, reaching the net into the current
      P({ id: 5, x: 1402, y: 726, face: 1, pose: 'stand', top: '#7a2e2e', pants: '#4f5d3a', bib: true, hat: 'cap', hatCol: '#3a4a2a', skin: 1, hair: 4, arms: sw, item: items.bankNet }),
      // 16 photo log — camera at the creek mouth
      P({ id: 16, x: 1372, y: 664, face: -1, top: '#5b4a9a', pants: '#30424e', skin: 4, hair: 1, hairStyle: 'bun', arms: () => ({ b: [1.2, 1.7], f: [1.3, 1.6] }), item: (ctx, { head }) => { ctx.fillStyle = '#16191c'; ctx.beginPath(); ctx.roundRect(head[0] + 4, head[1] - 6, 11, 9, 2); ctx.fill(); ctx.fillStyle = '#3a4a5a'; ctx.beginPath(); ctx.arc(head[0] + 15, head[1] - 1.5, 3.4, 0, TAU); ctx.fill() } }),
      // 13 training — instructor + two new volunteers at the tent
      P({ id: 13, x: 650, y: 800, face: 1, top: '#1f8a8a', pants: '#2d3f55', vest: '#f28c28', hat: 'cap', hatCol: '#16879f', skin: 0, hair: 3, arms: (t) => ({ b: [0.25, 0.5], f: [1.05 + Math.sin(t * 0.9) * 0.15, 1.25] }), item: items.bottle }),
      P({ id: 131, x: 790, y: 806, face: -1, top: '#e0a63a', pants: '#3b5577', skin: 2, hair: 2, hairStyle: 'long', pack: '#7a3a2a', arms: () => ({ b: [0.1, 0.3], f: [0.55, 0.9] }), item: items.clip }),
      P({ id: 132, x: 842, y: 812, face: -1, top: '#c84b3c', pants: '#262c3a', skin: 5, hair: 0, hat: 'toque', hatCol: '#2f6c9a', arms: () => ({ b: [0.05, 0.25], f: [0.1, 0.35] }), nod: 1 }),
      // 18 community knowledge — an elder sharing with a youth on a bench
      // (sitting apart: the elder points out over the water while the young
      // volunteer writes it down)
      P({ id: 18, x: 360, y: 822, face: 1, pose: 'sit', top: '#7a2e2e', pants: '#3a3a3a', skin: 0, hair: 3, hairStyle: 'long', look: 0.5, arms: (t) => ({ b: [1.35, -0.55], f: [2.2 + Math.sin(t * 0.7) * 0.06, 0.02] }) }),
      P({ id: 181, x: 522, y: 824, s: sc(824) * 0.82, face: -1, pose: 'sit', top: '#2f9a6c', pants: '#30424e', skin: 2, hair: 1, hairStyle: 'short', hat: 'cap', hatCol: '#e07a2a', pack: '#3d5a46', arms: (t) => ({ b: [1.25, 1.0], f: [1.1, 1.35 + Math.sin(t * 7) * 0.05] }), item: items.clip, nod: 2 }),
    ]
    const geese = [[262, 712, 1], [300, 724, -1], [330, 706, 1], [214, 730, 1], [356, 734, -1]].map(([x, y, f]) => ({ x, y, f, ph: rnd() * TAU }))
    // volunteers on the move: walk a path, pause at each end, walk back
    const walkers = [
      // 22 shoreline cleanup — litter picker + bag, stops to pick up
      { id: 22, a: [96, 668], b: [430, 652], v: 22, ph: 3, item: items.picker, top: '#2f8a5a', pants: '#30424e', vest: '#c6f03a', skin: 3, hair: 2, hairStyle: 'pony', hat: 'sun', hatCol: '#d9c08c', bendAtStop: true },
      // 23 samples on ice — carrying the cooler from the dock to the station
      { id: 23, a: [1112, 606], b: [1046, 704], v: 16, ph: 0, item: items.cooler, top: '#2a5d8a', pants: '#3a3a3a', skin: 1, hair: 0, hat: 'cap', hatCol: '#7a2e2e' },
    ]
    return {
      bg: bake(rnd), people, geese, walkers, active: null,
      acq: new Float32Array(TP.length).fill(-99), seen: new Set(),
      tour: { i: -1, at: -99 }, hoverSince: { i: null, t: 0 },
      clouds: [[200, 90, 1], [760, 60, 0.8], [1340, 120, 1.1]],
    }
  },

  draw(ctx, t, dt, s, env) {
    const p = env.pointer
    ctx.drawImage(s.bg, 0, 0, VW, VH)

    // ── sun: banded disc (warm gold → coral) with a slow breathing bloom ──
    {
      const { x: SX, y: SY, r: SR } = SUN, br = 1 + Math.sin(t * 0.8) * 0.04
      const bloom = ctx.createRadialGradient(SX, SY, SR * 0.6, SX, SY, SR * 3.4 * br)
      bloom.addColorStop(0, 'rgba(255,214,170,0.55)'); bloom.addColorStop(0.35, 'rgba(255,150,170,0.16)'); bloom.addColorStop(1, 'rgba(255,150,170,0)')
      ctx.fillStyle = bloom; ctx.beginPath(); ctx.arc(SX, SY, SR * 3.4 * br, 0, TAU); ctx.fill()
      // the disc is drawn on its own small layer so its light slits show
      // the sky behind them (not holes through the whole canvas)
      const L = s.sunLayer || (s.sunLayer = document.createElement('canvas'))
      const k = 2, D = Math.ceil(SR * 2 * k)
      if (L.width !== D) { L.width = D; L.height = D }
      const g = L.getContext('2d')
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, D, D); g.scale(k, k)
      g.globalCompositeOperation = 'source-over'
      const disc = g.createLinearGradient(0, 0, 0, SR * 2)
      disc.addColorStop(0, '#fff6d8'); disc.addColorStop(0.45, '#ffd08a'); disc.addColorStop(1, '#ff8fa8')
      g.fillStyle = disc; g.beginPath(); g.arc(SR, SR, SR, 0, TAU); g.fill()
      g.globalCompositeOperation = 'destination-out'
      for (let n = 0; n < 6; n++) {
        const u = ((n / 6) + t * 0.05) % 1
        g.fillRect(0, SR + u * SR, SR * 2, 0.8 + u * 4)
      }
      ctx.drawImage(L, SX - SR, SY - SR, SR * 2, SR * 2)
    }
    // ── water light: shimmering sun path + drifting cyan glints ──
    {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 34; i++) {
        const y = HZ + 5 + i * 8, k = i / 34
        const w = (26 + i * 4.2) * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.6 + i * 1.7)))
        const x = SUN.x - w / 2 + Math.sin(t * 0.7 + i * 2.1) * (6 + k * 14)
        ctx.fillStyle = `rgba(255,224,190,${(0.34 * (1 - k)).toFixed(3)})`
        ctx.fillRect(x, y, w, 1.6 + k * 1.4)
      }
      for (let i = 0; i < 26; i++) {
        const y = HZ + 14 + ((i * 53) % 250), x = ((i * 389 + t * (10 + (i % 5) * 4)) % (VW + 100)) - 50
        if (y > shoreY(x) - 10) continue
        const a = Math.max(0, Math.sin(t * 1.3 + i * 2.3))
        if (a < 0.2) continue
        ctx.fillStyle = `rgba(${CY},${(0.35 * a).toFixed(3)})`
        ctx.fillRect(x, y, 14 + (y - HZ) * 0.08, 1.2)
      }
      ctx.restore()
    }

    // clouds drifting
    for (const [cx0, cy, k] of s.clouds) {
      const cx = ((cx0 + t * 6 * k) % (VW + 400)) - 200
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.beginPath(); ctx.ellipse(cx, cy, 70 * k, 16 * k, 0, 0, TAU); ctx.ellipse(cx - 30 * k, cy - 8 * k, 34 * k, 18 * k, 0, 0, TAU); ctx.ellipse(cx + 26 * k, cy - 12 * k, 28 * k, 20 * k, 0, 0, TAU); ctx.fill()
    }
    // gulls
    ctx.strokeStyle = '#f4f6f8'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const gx = ((i * 520 + t * (18 + i * 4)) % (VW + 200)) - 100, gy = 140 + i * 34 + Math.sin(t * 0.8 + i) * 10, fl = Math.sin(t * 5 + i) * 5
      ctx.beginPath(); ctx.moveTo(gx - 12, gy - fl); ctx.quadraticCurveTo(gx - 5, gy - 6, gx, gy); ctx.quadraticCurveTo(gx + 5, gy - 6, gx + 12, gy - fl); ctx.stroke()
    }
    // water motion: drifting highlight dashes, denser toward the shore
    for (let i = 0; i < 70; i++) {
      const y = HZ + 8 + ((i * 37) % 280), k = (y - HZ) / 300
      const x = ((i * 211 + t * (6 + k * 10)) % (VW + 120)) - 60
      if (y > shoreY(x) - 6) continue
      ctx.fillStyle = `rgba(255,255,255,${(0.16 + 0.14 * Math.sin(t * 1.5 + i)).toFixed(3)})`
      ctx.fillRect(x, y, 10 + k * 26, 1.4 + k)
    }
    // shoreline: incoming wavelet + swash foam
    {
      const run = (x) => 3 + 4 * (0.5 + 0.5 * Math.sin(t * 0.9 + x * 0.008))
      ctx.fillStyle = 'rgba(255,255,255,0.32)'
      ctx.beginPath(); ctx.moveTo(0, shoreY(0) - 10)
      for (let x = 0; x <= VW; x += 10) ctx.lineTo(x, shoreY(x) - 10)
      for (let x = VW; x >= 0; x -= 10) ctx.lineTo(x, shoreY(x) + run(x) - 2)
      ctx.closePath(); ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.4
      ctx.beginPath(); for (let x = 0; x <= VW; x += 8) { const y = shoreY(x) + run(x) - 2; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y) } ctx.stroke()
      const k = (t * 0.25) % 1
      ctx.strokeStyle = `rgba(255,255,255,${(0.5 * Math.sin(k * Math.PI)).toFixed(3)})`; ctx.lineWidth = 1.6
      ctx.beginPath(); for (let x = 0; x <= VW; x += 10) { const y = shoreY(x) - 34 + k * 26 + Math.sin(x * 0.02) * 2; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y) } ctx.stroke()
    }
    // creek flow sparkle
    ctx.strokeStyle = 'rgba(230,248,250,0.6)'; ctx.lineWidth = 1.6; ctx.setLineDash([8, 18]); ctx.lineDashOffset = t * 26
    ctx.beginPath(); ctx.moveTo(CREEK[0][0] - 6, CREEK[0][1]); for (let i = 1; i < CREEK.length; i++) ctx.lineTo(CREEK[i][0] - 6, CREEK[i][1]); ctx.stroke(); ctx.setLineDash([])

    // ── far water: research vessel, buoy, canoe, loon, reeds, turtle ──
    const pos = {}
    boatResearch(ctx, 1040, 372, 0.62, t); pos[7] = { x: 1000, y: 380, r: 46 }
    buoy(ctx, 824, 418, 0.72, t); pos[6] = { x: 824, y: 400, r: 30 }
    kayak(ctx, ((t * 9 + 300) % (VW + 200)) - 100, 338, 0.42, t)
    { // a fish jumps somewhere on the lake every few seconds
      const n = Math.floor(t / 5), u = (t % 5) / 1.1
      const fx = 640 + ((n * 733) % 760), fy = 392 + ((n * 197) % 80)
      if (u < 1) {
        const x = fx + (u - 0.5) * 44, y = fy - Math.sin(u * Math.PI) * 26, ang = Math.atan2(-Math.cos(u * Math.PI) * 26 * Math.PI, 44)
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang)
        ctx.fillStyle = '#b9c6cc'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 2.6, 0, 0, TAU); ctx.fill()
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-11, -3); ctx.lineTo(-11, 3); ctx.fill(); ctx.restore()
      }
      for (const [rx, k] of [[fx - 22, u], [fx + 22, u - 1]]) if (k > 0 && k < 1.4) {
        ctx.strokeStyle = `rgba(255,255,255,${(0.8 * (1 - k / 1.4)).toFixed(3)})`; ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.ellipse(rx, fy, 4 + k * 16, 1.2 + k * 3.4, 0, 0, TAU); ctx.stroke()
      }
    }
    {
      const cx = 700 + Math.sin(t * 0.1) * 18, cy = 452
      const an = { x: cx + 6, y: cy - 6, s: 0.5, face: 1, pose: 'sit', top: '#3b7a4e', pants: '#30424e', skin: 2, hair: 1, hat: 'cap', hatCol: '#5a3a2a', noShadow: true, ph: 1, arms: () => ({ b: [0.9, 0.6], f: [1.2, 0.3] }) }
      figure(ctx, an, t)
      canoe(ctx, cx, cy, 0.55, t)
      // rod and line
      ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx + 18, cy - 36); ctx.lineTo(cx + 52, cy - 62); ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(cx + 52, cy - 62); ctx.quadraticCurveTo(cx + 70, cy - 40, cx + 74, cy + 2); ctx.stroke()
      ctx.fillStyle = '#e04a2a'; ctx.beginPath(); ctx.arc(cx + 74, cy + 2, 2, 0, TAU); ctx.fill()
      pos[15] = { x: cx + 10, y: cy - 16, r: 34 }
    }
    { const lx = 1250 + Math.sin(t * 0.08) * 40; loon(ctx, lx, 438, 0.9, t); pos[14] = { x: lx + 4, y: 428, r: 24 } }
    heron(ctx, 1132, 550, 0.68, t); pos[24] = { x: 1132, y: 524, r: 26 }
    reeds(ctx, 1240, 566, 0.9, t, 11); reeds(ctx, 1186, 572, 0.75, t, 7); pos[19] = { x: 1222, y: 540, r: 36 }
    for (let i = 0; i < 3; i++) { // dragonflies over the weed bed
      const x = 1214 + Math.sin(t * 1.3 + i * 2.1) * 46 + Math.sin(t * 3.7 + i) * 6, y = 498 + Math.sin(t * 1.9 + i * 3) * 20
      ctx.fillStyle = 'rgba(230,245,255,0.6)'; const fl = Math.abs(Math.sin(t * 40 + i)) * 2 + 1
      ctx.beginPath(); ctx.ellipse(x - 1, y - fl, 5, 1.6, -0.3, 0, TAU); ctx.ellipse(x + 2, y - fl, 5, 1.6, 0.3, 0, TAU); ctx.fill()
      ctx.strokeStyle = i ? '#1f6f8b' : '#3a7a2a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 5, y); ctx.stroke()
    }
    { ctx.save(); ctx.translate(1342, 548); ctx.fillStyle = '#2e4a32'; ctx.beginPath(); ctx.ellipse(0, -4, 11, 5.5, 0, Math.PI, TAU); ctx.fill(); ctx.fillStyle = '#c8a030'; ctx.fillRect(-10, -4.5, 20, 1.4); ctx.fillStyle = '#3a4a2a'; ctx.beginPath(); ctx.arc(12, -5, 3, 0, TAU); ctx.fill(); ctx.restore(); pos[21] = { x: 1342, y: 548, r: 22 } }

    // drone survey with a scan cone down to the water
    {
      const dx = 760 + Math.sin(t * 0.12) * 300, dy = 178 + Math.sin(t * 0.9) * 4
      const g = ctx.createLinearGradient(0, dy, 0, 470)
      g.addColorStop(0, `rgba(${CY},0.22)`); g.addColorStop(1, `rgba(${CY},0.02)`)
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(dx - 4, dy + 8); ctx.lineTo(dx + 4, dy + 8); ctx.lineTo(dx + 70, 470); ctx.lineTo(dx - 70, 470); ctx.closePath(); ctx.fill()
      ctx.strokeStyle = `rgba(${CY},0.5)`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(dx, 470, 70, 8, 0, 0, TAU); ctx.stroke()
      drone(ctx, dx, dy, 0.9, t); pos[10] = { x: dx, y: dy, r: 28 }
    }

    // ── stations & props (back to front) ──
    table(ctx, 980, 712, sc(712), 70)
    { // laptop, case and uplink mast at the data station
      const ss = sc(712)
      ctx.save(); ctx.translate(980, 712); ctx.scale(ss, ss)
      ctx.fillStyle = '#2a2e34'; ctx.save(); ctx.translate(-2, -45); ctx.rotate(-0.25); ctx.fillRect(-18, -20, 3, 20); ctx.restore()
      ctx.fillStyle = '#2a2e34'; ctx.fillRect(-20, -47, 26, 3)
      ctx.fillStyle = `rgba(${CY},0.8)`; ctx.save(); ctx.translate(-2, -45); ctx.rotate(-0.25); ctx.fillRect(-16.6, -19, 1.4, 17); ctx.restore()
      ctx.fillStyle = '#d24a2a'; ctx.beginPath(); ctx.roundRect(10, -58, 22, 14, 2); ctx.fill()
      ctx.save(); ctx.translate(-2, -45); ctx.rotate(-0.25)
      for (let k = 0; k < 4; k++) { const w = 2 + 8 * ((Math.sin(t * 2 + k * 1.7) + 1) / 2); ctx.fillStyle = 'rgba(122,245,255,0.75)'; ctx.fillRect(-15, -17 + k * 4, w * 0.12, 1.4) }
      ctx.restore()
      ctx.fillStyle = '#9aa5ad'; ctx.fillRect(-46, -120, 2.4, 120)
      const on = (t % 1.6) < 0.2; ctx.fillStyle = on ? '#7af5ff' : '#2a6a74'; ctx.beginPath(); ctx.arc(-44.8, -122, 3.4, 0, TAU); ctx.fill()
      if (on) { ctx.strokeStyle = `rgba(${CY},0.5)`; ctx.lineWidth = 1.2; for (let k = 1; k < 3; k++) { ctx.beginPath(); ctx.arc(-44.8, -122, 6 * k, -1.2, -0.2); ctx.stroke(); ctx.beginPath(); ctx.arc(-44.8, -122, 6 * k, Math.PI + 0.2, Math.PI + 1.2); ctx.stroke() } }
      ctx.restore()
      pos[8] = { x: 990, y: 680, r: 46 }
    }
    // transect tape (11) from the waterline up the beach
    {
      const a = [1204, 600], b = [1278, 776]
      ctx.strokeStyle = '#f2d030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke()
      for (let k = 1; k < 5; k++) { const x = lerp(a[0], b[0], k / 5), y = lerp(a[1], b[1], k / 5), ss = sc(y); ctx.fillStyle = '#5a4a3a'; ctx.fillRect(x - 1, y - 22 * ss, 2, 22 * ss); ctx.fillStyle = '#ff5a2a'; ctx.fillRect(x + 1, y - 22 * ss, 10 * ss, 6 * ss) }
      pos[11] = { x: 1240, y: 690, r: 60 }
    }
    // geese (20)
    for (const g of s.geese) goose(ctx, g.x, g.y, 0.8, g.f, t, g.ph)
    pos[20] = { x: 286, y: 706, r: 64 }

    // people, painted far → near; waders get water over their legs
    const moving = s.walkers.map(w => {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), T = L / w.v, PAUSE = 2.6, P = 2 * T + 2 * PAUSE
      const m = (t + w.ph * 7) % P
      let u, dir = 1, go = true
      if (m < T) u = m / T
      else if (m < T + PAUSE) { u = 1; go = false }
      else if (m < 2 * T + PAUSE) { u = 1 - (m - T - PAUSE) / T; dir = -1 }
      else { u = 0; go = false; dir = -1 }
      const x = lerp(w.a[0], w.b[0], u), y = lerp(w.a[1], w.b[1], u)
      const face = Math.sign(w.b[0] - w.a[0]) * dir || 1
      const wp = m * w.v * 0.12
      const bend = !go && w.bendAtStop
      const fig = { ...w, x, y, s: sc(y), face, walk: go ? wp : null, pose: bend ? 'kneel' : 'stand',
        arms: () => go ? { b: [Math.sin(wp) * 0.38, 0.3], f: [w.item === items.cooler ? 0.08 : 0.5, 0.1] } : bend ? { b: [0.4, 0.3], f: [0.9, 0.1] } : { b: [0.1, 0.3], f: [0.15, 0.1] } }
      pos[w.id] = { x, y: y - 55 * fig.s, r: 40 * fig.s }
      return fig
    })
    const order = s.people.concat(moving).sort((a, b) => a.y - b.y)
    for (const pr of order) {
      if (pr.id === 13) { tent(ctx, 745, 812, sc(812)); table(ctx, 712, 806, sc(806), 96); kitOnTable(ctx, 712, 806, sc(806), t) }
      if (pr.id === 18) bench(ctx, 441, 826, sc(826))
      if (pr.id === 8) { const ss = pr.s; ctx.strokeStyle = '#5a636b'; ctx.lineWidth = 2.4 * ss; ctx.beginPath(); ctx.moveTo(pr.x - 10 * ss, pr.y); ctx.lineTo(pr.x + 8 * ss, pr.y - 24 * ss); ctx.moveTo(pr.x + 8 * ss, pr.y); ctx.lineTo(pr.x - 10 * ss, pr.y - 24 * ss); ctx.stroke(); ctx.fillStyle = '#2f5d86'; ctx.fillRect(pr.x - 13 * ss, pr.y - 27 * ss, 24 * ss, 4 * ss) }
      if (pr.wade) {
        // wading: cut the figure at the waterline so the real water shows below
        const wy = pr.y - pr.wade * pr.s * 1.2 - (pr.id === 5 ? 0 : 6)
        ctx.save(); ctx.beginPath(); ctx.rect(pr.x - 120, 0, 240, wy); ctx.clip()
        figure(ctx, { ...pr, noShadow: true }, t); ctx.restore()
        waterLine(ctx, pr.x, wy, 15 * pr.s, t + pr.ph)
      } else figure(ctx, pr, t)
    }
    // people: where each activity's marker sits
    const at = (id, dy = 55, r = 40) => { const pr = s.people.find(q => q.id === id); return { x: pr.x, y: pr.y - dy * pr.s, r: r * pr.s } }
    Object.assign(pos, { 1: at(1, 40), 9: at(9), 12: at(12, 36), 3: at(3), 2: at(2), 4: at(4), 17: at(17), 25: at(25, 45), 26: at(26, 40), 5: at(5, 50, 50), 16: at(16), 13: { x: 745, y: 740, r: 84 }, 18: { x: 441, y: 790, r: 40 } })

    // ═══ FIELD-GUIDE LAYER ═══
    const v = env.view || { x0: 0, y0: 0, x1: VW, y1: VH }, narrow = v.x1 - v.x0 < 900
    const tps = TP.map(tp => ({ tp, ...(pos[tp.n] || { x: -999, y: -999, r: 0 }) }))
    // uplinks to the data station
    {
      const st = pos[8]
      ctx.save(); ctx.setLineDash([3, 7]); ctx.strokeStyle = `rgba(${CY},0.28)`; ctx.lineWidth = 1
      const links = [1, 2, 3, 4, 5, 6, 7, 9, 12, 25, 26]
      ctx.beginPath(); for (const n of links) { const q = pos[n]; ctx.moveTo(q.x, q.y); ctx.lineTo(st.x, st.y) } ctx.stroke(); ctx.setLineDash([])
      links.forEach((n, i) => { const q = pos[n], u = (t * 0.3 + i * 0.37) % 1; ctx.fillStyle = `rgba(${CY},${(0.95 * Math.sin(u * Math.PI)).toFixed(3)})`; ctx.fillRect(lerp(q.x, st.x, u) - 1.6, lerp(q.y, st.y, u) - 1.6, 3.2, 3.2) })
      ctx.restore()
    }
    // labels drift on in a slow left-to-right wave (nothing drawn for the wave itself)
    const SW = 11, swx = ((t % SW) / SW) * (VW + 300) - 150
    tps.forEach((q, i) => { if (Math.abs(q.x - swx) < 6) s.acq[i] = t })
    // pointer
    const HIT = 44
    if (p.click) {
      let hit = null, best = HIT * HIT * 1.6
      tps.forEach((q, i) => { const d2 = (p.click.x - q.x) ** 2 + (p.click.y - q.y) ** 2; if (d2 < best) { best = d2; hit = i } })
      s.active = s.active === hit ? null : hit; p.click = null
    }
    let hover = null
    if (p.inside) { let best = HIT * HIT; tps.forEach((q, i) => { const d2 = (p.x - q.x) ** 2 + (p.y - q.y) ** 2; if (d2 < best) { best = d2; hover = i } }) }
    if (hover !== s.hoverSince.i) s.hoverSince = { i: hover, t }
    else if (hover != null && t - s.hoverSince.t > 0.5) s.seen.add(hover)
    if (s.active != null) s.seen.add(s.active)
    // auto tour: when nobody is exploring, step through what's on screen
    const idle = s.active == null && hover == null && (!p.inside || performance.now() - (p.moved || 0) > 6000)
    const TOUR = 5.5
    if (!idle) s.tour.i = -1
    else if (s.tour.i < 0 || t - s.tour.at > TOUR) {
      const onScreen = (q) => q.x > v.x0 + 50 && q.x < v.x1 - 50 && q.y > v.y0 + 90 && q.y < v.y1 - 60 && !(narrow ? q.y < v.y0 + 500 : (q.x < 680 && q.y < 480))
      const cand = tps.map((q, i) => i).filter(i => onScreen(tps[i]))
      if (cand.length) {
        const unseen = cand.filter(i => !s.seen.has(i)), pool = unseen.length ? unseen : cand
        const k = pool.findIndex(i => i > s.tour.i)
        s.tour = { i: pool[k < 0 ? 0 : k], at: t }
        s.seen.add(s.tour.i)
      }
    }
    // markers: a soft glowing numbered pin floating over each activity
    ctx.save()
    tps.forEach((q, i) => {
      const since = t - s.acq[i], on = i === hover || i === s.active || i === s.tour.i, lit = since < 1.8
      const col = on ? MG : CY, bob = Math.sin(t * 1.6 + i * 0.9) * 2
      const px = q.x, py = q.y - Math.max(14, q.r) - 20 + bob, pr = on ? 11 : 8.5
      if (on) { // gentle light around the activity itself
        ctx.globalCompositeOperation = 'lighter'
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, Math.max(30, q.r * 1.5))
        g.addColorStop(0, `rgba(${col},0.16)`); g.addColorStop(1, `rgba(${col},0)`)
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(30, q.r * 1.5), 0, TAU); ctx.fill()
        ctx.globalCompositeOperation = 'source-over'
      }
      const glow = ctx.createRadialGradient(px, py, 0, px, py, pr * 2.6)
      glow.addColorStop(0, `rgba(${col},${on ? 0.45 : lit ? 0.35 : 0.2})`); glow.addColorStop(1, `rgba(${col},0)`)
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(px, py, pr * 2.6, 0, TAU); ctx.fill()
      // water-drop badge, point down toward the activity
      dropPath(ctx, px, py, pr)
      ctx.fillStyle = 'rgba(7,10,26,0.9)'; ctx.fill()
      ctx.strokeStyle = `rgb(${col})`; ctx.lineWidth = on ? 2 : 1.4; ctx.stroke()
      ctx.fillStyle = on ? '#ffffff' : `rgb(${col})`; ctx.font = `700 ${on ? 9.5 : 8}px ${FUT}`; ctx.textAlign = 'center'
      ctx.fillText(String(q.tp.n), px, py + (on ? 3.4 : 2.9)); ctx.textAlign = 'left'
      if (lit && !on) {
        const a = Math.min(1, (1.8 - since) / 0.5)
        ctx.font = `700 10px ${FUT}`
        const w = ctx.measureText(q.tp.title).width + 16, ly = py - 8.5
        let lx = px + pr + 6; if (lx + w > v.x1 - 60) lx = px - pr - 6 - w
        ctx.globalAlpha = a
        ctx.fillStyle = 'rgba(7,10,26,0.86)'; cutRect(ctx, lx, ly, w, 17, 5); ctx.fill()
        ctx.fillStyle = `rgb(${CY})`; ctx.fillRect(lx, ly, 2.4, 17)
        ctx.fillText(q.tp.title, lx + 9, ly + 12)
        ctx.globalAlpha = 1
      }
    })
    ctx.restore()
    // uplink trail ("Enter the platform")
    if (trailT >= 0) {
      trailT += dt
      const st = pos[8], bu = pos[6]
      if (trailT < 1.1) {
        const q = clamp(trailT / 1.1, 0, 1), e = q * q * (3 - 2 * q)
        ctx.strokeStyle = `rgba(${CY},0.95)`; ctx.lineWidth = 2.6
        ctx.beginPath(); ctx.moveTo(st.x, st.y); ctx.lineTo(lerp(st.x, bu.x, e), lerp(st.y, bu.y, e)); ctx.stroke()
      } else if (trailT < 2.1) {
        const q = trailT - 1.1
        ctx.strokeStyle = `rgba(${MG},${(0.85 * (1 - q)).toFixed(3)})`; ctx.lineWidth = 2
        ctx.beginPath(); ctx.arc(bu.x, bu.y, 14 + q * 80, 0, TAU); ctx.stroke()
      } else trailT = -1
    }
    // field-guide panel: what's here + how much you've explored
    const hy = narrow ? v.y1 - 80 - 110 : v.y0 + 92
    {
      const W = 300, H = 80
      const hx = narrow ? (v.x0 + v.x1 - W) / 2 : v.x1 - W - 50
      ctx.fillStyle = 'rgba(7,10,26,0.8)'; ctx.strokeStyle = `rgba(${CY},0.5)`; ctx.lineWidth = 1
      cutRect(ctx, hx, hy, W, H, 10); ctx.fill(); ctx.stroke()
      ctx.fillStyle = `rgb(${MG})`; ctx.fillRect(hx, hy, 3, H - 10)
      ctx.font = `700 10.5px ${FUT}`; ctx.fillText('FIELD GUIDE // SHORELINE', hx + 14, hy + 19)
      ctx.fillStyle = '#d6def6'; ctx.font = `600 11px ${MONO}`
      ctx.fillText(`${String(s.seen.size).padStart(2, '0')} / ${TP.length} EXPLORED`, hx + 14, hy + 37)
      const segW = (W - 28) / TP.length
      for (let i = 0; i < TP.length; i++) { ctx.fillStyle = s.seen.has(i) ? `rgb(${CY})` : 'rgba(120,140,190,0.25)'; ctx.fillRect(hx + 14 + i * segW, hy + 45, segW - 2, 5) }
      ctx.fillStyle = '#9aa6d2'
      ctx.fillText(s.seen.size === TP.length ? 'ALL ACTIVITIES EXPLORED' : s.tour.i >= 0 && !env.still ? 'AUTO TOUR · HOVER TO TAKE OVER' : 'HOVER OR TAP ANYONE', hx + 14, hy + 68)
    }
    const show = s.active != null ? s.active : hover != null ? hover : s.tour.i >= 0 ? s.tour.i : null
    const area = narrow ? { x0: v.x0 + 10, y0: v.y0 + 490, x1: v.x1 - 10, y1: hy - 12 } : { x0: v.x0 + 20, y0: v.y0 + 80, x1: v.x1 - 64, y1: v.y1 - 30 }
    if (show != null) infoCard(ctx, tps[show].tp, tps[show].x, tps[show].y, area, show === s.tour.i && hover == null && s.active == null ? (t - s.tour.at) / TOUR : -1, narrow ? null : { x1: 680, y1: 480 })
  },
}

// the training kit laid out on the table
function kitOnTable(ctx, x, y, s, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
  ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.roundRect(-40, -58, 22, 14, 2); ctx.fill()
  ctx.fillStyle = '#1d2f45'; ctx.fillRect(-36, -55, 14, 5)
  ctx.fillStyle = 'rgba(214,236,246,0.85)'; ctx.fillRect(-10, -76, 5, 32)
  ctx.fillStyle = '#f6f6f2'; ctx.beginPath(); ctx.ellipse(10, -46, 11, 2.6, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#16181a'; ctx.beginPath(); ctx.moveTo(10, -46); ctx.ellipse(10, -46, 11, 2.6, 0, 0, Math.PI / 2); ctx.closePath(); ctx.fill()
  for (let k = 0; k < 3; k++) { ctx.fillStyle = 'rgba(220,240,250,0.9)'; ctx.fillRect(26 + k * 7, -58, 5, 13); ctx.fillStyle = '#2c7cb8'; ctx.fillRect(26 + k * 7, -60, 5, 3) }
  ctx.restore()
}
