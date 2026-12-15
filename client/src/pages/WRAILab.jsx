/**
 * WRAILab — Site-specific AI Analysis Lab
 * 1. Pick a monitoring site from 9,444 locations
 * 2. Load ALL its observations
 * 3. Run anomaly detection + trends on THAT site
 * 4. Charts for THAT site
 * 5. Research AI grounded in THAT site's real data
 */
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip,
  CartesianGrid, ResponsiveContainer, ScatterChart, Scatter,
  ReferenceArea, ReferenceLine, ComposedChart,
} from 'recharts'
import {
  Brain, TrendingUp, AlertTriangle, Send, RefreshCw, Download,
  Loader, BarChart2, MapPin, Search, ExternalLink,
  Sparkles, CheckCircle2, AlertCircle, XCircle, Info, ArrowUpRight, ArrowDownRight, Minus,
  Volume2, VolumeX, Calendar, ShieldAlert, HeartPulse,
  Gauge, Link2, Award, Clock, Waypoints,
} from 'lucide-react'
import { getAllLocations, getLocationObservations } from '../api/waterRangers'
import api from '../utils/api'
import { playNibiTTS } from '../utils/voice'
import { matchParam } from '../utils/waterParams'
import { getWRParameter, WR_DOCS_URL } from '../utils/wrParameters'
import { getPlainEnglish, unitPlain } from '../utils/plainEnglishParams'
import ParameterDeepDive from '../components/ParameterDeepDive'
import MarkdownLite from '../components/MarkdownLite'
import { equipmentName } from '../api/wrEquipment'

// General reference ranges for aquatic life (NOT WHO or drinking-water
// standards; the name WHO is kept only to avoid a wide rename). pH uses the
// CCME aquatic-life guideline 6.5–9.0, same as Site Map.
const WHO = {
  ph: { min: 6.5, max: 9.0, unit: '', label: 'pH', explain: 'Acidity/alkalinity' },
  water_temperature: { min: 0, max: 30, unit: '°C', label: 'Water Temp', explain: 'Affects oxygen & life' },
  oxygen: { min: 6, max: 20, unit: 'mg/L', label: 'Dissolved Oxygen', explain: 'Fish need >6' },
  dissolved_oxygen: { min: 6, max: 20, unit: 'mg/L', label: 'DO', explain: 'Aquatic life oxygen' },
  conductivity: { min: 0, max: 1500, unit: 'µS/cm', label: 'Conductivity', explain: 'Mineral/salt content' },
  hardness: { min: 0, max: 500, unit: 'ppm', label: 'Hardness', explain: 'Calcium + magnesium' },
  alkalinity: { min: 20, max: 200, unit: 'ppm', label: 'Alkalinity', explain: 'pH buffer capacity' },
  chlorine: { min: 0, max: 5, unit: 'mg/L', label: 'Chlorine', explain: 'Disinfectant level' },
  phosphates: { min: 0, max: 0.1, unit: 'mg/L', label: 'Phosphates', explain: 'Algae bloom risk' },
  phosphorus: { min: 0, max: 0.03, unit: 'mg/L', label: 'Phosphorus', explain: 'Nutrient pollution' },
  nitrate: { min: 0, max: 10, unit: 'mg/L', label: 'Nitrate', explain: 'Fertilizer/sewage' },
}

// Match a WR parameter name to a reference range. pH must be a whole word:
// "phosphate"/"phosphorus" also contain "ph" and used to get the pH range.
function refEntry(param) {
  if (!param) return null
  const p = String(param).toLowerCase().replace(/[^a-z]+/g, '_')
  return Object.entries(WHO).find(([k]) => k === 'ph' ? /(^|_)ph(_|$)/.test(p) : p.includes(k)) || null
}

function analyze(observations) {
  const anomalies = []
  const byParam = {}
  const qaBreakdown = {}
  // WR's "datapoints" count includes EVERY reading on every observation —
  // numeric, text, qualitative, anything. Their 773 vs our 604 is exactly that
  // gap: we drop non-numeric / no-unit / 'nil'-unit readings because you can't
  // chart "brown colour" or "no odour". Track both so the UI can be honest.
  let totalDatapointsRaw = 0

  for (const obs of observations) {
    qaBreakdown[obs.checked] = (qaBreakdown[obs.checked] || 0) + 1
    const readings = obs.readings || []
    totalDatapointsRaw += readings.length

    // Take ONE numeric reading per parameter per observation. Some sampling
    // visits log a parameter twice (e.g. test-strip + digital meter as a QA
    // cross-check). Counting both inflates the mean and makes our stats
    // disagree with ParameterDeepDive (which already uses one-per-obs) and
    // with Water Rangers' own "times sampled" count. First match wins —
    // matches DeepDive's behaviour so both views show the same numbers.
    const seenForObs = new Set()
    for (const r of readings) {
      const val = parseFloat(r.value)
      if (isNaN(val) || !r.unit || r.unit === 'nil') continue
      const param = r.parameter
      if (seenForObs.has(param)) continue
      seenForObs.add(param)
      if (!byParam[param]) byParam[param] = []
      byParam[param].push({ date: obs.observed_at, value: val, unit: r.unit, equipment: r.equipment })

      const thresh = refEntry(param)
      if (thresh) {
        const [, t] = thresh
        if (val < t.min || val > t.max) {
          // A 0 from a test strip usually means "below the lowest mark on the
          // strip", not a measured zero, so never call it critical.
          const stripZero = val === 0 && /strip|freshwater_tests|freshwater tests/i.test(String(r.equipment || ''))
          anomalies.push({ param, value: val, unit: r.unit, threshold: `${t.min}–${t.max}`, date: obs.observed_at, equipment: r.equipment,
            severity: stripZero ? 'warning' : ((t.min > 0 && val < t.min * 0.5) || val > t.max * 1.5 ? 'critical' : 'warning'),  // min 0: "half of 0" is meaningless (e.g. -0.1 °C near ice)
            explain: stripZero ? 'Test-strip 0 usually means below the lowest mark, not a true zero' : t.explain })
        }
      }
    }
  }

  const trends = Object.entries(byParam).map(([param, pts]) => {
    pts.sort((a, b) => new Date(a.date) - new Date(b.date))
    const vals = pts.map(p => p.value)
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length
    const std = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length)
    const trend = vals.length >= 3 ? (vals[vals.length - 1] - vals[0]) / vals.length : 0
    return {
      param, count: pts.length, mean: +mean.toFixed(3), std: +std.toFixed(3),
      min: +Math.min(...vals).toFixed(3), max: +Math.max(...vals).toFixed(3),
      trend: trend > 0.01 ? 'increasing' : trend < -0.01 ? 'decreasing' : 'stable',
      unit: pts[0]?.unit || '', points: pts, equipment: pts[0]?.equipment,
    }
  }).sort((a, b) => b.count - a.count)

  return {
    anomalies, trends, qaBreakdown,
    totalReadings: Object.values(byParam).reduce((s, p) => s + p.length, 0),
    totalDatapointsRaw, // matches Water Rangers' "datapoints" count (numeric + text + qualitative)
  }
}

// ── Rich Chart helpers (community-readable) ─────────────────────────────────
//
// Goal: turn raw scatter dots into a chart a non-scientist can act on.
//   - Safe-range band (from WHO thresholds) shaded behind the line
//   - Mean line for context
//   - Dots highlighted red when reading is outside safe range
//   - Plain-English status of the latest reading
//   - Trend slope per week + % of time the site has been safe
//
// All math is client-side and pure — no LLM calls, so this scales free for
// thousands of users with zero token cost.

function lookupWHO(param) {
  const e = refEntry(param)
  return e ? e[1] : null
}

// Parse + sort + filter invalid dates (the old chart showed dates from 1969
// because Date.parse() returned NaN for bad strings and the chart sorted them
// at -Infinity). Returns [{ t: ms, v: number, raw: original }] sorted ascending.
function cleanSeries(points) {
  if (!points) return []
  return points
    .map(p => ({ t: new Date(p.date).getTime(), v: parseFloat(p.value), raw: p }))
    .filter(p => isFinite(p.t) && p.t > 0 && isFinite(p.v))
    .sort((a, b) => a.t - b.t)
}

// Linear regression slope — value per millisecond, converted to per-week.
function slopePerWeek(series) {
  const n = series.length
  if (n < 3) return 0
  const meanT = series.reduce((s, p) => s + p.t, 0) / n
  const meanV = series.reduce((s, p) => s + p.v, 0) / n
  let num = 0, den = 0
  for (const p of series) { num += (p.t - meanT) * (p.v - meanV); den += (p.t - meanT) ** 2 }
  if (den === 0) return 0
  return (num / den) * (7 * 24 * 60 * 60 * 1000)
}

function statusOfValue(value, who) {
  if (!who || value == null || !isFinite(value)) return { tone: 'neutral', label: 'No reference range' }
  if (value < who.min || value > who.max) {
    const farOut = value < who.min * 0.5 || value > who.max * 1.5
    return farOut
      ? { tone: 'danger',  label: 'Outside reference range', icon: XCircle, color: '#ef4444' }
      : { tone: 'warn',    label: 'Borderline',         icon: AlertCircle, color: '#f59e0b' }
  }
  return { tone: 'safe', label: 'Within reference range', icon: CheckCircle2, color: '#10b981' }
}

function plainEnglish(stats, who, paramName) {
  const bits = []
  if (stats.latest != null) {
    if (who) {
      if (stats.latest < who.min) bits.push(`The most recent reading (${stats.latest}${who.unit ? ' ' + who.unit : ''}) is below the general reference range minimum of ${who.min}.`)
      else if (stats.latest > who.max) bits.push(`The most recent reading (${stats.latest}${who.unit ? ' ' + who.unit : ''}) is above the general reference range maximum of ${who.max}.`)
      else bits.push(`The most recent reading (${stats.latest}${who.unit ? ' ' + who.unit : ''}) sits inside the general reference range (${who.min}–${who.max}).`)
    } else {
      bits.push(`The most recent reading is ${stats.latest}.`)
    }
  }
  if (who && stats.pctSafe != null) {
    bits.push(`${Math.round(stats.pctSafe)}% of all ${stats.n} readings have been within the reference range.`)
  }
  if (stats.slopeWeek != null && Math.abs(stats.slopeWeek) > 1e-4) {
    const dir = stats.slopeWeek > 0 ? 'rising' : 'falling'
    bits.push(`Trend is ${dir} by about ${Math.abs(stats.slopeWeek).toFixed(3)}${who?.unit ? ' ' + who.unit : ''} per week.`)
  } else if (stats.n >= 3) {
    bits.push(`The trend is essentially flat — readings are not drifting up or down.`)
  }
  if (stats.anomalyCount > 0) {
    bits.push(`${stats.anomalyCount} reading${stats.anomalyCount === 1 ? '' : 's'} stand out as unusually high or low compared to the average for this site.`)
  }
  return bits.join(' ')
}

// Custom dot that paints red when reading is anomalous (>2σ from mean) OR
// outside the WHO safe range — both flags get the same visual treatment so
// people see "this point is worth a second look".
function makeDotRenderer({ mean, std, who, glowId }) {
  return function AnomalyDot(props) {
    const { cx, cy, payload } = props
    if (cx == null || cy == null) return null
    const v = payload?.v
    const z = std > 0 ? Math.abs((v - mean) / std) : 0
    const outsideSafe = who ? (v < who.min || v > who.max) : false
    const anomalous = z > 2 || outsideSafe
    if (anomalous) {
      return (
        <g>
          <circle cx={cx} cy={cy} r={6} fill="#ef4444" fillOpacity={0.25} filter={glowId ? `url(#glow-${glowId})` : undefined}/>
          <circle cx={cx} cy={cy} r={4.5} fill="#ef4444" stroke="#7f1d1d" strokeWidth={1.25}/>
        </g>
      )
    }
    return <circle cx={cx} cy={cy} r={2.5} fill="#a78bfa" stroke="#312e81" strokeWidth={0.5}/>
  }
}

// Overall site health: average of per-parameter latest-reading scores.
// safe=100, borderline=60, far-out=15, no-standard=excluded. Real numbers,
// no LLM, no random — same WHO bands and same series cleaning as the per-
// parameter charts so the score and the charts agree.
function computeHealthScore(trends) {
  const items = []
  for (const t of trends) {
    const series = cleanSeries(t.points)
    if (series.length < 1) continue
    const who = lookupWHO(t.param)
    if (!who) continue
    const latest = series[series.length - 1].v
    const status = statusOfValue(latest, who)
    let score
    if (status.tone === 'safe') score = 100
    else if (status.tone === 'warn') score = 60
    else if (status.tone === 'danger') score = 15
    else continue
    items.push({ param: t.param, score, status, latest, unit: who.unit, who })
  }
  if (!items.length) return { score: null, items: [], breakdown: { safe: 0, warn: 0, danger: 0 } }
  const score = Math.round(items.reduce((s, x) => s + x.score, 0) / items.length)
  const breakdown = items.reduce((a, x) => { a[x.status.tone] = (a[x.status.tone] || 0) + 1; return a }, { safe: 0, warn: 0, danger: 0 })
  return { score, items, breakdown }
}

