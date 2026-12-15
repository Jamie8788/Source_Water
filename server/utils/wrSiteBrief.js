// ── wrSiteBrief: turn a site's REAL Water Rangers observations into a compact,
//    pre-checked fact sheet an AI can answer from without inventing anything.
//
// Free models are weak at arithmetic over raw JSON and easily invent trends.
// So all the maths happens here, deterministically, and the model only has to
// read and explain. Every number in the brief comes straight from the
// readings. Labels say where each reference comes from (Water Rangers' own
// automatic-QA ranges, physical limits), and nothing is called "WHO"/"CCME"
// unless it is one.
//
// Size matters at 10k users: a brief is ~1-3k tokens. Full dated series are
// included only for the parameters the question is about (or the busiest few),
// and year filters ("in 2025") narrow everything to that year.

const WR = require('../data/wrParameters.json').parameters
const EQUIP = require('../data/wrEquipment.json').names

const QA_LABEL = {
  review_needed: 'needs review (flagged by an automatic check)',
  marked_correct: 'marked correct by the collector',
  owner_approved: 'approved by the dataset admin',
  issue_detected: 'issue detected',
  qc_complete: 'quality check complete',
}

// Question words → WR parameter keys (used to focus the brief).
const PARAM_WORDS = [
  [/\bp\s?h\b|acidi|alkaline water/i, ['ph']],
  [/conductiv|\bec\b|salt|road salt/i, ['conductivity', 'chloride', 'salinity']],
  // "DO" only as an abbreviation: "d.o.", "DO levels", "low DO", "DO of 6";
  // never the verb in "what do you know" / "WHAT DO YOU KNOW".
  [/dissolved oxygen|\boxygen\b|\bd\.o\.?|\bdo\s+(levels?|readings?|values?|sat(uration)?|mg|%|trend|data)\b|\b(low|high|the|of|and|or|in|vs|with)\s+do\b(?!\s+(you|i|we|they|it|this|that|not|the|any|some|my|our|these|those|people|volunteers)\b)/i, ['oxygen']],
  [/water temp|temperature|\btemp\b|warm|cold/i, ['water_temperature', 'air_temperature']],
  [/air temp/i, ['air_temperature']],
  [/turbid|cloud|murk|sediment|clarity|secchi|clear/i, ['turbidity', 'clarity', 'secchi_depth']],
  [/chloride/i, ['chloride']],
  [/salin/i, ['salinity']],
  [/hardness|calcium/i, ['hardness', 'calcium']],
  [/alkalin/i, ['alkalinity']],
  [/nitrat|nitrit|nitrogen|nutrient/i, ['nitrate', 'nitrate_nitrogen', 'nitrite', 'nitrite_nitrogen', 'ammonia']],
  [/phosph|nutrient/i, ['phosphate', 'total_phosphorus']],
  [/e\.?\s?coli|bacteri|coliform/i, ['e_coli', 'total_coliform', 'enterococci']],
  [/algae|algal|bloom|chlorophyll/i, ['algae', 'chlorophyll_a']],
  [/chlorine/i, ['chlorine']],
  [/flow|water level|lake level|river level|depth/i, ['water_flow', 'water_level', 'water_depth', 'flow']],
  [/smell|odou?r/i, ['odour']],
  [/colou?r/i, ['colour']],
  [/pollut|trash|garbage|litter|oil|foam|scum/i, ['pollution_sources', 'on_the_water_s_surface']],
  [/\btds\b|dissolved solids/i, ['tds']],
]

function focusParamsFor(text) {
  const out = new Set()
  for (const [re, keys] of PARAM_WORDS) if (re.test(text || '')) keys.forEach(k => out.add(k))
  return [...out]
}

function yearsIn(text) {
  return [...new Set((String(text || '').match(/\b(19[89]\d|20[0-4]\d)\b/g) || []).map(Number))]
}

const NAMES = { on_the_water_s_surface: "On the water's surface", water_flow: 'Water flow', water_level: 'Water level', pollution_sources: 'Pollution sources', current_weather: 'Weather (at visit)', previous_weather: 'Weather (previous 48 h)', ice_on: 'Ice' }
const pretty = (key) => WR[key]?.label || NAMES[key] || NAMES[String(key).toLowerCase().replace(/\s+/g, '_')] ||
  String(key).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())

