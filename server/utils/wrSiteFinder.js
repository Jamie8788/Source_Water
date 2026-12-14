// ── wrSiteFinder: work out WHICH Water Rangers site(s) a question is about ───
//
// Pure functions over the cached locations list (~10k sites, refreshed daily),
// so lookups cost no Water Rangers API calls and take a few milliseconds.
//
//   findSitesByName(question, locations)  → [{ loc, score }] best matches
//   findRegion(question)                  → { name, lat, lng, km } | null
//   sitesNear(region, locations, opts)    → locations within the radius
//   wantsData(question)                   → true if the question is about readings
//
// Conservative by design: a site is only "found" when every distinctive word
// of its name appears in the question, so ordinary sentences don't trigger
// random sites. When several sites tie (e.g. "Davignon" → 4 sites) we return
// them all and let the answer compare them or ask which one.

const norm = (s) => String(s || '').toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/\bste?\.?\s/g, m => m.replace('.', ''))
  .replace(/[^a-z0-9]+/g, ' ').trim()

// Generic words that appear in thousands of site names; they can support a
// match but never make one on their own.
const GENERIC = new Set(('creek river lake pond bay beach park road rd st street ave avenue drive dr lane ln bridge site station ' +
  'at the of on in near by and to from upstream downstream up down outlet inlet mouth dock launch boat public access trail ' +
  'north south east west n s e w side shore shoreline point island marsh wetland stream brook falls dam culvert hwy highway ' +
  'location sample sampling area main old new upper lower middle little big great 1 2 3 4 5 6 7 8 9 0 lot plan front back ' +
  'water home my our test site1 site2 a an with for into over under off via per near your their its is are was ' +
  'can you me tell what about this that any some all').split(/\s+/))

// Short, common English words that are also site names — never match alone.
const TOO_COMMON = new Set(('this that here there what which where when how many much data site sites reading readings level ' +
  'test tests show tell about any some find spike trend change changed algae ph oxygen temperature conductivity ' +
  'clear clean good bad high low summer winter spring fall autumn season seasonal today local nearby healthy warm cold ' +
  'swim swimming fish fishing drink drinking safe quality weather rain storm').split(/\s+/))

function tokens(s) { return norm(s).split(' ').filter(Boolean) }

function findSitesByName(question, locations, { max = 4 } = {}) {
  const qn = ' ' + norm(question) + ' '
  const qTok = new Set(tokens(question))
  const qList = tokens(question)
  // "<name> <water-body>" pairs in the question, e.g. "clark creek".
  const qPairs = []
  qList.forEach((t, i) => { if (WATERBODY.has(qList[i + 1]) && !GENERIC.has(t) && t.length > 2) qPairs.push([t, qList[i + 1]]) })
  const out = []
  for (const loc of locations || []) {
    const name = loc?.name
    if (!name) continue
    const nt = tokens(name)
    if (!nt.length) continue
    const key = nt.filter(t => !GENERIC.has(t) && t.length > 2)
    const fullHit = nt.length >= 2 && qn.includes(' ' + nt.join(' ') + ' ')
    if (!key.length && !fullHit) continue
    // Exact word or simple plural only — prefix "fuzzy" matching turned
    // "water" into "Waterbrook Road" and "summery" into "Summerstown".
    const hitKey = key.filter(t => qTok.has(t) || (t.length >= 6 && (qTok.has(t + 's') || (t.endsWith('s') && qTok.has(t.slice(0, -1))))))
    if (!fullHit) {
      if (hitKey.length < key.length) continue                 // every distinctive word must appear
      if (key.length === 1 && TOO_COMMON.has(key[0])) continue  // "Algae", "Test" etc.
    }
    const genericHits = nt.filter(t => GENERIC.has(t) && qTok.has(t)).length
    const score = (fullHit ? 3 : 0) + hitKey.length * 2 + genericHits * 0.5 + (hitKey.join('').length / 20)
    // Weak: one shared word, but the question says "Clark Creek" and this
    // site ("Point Clark") isn't a creek.
    const weak = !fullHit && key.length === 1 && qPairs.some(([t, w]) => t === key[0] && !nt.includes(w))
    out.push({ loc, score, weak })
  }
  out.sort((a, b) => b.score - a.score || String(b.loc.last_observation_at || '').localeCompare(String(a.loc.last_observation_at || '')))
  if (!out.length || out.every(o => o.weak)) {
    const ph = directionFilter(qTok, phraseMatches(qList, locations))
    if (ph.length) {
      // A small same-name group ("East Davignon …") is likely the same water
      // body, so include it; a big one ("Clark …" parks, avenues) is not.
      const rare = directionFilter(qTok, rareWordMatches(qTok, locations, max * 2, qList))
      const extra = rare.length <= 4 ? rare.filter(r => !ph.some(p => p.loc === r.loc)) : []
      return [...ph, ...extra].slice(0, max)
    }
    if (!out.length) return directionFilter(qTok, rareWordMatches(qTok, locations, max * 2, qList)).slice(0, max)
  }
  // Keep only near-best matches (a clearly better match wins outright).
  const best = out[0].score
  return out.filter(o => o.score >= best - 0.75).slice(0, max)
}