function SiteHealthCard({ trends, siteName }) {
  const health = useMemo(() => computeHealthScore(trends), [trends])
  if (health.score == null) {
    return (
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14, marginBottom: 12, color: 'var(--text-muted)', fontSize: 11 }}>
        <Info size={12} style={{ marginRight: 6, verticalAlign: '-2px' }}/>
        No parameters at <strong>{siteName}</strong> have a reference range defined yet, so a health score can't be computed.
      </div>
    )
  }
  const tone = health.score >= 85 ? '#10b981' : health.score >= 60 ? '#f59e0b' : '#ef4444'
  const verdict = health.score >= 85 ? 'Healthy' : health.score >= 60 ? 'Watch' : 'Concerning'
  return (
    <div style={{
      background: `linear-gradient(135deg, ${tone}11, transparent 60%), var(--card-bg)`,
      border: `1px solid ${tone}33`, borderRadius: 14, padding: 16, marginBottom: 12,
      display: 'grid', gridTemplateColumns: '160px 1fr', gap: 16, alignItems: 'center',
    }}>
      {/* Big score */}
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 9, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Site Health</div>
        <div style={{ fontSize: 56, fontWeight: 900, color: tone, lineHeight: 1, marginTop: 2,
          textShadow: `0 0 24px ${tone}55` }}>
          {health.score}
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, color: tone, marginTop: 2 }}>{verdict} · /100</div>
      </div>
      {/* Breakdown */}
      <div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          <Chip color="#10b981" icon={CheckCircle2} label={`${health.breakdown.safe} in range`}/>
          <Chip color="#f59e0b" icon={AlertCircle} label={`${health.breakdown.warn} borderline`}/>
          <Chip color="#ef4444" icon={XCircle} label={`${health.breakdown.danger} concerning`}/>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {health.items.slice(0, 12).map(it => (
            <div key={it.param} title={`Latest: ${it.latest}${it.unit ? ' ' + it.unit : ''} (reference range: ${it.who.min}–${it.who.max})`}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '3px 8px', borderRadius: 999,
                background: `${it.status.color}14`, border: `1px solid ${it.status.color}44`,
                color: it.status.color, fontSize: 10, fontWeight: 700, textTransform: 'capitalize',
              }}>
              {it.param.replace(/_/g, ' ')}
            </div>
          ))}
        </div>
        <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Computed live from {health.items.length} parameter{health.items.length === 1 ? '' : 's'} with a general reference range (not drinking-water standards). Score weighs each parameter's latest reading equally — 100 means every recent reading sat inside its reference range.
        </div>
      </div>
    </div>
  )
}

function Chip({ color, icon: Icon, label }) {
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 999,
      background: `${color}14`, border: `1px solid ${color}44`, color, fontSize: 11, fontWeight: 700,
    }}>
      <Icon size={12}/>{label}
    </div>
  )
}

// Custom Recharts tooltip — date is the headline, value + status secondary,
// safe-range shown for context. Fixes the previous tooltip where the date
// was a tiny label that often hid behind the value text.
function ChartHoverCard({ active, payload, who, paramName, unit }) {
  if (!active || !payload || !payload.length) return null
  const p = payload[0]?.payload
  if (!p) return null
  const v = p.v
  const t = p.t
  const safe = who ? (v >= who.min && v <= who.max) : null
  const tone = safe === null ? '#a78bfa' : safe ? '#10b981' : '#ef4444'
  const tag = safe === null ? 'no reference range' : safe ? '✓ within reference range' : '⚠ outside reference range'
  const dateStr = new Date(t).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })
  return (
    <div style={{
      background: 'rgba(15,23,42,0.97)', border: `1.5px solid ${tone}aa`,
      borderRadius: 10, padding: '10px 12px', minWidth: 200,
      boxShadow: `0 8px 24px rgba(0,0,0,0.5), 0 0 0 1px ${tone}33`,
      backdropFilter: 'blur(8px)',
    }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 2, letterSpacing: '0.02em' }}>{dateStr}</div>
      <div style={{ fontSize: 9, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
        {paramName.replace(/_/g, ' ')}
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginBottom: 5 }}>
        <span style={{ fontSize: 18, fontWeight: 900, color: tone }}>{v}</span>
        {unit && unit !== 'nil' && <span style={{ fontSize: 10, color: '#94a3b8' }}>{unit.replace(/_/g, '/')}</span>}
      </div>
      <div style={{ fontSize: 10, fontWeight: 700, color: tone }}>{tag}</div>
      {who && (
        <div style={{ marginTop: 4, fontSize: 9, color: '#94a3b8' }}>
          Reference range: {who.min}–{who.max}{who.unit ? ' ' + who.unit : ''}
        </div>
      )}
    </div>
  )
}

function RichParameterChart({ trend, siteName, timeRangeMs, gradientId, onOpenDetail }) {
  const series = useMemo(() => {
    const cleaned = cleanSeries(trend.points)
    if (!timeRangeMs || !cleaned.length) return cleaned
    // Anchor the window to the most recent reading, not Date.now() — historical
    // data can be years old; "last 90 days" means the 90 days before the
    // freshest reading we actually have for this site.
    const latestT = cleaned[cleaned.length - 1].t
    return cleaned.filter(p => p.t >= latestT - timeRangeMs)
  }, [trend.points, timeRangeMs])
  const who = useMemo(() => lookupWHO(trend.param), [trend.param])

  const stats = useMemo(() => {
    if (!series.length) return { n: 0 }
    const vals = series.map(p => p.v)
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length
    const std = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, vals.length - 1))
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const latest = vals[vals.length - 1]
    const earliest = vals[0]
    const pctSafe = who
      ? (vals.filter(v => v >= who.min && v <= who.max).length / vals.length) * 100
      : null
    const anomalyCount = vals.filter((v, i) => {
      const z = std > 0 ? Math.abs((v - mean) / std) : 0
      return z > 2 || (who && (v < who.min || v > who.max))
    }).length
    return {
      n: vals.length, mean, std, min, max, latest, earliest, pctSafe, anomalyCount,
      slopeWeek: slopePerWeek(series),
      timeSpanDays: (series[series.length - 1].t - series[0].t) / 86400000,
      latestT: series[series.length - 1].t,
    }
  }, [series, who])

  const latestStatus = statusOfValue(stats.latest, who)
  const dotRenderer = useMemo(() => makeDotRenderer({ mean: stats.mean || 0, std: stats.std || 0, who, glowId: gradientId }), [stats.mean, stats.std, who, gradientId])

  if (series.length < 2) return null

  // Y-axis padding so the safe band always shows even if all readings sit at the edge
  const allVals = [...series.map(p => p.v), ...(who ? [who.min, who.max] : [])]
  const yMin = Math.min(...allVals)
  const yMax = Math.max(...allVals)
  const yPad = (yMax - yMin) * 0.12 || 1
  const yDomain = [yMin - yPad, yMax + yPad]

  const chartData = series.map(p => ({ t: p.t, v: p.v }))

  const trendIcon = !stats.slopeWeek ? Minus : (stats.slopeWeek > 0 ? ArrowUpRight : ArrowDownRight)
  const TrendIcon = trendIcon
  const trendColor = !stats.slopeWeek || Math.abs(stats.slopeWeek) < 1e-4 ? '#94a3b8'
    : stats.slopeWeek > 0 ? '#ef4444' : '#3b82f6'

  const isClickable = !!onOpenDetail
  const handleOpen = () => { if (onOpenDetail) onOpenDetail(trend.param) }
  const handleKey = (e) => { if (onOpenDetail && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpenDetail(trend.param) } }

  return (
    <div
      onClick={isClickable ? handleOpen : undefined}
      onKeyDown={isClickable ? handleKey : undefined}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      aria-label={isClickable ? `Open detailed analysis for ${trend.param.replace(/_/g, ' ')}` : undefined}
      style={{
        background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14,
        cursor: isClickable ? 'pointer' : 'default',
        transition: 'border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease',
      }}
      onMouseEnter={isClickable ? (e) => { e.currentTarget.style.borderColor = 'rgba(167,139,250,0.5)'; e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 6px 20px rgba(99,102,241,0.18)' } : undefined}
      onMouseLeave={isClickable ? (e) => { e.currentTarget.style.borderColor = ''; e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = '' } : undefined}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: 'var(--text)', fontSize: 13, fontWeight: 800, textTransform: 'capitalize' }}>
            {trend.param.replace(/_/g, ' ')}
            {who && <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--text-muted)', fontWeight: 500 }}>({who.label})</span>}
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: 10 }}>
            {stats.n} readings · {trend.unit?.replace(/_/g, '/') || who?.unit || ''} · {Math.round(stats.timeSpanDays)} days
          </div>
          {stats.latestT && (
            <div style={{ marginTop: 3, fontSize: 10, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Calendar size={10}/> Last reading {timeAgo(stats.latestT)}
            </div>
          )}
        </div>
        {latestStatus.icon && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 999,
            background: `${latestStatus.color}1a`, border: `1px solid ${latestStatus.color}55`, color: latestStatus.color, fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap' }}>
            <latestStatus.icon size={11}/> {latestStatus.label}
          </div>
        )}
      </div>

      {/* Chart */}
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 4 }}>
          <defs>
            <linearGradient id={`fill-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#6366f1" stopOpacity={0.45}/>
              <stop offset="60%"  stopColor="#6366f1" stopOpacity={0.10}/>
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.00}/>
            </linearGradient>
            <filter id={`glow-${gradientId}`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.5" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" />
          <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']}
            tickFormatter={t => new Date(t).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })}
            tick={{ fontSize: 9, fill: '#94a3b8' }} stroke="rgba(255,255,255,.1)" />
          <YAxis domain={yDomain} tick={{ fontSize: 9, fill: '#94a3b8' }} stroke="rgba(255,255,255,.1)" width={36} />
          {who && (
            <ReferenceArea y1={who.min} y2={who.max} fill="#10b981" fillOpacity={0.10}
              stroke="#10b981" strokeOpacity={0.30} strokeDasharray="2 3"
              label={{ value: 'reference range', position: 'insideTopLeft', fill: '#10b981', fontSize: 9, fontWeight: 700 }} />
          )}
          {stats.mean != null && isFinite(stats.mean) && (
            <ReferenceLine y={stats.mean} stroke="#a78bfa" strokeDasharray="4 3" strokeOpacity={0.55}
              label={{ value: `mean ${stats.mean.toFixed(2)}`, position: 'right', fill: '#a78bfa', fontSize: 9 }} />
          )}
          <Tooltip
            cursor={{ stroke: '#a78bfa', strokeWidth: 1, strokeDasharray: '3 3' }}
            content={(p) => <ChartHoverCard active={p.active} payload={p.payload} who={who} paramName={trend.param} unit={trend.unit}/>}/>
          <Area type="monotone" dataKey="v" stroke="none" fill={`url(#fill-${gradientId})`} isAnimationActive={true} animationDuration={650}/>
          <Line type="monotone" dataKey="v" stroke="#a78bfa" strokeWidth={2.25}
            dot={dotRenderer} activeDot={{ r: 5, fill: '#fff', stroke: '#a78bfa', strokeWidth: 2, filter: `url(#glow-${gradientId})` }}
            isAnimationActive={true} animationDuration={650}/>
        </ComposedChart>
      </ResponsiveContainer>

      {/* Stat strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 10 }}>
        <Stat label="Latest" value={stats.latest != null ? stats.latest.toFixed(2) : '—'} color={latestStatus.color}/>
        <Stat label="Reference range" value={who ? `${who.min}–${who.max}` : 'none'} color="#10b981"/>
        <Stat label="% time in range" value={stats.pctSafe != null ? `${Math.round(stats.pctSafe)}%` : '—'}
          color={stats.pctSafe == null ? '#94a3b8' : stats.pctSafe >= 90 ? '#10b981' : stats.pctSafe >= 60 ? '#f59e0b' : '#ef4444'}/>
        <Stat label="Trend / wk" value={stats.slopeWeek ? (stats.slopeWeek > 0 ? '+' : '') + stats.slopeWeek.toFixed(3) : '~ flat'} color={trendColor} icon={TrendIcon}/>
      </div>

      {/* Plain English */}
      <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.15)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4, color: '#a78bfa', fontSize: 9, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
          <Info size={10}/> What this means
        </div>
        <div style={{ color: 'var(--text)', fontSize: 12, lineHeight: 1.6 }}>
          {plainEnglish(stats, who, trend.param)}
          {who?.explain && <div style={{ marginTop: 4, color: 'var(--text-muted)', fontSize: 11 }}>About {who.label}: {who.explain}.</div>}
        </div>
      </div>

      {/* What should I do? — only shown when latest reading is borderline or outside safe range */}
      {(() => {
        const action = paramAction(latestStatus, who, trend.param)
        if (!action) return null
        const tone = latestStatus.color
        return (
          <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: `${tone}10`, border: `1px solid ${tone}44` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4, color: tone, fontSize: 9, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              <ShieldAlert size={10}/> What should I do?
            </div>
            <div style={{ color: 'var(--text)', fontSize: 12, lineHeight: 1.6 }}>{action}</div>
          </div>
        )
      })()}
    </div>
  )
}

function Stat({ label, value, color, icon: Icon }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border)', borderRadius: 8, padding: '6px 8px' }}>
      <div style={{ fontSize: 8, color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 3, color, fontSize: 12, fontWeight: 800, marginTop: 1 }}>
        {Icon && <Icon size={11}/>}
        {value}
      </div>
    </div>
  )
}

const TIME_RANGES = [
  { key: '1m',  label: '1M',  ms: 30  * 86400000 },
  { key: '3m',  label: '3M',  ms: 90  * 86400000 },
  { key: '1y',  label: '1Y',  ms: 365 * 86400000 },
  { key: 'all', label: 'All', ms: null },
]

// "3 days ago" / "2 months ago" / "5 years ago" — gentle, readable, no science.
function timeAgo(ms) {
  if (!ms || !isFinite(ms)) return null
  const diff = Date.now() - ms
  if (diff < 0) return 'in the future'
  const day = 86400000
  if (diff < day) return 'today'
  if (diff < 2 * day) return 'yesterday'
  if (diff < 30 * day) return `${Math.round(diff / day)} days ago`
  if (diff < 365 * day) return `${Math.round(diff / (30 * day))} months ago`
  const years = (diff / (365 * day)).toFixed(1)
  return `${years} year${years === '1.0' ? '' : 's'} ago`
}

// Shared TTS — backend Microsoft Ana neural voice (free, no API key)
// with browser fallback. Same /api/ai/tts endpoint Ask Water uses, so
// this read-aloud sounds identical to Ask Water (real young-female voice
// rather than the OS-default male sore-throat voice on Windows).
let _ttsCtrl = null
function speak(text) {
  try {
    _ttsCtrl?.stop?.()
    _ttsCtrl = playNibiTTS(text)
    return _ttsCtrl
  } catch { return null }
}
function stopSpeaking() { _ttsCtrl?.stop?.() }

