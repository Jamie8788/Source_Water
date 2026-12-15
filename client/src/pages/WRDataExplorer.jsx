/**
 * WRDataExplorer — Location-first Water Rangers Data Explorer
 * Tab 1: Pick a location → see its observations with safety colors + plain English
 * Tab 2: All datasets with filters
 * Tab 3: Organizations
 */
import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Database, Eye, RefreshCw, AlertTriangle,
  ExternalLink, Camera, Building2, Download, MapPin, Search,
  Sparkles, Send, X, ArrowLeft, BarChart3, Map as MapIcon, Calendar, TrendingUp, Users, FlaskConical, Activity,
} from 'lucide-react'
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

// Small helper component that fits the map to the bounding box of the dataset's
// markers. Without this, MapContainer's static `center`/`zoom` left every map
// showing the entire continent regardless of dataset extent (Sault Ste. Marie
// dataset stacked all 20 sites inside one pixel).
function FitBounds({ bounds }) {
  const map = useMap()
  useEffect(() => {
    if (!bounds || bounds.length === 0) return
    if (bounds.length === 1) { map.setView(bounds[0], 13); return }
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 })
  }, [bounds, map])
  return null
}
import { ResponsiveContainer, AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, ReferenceLine, Tooltip as RTooltip } from 'recharts'
import { getDatasets, getAllDatasets, getOrganizations, getAllOrganizations, getAllLocations, getLocationObservations, getDatasetObservations, getDatasetLocations, QA_STATUS, qaNoteInfo } from '../api/waterRangers'
import { equipmentName } from '../api/wrEquipment'
import api from '../utils/api'
import { getPlainEnglish } from '../utils/plainEnglishParams'
import MarkdownLite from '../components/MarkdownLite'

// In-memory cache for first-turn dataset AI answers, so re-clicking a curated
// question (or asking the same opener on a dataset) is instant instead of a
// multi-second model round-trip. Keyed by dataset + question; only used for the
// opening question of a thread so multi-turn context is never served stale.
const dsAiCache = new Map()

// Plain English + general reference ranges for readings. These are NOT
// drinking-water standards or Water Rangers' own bands; pH uses the CCME
// aquatic-life guideline (6.5–9.0), the rest are general reference values.
const PARAM_INFO = {
  ph: { emoji: '🧪', safe: '6.5–9.0', explain: 'How acidic or basic. Outside 6.5–9.0 (CCME aquatic-life guideline) stresses aquatic life.' },
  oxygen: { emoji: '💨', safe: '>6 mg/L', explain: 'Fish need at least 6 mg/L to survive.' },
  dissolved_oxygen: { emoji: '💨', safe: '>6 mg/L', explain: 'Oxygen for aquatic life. Below 6 is dangerous.' },
  conductivity: { emoji: '⚡', safe: '<1500 µS/cm', explain: 'Mineral/salt content. High = possible pollution.' },
  turbidity: { emoji: '👁️', safe: '<5 NTU', explain: 'Water cloudiness. Clearer = healthier.' },
  water_temperature: { emoji: '🌡️', safe: 'varies', explain: 'Warmer water holds less oxygen.' },
  air_temperature: { emoji: '🌡️', safe: '—', explain: 'Air temp when sampled.' },
  chlorine: { emoji: '🧴', safe: '0–5 mg/L', explain: 'Disinfectant. Should be present but not too high.' },
  hardness: { emoji: '💎', safe: '<500 ppm', explain: 'Calcium & magnesium. Very hard affects taste.' },
  alkalinity: { emoji: '🛡️', safe: '20–200 ppm', explain: 'Buffering capacity. Low = vulnerable to acid rain.' },
  phosphates: { emoji: '🌿', safe: '<0.1 mg/L', explain: 'Too much causes algae blooms that kill fish.' },
  phosphorus: { emoji: '🌿', safe: '<0.03 mg/L', explain: 'Even small amounts trigger algae blooms.' },
  nitrate: { emoji: '🌱', safe: '<10 mg/L', explain: 'From fertilizers/sewage. High levels feed algae and stress aquatic life.' },
  secchi_depth: { emoji: '📏', safe: 'deeper=clearer', explain: 'How far you can see down.' },
  chlorophyll_a: { emoji: '🟢', safe: '<10 µg/L', explain: 'Algae levels. High = potential bloom.' },
}

function getParamInfo(param) {
  const key = (param || '').toLowerCase().replace(/\s+/g, '_')
  return PARAM_INFO[key] || { emoji: '📋', safe: '—', explain: '' }
}

function getSafetyColor(param, value) {
  const val = parseFloat(value)
  if (isNaN(val)) return '#94a3b8'
  const key = (param || '').toLowerCase()
  // Whole-word pH only: "phosphate"/"phosphorus" also contain "ph".
  if (/(^|[^a-z])ph([^a-z]|$)/.test(key.replace(/_/g, ' '))) return (val >= 6.5 && val <= 9.0) ? '#10b981' : '#ef4444'
  if (key.includes('oxygen')) return val >= 6 ? '#10b981' : val >= 4 ? '#f59e0b' : '#ef4444'
  if (key.includes('conductivity')) return val <= 1500 ? '#10b981' : '#f59e0b'
  if (key.includes('phosphat') || key.includes('phosphorus')) return val <= 0.1 ? '#10b981' : '#ef4444'
  if (key.includes('turbidity')) return val <= 5 ? '#10b981' : '#f59e0b'
  if (key.includes('hardness')) return val <= 500 ? '#10b981' : '#f59e0b'
  if (key.includes('alkalinity')) return (val >= 20 && val <= 200) ? '#10b981' : '#f59e0b'
  if (key.includes('nitrate')) return val <= 10 ? '#10b981' : '#ef4444'
  return '#6366f1'
}

const TABS = [
  { id: 'observations', label: 'Observations', icon: Eye, color: '#6366f1' },
  { id: 'datasets', label: 'Datasets', icon: Database, color: '#14b8a6' },
  { id: 'organizations', label: 'Organizations', icon: Building2, color: '#f59e0b' },
]

// Owning organization NAME of a Water Rangers dataset. WR links a dataset to
// its org by `organization_id` (a UUID) — the name lives in the organizations
// list — so resolve it through the id→org map. Falls back to any inline field.
const dsOrg = (ds, orgMap = {}) => String(
  orgMap[ds?.organization_id]?.name ||
  ds?.organization?.name || ds?.org?.name || ds?.owner?.name || ''
).trim()

// Turn WR's long equipment slug into a short, human label for the instrument
// used to take a reading (e.g. water_rangers_freshwater_teststrips_ph -> "test
// strip"). Real WR data, just readable.
function shortEquip(name) {
  const s = String(name || '').toLowerCase()
  if (!s) return ''
  if (/teststrip|test_strip/.test(s)) return 'test strip'
  if (/hanna/.test(s)) return 'Hanna checker'
  if (/kyoritsu|packtest/.test(s)) return 'Kyoritsu packtest'
  if (/chemetrics/.test(s)) return 'CHEMetrics'
  if (/secchi/.test(s)) return 'Secchi disk'
  if (/thermometer/.test(s)) return 'thermometer'
  if (/multimeter|pen_type|pen-type|meter/.test(s)) return 'digital meter'
  if (/community_scientist|visual/.test(s)) return 'visual assessment'
  return s.replace(/_/g, ' ')
}

// A small emoji per parameter so a card is scannable at a glance (not data —
// just a visual label for the parameter name WR already gives us).
function paramIcon(name) {
  const s = String(name || '').toLowerCase()
  if (/air.*temp/.test(s)) return '🌤️'
  if (/temp/.test(s)) return '🌡️'
  if (/\bph\b/.test(s)) return '⚗️'
  if (/oxygen/.test(s)) return '🫧'
  if (/conduct/.test(s)) return '⚡'
  if (/secchi|clarity/.test(s)) return '👁️'
  if (/depth|level|water_depth/.test(s)) return '📏'
  if (/chlorine/.test(s)) return '🧪'
  if (/alkalin/.test(s)) return '🛡️'
  if (/hardness/.test(s)) return '🪨'
  if (/salinity|salt/.test(s)) return '🧂'
  if (/nitrate|nitrite|nitrogen/.test(s)) return '🌱'
  if (/phosph/.test(s)) return '🍃'
  if (/turbid/.test(s)) return '🌫️'
  if (/ecoli|coliform|bacteria/.test(s)) return '🦠'
  return '💧'
}

// Display a reading's value nicely. WR sometimes stores a non-numeric slug
// (e.g. secchi depth "bottom_visible" when the bottom is seen); show that as
// readable words instead of a raw underscore slug. Real WR value, just tidy.
function prettyVal(v) {
  if (v == null) return ''
  const s = String(v)
  if (/^-?\d*\.?\d+$/.test(s)) return s            // plain number, leave as-is
  return s.replace(/_/g, ' ')                       // slug -> words
}