// Site names that contain the question's water-body phrase: "cold water
// creek", "fort creek", "lake superior". The longest phrase that hits wins.
function phraseMatches(qList, locations) {
  const cands = []
  qList.forEach((w, i) => {
    if (!WATERBODY.has(w)) return
    for (let n = 3; n >= 1; n--) {
      if (i - n < 0) continue
      const pre = qList.slice(i - n, i)
      // Three-word phrases ("cold water creek") are specific enough even with
      // a common word; two-word ones ("summer lake") need a distinctive word.
      if (pre.some(t => !GENERIC.has(t) && (n >= 2 || !TOO_COMMON.has(t)) && t.length > 2)) cands.push([...pre, w])
    }
    const nx = qList[i + 1]
    if (nx && !GENERIC.has(nx) && !TOO_COMMON.has(nx) && nx.length > 2) cands.push([w, nx])
  })
  cands.sort((a, b) => b.length - a.length)
  const names = (locations || []).filter(l => l?.name).map(l => [l, ' ' + tokens(l.name).join(' ') + ' '])
  for (const c of cands) {
    const ph = ' ' + c.join(' ') + ' '
    const hit = names.filter(([, n]) => n.includes(ph)).map(([l]) => l)
    if (hit.length && hit.length <= 12) {
      return hit.sort((a, b) => String(b.last_observation_at || '').localeCompare(String(a.last_observation_at || '')))
        .map(loc => ({ loc, score: 2, partial: true }))
    }
  }
  return []
}

// "East Davignon" must not pull in "West Davignon" sites: when the question
// names a direction, drop sites whose name carries a different one.
const DIRS = { east: 'east', e: 'east', west: 'west', w: 'west', north: 'north', n: 'north', south: 'south', s: 'south', upper: 'upper', lower: 'lower' }
function directionFilter(qTok, list) {
  const qd = new Set([...qTok].filter(t => t.length > 1 && DIRS[t]).map(t => DIRS[t]))
  if (!qd.size) return list
  return list.filter(o => {
    const nd = tokens(o.loc?.name || o.name || '').filter(t => t.length > 1 && DIRS[t]).map(t => DIRS[t])
    return !nd.length || nd.some(d => qd.has(d))
  })
}

// Second pass for partial names ("davignon creek"): a distinctive word that
// appears in only a handful of site names identifies that small group.
let rareIndex = { src: null, map: null }
function tokenIndex(locations) {
  if (rareIndex.src === locations) return rareIndex.map
  const map = new Map()
  for (const loc of locations || []) for (const t of new Set(tokens(loc?.name))) {
    if (GENERIC.has(t) || TOO_COMMON.has(t) || t.length < 5 || /^\d/.test(t)) continue
    const a = map.get(t); if (a) a.push(loc); else map.set(t, [loc])
  }
  rareIndex = { src: locations, map }
  return map
}
// A partial name only counts when it is used like a place name: right next to
// a water-body word ("Davignon Creek", "Lake Superior", "St. Marys River").
const WATERBODY = new Set('creek river lake pond bay brook stream beach marsh island harbour harbor channel inlet outlet falls'.split(' '))
function rareWordMatches(qTok, locations, max, qList) {
  const idx = tokenIndex(locations)
  let best = null
  for (const t of qTok) {
    if (t.length < 5 || GENERIC.has(t) || TOO_COMMON.has(t)) continue
    const i = qList.indexOf(t)
    if (!(WATERBODY.has(qList[i + 1]) || WATERBODY.has(qList[i - 1]))) continue
    const hit = idx.get(t)
    if (hit && hit.length <= 8 && (!best || hit.length < best.length)) best = hit
  }
  if (!best) return []
  return [...best].sort((a, b) => String(b.last_observation_at || '').localeCompare(String(a.last_observation_at || '')))
    .slice(0, max).map(loc => ({ loc, score: 1, partial: true }))
}