// Plain-English action guidance for elderly / non-technical users. Always
// honest about uncertainty — never tells someone the water is fine when
// readings are flagged.
function whatToDo(verdict) {
  // These ranges describe conditions for aquatic life. They are NOT a
  // drinking-water or swimming test, so never word them as one.
  const HEALTH_NOTE = 'This is about conditions for fish and insects, not a drinking-water or swimming test: untreated lake or creek water should never be drunk, and your local public health unit posts swimming advisories.'
  if (verdict === 'safe') return {
    title: 'What this means',
    color: '#10b981',
    icon: CheckCircle2,
    body: `Recent readings at this site are inside the general reference ranges. ${HEALTH_NOTE} Water quality can change with weather, season and upstream activity.`,
  }
  if (verdict === 'watch') return {
    title: 'Worth keeping an eye on',
    color: '#f59e0b',
    icon: AlertCircle,
    body: `Some readings are near the edge of the general reference ranges. Worth checking again on the next visit. ${HEALTH_NOTE}`,
  }
  return {
    title: 'Worth a closer look',
    color: '#ef4444',
    icon: ShieldAlert,
    body: `One or more recent readings are outside the general reference ranges. That can mean stress for aquatic life, a real change at the site, or a test or data-entry error. Consider re-testing and flagging the site to Water Rangers or local monitors. ${HEALTH_NOTE}`,
  }
}

// Per-parameter "what should I do?" — only shown when the latest reading is
// borderline or outside the reference range. Keeps the green-state UI clean.
function paramAction(latestStatus, who, paramName) {
  if (!who || latestStatus.tone === 'safe' || latestStatus.tone === 'neutral') return null
  const name = paramName.replace(/_/g, ' ')
  if (latestStatus.tone === 'warn') {
    return `The latest ${name} reading is close to the edge of the general reference range. Worth tracking — if the next few readings keep drifting the same way, consider reporting it to local water monitors.`
  }
  return `The latest ${name} reading is outside the general reference range. ${who.explain ? `${who.label} matters because: ${who.explain.toLowerCase()}.` : ''} It could be a real change or a test/entry error, so consider re-testing and flagging it to Water Rangers or a local environmental group.`
}

// Site-wide one-sentence summary for the headline. Speaks to a community
// member with no science background. Names the parameters that need attention.
// Never a drinking-water or swimming verdict.
function siteHeadline(siteName, health, latestObsTs) {
  if (!health || health.score == null) {
    return { verdict: 'unknown', text: `None of the parameters tracked at ${siteName} have a general reference range here yet, so there is no overall summary. The charts below still show the data we have.` }
  }
  const when = latestObsTs ? ` (last reading ${timeAgo(latestObsTs)})` : ''
  const concerning = health.items.filter(i => i.status.tone === 'danger').map(i => i.param.replace(/_/g, ' '))
  const watch = health.items.filter(i => i.status.tone === 'warn').map(i => i.param.replace(/_/g, ' '))
  if (health.score >= 85) return {
    verdict: 'safe',
    text: `Recent readings at ${siteName} look typical${when}: ${health.breakdown.safe} parameter${health.breakdown.safe === 1 ? '' : 's'} sit inside the general reference ranges (an aquatic-life view, not a drinking-water test).`,
  }
  if (health.score >= 60) return {
    verdict: 'watch',
    text: `${siteName} is mostly within the reference ranges${when}, but a few readings are worth watching: ${watch.join(', ') || 'borderline values detected'}. None are outside the ranges yet; check the next sampling round.`,
  }
  return {
    verdict: 'danger',
    text: `${siteName} has readings outside the general reference ranges${when}: ${concerning.length ? concerning.join(', ') : 'several parameters'}. Worth re-testing and flagging to local monitors. (This is not a drinking-water or swimming verdict.)`,
  }
}

function HeadlineSummary({ siteName, health, latestObsTs, totalReadings, observationsCount }) {
  const [speaking, setSpeaking] = useState(false)
  const headline = useMemo(() => siteHeadline(siteName, health, latestObsTs), [siteName, health, latestObsTs])
  const verdictColor = headline.verdict === 'safe' ? '#10b981'
    : headline.verdict === 'watch' ? '#f59e0b'
    : headline.verdict === 'danger' ? '#ef4444'
    : '#94a3b8'
  const VerdictIcon = headline.verdict === 'safe' ? CheckCircle2
    : headline.verdict === 'watch' ? AlertCircle
    : headline.verdict === 'danger' ? ShieldAlert
    : Info
  const speech = `${headline.text}. This is based on ${totalReadings || 0} water quality readings from ${observationsCount || 0} observations at ${siteName}.`

  // Stop any speech if we unmount
  useEffect(() => () => stopSpeaking(), [])

  const onReadAloud = () => {
    if (speaking) { stopSpeaking(); setSpeaking(false); return }
    const ctrl = speak(speech)
    if (!ctrl) return
    setSpeaking(true)
    ctrl.onEnd?.(() => setSpeaking(false))
  }

  return (
    <div style={{
      position: 'relative', overflow: 'hidden',
      background: `linear-gradient(135deg, ${verdictColor}1a, ${verdictColor}08 60%, var(--card-bg))`,
      border: `1.5px solid ${verdictColor}55`, borderRadius: 16, padding: 18, marginBottom: 12,
      display: 'grid', gridTemplateColumns: '72px 1fr auto', gap: 14, alignItems: 'center',
      boxShadow: `0 0 32px ${verdictColor}22`,
    }}>
      {/* Big verdict icon */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 72, height: 72, borderRadius: 16,
        background: `${verdictColor}22`, border: `1.5px solid ${verdictColor}66`,
      }}>
        <VerdictIcon size={42} color={verdictColor} strokeWidth={2}/>
      </div>

      {/* Headline + sub */}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 10, fontWeight: 800, color: verdictColor, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
          <HeartPulse size={12}/> Plain-language summary for {siteName}
        </div>
        <div style={{ color: 'var(--text)', fontSize: 15, lineHeight: 1.5, fontWeight: 600 }}>{headline.text}</div>
        {latestObsTs && (
          <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <Calendar size={11}/> Latest sample: {timeAgo(latestObsTs)} ({new Date(latestObsTs).toLocaleDateString()})
          </div>
        )}
      </div>

      {/* Read aloud */}
      <button onClick={onReadAloud}
        title={speaking ? 'Stop reading' : 'Read this aloud'}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '10px 14px', borderRadius: 10,
          background: speaking ? `${verdictColor}` : `${verdictColor}22`,
          border: `1.5px solid ${verdictColor}`, color: speaking ? '#fff' : verdictColor,
          fontSize: 12, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap',
        }}>
        {speaking ? <VolumeX size={14}/> : <Volume2 size={14}/>}
        {speaking ? 'Stop' : 'Read aloud'}
      </button>
    </div>
  )
}

function ChartsTab({ trends, siteName, observationsCount, totalReadings, onOpenDetail }) {
  const [range, setRange] = useState('all')
  const charted = trends.filter(t => t.count >= 3 && t.unit !== 'nil')
  if (charted.length === 0) {
    return <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 12 }}>Not enough readings yet to draw charts (need at least 3 per parameter).</div>
  }
  const activeMs = TIME_RANGES.find(r => r.key === range)?.ms || null

  // Latest observation timestamp across all parameters — used by headline.
  const latestObsTs = useMemo(() => {
    let max = 0
    for (const t of charted) for (const p of (t.points || [])) {
      const ts = new Date(p.date).getTime()
      if (isFinite(ts) && ts > max) max = ts
    }
    return max || null
  }, [charted])
  const health = useMemo(() => computeHealthScore(charted), [charted])

  return (
    <>
      <HeadlineSummary
        siteName={siteName} health={health} latestObsTs={latestObsTs}
        observationsCount={observationsCount} totalReadings={totalReadings}/>
      <SiteHealthCard trends={charted} siteName={siteName}/>

      {/* Toolbar: time range + legend hint */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
        marginBottom: 12, padding: '8px 12px', borderRadius: 10,
        background: 'linear-gradient(135deg, rgba(99,102,241,0.08), rgba(167,139,250,0.04))',
        border: '1px solid rgba(167,139,250,0.18)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)', fontSize: 11 }}>
          <Sparkles size={12} color="#a78bfa"/>
          <span>Reference-range bands · mean line · anomaly dots in red. Hover any point for details.</span>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {TIME_RANGES.map(r => (
            <button key={r.key} onClick={() => setRange(r.key)} style={{
              padding: '4px 10px', borderRadius: 7, fontSize: 10, fontWeight: 800,
              cursor: 'pointer',
              border: '1px solid', borderColor: range === r.key ? '#a78bfa' : 'rgba(255,255,255,0.12)',
              background: range === r.key ? 'rgba(167,139,250,0.18)' : 'transparent',
              color: range === r.key ? '#c4b5fd' : 'var(--text-muted)',
              letterSpacing: '0.04em',
            }}>{r.label}</button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 12 }}>
        {charted.map((t, i) => (
          <RichParameterChart key={`${t.param}-${i}-${range}`} trend={t} siteName={siteName}
            timeRangeMs={activeMs} gradientId={`p${i}-${range}`}
            onOpenDetail={onOpenDetail}/>
        ))}
      </div>
    </>
  )
}

// ── Research AI Chat ─────────────────────────────────────────────────────────
// ── One anomaly row that expands into a rich, honest explanation. ───────────
// Layers, clearly separated so nothing is faked or mis-attributed:
//   1. "What this reading means" — computed from THIS reading vs the real WR band
//   2. "In plain English" — our own general-science explainer (labelled ours)
//   3. "From Water Rangers" — WR's own text if the app has it, else honest note
//   4. Live WR prose (best-effort from the server; silently skipped if absent)
// No AI call, so this costs nothing.
function AnomalyRow({ a }) {
  const [open, setOpen] = useState(false)
  const [wrLive, setWrLive] = useState(null)   // { ok, guide } from /wr/param-guide
  const [tried, setTried] = useState(false)
  const unit = (a.unit || '').replace(/_/g, '/')
  const wr = getWRParameter(a.param)
  const pe = getPlainEnglish(a.param)
  const learnUrl = (wr && wr.sources && wr.sources[0]) || WR_DOCS_URL

  // Parse the "min–max" band string and say, honestly, where this reading sits.
  const parts = String(a.threshold || '').split(/[–—-]/).map(s => parseFloat(s))
  const lo = parts[0], hi = parts[1]
  let position = 'outside the reference band'
  if (Number.isFinite(lo) && a.value < lo) position = `below the reference band (min ${lo})`
  else if (Number.isFinite(hi) && a.value > hi) position = `above the reference band (max ${hi})`
  const dateStr = a.date ? new Date(a.date).toLocaleDateString() : 'an unknown date'
  const interp = `On ${dateStr}, ${a.param.replace(/_/g, ' ')} read ${a.value}${unit ? ' ' + unit : ''}. ` +
    `Water Rangers' review band for this site is ${a.threshold}${unit ? ' ' + unit : ''}, so this reading is ${position} — which is why it's flagged as ${a.severity}.`
  const direction = Number.isFinite(hi) && a.value > hi ? 'high' : 'low'

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && !tried) {
      setTried(true)
      api.get(`/wr/param-guide?name=${encodeURIComponent(a.param)}`)
        .then(r => setWrLive(r.data)).catch(() => setWrLive({ ok: false }))
    }
  }

  const Section = ({ title, color, children }) => (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.3, textTransform: 'uppercase', color, marginBottom: 3 }}>{title}</div>
      <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--text)' }}>{children}</div>
    </div>
  )

  return (
    <>
      <tr onClick={toggle} style={{ borderBottom: open ? 'none' : '1px solid var(--border)', cursor: 'pointer' }}>
        <td style={{ padding: '5px' }}><span style={{ padding: '1px 6px', borderRadius: 5, fontSize: 9, fontWeight: 700, background: a.severity === 'critical' ? 'rgba(239,68,68,.1)' : 'rgba(245,158,11,.1)', color: a.severity === 'critical' ? '#ef4444' : '#f59e0b' }}>{a.severity}</span></td>
        <td style={{ padding: '5px', color: 'var(--text)', fontWeight: 600 }}>
          <span style={{ display: 'inline-block', width: 10, color: 'var(--text-muted)', transition: 'transform .15s', transform: open ? 'rotate(90deg)' : 'none' }}>▸</span>
          {a.param.replace(/_/g, ' ')}
        </td>
        <td style={{ padding: '5px', color: '#ef4444', fontWeight: 700 }}>{a.value} {unit}</td>
        <td style={{ padding: '5px', color: 'var(--text-muted)' }}>{a.threshold}</td>
        <td style={{ padding: '5px', color: 'var(--text-muted)', fontSize: 10 }}>{a.explain || ''}</td>
        <td style={{ padding: '5px', color: 'var(--text-muted)', fontSize: 9 }}>{(a.equipment || '').replace(/_/g, ' ').slice(0, 30)}</td>
        <td style={{ padding: '5px', color: 'var(--text-muted)' }}>{a.date ? new Date(a.date).toLocaleDateString() : '—'}</td>
      </tr>
      {open && (
        <tr style={{ borderBottom: '1px solid var(--border)' }}>
          <td colSpan={7} style={{ padding: '4px 12px 14px 26px', background: 'rgba(99,102,241,.03)' }}>
            <Section title="📊 What this reading means" color="#38bdf8">{interp}</Section>
            {pe && (
              <Section title="💬 In plain English (our explainer)" color="#a78bfa">
                <div>{pe.plain}</div>
                <div style={{ marginTop: 4, color: 'var(--text-muted)' }}>{pe.whyCare}</div>
                <div style={{ marginTop: 4 }}><strong>This reading is {direction}.</strong> {direction === 'high' ? pe.highMeans : pe.lowMeans}</div>
              </Section>
            )}
            {(wr && (wr.whatIsIt || wr.whyImportant)) ? (
              <Section title="🌊 From Water Rangers" color="#10b981">
                {wr.whatIsIt && <div>{wr.whatIsIt}</div>}
                {wr.whyImportant && <div style={{ marginTop: 4, color: 'var(--text-muted)' }}>{wr.whyImportant}</div>}
              </Section>
            ) : wrLive && wrLive.ok && wrLive.guide ? (
              <Section title="🌊 From Water Rangers" color="#10b981">
                {wrLive.guide.whatIsIt && <div>{wrLive.guide.whatIsIt}</div>}
                {wrLive.guide.whyImportant && <div style={{ marginTop: 4, color: 'var(--text-muted)' }}>{wrLive.guide.whyImportant}</div>}
                {wrLive.guide.whatImpacts && <div style={{ marginTop: 4 }}>{wrLive.guide.whatImpacts}</div>}
                {wrLive.guide.whatItMeans && <div style={{ marginTop: 4 }}>{wrLive.guide.whatItMeans}</div>}
                <div style={{ marginTop: 5, fontSize: 9, color: 'var(--text-muted)', fontStyle: 'italic' }}>Pulled live from waterrangers.com</div>
              </Section>
            ) : (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, fontStyle: 'italic' }}>
                Water Rangers hasn't published an inline guide for this parameter{tried && wrLive && !wrLive.ok ? '' : '…'} — the plain-English note above explains it, and the link below goes to their reference.
              </div>
            )}
            {a.equipment && (
              <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 8 }}>
                <strong>Measured with:</strong> {(a.equipment || '').replace(/_/g, ' ')}
              </div>
            )}
            <a href={learnUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
              style={{ fontSize: 11, color: '#6366f1', textDecoration: 'none', fontWeight: 600 }}>
              Learn more at Water Rangers ↗
            </a>
          </td>
        </tr>
      )}
    </>
  )
}