// Water Rangers sends unit CODES (deg_c, us_cm, mg_l, std_units…). Show real
// units, and treat ppm ≈ mg/L (equal for fresh water) when comparing ranges.
const UNIT = { std_units: '', deg_c: '°C', deg_f: '°F', us_cm: 'µS/cm', ms_cm: 'mS/cm', mg_l: 'mg/L', ug_l: 'µg/L', ppm: 'ppm', ppb: 'ppb', ppth: 'ppth', ntu: 'NTU', jtu: 'JTU', m: 'm', cm: 'cm', mm: 'mm', m_s: 'm/s', m3_s: 'm³/s', percent: '%', pct: '%', cfu_100ml: 'CFU/100 mL', cfu_100_ml: 'CFU/100 mL', mpn_100ml: 'MPN/100 mL', mpn_100_ml: 'MPN/100 mL' }
const unitLabel = (u) => {
  if (u == null || u === 'nil') return ''
  const k = String(u).trim().toLowerCase()
  return Object.prototype.hasOwnProperty.call(UNIT, k) ? UNIT[k] : String(u).replace('μ', 'µ')
}
const unitKey = (u) => { const l = unitLabel(u).toLowerCase(); return l === 'ppm' ? 'mg/l' : l }
const equipName = (code) => EQUIP[code] || String(code || '').replace(/_/g, ' ')
const day = (iso) => String(iso || '').slice(0, 10)
const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null }
const r3 = (v) => (v == null || !Number.isFinite(v)) ? v : (Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(Math.abs(v) >= 10 ? 1 : 2))

// Mann-Kendall trend test over time-ordered values (robust to outliers and
// uneven spacing; no assumption of a straight line). Returns null when the
// data can't support a trend claim.
function mannKendall(points) {
  const n = points.length
  if (n < 6) return null
  let s = 0
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) s += Math.sign(points[j].v - points[i].v)
  const variance = (n * (n - 1) * (2 * n + 5)) / 18
  const z = s > 0 ? (s - 1) / Math.sqrt(variance) : s < 0 ? (s + 1) / Math.sqrt(variance) : 0
  // two-sided p from the normal approximation
  const p = 2 * (1 - normCdf(Math.abs(z)))
  // Theil-Sen slope (per year) for the size of the change
  const slopes = []
  for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
    const dt = (points[j].t - points[i].t) / (365.25 * 86400000)
    if (dt > 1 / 365) slopes.push((points[j].v - points[i].v) / dt)
  }
  return { z, p, perYear: slopes.length ? median(slopes) : null }
}
function normCdf(x) { // Abramowitz-Stegun
  const t = 1 / (1 + 0.2316419 * x)
  const d = 0.3989423 * Math.exp(-x * x / 2)
  return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
}

// Values that cannot be physically right — almost always a data-entry or
// unit mix-up. Flag them instead of interpreting them.
function implausible(key, unit, v) {
  const u = String(unit || '').toLowerCase()
  if (key === 'oxygen' && (u.includes('mg') || u === 'ppm') && v > 20) return 'above ~20 mg/L is physically unlikely in open water; probably a % saturation value entered as mg/L'
  if (key === 'ph' && (v < 0 || v > 14)) return 'pH must be between 0 and 14'
  if (key === 'water_temperature' && (v > 45 || v < -3)) return 'outside the possible range for liquid surface water'
  if (v < 0 && !/temperature/.test(key)) return 'negative values are not possible for this measurement'
  return null
}
// Test-strip style parameters where 0 usually means "below the lowest mark".
const ZERO_MEANS_LOW = new Set(['hardness', 'alkalinity', 'nitrate', 'nitrate_nitrogen', 'nitrite', 'nitrite_nitrogen', 'phosphate', 'total_phosphorus', 'chlorine', 'e_coli', 'ammonia', 'chlorophyll_a', 'turbidity'])

function inBand(qa, v) {
  if (!qa) return true
  if (qa.min != null && v < qa.min) return false
  if (qa.max != null && v > qa.max) return false
  return true
}
const bandText = (qa, unit) => qa ? `${qa.min ?? '−∞'}–${qa.max ?? '∞'}${unit ? ' ' + unit : ''}` : null

/**
 * Parse observations into numeric series, qualitative tallies and notes.
 */
