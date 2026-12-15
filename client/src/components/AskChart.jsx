// ── AskChart: a real chart of Water Rangers readings inside an Ask Water answer
//
// The server sends { label, unit, series:[{ id, name, points:[[date, value]] }] }
// built from the same observations the answer was written from. Every point is
// a reading someone actually took (no smoothing or averaging). Up to 6 sites,
// one line each, colours from a palette checked for colour-blind separation on
// this dark background, a legend plus a "show values" table so colour is never
// the only way to tell the lines apart.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts'

const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23']
const INK = 'rgba(255,255,255,.88)', MUTED = 'rgba(255,255,255,.55)', GRID = 'rgba(255,255,255,.08)'
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
const fmtTick = (t) => new Date(t).toLocaleDateString(undefined, { year: '2-digit', month: 'short', timeZone: 'UTC' })

export default function AskChart({ chart }) {
  const [table, setTable] = useState(false)
  const series = (chart?.series || []).slice(0, 6)

  // One row per date; a second reading the same day for the same site gets
  // its own row at the same x, so nothing is averaged away.
  const rows = useMemo(() => {
    const byKey = new Map()
    series.forEach((s, i) => {
      const seen = {}
      for (const [d, v] of s.points) {
        const n = (seen[d] = (seen[d] || 0) + 1)
        const key = d + '#' + n
        if (!byKey.has(key)) byKey.set(key, { t: Date.parse(d + 'T00:00:00Z'), d })
        byKey.get(key)['s' + i] = v
      }
    })
    return [...byKey.values()].sort((a, b) => a.t - b.t)
  }, [chart])

  if (!series.length || !rows.length) return null
  const unit = chart.unit ? ` ${chart.unit}` : ''
  const total = series.reduce((a, s) => a + s.points.length, 0)
  const fewPoints = total <= 60

  const Tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const row = payload[0].payload
    return (
      <div style={{ background: '#141a2e', border: '1px solid rgba(255,255,255,.15)', borderRadius: 8, padding: '7px 10px', fontSize: 11.5, color: INK }}>
        <div style={{ fontWeight: 700, marginBottom: 3 }}>{fmtDate(row.t)}</div>
        {series.map((s, i) => row['s' + i] == null ? null : (
          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 2, background: COLORS[i], display: 'inline-block' }} />
            <span style={{ color: MUTED }}>{s.name}</span>
            <span style={{ marginLeft: 'auto', fontWeight: 700, paddingLeft: 8 }}>{row['s' + i]}{unit}</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div style={{ marginTop: 10, padding: '10px 10px 6px', borderRadius: 12, background: 'rgba(0,0,0,.22)', border: '1px solid rgba(255,255,255,.08)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: INK }}>{chart.label}{chart.unit ? ` (${chart.unit})` : ''}</div>
        <div style={{ fontSize: 10.5, color: MUTED }}>every reading · Water Rangers data</div>
        <button onClick={() => setTable(t => !t)} style={{ marginLeft: 'auto', fontSize: 10.5, color: '#93c5fd', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
          {table ? 'Show chart' : 'Show values'}
        </button>
      </div>

      {series.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', marginBottom: 6 }}>
          {series.map((s, i) => (
            <Link key={s.id} to={`/ai-lab?site=${encodeURIComponent(s.id)}`} title="Open in Wet Lab"
              style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: INK, textDecoration: 'none' }}>
              <span style={{ width: 12, height: 2, background: COLORS[i], borderRadius: 1 }} />{s.name} <span style={{ color: MUTED }}>({s.points.length})</span>
            </Link>
          ))}
        </div>
      )}

      {table ? (
        <div style={{ maxHeight: 220, overflow: 'auto', fontSize: 11 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              <th style={{ textAlign: 'left', padding: '3px 6px', color: MUTED, position: 'sticky', top: 0, background: '#141a2e' }}>Date</th>
              {series.map(s => <th key={s.id} style={{ textAlign: 'right', padding: '3px 6px', color: MUTED, position: 'sticky', top: 0, background: '#141a2e' }}>{s.name}</th>)}
            </tr></thead>
            <tbody>{[...rows].reverse().map((r, ri) => (
              <tr key={ri} style={{ borderTop: '1px solid rgba(255,255,255,.06)' }}>
                <td style={{ padding: '3px 6px', color: INK, whiteSpace: 'nowrap' }}>{r.d}</td>
                {series.map((s, i) => <td key={s.id} style={{ padding: '3px 6px', textAlign: 'right', color: INK }}>{r['s' + i] ?? ''}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ height: 200 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={fmtTick}
                tick={{ fill: MUTED, fontSize: 10 }} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={28} />
              <YAxis tick={{ fill: MUTED, fontSize: 10 }} axisLine={false} tickLine={false} width={44} domain={['auto', 'auto']} />
              <Tooltip content={<Tip />} cursor={{ stroke: 'rgba(255,255,255,.3)', strokeWidth: 1 }} />
              {series.map((s, i) => (
                <Line key={s.id} dataKey={'s' + i} name={s.name} stroke={COLORS[i]} strokeWidth={2} connectNulls isAnimationActive={false}
                  dot={fewPoints || s.points.length === 1 ? { r: 4, fill: COLORS[i], stroke: '#141a2e', strokeWidth: 2 } : false}
                  activeDot={{ r: 5, stroke: '#141a2e', strokeWidth: 2 }} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