function ResearchAI({ site, observations, analysis }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)

  // ── Daily "drops" guardrail — HARD client-side stop so cost can't run away.
  // The server also limits, but a free instance can restart and lose its count;
  // the browser count (per calendar day) is the reliable wall for real users.
  // Bumped to the server's number whenever the server says fewer remain. ──
  const DAILY_LIMIT = 5
  const dropsKey = `wr_drops_${new Date().toISOString().slice(0, 10)}`
  const readUsed = () => { try { return parseInt(localStorage.getItem(dropsKey) || '0', 10) || 0 } catch { return 0 } }
  const [used, setUsed] = useState(readUsed())
  const persistUsed = (n) => { setUsed(n); try { localStorage.setItem(dropsKey, String(n)) } catch { /* ignore */ } }
  const remaining = Math.max(0, DAILY_LIMIT - used)
  const outOfDrops = remaining <= 0

  // On open, sync to the server's real per-user count (authoritative across
  // devices/tabs/networks). Reconcile upward so we never show more than allowed.
  useEffect(() => {
    let alive = true
    api.get('/wr/my-drops').then(r => {
      if (!alive || r?.data?.used == null) return
      const serverUsed = r.data.used
      if (serverUsed > readUsed()) persistUsed(serverUsed)
    }).catch(() => { /* offline / not logged in — keep local count */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const PRESETS = [
    { label: '📄 IEEE Abstract', prompt: `Write an IEEE-format abstract about water quality at ${site?.name}. Use the real data provided.` },
    { label: '📊 Methodology', prompt: `Write a Methodology section for a research paper about monitoring ${site?.name}. Include data collection methods, parameters, equipment, and QA process.` },
    { label: '🔍 Key Findings', prompt: `List the top 5 findings from the ${site?.name} dataset. Cite specific values, dates, and anomalies.` },
    { label: '⚠️ Anomaly Report', prompt: `Generate an anomaly report for ${site?.name}: which readings fell outside Water Rangers' automatic-QA ranges, stood out from this site's usual values, or look like data-entry/unit errors? Give dates, likely causes and what volunteers should check next.` },
    { label: '📈 Trend Report', prompt: `Analyze the parameter trends at ${site?.name} using the trend tests and year-by-year values. Which show a clear change, which are stable, and which don't have enough data to tell? What might explain them?` },
    { label: '🏠 Community Summary', prompt: `Write a simple, non-technical summary of water quality at ${site?.name} that a community member with no science background can understand. What do the readings and observations (algae, clarity, flow) say about conditions for fish and other aquatic life, and what should they know?` },
  ]

  // Build REAL context from THIS site's actual loaded data
  const siteContext = useMemo(() => {
    if (!site || !observations.length) return ''
    const a = analysis
    return `
=== REAL DATA FOR: ${site.name} ===
Location: ${site.name}, ${site.body_of_water || ''}, ${(site.water_body_type||'').replace(/_/g,' ')}, ${site.country}
Coordinates: ${site.latitude}, ${site.longitude}
Parameters tested: ${(site.tested_parameters||[]).join(', ')}
Equipment: ${[...new Set((site.tested_equipment||[]).map(equipmentName))].join(', ')}
First observation: ${site.first_observation_at || '?'}
Last observation: ${site.last_observation_at || '?'}

Total observations loaded: ${observations.length}
Total readings: ${a.totalReadings}
Anomalies detected: ${a.anomalies.length}
QA breakdown: ${Object.entries(a.qaBreakdown).map(([k,v])=>`${k}: ${v}`).join(', ')}

ANOMALIES (${a.anomalies.length}):
${a.anomalies.map(x => `- ${x.param}: ${x.value} ${x.unit} (reference range: ${x.threshold}) on ${x.date?.slice(0,10)} — ${x.explain}`).join('\n') || 'None'}

PARAMETER TRENDS (${a.trends.length}):
${a.trends.map(t => `- ${t.param}: mean=${t.mean} ${t.unit}, range=${t.min}-${t.max}, n=${t.count}, trend=${t.trend}`).join('\n')}

IMPORTANT: This is REAL data loaded directly from Water Rangers API for this specific site. Only cite these actual numbers. Do not make up data.`
  }, [site, observations, analysis])

  const send = async (text) => {
    const q = (text || input).trim()
    if (!q || loading) return
    // HARD STOP: out of drops → don't even hit the server (protects cost).
    if (outOfDrops) {
      setMessages(prev => [...prev, { role: 'assistant', content: `💧 You've used all ${DAILY_LIMIT} of your daily drops. They refill tomorrow. The Charts, Trends and Anomaly tabs still work with no limit.` }])
      return
    }
    setInput('')
    setMessages(prev => [...prev, { role: 'user', content: q }])
    setLoading(true)
    try {
      // Earlier turns (without the "Based on…" footer) so follow-ups like
      // "and in 2025?" keep their context. The server builds the full fact
      // sheet from siteId (dated values, trend tests, algae/notes);
      // siteContext is only a fallback if that fetch fails.
      const history = messages.slice(-6).map(m => ({ role: m.role, content: String(m.content).split('\n\n---\n*Based on')[0] }))
      const { data } = await api.post('/wr/agent', {
        question: q,
        siteId: site.id,
        history,
        siteContext,
        siteName: site.name,
      })
      const footer = `\n\n---\n*Based on ${observations.length} real observations at ${site.name} (${analysis.totalReadings} readings, ${analysis.anomalies.length} anomalies)*`
      setMessages(prev => [...prev, { role: 'assistant', content: data.answer + footer }])
      // Count this drop. Reconcile with the server: if it says fewer remain
      // (e.g. asked from another device), jump the local count up to match.
      let n = readUsed() + 1
      if (data.quota && data.quota.remaining != null) n = Math.max(n, DAILY_LIMIT - data.quota.remaining)
      persistUsed(n)
    } catch (e) {
      const friendly = e.response?.data?.answer
        || (e.response?.status === 429 ? "You've reached today's AI question limit. The other tabs still work — try again tomorrow." : null)
        || `The research assistant hit a snag (${e.response?.data?.error || e.message}). Your data and charts are unaffected — please try again in a moment.`
      setMessages(prev => [...prev, { role: 'assistant', content: friendly }])
      // Server-enforced limit hit → mark all drops spent locally too.
      if (e.response?.status === 429 || e.response?.data?.quota?.remaining === 0) persistUsed(DAILY_LIMIT)
    }
    setLoading(false)
  }

  const dropsLeft = remaining
  const dropsLimit = DAILY_LIMIT

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          💧 Each answer uses one <strong>drop</strong> — {dropsLimit} free AI drops a day
        </div>
        {dropsLeft != null && (
          <div title="Your daily AI questions (drops) reset every 24 hours" style={{
            fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap',
            background: dropsLeft === 0 ? 'rgba(239,68,68,.12)' : 'rgba(56,189,248,.12)',
            border: `1px solid ${dropsLeft === 0 ? 'rgba(239,68,68,.3)' : 'rgba(56,189,248,.3)'}`,
            color: dropsLeft === 0 ? '#f87171' : '#38bdf8',
          }}>
            {dropsLeft === 0
              ? '💧 0 drops left — refills tomorrow'
              : `💧 ${dropsLeft} of ${dropsLimit} drops left today`}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {PRESETS.map(p => (
          <button key={p.label} onClick={() => send(p.prompt)} disabled={loading || outOfDrops} style={{
            padding: '4px 8px', borderRadius: 5, fontSize: 10, fontWeight: 600,
            background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.12)',
            color: '#a78bfa', cursor: (loading || outOfDrops) ? 'not-allowed' : 'pointer',
            opacity: (loading || outOfDrops) ? 0.45 : 1,
          }}>{p.label}</button>
        ))}
      </div>
      <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ height: 350, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {messages.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 12, textAlign: 'center', padding: 20 }}>Ask anything about <strong>{site?.name}</strong> — the AI has access to all its real data</div>}
          {messages.map((m, i) => (
            <div key={i} style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: m.role === 'user' ? '88%' : '94%', padding: '8px 12px', borderRadius: 10,
              background: m.role === 'user' ? 'rgba(99,102,241,.12)' : 'rgba(255,255,255,.03)',
              border: `1px solid ${m.role === 'user' ? 'rgba(99,102,241,.25)' : 'var(--border)'}`,
              color: 'var(--text)', fontSize: 12, lineHeight: 1.7,
              whiteSpace: m.role === 'user' ? 'pre-wrap' : 'normal',
            }}>{m.role === 'assistant' ? <MarkdownLite text={m.content} /> : m.content}</div>
          ))}
          {loading && <div style={{ color: 'var(--text-muted)', fontSize: 11 }}><Loader size={12} className="animate-spin" /> Analyzing {site?.name} data...</div>}
          <div ref={bottomRef} />
        </div>
        {outOfDrops && (
          <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border)', background: 'rgba(239,68,68,.08)', fontSize: 11, color: '#f87171', lineHeight: 1.5 }}>
            💧 <strong>Out of drops for today.</strong> Your {DAILY_LIMIT} free AI questions refill tomorrow. The Charts, Trends and Anomaly tabs still work with no limit. <span style={{ color: 'var(--text-muted)' }}>(Unlimited paid AI is coming as an upgrade.)</span>
          </div>
        )}
        <div style={{ padding: 8, borderTop: '1px solid var(--border)', display: 'flex', gap: 6 }}>
          <input value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !outOfDrops && send()}
            disabled={loading || outOfDrops}
            placeholder={outOfDrops ? 'Out of drops — refills tomorrow' : `Ask about ${site?.name}...`}
            style={{ flex: 1, padding: '7px 10px', borderRadius: 8, fontSize: 12, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', outline: 'none', opacity: outOfDrops ? 0.6 : 1, cursor: outOfDrops ? 'not-allowed' : 'text' }} />
          <button onClick={() => send()} disabled={loading || !input.trim() || outOfDrops} style={{
            padding: '7px 12px', borderRadius: 8, border: 'none', background: 'rgba(99,102,241,.12)', color: '#a78bfa',
            cursor: (loading || !input.trim() || outOfDrops) ? 'not-allowed' : 'pointer', opacity: (loading || outOfDrops) ? 0.5 : 1,
          }}><Send size={13} /></button>
        </div>
      </div>
    </div>
  )
}

// ── Main ─────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════
// INSIGHTS TAB — features Water Rangers does NOT provide, computed purely from
// the real observations we already pulled. No AI calls, nothing fabricated.
// Two headline tools researchers/students actually need when judging a site:
//   1. a Monitoring Report Card (is this dataset trustworthy & usable?)
//   2. Parameter Correlations   (how do the measurements move together?)
// Everything is a checkable fact about the real data, shown with its sample
// size, so it reads as honest science — the reason a funder/researcher stays.
// ═══════════════════════════════════════════════════════════════════════════

// Which QA states count as "reviewed" vs raw. WR stamps each observation's
// `checked` field; anything approved / QC'd / reviewed / verified counts.
function isReviewedStatus(s) { return /approv|qc|complete|review|verif/.test(String(s || '').toLowerCase()) }
const daysBetween = (a, b) => Math.abs(new Date(a) - new Date(b)) / 86400000