function digest(observations) {
  const obs = [...(observations || [])].filter(o => o && o.observed_at)
    .sort((a, b) => new Date(a.observed_at) - new Date(b.observed_at))
  const numeric = {}   // key|unit → { key, unit, pts:[{t,d,v}], equip:Set }
  const qual = {}      // key → { counts:{}, dated:[{d,v}] }
  const notes = []
  const qa = {}
  const qaNotes = []
  for (const o of obs) {
    const d = day(o.observed_at_local || o.observed_at)
    const t = new Date(o.observed_at).getTime()
    qa[o.checked || 'unknown'] = (qa[o.checked || 'unknown'] || 0) + 1
    if (o.notes && String(o.notes).trim()) notes.push({ d, text: String(o.notes).trim().replace(/\s+/g, ' ').slice(0, 240) })
    if (o.qa_notes && String(o.qa_notes).trim()) qaNotes.push({ d, status: o.checked, text: String(o.qa_notes).trim().replace(/\s+/g, ' ').slice(0, 240) })
    const seenQual = new Set()
    for (const r of (o.readings || [])) {
      const key = String(r.parameter || '').trim()
      if (!key) continue
      const num = parseFloat(r.value)
      if (!r.qualitative && Number.isFinite(num) && /^\s*-?[\d.]+(e-?\d+)?\s*$/i.test(String(r.value))) {
        const unit = r.unit && r.unit !== 'nil' ? unitLabel(r.unit) : (WR[key]?.unit || '')
        const id = key + '|' + unit
        numeric[id] = numeric[id] || { key, unit, pts: [], equip: new Set() }
        numeric[id].pts.push({ t, d, v: num })
        if (r.equipment) numeric[id].equip.add(equipName(r.equipment))
      } else if (r.value != null && String(r.value).trim()) {
        const v = String(r.value).trim().replace(/_/g, ' ').replace(/\s+/g, ' ').toLowerCase()
        qual[key] = qual[key] || { counts: {}, dated: [] }
        qual[key].counts[v] = (qual[key].counts[v] || 0) + 1
        // one dated entry per observation per parameter (values joined)
        if (!seenQual.has(key)) { qual[key].dated.push({ d, v }); seenQual.add(key) }
        else qual[key].dated[qual[key].dated.length - 1].v += ', ' + v
      }
    }
  }
  return { obs, numeric, qual, notes, qa, qaNotes }
}