// Places people ask about. Approximate town-centre coordinates; radius in km.
// Extend freely — this only decides which sites count as "in the area".
const PLACES = [
  ['sault ste marie|sault saint marie|sault|soo|ssm|baawaating', 'Sault Ste. Marie, ON', 46.522, -84.346, 30],
  ['elliot lake', 'Elliot Lake, ON', 46.383, -82.650, 25],
  ['blind river', 'Blind River, ON', 46.184, -82.958, 20],
  ['thessalon', 'Thessalon, ON', 46.256, -83.553, 20],
  ['echo bay', 'Echo Bay, ON', 46.483, -84.067, 15],
  ['wawa', 'Wawa, ON', 47.993, -84.774, 30],
  ['algoma', 'Algoma District, ON', 46.70, -84.00, 120],
  ['manitoulin', 'Manitoulin Island, ON', 45.780, -82.050, 60],
  ['espanola', 'Espanola, ON', 46.258, -81.767, 20],
  ['sudbury', 'Greater Sudbury, ON', 46.490, -80.990, 40],
  ['north bay', 'North Bay, ON', 46.309, -79.461, 25],
  ['timmins', 'Timmins, ON', 48.477, -81.330, 30],
  ['thunder bay', 'Thunder Bay, ON', 48.381, -89.247, 35],
  ['parry sound', 'Parry Sound, ON', 45.347, -80.035, 25],
  ['muskoka|huntsville|bracebridge', 'Muskoka, ON', 45.10, -79.30, 45],
  ['barrie', 'Barrie, ON', 44.389, -79.690, 25],
  ['peterborough', 'Peterborough, ON', 44.300, -78.320, 25],
  ['kingston', 'Kingston, ON', 44.231, -76.486, 25],
  ['ottawa', 'Ottawa, ON', 45.421, -75.697, 40],
  ['toronto|gta', 'Toronto, ON', 43.653, -79.383, 40],
  ['hamilton', 'Hamilton, ON', 43.256, -79.869, 25],
  ['london ontario|london on', 'London, ON', 42.984, -81.246, 25],
  ['windsor', 'Windsor, ON', 42.317, -83.036, 25],
  ['kitchener|waterloo', 'Kitchener-Waterloo, ON', 43.451, -80.493, 25],
  ['montreal', 'Montréal, QC', 45.502, -73.567, 40],
  ['quebec city', 'Québec City, QC', 46.813, -71.208, 30],
  ['halifax', 'Halifax, NS', 44.649, -63.575, 35],
  ['winnipeg', 'Winnipeg, MB', 49.895, -97.138, 40],
  ['calgary', 'Calgary, AB', 51.045, -114.071, 40],
  ['edmonton', 'Edmonton, AB', 53.546, -113.494, 40],
  ['vancouver', 'Vancouver, BC', 49.283, -123.121, 40],
  ['victoria bc|victoria british columbia', 'Victoria, BC', 48.428, -123.366, 30],
  ['whitehorse', 'Whitehorse, YT', 60.721, -135.057, 40],
  ['yellowknife', 'Yellowknife, NT', 62.454, -114.372, 40],
  ['lake superior', 'Lake Superior shoreline', 47.70, -87.50, 300],
  ['st marys river|st mary s river|saint marys river', 'St. Marys River', 46.40, -84.20, 40],
]
const PLACE_RE = PLACES.map(([alts, name, lat, lng, km]) => ({
  re: new RegExp(`(^| )(${alts.split('|').map(a => norm(a).replace(/ /g, ' ')).join('|')})( |$)`), name, lat, lng, km,
}))

function findRegion(question) {
  const q = ' ' + norm(question) + ' '
  for (const p of PLACE_RE) if (p.re.test(q)) return { name: p.name, lat: p.lat, lng: p.lng, km: p.km }
  return null
}

function distKm(aLat, aLng, bLat, bLng) {
  const R = 6371, toR = Math.PI / 180
  const dLat = (bLat - aLat) * toR, dLng = (bLng - aLng) * toR
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * toR) * Math.cos(bLat * toR) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

function sitesNear(region, locations, { params = [] } = {}) {
  const out = []
  for (const loc of locations || []) {
    const lat = parseFloat(loc.latitude), lng = parseFloat(loc.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const d = distKm(region.lat, region.lng, lat, lng)
    if (d > region.km) continue
    const tested = (loc.tested_parameters || []).map(String)
    const hasParam = !params.length || params.some(p => tested.includes(p))
    out.push({ loc, km: d, hasParam })
  }
  // Sites that test the asked-about parameter first, then most recently sampled.
  out.sort((a, b) => (b.hasParam - a.hasParam) || String(b.loc.last_observation_at || '').localeCompare(String(a.loc.last_observation_at || '')))
  return out
}

const DATA_WORDS = /\b(reading|readings|data|dataset|measure|measured|measurement|observ|sample|sampled|tested|result|results|value|values|level|levels|trend|trends|changed|change|increas|decreas|rising|falling|spike|spikes|high|highest|low|lowest|latest|recent|history|how many|how much|monitor|monitoring|record|recorded|site|sites|location|station|algae|bloom|ph|oxygen|conductiv|temperature|turbid|chloride|salin|hardness|alkalin|nitrat|phosph|e coli|clarity|equipment)/i
const wantsData = (q) => DATA_WORDS.test(String(q || ''))

// Follow-ups like "how many readings here?" refer back to the site named earlier.
const REFERS_BACK = /\b(this|that|the same|same) (site|location|place|creek|river|lake|spot|station)\b|\bhere\b|\bthere\b|\bit\b/i

module.exports = { findSitesByName, findRegion, sitesNear, wantsData, REFERS_BACK, norm, distKm }
