// ── Admin → Usage: who uses the app, when, for how long, and which tabs ─────
// Reads /api/activity/admin/* (see server/routes/activity.js). "Active time"
// counts only while a tab is visible and the person did something in the last
// 2 minutes, so a tab left open overnight doesn't inflate it.
import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import api from '../../utils/api'

const TAB_NAMES = {
  '/dashboard': 'Dashboard', '/quick-actions': 'Quick Actions', '/ask-water': 'Ask Water', '/monitoring': 'Site Map', '/map': 'Map',
  '/alerts': 'Alerts', '/social': 'Community', '/resources': 'Resources', '/quiz': 'Quiz Yourself', '/quiz-admin': 'Quiz Manager',
  '/games': 'Games', '/explorer': 'Dive into Data', '/ai-lab': 'Wet Lab', '/weather': 'World Environment', '/research': 'Research Hub',
  '/methods': 'Methods', '/projects': 'Projects', '/reports': 'Reports', '/analysis': 'Analysis', '/geoanalytics': 'GeoAnalytics',
  '/profile': 'Profile', '/admin': 'Admin', '/about/storyline': 'Storyline', '/about/this-platform': 'This Platform',
  '/about/collaborators': 'Collaborators', other: 'Other pages',
}
const tabName = (p) => TAB_NAMES[p] || p
const BAR = '#338ced'

function dur(sec) {
  const s = Math.round(Number(sec) || 0)
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return `${h} h ${m % 60} min`
}
const when = (d) => d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'
function ago(d) {
  if (!d) return '—'
  const diff = Date.now() - new Date(d).getTime()
  if (diff < 120000) return 'just now'
  if (diff < 3600000) return Math.floor(diff / 60000) + ' min ago'
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' h ago'
  return Math.floor(diff / 86400000) + ' d ago'
}

const card = { background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 14 }
const th = { textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '8px 12px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }
const td = { fontSize: 12.5, color: 'var(--text)', padding: '8px 12px', borderBottom: '1px solid var(--border)', verticalAlign: 'top' }

function Tile({ label, value, sub }) {
  return (
    <div style={{ ...card, padding: '14px 16px', flex: '1 1 160px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

function PersonDetail({ id }) {
  const [d, setD] = useState(null)
  useEffect(() => { api.get(`/activity/admin/user/${encodeURIComponent(id)}`).then(r => setD(r.data)).catch(() => setD({ error: true })) }, [id])
  if (!d) return <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: 8 }}>Loading…</div>
  if (d.error) return <div style={{ fontSize: 12, color: '#dc2626', padding: 8 }}>Couldn't load this person's activity.</div>
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, padding: '6px 4px 10px' }}>
      <div>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Recent sessions</div>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr><th style={th}>Started</th><th style={th}>Length</th><th style={th}>Active</th><th style={th}>Pages</th><th style={th}>Device</th></tr></thead>
          <tbody>{d.sessions.map((s, i) => {
            const span = (new Date(s.ended_at || s.last_seen_at) - new Date(s.started_at)) / 1000
            return (
              <tr key={i}>
                <td style={td}>{when(s.started_at)}{s.ended_at ? <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>signed out {when(s.ended_at)}</div> : null}</td>
                <td style={td}>{dur(span)}</td><td style={td}>{dur(s.seconds)}</td><td style={td}>{s.pages}</td>
                <td style={{ ...td, color: 'var(--text-muted)' }}>{s.device || '—'}</td>
              </tr>
            )
          })}</tbody>
        </table>
        {!d.sessions.length && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No sessions recorded yet.</div>}
      </div>
      <div>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Tabs (last 90 days)</div>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr><th style={th}>Tab</th><th style={th}>Opened</th><th style={th}>Active time</th><th style={th}>Last</th></tr></thead>
          <tbody>{d.tabs.map(t => (
            <tr key={t.path}><td style={td}>{tabName(t.path)}</td><td style={td}>{t.views}×</td><td style={td}>{dur(t.seconds)}</td><td style={{ ...td, color: 'var(--text-muted)' }}>{t.last_day}</td></tr>
          ))}</tbody>
        </table>
        {d.logins.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--text-muted)' }}>
            <b>Sign-ins/outs:</b> {d.logins.slice(0, 8).map(l => `${l.action === 'login' ? 'in' : 'out'} ${when(l.created_at)}`).join(' · ')}
          </div>
        )}
      </div>
    </div>
  )
}