function numericBlock(series, { full, years, compact }) {
  const { key, unit } = series
  let pts = series.pts
  if (years.length) pts = pts.filter(p => years.includes(Number(p.d.slice(0, 4))))
  if (!pts.length) return null
  const u = unit ? ' ' + unit : ''
  const vals = pts.map(p => p.v)
  const dates = new Set(pts.map(p => p.d))
  const minP = pts.reduce((a, b) => (b.v < a.v ? b : a))
  const maxP = pts.reduce((a, b) => (b.v > a.v ? b : a))
  const last = pts[pts.length - 1]
  const med = median(vals)
  const lines = []
  lines.push(`- ${pretty(key)}${u ? ` (${unit})` : ''}: ${pts.length} readings on ${dates.size} dates, ${pts[0].d} → ${last.d}. Latest ${r3(last.v)}${u} (${last.d}). Median ${r3(med)}${u}; lowest ${r3(minP.v)}${u} (${minP.d}); highest ${r3(maxP.v)}${u} (${maxP.d}).`)

  // Year-by-year medians: the honest way to answer "has it changed?".
  const byYear = {}
  for (const p of pts) (byYear[p.d.slice(0, 4)] = byYear[p.d.slice(0, 4)] || []).push(p.v)
  const ys = Object.keys(byYear).sort()
  if (ys.length > 1) lines.push(`  By year (median, n): ${ys.map(y => `${y}: ${r3(median(byYear[y]))} (n=${byYear[y].length})`).join('; ')}.`)

  // Trend: one value per date (same-day repeats averaged) so a burst of
  // readings on one day can't fake a trend; needs ≥6 dates over ≥6 months.
  const perDate = [...dates].sort().map(d => {
    const vs = pts.filter(p => p.d === d).map(p => p.v)
    return { d, t: new Date(d).getTime(), v: vs.reduce((a, b) => a + b, 0) / vs.length, all: vs }
  })
  const spanDays = (perDate[perDate.length - 1].t - perDate[0].t) / 86400000
  if (perDate.length >= 6 && spanDays >= 180) {
    const mk = mannKendall(perDate)
    if (mk) {
      const sig = mk.p < 0.05
      const dir = mk.z > 0 ? 'rising' : 'falling'
      // Under ~2 years, a "trend" can simply be the seasons (spring → summer).
      // A per-year rate from under 2 years of data is misleading (e.g. air
      // temperature "falling 11 °C per year" is just summer → winter), so it
      // is not given at all.
      lines.push(!sig
        ? `  Trend test (Mann-Kendall, ${perDate.length} dates): no statistically clear trend (p=${mk.p.toFixed(2)}).`
        : spanDays < 700
          ? `  Trend: only ${Math.round(spanDays / 30.4)} months of data (under 2 years), so no long-term trend can be claimed; values were mostly ${dir} over this period, which is likely the seasons. Do not call this a trend and do not give a per-year rate.`
          : `  Trend test (Mann-Kendall, ${perDate.length} dates): statistically clear ${dir} trend (p=${mk.p.toFixed(3)}), about ${mk.perYear > 0 ? '+' : ''}${r3(mk.perYear)}${u} per year.`)
    }
  } else {
    lines.push(`  Trend: not enough spread-out dates to test (${perDate.length} dates over ${Math.round(spanDays)} days; needs ≥6 dates over ≥6 months).`)
  }

  // Water Rangers' own automatic-QA ranges for this parameter.
  const ref = WR[key]
  const unitMatches = !ref?.unit || !unit || unitKey(ref.unit) === unitKey(unit)
  if (ref && unitMatches && (ref.qaSafe || ref.qaExtreme)) {
    const outSafe = pts.filter(p => !inBand(ref.qaSafe, p.v))
    const outExt = pts.filter(p => !inBand(ref.qaExtreme, p.v))
    const parts = []
    if (ref.qaSafe) parts.push(`entry-check range ${bandText(ref.qaSafe, unit)} (outside = "needs review"; this only catches typos/unit errors, it is NOT a normal or healthy range for water): ${outSafe.length} reading(s) outside${outSafe.length ? ' — ' + outSafe.slice(-5).map(p => `${r3(p.v)} on ${p.d}`).join(', ') : ''}`)
    if (ref.qaExtreme) parts.push(`outside ${bandText(ref.qaExtreme, unit)} = "issue detected": ${outExt.length}`)
    lines.push(`  Water Rangers automatic-QA check: ${parts.join('; ')}.`)
  } else if (ref && !unitMatches) {
    lines.push(`  Note: recorded in ${unit}, but Water Rangers' QA range is in ${ref.unit}; not compared.`)
  }

  // Impossible values, zeros, and robust spikes.
  const bad = pts.map(p => ({ p, why: implausible(key, unit, p.v) })).filter(x => x.why)
  if (bad.length) lines.push(`  ⚠ Likely data-entry/unit errors: ${bad.slice(-4).map(x => `${r3(x.p.v)}${u} on ${x.p.d}`).join(', ')} (${bad[0].why}).`)
  const zeros = pts.filter(p => p.v === 0).length
  if (zeros && ZERO_MEANS_LOW.has(key)) lines.push(`  ${zeros} reading(s) are exactly 0; with test strips/kits this usually means "below the lowest mark", not a true zero.`)
  if (pts.length >= 8) {
    const mad = median(vals.map(v => Math.abs(v - med))) || 0
    const spikes = mad > 0 ? pts.filter(p => Math.abs(p.v - med) > 4 * 1.4826 * mad) : []
    if (spikes.length) lines.push(`  Unusual readings for this site (far from its own median; these are NOT QA flags, they may be real events or entry errors): ${spikes.slice(-5).map(p => `${r3(p.v)}${u} on ${p.d}`).join(', ')}.`)
  }
  if (series.equip.size && !compact) lines.push(`  Equipment used: ${[...series.equip].slice(0, 4).join('; ')}.`)

  // Dated values: all of them (in the requested years) for focus params,
  // capped so the brief stays small.
  if (full) {
    const cap = years.length ? 60 : 36
    const shown = perDate.slice(-cap)
    // Show the ACTUAL readings; several on one day are listed with "/" (an
    // average would be a number nobody measured).
    const multi = shown.some(p => p.all.length > 1)
    lines.push(`  Dated values${perDate.length > cap ? ` (latest ${cap} of ${perDate.length} dates)` : ''}${multi ? '; "a/b/c" = several readings that day' : ''}: ${shown.map(p => `${p.d} ${p.all.map(r3).join('/')}`).join(', ')}.`)
  }
  return lines.join('\n')
}