// A research-readiness scorecard. Every field is a real, checkable fact about
// the data; WR never surfaces these together. Sub-scores are shown openly so
// the grade is transparent, not a black box.
function computeReportCard(observations, analysis) {
  const dates = observations.map(o => o.observed_at).filter(Boolean).map(d => new Date(d)).sort((a, b) => a - b)
  if (dates.length < 2) return null
  const first = dates[0], last = dates[dates.length - 1]
  const spanDays = Math.max(1, daysBetween(first, last))
  const spanYears = spanDays / 365
  const gaps = []
  for (let i = 1; i < dates.length; i++) gaps.push(daysBetween(dates[i - 1], dates[i]))
  const sortedGaps = [...gaps].sort((a, b) => a - b)
  const medianGap = sortedGaps.length ? sortedGaps[Math.floor(sortedGaps.length / 2)] : null
  const longestGap = gaps.length ? Math.max(...gaps) : null
  const daysSinceLast = daysBetween(last, new Date())
  const reviewed = observations.filter(o => isReviewedStatus(o.checked)).length
  const qaPct = Math.round((reviewed / observations.length) * 100)
  const paramCount = analysis.trends.length

  // Transparent 0–100 sub-scores (shown as bars in the UI).
  const factors = [
    { key: 'How much data',        score: Math.min(100, Math.round(observations.length / 50 * 100)), detail: `${observations.length} visits`, ideal: 'More visits = a fuller picture. 50+ is excellent.' },
    { key: 'How long it’s watched', score: Math.min(100, Math.round(spanYears / 3 * 100)),           detail: spanYears >= 1 ? `${spanYears.toFixed(1)} years` : `${Math.round(spanDays)} days`, ideal: 'Longer history = you can see real change. 3+ years is excellent.' },
    { key: 'Checked recently?',    score: daysSinceLast <= 90 ? 100 : daysSinceLast <= 180 ? 70 : daysSinceLast <= 365 ? 40 : 15, detail: `${Math.round(daysSinceLast)} days ago`, ideal: 'Under 90 days means it’s still being actively watched.' },
    { key: 'On a regular schedule?', score: medianGap == null ? 50 : medianGap <= 35 ? 100 : medianGap <= 95 ? 70 : medianGap <= 190 ? 40 : 20, detail: medianGap == null ? 'n/a' : `every ~${Math.round(medianGap)} days`, ideal: 'Regular, evenly-spaced checks are more trustworthy. Monthly or better is great.' },
    { key: 'Double-checked by an expert?', score: qaPct, detail: `${qaPct}%`, ideal: 'The share of readings a dataset admin reviewed/approved. Higher = more trustworthy.' },
    { key: 'How many things measured', score: Math.min(100, Math.round(paramCount / 8 * 100)), detail: `${paramCount} tests`, ideal: 'More tests (temp, oxygen, pH…) = a fuller health picture. 8+ is excellent.' },
  ]
  const score = Math.round(factors.reduce((s, f) => s + f.score, 0) / factors.length)
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F'
  const verdict = score >= 70
    ? 'Strong, research-grade record — well suited to trend analysis and citation.'
    : score >= 55
      ? 'Usable record with some gaps — good for context, note the limitations below.'
      : 'Sparse or dated record — treat findings as indicative, not conclusive.'
  return { score, grade, verdict, factors, first, last, spanYears, spanDays, medianGap, longestGap, daysSinceLast, qaPct, reviewed, paramCount, observations: observations.length }
}

function pearson(xs, ys) {
  const n = xs.length
  if (n < 4) return null
  const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
  if (sxx === 0 || syy === 0) return null
  return sxy / Math.sqrt(sxx * syy)
}

// Correlate every pair of parameters that were measured on the same visits.
// Returns the strongest relationships, each with its sample size (n) so the
// reader can judge how much to trust it. This is the classic thing WR hides:
// it shows each parameter alone and never how they move together.
function computeCorrelations(trends) {
  const maps = trends.map(t => {
    const m = new Map()
    t.points.forEach(p => { const k = new Date(p.date).toISOString().slice(0, 10); if (!m.has(k)) m.set(k, p.value) })
    return { param: t.param, unit: t.unit, map: m }
  })
  const pairs = []
  // Coverage counters so the UI can be transparent about WHY a site shows few
  // links — it's how often tests were run together, not a fault of the site.
  let considered = 0, enoughOverlap = 0
  for (let i = 0; i < maps.length; i++) for (let j = i + 1; j < maps.length; j++) {
    const A = maps[i], B = maps[j]
    considered++
    const xs = [], ys = []
    for (const [k, v] of A.map) if (B.map.has(k)) { xs.push(v); ys.push(B.map.get(k)) }
    const r = pearson(xs, ys)
    if (r == null) continue
    enoughOverlap++
    pairs.push({ a: A.param, b: B.param, r: +r.toFixed(2), n: xs.length })
  }
  const strong = pairs.filter(p => Math.abs(p.r) >= 0.2).sort((p, q) => Math.abs(q.r) - Math.abs(p.r))
  const out = strong.slice(0, 8)
  out.coverage = { considered, enoughOverlap, strong: strong.length, shown: out.length }
  return out
}

function strengthWord(r) {
  const m = Math.abs(r)
  return m >= 0.7 ? 'Very strong link' : m >= 0.5 ? 'Strong link' : m >= 0.35 ? 'Moderate link' : 'Slight link'
}

// Classify a raw parameter name into a category we can reason about. Keeps the
// explanation logic readable and robust to naming ("water_temperature",
// "Water Temp", "watertemp" all map to the same tag).
function corrTag(name) {
  const s = String(name).toLowerCase()
  if (/air.*temp|temp.*air/.test(s)) return 'airtemp'
  if (/water.*temp|temp.*water|(^|[^a-z])temp/.test(s)) return 'watertemp'
  if (/oxygen|(^|[^a-z])do([^a-z]|$)|dissolved.o/.test(s)) return 'oxygen'
  if (/conduct/.test(s)) return 'conductivity'
  if (/ammoni/.test(s)) return 'ammonia'
  if (/phosph/.test(s)) return 'phosphate'
  if (/nitrate|nitrogen/.test(s)) return 'nitrate'
  if (/nitrite/.test(s)) return 'nitrite'
  if (/chlorophyll/.test(s)) return 'chlorophyll'
  if (/turbid|secchi|clarity/.test(s)) return 'turbidity'
  if (/chloride|salin/.test(s)) return 'chloride'
  if (/hardness/.test(s)) return 'hardness'
  if (/alkalin/.test(s)) return 'alkalinity'
  if (/tds|dissolved.solid/.test(s)) return 'tds'
  if (/\bph\b|acid/.test(s)) return 'ph'
  if (/coli|ecoli|e\.?\s?coli|bacteri/.test(s)) return 'bacteria'
  return 'other'
}

// Real, parameter-specific reasons two measurements tend to move together.
// Keyed by the two tags (order-independent). Each returns an HONEST note for
// the given direction — a genuine mechanism where science has one, or a plain
// "they share a source / this is seasonal" where it doesn't. Never invents
// causation: correlation ≠ cause, and the card already says so.
function corrReason(t1, t2, positive) {
  const key = [t1, t2].sort().join('|')
  const R = {
    'airtemp|watertemp': () => positive && ' Expected: the water tracks the weather — sun and warm air heat it, cold snaps cool it. Normal, not a problem.',
    'oxygen|watertemp': () => !positive && ' Real cause: warm water simply can’t hold as much dissolved oxygen as cold water, so oxygen drops as it warms. It’s why fish get stressed in summer.',
    'airtemp|oxygen': () => !positive && ' Same idea as water temperature: warmer conditions mean the water holds less oxygen.',
    'ammonia|conductivity': () => positive && ' Likely meaning: conductivity counts the dissolved ions in the water, and ammonia often arrives with sewage, manure or fertiliser runoff that also adds other salts — so they climb together. A joint rise can be a fingerprint of that pollution, worth checking upstream.',
    'ammonia|phosphate': () => positive && ' Worth a look: ammonia and phosphate are both plant nutrients from the same sources — fertiliser, manure, sewage. Rising together is the classic signature of nutrient pollution (the fuel for algae blooms).',
    'nitrate|phosphate': () => positive && ' Worth a look: nitrate and phosphate are the two main nutrients behind algae growth, usually from the same runoff/sewage sources — so together they flag nutrient loading.',
    'ammonia|nitrate': () => positive && ' Both are forms of nitrogen pollution from the same sources (fertiliser, sewage, manure), so they often rise together.',
    'ammonia|nitrite': () => positive && ' These are steps in the same nitrogen cycle — ammonia converts to nitrite — so they’re chemically linked.',
    'conductivity|watertemp': () => positive && ' Part physics: ions move faster in warmer water, so conductivity naturally reads a little higher when the water is warm (some meters correct for this, some don’t).',
    'conductivity|chloride': () => positive && ' Expected: chloride (road salt, etc.) is a dissolved salt, and conductivity is basically a tally of dissolved salts — more chloride, higher conductivity.',
    'conductivity|hardness': () => positive && ' Expected: hardness minerals are dissolved ions, and conductivity measures dissolved ions — so they rise together.',
    'conductivity|tds': () => positive && ' Expected: these measure almost the same thing — the amount of dissolved material in the water.',
    'conductivity|alkalinity': () => positive && ' Expected: alkalinity comes from dissolved minerals, which also carry electrical current — so conductivity tracks it.',
    'oxygen|phosphate': () => !positive && ' Possible mechanism: extra phosphate feeds algae and bacteria that consume oxygen as they grow and decay — the engine behind blooms and fish kills.',
    'ammonia|oxygen': () => !positive && ' Possible mechanism: breaking down ammonia and the organic pollution it comes with uses up oxygen, so more ammonia can mean less oxygen.',
    'turbidity|phosphate': () => positive && ' Common after rain: storm runoff washes in soil particles (cloudiness) with phosphate stuck to them — so they spike together.',
    'turbidity|watertemp': () => positive && ' Often seasonal — warmer months bring more rain-driven runoff and biological activity that cloud the water.',
    'chlorophyll|phosphate': () => positive && ' Direct link: phosphate is algae food and chlorophyll measures algae — more nutrient, more algae.',
    'chlorophyll|nitrate': () => positive && ' Direct link: nitrate is algae food and chlorophyll measures algae growth.',
  }
  const fn = R[key]
  const specific = fn ? fn() : ''
  if (specific) return specific
  // Honest fallback when there's no well-established direct mechanism.
  const nutrients = new Set(['ammonia', 'phosphate', 'nitrate', 'nitrite'])
  const temps = new Set(['airtemp', 'watertemp'])
  if ((nutrients.has(t1) && temps.has(t2)) || (nutrients.has(t2) && temps.has(t1))) {
    return ' Probably seasonal rather than one causing the other — warmer months often bring more runoff and biological activity, so temperature and nutrients can drift together across the year.'
  }
  return ' There isn’t an obvious reason one would drive the other, so this may be a shared seasonal pattern or a coincidence — a good thing to investigate, not a conclusion.'
}