// A short, HONEST plain-English summary of one sampling visit — computed from
// the readings, NO AI call and nothing invented. It only names the readings
// that WR's published safety bands flag as watch/concern (via getSafetyColor),
// and otherwise says everything measured looked normal. Numbers shown are the
// real measured values.
// Tiny inline sparkline of a parameter's readings over time. Pure SVG, no deps.
// Neutral colour on purpose — it shows the SHAPE of the history, not a verdict.
function Sparkline({ data, color = '#a78bfa', width = 104, height = 26 }) {
  if (!data || data.length < 2) return <span style={{ color: 'var(--text-muted)', fontSize: 9 }}>—</span>
  const min = Math.min(...data), max = Math.max(...data)
  const span = (max - min) || 1
  const stepX = width / (data.length - 1)
  const yOf = (v) => height - 3 - ((v - min) / span) * (height - 6)
  const pts = data.map((v, i) => `${(i * stepX).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
  const lastX = (data.length - 1) * stepX
  return (
    <svg width={width} height={height} style={{ display: 'block' }} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lastX} cy={yOf(data[data.length - 1])} r="2.2" fill={color} />
    </svg>
  )
}

function describeVisit(quantR) {
  const flagged = []
  for (const r of quantR) {
    const c = getSafetyColor(r.parameter, r.value)
    if (c === '#ef4444' || c === '#f59e0b') {
      const label = String(r.parameter || '').replace(/_/g, ' ')
      flagged.push({ label, value: r.value, unit: (r.unit || '').replace(/_/g, '/'), level: c === '#ef4444' ? 'concern' : 'watch' })
    }
  }
  const total = quantR.length
  if (!total) return null
  if (!flagged.length)
    return `All ${total} measurement${total > 1 ? 's' : ''} on this visit fell within the general reference ranges used on this page.`
  const parts = flagged.map(f => `${f.label} ${f.value}${f.unit ? ' ' + f.unit : ''} (${f.level})`)
  const lead = flagged.some(f => f.level === 'concern') ? 'Worth a closer look' : 'Keep an eye on'
  return `${lead}: ${parts.join(', ')}. The other readings sat within the reference ranges.`
}

// The parameters a dataset measures — WR ships them on the dataset's `form`
// (form_parameters[].parameter.name). WR doesn't surface this on its cards; we
// do. Deduped, in form order.
const dsParams = (ds) => {
  const seen = new Set(), out = []
  for (const fp of (ds?.form?.form_parameters || [])) {
    const n = fp?.parameter?.name
    if (n && !seen.has(n)) { seen.add(n); out.push(n) }
  }
  return out
}

export default function WRDataExplorer() {
  const [tab, setTab] = useState('observations')

  // Observations: location-first
  const [locations, setLocations] = useState([])
  const [locsLoading, setLocsLoading] = useState(true)
  const [locSearch, setLocSearch] = useState('')
  const [selectedLoc, setSelectedLoc] = useState(null)
  const [locObs, setLocObs] = useState([])
  const [locObsLoading, setLocObsLoading] = useState(false)
  const [expandedObs, setExpandedObs] = useState(null)

  // Datasets + orgs
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [dsSearch, setDsSearch] = useState('')
  const [dsStatusFilter, setDsStatusFilter] = useState('')
  const [dsOrgFilter, setDsOrgFilter] = useState('') // filter datasets by owning organization
  const [orgMap, setOrgMap] = useState({})           // organization_id -> { name, slug }

  // Load every organization once (id -> name) so datasets can resolve their
  // owning org for the filter and the cards. Independent of the active tab.
  // One warm bulk call (server-cached) instead of paging; falls back to the
  // paginated loop if the bulk endpoint isn't available.
  useEffect(() => {
    let alive = true
    ;(async () => {
      const map = {}
      const put = arr => arr.forEach(o => { if (o.id) map[o.id] = { name: o.name || o.title || '', slug: o.slug } })
      try {
        put(await getAllOrganizations())
      } catch {
        for (let page = 1; page <= 30; page++) {
          try {
            const res = await getOrganizations({ page, perPage: 100 })
            const arr = res?.items || (Array.isArray(res) ? res : [])
            if (!arr.length) break
            put(arr)
            if (arr.length < 100) break
          } catch { break }
        }
      }
      if (alive) setOrgMap(map)
    })()
    return () => { alive = false }
  }, [])

  // Unique organizations across the loaded datasets, with counts, for the filter.
  const dsOrgList = useMemo(() => {
    const m = {}
    for (const d of data) { const o = dsOrg(d, orgMap); if (o) m[o] = (m[o] || 0) + 1 }
    return Object.entries(m).map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [data, orgMap])

  // ── Dataset detail / analysis hub ──────────────────────────────────────
  // Original Datasets tab was a dead-end — cards linked back to WR where
  // you need org permission. Now clicking a dataset opens an inline
  // analysis hub with: stat tiles, map of locations, per-parameter stats
  // with safety colours, monthly timeline, QA breakdown, and contextual AI.
  // All powered by the WR API (verified against public CSV download:
  // Ontario Testers: 104 obs / 865 readings / 54 locations — exact match).
  const [selectedDs, setSelectedDs] = useState(null)
  const [dsSubTab, setDsSubTab] = useState('ai')
  // When the user clicks "View observations" on a map pin, jump to the
  // Observations sub-tab pre-filtered to that site.
  const [obsSiteFilter, setObsSiteFilter] = useState(null)
  const [obsConcernOnly, setObsConcernOnly] = useState(false) // Observations tab: show only visits with a concern reading
  const [aiObs, setAiObs] = useState([])
  const [aiObsLoading, setAiObsLoading] = useState(false)
  const [aiObsComplete, setAiObsComplete] = useState(false) // last page returned < 100
  const [dsLocs, setDsLocs] = useState([])
  const [dsLocsLoading, setDsLocsLoading] = useState(false)
  const [aiInput, setAiInput] = useState('')
  const [aiMessages, setAiMessages] = useState([])
  const [aiThinking, setAiThinking] = useState(false)

  // Load all locations (from server cache — should be instant)
  useEffect(() => {
    setLocsLoading(true)
    getAllLocations().then(locs => { setLocations(locs); setLocsLoading(false) }).catch(() => setLocsLoading(false))
  }, [])

  // When location selected, fetch its observations
  useEffect(() => {
    if (!selectedLoc) { setLocObs([]); return }
    setLocObsLoading(true)
    getLocationObservations(selectedLoc.id, { perPage: 100 })
      .then(result => {
        const items = Array.isArray(result) ? result : result.observations || result.data || []
        setLocObs(items)
      })
      .catch(e => setError(e.message))
      .finally(() => setLocObsLoading(false))
  }, [selectedLoc])

  // Load datasets/orgs — ONE warm bulk request instead of paging through six
  // 10–20s calls. The server keeps the whole list in memory (stale-while-
  // revalidate), so this returns in ~ms once warm. We also stash the result in
  // sessionStorage so switching tabs (or coming back) is instant, with no
  // network at all — the stored copy paints immediately while a fresh bulk
  // request confirms it in the background. Falls back to the old paginated
  // loop if the bulk endpoint is unavailable, so nothing breaks on old servers.
  useEffect(() => {
    if (tab === 'observations') return
    let cancelled = false
    const ssKey = tab === 'datasets' ? 'wr_datasets_all' : 'wr_orgs_all'

    // 1) Instant paint from this session's cached copy, if any.
    let hadCache = false
    try {
      const raw = sessionStorage.getItem(ssKey)
      if (raw) {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr) && arr.length) { setData(arr); hadCache = true }
      }
    } catch {}
    if (!hadCache) setData([])
    setLoading(!hadCache); setError(null)

    // 2) Fetch the fresh full list (fast: server-cached) and reconcile.
    ;(async () => {
      try {
        const bulk = tab === 'datasets' ? getAllDatasets : getAllOrganizations
        const items = await bulk()
        if (cancelled) return
        if (Array.isArray(items) && items.length) {
          setData(items)
          try { sessionStorage.setItem(ssKey, JSON.stringify(items)) } catch {}
          return
        }
      } catch (e) {
        // Bulk endpoint missing/old server → fall through to paginated loop.
        if (!hadCache) {
          const fetcher = tab === 'datasets' ? getDatasets : getOrganizations
          const all = []
          for (let p = 1; p <= 10; p++) {
            try {
              const result = await fetcher({ page: p, perPage: 100 })
              if (cancelled) return
              const items = result.items || []
              if (items.length === 0) break
              all.push(...items)
              setData([...all])
              if (items.length < 100) break
            } catch (err) {
              if (!cancelled) setError(err.response?.data?.error || err.message)
              break
            }
          }
        }
      }
    })().finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [tab])

  // When an AI-target dataset is chosen, pull ALL its observations (paginated).
  // Cap at 500 so the LLM context stays sane on huge datasets — the summary
  // stats stabilise well before that. Tested against "Ontario Testers"
  // (104 obs, 865 readings, 54 locations): a single per_page=100 fetch was
  // missing 4 observations, so we now loop until the API returns < pageSize.
  useEffect(() => {
    if (!selectedDs) {
      setAiObs([]); setAiMessages([]); setDsLocs([]); setDsSubTab('ai'); setObsSiteFilter(null); return
    }
    setObsSiteFilter(null)
    let cancelled = false
    setAiObs([]); setAiObsComplete(false); setAiObsLoading(true); setDsLocsLoading(true)
    ;(async () => {
      const all = []
      let complete = false
      // 20 pages × 100 = up to 2000 obs. Covers ~99% of WR datasets.
      // Datasets bigger than that show a "+" badge on the tile so the
      // user knows they're seeing a sample, not the full set.
      for (let page = 1; page <= 20; page++) {
        try {
          const d = await getDatasetObservations(selectedDs.id, { page, perPage: 100 })
          const items = Array.isArray(d) ? d : d.observations || d.data || []
          if (cancelled) return
          all.push(...items)
          setAiObs([...all])
          if (items.length < 100) { complete = true; break }
        } catch { break }
      }
      if (!cancelled) setAiObsComplete(complete)
    })().finally(() => { if (!cancelled) setAiObsLoading(false) })
    ;(async () => {
      try {
        const d = await getDatasetLocations(selectedDs.id)
        const items = Array.isArray(d) ? d : d.locations || d.data || []
        if (!cancelled) setDsLocs(items)
      } catch { /* ignore */ }
      finally { if (!cancelled) setDsLocsLoading(false) }
    })()
    return () => { cancelled = true }
  }, [selectedDs])

  // Boil loaded observations into a compact stats blob the LLM can reason
  // over: per-parameter min/median/max, date range, AND contributor count
  // (unique owner_ids — that's how WR computes their site's "Contributors"
  // figure since there's no dedicated /contributors endpoint).
  const aiStats = useMemo(() => {
    if (!aiObs.length) return null
    const byParam = {}
    const owners = new Set()
    let firstDate = null, lastDate = null
    aiObs.forEach(o => {
      if (o.owner_id) owners.add(o.owner_id)
      const t = o.observed_at ? new Date(o.observed_at).getTime() : null
      if (t) {
        if (!firstDate || t < firstDate) firstDate = t
        if (!lastDate  || t > lastDate)  lastDate  = t
      }
      ;(o.readings || []).forEach(r => {
        const v = parseFloat(r.value)
        if (!isFinite(v) || !r.parameter) return
        const k = r.parameter.toLowerCase()
        if (!byParam[k]) byParam[k] = { values: [], unit: r.unit || '' }
        byParam[k].values.push(v)
      })
    })
    const summary = {}
    Object.entries(byParam).forEach(([p, { values, unit }]) => {
      const sorted = [...values].sort((a, b) => a - b)
      const median = sorted[Math.floor(sorted.length / 2)]
      const info = getParamInfo(p)
      summary[p] = {
        n: values.length,
        min: +sorted[0].toFixed(3),
        median: +median.toFixed(3),
        max: +sorted[sorted.length - 1].toFixed(3),
        unit,
        safe_range: info.safe,
      }
    })
    return {
      observations_loaded: aiObs.length,
      contributors: owners.size,
      date_range: firstDate && lastDate
        ? `${new Date(firstDate).toISOString().slice(0,10)} → ${new Date(lastDate).toISOString().slice(0,10)}`
        : 'unknown',
      parameters: summary,
    }
  }, [aiObs])

  // Parameter table rows — same numbers as aiStats but enriched with safety
  // status for each row (computed from each individual reading). Used by the
  // Parameters sub-tab.
  const paramRows = useMemo(() => {
    if (!aiObs.length) return []
    const byParam = {}
    aiObs.forEach(o => {
      const t = o.observed_at ? new Date(o.observed_at).getTime() : 0
      ;(o.readings || []).forEach(r => {
        const v = parseFloat(r.value); if (!isFinite(v) || !r.parameter) return
        const k = r.parameter
        if (!byParam[k]) byParam[k] = { pts: [], unit: r.unit || '', safeCnt: 0, watchCnt: 0, concernCnt: 0 }
        byParam[k].pts.push({ v, t })
        const color = getSafetyColor(r.parameter, r.value)
        if (color === '#10b981') byParam[k].safeCnt++
        else if (color === '#f59e0b') byParam[k].watchCnt++
        else if (color === '#ef4444') byParam[k].concernCnt++
      })
    })
    return Object.entries(byParam).map(([param, d]) => {
      const values = d.pts.map(p => p.v)
      const sorted = [...values].sort((a, b) => a - b)
      const info = getParamInfo(param)
      // Time-ordered series for the sparkline, downsampled so a 900-reading
      // parameter still draws a legible ~48-point line.
      const ordered = [...d.pts].sort((a, b) => a.t - b.t).map(p => p.v)
      const step = Math.max(1, Math.ceil(ordered.length / 48))
      const series = ordered.filter((_, i) => i % step === 0)
      // Trend: recent third vs early third (only when there's enough history).
      let trend = null
      if (ordered.length >= 6) {
        const k = Math.max(2, Math.floor(ordered.length / 3))
        const early = ordered.slice(0, k), recent = ordered.slice(-k)
        const em = early.reduce((a, b) => a + b, 0) / early.length
        const rm = recent.reduce((a, b) => a + b, 0) / recent.length
        const pct = em !== 0 ? ((rm - em) / Math.abs(em)) * 100 : 0
        trend = { dir: pct > 5 ? 'up' : pct < -5 ? 'down' : 'flat', pct }
      }
      return {
        param, unit: d.unit, n: values.length, info, series, trend,
        min: +sorted[0].toFixed(3),
        median: +sorted[Math.floor(sorted.length/2)].toFixed(3),
        max: +sorted[sorted.length-1].toFixed(3),
        safeCnt: d.safeCnt, watchCnt: d.watchCnt, concernCnt: d.concernCnt,
      }
    }).sort((a, b) => b.n - a.n)
  }, [aiObs])

  // Per-location stats — # obs, # readings, last-obs date per site. Without
  // this the AI couldn't answer "how many observations at site X" because
  // the context was dataset-aggregate only. With Water Rangers Water Quality
  // Testers having 971 sites, this list is the only way AI can resolve a
  // site-specific question. Sorted by obs count.
  const locStats = useMemo(() => {
    if (!aiObs.length || !dsLocs.length) return []
    const byLoc = {}
    aiObs.forEach(o => {
      const lid = o.location_id
      if (!lid) return
      if (!byLoc[lid]) byLoc[lid] = { obs: 0, readings: 0, lastT: 0 }
      byLoc[lid].obs += 1
      byLoc[lid].readings += (o.readings || []).length
      if (o.observed_at) {
        const t = new Date(o.observed_at).getTime()
        if (t > byLoc[lid].lastT) byLoc[lid].lastT = t
      }
    })
    return dsLocs.map(l => {
      const s = byLoc[l.id] || { obs: 0, readings: 0, lastT: 0 }
      return {
        id: l.id, name: l.name, water_body: l.body_of_water,
        obs: s.obs, readings: s.readings,
        last_obs: s.lastT ? new Date(s.lastT).toISOString().slice(0, 10) : null,
      }
    }).sort((a, b) => b.obs - a.obs)
  }, [aiObs, dsLocs])

  // Per-site water-health grade — the thing that makes the dataset Map
  // genuinely useful and distinct from the global Site Map: every pin is
  // coloured by whether that site's readings are mostly safe / watch /
  // concern, so a community member sees problem spots at a glance.
  const siteHealthById = useMemo(() => {
    const acc = {}
    aiObs.forEach(o => {
      const lid = o.location_id
      if (!lid) return
      if (!acc[lid]) acc[lid] = { safe: 0, watch: 0, concern: 0, total: 0 }
      ;(o.readings || []).forEach(r => {
        const c = getSafetyColor(r.parameter, r.value)
        if (c === '#10b981') acc[lid].safe++
        else if (c === '#f59e0b') acc[lid].watch++
        else if (c === '#ef4444') acc[lid].concern++
        else return
        acc[lid].total++
      })
    })
    const out = {}
    Object.entries(acc).forEach(([lid, a]) => {
      if (a.total === 0) { out[lid] = { color: '#6366f1', label: 'Ungraded', ...a }; return }
      const concernPct = a.concern / a.total
      const flaggedPct = (a.concern + a.watch) / a.total
      if (concernPct >= 0.15)      out[lid] = { color: '#ef4444', label: 'Concern', ...a }
      else if (flaggedPct >= 0.30) out[lid] = { color: '#f59e0b', label: 'Watch', ...a }
      else                         out[lid] = { color: '#10b981', label: 'Healthy', ...a }
    })
    return out
  }, [aiObs])

  // Monthly observations timeline data (for the Timeline sub-tab).
  const timelineData = useMemo(() => {
    if (!aiObs.length) return []
    const byMonth = {}
    aiObs.forEach(o => {
      if (!o.observed_at) return
      const m = o.observed_at.slice(0, 7) // YYYY-MM
      byMonth[m] = (byMonth[m] || 0) + 1
    })
    return Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count }))
  }, [aiObs])

  // Plain-English read of the monthly timeline — so the chart actually tells
  // the user something ("monitoring is picking up / has gone quiet") instead of
  // being a bare line. This is about MONITORING EFFORT, not water quality.
  const timelineSummary = useMemo(() => {
    if (timelineData.length < 2) return null
    const counts = timelineData.map(d => d.count)
    const total = counts.reduce((a, b) => a + b, 0)
    const peak = timelineData.reduce((m, d) => d.count > m.count ? d : m, timelineData[0])
    const recent = timelineData[timelineData.length - 1]
    const half = Math.floor(timelineData.length / 2)
    const firstAvg = counts.slice(0, half).reduce((a, b) => a + b, 0) / Math.max(1, half)
    const lastAvg = counts.slice(half).reduce((a, b) => a + b, 0) / Math.max(1, counts.length - half)
    const dir = lastAvg > firstAvg * 1.2 ? 'rising' : lastAvg < firstAvg * 0.8 ? 'slowing' : 'steady'
    const fmtMonth = (m) => new Date(m + '-01').toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    return { total, months: timelineData.length, peak, recent, dir, fmtMonth }
  }, [timelineData])

  // QA status breakdown for the Overview sub-tab.
  const qaBreakdown = useMemo(() => {
    const counts = { raw: 0, reviewed: 0, qc_complete: 0, issue_found: 0, other: 0 }
    aiObs.forEach(o => {
      const k = o.checked
      if (counts[k] !== undefined) counts[k]++
      else counts.other++
    })
    return [
      { label: 'QC Complete', value: counts.qc_complete, color: '#10b981' },
      { label: 'Reviewed',    value: counts.reviewed,    color: '#f59e0b' },
      { label: 'Raw',         value: counts.raw,         color: '#94a3b8' },
      { label: 'Issue Found', value: counts.issue_found, color: '#ef4444' },
    ].filter(b => b.value > 0)
  }, [aiObs])

  // ── Insights tab: exploratory pattern discovery ────────────────────────────
  // Everything here is DESCRIPTIVE and computed from the real readings — it
  // finds which parameters move together and which stand out. Deliberately NO
  // health grade, trust score, or safety verdict: those would be authoritative
  // judgments about real water or the volunteers' data, which we do not make.
  const datasetInsights = useMemo(() => {
    if (aiObs.length < 4 || paramRows.length < 2) return null
    // One value per parameter per observation (for co-occurrence correlation).
    const rows = aiObs.map(o => {
      const m = {}
      ;(o.readings || []).forEach(r => {
        const v = parseFloat(r.value)
        if (isFinite(v) && r.parameter) m[r.parameter] = v
      })
      return m
    })
    const pearson = (xs, ys) => {
      const n = xs.length
      const mx = xs.reduce((a, b) => a + b, 0) / n
      const my = ys.reduce((a, b) => a + b, 0) / n
      let sxy = 0, sxx = 0, syy = 0
      for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
      if (sxx <= 0 || syy <= 0) return null
      return sxy / Math.sqrt(sxx * syy)
    }
    const params = paramRows.map(p => p.param)
    const label = (p) => p.replace(/_/g, ' ')
    // Pairwise correlations across observations where BOTH params were measured.
    const corrs = []
    for (let i = 0; i < params.length; i++) {
      for (let j = i + 1; j < params.length; j++) {
        const a = params[i], b = params[j]
        const xs = [], ys = []
        for (const m of rows) { if (m[a] != null && m[b] != null) { xs.push(m[a]); ys.push(m[b]) } }
        if (xs.length >= 8) {
          const r = pearson(xs, ys)
          if (r != null && Math.abs(r) >= 0.45) corrs.push({ a: label(a), b: label(b), r, n: xs.length })
        }
      }
    }
    corrs.sort((x, y) => Math.abs(y.r) - Math.abs(x.r))

    // Descriptive per-parameter stats (mean/sd → coefficient of variation).
    const valsBy = {}
    for (const m of rows) for (const k in m) (valsBy[k] = valsBy[k] || []).push(m[k])
    const varStats = Object.entries(valsBy)
      .filter(([, vs]) => vs.length >= 5)
      .map(([k, vs]) => {
        const mean = vs.reduce((a, b) => a + b, 0) / vs.length
        const sd = Math.sqrt(vs.reduce((a, v) => a + (v - mean) ** 2, 0) / vs.length)
        return { param: label(k), cv: mean !== 0 ? Math.abs(sd / mean) : 0, n: vs.length }
      })
    const mostVariable = varStats.length ? varStats.reduce((a, b) => b.cv > a.cv ? b : a) : null
    const mostStable   = varStats.length ? varStats.reduce((a, b) => b.cv < a.cv ? b : a) : null

    // Strongest trend from the already-computed paramRows.trend.
    const trended = paramRows.filter(p => p.trend && p.trend.dir !== 'flat')
      .sort((a, b) => Math.abs(b.trend.pct) - Math.abs(a.trend.pct))
    const strongestTrend = trended[0] || null

    const mostSampled = paramRows[0] || null // paramRows is sorted by n desc

    return { corrs: corrs.slice(0, 6), mostVariable, mostStable, strongestTrend, mostSampled }
  }, [aiObs, paramRows])

  const askAI = useCallback(async (question) => {
    const q = (question || aiInput).trim()
    if (!q || !selectedDs || aiThinking) return
    setAiInput('')
    const userMsg = { role: 'user', content: q }
    const history = [...aiMessages, userMsg]
    setAiMessages(history)
    setAiThinking(true)
    // Instant replay for the opening question of a thread (e.g. re-clicking a
    // curated chip): serve the cached answer without a model call.
    const cacheKey = `${selectedDs.id}::${q.toLowerCase()}`
    if (history.length === 1 && dsAiCache.has(cacheKey)) {
      setAiMessages([...history, { role: 'assistant', content: dsAiCache.get(cacheKey) }])
      setAiThinking(false)
      return
    }
    // Build the per-location breakdown the AI uses to answer site-specific
    // questions. Sites with 0 loaded obs are skipped from the list (kept in
    // the count). Cap at 800 entries to keep token use sane on giant
    // datasets — Water Quality Testers has 971 sites but they all fit.
    const sitesWithObs = locStats.filter(l => l.obs > 0)
    const shown = sitesWithObs.slice(0, 800)
    const omitted = sitesWithObs.length - shown.length
    const locListText = shown.map(l =>
      `- "${l.name}"${l.water_body ? ` (${l.water_body})` : ''}: ${l.obs} obs, ${l.readings} readings${l.last_obs ? `, last ${l.last_obs}` : ''}`
    ).join('\n') + (omitted > 0 ? `\n(+${omitted} more low-activity sites omitted)` : '')

    // Stable anonymous contributor labels. WR's public API only exposes an
    // owner_id UUID per observation — never a name (verified: /users
    // endpoints 500, /contributors 406). So we can't show "James Woodrich";
    // instead each owner_id gets a stable "Contributor N" label, ordered by
    // observation count, so the AI can still attribute rows truthfully.
    const ownerCounts = {}
    aiObs.forEach(o => { if (o.owner_id) ownerCounts[o.owner_id] = (ownerCounts[o.owner_id] || 0) + 1 })
    const ownerLabel = {}
    Object.keys(ownerCounts)
      .sort((a, b) => ownerCounts[b] - ownerCounts[a])
      .forEach((id, i) => { ownerLabel[id] = `Contributor ${i + 1}` })

    // Compact per-observation log so the AI can answer ROW-level questions
    // (what was measured on date X, at which site, by which contributor).
    // The FULL log with every reading is far too big for Groq's free tier
    // (~24KB ceiling), so the log is QUESTION-AWARE: rows for any site or
    // date mentioned in the question are ALWAYS included (so "obs at
    // Bridgeview" works even if Bridgeview's single obs is years old), then
    // recent rows fill whatever budget is left.
    const locName = {}
    dsLocs.forEach(l => { locName[l.id] = l.name })
    const logEntries = [...aiObs]
      .sort((a, b) => (b.observed_at || '').localeCompare(a.observed_at || ''))
      .map(o => {
        const date = (o.observed_at || '').slice(0, 10) || '?'
        const site = (locName[o.location_id] || '?').slice(0, 30)
        const who = ownerLabel[o.owner_id] || '?'
        const qa = (o.checked || '?')
        const reads = (o.readings || [])
          .filter(r => r.value != null && r.value !== '')
          .map(r => `${r.parameter}=${r.value}${r.unit && r.unit !== 'nil' ? r.unit : ''}`)
          .join(' ')
        return { locId: o.location_id, date, text: `${date} | ${site} | ${who} | ${qa} | ${reads}` }
      })
    // Which sites does the question name? Match on 5+ char distinctive
    // words from the site name. Common words are filtered so "Lake" or
    // "River" don't drag in every site. (NOTE: `stop` and `qLower` must be
    // declared here — referencing a bare `stop` resolves to the global
    // window.stop() function and crashes with "stop.has is not a function".)
    const qLower = q.toLowerCase()
    const stop = new Set(['water','lake','river','near','pond','park','bay','creek','marsh','road','street','point','bridge','beach','dock','site','area','plant','north','south','east','west','great','little','first','second'])
    const qSiteIds = new Set(
      dsLocs.filter(l => {
        const toks = (l.name + ' ' + (l.water_body || '')).toLowerCase()
          .split(/[^a-z0-9]+/).filter(t => t.length >= 5 && !stop.has(t))
        return toks.some(t => qLower.includes(t))
      }).map(l => l.id)
    )
    // Which years / dates does the question name?
    const qDates = q.match(/\b20[12]\d(?:-\d{2}){0,2}\b/g) || []
    // Three priority tiers: a site named in the question is the most
    // specific signal, then a date/year, then everything else (recent).
    // ONE hard budget cap covers all tiers so the context can never blow
    // past Groq's ceiling — a bare year like "2022" can match hundreds of
    // rows, so it must not bypass the cap. Site-matched rows are listed
    // first, so a named site (which has few rows) always lands.
    const dateMatch = (e) => qDates.length > 0 && qDates.some(h => e.date.startsWith(h))
    // Only ship the (large) per-row observation log when the question is
    // actually row-level — it names a site or date, or asks who/when/which-note.
    // Aggregate questions ("summarise", "which params are unsafe", "trends",
    // "QA status") are answered from the compact per-parameter + per-location
    // blocks alone, so we drop the log entirely. That cuts the prompt from
    // ~13KB to ~2KB for the common case and is the single biggest speed-up.
    const rowLevel = qSiteIds.size > 0 || qDates.length > 0 ||
      /\b(who|whom|contributor|by whom|note|notes|comment|measured|which site|what site|on 20\d\d)\b/.test(qLower)
    let logText = '', logIncluded = 0
    if (rowLevel) {
      const siteMatched = logEntries.filter(e => qSiteIds.has(e.locId))
      const dateMatched = logEntries.filter(e => !qSiteIds.has(e.locId) && dateMatch(e))
      const filler      = logEntries.filter(e => !qSiteIds.has(e.locId) && !dateMatch(e))
      for (const e of [...siteMatched, ...dateMatched, ...filler]) {
        if (logText.length + e.text.length > 11000) break
        logText += e.text + '\n'; logIncluded++
      }
    }
    const logNote = !rowLevel
      ? '\n(Row-level log omitted for speed on this question. Name a specific site or date to pull the exact rows.)'
      : logIncluded < logEntries.length
        ? `\n(${logIncluded} of ${logEntries.length} observations shown: rows matching the question's site/date come first, then the most-recent others. If asked about a row not shown here, say it isn't in this view rather than guessing.)`
        : ''

    const context = `Dataset: "${selectedDs.name}"
Description: ${selectedDs.description || '(none)'}
Status: ${selectedDs.dormant ? 'DORMANT' : 'ACTIVE'}${selectedDs.share_with_datastream ? ', shared on DataStream' : ''}
Active since: ${selectedDs.start_date || 'unknown'}
Last observation: ${selectedDs.last_observation_at || 'unknown'}
Total locations in dataset: ${dsLocs.length}
Contributors: ${Object.keys(ownerCounts).length} unique (anonymous — WR's public API does not publish observer names, only IDs)
Data completeness: ${aiObsComplete ? `complete — all ${aiObs.length} observations are loaded` : `partial — ${aiObs.length} observations loaded, dataset has more (cap reached)`}

Per-parameter stats from loaded observations:
${aiStats ? JSON.stringify(aiStats, null, 2) : '(no observations loaded yet)'}

Per-location breakdown (${sitesWithObs.length} of ${dsLocs.length} sites have observations in the loaded data):
${locListText || '(no per-location data available)'}

Observation log — every observation as one row (date | site | contributor | QA status | readings):
${logText || '(no observations)'}${logNote}`
    try {
      const { data } = await api.post('/ai/public-chat', {
        messages: [
          { role: 'system', content: `You are analysing a Water Rangers community-monitoring dataset. Use ONLY the context below to answer — never invent numbers, names, dates, or values.

Rules:
- For dataset totals (observations, readings, contributors), use the explicit fields in the context.
- For SITE-SPECIFIC questions (e.g. "how many obs at Gazebo"), use the "Per-location breakdown". Match by substring on the site name. If not found, say so and list the closest names.
- For per-parameter stats (min/median/max), use the "Per-parameter stats" JSON.
- For ROW-LEVEL questions — what was measured on a specific date, at a specific site, by whom, what a reading's value was — use the "Observation log". Each row is: date | site | contributor | QA status | readings. Read the relevant row(s) and quote the exact values.
- "Who made an observation": the log gives an anonymous label like "Contributor 3". Water Rangers' public API does NOT publish real observer names — so answer with the contributor label and state plainly that real names are not available via the public data. Never invent a name.
- If the Observation log shows "showing N most-recent of M" and the user asks about a date/observation not in those rows, say it falls outside the loaded log rather than guessing.
- If "Data completeness: partial", qualify totals with "from the X observations loaded".
- Cite real values from the context; never round wildly or invent.
- "safe_range" values in the context are general reference ranges for aquatic life, not drinking-water standards and not Water Rangers' own bands. Call them "reference ranges". Never say the water is safe or unsafe to drink or swim in; for that, point to the local public health unit.
- Keep answers tight (max ~5 short paragraphs or bullets).
- FORMATTING: your reply is rendered as Markdown, so use it well. Lead with a one-line **bold takeaway**. Use a compact Markdown table when comparing several parameters or sites (keep it to 3-4 columns so it fits), short bullet lists otherwise, and **bold** for key numbers. No headings larger than "###". Do not wrap the whole answer in a code block.

${context}` },
          ...history,
        ],
        max_tokens: 600,
        source: 'data-explorer',
      })
      const reply = data.reply || 'No response.'
      if (history.length === 1 && reply && reply !== 'No response.') dsAiCache.set(cacheKey, reply)
      setAiMessages([...history, { role: 'assistant', content: reply }])
    } catch (e) {
      setAiMessages([...history, { role: 'assistant', content: 'AI is unavailable right now. Try again in a moment.' }])
    } finally {
      setAiThinking(false)
    }
  }, [aiInput, selectedDs, aiMessages, aiThinking, aiStats, aiObs.length, dsLocs.length, aiObsComplete, locStats])

  // Filter locations
  const filteredLocs = useMemo(() => {
    if (!locSearch) return locations.slice(0, 50)
    const s = locSearch.toLowerCase()
    return locations.filter(l =>
      (l.name || '').toLowerCase().includes(s) ||
      (l.body_of_water || '').toLowerCase().includes(s) ||
      (l.country || '').toLowerCase().includes(s)
    ).slice(0, 50)
  }, [locations, locSearch])

  // CSV export
  const exportCSV = () => {
    if (tab === 'observations' && selectedLoc && locObs.length) {
      const h = ['Date', 'Location', 'QA', 'Parameter', 'Value', 'Unit', 'Equipment', 'Reference check']
      const rows = []
      locObs.forEach(o => (o.readings || []).forEach(r => {
        const safe = getSafetyColor(r.parameter, r.value)
        rows.push([o.observed_at, selectedLoc.name, o.checked, r.parameter, r.value, r.unit || '', r.equipment || '', safe === '#10b981' ? 'IN RANGE' : safe === '#f59e0b' ? 'WATCH' : safe === '#ef4444' ? 'OUTSIDE RANGE' : ''])
      }))
      const csv = [h, ...rows].map(r => r.map(c => `"${(c||'').toString().replace(/"/g,'""')}"`).join(',')).join('\n')
      const blob = new Blob([csv], { type: 'text/csv' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${selectedLoc.name}-observations.csv`; a.click()
    } else if (tab === 'datasets') {
      const h = ['Name', 'Description', 'Start Date', 'Active', 'DataStream', 'Permalink']
      const csv = [h, ...data.map(d => [d.name, d.description||'', d.start_date||'', !d.dormant, d.share_with_datastream, d.permalink||''])].map(r => r.map(c => `"${(c||'').toString().replace(/"/g,'""')}"`).join(',')).join('\n')
      const blob = new Blob([csv], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'datasets.csv'; a.click()
    }
  }

  return (
    <div style={{ minHeight: 'calc(100vh - 130px)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div>
          <h1 style={{ color: 'var(--text)', fontSize: 20, fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Database size={20} color="#14b8a6" /> Data Explorer
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 2 }}>
            {tab === 'observations' ? `${locations.length.toLocaleString()} monitoring sites · Pick a location to see its data` : `${data.length} ${tab} loaded`}
          </p>
        </div>
        <button onClick={exportCSV} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', background: 'rgba(20,184,166,.06)', border: '1px solid rgba(20,184,166,.15)', borderRadius: 8, color: '#14b8a6', fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>
          <Download size={11} /> Export CSV
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 2, marginBottom: 12, borderBottom: '1px solid var(--border)' }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            display: 'flex', alignItems: 'center', gap: 5, padding: '7px 14px',
            background: tab === t.id ? `${t.color}12` : 'transparent',
            border: 'none', borderBottom: tab === t.id ? `2px solid ${t.color}` : '2px solid transparent',
            color: tab === t.id ? t.color : 'var(--text-muted)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}><t.icon size={13} /> {t.label}</button>
        ))}
      </div>

      {error && (
        <div style={{ padding: 8, borderRadius: 8, marginBottom: 8, background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.15)', color: '#fca5a5', fontSize: 11 }}>
          <AlertTriangle size={12} style={{ marginRight: 4 }} />{error}
        </div>
      )}

      {/* ══════ OBSERVATIONS — Location-first ══════ */}
      {tab === 'observations' && (
        <div style={{ display: 'grid', gridTemplateColumns: selectedLoc ? '280px 1fr' : '1fr', gap: 12 }}>
          {/* Location picker */}
          <div>
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <Search size={13} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input data-tour="explorer-search" value={locSearch} onChange={e => setLocSearch(e.target.value)}
                placeholder="Search 9,444 sites..."
                style={{ width: '100%', padding: '7px 8px 7px 28px', borderRadius: 8, fontSize: 11, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', boxSizing: 'border-box', outline: 'none' }} />
            </div>
            {locsLoading ? (
              <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 11 }}><RefreshCw size={14} className="animate-spin" /> Loading sites...</div>
            ) : (
              <div style={{ maxHeight: selectedLoc ? 500 : 400, overflowY: 'auto' }}>
                {filteredLocs.map(loc => (
                  <div key={loc.id} onClick={() => setSelectedLoc(loc)} style={{
                    padding: '8px 10px', borderRadius: 8, cursor: 'pointer', marginBottom: 3,
                    background: selectedLoc?.id === loc.id ? 'rgba(99,102,241,.12)' : 'var(--card-bg)',
                    border: `1px solid ${selectedLoc?.id === loc.id ? 'rgba(99,102,241,.3)' : 'var(--border)'}`,
                  }}>
                    <div style={{ color: 'var(--text)', fontSize: 11, fontWeight: 600 }}>{loc.name}</div>
                    <div style={{ display: 'flex', gap: 6, fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>
                      <span>{loc.country}</span>
                      <span>·</span>
                      <span>{(loc.water_body_type || '').replace(/_/g, ' ')}</span>
                      <span>·</span>
                      <span>{(loc.tested_parameters || []).length} params</span>
                    </div>
                  </div>
                ))}
                {filteredLocs.length === 0 && <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: 11, textAlign: 'center' }}>No sites match "{locSearch}"</div>}
                {!locSearch && <div style={{ padding: 8, color: 'var(--text-muted)', fontSize: 9, textAlign: 'center' }}>Search to find specific sites from {locations.length.toLocaleString()} total</div>}
              </div>
            )}
          </div>

          {/* Observations for selected location */}
          {selectedLoc && (
            <div>
              {/* Location header */}
              <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: 'var(--text)', fontSize: 15, fontWeight: 800, margin: 0 }}><MapPin size={14} style={{ marginRight: 4 }} />{selectedLoc.name}</h3>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {selectedLoc.body_of_water} · {(selectedLoc.water_body_type || '').replace(/_/g, ' ')} · {selectedLoc.country}
                    </div>
                  </div>
                  {selectedLoc.reference_photo_url && (
                    <img src={selectedLoc.reference_photo_url} alt="" style={{ width: 60, height: 45, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--border)' }} onError={e => e.target.style.display='none'} />
                  )}
                </div>
                {selectedLoc.tested_parameters && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginTop: 6 }}>
                    {selectedLoc.tested_parameters.map((p, i) => (
                      <span key={i} style={{ fontSize: 9, padding: '1px 5px', borderRadius: 4, background: 'rgba(99,102,241,.06)', color: '#a78bfa' }}>
                        {p.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}
                {selectedLoc.permalink && (
                  <a href={selectedLoc.permalink} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#6366f1', fontSize: 10, marginTop: 6 }}>
                    <ExternalLink size={9} /> View on Water Rangers
                  </a>
                )}
              </div>

              {/* Observations list */}
              {locObsLoading ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 11 }}><RefreshCw size={14} className="animate-spin" /> Loading observations...</div>
              ) : locObs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 12 }}>No observations found for this site</div>
              ) : (
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6 }}>{locObs.length} observations at this site</div>
                  {/* Safety legend */}
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 10, color: 'var(--text-muted)' }}>
                    <span><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: '#10b981', marginRight: 3 }}/>In range</span>
                    <span><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: '#f59e0b', marginRight: 3 }}/>Watch</span>
                    <span><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: '#ef4444', marginRight: 3 }}/>Concern</span>
                  </div>
                  {locObs.map((o, i) => {
                    const quantR = (o.readings || []).filter(r => r.value != null && r.unit && r.unit !== 'nil')
                    const qualR = (o.readings || []).filter(r => !r.unit || r.unit === 'nil')
                    const isExp = expandedObs === (o.id || i)
                    const qa = QA_STATUS[o.checked] || { label: o.checked || '?', color: '#94a3b8' }
                    return (
                      <div key={o.id || i} onClick={() => setExpandedObs(isExp ? null : (o.id || i))} style={{
                        background: 'var(--card-bg)', border: `1px solid ${isExp ? 'rgba(99,102,241,.3)' : 'var(--border)'}`,
                        borderRadius: 10, padding: 10, marginBottom: 5, cursor: 'pointer',
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ color: 'var(--text)', fontSize: 12, fontWeight: 700 }}>
                              {o.observed_at ? new Date(o.observed_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '?'}
                            </span>
                            <span style={{ padding: '1px 6px', borderRadius: 5, fontSize: 9, fontWeight: 700, background: `${qa.color}15`, color: qa.color }}>{qa.label}</span>
                            {(o.photos||[]).length > 0 && <span style={{ fontSize: 10, color: '#ec4899' }}><Camera size={10}/> {o.photos.length}</span>}
                          </div>
                          <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>{isExp ? '▲' : '▼'} {quantR.length} readings</span>
                        </div>
                        {/* Reading badges */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                          {quantR.slice(0, isExp ? 999 : 6).map((r, j) => (
                            <span key={j} style={{
                              fontSize: 10, padding: '2px 5px', borderRadius: 4, display: 'flex', alignItems: 'center',
                              background: `${getSafetyColor(r.parameter, r.value)}10`, border: `1px solid ${getSafetyColor(r.parameter, r.value)}20`,
                            }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: getSafetyColor(r.parameter, r.value), marginRight: 3 }}/>
                              {(r.parameter||'').replace(/_/g,' ')}: <strong style={{ marginLeft: 2 }}>{r.value}</strong>
                              <span style={{ color: 'var(--text-muted)', marginLeft: 2, fontSize: 9 }}>{(r.unit||'').replace(/_/g,'/')}</span>
                            </span>
                          ))}
                          {!isExp && quantR.length > 6 && <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>+{quantR.length - 6}</span>}
                        </div>
                        {/* Expanded details */}
                        {isExp && (
                          <div style={{ marginTop: 8, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                            {(() => {
                              // automatic-check note: orange unless Water Rangers says it was cleared
                              const qn = qaNoteInfo(o)
                              if (!qn) return null
                              if (qn.kind === 'cleared') return (
                                <div data-qa="cleared" style={{ padding: '5px 8px', borderRadius: 6, marginBottom: 6, background: 'rgba(56,189,248,.06)', border: '1px solid rgba(56,189,248,.18)', fontSize: 11, color: 'var(--text-muted)' }}>
                                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>✓ Automatic check flagged this, since cleared.</span> {qn.by}.<br />
                                  <span>Original flag: {qn.text}</span>
                                </div>
                              )
                              return <div data-qa="warn" style={{ padding: '5px 8px', borderRadius: 6, marginBottom: 6, background: 'rgba(245,158,11,.06)', fontSize: 11, color: '#fbbf24' }}>⚠️ {qn.text}</div>
                            })()}
                            {quantR.map((r, j) => {
                              const info = getParamInfo(r.parameter)
                              return (
                                <div key={j} style={{ padding: '3px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: getSafetyColor(r.parameter, r.value) }}/>
                                    <strong>{info.emoji} {(r.parameter||'').replace(/_/g,' ')}</strong>
                                    <span style={{ color: getSafetyColor(r.parameter, r.value), fontWeight: 800 }}>{r.value} {(r.unit||'').replace(/_/g,'/')}</span>
                                    {info.safe !== '—' && <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>(reference: {info.safe})</span>}
                                  </div>
                                  {info.explain && <div style={{ color: 'var(--text-muted)', fontSize: 10, marginLeft: 14 }}>{info.explain}</div>}
                                  {r.equipment && <div style={{ color: 'var(--text-muted)', fontSize: 9, marginLeft: 14 }}>🔬 {equipmentName(r.equipment)}</div>}
                                </div>
                              )
                            })}
                            {qualR.length > 0 && (
                              <div style={{ marginTop: 6 }}>
                                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text)', marginBottom: 3 }}>👁️ Visual Observations</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                                  {qualR.map((r, j) => <span key={j} style={{ fontSize: 10, padding: '2px 5px', borderRadius: 4, background: 'rgba(255,255,255,.04)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>{(r.parameter||'').replace(/_/g,' ')}: {r.value}</span>)}
                                </div>
                              </div>
                            )}
                            {(o.photos||[]).length > 0 && (
                              <div style={{ marginTop: 6, display: 'flex', gap: 4 }}>
                                {o.photos.map((p, j) => <img key={j} src={typeof p === 'string' ? p : p.url} alt="" style={{ height: 70, borderRadius: 6, border: '1px solid var(--border)' }} onError={e => e.target.style.display='none'}/>)}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* No location selected */}
          {!selectedLoc && !locsLoading && (
            <div style={{ display: 'none' }}/>
          )}
        </div>
      )}

      {/* ══════ DATASETS ══════ */}
      {tab === 'datasets' && !selectedDs && (
        <div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={dsSearch} onChange={e => setDsSearch(e.target.value)} placeholder={`Search ${data.length} datasets…`}
              style={{ padding: '6px 10px', borderRadius: 7, fontSize: 11, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', width: 220 }} />
            {/* Organization filter — the NORDIK-style grouping WR shows. */}
            {dsOrgList.length > 0 && (
              <select value={dsOrgFilter} onChange={e => setDsOrgFilter(e.target.value)}
                title="Filter by organization"
                style={{ padding: '5px 9px', borderRadius: 7, fontSize: 11, fontWeight: 600, background: dsOrgFilter ? 'rgba(245,158,11,.12)' : 'var(--card-bg)', border: `1px solid ${dsOrgFilter ? 'rgba(245,158,11,.4)' : 'var(--border)'}`, color: dsOrgFilter ? '#f59e0b' : 'var(--text)', cursor: 'pointer', maxWidth: 220 }}>
                <option value="">🏢 All organizations ({dsOrgList.length})</option>
                {dsOrgList.map(o => <option key={o.name} value={o.name}>{o.name} ({o.count})</option>)}
              </select>
            )}
            {['', 'active', 'dormant', 'datastream'].map(f => (
              <button key={f} onClick={() => setDsStatusFilter(f)} style={{
                padding: '4px 9px', borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                background: dsStatusFilter === f ? 'rgba(99,102,241,.14)' : 'transparent',
                border: dsStatusFilter === f ? '1px solid rgba(99,102,241,.35)' : '1px solid var(--border)',
                color: dsStatusFilter === f ? '#a78bfa' : 'var(--text-muted)',
              }}>
                {f === '' ? `All (${data.length})` : f === 'active' ? `Active (${data.filter(d=>!d.dormant).length})` : f === 'dormant' ? `Dormant (${data.filter(d=>d.dormant).length})` : `DataStream (${data.filter(d=>d.share_with_datastream).length})`}
              </button>
            ))}
            {(dsOrgFilter || dsStatusFilter || dsSearch) && (
              <button onClick={() => { setDsOrgFilter(''); setDsStatusFilter(''); setDsSearch('') }}
                style={{ padding: '4px 9px', borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: 'pointer', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>✕ Clear</button>
            )}
            <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: 10 }}>
              <Sparkles size={11} style={{ verticalAlign: -1, color: '#a78bfa' }}/> Click any dataset to open the AI analysis hub
            </span>
          </div>
          {loading ? <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Loading datasets…</div> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 8 }}>
              {data.filter(ds => {
                if (dsSearch && !(ds.name||'').toLowerCase().includes(dsSearch.toLowerCase()) && !(ds.description||'').toLowerCase().includes(dsSearch.toLowerCase())) return false
                if (dsOrgFilter && dsOrg(ds, orgMap) !== dsOrgFilter) return false
                if (dsStatusFilter === 'active' && ds.dormant) return false
                if (dsStatusFilter === 'dormant' && !ds.dormant) return false
                if (dsStatusFilter === 'datastream' && !ds.share_with_datastream) return false
                return true
              }).map((ds, i) => (
                <div key={ds.id||i}
                  onClick={() => { setSelectedDs(ds); setAiMessages([]); setDsSubTab('ai'); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                  style={{
                    background: 'var(--card-bg)', border: '1px solid var(--border)',
                    borderLeft: `3px solid ${ds.dormant ? '#94a3b8' : '#10b981'}`,
                    borderRadius: 10, padding: 12,
                    cursor: 'pointer', transition: 'all 0.15s', position: 'relative',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = 'rgba(167,139,250,0.45)'; e.currentTarget.style.borderLeftColor = ds.dormant ? '#94a3b8' : '#10b981'; e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 6px 18px rgba(99,102,241,0.12)' }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.borderLeftColor = ds.dormant ? '#94a3b8' : '#10b981'; e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = 'none' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4, gap: 6 }}>
                    <div style={{ flex: 1, paddingRight: 6, minWidth: 0 }}>
                      <h4 style={{ color: 'var(--text)', fontSize: 13, fontWeight: 700, margin: 0 }}>{ds.name}</h4>
                      {dsOrg(ds, orgMap) && (
                        <div onClick={e => { e.stopPropagation(); setDsOrgFilter(dsOrg(ds, orgMap)) }}
                          title={`Show only ${dsOrg(ds, orgMap)} datasets`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 3, fontSize: 10, fontWeight: 600, color: '#f59e0b', cursor: 'pointer' }}>
                          <Building2 size={10}/> {dsOrg(ds, orgMap)}
                        </div>
                      )}
                    </div>
                    <span style={{ padding: '2px 6px', borderRadius: 6, fontSize: 9, fontWeight: 700, background: ds.dormant ? 'rgba(239,68,68,.10)' : 'rgba(16,185,129,.10)', color: ds.dormant ? '#ef4444' : '#10b981', whiteSpace: 'nowrap' }}>{ds.dormant ? 'DORMANT' : 'ACTIVE'}</span>
                  </div>
                  {ds.description && <p style={{ color: 'var(--text-muted)', fontSize: 11, lineHeight: 1.45, margin: '2px 0 6px', maxHeight: 50, overflow: 'hidden' }}>{ds.description}</p>}
                  {/* Parameter chips — what this dataset measures (WR doesn't show this). */}
                  {(() => {
                    const ps = dsParams(ds)
                    if (!ps.length) return null
                    return (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', margin: '2px 0 7px' }}>
                        <span style={{ fontSize: 9.5, fontWeight: 800, color: '#6366f1', textTransform: 'uppercase', letterSpacing: '.04em', marginRight: 2 }}>🧪 {ps.length} params</span>
                        {ps.slice(0, 6).map(p => (
                          <span key={p} style={{ fontSize: 9.5, padding: '1px 6px', borderRadius: 999, background: 'rgba(99,102,241,.08)', border: '1px solid rgba(99,102,241,.18)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{p.replace(/_/g, ' ')}</span>
                        ))}
                        {ps.length > 6 && <span style={{ fontSize: 9.5, color: 'var(--text-muted)', fontWeight: 700 }}>+{ps.length - 6}</span>}
                      </div>
                    )
                  })()}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 10, color: 'var(--text-muted)' }}>
                    {ds.start_date && <span>Since {new Date(ds.start_date).toLocaleDateString()}</span>}
                    {ds.last_observation_at && <span>· Last {new Date(ds.last_observation_at).toLocaleDateString()}</span>}
                    {ds.share_with_datastream && <span style={{ color: '#14b8a6', fontWeight: 700 }}>· DataStream</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 5, marginTop: 7, flexWrap: 'wrap' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 8px', borderRadius: 5,
                      background: 'rgba(167,139,250,.10)', border: '1px solid rgba(167,139,250,.30)',
                      color: '#a78bfa', fontSize: 10, fontWeight: 700,
                    }}><Sparkles size={9}/> Open analysis hub</span>
                    {ds.permalink && <a href={ds.permalink} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 7px', borderRadius: 5, background: 'rgba(99,102,241,.06)', color: '#a78bfa', fontSize: 10, fontWeight: 600, textDecoration: 'none' }}><ExternalLink size={9}/> WR site</a>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══════ DATASET DETAIL / ANALYSIS HUB ══════ */}
      {tab === 'datasets' && selectedDs && (
        <div>
          {/* Header */}
          <div style={{ marginBottom: 10 }}>
            <button onClick={() => setSelectedDs(null)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 9px', borderRadius: 6, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)', fontSize: 11, fontWeight: 600, cursor: 'pointer', marginBottom: 8 }}>
              <ArrowLeft size={12}/> All datasets
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <h2 style={{ color: 'var(--text)', fontSize: 18, fontWeight: 900, margin: 0 }}>{selectedDs.name}</h2>
                {selectedDs.description && <p style={{ color: 'var(--text-muted)', fontSize: 11, lineHeight: 1.5, margin: '4px 0 0', maxWidth: 800 }}>{selectedDs.description}</p>}
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700, background: selectedDs.dormant ? 'rgba(239,68,68,.10)' : 'rgba(16,185,129,.10)', color: selectedDs.dormant ? '#ef4444' : '#10b981' }}>{selectedDs.dormant ? 'DORMANT' : 'ACTIVE'}</span>
                {selectedDs.share_with_datastream && <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700, background: 'rgba(20,184,166,.10)', color: '#14b8a6' }}>DataStream</span>}
                {selectedDs.permalink && <a href={selectedDs.permalink} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 8px', borderRadius: 6, background: 'rgba(99,102,241,.10)', color: '#a78bfa', fontSize: 10, fontWeight: 700, textDecoration: 'none' }}><ExternalLink size={9}/> View on WR</a>}
              </div>
            </div>
          </div>

          {/* Stat tiles. When the dataset is bigger than what we paginated
              we append a "+" so the number doesn't look like the WHOLE thing.
              Locations is always exact (single API call returns them all). */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 10 }}>
            {[
              { label: 'Observations', value: aiObsLoading ? '…' : `${aiObs.length.toLocaleString()}${aiObsComplete ? '' : '+'}`, icon: Eye, color: '#6366f1', partial: !aiObsComplete && !aiObsLoading },
              { label: 'Readings',     value: aiObsLoading ? '…' : `${aiObs.reduce((s, o) => s + (o.readings||[]).length, 0).toLocaleString()}${aiObsComplete ? '' : '+'}`, icon: FlaskConical, color: '#14b8a6', partial: !aiObsComplete && !aiObsLoading },
              { label: 'Locations',    value: dsLocsLoading ? '…' : dsLocs.length.toLocaleString(), icon: MapPin, color: '#f59e0b' },
              { label: 'Contributors', value: aiObsLoading ? '…' : `${aiStats?.contributors || 0}${aiObsComplete ? '' : '+'}`, icon: Users, color: '#ec4899', partial: !aiObsComplete && !aiObsLoading },
              { label: 'Parameters',   value: aiObsLoading ? '…' : paramRows.length.toLocaleString(), icon: BarChart3, color: '#a78bfa' },
              { label: 'Date range',   value: aiStats?.date_range || '—', icon: Calendar, color: '#6366f1', wide: true },
            ].map((t, i) => (
              <div key={i} title={t.partial ? 'Showing sample — dataset has more observations than the paginated cap' : ''} style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, display: 'flex', alignItems: 'center', gap: 8, gridColumn: t.wide ? 'span 2' : 'auto', position: 'relative' }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: `${t.color}15`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.color }}><t.icon size={16}/></div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{t.label}</div>
                  <div style={{ color: 'var(--text)', fontSize: t.wide ? 12 : 16, fontWeight: 900 }}>{t.value}</div>
                </div>
                {t.partial && <span style={{ position: 'absolute', top: 4, right: 6, fontSize: 8, fontWeight: 800, color: '#f59e0b', background: 'rgba(245,158,11,0.10)', padding: '1px 5px', borderRadius: 4, letterSpacing: '0.04em' }}>SAMPLE</span>}
              </div>
            ))}
          </div>

          {/* Sub-tab navigation */}
          <div style={{ display: 'flex', gap: 2, marginBottom: 10, borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            {[
              { id: 'ai',         label: 'AI Assistant', icon: Sparkles,    color: '#a78bfa' },
              { id: 'insights',   label: 'Insights',     icon: Activity,     color: '#8b5cf6' },
              { id: 'parameters', label: 'Parameters',   icon: FlaskConical, color: '#14b8a6' },
              { id: 'map',        label: 'Map',          icon: MapIcon,      color: '#f59e0b' },
              { id: 'timeline',   label: 'Timeline',     icon: TrendingUp,   color: '#6366f1' },
              { id: 'observations', label: 'Observations', icon: Eye,        color: '#ec4899' },
            ].map(t => (
              <button key={t.id} onClick={() => setDsSubTab(t.id)} style={{
                display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px',
                background: dsSubTab === t.id ? `${t.color}14` : 'transparent',
                border: 'none', borderBottom: dsSubTab === t.id ? `2px solid ${t.color}` : '2px solid transparent',
                color: dsSubTab === t.id ? t.color : 'var(--text-muted)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
              }}><t.icon size={12}/> {t.label}</button>
            ))}
          </div>

          {/* ─── AI sub-tab ─── */}
          {dsSubTab === 'ai' && (
            <div style={{
              background: 'linear-gradient(135deg, rgba(99,102,241,0.06), rgba(20,184,166,0.04))',
              border: '1px solid rgba(99,102,241,0.25)', borderRadius: 12, padding: 12,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                <Sparkles size={14} color="#a78bfa" />
                <strong style={{ color: 'var(--text)', fontSize: 12 }}>Ask AI about this dataset</strong>
                <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>
                  {aiObsLoading
                    ? `· streaming… ${aiObs.length} obs loaded so far`
                    : `· grounded in ${aiObs.length}${aiObsComplete ? '' : '+'} obs / ${aiObs.reduce((s, o) => s + (o.readings||[]).length, 0)}${aiObsComplete ? '' : '+'} readings / ${dsLocs.length} sites / ${aiStats?.contributors ?? '?'} contributors`}
                </span>
              </div>
              {/* Transparency. The AI sees the dataset metadata + a JSON of
                  per-parameter min/median/max + the contributor count, all
                  computed from the actual Water Rangers API response — not
                  free-form, not the LLM's general knowledge. We also tell it
                  whether the loaded data is the FULL dataset or a sample so it
                  doesn't pretend to know totals beyond what it was given. */}
              <div style={{ fontSize: 9, color: 'var(--text-muted)', marginBottom: 10, padding: '4px 8px', borderRadius: 6, background: aiObsComplete ? 'rgba(16,185,129,0.05)' : 'rgba(245,158,11,0.06)', border: aiObsComplete ? '1px solid rgba(16,185,129,0.15)' : '1px solid rgba(245,158,11,0.20)' }}>
                {aiObsComplete
                  ? 'Live data from Water Rangers API · complete dataset loaded · AI answers reference only these observations'
                  : 'Live data from Water Rangers API · this is a sample (dataset exceeds the 2,000-obs cap) · the AI knows it\'s seeing partial data and will say so when relevant'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                {[
                  'Summarise the key findings.',
                  'Any unusual or out-of-range values in this data?',
                  'Which parameters are outside the reference ranges?',
                  'What trends or patterns stand out?',
                  'How does the data quality look (QA status)?',
                ].map(q => (
                  <button key={q} onClick={() => askAI(q)} disabled={aiThinking || aiObsLoading}
                    style={{
                      padding: '4px 9px', borderRadius: 999, fontSize: 10, fontWeight: 600,
                      background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.25)',
                      color: '#a78bfa', cursor: (aiThinking || aiObsLoading) ? 'wait' : 'pointer',
                      opacity: (aiThinking || aiObsLoading) ? 0.5 : 1,
                    }}>{q}</button>
                ))}
              </div>
              {aiMessages.length > 0 && (
                <div style={{ maxHeight: 360, overflowY: 'auto', marginBottom: 10, paddingRight: 4 }}>
                  {aiMessages.map((m, i) => (
                    <div key={i} style={{
                      padding: '8px 10px', borderRadius: 8, marginBottom: 5, fontSize: 11, lineHeight: 1.55,
                      background: m.role === 'user' ? 'rgba(99,102,241,.10)' : 'var(--card-bg)',
                      border: m.role === 'user' ? '1px solid rgba(99,102,241,.20)' : '1px solid var(--border)',
                      color: 'var(--text)', whiteSpace: m.role === 'user' ? 'pre-wrap' : 'normal',
                      overflowX: 'auto',
                    }}>
                      <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 3 }}>
                        {m.role === 'user' ? 'You' : 'AI'}
                      </div>
                      {m.role === 'user' ? m.content : <MarkdownLite text={m.content} />}
                    </div>
                  ))}
                  {aiThinking && (
                    <div style={{ padding: '6px 9px', fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <RefreshCw size={11} className="animate-spin" /> Thinking…
                    </div>
                  )}
                </div>
              )}
              <form onSubmit={e => { e.preventDefault(); askAI() }} style={{ display: 'flex', gap: 6 }}>
                <input value={aiInput} onChange={e => setAiInput(e.target.value)} disabled={aiThinking}
                  placeholder={aiObsLoading ? 'Loading dataset…' : 'Ask anything about this dataset…'}
                  style={{ flex: 1, padding: '8px 11px', borderRadius: 8, fontSize: 11, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', outline: 'none' }} />
                <button type="submit" disabled={aiThinking || aiObsLoading || !aiInput.trim()}
                  style={{ padding: '8px 14px', borderRadius: 8, fontSize: 11, fontWeight: 700, background: 'linear-gradient(135deg, #6366f1, #14b8a6)', border: 'none', color: '#fff', cursor: (aiThinking || aiObsLoading || !aiInput.trim()) ? 'not-allowed' : 'pointer', opacity: (aiThinking || aiObsLoading || !aiInput.trim()) ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Send size={11}/> Ask
                </button>
              </form>

              {/* QA breakdown mini-bar */}
              {qaBreakdown.length > 0 && (
                <div style={{ marginTop: 12, padding: 8, borderRadius: 8, background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
                  <div style={{ color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>Data quality (QA status)</div>
                  <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', border: '1px solid var(--border)' }}>
                    {qaBreakdown.map((b, i) => {
                      const total = qaBreakdown.reduce((s, x) => s + x.value, 0)
                      const pct = total ? (b.value / total) * 100 : 0
                      return <div key={i} title={`${b.label}: ${b.value} (${pct.toFixed(0)}%)`} style={{ width: `${pct}%`, background: b.color }}/>
                    })}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6, fontSize: 10, color: 'var(--text-muted)' }}>
                    {qaBreakdown.map((b, i) => (
                      <span key={i}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: b.color, marginRight: 4, verticalAlign: -1 }}/>{b.label}: {b.value}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ─── Insights sub-tab (exploratory pattern discovery) ─── */}
          {dsSubTab === 'insights' && (
            <div>
              {aiObsLoading ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Analysing readings…</div>
              ) : !datasetInsights ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>Not enough numeric readings yet to surface patterns — this fills in once the dataset has a handful of observations.</div>
              ) : (
                <>
                  <div style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text-muted)', marginBottom: 12, padding: '10px 12px', borderRadius: 8, background: 'rgba(139,92,246,.06)', border: '1px solid rgba(139,92,246,.18)' }}>
                    <strong style={{ color: 'var(--text)' }}>Patterns found automatically in this dataset's own readings.</strong> These are exploratory and descriptive — they show what the numbers do, not a safety verdict. A relationship means two things tend to move together in the data; it does not prove one causes the other.
                  </div>

                  {/* Descriptive pattern cards — all factual, no grades. */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginBottom: 16 }}>
                    {datasetInsights.mostSampled && (
                      <div style={{ padding: '11px 13px', borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: '3px solid #6366f1' }}>
                        <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)' }}>Most-measured parameter</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', textTransform: 'capitalize', marginTop: 2 }}>{datasetInsights.mostSampled.param.replace(/_/g, ' ')}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>{datasetInsights.mostSampled.n.toLocaleString()} readings</div>
                      </div>
                    )}
                    {datasetInsights.strongestTrend && (
                      <div style={{ padding: '11px 13px', borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: '3px solid #a78bfa' }}>
                        <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)' }}>Strongest movement over time</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', textTransform: 'capitalize', marginTop: 2 }}>{datasetInsights.strongestTrend.param.replace(/_/g, ' ')}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                          {datasetInsights.strongestTrend.trend.dir === 'up' ? '↗ rising' : '↘ falling'} {datasetInsights.strongestTrend.trend.pct > 0 ? '+' : ''}{datasetInsights.strongestTrend.trend.pct.toFixed(0)}% (recent vs early)
                        </div>
                      </div>
                    )}
                    {datasetInsights.mostVariable && (
                      <div style={{ padding: '11px 13px', borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: '3px solid #f59e0b' }}>
                        <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)' }}>Most variable</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', textTransform: 'capitalize', marginTop: 2 }}>{datasetInsights.mostVariable.param.replace(/_/g, ' ')}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>swings the most (variation {(datasetInsights.mostVariable.cv * 100).toFixed(0)}%)</div>
                      </div>
                    )}
                    {datasetInsights.mostStable && (
                      <div style={{ padding: '11px 13px', borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: '3px solid #10b981' }}>
                        <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)' }}>Most stable</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', textTransform: 'capitalize', marginTop: 2 }}>{datasetInsights.mostStable.param.replace(/_/g, ' ')}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>barely moves (variation {(datasetInsights.mostStable.cv * 100).toFixed(0)}%)</div>
                      </div>
                    )}
                  </div>

                  {/* What moves together — real Pearson correlations. */}
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                    <Activity size={15} color="#8b5cf6"/> What moves together
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
                    Parameters whose readings rise and fall together (or in opposition) across the same sampling visits. Only relationships strong enough to stand out (|r| ≥ 0.45, from at least 8 shared samples) are shown.
                  </div>
                  {datasetInsights.corrs.length === 0 ? (
                    <div style={{ padding: 14, borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text-muted)' }}>
                      No strong relationships surfaced among the parameters that share enough samples. That's common when parameters are measured on different visits, or when the water here is stable.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {datasetInsights.corrs.map((c, i) => {
                        const positive = c.r > 0
                        const strength = Math.abs(c.r) >= 0.7 ? 'strong' : Math.abs(c.r) >= 0.55 ? 'moderate' : 'mild'
                        const col = positive ? '#14b8a6' : '#8b5cf6'
                        const posPct = ((c.r + 1) / 2) * 100
                        return (
                          <div key={i} style={{ padding: '11px 13px', borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', textTransform: 'capitalize' }}>
                                {c.a} <span style={{ color: col }}>{positive ? '↕' : '⇅'}</span> {c.b}
                              </span>
                              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                <strong style={{ color: col }}>r = {c.r.toFixed(2)}</strong> · {c.n} shared samples
                              </span>
                            </div>
                            <div style={{ position: 'relative', height: 8, background: 'rgba(127,127,127,.1)', borderRadius: 999, marginBottom: 7 }}>
                              <div style={{ position: 'absolute', left: '50%', top: -3, bottom: -3, width: 1, background: 'var(--border)' }}/>
                              <div style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 999, background: col, left: positive ? '50%' : `${posPct}%`, width: `${Math.abs(posPct - 50)}%` }}/>
                              <div style={{ position: 'absolute', top: -2, left: `${posPct}%`, width: 12, height: 12, marginLeft: -6, borderRadius: '50%', background: col, border: '2px solid #fff', boxShadow: `0 0 0 1px ${col}` }}/>
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                              A <strong style={{ color: 'var(--text)' }}>{strength} {positive ? 'positive' : 'inverse'}</strong> relationship — {positive
                                ? 'when one rises, the other tends to rise too.'
                                : 'when one rises, the other tends to fall.'} This is a pattern in the data, not proof of cause.
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                  <div style={{ marginTop: 14, fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.5, fontStyle: 'italic' }}>
                    Exploratory analysis computed in your browser from the loaded readings — no external data, no AI, nothing inferred beyond the arithmetic. Relationships can reflect season, shared sources, or coincidence; treat them as leads to investigate, not conclusions.
                  </div>
                </>
              )}
            </div>
          )}

          {/* ─── Parameters sub-tab ─── */}
          {dsSubTab === 'parameters' && (
            <div>
              {aiObsLoading ? <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Loading observations…</div> : paramRows.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No numeric parameters in this dataset's observations.</div>
              ) : (
                <>
                <div style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text-muted)', marginBottom: 10, padding: '10px 12px', borderRadius: 8, background: 'rgba(99,102,241,.05)', border: '1px solid rgba(99,102,241,.14)' }}>
                  Every numeric reading in this dataset, grouped by parameter. <strong style={{ color: 'var(--text)' }}>Median</strong> is the typical value; <strong style={{ color: 'var(--text)' }}>Trend</strong> compares the most recent third of readings with the earliest third; <strong style={{ color: 'var(--text)' }}>History</strong> sparklines the readings over time; and the bar shows how many landed in the <span style={{ color: '#10b981', fontWeight: 700 }}>safe</span>, <span style={{ color: '#f59e0b', fontWeight: 700 }}>watch</span> and <span style={{ color: '#ef4444', fontWeight: 700 }}>concern</span> bands. Safe ranges come from Water Rangers — “n/a” means they don’t publish one for that parameter.
                </div>
                <div style={{ overflowX: 'auto', background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr style={{ background: 'rgba(99,102,241,0.06)' }}>
                        <th style={{ textAlign: 'left',  padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Parameter</th>
                        <th style={{ textAlign: 'right', padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>n</th>
                        <th style={{ textAlign: 'right', padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Min</th>
                        <th style={{ textAlign: 'right', padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Median</th>
                        <th style={{ textAlign: 'right', padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Max</th>
                        <th style={{ textAlign: 'left',  padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Trend</th>
                        <th style={{ textAlign: 'left',  padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>History</th>
                        <th style={{ textAlign: 'left',  padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Reference range</th>
                        <th style={{ textAlign: 'left',  padding: '8px 10px', color: 'var(--text-muted)', fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Reference check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paramRows.map(r => {
                        const total = r.safeCnt + r.watchCnt + r.concernCnt
                        return (
                          <tr key={r.param} style={{ borderTop: '1px solid var(--border)' }}>
                            <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>
                              <div style={{ color: 'var(--text)', fontWeight: 700 }}>{r.info.emoji} {r.param.replace(/_/g, ' ')}</div>
                              {getPlainEnglish(r.param)?.plain && (
                                <div style={{ color: 'var(--text-muted)', fontSize: 9.5, lineHeight: 1.4, marginTop: 2, maxWidth: 340 }}>{getPlainEnglish(r.param).plain}</div>
                              )}
                            </td>
                            <td style={{ padding: '8px 10px', color: 'var(--text-muted)', textAlign: 'right', verticalAlign: 'top' }}>{r.n}</td>
                            <td style={{ padding: '8px 10px', color: 'var(--text)', textAlign: 'right', verticalAlign: 'top' }}>{r.min}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, verticalAlign: 'top', color: getSafetyColor(r.param, r.median) || 'var(--text)' }}>{r.median}</td>
                            <td style={{ padding: '8px 10px', color: 'var(--text)', textAlign: 'right', verticalAlign: 'top' }}>{r.max} <span style={{ color: 'var(--text-muted)', fontSize: 9 }}>{r.unit ? r.unit.replace(/_/g, '/') : ''}</span></td>
                            <td style={{ padding: '8px 10px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                              {r.trend ? (
                                <span title="Average of the most recent third of readings vs the earliest third" style={{ color: '#6366f1', fontWeight: 700, fontSize: 10.5 }}>
                                  {r.trend.dir === 'up' ? '↗' : r.trend.dir === 'down' ? '↘' : '→'} {r.trend.dir === 'flat' ? 'flat' : `${r.trend.pct > 0 ? '+' : ''}${r.trend.pct.toFixed(0)}%`}
                                </span>
                              ) : <span style={{ color: 'var(--text-muted)', fontSize: 9 }}>—</span>}
                            </td>
                            <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>
                              <Sparkline data={r.series} />
                            </td>
                            <td style={{ padding: '8px 10px', color: 'var(--text-muted)', verticalAlign: 'top' }}>{r.info.safe}</td>
                            <td style={{ padding: '8px 10px', verticalAlign: 'top' }}>
                              {total > 0 ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <div style={{ display: 'flex', height: 10, width: 84, borderRadius: 5, overflow: 'hidden', border: '1px solid var(--border)', flexShrink: 0 }} title={`In range ${r.safeCnt} · Watch ${r.watchCnt} · Outside ${r.concernCnt}`}>
                                    <div style={{ width: `${(r.safeCnt/total)*100}%`,    background: '#10b981' }}/>
                                    <div style={{ width: `${(r.watchCnt/total)*100}%`,   background: '#f59e0b' }}/>
                                    <div style={{ width: `${(r.concernCnt/total)*100}%`, background: '#ef4444' }}/>
                                  </div>
                                  <span style={{ fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap', color: r.concernCnt > 0 ? '#ef4444' : r.watchCnt > 0 ? '#f59e0b' : '#10b981' }}>{Math.round((r.safeCnt/total)*100)}% safe</span>
                                </div>
                              ) : <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>n/a</span>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          )}

          {/* ─── Map sub-tab ─── */}
          {dsSubTab === 'map' && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
              {!dsLocsLoading && dsLocs.length > 0 && (
                <div style={{ padding: '9px 12px', borderBottom: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                  <span>Each pin is a sampling site.</span>
                  <span><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 9, background: '#10b981', verticalAlign: -1, marginRight: 4 }}/>Healthy</span>
                  <span><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 9, background: '#f59e0b', verticalAlign: -1, marginRight: 4 }}/>Watch</span>
                  <span><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 9, background: '#ef4444', verticalAlign: -1, marginRight: 4 }}/>Concern</span>
                  <span style={{ marginLeft: 'auto' }}>Bigger pin = more sampling activity · click a pin to drill in</span>
                </div>
              )}
              {dsLocsLoading ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Loading sites…</div>
              ) : dsLocs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No locations in this dataset.</div>
              ) : (() => {
                // Enrich every site with its obs/reading count + health grade.
                const obsById = {}
                locStats.forEach(s => { obsById[s.id] = s })
                const points = dsLocs
                  .map(l => ({
                    lat: parseFloat(l.latitude), lng: parseFloat(l.longitude), loc: l,
                    obs: obsById[l.id]?.obs || 0,
                    readings: obsById[l.id]?.readings || 0,
                    health: siteHealthById[l.id] || { color: '#6366f1', label: 'Ungraded' },
                  }))
                  .filter(p => isFinite(p.lat) && isFinite(p.lng))
                if (!points.length) return <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No geocoded sites.</div>
                // Group sites within ~10 m (4-decimal coord) so stacked sites
                // surface a count instead of hiding behind one pixel.
                const groups = new Map()
                for (const p of points) {
                  const k = `${p.lat.toFixed(4)}|${p.lng.toFixed(4)}`
                  if (!groups.has(k)) groups.set(k, { lat: p.lat, lng: p.lng, sites: [] })
                  groups.get(k).sites.push(p)
                }
                const groupList = [...groups.values()]
                const bounds = points.map(p => [p.lat, p.lng])
                // Health rollup for the summary strip.
                const tally = { Healthy: 0, Watch: 0, Concern: 0, Ungraded: 0 }
                points.forEach(p => { tally[p.health.label] = (tally[p.health.label] || 0) + 1 })
                // Radius scales with observation count (busiest sites read
                // bigger). sqrt keeps a 200-obs site from dwarfing a 5-obs one.
                const radiusFor = (obs) => Math.max(7, Math.min(7 + Math.sqrt(obs) * 1.6, 20))
                const HEALTH = [
                  { label: 'Healthy', color: '#10b981' },
                  { label: 'Watch',   color: '#f59e0b' },
                  { label: 'Concern', color: '#ef4444' },
                  { label: 'Ungraded',color: '#6366f1' },
                ]
                return (
                  <>
                    <div style={{ padding: '7px 10px', borderBottom: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 10, color: 'var(--text-muted)' }}>
                      <span>{points.length} sites · {groupList.length} pins</span>
                      {HEALTH.filter(h => tally[h.label] > 0).map(h => (
                        <span key={h.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: h.color, border: '1.5px solid #fff', boxShadow: '0 0 0 1px ' + h.color }}/>
                          {h.label}: <strong style={{ color: 'var(--text)' }}>{tally[h.label]}</strong>
                        </span>
                      ))}
                      <span style={{ marginLeft: 'auto', fontStyle: 'italic' }}>Pin size = monitoring activity · number = observations · click to drill in</span>
                    </div>
                    <MapContainer bounds={bounds.length > 1 ? bounds : undefined} center={bounds[0]} zoom={13} style={{ height: 480, width: '100%' }} scrollWheelZoom preferCanvas={true}>
                      {/* Free, no-key Esri grey canvas. OSM's default tile
                          servers now block apps that hit them directly
                          ("tile usage policy" / 403), so we use the same
                          keyless Esri basemap as the other maps in the app. */}
                      <TileLayer attribution='Tiles &copy; Esri' url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"/>
                      <FitBounds bounds={bounds}/>
                      {groupList.map(({ lat, lng, sites }) => {
                        const totalObs = sites.reduce((s, x) => s + x.obs, 0)
                        // Group colour = worst health among stacked sites.
                        const rank = { Concern: 3, Watch: 2, Healthy: 1, Ungraded: 0 }
                        const worst = sites.reduce((w, x) => rank[x.health.label] > rank[w.label] ? x.health : w, sites[0].health)
                        const r = radiusFor(totalObs)
                        return (
                          <CircleMarker
                            key={`pin-${lat}-${lng}`} center={[lat, lng]} radius={r}
                            pathOptions={{ color: '#fff', fillColor: worst.color, fillOpacity: 0.85, weight: 2 }}
                          >
                            {totalObs > 0 && (
                              <Tooltip permanent direction="center" className="ds-map-count">
                                {totalObs}
                              </Tooltip>
                            )}
                            <Popup maxWidth={320}>
                              {sites.length > 1 && (
                                <div style={{ fontSize: 10, color: '#dc2626', fontWeight: 700, marginBottom: 4 }}>
                                  {sites.length} sites stacked here (within ~10 m)
                                </div>
                              )}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                                {sites.map(({ loc, obs, readings, health }) => (
                                  <div key={loc.id} style={{ padding: '6px 8px', borderRadius: 6, background: '#f8fafc', borderLeft: `3px solid ${health.color}` }}>
                                    <div style={{ fontWeight: 700, color: '#1f2937', fontSize: 12 }}>{loc.name}</div>
                                    {loc.body_of_water && <div style={{ color: '#64748b', fontSize: 10 }}>{loc.body_of_water}</div>}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, margin: '4px 0', flexWrap: 'wrap' }}>
                                      <span style={{ fontSize: 9, fontWeight: 800, padding: '1px 6px', borderRadius: 99, background: `${health.color}22`, color: health.color }}>
                                        {health.label}
                                      </span>
                                      <span style={{ fontSize: 10, color: '#475569' }}>
                                        <strong>{obs}</strong> obs · <strong>{readings}</strong> readings
                                      </span>
                                    </div>
                                    {health.total > 0 && (
                                      <div style={{ fontSize: 9, color: '#94a3b8', marginBottom: 4 }}>
                                        {health.safe} in range · {health.watch} watch · {health.concern} outside range
                                      </div>
                                    )}
                                    {obs > 0 && (
                                      <button
                                        onClick={() => { setObsSiteFilter(loc.id); setDsSubTab('observations') }}
                                        style={{
                                          fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 5,
                                          background: 'linear-gradient(135deg,#6366f1,#14b8a6)', color: '#fff',
                                          border: 0, cursor: 'pointer',
                                        }}
                                      >View {obs} observation{obs !== 1 ? 's' : ''} →</button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </Popup>
                          </CircleMarker>
                        )
                      })}
                    </MapContainer>
                  </>
                )
              })()}
            </div>
          )}

          {/* ─── Timeline sub-tab ─── */}
          {dsSubTab === 'timeline' && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 12 }}>
              {aiObsLoading ? <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Loading…</div> : timelineData.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No dated observations.</div>
              ) : (
                <>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11, marginBottom: 8 }}>Sampling visits per month — how actively this dataset is monitored ({timelineData.length} month{timelineData.length !== 1 ? 's' : ''})</div>
                  <ResponsiveContainer width="100%" height={280}>
                    <AreaChart data={timelineData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                      <defs>
                        <linearGradient id="tlFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35}/>
                          <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false}/>
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} stroke="var(--text-muted)"/>
                      <YAxis tick={{ fontSize: 10 }} stroke="var(--text-muted)" allowDecimals={false}/>
                      <RTooltip contentStyle={{ background: 'var(--card-bg)', border: '1px solid var(--border)', fontSize: 11, borderRadius: 6 }}
                        labelFormatter={(l) => `${l}`} formatter={(v) => [`${v} visit${v === 1 ? '' : 's'}`, 'Sampling']}/>
                      {timelineSummary && timelineSummary.months > 0 && (
                        <ReferenceLine y={timelineSummary.total / timelineSummary.months} stroke="#94a3b8" strokeDasharray="4 4"
                          label={{ value: `avg ${(timelineSummary.total / timelineSummary.months).toFixed(1)}/mo`, fontSize: 9, fill: '#94a3b8', position: 'insideTopRight' }}/>
                      )}
                      <Area type="monotone" dataKey="count" stroke="#6366f1" strokeWidth={2.5} fill="url(#tlFill)" dot={{ r: 2.5, fill: '#a78bfa' }} activeDot={{ r: 5 }}/>
                    </AreaChart>
                  </ResponsiveContainer>
                  {timelineSummary && (
                    <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 10, background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.18)' }}>
                      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#6366f1', marginBottom: 6 }}>📈 What this timeline shows</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 8 }}>
                        {[
                          { k: 'Total visits', v: timelineSummary.total.toLocaleString() },
                          { k: 'Busiest month', v: `${timelineSummary.fmtMonth(timelineSummary.peak.month)} (${timelineSummary.peak.count})` },
                          { k: 'Most recent', v: `${timelineSummary.fmtMonth(timelineSummary.recent.month)} (${timelineSummary.recent.count})` },
                          { k: 'Trend', v: timelineSummary.dir === 'rising' ? '↗ picking up' : timelineSummary.dir === 'slowing' ? '↘ slowing down' : '→ steady' },
                        ].map(s => (
                          <div key={s.k}>
                            <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)' }}>{s.k}</div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{s.v}</div>
                          </div>
                        ))}
                      </div>
                      <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--text)' }}>
                        This line counts <strong>how many times someone went out and sampled</strong> each month — a measure of monitoring effort, not water quality. Volunteers logged <strong>{timelineSummary.total.toLocaleString()}</strong> visits across <strong>{timelineSummary.months}</strong> months, peaking in <strong>{timelineSummary.fmtMonth(timelineSummary.peak.month)}</strong>.{' '}
                        {timelineSummary.dir === 'rising' && 'Activity is picking up recently — more volunteers or more frequent sampling.'}
                        {timelineSummary.dir === 'slowing' && 'Activity has slowed lately — sampling is less frequent than earlier in the record (often seasonal: winter dips are normal).'}
                        {timelineSummary.dir === 'steady' && 'Sampling has stayed fairly steady over the record.'}
                        {' '}Dips to zero usually mean winter or a pause between field seasons, not a problem with the water.
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ─── Observations sub-tab ─── */}
          {dsSubTab === 'observations' && (() => {
            const filterLoc = obsSiteFilter ? dsLocs.find(l => l.id === obsSiteFilter) : null
            const baseObs = obsSiteFilter ? aiObs.filter(o => o.location_id === obsSiteFilter) : aiObs
            // Per-visit safety rollup (real values only, no AI) — powers the
            // summary strip and the "concerns only" filter.
            const visitConcern = (o) => (o.readings || []).some(r => r.value != null && r.unit && r.unit !== 'nil' && getSafetyColor(r.parameter, r.value) === '#ef4444')
            const shownObs = obsConcernOnly ? baseObs.filter(visitConcern) : baseObs
            let sSafe = 0, sWatch = 0, sConcern = 0, sReadings = 0
            const siteSet = new Set()
            let dMin = null, dMax = null
            for (const o of baseObs) {
              if (o.location_id) siteSet.add(o.location_id)
              const d = (o.observed_at || '').slice(0, 10)
              if (d) { if (!dMin || d < dMin) dMin = d; if (!dMax || d > dMax) dMax = d }
              for (const r of (o.readings || [])) {
                if (r.value == null || !r.unit || r.unit === 'nil') continue
                sReadings++
                const c = getSafetyColor(r.parameter, r.value)
                if (c === '#ef4444') sConcern++
                else if (c === '#f59e0b') sWatch++
                else if (c === '#10b981') sSafe++
              }
            }
            const concernVisits = baseObs.filter(visitConcern).length
            const fmtD = (s) => s ? new Date(s).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '?'
            return (
            <div>
              {/* Site filter chip — set when the user drills in from a map pin. */}
              {filterLoc && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, padding: '6px 10px', borderRadius: 8, background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.25)' }}>
                  <MapPin size={12} color="#6366f1"/>
                  <span style={{ fontSize: 11, color: 'var(--text)' }}>
                    Showing <strong>{shownObs.length}</strong> observation{shownObs.length !== 1 ? 's' : ''} at <strong>{filterLoc.name}</strong>
                  </span>
                  <button onClick={() => setObsSiteFilter(null)}
                    style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 700, color: '#6366f1', background: 'transparent', border: 0, cursor: 'pointer' }}>
                    <X size={11}/> Show all sites
                  </button>
                </div>
              )}
              {aiObsLoading ? <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Loading…</div> : baseObs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No observations{filterLoc ? ' at this site' : ''}.</div>
              ) : (
                <>
                  {/* At-a-glance rollup across every loaded visit — real counts,
                      no AI. Gives members the "so what" before the card wall. */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 8 }}>
                    {[
                      { k: 'Sampling visits', v: baseObs.length.toLocaleString(), c: '#6366f1' },
                      { k: 'Readings', v: sReadings.toLocaleString(), c: '#a78bfa' },
                      { k: 'Sites', v: siteSet.size.toLocaleString(), c: '#14b8a6' },
                      { k: 'Readings in range', v: sReadings ? `${Math.round((sSafe / sReadings) * 100)}%` : '—', c: '#10b981' },
                      { k: 'Concern readings', v: sConcern.toLocaleString(), c: sConcern ? '#ef4444' : '#94a3b8' },
                    ].map(s => (
                      <div key={s.k} style={{ padding: '8px 10px', borderRadius: 9, background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: `3px solid ${s.c}` }}>
                        <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.05em', color: 'var(--text-muted)' }}>{s.k}</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: s.c }}>{s.v}</div>
                      </div>
                    ))}
                  </div>
                  {(dMin || dMax) && (
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 8 }}>
                      📅 {fmtD(dMin)} → {fmtD(dMax)}
                    </div>
                  )}
                  {/* Legend + concern filter toggle. */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 8, padding: '7px 10px', borderRadius: 8, background: 'rgba(99,102,241,.05)', border: '1px solid rgba(99,102,241,.14)' }}>
                    <span>Each card is one sampling visit. Every reading is colour-coded and shows the instrument used:</span>
                    <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: '#10b981', verticalAlign: 0, marginRight: 4 }}/>in range</span>
                    <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: '#f59e0b', verticalAlign: 0, marginRight: 4 }}/>watch</span>
                    <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: '#ef4444', verticalAlign: 0, marginRight: 4 }}/>concern</span>
                    <button onClick={() => setObsConcernOnly(v => !v)}
                      style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, padding: '4px 9px', borderRadius: 999, cursor: 'pointer',
                        background: obsConcernOnly ? '#ef4444' : 'rgba(239,68,68,.08)', color: obsConcernOnly ? '#fff' : '#ef4444', border: '1px solid rgba(239,68,68,.3)' }}>
                      <AlertTriangle size={11}/> {obsConcernOnly ? 'Showing concerns' : `Concerns only (${concernVisits})`}
                    </button>
                  </div>
                  {shownObs.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 11 }}>
                      No visits with a concern-level reading{filterLoc ? ' at this site' : ''}. That's good news.{' '}
                      <button onClick={() => setObsConcernOnly(false)} style={{ color: '#6366f1', background: 'transparent', border: 0, cursor: 'pointer', fontWeight: 700 }}>Show all visits</button>
                    </div>
                  ) : (
                  <div style={{ maxHeight: 600, overflowY: 'auto' }}>
                  {shownObs.slice(0, 50).map((o, i) => {
                    const loc = dsLocs.find(l => l.id === o.location_id)
                    const qa = QA_STATUS[o.checked] || { label: o.checked || '?', color: '#94a3b8' }
                    // Show every quantitative reading WR returns — no filtering
                    // of repeats, so we never hide a real measurement.
                    const quantR = (o.readings || []).filter(r =>
                      r.value != null && r.unit && r.unit !== 'nil')
                    const safeN = quantR.filter(r => getSafetyColor(r.parameter, r.value) === '#10b981').length
                    const watchN = quantR.filter(r => getSafetyColor(r.parameter, r.value) === '#f59e0b').length
                    const concernN = quantR.filter(r => getSafetyColor(r.parameter, r.value) === '#ef4444').length
                    const note = o.notes || o.note || o.comment || ''
                    const summary = describeVisit(quantR)
                    const accent = concernN ? '#ef4444' : watchN ? '#f59e0b' : '#10b981'
                    return (
                      <div key={o.id || i} style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: `3px solid ${accent}`, borderRadius: 10, padding: 12, marginBottom: 7 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--text)', fontSize: 12.5, fontWeight: 800 }}>{o.observed_at ? new Date(o.observed_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '?'}</span>
                            <span style={{ padding: '1px 6px', borderRadius: 5, fontSize: 9, fontWeight: 700, background: `${qa.color}15`, color: qa.color }}>{qa.label}</span>
                            <span style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>
                              {safeN > 0 && <span style={{ color: '#10b981', fontWeight: 700 }}>{safeN} in range</span>}
                              {watchN > 0 && <span style={{ color: '#f59e0b', fontWeight: 700 }}> · {watchN} watch</span>}
                              {concernN > 0 && <span style={{ color: '#ef4444', fontWeight: 700 }}> · {concernN} concern</span>}
                            </span>
                          </div>
                          {loc && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}><MapPin size={9} style={{ verticalAlign: -1 }}/> {loc.name}</span>}
                        </div>
                        {/* Computed plain-English read-out of this visit — no AI, real values only. */}
                        {summary && (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 11, lineHeight: 1.45, color: 'var(--text)', background: `${accent}0e`, border: `1px solid ${accent}26`, borderRadius: 8, padding: '6px 9px', marginBottom: 8 }}>
                            <span style={{ flexShrink: 0 }}>{concernN ? '🔴' : watchN ? '🟡' : '🟢'}</span>
                            <span>{summary}</span>
                          </div>
                        )}
                        {note && <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontStyle: 'italic', margin: '0 0 8px' }}>🗒️ “{note}”</div>}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 5 }}>
                          {quantR.map((r, j) => {
                            const c = getSafetyColor(r.parameter, r.value)
                            const equip = shortEquip(r.equipment)
                            const pe = getPlainEnglish(r.parameter)
                            return (
                              <div key={j} title={[pe?.plain, r.equipment ? `Measured with ${equipmentName(r.equipment)}` : ''].filter(Boolean).join('\n\n')} style={{
                                padding: '5px 8px', borderRadius: 7, background: `${c}10`, border: `1px solid ${c}2e`, borderLeft: `3px solid ${c}`,
                              }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                                  <span style={{ fontSize: 11 }}>{paramIcon(r.parameter)}</span>
                                  <span style={{ color: 'var(--text-muted)', fontSize: 10, textTransform: 'capitalize' }}>{(r.parameter || '').replace(/_/g, ' ')}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 3, marginTop: 1 }}>
                                  <strong style={{ color: 'var(--text)', fontSize: 13.5 }}>{prettyVal(r.value)}</strong>
                                  <span style={{ color: 'var(--text-muted)', fontSize: 9.5 }}>{(r.unit || '').replace(/_/g, '/')}</span>
                                </div>
                                {equip && <div style={{ color: 'var(--text-muted)', fontSize: 8.5, opacity: 0.85, marginTop: 2 }}>🔬 {equip}</div>}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                  {shownObs.length > 50 && <div style={{ textAlign: 'center', padding: 10, color: 'var(--text-muted)', fontSize: 10 }}>Showing 50 of {shownObs.length} — use the AI tab to analyse them all.</div>}
                  </div>
                  )}
                </>
              )}
            </div>
            )
          })()}
        </div>
      )}

      {/* ══════ ORGANIZATIONS ══════ */}
      {tab === 'organizations' && (
        loading ? <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}><RefreshCw size={14} className="animate-spin"/> Loading...</div> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 8 }}>
            {data.map((org, i) => (
              <div key={org.id||i} style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 12 }}>
                <h4 style={{ color: 'var(--text)', fontSize: 13, fontWeight: 700, margin: '0 0 2px' }}>{org.name}</h4>
                {org.program_name && <div style={{ color: '#a78bfa', fontSize: 10, fontWeight: 600, marginBottom: 4 }}>{org.program_name}</div>}
                {org.short_description && <p style={{ color: 'var(--text-muted)', fontSize: 11, lineHeight: 1.5, margin: '0 0 6px' }}>{org.short_description}</p>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 10, color: 'var(--text-muted)' }}>
                  {org.primary_country && <span>🌍 {org.primary_country}</span>}
                  {org.nearest_town_city && <span>📍 {org.nearest_town_city}</span>}
                  {org.email && <span>✉️ {org.email}</span>}
                  {org.website && <a href={org.website} target="_blank" rel="noreferrer" style={{ color: '#6366f1', display: 'flex', alignItems: 'center', gap: 2 }}><ExternalLink size={9}/> Website</a>}
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}