export default function UsagePanel() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [err, setErr] = useState(false)
  const [open, setOpen] = useState(null)
  const load = () => { setErr(false); api.get(`/activity/admin/summary?days=${days}`).then(r => setData(r.data)).catch(() => setErr(true)) }
  useEffect(load, [days])

  if (err) return <div style={{ ...card, padding: 18, fontSize: 13, color: 'var(--text)' }}>Couldn't load usage data. <button onClick={load} style={{ color: '#6366f1', background: 'none', border: 'none', cursor: 'pointer' }}>Retry</button></div>
  if (!data) return <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading usage…</div>

  const t = data.totals || {}
  const maxTab = Math.max(1, ...data.tabs.map(x => Number(x.seconds) || 0))
  const daily = data.daily.map(d => ({ day: d.day.slice(5), users: Number(d.users), minutes: Math.round(Number(d.seconds) / 60) }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>App usage</div>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Active time counts only while a tab is open and in use. Tracking began with this update; earlier visits weren't recorded.</div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          {[7, 30, 90].map(n => (
            <button key={n} onClick={() => setDays(n)} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--border)', cursor: 'pointer', background: days === n ? '#6366f1' : 'transparent', color: days === n ? '#fff' : 'var(--text)' }}>{n} days</button>
          ))}
          <button onClick={load} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--border)', cursor: 'pointer', background: 'transparent', color: 'var(--text)' }}>Refresh</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Tile label="People active" value={Number(t.users || 0).toLocaleString()} sub={`last ${data.days} days`} />
        <Tile label="Sessions" value={Number(t.sessions || 0).toLocaleString()} />
        <Tile label="Active time" value={dur(t.seconds)} sub="all people combined" />
        <Tile label="Avg session" value={dur(t.avg_seconds)} sub="active time per session" />
      </div>

      {daily.length > 1 && (
        <div style={{ ...card, padding: '12px 12px 4px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>People active per day</div>
          <div style={{ height: 150 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} minTickGap={16} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} />
                <Tooltip formatter={(v, n, p) => [`${v} people · ${p.payload.minutes} min`, '']} labelStyle={{ fontWeight: 700 }} cursor={{ fill: 'rgba(99,102,241,.08)' }} />
                <Bar dataKey="users" fill={BAR} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div style={{ ...card, overflow: 'hidden' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', padding: '12px 12px 4px' }}>Tabs</div>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr><th style={th}>Tab</th><th style={th}>People</th><th style={th}>Opened</th><th style={{ ...th, width: '45%' }}>Active time</th></tr></thead>
          <tbody>{data.tabs.map(x => (
            <tr key={x.path}>
              <td style={td}>{tabName(x.path)}</td><td style={td}>{x.users}</td><td style={td}>{x.views}×</td>
              <td style={td}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ height: 8, borderRadius: 4, background: BAR, width: `${Math.max(2, (Number(x.seconds) / maxTab) * 100)}%`, maxWidth: '75%' }} />
                  <span>{dur(x.seconds)}</span>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
        {!data.tabs.length && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: 12 }}>Nothing recorded in this period yet.</div>}
      </div>

      <div style={{ ...card, overflow: 'hidden' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', padding: '12px 12px 4px' }}>People <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(click a row for sessions and tabs)</span></div>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr><th style={th}>Person</th><th style={th}>Last active</th><th style={th}>Sessions</th><th style={th}>Active time</th><th style={th}>First seen</th></tr></thead>
          <tbody>{data.people.map(p => (
            [<tr key={p.user_id} onClick={() => setOpen(open === p.user_id ? null : p.user_id)} style={{ cursor: 'pointer', background: open === p.user_id ? 'rgba(99,102,241,.06)' : 'transparent' }}>
              <td style={{ ...td, fontWeight: 600 }}>{p.display_name || p.username || `User ${p.user_id}`}{p.username && p.display_name && p.display_name !== p.username ? <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> @{p.username}</span> : null}</td>
              <td style={td}>{ago(p.last_seen)}</td><td style={td}>{p.sessions}</td><td style={td}>{dur(p.seconds)}</td>
              <td style={{ ...td, color: 'var(--text-muted)' }}>{when(p.first_seen)}</td>
            </tr>,
            open === p.user_id && <tr key={p.user_id + '-d'}><td colSpan={5} style={{ ...td, background: 'rgba(99,102,241,.03)' }}><PersonDetail id={p.user_id} /></td></tr>]
          ))}</tbody>
        </table>
        {!data.people.length && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: 12 }}>No sessions in this period yet.</div>}
      </div>
    </div>
  )
}