// Plain-language explanation a volunteer can read — no stats words up front,
// then a REAL reason tailored to these two measurements, then an honesty
// caveat when the sample is small.
function correlationText(p) {
  const A = p.a.replace(/_/g, ' '), B = p.b.replace(/_/g, ' ')
  const positive = p.r > 0
  const s = positive
    ? `When ${A} goes up, ${B} usually goes up too — and when one falls, the other falls.`
    : `When ${A} goes up, ${B} usually goes down — they pull in opposite directions.`
  const note = corrReason(corrTag(p.a), corrTag(p.b), positive)
  // Small samples are easy to fool — be upfront about it.
  const caveat = p.n < 8 ? ` (Based on only ${p.n} visits measured on the same day, so treat this as a hint, not proof.)` : ''
  return `${s}${note}${caveat}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// Auto-write a plain-English briefing from the real numbers — NO AI. This is
// the "so what?" layer: it reads the whole record and says what actually
// matters, so a community member or reviewer doesn't have to decode hundreds
// of rows themselves. Every sentence is derived from computed facts.
function computeSiteStory(observations, analysis, card, corr, health, siteName) {
  const bits = []
  const cadence = card.medianGap == null ? null : Math.round(card.medianGap)
  const spanTxt = card.spanYears >= 1 ? `${card.spanYears.toFixed(1)} years` : `${Math.round(card.spanDays)} days`
  const cadenceTxt = cadence == null ? '' : cadence <= 10 ? ' (roughly weekly)' : cadence <= 40 ? ' (roughly monthly)' : ''
  bits.push(`${siteName} has ${observations.length} sampling visits across ${spanTxt}${cadence != null ? `, about every ${cadence} days${cadenceTxt}` : ''}. ${card.qaPct}% of records are QA-reviewed, and the latest reading is ${Math.round(card.daysSinceLast)} day${Math.round(card.daysSinceLast) === 1 ? '' : 's'} old.`)

  if (health.score != null) {
    const { safe, warn, danger } = health.breakdown
    const total = safe + warn + danger
    const concerns = health.items.filter(i => i.status.tone !== 'safe').map(i => i.param.replace(/_/g, ' '))
    if (danger + warn === 0) bits.push(`All ${total} parameters that have a general reference range currently read inside it — nothing falls outside the ranges used here.`)
    else bits.push(`${safe} of ${total} parameters with a general reference range read inside it. Currently reading outside the ranges: ${concerns.slice(0, 3).join(', ')}${concerns.length > 3 ? ` and ${concerns.length - 3} more` : ''}.`)
  }

  const moving = analysis.trends.filter(t => t.count >= 4 && t.trend !== 'stable')
  if (moving.length) {
    const top = moving.slice().sort((a, b) => Math.abs(b.max - b.min) - Math.abs(a.max - a.min))[0]
    bits.push(`${top.param.replace(/_/g, ' ')} is ${top.trend} over the record (ranging ${top.min}–${top.max} ${top.unit.replace(/_/g, '/')}).`)
  }
  if (corr.length) {
    const c = corr[0]
    bits.push(`The two measurements most closely linked here are ${c.a.replace(/_/g, ' ')} and ${c.b.replace(/_/g, ' ')} — they ${c.r > 0 ? 'rise and fall together' : 'move in opposite directions'}.`)
  }
  if (observations.length < 12 || card.spanYears < 0.5) bits.push(`This is still a short record, so read trends as early signals, not firm conclusions.`)
  return bits
}

// Monthly averages per parameter — the raw material for a seasonality heatmap.
// WR plots a flat scatter; showing the month-by-month pattern is genuinely new.
function computeSeasonality(trends) {
  const out = []
  for (const t of trends) {
    if (t.count < 6) continue
    const byMonth = {}
    for (const p of t.points) {
      const m = new Date(p.date).getMonth()
      if (!byMonth[m]) byMonth[m] = { sum: 0, count: 0 }
      byMonth[m].sum += p.value; byMonth[m].count++
    }
    const months = Object.keys(byMonth).map(Number).sort((a, b) => a - b)
    if (months.length < 3) continue
    const avgs = {}; let mn = Infinity, mx = -Infinity, peakM = months[0], lowM = months[0]
    for (const m of months) {
      const a = byMonth[m].sum / byMonth[m].count; avgs[m] = a
      if (a > mx) { mx = a; peakM = m }
      if (a < mn) { mn = a; lowM = m }
    }
    out.push({ param: t.param, unit: t.unit, avgs, mn, mx, peakM, lowM })
  }
  return out.slice(0, 7)
}

// A plain sentence describing a parameter's yearly shape — so the coloured
// grid isn't the only thing a reader has to interpret.
function seasonalSentence(s) {
  const u = (s.unit || '').replace(/_/g, '/')
  const rel = s.mx === 0 ? 0 : (s.mx - s.mn) / (Math.abs(s.mx) || 1)
  if (rel < 0.15) return `Stays fairly steady all year (around ${+((s.mn + s.mx) / 2).toFixed(1)} ${u}).`
  return `Highest in ${MONTHS[s.peakM]} (~${+s.mx.toFixed(1)} ${u}), lowest in ${MONTHS[s.lowM]} (~${+s.mn.toFixed(1)} ${u}).`
}

// Clean cool→warm heat colour via HSL hue rotation (blue → red). Going through
// hue space avoids the muddy grey-brown you get when you blend teal→red in RGB.
// Low = calm blue, high = warm red; readable dark text sits on top.
function heatColor(norm) {
  const hue = 212 - norm * 204      // 212 (blue) → 8 (red)
  const light = 78 - norm * 20      // lighter at low, deeper at high
  return `hsl(${hue}, 72%, ${light}%)`
}

// ── Analyses unique to this tab (not on Water Rangers or DataStream) — every
// number below is computed from THIS site's real readings. No AI, no invented
// values. ───────────────────────────────────────────────────────────────────
const capWord = s => String(s).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
const roundVal = v => (v == null || !isFinite(v)) ? '—' : +Number(v).toFixed(Math.abs(v) >= 100 ? 0 : 2)


// 1) Health trajectory — is the water getting better, worse, or holding steady?
// For each test with a guideline range we split its readings in half by time
// and compare the share that sat INSIDE the range early vs recently.
function computeTrajectory(trends) {
  const items = []
  for (const t of trends) {
    const who = lookupWHO(t.param)
    if (!who) continue
    const s = cleanSeries(t.points)
    if (s.length < 6) continue
    const mid = Math.floor(s.length / 2)
    const insidePct = arr => Math.round(arr.filter(p => statusOfValue(p.v, who).tone === 'safe').length / arr.length * 100)
    const early = insidePct(s.slice(0, mid)), late = insidePct(s.slice(mid))
    items.push({ param: t.param, unit: who.unit || t.unit || '', early, late, delta: late - early })
  }
  if (!items.length) return null
  const avgDelta = Math.round(items.reduce((a, x) => a + x.delta, 0) / items.length)
  const dir = avgDelta >= 8 ? 'improving' : avgDelta <= -8 ? 'declining' : 'steady'
  return { dir, avgDelta, items: items.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)) }
}

// 2) What changed since the previous reading — per-test diff of the newest
// reading vs the one before it, flagging any guideline edge it crossed.
function computeLatestChanges(trends) {
  const out = []
  for (const t of trends) {
    const s = cleanSeries(t.points)
    if (s.length < 2) continue
    const prev = s[s.length - 2], cur = s[s.length - 1]
    const who = lookupWHO(t.param)
    const diff = cur.v - prev.v
    const rel = prev.v !== 0 ? Math.abs(diff / prev.v) : (diff !== 0 ? 1 : 0)
    let crossed = null
    if (who) {
      const p = statusOfValue(prev.v, who).tone, c = statusOfValue(cur.v, who).tone
      if (p === 'safe' && c !== 'safe') crossed = 'out'
      else if (p !== 'safe' && c === 'safe') crossed = 'in'
    }
    out.push({ param: t.param, unit: who?.unit || t.unit || '', from: prev.v, to: cur.v, diff, rel, when: cur.t, crossed })
  }
  return out.filter(x => x.rel > 0.001).sort((a, b) => b.rel - a.rel).slice(0, 6)
}

// 3) "What to investigate" — conservative, fact-tied leads. Every item points
// at a real computed observation and is phrased as a lead, never a verdict.
function computeSignals(trends, health, corr, trajectory) {
  const sig = []
  for (const it of (health?.items || [])) {
    if (it.status.tone === 'danger') sig.push({ tone: '#ef4444', text: `${capWord(it.param)} is reading well outside its general reference range right now (${roundVal(it.latest)} ${it.unit}, range ${it.who.min}–${it.who.max}). Confirm it against the original Water Rangers record and note recent weather or upstream activity.` })
    else if (it.status.tone === 'warn') sig.push({ tone: '#f59e0b', text: `${capWord(it.param)} is sitting right at the edge of its reference range (${roundVal(it.latest)} ${it.unit}). Worth watching on the next visit.` })
  }
  const isNut = x => ['ammonia', 'phosph', 'nitrate', 'nitrite'].some(n => x.toLowerCase().includes(n))
  for (const p of (corr || [])) {
    if (p.r >= 0.6 && isNut(p.a) && isNut(p.b)) {
      sig.push({ tone: '#14b8a6', text: `${capWord(p.a)} and ${capWord(p.b)} rise and fall together here (r=${p.r}) — a classic nutrient-pollution signature. Worth checking upstream for fertiliser, manure or sewage sources.` })
      break
    }
  }
  if (trajectory && trajectory.dir === 'declining') {
    sig.push({ tone: '#f97316', text: `Fewer readings are landing inside reference ranges lately than earlier in the record (down about ${Math.abs(trajectory.avgDelta)} points). Worth a closer look at the recent visits.` })
  }
  return sig.slice(0, 4)
}

function InsightsTab({ observations, analysis, siteName }) {
  const card = useMemo(() => computeReportCard(observations, analysis), [observations, analysis])
  const corr = useMemo(() => computeCorrelations(analysis.trends), [analysis.trends])
  const health = useMemo(() => computeHealthScore(analysis.trends), [analysis.trends])
  const seasons = useMemo(() => computeSeasonality(analysis.trends), [analysis.trends])
  const trajectory = useMemo(() => computeTrajectory(analysis.trends), [analysis.trends])
  const changes = useMemo(() => computeLatestChanges(analysis.trends), [analysis.trends])
  const signals = useMemo(() => computeSignals(analysis.trends, health, corr, trajectory), [analysis.trends, health, corr, trajectory])
  const story = useMemo(() => card ? computeSiteStory(observations, analysis, card, corr, health, siteName) : [], [observations, analysis, card, corr, health, siteName])
  const gradeColor = (g) => ({ A: '#10b981', B: '#22c55e', C: '#f59e0b', D: '#f97316', F: '#ef4444' }[g] || '#6366f1')
  const barColor = (s) => s >= 80 ? '#10b981' : s >= 55 ? '#f59e0b' : '#ef4444'

  if (!card) return <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12 }}>Not enough dated observations at {siteName} to build insights yet.</div>

  const hs = health.score
  const hTone = hs == null ? '#6366f1' : hs >= 85 ? '#10b981' : hs >= 60 ? '#f59e0b' : '#ef4444'
  const hVerdict = hs == null ? 'No reference range' : hs >= 85 ? 'Within reference ranges' : hs >= 60 ? 'Worth watching' : 'Worth a closer look'
  const monthsPresent = [...new Set(seasons.flatMap(s => Object.keys(s.avgs).map(Number)))].sort((a, b) => a - b)

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {/* plain intro for first-time / non-scientist readers */}
      <div style={{ fontSize: 11.5, color: 'var(--text)', background: 'rgba(20,184,166,.06)', border: '1px solid rgba(20,184,166,.18)', borderRadius: 8, padding: '9px 12px', lineHeight: 1.55 }}>
        <strong>New here?</strong> This page reads all of a site's water tests and explains, in plain words, <em>how much you can trust the data</em> and <em>what stands out</em> — so you don't have to make sense of hundreds of numbers yourself. Start with the <strong>Site Story</strong> below; everything under it is the detail behind it.
      </div>

      {/* ── SITE STORY — auto-written plain-English briefing (the hero) ── */}
      <div style={{ borderRadius: 14, padding: 1, background: `linear-gradient(135deg, ${hTone}66, ${hTone}22 45%, transparent)` }}>
        <div style={{ background: 'var(--card-bg)', borderRadius: 13, padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: `${hTone}1e`, display: 'grid', placeItems: 'center' }}>
                <HeartPulse size={18} color={hTone} />
              </div>
              <div>
                <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)', lineHeight: 1.1 }}>Site Story</div>
                <div style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>auto-written from the data · no AI</div>
              </div>
            </div>
            {hs != null && (
              <div title={`How this number works: for each test that has a general reference range, we take the SITE'S LATEST reading and score it — inside the range = 100, borderline = 60, well outside = 15 — then average them. Here: ${health.breakdown.safe} inside, ${health.breakdown.warn} borderline, ${health.breakdown.danger} outside → ${hs}/100. It rates the latest readings against general guidelines, not an official safety rating.`}
                style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 7, background: `${hTone}14`, border: `1px solid ${hTone}40`, borderRadius: 20, padding: '4px 12px', cursor: 'help' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: hTone, boxShadow: `0 0 8px ${hTone}` }} />
                <span style={{ fontSize: 12, fontWeight: 800, color: hTone }}>{hVerdict}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>· {hs}/100 vs reference ranges · {health.breakdown.safe}✓ {health.breakdown.warn}◐ {health.breakdown.danger}✕</span>
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gap: 7 }}>
            {story.map((s, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5, lineHeight: 1.5, color: 'var(--text)' }}>
                <span style={{ flexShrink: 0, marginTop: 6, width: 5, height: 5, borderRadius: '50%', background: hTone }} />
                <span>{s}</span>
              </div>
            ))}
          </div>
          {hs != null && (
            <div style={{ marginTop: 10, fontSize: 10, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px', lineHeight: 1.5 }}>
              <strong>How the {hs}/100 is worked out:</strong> for every test that has a general reference range, we take this site's <strong>latest</strong> reading and give it a mark — <span style={{ color: '#10b981', fontWeight: 700 }}>inside the range = 100</span>, <span style={{ color: '#f59e0b', fontWeight: 700 }}>borderline = 60</span>, <span style={{ color: '#ef4444', fontWeight: 700 }}>well outside = 15</span> — then average them. Right now: <strong>{health.breakdown.safe}</strong> inside ✓, <strong>{health.breakdown.warn}</strong> borderline ◐, <strong>{health.breakdown.danger}</strong> outside ✕. Tests with no reference range here aren't scored.
            </div>
          )}
          <div style={{ marginTop: 8, fontSize: 9.5, color: 'var(--text-muted)', fontStyle: 'italic' }}>
            Every sentence is computed from this site's real Water Rangers observations — nothing invented. “Health” compares readings to <strong>general reference ranges</strong>, not an official safety rating — see the note at the bottom.
          </div>
        </div>
      </div>

      {/* ── WHAT TO INVESTIGATE — fact-tied leads (unique to this tab) ── */}
      {signals.length > 0 && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <ShieldAlert size={16} color="#f59e0b" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>What to look into next</h3>
            <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>leads from the data · not on Water Rangers</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
            Starting points a volunteer or researcher could act on — each one is tied to a real number on this page. These are <em>leads to check</em>, not conclusions.
          </div>
          <div style={{ display: 'grid', gap: 7 }}>
            {signals.map((s, i) => (
              <div key={i} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', background: 'var(--bg)', border: '1px solid var(--border)', borderLeft: `3px solid ${s.tone}`, borderRadius: 8, padding: '9px 11px' }}>
                <Sparkles size={14} color={s.tone} style={{ flexShrink: 0, marginTop: 1 }} />
                <span style={{ fontSize: 12, color: 'var(--text)', lineHeight: 1.45 }}>{s.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── WHAT CHANGED SINCE THE PREVIOUS READING (unique to this tab) ── */}
      {changes.length > 0 && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Clock size={16} color="#6366f1" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>What changed since the previous reading</h3>
            <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>latest vs the one before · not on Water Rangers</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
            How each test moved between its two most recent readings — biggest movers first. A tag appears if a reading crossed into or out of its reference range.
            {' '}Only tests measured on <em>both</em> of the last two visits can be compared, which is why some sites show more rows than others.
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            {changes.map((c, i) => {
              const up = c.diff > 0
              const Arrow = up ? ArrowUpRight : ArrowDownRight
              const aColor = c.crossed === 'out' ? '#ef4444' : c.crossed === 'in' ? '#10b981' : 'var(--text-muted)'
              const pct = Math.round(c.rel * 100)
              const pe = getPlainEnglish(c.param)
              const uname = (c.unit || '').replace(/_/g, '/')
              const up_ = unitPlain(uname, c.param)
              // Size of move, in words. Purely descriptive — it does NOT judge
              // whether the value itself is good or bad.
              const size = c.rel >= 0.5 ? 'a big jump' : c.rel >= 0.15 ? 'a clear move' : 'barely changed'
              const sizeColor = c.rel >= 0.5 ? '#f59e0b' : c.rel >= 0.15 ? '#6366f1' : '#64748b'
              return (
                <div key={i} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 11px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', textTransform: 'capitalize', minWidth: 120 }}>{c.param.replace(/_/g, ' ')}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{roundVal(c.from)}</span>
                    <Arrow size={14} color={aColor} />
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)' }}>{roundVal(c.to)} <span title={up_ || undefined} style={{ fontWeight: 400, fontSize: 10.5, color: 'var(--text-muted)', cursor: up_ ? 'help' : 'default', borderBottom: up_ ? '1px dotted var(--text-muted)' : 'none' }}>{uname}</span></span>
                    <span style={{ fontSize: 10.5, color: aColor, fontWeight: 600 }}>{up ? '+' : ''}{roundVal(c.diff)} ({up ? '+' : '−'}{pct}%)</span>
                    <span style={{ fontSize: 9.5, fontWeight: 800, color: sizeColor, background: `${sizeColor}14`, padding: '2px 8px', borderRadius: 20 }}>{size}</span>
                    {c.crossed === 'out' && <span style={{ marginLeft: 'auto', fontSize: 9.5, fontWeight: 800, color: '#ef4444', background: '#ef444414', padding: '2px 8px', borderRadius: 20 }}>left reference range</span>}
                    {c.crossed === 'in' && <span style={{ marginLeft: 'auto', fontSize: 9.5, fontWeight: 800, color: '#10b981', background: '#10b98114', padding: '2px 8px', borderRadius: 20 }}>back in range</span>}
                  </div>
                  {/* Plain-English: what this test is, and what its unit means. */}
                  {(pe?.plain || up_) && (
                    <div style={{ marginTop: 5, fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {pe?.plain && <span>{pe.plain} </span>}
                      {up_ && <span><strong style={{ color: 'var(--text)' }}>{uname}</strong> = {up_}</span>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── HEALTH TRAJECTORY — better / worse over time (unique to this tab) ──
          When we can't compute it we SAY SO and explain what's missing, rather
          than silently hiding the section and leaving the reader wondering. */}
      {!trajectory && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <TrendingUp size={16} color="#64748b" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Is it getting better or worse?</h3>
            <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>early vs recent readings · not on Water Rangers</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.55 }}>
            <strong>Not enough data at this site yet to say.</strong> To judge direction honestly we need a test that (a) has a general reference range to measure against, and (b) has at least <strong>6 readings</strong> so we can compare the earlier half against the recent half. This site doesn’t have that yet, so we’d rather tell you than guess.
            <div style={{ marginTop: 6, color: 'var(--text-muted)' }}>It fills in on its own as more visits are logged — nothing to fix.</div>
          </div>
        </div>
      )}
      {trajectory && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <TrendingUp size={16} color="#14b8a6" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Is it getting better or worse?</h3>
            <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>early vs recent readings · not on Water Rangers</span>
          </div>
          {(() => {
            const dirC = trajectory.dir === 'improving' ? '#10b981' : trajectory.dir === 'declining' ? '#ef4444' : '#64748b'
            const dirWord = trajectory.dir === 'improving' ? 'Improving' : trajectory.dir === 'declining' ? 'Declining' : 'Holding steady'
            return (
              <>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
                  We split each test's readings in half by time and compare how often they sat <strong>inside</strong> the range early vs recently. Overall this site is{' '}
                  <span style={{ color: dirC, fontWeight: 800 }}>{dirWord.toLowerCase()}</span>
                  {trajectory.dir !== 'steady' && <> ({trajectory.avgDelta > 0 ? '+' : ''}{trajectory.avgDelta} points)</>}.
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {trajectory.items.map((it, i) => {
                    const c = it.delta >= 8 ? '#10b981' : it.delta <= -8 ? '#ef4444' : '#64748b'
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 11px' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', textTransform: 'capitalize', minWidth: 120 }}>{it.param.replace(/_/g, ' ')}</span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{it.early}% inside</span>
                        <ArrowUpRight size={13} color={c} style={{ transform: it.delta < 0 ? 'rotate(90deg)' : 'none' }} />
                        <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)' }}>{it.late}% inside</span>
                        <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: c }}>{it.delta > 0 ? '+' : ''}{it.delta} pts</span>
                      </div>
                    )
                  })}
                </div>
                <div style={{ marginTop: 8, fontSize: 9.5, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  “Inside” = the share of that test's readings that fell within its general reference range. Needs at least 6 readings per test; short records read as early signals, not proof.
                </div>
              </>
            )
          })()}
        </div>
      )}

      {/* ── MONITORING REPORT CARD ── */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Gauge size={16} color="#a78bfa" />
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Monitoring Report Card</h3>
          <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>research-readiness · not on Water Rangers</span>
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
          Like a report card for the <em>monitoring</em> (not the water itself): a quick A–F on how complete and trustworthy this site's record is. Each bar is one thing that makes data reliable — greener &amp; fuller is better.
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          {/* grade badge */}
          <div style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, minWidth: 96 }}>
            <div style={{ width: 76, height: 76, borderRadius: '50%', display: 'grid', placeItems: 'center', background: `conic-gradient(${gradeColor(card.grade)} ${card.score * 3.6}deg, var(--border) 0deg)` }}>
              <div style={{ width: 62, height: 62, borderRadius: '50%', background: 'var(--card-bg)', display: 'grid', placeItems: 'center' }}>
                <div style={{ fontSize: 26, fontWeight: 900, color: gradeColor(card.grade), lineHeight: 1 }}>{card.grade}</div>
              </div>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}><strong style={{ color: 'var(--text)' }}>{card.score}</strong>/100</div>
          </div>
          {/* factor bars */}
          <div style={{ flex: 1, minWidth: 240, display: 'grid', gap: 6 }}>
            {card.factors.map(f => (
              <div key={f.key} title={`Ideal: ${f.ideal}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, marginBottom: 2 }}>
                  <span style={{ color: 'var(--text)', fontWeight: 600 }}>{f.key}</span>
                  <span style={{ color: 'var(--text-muted)' }}>{f.detail}</span>
                </div>
                <div style={{ height: 6, borderRadius: 6, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: `${f.score}%`, height: '100%', background: barColor(f.score), borderRadius: 6 }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--text)', lineHeight: 1.5, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 11px' }}>
          <strong>Verdict:</strong> {card.verdict}
        </div>
        {/* key facts row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6, marginTop: 10 }}>
          {[
            { icon: Calendar, label: 'Span', value: card.spanYears >= 1 ? `${card.spanYears.toFixed(1)} yrs` : `${Math.round(card.spanDays)} d` },
            { icon: Clock, label: 'Last reading', value: `${Math.round(card.daysSinceLast)} d ago` },
            { icon: Waypoints, label: 'Typical cadence', value: card.medianGap == null ? 'n/a' : `~${Math.round(card.medianGap)} d` },
            { icon: AlertTriangle, label: 'Longest gap', value: card.longestGap == null ? 'n/a' : `${Math.round(card.longestGap)} d` },
            { icon: ShieldAlert, label: 'QA reviewed', value: `${card.qaPct}%` },
            { icon: BarChart2, label: 'Parameters', value: card.paramCount },
          ].map(s => (
            <div key={s.label} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 9px' }}>
              <div style={{ fontSize: 8.5, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em', display: 'flex', alignItems: 'center', gap: 3 }}><s.icon size={10} /> {s.label}</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 1 }}>{s.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── SEASONALITY HEATMAP ── */}
      {seasons.length > 0 && monthsPresent.length >= 3 && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Calendar size={16} color="#f59e0b" />
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Seasonal pattern</h3>
            <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>month-by-month averages · not on Water Rangers</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, lineHeight: 1.5 }}>
            The typical value of each test in each month, so you can see when it peaks across the year (e.g. water warmest in summer).
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5, fontStyle: 'italic' }}>
            ⚠️ Colour just shows each test's own <span style={{ color: '#c2410c', fontWeight: 700 }}>high</span> (warm) vs <span style={{ color: '#1d6fa5', fontWeight: 700 }}>low</span> (cool) months — <strong>not</strong> safe vs unsafe. A red box only means "highest month for this test." A <span style={{ fontWeight: 700 }}>dashed “–” box</span> means this test simply wasn't logged in that month at this site (not a zero — just no visit).
          </div>
          <div style={{ display: 'grid', gap: 9 }}>
            {seasons.map(s => (
              <div key={s.param} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 5 }}>
                  <span style={{ color: 'var(--text)', fontSize: 12.5, fontWeight: 700, textTransform: 'capitalize' }}>{s.param.replace(/_/g, ' ')}</span>
                  <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{seasonalSentence(s)}</span>
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {monthsPresent.map(m => {
                    const a = s.avgs[m]
                    if (a == null) return (
                      <div key={m} title={`${MONTHS[m]}: no ${s.param.replace(/_/g, ' ')} reading logged this month at this site`} style={{ minWidth: 46, textAlign: 'center', border: '1px dashed var(--border)', borderRadius: 7, padding: '4px 6px', opacity: .5, cursor: 'help' }}>
                        <div style={{ fontSize: 8.5, color: 'var(--text-muted)' }}>{MONTHS[m]}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>–</div>
                      </div>
                    )
                    const norm = s.mx === s.mn ? 0.5 : (a - s.mn) / (s.mx - s.mn)
                    const isPeak = m === s.peakM, isLow = m === s.lowM
                    return (
                      <div key={m} title={`${MONTHS[m]}: ${(+a.toFixed(2))} ${s.unit.replace(/_/g, '/')}`} style={{ minWidth: 46, textAlign: 'center', background: heatColor(norm), borderRadius: 7, padding: '4px 6px', boxShadow: (isPeak || isLow) ? `0 0 0 2px ${isPeak ? '#c2410c' : '#1d6fa5'}` : 'none' }}>
                        <div style={{ fontSize: 8.5, color: '#0f2233', opacity: .75, fontWeight: 600 }}>{MONTHS[m]}</div>
                        <div style={{ fontSize: 12.5, color: '#0f2233', fontWeight: 800 }}>{+a.toFixed(a >= 100 ? 0 : 1)}</div>
                      </div>
                    )
                  })}
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', alignSelf: 'center', marginLeft: 2 }}>{(s.unit || '').replace(/_/g, '/')}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── PARAMETER CORRELATIONS ── */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Link2 size={16} color="#14b8a6" />
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>How the measurements move together</h3>
          <span style={{ fontSize: 9.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>parameter correlations · not on Water Rangers</span>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
          Which measurements tend to change <strong>together</strong>? That's a clue that one might affect the other — a great starting point for a question or a science-fair project. <em>A link is not proof one causes the other</em> — but it's where real investigation begins.
          <span style={{ display: 'block', marginTop: 4 }}>Only pairs measured on the <strong>same day</strong>, across at least 4 visits, can be compared — so a site that runs many tests each visit shows more links than one that runs a couple.</span>
          {corr.coverage && (
            <span style={{ display: 'block', marginTop: 6, fontSize: 10.5, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 7, padding: '6px 9px' }}>
              <strong>Coverage at this site:</strong> {corr.coverage.considered} possible test pair{corr.coverage.considered === 1 ? '' : 's'} · <strong>{corr.coverage.enoughOverlap}</strong> had enough same-day visits to compare · <strong>{corr.coverage.strong}</strong> showed a link worth reporting{corr.coverage.shown < corr.coverage.strong ? ` · showing the ${corr.coverage.shown} strongest` : ''}.
            </span>
          )}
          <span style={{ display: 'block', marginTop: 4, fontSize: 10 }}>(The small <span style={{ fontFamily: 'monospace' }}>r</span> number is the science score for how tight the link is: <span style={{ fontFamily: 'monospace' }}>+1</span> = move up together perfectly, <span style={{ fontFamily: 'monospace' }}>−1</span> = perfect opposites, <span style={{ fontFamily: 'monospace' }}>0</span> = no link.)</span>
        </div>
        {corr.length === 0 ? (
          <div style={{ fontSize: 11.5, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.55 }}>
            <strong>No links to show at this site yet.</strong> To compare two measurements we need them recorded on the <em>same day</em>, on at least <strong>4 separate visits</strong>. Sites that test many things every visit produce lots of links; sites that test one or two things, or rotate which tests they run, produce few or none.
            <div style={{ marginTop: 6, color: 'var(--text-muted)' }}>That’s why this list is longer on some sites than others — it reflects how the site is actually sampled, not a problem with the site.</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 7 }}>
            {corr.map((p, i) => {
              const c = p.r > 0 ? '#ef4444' : '#3b82f6'
              const pct = Math.round(Math.abs(p.r) * 100)
              return (
                <div key={i} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 9, padding: '9px 11px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 5 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', textTransform: 'capitalize' }}>{p.a.replace(/_/g, ' ')}</span>
                    <span style={{ fontSize: 12, color: c }}>{p.r > 0 ? '↑↑' : '↑↓'}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', textTransform: 'capitalize' }}>{p.b.replace(/_/g, ' ')}</span>
                    <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: c, background: `${c}14`, padding: '2px 8px', borderRadius: 20 }}>{strengthWord(p.r)}</span>
                      <span style={{ fontFamily: 'monospace', fontSize: 9.5, color: 'var(--text-muted)' }} title="r = correlation score · n = shared visits">r={p.r > 0 ? '+' : ''}{p.r} · n={p.n}</span>
                    </span>
                  </div>
                  {/* strength bar, centered at 0 */}
                  <div style={{ position: 'relative', height: 5, background: 'var(--border)', borderRadius: 5, marginBottom: 5 }}>
                    <div style={{ position: 'absolute', left: '50%', top: -1, bottom: -1, width: 1, background: 'var(--text-muted)', opacity: .4 }} />
                    <div style={{ position: 'absolute', top: 0, bottom: 0, borderRadius: 5, background: c, [p.r > 0 ? 'left' : 'right']: '50%', width: `${pct / 2}%` }} />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text)', lineHeight: 1.45 }}>{correlationText(p)}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Accuracy + liability note — protects us and is honest about what this is. */}
      <div style={{ fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.55, background: 'var(--bg)', border: '1px dashed var(--border)', borderRadius: 8, padding: '10px 12px' }}>
        <strong style={{ color: 'var(--text)' }}>About this analysis.</strong> The measurements are collected by community volunteers and published by <a href="https://data.waterrangers.com" target="_blank" rel="noreferrer" style={{ color: '#14b8a6' }}>Water Rangers</a>; we show them <em>as recorded</em> and never alter a value. <strong style={{ color: 'var(--text)' }}>Everything else on this page — the scores, the Site Story, trends, links and “what to investigate” — is SOURCE Water’s own automated analysis.</strong> It is not produced, reviewed or endorsed by Water Rangers, and should not be attributed to them. These are educational aids to help you explore the data, not laboratory results or official water-safety determinations. The “reference range” bands are general reference values, not Water Rangers’ own QA bands, and can differ from the rules that apply to a specific water body or jurisdiction. Always confirm against the original Water Rangers record and your local authority before making any health, drinking-water, or regulatory decision.
      </div>
    </div>
  )
}

export default function WRAILab() {
  const [locations, setLocations] = useState([])
  const [locsLoading, setLocsLoading] = useState(true)
  const [locSearch, setLocSearch] = useState('')
  const [selectedSite, setSelectedSite] = useState(null)
  const [observations, setObservations] = useState([])
  const [obsLoading, setObsLoading] = useState(false)
  const [tab, setTab] = useState('anomalies')
  const [error, setError] = useState(null)

  // Load locations. "?site=<id>" (e.g. from an Ask Water answer) opens that
  // site straight on the AI tab.
  useEffect(() => {
    getAllLocations().then(l => {
      setLocations(l); setLocsLoading(false)
      const want = new URLSearchParams(window.location.search).get('site')
      const hit = want && l.find(x => x.id === want)
      if (hit) { setSelectedSite(hit); setTab('ai') }
    }).catch(() => setLocsLoading(false))
  }, [])

  // When site selected, load ALL its observations
  useEffect(() => {
    if (!selectedSite) { setObservations([]); return }
    setObsLoading(true); setError(null)
    ;(async () => {
      const all = []
      for (let page = 1; page <= 20; page++) {
        try {
          const result = await getLocationObservations(selectedSite.id, { page, perPage: 100 })
          const items = Array.isArray(result) ? result : result.observations || result.data || []
          if (items.length === 0) break
          all.push(...items)
          if (items.length < 100) break
        } catch { break }
      }
      setObservations(all)
    })().catch(e => setError(e.message)).finally(() => setObsLoading(false))
  }, [selectedSite])

  const analysis = useMemo(() => analyze(observations), [observations])
  const { anomalies, trends } = analysis

  // Click any chart card → open the full ParameterDeepDive panel for that param.
  // We pass the canonical key (matchParam) so the deep-dive's CCME bands and
  // explanation lookups work; if there's no canonical match, fall back to a
  // sanitised raw key so the panel can still pull values via parameter-name match.
  const [deepDiveParam, setDeepDiveParam] = useState(null)
  const openDetail = (rawParam) => {
    const key = matchParam(rawParam) || (rawParam || '').toLowerCase().replace(/\s+/g, '_')
    setDeepDiveParam(key)
  }

  const filteredLocs = useMemo(() => {
    if (!locSearch) return locations.slice(0, 50)
    const s = locSearch.toLowerCase()
    return locations.filter(l => (l.name || '').toLowerCase().includes(s) || (l.body_of_water || '').toLowerCase().includes(s) || (l.country || '').toLowerCase().includes(s)).slice(0, 50)
  }, [locations, locSearch])

  // CSV export
  const exportCSV = () => {
    if (!selectedSite || anomalies.length === 0) return
    const rows = [['Site', 'Severity', 'Parameter', 'Value', 'Unit', 'Threshold', 'Why It Matters', 'Equipment', 'Date']]
    anomalies.forEach(a => rows.push([selectedSite.name, a.severity, a.param, a.value, a.unit, a.threshold, a.explain || '', a.equipment || '', a.date || '']))
    const csv = rows.map(r => r.map(c => `"${(c || '').toString().replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${selectedSite.name}-anomaly-report.csv`; a.click()
  }

  const TABS = [
    { id: 'anomalies', label: 'Anomaly Detection', icon: AlertTriangle, color: '#ef4444', count: anomalies.length },
    { id: 'insights', label: 'Insights', icon: Gauge, color: '#a78bfa' },
    { id: 'trends', label: 'Trends', icon: TrendingUp, color: '#14b8a6', count: trends.length },
    { id: 'charts', label: 'Charts', icon: BarChart2, color: '#6366f1' },
    { id: 'ai', label: 'Research AI', icon: Brain, color: '#a78bfa' },
  ]

  return (
    <div style={{ minHeight: 'calc(100vh - 130px)' }}>
      <div style={{ marginBottom: 10 }}>
        <h1 style={{ color: 'var(--text)', fontSize: 20, fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Brain size={20} color="#a78bfa" /> AI Lab
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 2 }}>
          Pick a monitoring site → anomalies, a research-readiness report card, parameter correlations, trends, and AI-powered research — built on Water Rangers data, with analysis they don't provide.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: selectedSite ? '260px 1fr' : '1fr', gap: 12 }}>
        {/* Location picker */}
        <div>
          <div style={{ position: 'relative', marginBottom: 6 }}>
            <Search size={13} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input data-tour="ailab-search" value={locSearch} onChange={e => setLocSearch(e.target.value)} placeholder="Search sites..."
              style={{ width: '100%', padding: '7px 8px 7px 26px', borderRadius: 8, fontSize: 11, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', boxSizing: 'border-box', outline: 'none' }} />
          </div>
          {locsLoading ? (
            <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-muted)', fontSize: 11 }}><RefreshCw size={13} className="animate-spin" /> Loading sites...</div>
          ) : (
            <div style={{ maxHeight: 500, overflowY: 'auto' }}>
              {filteredLocs.map(loc => (
                <div key={loc.id} onClick={() => { setSelectedSite(loc); setTab('anomalies') }} style={{
                  padding: '7px 8px', borderRadius: 7, cursor: 'pointer', marginBottom: 2,
                  background: selectedSite?.id === loc.id ? 'rgba(99,102,241,.12)' : 'var(--card-bg)',
                  border: `1px solid ${selectedSite?.id === loc.id ? 'rgba(99,102,241,.3)' : 'var(--border)'}`,
                }}>
                  <div style={{ color: 'var(--text)', fontSize: 11, fontWeight: 600 }}>{loc.name}</div>
                  <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                    {loc.country} · {(loc.water_body_type || '').replace(/_/g, ' ')} · {(loc.tested_parameters || []).length} params
                  </div>
                </div>
              ))}
              {!locSearch && <div style={{ padding: 6, fontSize: 9, color: 'var(--text-muted)', textAlign: 'center' }}>Search {locations.length.toLocaleString()} sites</div>}
            </div>
          )}
        </div>

        {/* Analysis panel */}
        {selectedSite && (
          <div>
            {/* Site header */}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ color: 'var(--text)', fontSize: 15, fontWeight: 800, margin: 0 }}>
                  <MapPin size={14} style={{ marginRight: 4 }} />{selectedSite.name}
                </h3>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {selectedSite.body_of_water} · {(selectedSite.water_body_type || '').replace(/_/g, ' ')} · {selectedSite.country}
                </div>
                {obsLoading ? (
                  <div style={{ fontSize: 10, color: '#a78bfa', marginTop: 2 }}><RefreshCw size={10} className="animate-spin" /> Loading all observations...</div>
                ) : (
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <span><strong style={{ color: 'var(--text)' }}>{observations.length}</strong> observations (sampling visits)</span>
                    <span>·</span>
                    <span title={`Water Rangers reports this as "datapoints" — every reading on every observation, including non-numeric notes like "brown colour" or "no odour".`}>
                      <strong style={{ color: 'var(--text)' }}>{analysis.totalDatapointsRaw}</strong> total datapoints
                    </span>
                    <span>·</span>
                    <span title={`One numeric reading per parameter per sampling visit. Where a visit logged the same parameter twice (e.g. test-strip + digital meter for QA), only the first is counted so duplicate cross-checks don't skew the mean. This is the count the charts and statistics use.`}>
                      <strong style={{ color: 'var(--text)' }}>{analysis.totalReadings}</strong> chartable readings
                    </span>
                    <span>·</span>
                    <span><strong style={{ color: 'var(--text)' }}>{anomalies.length}</strong> anomalies</span>
                    <span>·</span>
                    <span><strong style={{ color: 'var(--text)' }}>{trends.length}</strong> parameters</span>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button onClick={exportCSV} style={{ display: 'flex', alignItems: 'center', gap: 3, padding: '4px 8px', background: 'rgba(20,184,166,.06)', border: '1px solid rgba(20,184,166,.12)', borderRadius: 6, color: '#14b8a6', fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>
                  <Download size={10} /> CSV
                </button>
                {selectedSite.permalink && (
                  <a href={selectedSite.permalink} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 3, padding: '4px 8px', background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.12)', borderRadius: 6, color: '#a78bfa', fontSize: 10, fontWeight: 600, textDecoration: 'none' }}>
                    <ExternalLink size={10} /> WR
                  </a>
                )}
              </div>
            </div>

            {/* Tabs */}
            <div data-tour="ailab-tabs" style={{ display: 'flex', gap: 2, marginBottom: 10, borderBottom: '1px solid var(--border)' }}>
              {TABS.map(t => (
                <button key={t.id} data-tour={`ailab-tab-${t.id}`} onClick={() => setTab(t.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px',
                  background: tab === t.id ? `${t.color}12` : 'transparent',
                  border: 'none', borderBottom: tab === t.id ? `2px solid ${t.color}` : '2px solid transparent',
                  color: tab === t.id ? t.color : 'var(--text-muted)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
                }}>
                  <t.icon size={12} /> {t.label}
                  {t.count !== undefined && <span style={{ fontSize: 9, opacity: .6 }}>({t.count})</span>}
                </button>
              ))}
            </div>

            {obsLoading ? (
              <div style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)' }}><RefreshCw size={16} className="animate-spin" style={{ margin: '0 auto 6px' }} /> Loading observations for {selectedSite.name}...</div>
            ) : observations.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 30, color: 'var(--text-muted)', fontSize: 12 }}>No observations found for this site</div>
            ) : (
              <>
                {/* ANOMALIES */}
                {tab === 'anomalies' && (
                  anomalies.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 20, color: '#10b981', fontSize: 13 }}>✅ No anomalies at {selectedSite.name} — all readings within the reference ranges</div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6 }}>
                        ▸ Click any row to expand a plain-English explanation of what it means and why it matters.
                      </div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                        <thead>
                          <tr style={{ borderBottom: '2px solid var(--border)' }}>
                            {['Severity', 'Parameter', 'Value', 'Reference range', 'Why It Matters', 'Equipment', 'Date'].map(h => (
                              <th key={h} style={{ padding: '6px', color: 'var(--text-muted)', textAlign: 'left', fontWeight: 700, fontSize: 10 }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {anomalies.map((a, i) => (<AnomalyRow key={i} a={a} />))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {/* TRENDS */}
                {tab === 'trends' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 8 }}>
                    {trends.filter(t => t.count >= 2).map((t, i) => (
                      <div key={i}
                        onClick={() => openDetail(t.param)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(t.param) } }}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open detailed analysis for ${t.param.replace(/_/g, ' ')}`}
                        style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: 10, cursor: 'pointer', transition: 'border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease' }}
                        onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'rgba(167,139,250,0.5)'; e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 4px 14px rgba(99,102,241,0.18)' }}
                        onMouseLeave={(e) => { e.currentTarget.style.borderColor = ''; e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = '' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <span style={{ color: 'var(--text)', fontSize: 12, fontWeight: 700 }}>{t.param.replace(/_/g, ' ')}</span>
                          <span style={{ padding: '2px 6px', borderRadius: 5, fontSize: 9, fontWeight: 700, background: t.trend === 'increasing' ? 'rgba(239,68,68,.08)' : t.trend === 'decreasing' ? 'rgba(59,130,246,.08)' : 'rgba(16,185,129,.08)', color: t.trend === 'increasing' ? '#ef4444' : t.trend === 'decreasing' ? '#3b82f6' : '#10b981' }}>
                            {t.trend === 'increasing' ? '📈' : t.trend === 'decreasing' ? '📉' : '➡️'} {t.trend}
                          </span>
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
                          {t.count} readings at {selectedSite.name} · {t.unit.replace(/_/g, '/')}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 3, fontSize: 10, marginBottom: 4 }}>
                          <div><div style={{ fontSize: 8, color: 'var(--text-muted)' }}>Mean</div><div style={{ color: 'var(--text)', fontWeight: 700 }}>{t.mean}</div></div>
                          <div><div style={{ fontSize: 8, color: 'var(--text-muted)' }}>Std</div><div style={{ color: 'var(--text)' }}>{t.std}</div></div>
                          <div><div style={{ fontSize: 8, color: 'var(--text-muted)' }}>Range</div><div style={{ color: 'var(--text)' }}>{t.min}–{t.max}</div></div>
                          <div><div style={{ fontSize: 8, color: 'var(--text-muted)' }}>N</div><div style={{ color: 'var(--text)' }}>{t.count}</div></div>
                        </div>
                        {t.points.length >= 2 && (
                          <ResponsiveContainer width="100%" height={60}>
                            <LineChart data={t.points.map(p => ({ x: new Date(p.date).getTime(), y: p.value }))}>
                              <Line type="monotone" dataKey="y" stroke="#6366f1" strokeWidth={1.5} dot={{ r: 2 }} />
                              <Tooltip contentStyle={{ background: '#1a1a2e', border: '1px solid rgba(255,255,255,.1)', borderRadius: 6, fontSize: 10 }}
                                formatter={v => [v, t.param.replace(/_/g, ' ')]} labelFormatter={v => new Date(v).toLocaleDateString()} />
                            </LineChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* INSIGHTS — report card + correlations (computed, no AI, WR doesn't have it) */}
                {tab === 'insights' && (
                  <InsightsTab observations={observations} analysis={analysis} siteName={selectedSite.name} />
                )}

                {/* CHARTS — community-readable: safe-range bands, anomaly dots, plain English */}
                {tab === 'charts' && (
                  <ChartsTab trends={trends} siteName={selectedSite.name}
                    observationsCount={observations.length} totalReadings={analysis.totalReadings}
                    onOpenDetail={openDetail}/>
                )}

                {/* RESEARCH AI */}
                {tab === 'ai' && <ResearchAI site={selectedSite} observations={observations} analysis={analysis} />}
              </>
            )}

            {/* Click-to-drill-down: full ParameterDeepDive panel for the selected parameter.
                Reuses the same component used by the Monitoring Map, fed by THIS site's
                already-loaded observations — no extra API calls, no duplicate data. */}
            {deepDiveParam && (
              <ParameterDeepDive
                paramKey={deepDiveParam}
                observations={observations}
                siteName={selectedSite.name}
                siteId={selectedSite.id}
                onClose={() => setDeepDiveParam(null)}
              />
            )}
          </div>
        )}

        {/* No site selected */}
        {!selectedSite && !locsLoading && (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
            <Brain size={32} style={{ margin: '0 auto 10px', opacity: .3 }} />
            <div style={{ fontSize: 14, fontWeight: 700 }}>Select a monitoring site to analyze</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>Search from {locations.length.toLocaleString()} sites — anomalies, a monitoring report card, parameter correlations, trends, charts, and AI research</div>
          </div>
        )}
      </div>
    </div>
  )
}