/**
 * buildSiteBrief(location, observations, { question, compact })
 *   location: WR location object (name, body_of_water, lat/lng, permalink…)
 *   compact: true for multi-site answers (no dated series, fewer notes)
 * Returns { text, stats: { observations, first, last, focus, years } }
 */
function buildSiteBrief(loc, observations, { question = '', compact = false } = {}) {
  const focus = focusParamsFor(question)
  const years = yearsIn(question)
  const g = digest(observations)
  const out = []
  const name = loc?.name || 'Unnamed site'
  const where = [loc?.body_of_water, loc?.water_body_type ? String(loc.water_body_type).replace(/_/g, ' ') : null, loc?.country].filter(Boolean).join(', ')
  out.push(`SITE: ${name}${where ? ` (${where})` : ''}${loc?.latitude ? ` at ${(+loc.latitude).toFixed(4)}, ${(+loc.longitude).toFixed(4)}` : ''}.`)
  if (!g.obs.length) {
    out.push('No observations are available for this site.')
    return { text: out.join('\n'), stats: { observations: 0, focus, years } }
  }
  const first = day(g.obs[0].observed_at), last = day(g.obs[g.obs.length - 1].observed_at)
  out.push(`Observations: ${g.obs.length} visits from ${first} to ${last}.${years.length ? ` The question asks about ${years.join(', ')}; figures below are limited to ${years.length > 1 ? 'those years' : 'that year'}.` : ''}`)
  // Reading counts, computed here so the model never adds numbers up itself.
  // "Total readings" equals what Water Rangers' site page calls "Datapoints".
  {
    const per = {}
    let numN = 0, qualN = 0
    for (const o of g.obs) for (const r of (o.readings || [])) {
      if (r.value == null || String(r.value).trim() === '') continue
      const key = String(r.parameter || '').trim() || 'unknown'
      per[key] = (per[key] || 0) + 1
      if (!r.qualitative && /^\s*-?[\d.]+(e-?\d+)?\s*$/i.test(String(r.value))) numN++; else qualN++
    }
    const total = numN + qualN
    const capped = (observations || []).length >= 300 ? ' (counted over the latest 300 visits loaded; the site may have more)' : ''
    out.push(`READING COUNTS (exact; quote these, never add them up yourself): ${total.toLocaleString()} total readings${capped} = ${numN} measured values + ${qualN} recorded observations (weather, algae, clarity, colour, odour, flow…), across ${Object.keys(per).length} parameters.` +
      (compact ? '' : ` Per parameter: ${Object.entries(per).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${pretty(k)} ${n}`).join('; ')}.`))
  }
  out.push(`QA status of the observations: ${Object.entries(g.qa).map(([k, c]) => `${c} ${QA_LABEL[k] || k}`).join(', ')}.`)

  // Numeric parameters, busiest first; focus params always included in full.
  const all = Object.values(g.numeric).sort((a, b) => b.pts.length - a.pts.length)
  const isFocus = (s) => focus.includes(s.key)
  const fullFor = new Set(all.filter(isFocus).map(s => s.key + '|' + s.unit))
  if (!compact && !fullFor.size) all.slice(0, 3).forEach(s => fullFor.add(s.key + '|' + s.unit))
  // Compact (multi-site / area) briefs stay small enough for free-tier
  // per-minute token limits: only the asked-about parameters when there are any.
  const focusSeries = all.filter(isFocus)
  const ordered = compact && focusSeries.length ? focusSeries : [...focusSeries, ...all.filter(s => !isFocus(s))]
  const shown = ordered.map(s => ({ s, b: numericBlock(s, { full: !compact && fullFor.has(s.key + '|' + s.unit), years, compact }) }))
    .filter(x => x.b).slice(0, compact ? 6 : 14)
  out.push(`\nMEASURED VALUES (computed from the readings; quote these, do not recompute):`)
  out.push(shown.length ? shown.map(x => x.b).join('\n') : '- none in the selected period')
  // Say what was left out, so a missing block is never read as "not measured here".
  const left = all.filter(s => !shown.some(x => x.s === s))
  if (left.length) {
    const latest = (s) => { const l = s.pts[s.pts.length - 1]; return `${pretty(s.key)} latest ${r3(l.v)}${s.unit ? ' ' + s.unit : ''} (${l.d}), ${s.pts.length} readings` }
    out.push(`- ALSO MEASURED here (only the latest value is given; quote exactly, never invent other values for these): ${left.map(latest).join('; ')}.`)
  }

  // Qualitative observations (algae, clarity, colour, odour, flow…).
  const qualKeys = Object.keys(g.qual).filter(k => (!/weather/.test(k) || focus.length === 0) && (!compact || !focus.length || focus.includes(k)))
  if (qualKeys.length) {
    out.push(`\nOBSERVED CONDITIONS (volunteer observations; counts across visits):`)
    const qOrder = [...qualKeys.filter(k => focus.includes(k)), ...qualKeys.filter(k => !focus.includes(k))]
    for (const k of qOrder.slice(0, compact ? 4 : 12)) {
      const q = g.qual[k]
      let dated = q.dated
      if (years.length) dated = dated.filter(x => years.includes(Number(x.d.slice(0, 4))))
      if (!dated.length) continue
      const counts = Object.entries(q.counts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([v, c]) => `${v} ×${c}`).join(', ')
      const latest = dated[dated.length - 1]
      let line = `- ${pretty(k)}: ${counts}. Latest: ${latest.v} (${latest.d}).`
      if (focus.includes(k) && !compact) line += ` Dated: ${dated.slice(-20).map(x => `${x.d} ${x.v}`).join('; ')}.`
      out.push(line)
    }
  }

  if (!compact) {
    let notes = g.notes
    if (years.length) notes = notes.filter(n => years.includes(Number(n.d.slice(0, 4))))
    if (notes.length) {
      out.push(`\nVOLUNTEER NOTES (most recent ${Math.min(8, notes.length)} of ${notes.length}):`)
      notes.slice(-8).forEach(n => out.push(`- ${n.d}: "${n.text}"`))
    }
    if (g.qaNotes.length) {
      out.push(`\nWATER RANGERS AUTOMATIC-CHECK NOTES (latest ${Math.min(3, g.qaNotes.length)} of ${g.qaNotes.length}; status shows whether it was later cleared):`)
      g.qaNotes.slice(-3).forEach(n => out.push(`- ${n.d} [${QA_LABEL[n.status] || n.status || 'unknown'}]: ${n.text}`))
    }
  }
  if (loc?.permalink) out.push(`\nSource: ${loc.permalink}`)
  return { text: out.join('\n'), stats: { observations: g.obs.length, first, last, focus, years } }
}

// ── Scorecard: one compact line per site, for "which sites are worst/best in
// <area>?" questions. Compares readings with the few published aquatic-life
// guidelines that apply to field data (CCME), not with drinking-water rules.
// Counts are of individual readings; the model is told this is a data
// comparison, not a health ranking.
const GUIDE = {
  ph: { test: (v) => v < 6.5 || v > 9.0, label: 'outside pH 6.5–9.0 (CCME aquatic life)', units: [''] },
  oxygen: { test: (v) => v < 5.5, label: 'below 5.5 mg/L dissolved oxygen (CCME warm-water minimum)', units: ['mg/l'] },
  chloride: { test: (v) => v > 120, label: 'above 120 mg/L chloride (CCME long-term)', units: ['mg/l'] },
}
const SCORE_KEYS = ['ph', 'oxygen', 'conductivity', 'water_temperature', 'chloride', 'turbidity', 'e_coli', 'total_phosphorus', 'phosphate', 'nitrate']

function siteScorecard(loc, observations, { since = null } = {}) {
  let obs = observations || []
  if (since) obs = obs.filter(o => String(o.observed_at || '') >= since)
  const g = digest(obs)
  const name = loc?.name || 'Unnamed site'
  if (!g.obs.length) return { name, visits: 0, text: `- ${name}: no observations${since ? ' in the period' : ''}.`, out: 0, checked: 0 }
  const first = day(g.obs[0].observed_at), last = day(g.obs[g.obs.length - 1].observed_at)
  const parts = [], outs = []
  let out = 0, checked = 0, errors = 0
  for (const key of SCORE_KEYS) {
    const series = Object.values(g.numeric).filter(sr => sr.key === key).sort((a, b) => b.pts.length - a.pts.length)[0]
    if (!series) continue
    const vals = series.pts.map(p => p.v).filter(v => !implausible(key, series.unit, v))
    errors += series.pts.length - vals.length
    if (!vals.length) continue
    const u = series.unit ? ' ' + series.unit : ''
    parts.push(`${pretty(key)} median ${r3(median(vals))}${u} (n=${vals.length})`)
    const gd = GUIDE[key]
    if (gd && gd.units.includes(unitKey(series.unit))) {
      const bad = vals.filter(gd.test).length
      checked += vals.length; out += bad
      // Say which side for pH, so nobody has to guess "high" or "low".
      const side = key === 'ph' && bad ? ` (${vals.filter(v => v < 6.5).length} below 6.5, ${vals.filter(v => v > 9.0).length} above 9.0)` : ''
      if (bad) outs.push(`${bad} of ${vals.length} ${gd.label}${side}`)
    }
  }
  // Algae: visits where a volunteer recorded algae (not "no"/"none"/"not sure"), with the kinds seen.
  const NOT_ALGAE = /^(no|none|not sure|unsure|absent|0|unknown|n\/a|na)$/
  const algaeVisits = (g.qual.algae?.dated || []).filter(x => x.v.split(', ').some(v => !NOT_ALGAE.test(v))).length
  const kinds = Object.entries(g.qual.algae?.counts || {}).filter(([v]) => !NOT_ALGAE.test(v) && v !== 'yes').map(([v, c]) => `${v} ×${c}`)
  const algae = algaeVisits ? `${algaeVisits} of ${g.obs.length} visits${kinds.length ? ` (${kinds.slice(0, 4).join(', ')})` : ''}` : ''
  const flagged = (g.qa.issue_detected || 0)
  const text = `- ${name}: ${g.obs.length} visits, ${first} → ${last}. ` +
    (parts.length ? parts.slice(0, 6).join('; ') + '. ' : 'No numeric readings. ') +
    (checked ? (outs.length ? `Guideline checks: ${outs.join('; ')}.` : `Guideline checks: all ${checked} pH/oxygen/chloride readings inside the CCME ranges.`) : 'No pH/oxygen/chloride readings to check against guidelines.') +
    (algae ? ` Algae recorded on ${algae}.` : '') +
    (flagged ? ` ${flagged} visit(s) flagged "issue detected" by Water Rangers QA.` : '') +
    (errors ? ` ${errors} likely data-entry error(s) left out.` : '')
  return { name, visits: g.obs.length, last, out, checked, text }
}

// Chart data for the chat: one parameter, one line per site, every reading.
// Picks the asked-about parameter, else the one most sites/readings share.
// Units must match across sites (no mixing mg/L with %).
function chartData(entries, focus = []) {
  const per = entries.map(({ loc, obs }) => ({ loc, g: digest(obs || []) }))
  const tally = {}
  for (const { g } of per) for (const sr of Object.values(g.numeric)) {
    const id = sr.key + '|' + sr.unit
    tally[id] = tally[id] || { key: sr.key, unit: sr.unit, sites: 0, n: 0 }
    tally[id].sites++; tally[id].n += sr.pts.length
  }
  const cands = Object.values(tally).filter(t => t.n >= 2 && !/air_temperature/.test(t.key))
  if (!cands.length) return null
  const rank = (t) => (focus.includes(t.key) ? 1e6 : 0) + t.sites * 1000 + t.n
  const pick = cands.sort((a, b) => rank(b) - rank(a))[0]
  // If the asked-about parameter wasn't measured, the busiest one is charted
  // and the reply is told which parameter is shown.
  const series = per.map(({ loc, g }) => {
    const sr = g.numeric[pick.key + '|' + pick.unit]
    if (!sr) return null
    const pts = sr.pts.filter(p => !implausible(pick.key, pick.unit, p.v)).slice(-150).map(p => [p.d, r3(p.v)])
    return pts.length ? { id: loc.id, name: loc.name, points: pts } : null
  }).filter(Boolean).sort((a, b) => b.points.length - a.points.length).slice(0, 6)
  if (!series.length) return null
  return { param: pick.key, label: pretty(pick.key), unit: pick.unit || '', series }
}

module.exports = { buildSiteBrief, focusParamsFor, yearsIn, digest, pretty, siteScorecard, chartData }
