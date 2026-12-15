import PageAmbience from '../components/layout/PageAmbience'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import api from '../utils/api'
import { useAuth } from '../context/AuthContext'
import { useCMS } from '../context/CMSContext'
import SponsorsPanel from '../components/admin/SponsorsPanel'
import UsagePanel from '../components/admin/UsagePanel'
import MarkdownLite from '../components/MarkdownLite'
import {
  ShieldCheck, Users, AlertTriangle, Activity, BarChart2,
  FileText, TrendingUp, TrendingDown,
  Eye, Trash2, Plus, Edit2, Search, Download,
  Globe, MessageSquare, Map, BookOpen, GraduationCap,
  RefreshCw, Lock, Unlock, FlaskConical,
  Database, ChevronDown, ChevronUp, Image as ImageIcon,
  Clock, CheckSquare, Type, Hash, ToggleLeft, AlignLeft,
  AlertCircle, ArrowUp, ArrowDown, X, Save, Send,
} from 'lucide-react'

/* ── Animated number ── */
function Num({ value, suffix = '' }) {
  const [disp, setDisp] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    const from = prev.current; const to = value || 0; prev.current = to
    if (from === to) return
    let start = null
    const step = (ts) => {
      if (!start) start = ts
      const p = Math.min((ts - start) / 700, 1)
      const ease = 1 - Math.pow(1 - p, 3)
      setDisp(Math.floor(from + (to - from) * ease))
      if (p < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }, [value])
  return <>{disp.toLocaleString()}{suffix}</>
}

/* ── Pulse dot ── */
function PulseDot({ color = '#10b981' }) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, display: 'inline-block' }}/>
      <span style={{
        position: 'absolute', width: 8, height: 8, borderRadius: '50%', background: color,
        animation: 'ping 1.5s cubic-bezier(0,0,0.2,1) infinite', opacity: 0.4,
      }}/>
    </span>
  )
}

/* ── Tab button ── */
function Tab({ active, onClick, icon: Icon, label, badge }) {
  return (
    <button onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 16px', borderRadius: 10, border: 'none', cursor: 'pointer',
        background: active ? 'rgba(99,102,241,0.15)' : 'transparent',
        color: active ? '#818cf8' : 'var(--text-muted)',
        fontWeight: active ? 700 : 500,
        fontSize: 13, transition: 'all 0.15s', position: 'relative',
        borderBottom: active ? '2px solid #6366f1' : '2px solid transparent',
      }}
      onMouseEnter={e => { if (!active) { e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; e.currentTarget.style.color = 'var(--text)' }}}
      onMouseLeave={e => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-muted)' }}}>
      {Icon && <Icon style={{ width: 15, height: 15 }}/>}
      {label}
      {badge > 0 && (
        <span style={{ background: '#ef4444', color: '#fff', fontSize: 10, fontWeight: 700, borderRadius: 20, padding: '1px 6px', marginLeft: 2 }}>{badge}</span>
      )}
    </button>
  )
}

/* ── Stat card ── */
function StatCard({ icon: Icon, label, value, change, color, sub }) {
  const up = change >= 0
  return (
    <div style={{
      background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 14,
      padding: 20, display: 'flex', flexDirection: 'column', gap: 12,
      position: 'relative', overflow: 'hidden',
    }}>
      <div style={{ position: 'absolute', top: 0, right: 0, width: 80, height: 80,
        background: `radial-gradient(circle, ${color}18 0%, transparent 70%)`, pointerEvents: 'none' }}/>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div style={{ width: 38, height: 38, borderRadius: 10, background: `${color}18`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon style={{ width: 18, height: 18, color }}/>
        </div>
        {change !== undefined && (
          <span style={{ fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 3,
            color: up ? '#10b981' : '#ef4444',
            background: up ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
            padding: '3px 8px', borderRadius: 20 }}>
            {up ? <TrendingUp style={{ width: 10, height: 10 }}/> : <TrendingDown style={{ width: 10, height: 10 }}/>}
            {up ? '+' : ''}{change}%
          </span>
        )}
      </div>
      <div>
        <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text)', lineHeight: 1 }}>
          <Num value={typeof value === 'number' ? value : 0}/>{typeof value === 'string' ? value : ''}
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>{label}</div>
        {sub && <div style={{ fontSize: 11, color: 'var(--text-light)', marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  )
}

/* ── STATS OVERVIEW ── */
function OverviewPanel() {
  const [stats, setStats] = useState({})
  useEffect(() => {
    api.get('/admin/stats').then(r => setStats(r.data || {})).catch(() => {})
  }, [])

  const cards = [
    { icon: Users,        label: 'Total Users',       value: stats.total_users,          color: '#6366f1', sub: `+${stats.new_users_today || 0} today` },
    { icon: FlaskConical, label: 'Observations',       value: stats.total_observations,   color: '#14b8a6', sub: 'Field data entries' },
    { icon: MessageSquare,label: 'Community Posts',   value: stats.total_posts,           color: '#ec4899', sub: 'Total engagement' },
    { icon: GraduationCap,label: 'Quiz Attempts',     value: stats.total_quiz_attempts,   color: '#f59e0b', sub: 'Learning completions' },
    { icon: Map,          label: 'Total Sites',        value: stats.total_sites,           color: '#10b981', sub: 'Monitored locations' },
    { icon: AlertTriangle,label: 'Active Alerts',     value: stats.active_alerts,         color: '#ef4444', sub: 'Requires attention' },
    { icon: Globe,        label: 'Total Messages',    value: stats.total_messages,         color: '#0ea5e9', sub: 'Direct messages sent' },
    { icon: BookOpen,     label: 'Resources',          value: stats.total_resources,       color: '#a855f7', sub: 'Library items' },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Live status bar */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(99,102,241,0.08), rgba(20,184,166,0.08))',
        border: '1px solid rgba(99,102,241,0.15)', borderRadius: 12, padding: '12px 20px',
        display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PulseDot color="#10b981"/>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#10b981' }}>All Systems Operational</span>
        </div>
        <div style={{ height: 16, width: 1, background: 'var(--border)' }}/>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>SOURCE Water Platform</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>NORDIK Institute</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
        {cards.map(c => <StatCard key={c.label} {...c}/>)}
      </div>

      {/* Activity chart placeholder */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Platform Activity — Last 30 Days</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>New signups &amp; observations per day — live from the database</div>
          </div>
          <button style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, background: 'var(--border)', padding: '5px 12px', borderRadius: 8, border: 'none', cursor: 'pointer' }}>
            <Download style={{ width: 12, height: 12 }}/> Export
          </button>
        </div>
        <ActivityChart/>
      </div>
    </div>
  )
}

/* ── Mini Activity Chart — REAL daily counts from the DB (no fake data) ── */
function ActivityChart() {
  const [series, setSeries] = useState(null) // null = loading
  useEffect(() => {
    api.get('/admin/activity-series?days=30')
      .then(r => setSeries(r.data?.days || []))
      .catch(() => setSeries([]))
  }, [])

  if (series === null) return <div style={{ height: 80, display: 'flex', alignItems: 'center', color: 'var(--text-muted)', fontSize: 12 }}><RefreshCw size={13} className="animate-spin" style={{ marginRight: 6 }}/> Loading real activity…</div>

  const data = series.map(d => d.users)
  const data2 = series.map(d => d.obs)
  const total = data.reduce((a, b) => a + b, 0) + data2.reduce((a, b) => a + b, 0)
  const max = Math.max(1, ...data, ...data2) // avoid divide-by-zero on a quiet 30 days
  const pts = (arr) => arr.length < 2 ? '' : arr.map((v, i) => `${(i / (arr.length - 1)) * 100},${60 - (v / max) * 55}`).join(' ')

  if (total === 0) return (
    <div style={{ height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 12, textAlign: 'center' }}>
      No new signups or observations in the last 30 days yet — this fills in as real activity happens.
    </div>
  )

  return (
    <div style={{ position: 'relative', height: 80 }}>
      <svg width="100%" height="80" style={{ overflow: 'visible' }} preserveAspectRatio="none" viewBox={`0 0 100 60`}>
        <polyline points={pts(data)} fill="none" stroke="#6366f1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        <polyline points={pts(data2)} fill="none" stroke="#14b8a6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
          <div style={{ width: 20, height: 2, background: '#6366f1', borderRadius: 1 }}/>New users / day
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
          <div style={{ width: 20, height: 2, background: '#14b8a6', borderRadius: 1 }}/>New observations / day
        </div>
      </div>
    </div>
  )
}

/* ── USERS PANEL ── */
// These must match AuthContext isQuizCreator check exactly
const ALL_ROLES = ['Community member', 'Teacher', 'Professor', 'Researcher', 'SOURCE Water team member']
const QUIZ_CREATOR_ROLES = new Set(['Teacher', 'Professor', 'Researcher', 'SOURCE Water team member'])

const ROLE_META = {
  'Community member':        { bg: 'rgba(100,116,139,0.12)', color: '#64748b',  icon: '👤' },
  'Teacher':                 { bg: 'rgba(249,115,22,0.12)',  color: '#f97316',  icon: '🏫' },
  'Professor':               { bg: 'rgba(168,85,247,0.12)', color: '#a855f7',  icon: '🎓' },
  'Researcher':              { bg: 'rgba(20,184,166,0.12)', color: '#14b8a6',  icon: '🔬' },
  'SOURCE Water team member':{ bg: 'rgba(99,102,241,0.12)', color: '#6366f1',  icon: '💧' },
}
const roleMeta = (r) => ROLE_META[r] || ROLE_META['Community member']

// What each role unlocks — shown as permission chips in the table
function PermChips({ role, is_admin }) {
  const chips = []
  if (is_admin) chips.push({ label: 'Admin Panel', color: '#ef4444' })
  if (QUIZ_CREATOR_ROLES.has(role)) chips.push({ label: 'Quiz Manager', color: '#f97316' })
  if (chips.length === 0) chips.push({ label: 'Standard access', color: '#64748b' })
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {chips.map(c => (
        <span key={c.label} style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20,
          background: `${c.color}18`, color: c.color, whiteSpace: 'nowrap' }}>
          {c.label}
        </span>
      ))}
    </div>
  )
}

function UsersPanel() {
  const [users, setUsers]       = useState([])
  const [search, setSearch]     = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [saving, setSaving]     = useState({})  // {userId: true} while saving

  useEffect(() => {
    api.get('/users').then(r => {
      const fetched = r.data.users || r.data || []
      if (fetched.length) setUsers(fetched)
    }).catch(() => {})
  }, [])

  const updateUser = async (userId, patch) => {
    setSaving(s => ({ ...s, [userId]: true }))
    try {
      await api.put(`/users/${userId}`, patch)
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, ...patch } : u))
    } catch (e) {
      alert(e.response?.data?.error || 'Failed to update user')
    }
    setSaving(s => ({ ...s, [userId]: false }))
  }

  const toggleAdmin = (u) => updateUser(u.id, { is_admin: u.is_admin ? 0 : 1 })
  const toggleActive = (u) => updateUser(u.id, { is_active: u.is_active ? 0 : 1 })

  const deleteUser = async (u) => {
    if (!confirm(`Permanently delete @${u.username}? All their data will be removed. This cannot be undone.`)) return
    const r = await api.delete(`/users/${u.id}`).catch(e => { alert(e.response?.data?.error || 'Failed'); return null })
    if (r) setUsers(prev => prev.filter(x => x.id !== u.id))
  }

  const filtered = users.filter(u => {
    const q = search.toLowerCase()
    const match = !search || u.display_name?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q)
    const roleMatch = roleFilter === 'all'
      || (roleFilter === 'admin' && u.is_admin)
      || (roleFilter === 'quiz_creator' && QUIZ_CREATOR_ROLES.has(u.role))
      || u.role === roleFilter
    return match && roleMatch
  })

  const adminCount   = users.filter(u => u.is_admin).length
  const creatorCount = users.filter(u => QUIZ_CREATOR_ROLES.has(u.role)).length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Role legend */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '12px 16px',
        background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12 }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, alignSelf: 'center', marginRight: 4 }}>ROLE ACCESS:</span>
        {[
          { label: 'Community member', desc: 'Standard — read/post/quiz', color: '#64748b' },
          { label: 'Teacher / Professor', desc: '+ Quiz Manager tab', color: '#f97316' },
          { label: 'Researcher', desc: '+ Quiz Manager tab', color: '#14b8a6' },
          { label: 'SOURCE Water team', desc: '+ Quiz Manager tab', color: '#6366f1' },
          { label: 'is_admin ✓', desc: '+ Full Admin Panel', color: '#ef4444' },
        ].map(r => (
          <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: r.color, flexShrink: 0 }}/>
            <span style={{ fontSize: 11, color: 'var(--text)' }}><strong>{r.label}</strong> — {r.desc}</span>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: 'var(--text-light)' }}/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, username, email…"
            style={{ width: '100%', background: 'var(--card-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px 8px 32px', fontSize: 13, color: 'var(--text)', outline: 'none' }}/>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { key: 'all',          label: `All (${users.length})` },
            { key: 'admin',        label: `Admins (${adminCount})` },
            { key: 'quiz_creator', label: `Quiz Creators (${creatorCount})` },
            ...ALL_ROLES.map(r => ({ key: r, label: r === 'Community member' ? 'Community' : r === 'SOURCE Water team member' ? 'SW Team' : r })),
          ].map(f => (
            <button key={f.key} onClick={() => setRoleFilter(f.key)}
              style={{
                padding: '6px 12px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                background: roleFilter === f.key ? 'rgba(99,102,241,0.15)' : 'var(--border)',
                color: roleFilter === f.key ? '#818cf8' : 'var(--text-muted)',
              }}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
        <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{filtered.length} users</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Role changes take effect on the user's next page refresh.
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.02)' }}>
                {['User', 'Email', 'Role', 'Permissions', 'Admin', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={7} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>No users match.</td></tr>
              )}
              {filtered.map(u => {
                const rm = roleMeta(u.role)
                const isSaving = saving[u.id]
                return (
                  <tr key={u.id} style={{ borderTop: '1px solid var(--border)', transition: 'background 0.12s', opacity: isSaving ? 0.6 : 1 }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.03)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>

                    {/* User */}
                    <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 34, height: 34, borderRadius: '50%', background: u.avatar_bg_color || 'linear-gradient(135deg,#6366f1,#14b8a6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
                          {u.avatar_emoji || u.display_name?.[0]?.toUpperCase() || '?'}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text)' }}>{u.display_name || u.username}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>@{u.username}</div>
                        </div>
                      </div>
                    </td>

                    {/* Email */}
                    <td style={{ padding: '10px 16px', color: 'var(--text-muted)', fontSize: 12, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email}</td>

                    {/* Role dropdown */}
                    <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                      <select
                        value={u.role || 'Community member'}
                        disabled={isSaving}
                        onChange={e => updateUser(u.id, { role: e.target.value })}
                        style={{
                          background: rm.bg, color: rm.color, border: `1.5px solid ${rm.color}40`,
                          borderRadius: 8, padding: '5px 10px', fontWeight: 700, fontSize: 12,
                          cursor: 'pointer', outline: 'none', appearance: 'none',
                          backgroundImage: `url("data:image/svg+xml,%3Csvg width='10' height='6' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0l5 6 5-6' fill='none' stroke='%23888' stroke-width='1.5'/%3E%3C/svg%3E")`,
                          backgroundRepeat: 'no-repeat', backgroundPosition: 'right 8px center', paddingRight: 24,
                        }}>
                        {ALL_ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>

                    {/* Permission chips */}
                    <td style={{ padding: '10px 16px' }}>
                      <PermChips role={u.role} is_admin={u.is_admin}/>
                    </td>

                    {/* Admin toggle */}
                    <td style={{ padding: '10px 16px', textAlign: 'center' }}>
                      <button
                        title={u.is_admin ? 'Remove admin' : 'Make admin'}
                        disabled={isSaving}
                        onClick={() => toggleAdmin(u)}
                        style={{
                          width: 40, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer', position: 'relative',
                          background: u.is_admin ? '#6366f1' : '#e2e8f0',
                          transition: 'background 0.2s',
                        }}>
                        <span style={{
                          position: 'absolute', top: 2, width: 18, height: 18, borderRadius: '50%',
                          background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                          left: u.is_admin ? 20 : 2,
                        }}/>
                      </button>
                    </td>

                    {/* Status + toggle */}
                    <td style={{ padding: '10px 16px', whiteSpace: 'nowrap' }}>
                      <button
                        onClick={() => toggleActive(u)}
                        disabled={isSaving}
                        title={u.is_active ? 'Click to suspend this user' : 'Click to reinstate this user'}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 700,
                          cursor: 'pointer', border: 'none', transition: 'all 0.15s',
                          background: u.is_active ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.1)',
                          color: u.is_active ? '#10b981' : '#ef4444',
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.background = u.is_active ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)'
                          e.currentTarget.style.color = u.is_active ? '#ef4444' : '#10b981'
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.background = u.is_active ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.1)'
                          e.currentTarget.style.color = u.is_active ? '#10b981' : '#ef4444'
                        }}>
                        {u.is_active
                          ? <><PulseDot color="#10b981"/> Active — click to suspend</>
                          : <>⛔ Suspended — click to reinstate</>}
                      </button>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '10px 16px' }}>
                      <button title="Permanently delete user" onClick={() => deleteUser(u)} disabled={isSaving}
                        style={{ padding: 6, borderRadius: 7, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.1)'; e.currentTarget.style.color = '#ef4444' }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-muted)' }}>
                        <Trash2 style={{ width: 14, height: 14 }}/>
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ── ALERTS PANEL ── */
const SEV = {
  high:   { color: '#ef4444', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.2)' },
  medium: { color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)' },
  low:    { color: '#10b981', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.2)' },
}

function AlertsAdminPanel() {
  const [alerts, setAlerts] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ title: '', message: '', severity: 'medium', type: 'advisory' })

  useEffect(() => {
    api.get('/admin/alerts').then(r => { if (r.data.alerts?.length) setAlerts(r.data.alerts) }).catch(() => {})
  }, [])

  const create = async e => {
    e.preventDefault()
    const r = await api.post('/admin/alerts', form).catch(() => null)
    const newAlert = r?.data?.alert || { ...form, id: Date.now(), is_active: true, created_at: new Date().toISOString() }
    setAlerts(prev => [newAlert, ...prev])
    setShowForm(false)
    setForm({ title: '', message: '', severity: 'medium', type: 'advisory' })
  }

  const del = async (id) => {
    await api.delete(`/admin/alerts/${id}`).catch(() => {})
    setAlerts(prev => prev.filter(a => a.id !== id))
  }

  const timeAgo = (d) => {
    const diff = Date.now() - new Date(d)
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago'
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago'
    return Math.floor(diff / 86400000) + 'd ago'
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{alerts.filter(a => a.is_active).length} active alerts across all monitored sites</div>
        <button onClick={() => setShowForm(s => !s)}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 9, background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
          <Plus style={{ width: 14, height: 14 }}/> Issue Alert
        </button>
      </div>

      {showForm && (
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 14, padding: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 14 }}>Issue New Water Quality Alert</div>
          <form onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Title</label>
                <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} required style={{ width: '100%', background: 'var(--card-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none' }}/>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Type</label>
                <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
                  style={{ width: '100%', background: 'var(--card-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none' }}>
                  {['advisory','warning','boil-water','do-not-drink','beach-closure'].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Message</label>
              <textarea rows={3} value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                style={{ width: '100%', background: 'var(--card-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none', resize: 'none' }}/>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              {['low','medium','high'].map(s => (
                <button type="button" key={s} onClick={() => setForm(f => ({ ...f, severity: s }))}
                  style={{ padding: '6px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600,
                    background: form.severity === s ? SEV[s].bg : 'var(--border)',
                    color: form.severity === s ? SEV[s].color : 'var(--text-muted)',
                    border: form.severity === s ? `1px solid ${SEV[s].border}` : '1px solid transparent',
                  }}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
              <div style={{ flex: 1 }}/>
              <button type="button" onClick={() => setShowForm(false)}
                style={{ padding: '8px 16px', borderRadius: 9, background: 'var(--border)', color: 'var(--text-muted)', border: 'none', cursor: 'pointer', fontSize: 13 }}>
                Cancel
              </button>
              <button type="submit"
                style={{ padding: '8px 20px', borderRadius: 9, background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                Issue Alert
              </button>
            </div>
          </form>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {alerts.map(a => {
          const s = SEV[a.severity] || SEV.low
          return (
            <div key={a.id} style={{ background: s.bg, border: `1px solid ${s.border}`, borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 14, alignItems: 'flex-start', position: 'relative' }}>
              <AlertTriangle style={{ width: 18, height: 18, color: s.color, flexShrink: 0, marginTop: 2 }}/>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>{a.title}</span>
                  <span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>{a.severity}</span>
                  <span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: 'var(--border)', color: 'var(--text-muted)' }}>{a.type}</span>
                  {a.is_active && <span style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: 'rgba(16,185,129,0.1)', color: '#10b981' }}><PulseDot color="#10b981"/> Active</span>}
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>{a.message}</p>
                <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-light)' }}>
                  {a.site_name && <span>📍 {a.site_name}</span>}
                  <span>{timeAgo(a.created_at)}</span>
                </div>
              </div>
              <button onClick={() => del(a.id)}
                style={{ padding: 6, borderRadius: 7, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', flexShrink: 0 }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.1)'; e.currentTarget.style.color = '#ef4444' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-muted)' }}>
                <Trash2 style={{ width: 14, height: 14 }}/>
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ── ACTIVITY LOG ── */
const LOG_ICONS = {
  upload: { icon: '↑', color: '#14b8a6' },
  admin: { icon: '⚡', color: '#ef4444' },
  quiz: { icon: '✓', color: '#f59e0b' },
  observation: { icon: '◉', color: '#6366f1' },
  post: { icon: '✉', color: '#ec4899' },
  analysis: { icon: '⊞', color: '#8b5cf6' },
  project: { icon: '⬡', color: '#0ea5e9' },
  auth: { icon: '⊕', color: '#10b981' },
  export: { icon: '↓', color: '#64748b' },
  default: { icon: '·', color: '#94a3b8' },
}

function ActivityPanel() {
  const [logs, setLogs] = useState([])

  const load = () => {
    api.get('/admin/activity-log?limit=100').then(r => {
      if (r.data.logs?.length) setLogs(r.data.logs)
    }).catch(() => {})
  }
  useEffect(load, [])

  const timeAgo = (d) => {
    const diff = Date.now() - new Date(d)
    if (diff < 60000) return 'just now'
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago'
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago'
    return Math.floor(diff / 86400000) + 'd ago'
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PulseDot color="#6366f1"/>
          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>Live Activity Stream</span>
        </div>
        <button onClick={load} style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', cursor: 'pointer' }}>
          <RefreshCw style={{ width: 12, height: 12 }}/> Refresh
        </button>
      </div>

      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
        {logs.map((log, i) => {
          const meta = LOG_ICONS[log.type] || LOG_ICONS.default
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 18px',
              borderTop: i > 0 ? '1px solid var(--border)' : 'none',
              transition: 'background 0.12s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.03)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
              {/* Timeline dot */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 4 }}>
                <div style={{ width: 26, height: 26, borderRadius: '50%', background: `${meta.color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 12, color: meta.color, fontWeight: 700 }}>
                  {meta.icon}
                </div>
                {i < logs.length - 1 && <div style={{ width: 1, flex: 1, background: 'var(--border)', marginTop: 4, minHeight: 8 }}/>}
              </div>
              <div style={{ flex: 1, minWidth: 0, paddingBottom: i < logs.length - 1 ? 8 : 0 }}>
                <div style={{ fontSize: 13, color: 'var(--text)' }}>
                  <span style={{ fontWeight: 700 }}>{log.username}</span>
                  <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>{log.action}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-light)', marginTop: 2 }}>{timeAgo(log.created_at)}</div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ── CMS / CONTENT PANEL — WordPress-style ── */

// All editable fields across every page
const CMS_SCHEMA = {
  landing: {
    label: '🏠 Landing Page',
    route: '/',
    fields: [
      { block: 'badge',  field: 'text',        label: 'Live badge text',        type: 'text',  default: 'LIVE · Community Water Intelligence' },
      { block: 'hero',   field: 'title_line1', label: 'Hero title line 1',      type: 'text',  default: 'Protect our' },
      { block: 'hero',   field: 'title_line2', label: 'Hero title line 2 (accent)', type: 'text', default: 'Watersheds' },
      { block: 'hero',   field: 'subtitle',    label: 'Hero subtitle',           type: 'textarea', default: 'Real-time water quality monitoring, AI insights, and community science for Northern Ontario.' },
      { block: 'stats',  field: 'lakes_label', label: 'Stat 1 label',           type: 'text',  default: 'Lakes' },
      { block: 'stats',  field: 'samples_label', label: 'Stat 2 label',         type: 'text',  default: 'Samples' },
      { block: 'stats',  field: 'members_label', label: 'Stat 3 label',         type: 'text',  default: 'Members' },
      { block: 'org',    field: 'name',        label: 'Organization name',       type: 'text',  default: 'NORDIK Institute · Algoma University' },
    ],
  },
  dashboard: {
    label: '📊 Dashboard',
    route: '/dashboard',
    fields: [
      { block: 'header', field: 'title',       label: 'Page title',             type: 'text',  default: 'Water Intelligence Dashboard' },
      { block: 'header', field: 'subtitle',    label: 'Page subtitle',          type: 'text',  default: 'Real-time monitoring across Northern Ontario watersheds' },
      { block: 'quickstats', field: 'title',   label: 'Quick Stats heading',    type: 'text',  default: 'Quick Stats' },
      { block: 'welcome', field: 'morning',    label: 'Morning greeting',       type: 'text',  default: 'Good morning' },
      { block: 'welcome', field: 'afternoon',  label: 'Afternoon greeting',     type: 'text',  default: 'Good afternoon' },
      { block: 'welcome', field: 'evening',    label: 'Evening greeting',       type: 'text',  default: 'Good evening' },
    ],
  },
  social: {
    label: '💬 Social Feed',
    route: '/social',
    fields: [
      { block: 'header', field: 'title',       label: 'Page title',             type: 'text',  default: 'Community Feed' },
      { block: 'header', field: 'subtitle',    label: 'Page subtitle',          type: 'text',  default: 'Connect with water researchers & community members' },
      { block: 'composer', field: 'placeholder', label: 'Post box placeholder', type: 'text', default: "What's happening with water today? 💧" },
      { block: 'empty',  field: 'title',       label: 'Empty feed title',       type: 'text',  default: 'Nothing here yet' },
      { block: 'empty',  field: 'subtitle',    label: 'Empty feed subtitle',    type: 'text',  default: 'Be the first to share something!' },
    ],
  },
  research: {
    label: '🔬 Research Hub',
    route: '/research',
    fields: [
      { block: 'header', field: 'title',       label: 'Hub title',              type: 'text',  default: 'Water Research Hub' },
      { block: 'header', field: 'subtitle',    label: 'Hub tagline',            type: 'text',  default: 'AI field note scanner · ECCC live data · Free datasets' },
      { block: 'scanner', field: 'upload_label', label: 'Upload label',         type: 'text',  default: 'Upload image' },
      { block: 'scanner', field: 'upload_hint',  label: 'Upload hint',          type: 'text',  default: 'Field notes · lab sheets · test strips · water samples' },
      { block: 'scanner', field: 'placeholder',  label: 'Chat placeholder',     type: 'text',  default: 'Ask a water quality question or upload an image…' },
    ],
  },
  resources: {
    label: '📚 Resources',
    route: '/resources',
    fields: [
      { block: 'header', field: 'title',       label: 'Page title',             type: 'text',  default: 'Resource Library' },
      { block: 'header', field: 'subtitle',    label: 'Page subtitle',          type: 'text',  default: 'Guides, datasets, and tools for water quality research' },
    ],
  },
  ai: {
    label: '🤖 Ask Water AI',
    route: '/dashboard',
    fields: [
      { block: 'ai_chat', field: 'title',      label: 'AI chat title',          type: 'text',  default: 'Ask Water AI' },
      { block: 'ai_chat', field: 'greeting',   label: 'AI greeting message',    type: 'textarea', default: "Hi! I'm Water, your AI guide. Ask me anything about water quality, Northern Ontario watersheds, or how to use this platform!" },
      { block: 'ai_chat', field: 'placeholder', label: 'Chat input placeholder', type: 'text', default: 'Ask about water quality, parameters, or local data…' },
    ],
  },
  alerts: {
    label: '🔔 Alerts',
    route: '/alerts',
    fields: [
      { block: 'header', field: 'title',       label: 'Page title',             type: 'text',  default: 'Water Quality Alerts' },
      { block: 'header', field: 'subtitle',    label: 'Page subtitle',          type: 'text',  default: 'Real-time notifications and advisories' },
      { block: 'empty',  field: 'text',        label: 'No alerts message',      type: 'text',  default: 'No active alerts in your area' },
    ],
  },
  global: {
    label: '🌐 Site-wide',
    route: null,
    fields: [
      { block: 'site',   field: 'name',        label: 'Site name',              type: 'text',  default: 'SOURCE Water' },
      { block: 'site',   field: 'tagline',     label: 'Site tagline',           type: 'text',  default: 'Community Water Intelligence' },
      { block: 'footer', field: 'copyright',   label: 'Footer copyright',       type: 'text',  default: '© 2025 NORDIK Institute · Algoma University' },
      { block: 'footer', field: 'tagline',     label: 'Footer tagline',         type: 'text',  default: 'Protecting Northern Ontario watersheds through community science.' },
      { block: 'announcement', field: 'text',  label: 'Global announcement banner (leave blank to hide)', type: 'textarea', default: '' },
      { block: 'announcement', field: 'color', label: 'Announcement color (hex)', type: 'text', default: '#6366f1' },
    ],
  },
}

function ContentPanel() {
  const { get, save, saving } = useCMS()
  const [activePage, setActivePage] = useState('landing')
  const [resources, setResources] = useState([])
  const [editRes, setEditRes] = useState(null)
  const [resForm, setResForm] = useState({})
  const [resSaving, setResSaving] = useState(false)
  const [drafts, setDrafts] = useState({})   // local draft changes before save
  const [saved, setSaved]   = useState({})   // which fields just saved (for flash)

  useEffect(() => {
    api.get('/resources').then(r => setResources(r.data || [])).catch(() => {})
  }, [])

  const schema = CMS_SCHEMA[activePage]

  const getDraft = (block, field, def) => {
    const key = `${block}__${field}`
    return drafts[key] !== undefined ? drafts[key] : get(activePage, block, field, def)
  }

  const setDraft = (block, field, value) => {
    setDrafts(d => ({ ...d, [`${block}__${field}`]: value }))
  }

  const saveField = async (block, field, def) => {
    const key = `${block}__${field}`
    const value = drafts[key] !== undefined ? drafts[key] : get(activePage, block, field, def)
    await save(activePage, block, field, value)
    setSaved(s => ({ ...s, [key]: true }))
    setTimeout(() => setSaved(s => { const n = { ...s }; delete n[key]; return n }), 2000)
  }

  const saveAll = async () => {
    for (const f of schema.fields) {
      const key = `${f.block}__${f.field}`
      if (drafts[key] !== undefined) await save(activePage, f.block, f.field, drafts[key])
    }
    setDrafts({})
  }

  const inpStyle = {
    width: '100%', background: 'var(--page-bg)', border: '1.5px solid var(--border)',
    borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none',
    fontFamily: 'inherit', lineHeight: 1.5,
  }

  const openEditRes = (r) => {
    setEditRes(r)
    setResForm({ title: r.title, description: r.description || '', category: r.category || '', visibility: r.visibility || 'public' })
  }
  const saveRes = async () => {
    setResSaving(true)
    const r = await api.put(`/resources/${editRes.id}`, resForm).catch(() => null)
    if (r) setResources(prev => prev.map(x => x.id === editRes.id ? { ...x, ...resForm } : x))
    setResSaving(false); setEditRes(null)
  }
  const deleteRes = async (id) => {
    if (!confirm('Delete this resource?')) return
    await api.delete(`/resources/${id}`).catch(() => {})
    setResources(prev => prev.filter(r => r.id !== id))
  }

  const hasDrafts = Object.keys(drafts).length > 0

  return (
    <div style={{ display: 'flex', gap: 20, minHeight: 600 }}>

      {/* ── Left sidebar: page selector ── */}
      <div style={{ width: 220, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>Pages</div>
        {Object.entries(CMS_SCHEMA).map(([key, page]) => (
          <button key={key} onClick={() => { setActivePage(key); setDrafts({}) }}
            style={{
              width: '100%', textAlign: 'left', padding: '9px 14px', borderRadius: 10, border: 'none',
              cursor: 'pointer', fontSize: 13, fontWeight: activePage === key ? 700 : 500,
              background: activePage === key ? 'rgba(99,102,241,0.15)' : 'transparent',
              color: activePage === key ? '#818cf8' : 'var(--text)',
              transition: 'all 0.15s',
            }}>
            {page.label}
          </button>
        ))}
        <div style={{ height: 1, background: 'var(--border)', margin: '8px 0' }}/>
        <button onClick={() => { setActivePage('resources'); setDrafts({}) }}
          style={{
            width: '100%', textAlign: 'left', padding: '9px 14px', borderRadius: 10, border: 'none',
            cursor: 'pointer', fontSize: 13, fontWeight: activePage === 'resources_list' ? 700 : 500,
            background: 'transparent', color: 'var(--text)', transition: 'all 0.15s',
          }}>
          📂 Manage Resources
        </button>
      </div>

      {/* ── Right: editor ── */}
      <div style={{ flex: 1, minWidth: 0 }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>{schema?.label}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Edit text — changes saved to Supabase, visible to all users instantly
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {saving && <span style={{ fontSize: 12, color: '#10b981' }}>Saving…</span>}
            {schema?.route && (
              <a href={schema.route} target="_blank" rel="noreferrer"
                style={{ padding: '7px 14px', borderRadius: 9, background: 'rgba(99,102,241,0.1)', color: '#818cf8', textDecoration: 'none', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Eye style={{ width: 13, height: 13 }}/> Preview page
              </a>
            )}
            {hasDrafts && (
              <button onClick={saveAll}
                style={{ padding: '7px 18px', borderRadius: 9, background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: 'white', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                Save All Changes
              </button>
            )}
          </div>
        </div>

        {/* Inline edit mode note */}
        <div style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#10b981', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Edit2 style={{ width: 14, height: 14, flexShrink: 0 }}/>
          <span><strong>Also:</strong> click "Enter CMS Edit Mode" in the top bar when viewing any page — click any text directly on the page to edit it live.</span>
        </div>

        {/* Fields */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {schema?.fields.map(f => {
            const key = `${f.block}__${f.field}`
            const val = getDraft(f.block, f.field, f.default)
            const isSaved = saved[key]
            return (
              <div key={key} style={{ background: 'var(--card-bg)', border: `1px solid ${isSaved ? '#10b981' : 'var(--border)'}`, borderRadius: 12, padding: 16, transition: 'border-color 0.3s' }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                  {f.label}
                  <span style={{ fontSize: 10, fontWeight: 400, marginLeft: 8, color: '#475569' }}>{f.block} › {f.field}</span>
                </label>
                {f.type === 'textarea' ? (
                  <textarea rows={3} value={val}
                    onChange={e => setDraft(f.block, f.field, e.target.value)}
                    style={{ width: '100%', background: 'var(--page-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none', fontFamily: 'inherit', resize: 'vertical', lineHeight: 1.5 }}
                  />
                ) : (
                  <input type="text" value={val}
                    onChange={e => setDraft(f.block, f.field, e.target.value)}
                    style={{ width: '100%', background: 'var(--page-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none', fontFamily: 'inherit' }}
                  />
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                  <span style={{ fontSize: 11, color: '#475569' }}>Default: {f.default.slice(0, 60)}{f.default.length > 60 ? '…' : ''}</span>
                  <button onClick={() => saveField(f.block, f.field, f.default)}
                    style={{ padding: '4px 14px', borderRadius: 7, background: isSaved ? '#10b981' : 'rgba(99,102,241,0.15)', color: isSaved ? 'white' : '#818cf8', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, transition: 'all 0.2s' }}>
                    {isSaved ? '✓ Saved!' : 'Save'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Resources section */}
        {activePage === 'resources' && resources.length > 0 && (
          <div style={{ marginTop: 24 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 10 }}>Resource Library ({resources.length})</div>
            {editRes && (
              <div style={{ background: 'var(--card-bg)', border: '1px solid #6366f1', borderRadius: 12, padding: 16, marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 12 }}>Edit: {editRes.title}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div><label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Title</label>
                    <input style={{ width:'100%', background:'var(--page-bg)', border:'1.5px solid var(--border)', borderRadius:9, padding:'8px 12px', fontSize:13, color:'var(--text)', outline:'none' }} value={resForm.title} onChange={e => setResForm(f => ({ ...f, title: e.target.value }))}/></div>
                  <div><label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Category</label>
                    <input style={{ width:'100%', background:'var(--page-bg)', border:'1.5px solid var(--border)', borderRadius:9, padding:'8px 12px', fontSize:13, color:'var(--text)', outline:'none' }} value={resForm.category} onChange={e => setResForm(f => ({ ...f, category: e.target.value }))}/></div>
                </div>
                <div style={{ marginTop: 10 }}><label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Description</label>
                  <textarea rows={2} style={{ width:'100%', background:'var(--page-bg)', border:'1.5px solid var(--border)', borderRadius:9, padding:'8px 12px', fontSize:13, color:'var(--text)', outline:'none', resize:'none' }} value={resForm.description} onChange={e => setResForm(f => ({ ...f, description: e.target.value }))}/></div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
                  <button onClick={() => setEditRes(null)} style={{ padding: '7px 14px', borderRadius: 8, background: 'var(--border)', color: 'var(--text-muted)', border: 'none', cursor: 'pointer', fontSize: 12 }}>Cancel</button>
                  <button onClick={saveRes} disabled={resSaving} style={{ padding: '7px 16px', borderRadius: 8, background: 'rgba(99,102,241,0.12)', color: '#818cf8', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                    {resSaving ? 'Saving…' : 'Save Changes'}
                  </button>
                </div>
              </div>
            )}
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              {resources.map((r, i) => (
                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.resource_type} {r.category ? `· ${r.category}` : ''} · {r.visibility}</div>
                  </div>
                  <button onClick={() => openEditRes(r)} style={{ padding: '5px 10px', borderRadius: 7, background: 'rgba(99,102,241,0.1)', color: '#818cf8', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>Edit</button>
                  <button onClick={() => deleteRes(r.id)} style={{ padding: 5, borderRadius: 7, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><Trash2 style={{ width: 13, height: 13 }}/></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ── POSTS MANAGEMENT PANEL ── */
const API_BASE = import.meta.env.VITE_API_URL?.replace('/api','') || 'http://localhost:3001'
const mediaUrl = (src) => !src ? '' : src.startsWith('http') ? src : `${API_BASE}${src}`

function PostsPanel() {
  const [posts, setPosts] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const LIMIT = 20

  const load = (off = 0) => {
    setLoading(true)
    api.get(`/posts?limit=${LIMIT}&offset=${off}`).then(r => {
      if (off === 0) setPosts(r.data.posts || [])
      else setPosts(prev => [...prev, ...(r.data.posts || [])])
      setTotal(r.data.total || 0)
      setOffset(off)
    }).catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const deletePost = async (id) => {
    if (!confirm('Delete this post permanently?')) return
    await api.delete(`/posts/${id}`).catch(() => {})
    setPosts(prev => prev.filter(p => p.id !== id))
    setTotal(t => t - 1)
  }

  const pinPost = async (post) => {
    await api.put(`/posts/${post.id}/pin`).catch(() => {})
    setPosts(prev => prev.map(p => p.id === post.id ? { ...p, pinned: p.pinned ? 0 : 1 } : p))
  }

  const timeAgo = (d) => {
    const diff = Date.now() - new Date(d)
    if (diff < 60000) return 'just now'
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago'
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago'
    return Math.floor(diff / 86400000) + 'd ago'
  }

  const filtered = search ? posts.filter(p =>
    p.content?.toLowerCase().includes(search.toLowerCase()) ||
    p.user?.display_name?.toLowerCase().includes(search.toLowerCase()) ||
    p.user?.username?.toLowerCase().includes(search.toLowerCase())
  ) : posts

  const totalReactions = (p) => Object.values(p.reactions || {}).reduce((s, v) => s + v, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 14, height: 14, color: 'var(--text-light)' }}/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search posts or users…"
            style={{ paddingLeft: 32, width: '100%', background: 'var(--card-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px 8px 32px', fontSize: 13, color: 'var(--text)', outline: 'none' }}/>
        </div>
        <button onClick={() => load(0)} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '8px 14px', borderRadius: 9, background: 'var(--border)', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--text-muted)' }}>
          <RefreshCw style={{ width: 12, height: 12 }}/> Refresh
        </button>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{total} total posts</span>
      </div>

      {loading && posts.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)', fontSize: 13 }}>Loading posts…</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)', fontSize: 13 }}>No posts found</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map(p => (
            <div key={p.id} style={{ background: 'var(--card-bg)', border: `1px solid ${p.pinned ? 'rgba(99,102,241,0.3)' : 'var(--border)'}`, borderRadius: 12, padding: '14px 18px', position: 'relative' }}>
              {p.pinned ? <div style={{ position: 'absolute', top: 10, right: 12, fontSize: 10, fontWeight: 700, color: '#818cf8', background: 'rgba(99,102,241,0.1)', padding: '2px 8px', borderRadius: 20 }}>📌 PINNED</div> : null}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg,#6366f1,#14b8a6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
                  {p.user?.display_name?.[0]?.toUpperCase() || '?'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)' }}>{p.user?.display_name || p.user?.username}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>@{p.user?.username}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-light)' }}>{timeAgo(p.created_at)}</span>
                    {p.post_type !== 'text' && <span style={{ padding: '1px 6px', borderRadius: 20, fontSize: 10, fontWeight: 600, background: 'rgba(99,102,241,0.1)', color: '#818cf8' }}>{p.post_type}</span>}
                  </div>
                  {p.content && <p style={{ fontSize: 13, color: 'var(--text)', margin: '6px 0 0', lineHeight: 1.6, wordBreak: 'break-word' }}>{p.content.length > 300 ? p.content.slice(0,300)+'…' : p.content}</p>}
                  {p.media?.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {p.media.slice(0,3).map((m, i) => (
                        m.includes('.mp4') || m.includes('.webm') || m.includes('video') ? (
                          <video key={i} src={mediaUrl(m)} style={{ height: 60, width: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}/>
                        ) : (
                          <img key={i} src={mediaUrl(m)} alt="" style={{ height: 60, width: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}/>
                        )
                      ))}
                      {p.media.length > 3 && <div style={{ height: 60, width: 90, borderRadius: 8, background: 'var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: 'var(--text-muted)' }}>+{p.media.length-3}</div>}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>💬 {p.comment_count || 0}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>❤️ {totalReactions(p)}</span>
                {p.hashtags?.length > 0 && <span style={{ fontSize: 11, color: '#818cf8' }}>{p.hashtags.slice(0,3).map(h => `#${h}`).join(' ')}</span>}
                <div style={{ flex: 1 }}/>
                <button onClick={() => pinPost(p)} title={p.pinned ? 'Unpin' : 'Pin to top'}
                  style={{ padding: '5px 10px', borderRadius: 7, background: p.pinned ? 'rgba(99,102,241,0.12)' : 'var(--border)', color: p.pinned ? '#818cf8' : 'var(--text-muted)', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                  📌 {p.pinned ? 'Unpin' : 'Pin'}
                </button>
                <button onClick={() => deletePost(p.id)}
                  style={{ padding: '5px 10px', borderRadius: 7, background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Trash2 style={{ width: 12, height: 12 }}/> Delete
                </button>
              </div>
            </div>
          ))}
          {posts.length < total && (
            <button onClick={() => load(offset + LIMIT)}
              style={{ padding: '10px', borderRadius: 10, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              Load more ({total - posts.length} remaining)
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/* ── QUIZ MANAGEMENT PANEL ── */
const DIFF_COLORS_Q = {
  beginner:     { bg: 'rgba(16,185,129,0.12)',  color: '#10b981' },
  intermediate: { bg: 'rgba(245,158,11,0.12)',  color: '#f59e0b' },
  advanced:     { bg: 'rgba(239,68,68,0.12)',   color: '#ef4444' },
}
const STATUS_COLORS = {
  published: { bg: 'rgba(16,185,129,0.12)', color: '#10b981' },
  draft:     { bg: 'rgba(100,116,139,0.12)', color: '#94a3b8' },
  archived:  { bg: 'rgba(99,102,241,0.12)',  color: '#818cf8' },
}

// ── Question type config ──
const Q_TYPES = [
  { value: 'mcq',            label: 'Multiple Choice',   icon: '◉', color: '#6366f1' },
  { value: 'true_false',     label: 'True / False',      icon: '⊤', color: '#10b981' },
  { value: 'multiple_select',label: 'Multi-Select',      icon: '☑', color: '#8b5cf6' },
  { value: 'short_answer',   label: 'Short Answer',      icon: 'T', color: '#f59e0b' },
  { value: 'numeric',        label: 'Numeric',           icon: '#', color: '#0ea5e9' },
  { value: 'fill_blank',     label: 'Fill in the Blank', icon: '_', color: '#14b8a6' },
]

// ── Full-screen Quiz Builder overlay ──
function QuizBuilder({ quiz, onClose, onSave }) {
  const [form, setForm] = useState({
    title: quiz?.title || '',
    description: quiz?.description || '',
    category: quiz?.category || 'water_quality',
    difficulty: quiz?.difficulty || 'beginner',
    time_per_question: quiz?.time_per_question || 60,
    time_limit: quiz?.time_limit || 0,
    pass_score: quiz?.pass_score || 70,
    negative_marking: quiz?.negative_marking || 0,
    shuffle_questions: !!quiz?.shuffle_questions,
    shuffle_answers: !!quiz?.shuffle_answers,
    show_answers_after: quiz?.show_answers_after !== 0,
    status: quiz?.status || 'draft',
  })
  const [questions, setQuestions] = useState([])
  const [editQ, setEditQ] = useState(null) // null = none, 'new' = new question, {..} = edit existing
  const [qForm, setQForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [savingQ, setSavingQ] = useState(false)
  const [imgPreview, setImgPreview] = useState(null)
  const imgRef = useRef(null)

  const blankQ = () => ({ question_type: 'mcq', question_text: '', options: ['', '', '', ''], correct_answers: [0], explanation: '', points: 1, negative_points: 0, image: null })

  useEffect(() => {
    if (!quiz?.id) return
    api.get(`/quizzes/${quiz.id}`).then(r => setQuestions(r.data.questions || [])).catch(() => {})
  }, [quiz?.id])

  const inp = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const saveQuiz = async () => {
    if (!form.title.trim()) return
    setSaving(true)
    try {
      let r
      if (quiz?.id) {
        r = await api.put(`/quizzes/${quiz.id}`, form)
      } else {
        r = await api.post('/quizzes', form)
      }
      onSave(r.data, questions)
    } catch (e) { alert(e.response?.data?.error || 'Failed to save quiz') }
    setSaving(false)
  }

  const openNewQ = () => { setQForm(blankQ()); setEditQ('new'); setImgPreview(null) }
  const openEditQ = (q) => {
    setQForm({
      question_type: q.question_type,
      question_text: q.question_text,
      options: q.options?.length ? q.options : ['', '', '', ''],
      correct_answers: q.correct_answers || [0],
      explanation: q.explanation || '',
      points: q.points || 1,
      negative_points: q.negative_points || 0,
      image: null,
    })
    setImgPreview(q.question_image ? mediaUrl(q.question_image) : null)
    setEditQ(q)
  }

  const saveQ = async () => {
    if (!qForm?.question_text?.trim()) return
    setSavingQ(true)
    const token = localStorage.getItem('sw_token')
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'
    const quizId = quiz?.id
    if (!quizId) { setSavingQ(false); alert('Save the quiz first'); return }

    const fd = new FormData()
    fd.append('question_type', qForm.question_type)
    fd.append('question_text', qForm.question_text)
    fd.append('options', JSON.stringify(qForm.options?.filter(o => o.trim()) || []))
    fd.append('correct_answers', JSON.stringify(qForm.correct_answers || []))
    fd.append('explanation', qForm.explanation || '')
    fd.append('points', qForm.points)
    fd.append('negative_points', qForm.negative_points)
    fd.append('sort_order', editQ !== 'new' ? (editQ?.sort_order ?? questions.length) : questions.length)
    if (qForm.image) fd.append('question_image', qForm.image)

    try {
      let url, method
      if (editQ === 'new') { url = `${apiBase}/quizzes/${quizId}/questions`; method = 'POST' }
      else { url = `${apiBase}/quizzes/questions/${editQ.id}`; method = 'PUT' }

      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')

      // Parse saved question
      const saved = { ...data, options: data.options ? JSON.parse(data.options) : [], correct_answers: data.correct_answers ? JSON.parse(data.correct_answers) : [] }
      if (editQ === 'new') setQuestions(prev => [...prev, saved])
      else setQuestions(prev => prev.map(q => q.id === saved.id ? saved : q))
      setEditQ(null); setQForm(null); setImgPreview(null)
    } catch (e) { alert(e.message) }
    setSavingQ(false)
  }

  const delQ = async (q) => {
    if (!confirm('Delete this question?')) return
    await api.delete(`/quizzes/questions/${q.id}`).catch(() => {})
    setQuestions(prev => prev.filter(x => x.id !== q.id))
  }

  const moveQ = (idx, dir) => {
    const arr = [...questions]
    const to = idx + dir
    if (to < 0 || to >= arr.length) return
    ;[arr[idx], arr[to]] = [arr[to], arr[idx]]
    setQuestions(arr)
  }

  const iS = { width: '100%', background: 'var(--card-bg)', border: '1.5px solid var(--border)', borderRadius: 9, padding: '8px 12px', fontSize: 13, color: 'var(--text)', outline: 'none' }
  const lS = { fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 99999, display: 'flex', alignItems: 'stretch', backdropFilter: 'blur(4px)' }}>
      <div style={{ width: '100%', maxWidth: 1200, margin: '20px auto', background: 'var(--page-bg)', borderRadius: 18, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {/* Builder header */}
        <div style={{ background: 'linear-gradient(135deg,#6366f1,#4f46e5)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
          <GraduationCap style={{ width: 22, height: 22, color: 'white' }}/>
          <div style={{ flex: 1 }}>
            <div style={{ color: 'white', fontWeight: 800, fontSize: 17 }}>{quiz?.id ? 'Edit Quiz' : 'Create Quiz'}</div>
            <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>Brightspace-style quiz builder</div>
          </div>
          <button onClick={saveQuiz} disabled={saving || !form.title.trim()}
            style={{ padding: '9px 20px', borderRadius: 10, background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, opacity: saving || !form.title.trim() ? 0.5 : 1 }}>
            <Save style={{ width: 15, height: 15 }}/>{saving ? 'Saving…' : quiz?.id ? 'Save Quiz' : 'Create & Add Questions'}
          </button>
          <button onClick={onClose} style={{ padding: '8px', borderRadius: 8, background: 'rgba(255,255,255,0.15)', border: 'none', cursor: 'pointer', color: 'white', display: 'flex' }}>
            <X style={{ width: 18, height: 18 }}/>
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: quiz?.id ? '320px 1fr' : '1fr', gap: 0 }}>
          {/* Settings panel */}
          <div style={{ borderRight: quiz?.id ? '1px solid var(--border)' : 'none', padding: 20, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto', background: 'var(--card-bg)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>⚙️ Quiz Settings</div>
            <div>
              <label style={lS}>Title *</label>
              <input value={form.title} onChange={e => inp('title', e.target.value)} placeholder="Quiz title..." style={iS}/>
            </div>
            <div>
              <label style={lS}>Description</label>
              <textarea rows={2} value={form.description} onChange={e => inp('description', e.target.value)} style={{ ...iS, resize: 'none' }}/>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={lS}>Category</label>
                <select value={form.category} onChange={e => inp('category', e.target.value)} style={iS}>
                  {['water_quality','ecology','sampling','safety','data_literacy','general'].map(c => <option key={c} value={c}>{c.replace(/_/g,' ')}</option>)}
                </select>
              </div>
              <div>
                <label style={lS}>Difficulty</label>
                <select value={form.difficulty} onChange={e => inp('difficulty', e.target.value)} style={iS}>
                  {['beginner','intermediate','advanced'].map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label style={lS}>⏱ Time / Question (sec)</label>
                <input type="number" min={0} value={form.time_per_question} onChange={e => inp('time_per_question', +e.target.value)} style={iS}/>
              </div>
              <div>
                <label style={lS}>⏱ Total Quiz Timer (min, 0=off)</label>
                <input type="number" min={0} value={form.time_limit} onChange={e => inp('time_limit', +e.target.value)} style={iS}/>
              </div>
              <div>
                <label style={lS}>Pass Score %</label>
                <input type="number" min={0} max={100} value={form.pass_score} onChange={e => inp('pass_score', +e.target.value)} style={iS}/>
              </div>
              <div>
                <label style={lS}>➖ Negative Marking (pts deducted)</label>
                <input type="number" min={0} step={0.25} value={form.negative_marking} onChange={e => inp('negative_marking', +e.target.value)} style={iS}/>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[['shuffle_questions','Shuffle question order'],['shuffle_answers','Shuffle answer options'],['show_answers_after','Show correct answers after submission']].map(([k,label]) => (
                <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!form[k]} onChange={e => inp(k, e.target.checked)} style={{ width: 15, height: 15 }}/>
                  {label}
                </label>
              ))}
            </div>
            <div>
              <label style={lS}>Status</label>
              <select value={form.status} onChange={e => inp('status', e.target.value)} style={iS}>
                <option value="draft">📝 Draft</option>
                <option value="published">✅ Published</option>
                <option value="archived">📦 Archived</option>
              </select>
            </div>
          </div>

          {/* Questions panel — only shown if quiz is saved */}
          {quiz?.id && (
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              {/* Questions list */}
              <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
                    📋 Questions ({questions.length})
                    {form.negative_marking > 0 && <span style={{ marginLeft: 8, fontSize: 11, background: 'rgba(239,68,68,0.1)', color: '#ef4444', padding: '2px 8px', borderRadius: 20, fontWeight: 600 }}>-{form.negative_marking} pts/wrong</span>}
                  </div>
                  <button onClick={openNewQ}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 9, background: 'rgba(99,102,241,0.12)', color: '#818cf8', border: '1px dashed rgba(99,102,241,0.3)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                    <Plus style={{ width: 14, height: 14 }}/> Add Question
                  </button>
                </div>

                {questions.length === 0 && !editQ && (
                  <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)', fontSize: 13 }}>
                    <div style={{ fontSize: 40, marginBottom: 10 }}>📝</div>
                    No questions yet. Click "Add Question" to build your quiz.
                  </div>
                )}

                {/* Question cards */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                  {questions.map((q, i) => {
                    const qt = Q_TYPES.find(t => t.value === q.question_type) || Q_TYPES[0]
                    return (
                      <div key={q.id} style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 16px', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flexShrink: 0 }}>
                          <button onClick={() => moveQ(i, -1)} disabled={i === 0} style={{ padding: '3px 5px', borderRadius: 5, border: 'none', background: 'var(--border)', cursor: i===0?'not-allowed':'pointer', opacity: i===0?0.3:1 }}><ArrowUp style={{ width: 11, height: 11 }}/></button>
                          <span style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>{i+1}</span>
                          <button onClick={() => moveQ(i, 1)} disabled={i === questions.length-1} style={{ padding: '3px 5px', borderRadius: 5, border: 'none', background: 'var(--border)', cursor: i===questions.length-1?'not-allowed':'pointer', opacity: i===questions.length-1?0.3:1 }}><ArrowDown style={{ width: 11, height: 11 }}/></button>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: `${qt.color}18`, color: qt.color }}>{qt.icon} {qt.label}</span>
                            <span style={{ fontSize: 11, color: 'var(--text-light)' }}>{q.points} pt{q.points !== 1 ? 's' : ''}{q.negative_points > 0 ? ` / -${q.negative_points}` : ''}</span>
                            {q.question_image && <span style={{ fontSize: 11, color: '#10b981' }}>🖼 Image</span>}
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.question_text}</div>
                          {(q.question_type === 'mcq' || q.question_type === 'true_false' || q.question_type === 'multiple_select') && q.options?.length > 0 && (
                            <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {q.options.map((opt, oi) => (
                                <span key={oi} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20,
                                  background: q.correct_answers?.includes(oi) ? 'rgba(16,185,129,0.15)' : 'var(--border)',
                                  color: q.correct_answers?.includes(oi) ? '#10b981' : 'var(--text-muted)',
                                  fontWeight: q.correct_answers?.includes(oi) ? 700 : 400 }}>
                                  {q.correct_answers?.includes(oi) ? '✓ ' : ''}{opt}
                                </span>
                              ))}
                            </div>
                          )}
                          {q.explanation && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, fontStyle: 'italic' }}>💡 {q.explanation}</div>}
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button onClick={() => openEditQ(q)} style={{ padding: '5px 7px', borderRadius: 7, background: 'rgba(99,102,241,0.1)', border: 'none', cursor: 'pointer', color: '#818cf8' }}><Edit2 style={{ width: 12, height: 12 }}/></button>
                          <button onClick={() => delQ(q)} style={{ padding: '5px 7px', borderRadius: 7, background: 'rgba(239,68,68,0.08)', border: 'none', cursor: 'pointer', color: '#ef4444' }}><Trash2 style={{ width: 12, height: 12 }}/></button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Question editor */}
                {(editQ === 'new' || (editQ && editQ !== 'new')) && qForm && (
                  <div style={{ background: 'var(--card-bg)', border: '2px solid rgba(99,102,241,0.3)', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#818cf8' }}>{editQ === 'new' ? '➕ New Question' : '✏️ Edit Question'}</div>

                    {/* Type selector */}
                    <div>
                      <label style={lS}>Question Type</label>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {Q_TYPES.map(t => (
                          <button key={t.value} onClick={() => setQForm(f => ({ ...f, question_type: t.value, correct_answers: t.value === 'true_false' ? [0] : t.value === 'multiple_select' ? [] : [0], options: t.value === 'true_false' ? ['True', 'False'] : (f.options?.length ? f.options : ['','','','']) }))}
                            style={{ padding: '6px 12px', borderRadius: 20, border: `2px solid ${qForm.question_type === t.value ? t.color : 'var(--border)'}`, background: qForm.question_type === t.value ? `${t.color}18` : 'transparent', color: qForm.question_type === t.value ? t.color : 'var(--text-muted)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                            {t.icon} {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Question text */}
                    <div>
                      <label style={lS}>Question Text *</label>
                      <textarea rows={3} value={qForm.question_text} onChange={e => setQForm(f => ({ ...f, question_text: e.target.value }))}
                        placeholder="Type your question here..." style={{ ...iS, resize: 'vertical' }}/>
                    </div>

                    {/* Image upload */}
                    <div>
                      <label style={lS}>🖼 Question Image (optional)</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input ref={imgRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                          const f = e.target.files?.[0]
                          if (!f) return
                          setQForm(prev => ({ ...prev, image: f }))
                          setImgPreview(URL.createObjectURL(f))
                        }}/>
                        <button onClick={() => imgRef.current?.click()} style={{ padding: '7px 14px', borderRadius: 9, background: 'var(--border)', color: 'var(--text-muted)', border: 'none', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <ImageIcon style={{ width: 13, height: 13 }}/> {imgPreview ? 'Change Image' : 'Upload Image'}
                        </button>
                        {imgPreview && (
                          <>
                            <img src={imgPreview} alt="preview" style={{ height: 60, width: 90, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}/>
                            <button onClick={() => { setImgPreview(null); setQForm(f => ({ ...f, image: null })) }} style={{ padding: '4px', borderRadius: 5, background: 'rgba(239,68,68,0.1)', border: 'none', cursor: 'pointer', color: '#ef4444' }}>✕</button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* MCQ options */}
                    {(qForm.question_type === 'mcq' || qForm.question_type === 'multiple_select') && (
                      <div>
                        <label style={lS}>{qForm.question_type === 'mcq' ? 'Answer Options (select correct one)' : 'Answer Options (select all correct)'}</label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {qForm.options.map((opt, oi) => {
                            const isCorrect = qForm.correct_answers?.includes(oi)
                            return (
                              <div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {qForm.question_type === 'mcq' ? (
                                  <input type="radio" name="correct_radio" checked={isCorrect} onChange={() => setQForm(f => ({ ...f, correct_answers: [oi] }))} style={{ flexShrink: 0 }}/>
                                ) : (
                                  <input type="checkbox" checked={isCorrect} onChange={() => setQForm(f => ({ ...f, correct_answers: isCorrect ? f.correct_answers.filter(x => x !== oi) : [...f.correct_answers, oi] }))} style={{ flexShrink: 0 }}/>
                                )}
                                <input value={opt} onChange={e => { const o = [...qForm.options]; o[oi] = e.target.value; setQForm(f => ({ ...f, options: o })) }}
                                  placeholder={`Option ${String.fromCharCode(65+oi)}`}
                                  style={{ flex: 1, minWidth: 0, width: 'auto', background: 'var(--card-bg)', border: `1.5px solid ${isCorrect ? '#10b981' : 'var(--border)'}`, borderRadius: 9, padding: '7px 12px', fontSize: 13, color: 'var(--text)', outline: 'none' }}/>
                                {qForm.options.length > 2 && (
                                  <button onClick={() => { const o = qForm.options.filter((_,j)=>j!==oi); const ca = qForm.correct_answers.filter(x=>x!==oi).map(x=>x>oi?x-1:x); setQForm(f=>({...f,options:o,correct_answers:ca})) }} style={{ padding: '4px', borderRadius: 5, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', flexShrink: 0 }}>✕</button>
                                )}
                              </div>
                            )
                          })}
                          <button onClick={() => setQForm(f => ({ ...f, options: [...f.options, ''] }))} style={{ padding: '6px 14px', borderRadius: 8, background: 'rgba(99,102,241,0.08)', color: '#818cf8', border: '1px dashed rgba(99,102,241,0.3)', cursor: 'pointer', fontSize: 12, fontWeight: 600, alignSelf: 'flex-start' }}>
                            + Add Option
                          </button>
                        </div>
                      </div>
                    )}

                    {/* True/False */}
                    {qForm.question_type === 'true_false' && (
                      <div>
                        <label style={lS}>Correct Answer</label>
                        <div style={{ display: 'flex', gap: 12 }}>
                          {['True', 'False'].map((tf, ti) => (
                            <button key={tf} onClick={() => setQForm(f => ({ ...f, correct_answers: [ti], options: ['True','False'] }))}
                              style={{ flex: 1, padding: '10px', borderRadius: 10, border: `2px solid ${qForm.correct_answers?.[0] === ti ? '#10b981' : 'var(--border)'}`, background: qForm.correct_answers?.[0] === ti ? 'rgba(16,185,129,0.12)' : 'var(--card-bg)', color: qForm.correct_answers?.[0] === ti ? '#10b981' : 'var(--text)', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>
                              {ti === 0 ? '✓ True' : '✗ False'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Short answer / fill blank */}
                    {(qForm.question_type === 'short_answer' || qForm.question_type === 'fill_blank') && (
                      <div>
                        <label style={lS}>Accepted Answers (comma separated)</label>
                        <input value={qForm.correct_answers?.join(', ') || ''}
                          onChange={e => setQForm(f => ({ ...f, correct_answers: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }))}
                          placeholder="answer1, answer2, ..." style={iS}/>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Case-insensitive matching. Add variations.</div>
                      </div>
                    )}

                    {/* Numeric */}
                    {qForm.question_type === 'numeric' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div>
                          <label style={lS}>Correct Number</label>
                          <input type="number" value={qForm.correct_answers?.[0] || ''} onChange={e => setQForm(f => ({ ...f, correct_answers: [e.target.value] }))} style={iS}/>
                        </div>
                        <div>
                          <label style={lS}>Tolerance (±)</label>
                          <input type="number" min={0} step={0.01} value={qForm.correct_answers?.[1] || 0} onChange={e => setQForm(f => ({ ...f, correct_answers: [f.correct_answers?.[0] || 0, e.target.value] }))} style={iS}/>
                        </div>
                      </div>
                    )}

                    {/* Points + negative marking */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label style={lS}>Points for Correct</label>
                        <input type="number" min={0} step={0.5} value={qForm.points} onChange={e => setQForm(f => ({ ...f, points: +e.target.value }))} style={iS}/>
                      </div>
                      <div>
                        <label style={lS}>➖ Points Deducted if Wrong (override global)</label>
                        <input type="number" min={0} step={0.25} value={qForm.negative_points} onChange={e => setQForm(f => ({ ...f, negative_points: +e.target.value }))} placeholder={`default: ${form.negative_marking}`} style={iS}/>
                      </div>
                    </div>

                    {/* Explanation */}
                    <div>
                      <label style={lS}>💡 Explanation / Feedback (shown after attempt)</label>
                      <textarea rows={2} value={qForm.explanation} onChange={e => setQForm(f => ({ ...f, explanation: e.target.value }))}
                        placeholder="Explain why the answer is correct..." style={{ ...iS, resize: 'none' }}/>
                    </div>

                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button onClick={() => { setEditQ(null); setQForm(null); setImgPreview(null) }} style={{ padding: '8px 16px', borderRadius: 9, background: 'var(--border)', color: 'var(--text-muted)', border: 'none', cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                      <button onClick={saveQ} disabled={savingQ || !qForm.question_text?.trim()}
                        style={{ padding: '8px 20px', borderRadius: 9, background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700, opacity: savingQ || !qForm.question_text?.trim() ? 0.5 : 1 }}>
                        {savingQ ? 'Saving…' : editQ === 'new' ? '+ Add Question' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer summary */}
        {quiz?.id && (
          <div style={{ borderTop: '1px solid var(--border)', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: 16, background: 'var(--card-bg)', flexShrink: 0 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{questions.length} questions</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total: {questions.reduce((s,q) => s+(q.points||1), 0)} pts</span>
            {form.negative_marking > 0 && <span style={{ fontSize: 12, color: '#ef4444' }}>Negative marking: -{form.negative_marking} pts/wrong</span>}
            {form.time_limit > 0 && <span style={{ fontSize: 12, color: '#f59e0b' }}>⏱ {form.time_limit} min total</span>}
            <div style={{ flex: 1 }}/>
            <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 20, ...STATUS_COLORS[form.status] }}>{form.status}</span>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

function QuizPanel() {
  const navigate = useNavigate()
  return (
    <div style={{ textAlign: 'center', padding: '60px 20px' }}>
      <div style={{ fontSize: 56, marginBottom: 16 }}>🎓</div>
      <div style={{ fontWeight: 800, fontSize: 20, color: 'var(--text)', marginBottom: 8 }}>Quiz Manager</div>
      <div style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 28, maxWidth: 400, margin: '0 auto 28px' }}>
        The quiz creator has moved to its own dedicated page with research-level analytics,
        item analysis, score distributions, and bulk question import.
      </div>
      <button
        onClick={() => navigate ? navigate('/quiz-admin') : (window.location.href='/quiz-admin')}
        style={{ padding: '14px 32px', borderRadius: 12, background: 'linear-gradient(135deg,#6366f1,#4f46e5)', color: 'white', border: 'none', cursor: 'pointer', fontSize: 15, fontWeight: 700, boxShadow: '0 4px 14px rgba(99,102,241,0.4)' }}>
        Open Quiz Manager →
      </button>
    </div>
  )
}

/* ── DATABASE PANEL — Sites + Observations ── */
function DatabasePanel() {
  const [subtab, setSubtab] = useState('sites')
  const [sites, setSites] = useState([])
  const [obs, setObs] = useState([])
  const [obsTotal, setObsTotal] = useState(0)
  const [obsOffset, setObsOffset] = useState(0)
  const [siteFilter, setSiteFilter] = useState('')
  const [obsFilter, setObsFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const LIMIT = 25

  useEffect(() => { loadSites() }, [])
  useEffect(() => { if (subtab === 'observations') loadObs(0) }, [subtab])

  const loadSites = async () => {
    setLoading(true)
    const r = await api.get('/sites').catch(() => null)
    setSites(Array.isArray(r?.data) ? r.data : (r?.data?.sites || []))
    setLoading(false)
  }

  const loadObs = async (offset = 0) => {
    setLoading(true)
    const r = await api.get(`/sites/all-observations?limit=${LIMIT}&offset=${offset}`).catch(() => null)
    setObs(r?.data?.observations || [])
    setObsTotal(r?.data?.total || 0)
    setObsOffset(offset)
    setLoading(false)
  }

  const deleteSite = async (id) => {
    if (!confirm('Delete this site AND all its observations? This cannot be undone.')) return
    await api.delete(`/sites/${id}`).catch(() => {})
    setSites(prev => prev.filter(s => s.id !== id))
    if (subtab === 'observations') loadObs(obsOffset)
  }

  const deleteObs = async (id) => {
    if (!confirm('Delete this observation?')) return
    await api.delete(`/sites/observations/${id}`).catch(() => {})
    setObs(prev => prev.filter(o => o.id !== id))
    setObsTotal(t => t - 1)
  }

  const filteredSites = sites.filter(s =>
    !siteFilter || s.name?.toLowerCase().includes(siteFilter.toLowerCase()) || s.body_of_water?.toLowerCase().includes(siteFilter.toLowerCase()) || s.community?.toLowerCase().includes(siteFilter.toLowerCase())
  )

  const filteredObs = obs.filter(o =>
    !obsFilter || o.site_name?.toLowerCase().includes(obsFilter.toLowerCase()) || o.observer_name?.toLowerCase().includes(obsFilter.toLowerCase())
  )

  const thS = { padding: '10px 14px', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }
  const tdS = { padding: '10px 14px', fontSize: 12, color: 'var(--text)', borderBottom: '1px solid var(--border)', verticalAlign: 'middle' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Sub-tabs */}
      <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--border)', paddingBottom: 0 }}>
        {[['sites', `🗺 Sites (${sites.length})`], ['observations', `🔬 Observations (${obsTotal})`]].map(([k, label]) => (
          <button key={k} onClick={() => setSubtab(k)}
            style={{ padding: '8px 16px', borderRadius: '8px 8px 0 0', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: k === subtab ? 700 : 500, background: k === subtab ? 'rgba(99,102,241,0.12)' : 'transparent', color: k === subtab ? '#818cf8' : 'var(--text-muted)', borderBottom: k === subtab ? '2px solid #6366f1' : '2px solid transparent' }}>
            {label}
          </button>
        ))}
        <div style={{ flex: 1 }}/>
        <button onClick={() => subtab === 'sites' ? loadSites() : loadObs(obsOffset)}
          style={{ padding: '7px 14px', borderRadius: 8, background: 'var(--border)', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
          <RefreshCw style={{ width: 12, height: 12 }}/> Refresh
        </button>
      </div>

      {/* Sites table */}
      {subtab === 'sites' && (
        <>
          <input value={siteFilter} onChange={e => setSiteFilter(e.target.value)} placeholder="Search sites by name, water body, community..."
            style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text)', fontSize: 13, outline: 'none' }}/>
          <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid var(--border)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: 'var(--card-bg)' }}>
              <thead>
                <tr style={{ background: 'rgba(99,102,241,0.05)' }}>
                  <th style={thS}>ID</th>
                  <th style={thS}>Name</th>
                  <th style={thS}>Water Body</th>
                  <th style={thS}>Type</th>
                  <th style={thS}>Community</th>
                  <th style={thS}>Org</th>
                  <th style={thS}>Coords</th>
                  <th style={thS}>Created</th>
                  <th style={thS}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={9} style={{ ...tdS, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</td></tr>
                ) : filteredSites.length === 0 ? (
                  <tr><td colSpan={9} style={{ ...tdS, textAlign: 'center', color: 'var(--text-muted)' }}>No sites found</td></tr>
                ) : filteredSites.map(s => (
                  <tr key={s.id} style={{ transition: 'background 0.1s' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.03)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={{ ...tdS, color: 'var(--text-muted)', fontFamily: 'monospace' }}>#{s.id}</td>
                    <td style={{ ...tdS, fontWeight: 600 }}>{s.name}</td>
                    <td style={tdS}>{s.body_of_water || '—'}</td>
                    <td style={tdS}><span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 20, background: 'rgba(20,184,166,0.1)', color: '#14b8a6' }}>{s.water_body_type || '—'}</span></td>
                    <td style={tdS}>{s.community || '—'}</td>
                    <td style={tdS}>{s.organization || '—'}</td>
                    <td style={{ ...tdS, fontFamily: 'monospace', fontSize: 11, color: 'var(--text-muted)' }}>{s.latitude?.toFixed(4)}, {s.longitude?.toFixed(4)}</td>
                    <td style={{ ...tdS, fontSize: 11, color: 'var(--text-muted)' }}>{s.created_at?.slice(0,10) || '—'}</td>
                    <td style={tdS}>
                      <button onClick={() => deleteSite(s.id)}
                        style={{ padding: '5px 10px', borderRadius: 7, background: 'rgba(239,68,68,0.1)', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Trash2 style={{ width: 11, height: 11 }}/> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Observations table */}
      {subtab === 'observations' && (
        <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <input value={obsFilter} onChange={e => setObsFilter(e.target.value)} placeholder="Filter by site name or observer..."
              style={{ flex: 1, padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text)', fontSize: 13, outline: 'none' }}/>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{obsTotal} total</span>
          </div>
          <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid var(--border)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: 'var(--card-bg)' }}>
              <thead>
                <tr style={{ background: 'rgba(20,184,166,0.05)' }}>
                  <th style={thS}>ID</th>
                  <th style={thS}>Site</th>
                  <th style={thS}>Observer</th>
                  <th style={thS}>Date</th>
                  <th style={thS}>pH</th>
                  <th style={thS}>Temp (°C)</th>
                  <th style={thS}>DO (mg/L)</th>
                  <th style={thS}>Turbidity</th>
                  <th style={thS}>Conduct.</th>
                  <th style={thS}>Notes</th>
                  <th style={thS}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={11} style={{ ...tdS, textAlign: 'center' }}>Loading…</td></tr>
                ) : filteredObs.length === 0 ? (
                  <tr><td colSpan={11} style={{ ...tdS, textAlign: 'center', color: 'var(--text-muted)' }}>No observations</td></tr>
                ) : filteredObs.map(o => (
                  <tr key={o.id}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(20,184,166,0.03)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={{ ...tdS, fontFamily: 'monospace', color: 'var(--text-muted)' }}>#{o.id}</td>
                    <td style={{ ...tdS, fontWeight: 600, color: '#14b8a6' }}>{o.site_name || `Site #${o.site_id}`}</td>
                    <td style={tdS}>{o.observer_name || o.username || '—'}</td>
                    <td style={{ ...tdS, fontSize: 11, color: 'var(--text-muted)' }}>{o.observed_at?.slice(0,16) || '—'}</td>
                    <td style={{ ...tdS, fontFamily: 'monospace' }}>{o.ph ?? '—'}</td>
                    <td style={{ ...tdS, fontFamily: 'monospace' }}>{o.water_temp ?? '—'}</td>
                    <td style={{ ...tdS, fontFamily: 'monospace' }}>{o.dissolved_oxygen ?? '—'}</td>
                    <td style={{ ...tdS, fontFamily: 'monospace' }}>{o.turbidity ?? '—'}</td>
                    <td style={{ ...tdS, fontFamily: 'monospace' }}>{o.conductivity ?? '—'}</td>
                    <td style={{ ...tdS, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11 }}>{o.notes || '—'}</td>
                    <td style={tdS}>
                      <button onClick={() => deleteObs(o.id)}
                        style={{ padding: '5px 10px', borderRadius: 7, background: 'rgba(239,68,68,0.1)', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Trash2 style={{ width: 11, height: 11 }}/> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Pagination */}
          {obsTotal > LIMIT && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
              <button disabled={obsOffset === 0} onClick={() => loadObs(obsOffset - LIMIT)}
                style={{ padding: '7px 16px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text-muted)', cursor: obsOffset === 0 ? 'not-allowed' : 'pointer', opacity: obsOffset === 0 ? 0.4 : 1, fontSize: 12 }}>← Prev</button>
              <span style={{ padding: '7px 12px', fontSize: 12, color: 'var(--text-muted)' }}>{obsOffset + 1}–{Math.min(obsOffset + LIMIT, obsTotal)} of {obsTotal}</span>
              <button disabled={obsOffset + LIMIT >= obsTotal} onClick={() => loadObs(obsOffset + LIMIT)}
                style={{ padding: '7px 16px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text-muted)', cursor: obsOffset + LIMIT >= obsTotal ? 'not-allowed' : 'pointer', opacity: obsOffset + LIMIT >= obsTotal ? 0.4 : 1, fontSize: 12 }}>Next →</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/* ── AI Tracking: what users ask our AI, across every tab (admin-only) ── */
// Feature names + colours for the source each AI call is logged under.
const AI_FEATURES = {
  'wetlab-agent':     { label: 'Wet Lab',            color: '#0d9488' },
  'ask-water':        { label: 'Ask Water',          color: '#2563eb' },
  'ask-water-public': { label: 'Ask Water',          color: '#2563eb' },
  'param-explainer':  { label: 'Parameter explainer', color: '#7c3aed' },
  'dataset-analyzer': { label: 'Dataset analyzer',   color: '#d97706' },
  'analyze-dataset':  { label: 'Dataset analyzer',   color: '#d97706' },
  'data-explorer':    { label: 'Data explorer',      color: '#0891b2' },
  'research-hub':     { label: 'Research hub',       color: '#db2777' },
  'assistant-widget': { label: 'Assistant widget',   color: '#64748b' },
}
const featureOf = (src) => AI_FEATURES[src] || { label: src || 'unknown', color: '#64748b' }
// Older rows stored a fixed display name instead of the model id. We don't
// know the exact model behind those, so show only the provider.
const LEGACY_PROVIDER = { 'Groq Llama 3.3 70B': 'Groq', 'Gemini Flash': 'Gemini' }
const providerLabel = (p) => LEGACY_PROVIDER[p] || p
// The Dataset analyzer's one-click question buttons (older rows were logged as Ask Water).
const PRESET_QUESTIONS = new Set(['Summarise the key findings.', 'Which parameters are outside safe ranges?', 'Any health or safety concerns in this data?', 'What trends or patterns stand out?'])
const timeAgo = (d) => {
  const t = new Date(d).getTime(); if (!Number.isFinite(t)) return ''
  const s = Math.max(0, (Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

/* Admin-only AI status check: runs GET /wr/ai-health (which sends one tiny
   test message to each configured AI provider) and shows the result. */
function AIStatusCheck() {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const run = () => {
    setBusy(true); setErr('')
    api.get('/wr/ai-health')
      .then(r => setRes(r.data))
      .catch(e => { setRes(null); setErr(e.response?.data?.error || e.message || 'Check failed') })
      .finally(() => setBusy(false))
  }
  const keys = res?.keysPresent || {}
  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 13px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>AI status</span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Sends one short test message to each AI provider with a key set.</span>
        <button onClick={run} disabled={busy} style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#6366f1', background: 'rgba(99,102,241,.08)', border: '1px solid rgba(99,102,241,.2)', borderRadius: 8, padding: '5px 11px', cursor: busy ? 'wait' : 'pointer' }}>
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''}/> {busy ? 'Checking… (up to 15s)' : 'Check AI status'}
        </button>
      </div>
      {err && <div style={{ marginTop: 8, fontSize: 12, color: '#ef4444' }}>{err}</div>}
      {res && (
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text)', lineHeight: 1.5 }}>
          <div style={{ fontWeight: 600 }}>{res.summary}</div>
          {(res.results || []).map(r => (
            <div key={r.provider} style={{ color: r.ok ? '#10b981' : '#ef4444' }}>
              {r.ok ? '✓' : '✗'} {r.provider}{(r.model || res.modelsTried?.[r.provider]) ? ` (${r.model || res.modelsTried[r.provider]})` : ''} · {r.ms} ms{!r.ok && r.error ? ` · ${r.error}` : ''}
            </div>
          ))}
          {res.providerOrder && <div style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 4 }}>Order tried: {res.providerOrder.join(' → ')}</div>}
          {res.usage && (
            <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'rgba(127,127,127,.07)', fontSize: 11.5, lineHeight: 1.6 }}>
              <div style={{ fontWeight: 700 }}>Usage today ({res.usage.day}, UTC)</div>
              <div>All AI features: <strong>{res.usage.globalUsed ?? '?'}</strong>{res.usage.limits?.global ? ` of ${res.usage.limits.global} shared daily budget` : ' (no shared cap)'}</div>
              <div style={{ color: 'var(--text-muted)' }}>Per person per day: Ask Water {res.usage.limits?.askUser} (signed in) / {res.usage.limits?.askAnon} (visitors) · Wet Lab 5 drops. Change with AI_* settings on the server.</div>
            </div>
          )}
          {res.providerLimits && Object.keys(res.providerLimits).length > 0 && (
            <div style={{ marginTop: 6, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.55 }}>
              <div style={{ fontWeight: 700, color: 'var(--text)' }}>Limits reported by the providers (from their last reply)</div>
              {Object.entries(res.providerLimits).map(([p, l]) => (
                <div key={p}>{p}: {l.requestsLimit ? `${l.requestsRemaining ?? '?'} of ${l.requestsLimit} requests left` : ''}{l.tokensLimit ? ` · ${l.tokensRemaining ?? '?'} of ${l.tokensLimit} tokens left (per minute)` : ''}{l.status === 429 ? ' · was rate-limited' : ''}</div>
              ))}
            </div>
          )}
          <div style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 4 }}>
            Keys set: {Object.entries(keys).map(([k, v]) => `${k.replace('_API_KEY', '')} ${v ? 'yes' : 'no'}`).join(' · ')}
          </div>
        </div>
      )}
    </div>
  )
}

function AIAnswer({ text }) {
  const [open, setOpen] = useState(false)
  const long = String(text).length > 420
  return (
    <div>
      <div style={{ position: 'relative', maxHeight: open || !long ? 'none' : 150, overflow: 'hidden', fontSize: 12.5, color: 'var(--text)', lineHeight: 1.55 }}>
        <MarkdownLite text={text}/>
        {long && !open && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 46, background: 'linear-gradient(transparent, var(--card-bg))' }}/>}
      </div>
      {long && (
        <button onClick={() => setOpen(o => !o)} style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#6366f1', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
          {open ? 'Show less' : 'Show full answer'}
        </button>
      )}
    </div>
  )
}

function AIEntry({ r }) {
  const [showPrompt, setShowPrompt] = useState(false)
  const f = featureOf(r.kind === 'auto' ? 'param-explainer' : r.source)
  const isAuto = r.kind === 'auto'
  // Rows without a person: 'expired' = a sign-in was sent but had expired;
  // no user and no saved answer = an older entry (the old code never recorded
  // who asked); no user with an answer = no sign-in was sent at all (a direct
  // call to the AI endpoint, e.g. a developer test), not a site visitor.
  const who = r.display_name || r.username || (
    r.user_id === 'expired' ? 'Signed-in user (session had expired)'
    : r.user_id ? 'User ' + r.user_id
    : r.response == null && !r.ok ? 'No user recorded (AI failed before this was fixed)'
    : r.response == null ? 'User not recorded (older entry)'
    : 'No sign-in sent (direct API call / test)')
  const isPreset = PRESET_QUESTIONS.has(String(r.prompt || '').trim())
  const chip = (bg, fg, text, title) => (
    <span title={title} style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: bg, color: fg, whiteSpace: 'nowrap' }}>{text}</span>
  )
  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
      {/* meta */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '9px 13px', borderBottom: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)' }}>
        {chip(f.color + '1f', f.color, f.label)}
        {isPreset && chip('rgba(100,116,139,.14)', '#64748b', 'Preset button', 'One of the one-click question buttons, not typed by the person')}
        {r.label === 'Developer test' && chip('rgba(234,88,12,.12)', '#ea580c', 'Developer test', 'Sent while testing answer quality, not by a user')}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 18, height: 18, borderRadius: '50%', background: r.user_id ? '#6366f1' : 'var(--border)', color: '#fff', fontSize: 9.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{r.user_id ? String(who)[0].toUpperCase() : '?'}</span>
          <span style={{ color: 'var(--text)', fontWeight: 600 }}>{isAuto ? (r.user_id && r.user_id !== 'expired' ? who : 'Opened by a user') : r.label === 'Developer test' ? 'Developer test (no user)' : who}</span>
        </span>
        {r.site && r.site !== 'global' && <span>· 📍 {r.site}</span>}
        <span style={{ marginLeft: 'auto' }} title={new Date(r.created_at).toLocaleString()}>{timeAgo(r.created_at)}</span>
      </div>

      {/* question */}
      <div style={{ padding: '10px 13px 4px' }}>
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-muted)', marginBottom: 3 }}>{isAuto ? 'AUTO EXPLAINER' : 'QUESTION'}</div>
        {isAuto ? (
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{r.label || 'Parameter explainer'}</div>
            <button onClick={() => setShowPrompt(s => !s)} style={{ marginTop: 2, fontSize: 11, color: 'var(--text-muted)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline' }}>
              {showPrompt ? 'Hide the data sent to the AI' : 'Show the data sent to the AI'}
            </button>
            {showPrompt && <pre style={{ marginTop: 6, maxHeight: 260, overflow: 'auto', fontSize: 10.5, lineHeight: 1.45, background: 'rgba(127,127,127,.08)', border: '1px solid var(--border)', borderRadius: 8, padding: 9, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--text)' }}>{r.prompt}</pre>}
          </div>
        ) : (
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{r.prompt || <em style={{ color: 'var(--text-muted)' }}>(empty)</em>}</div>
        )}
      </div>

      {/* answer */}
      <div style={{ margin: '8px 13px 12px', padding: '9px 12px', borderRadius: 10, background: r.ok ? 'rgba(127,127,127,.06)' : 'rgba(239,68,68,.07)', borderLeft: `3px solid ${r.ok ? f.color : '#ef4444'}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em', color: 'var(--text-muted)' }}>ANSWER</span>
          {r.provider && chip('rgba(99,102,241,.1)', '#6366f1', r.provider === 'curated' ? 'Team-written answer' : providerLabel(r.provider), r.provider === 'curated' ? 'Fixed answer written by the SOURCE Water team; no AI call' : 'Model that answered')}
        </div>
        {!r.ok ? (
          <div style={{ fontSize: 12.5, color: '#ef4444', fontWeight: 600 }}>The AI did not answer (all providers failed or timed out).</div>
        ) : r.response ? (
          <AIAnswer text={r.response}/>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>Answer not saved. Answers are only recorded for questions asked after this update.</div>
        )}
      </div>
    </div>
  )
}

function AITrackingPanel() {
  const [rows, setRows] = useState([])
  const [byTab, setByTab] = useState([])
  const [counts, setCounts] = useState({ people: 0, auto: 0, failed: 0, answered: 0 })
  const [total, setTotal] = useState(0)
  const [kind, setKind] = useState('people')
  const [source, setSource] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)
  const LIMIT = 30

  const load = (reset = true) => {
    setLoading(true)
    const off = reset ? 0 : offset
    const params = new URLSearchParams({ limit: LIMIT, offset: off })
    if (kind !== 'all') params.set('kind', kind)
    if (source) params.set('source', source)
    if (q.trim()) params.set('q', q.trim())
    api.get('/admin/ai-prompts?' + params.toString())
      .then(r => {
        const p = r.data?.prompts || []
        setRows(reset ? p : rows.concat(p))
        setTotal(r.data?.total || 0)
        setByTab(r.data?.byTab || [])
        if (r.data?.counts) setCounts(r.data.counts)
        setOffset(off + p.length)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }
  useEffect(() => { load(true) /* eslint-disable-next-line */ }, [kind, source])

  // Merge sources that share a display name (e.g. both Ask Water logs).
  const featureCounts = Object.values(byTab.reduce((acc, b) => {
    const f = featureOf(b.source)
    acc[f.label] = acc[f.label] || { ...f, c: 0, sources: [] }
    acc[f.label].c += Number(b.c); acc[f.label].sources.push(b.source)
    return acc
  }, {})).sort((x, y) => y.c - x.c)

  const Stat = ({ n, label, color }) => (
    <div style={{ flex: '1 1 130px', background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px' }}>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || 'var(--text)', lineHeight: 1.1 }}>{Number(n || 0).toLocaleString()}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{label}</div>
    </div>
  )
  const tabBtn = (key, label, n) => (
    <button key={key} onClick={() => { setKind(key); setSource('') }} style={{
      fontSize: 12.5, fontWeight: 700, padding: '7px 14px', borderRadius: 9, cursor: 'pointer', border: 'none',
      background: kind === key ? 'var(--card-bg)' : 'transparent', color: kind === key ? 'var(--text)' : 'var(--text-muted)',
      boxShadow: kind === key ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
    }}>{label}{n != null && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>{Number(n).toLocaleString()}</span>}</button>
  )

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', margin: 0 }}>AI Tracking</h2>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>admin-only</span>
        <button onClick={() => load(true)} style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: '#6366f1', background: 'rgba(99,102,241,.08)', border: '1px solid rgba(99,102,241,.2)', borderRadius: 8, padding: '5px 11px', cursor: 'pointer' }}>
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''}/> Refresh
        </button>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 14px' }}>What people ask the AI and what it answered. Saved after each answer is sent, so logging never slows the assistant.</p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <Stat n={counts.people} label="Questions from people" color="#2563eb"/>
        <Stat n={counts.auto} label="Auto parameter explainers" color="#7c3aed"/>
        <Stat n={counts.answered} label="With the answer saved"/>
        <Stat n={counts.failed} label="AI did not answer" color={counts.failed ? '#ef4444' : undefined}/>
      </div>

      <AIStatusCheck/>

      <div style={{ display: 'inline-flex', gap: 2, padding: 3, borderRadius: 11, background: 'rgba(127,127,127,.1)', marginBottom: 10 }}>
        {tabBtn('people', 'Questions from people', counts.people)}
        {tabBtn('auto', 'Auto explainers', counts.auto)}
        {tabBtn('all', 'Everything')}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        {kind === 'people' && featureCounts.length > 1 && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button onClick={() => setSource('')} style={{ fontSize: 11.5, fontWeight: 600, padding: '5px 11px', borderRadius: 999, cursor: 'pointer', background: !source ? 'rgba(99,102,241,.14)' : 'var(--card-bg)', color: !source ? '#6366f1' : 'var(--text-muted)', border: '1px solid ' + (!source ? 'rgba(99,102,241,.3)' : 'var(--border)') }}>All features</button>
            {featureCounts.map(f => {
              const on = f.sources.includes(source)
              return (
                <button key={f.label} onClick={() => setSource(f.sources[0])} title={f.sources.length > 1 ? 'Filters the largest log for this feature' : undefined} style={{ fontSize: 11.5, fontWeight: 600, padding: '5px 11px', borderRadius: 999, cursor: 'pointer', background: on ? f.color + '1f' : 'var(--card-bg)', color: on ? f.color : 'var(--text-muted)', border: '1px solid ' + (on ? f.color + '55' : 'var(--border)') }}>
                  {f.label} <span style={{ opacity: .7 }}>{f.c}</span>
                </button>
              )
            })}
          </div>
        )}
        <form onSubmit={e => { e.preventDefault(); load(true) }} style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}/>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search questions, answers or sites… (Enter)"
            style={{ width: '100%', padding: '7px 9px 7px 28px', borderRadius: 8, fontSize: 12, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', boxSizing: 'border-box', outline: 'none' }}/>
        </form>
      </div>

      {loading && rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12 }}><RefreshCw size={14} className="animate-spin"/> Loading…</div>
      ) : rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12 }}>Nothing logged here yet.</div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {rows.map(r => <AIEntry key={r.id} r={r}/>)}
          {rows.length < total && (
            <button onClick={() => load(false)} disabled={loading} style={{ margin: '6px auto 0', display: 'block', fontSize: 12, fontWeight: 600, color: '#6366f1', background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 16px', cursor: 'pointer' }}>
              {loading ? 'Loading…' : `Load more (${rows.length} of ${total.toLocaleString()})`}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Access Control: turn tabs on/off per role, with per-user overrides ── */
function AccessControlPanel() {
  const [data, setData] = useState(null) // { features, roles, rules, overrides }
  const [results, setResults] = useState([]) // server-side user search results
  const [searching, setSearching] = useState(false)
  const [sel, setSel] = useState(null)   // selected user for override
  const [userSearch, setUserSearch] = useState('')
  const [saving, setSaving] = useState('')
  const [audit, setAudit] = useState([])

  const load = () => api.get('/access/admin').then(r => setData(r.data)).catch(() => {})
  const loadAudit = () => api.get('/access/admin/audit', { params: { limit: 30 } }).then(r => setAudit(r.data?.audit || [])).catch(() => {})
  useEffect(() => { load(); loadAudit() }, [])

  // Server-side, debounced user search — never loads the whole users table, so
  // this stays fast at 1,000s of users. Fires only while a query is typed and
  // no user is picked yet.
  useEffect(() => {
    const q = userSearch.trim()
    if (sel || q.length < 1) { setResults([]); setSearching(false); return }
    setSearching(true)
    const t = setTimeout(() => {
      api.get('/access/admin/users', { params: { search: q, limit: 8 } })
        .then(r => setResults(r.data?.users || []))
        .catch(() => setResults([]))
        .finally(() => setSearching(false))
    }, 250)
    return () => clearTimeout(t)
  }, [userSearch, sel])

  if (!data) return <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)', fontSize: 12 }}><RefreshCw size={14} className="animate-spin"/> Loading…</div>

  const ruleMap = {}; data.rules.forEach(r => { ruleMap[r.role + '|' + r.feature] = Number(r.allowed) ? 1 : 0 })
  const roleAllowed = (role, feat) => { const v = ruleMap[role + '|' + feat]; return v == null ? true : !!v }
  const toggleRole = async (role, feat) => {
    const next = !roleAllowed(role, feat)
    setSaving(role + '|' + feat)
    // Optimistic update must write to data.rules itself — ruleMap is rebuilt
    // from data.rules on every render, so mutating the throwaway map didn't
    // stick (the "toggle doesn't move until I leave and come back" bug).
    const rules = data.rules.filter(r => !(r.role === role && r.feature === feat))
    rules.push({ role, feature: feat, allowed: next ? 1 : 0 })
    setData({ ...data, rules })
    try { await api.put('/access/admin/role', { role, feature: feat, allowed: next }); loadAudit() }
    catch { load() } // save failed → re-pull the real state from the server
    setSaving('')
  }

  const ovMap = {}; data.overrides.forEach(o => { ovMap[String(o.user_id) + '|' + o.feature] = Number(o.allowed) ? 1 : 0 })
  const userOv = (uid, feat) => { const v = ovMap[String(uid) + '|' + feat]; return v == null ? null : !!v }
  const setUserOv = async (uid, feat, val) => {
    setSaving('u' + uid + feat)
    // Optimistic, non-mutating: drop any existing override for this (user,
    // feature), then add the new one unless we're resetting to default.
    const overrides = data.overrides.filter(o => !(String(o.user_id) === String(uid) && o.feature === feat))
    if (val !== null) overrides.push({ user_id: String(uid), feature: feat, allowed: val ? 1 : 0 })
    setData({ ...data, overrides })
    try { await api.put('/access/admin/user', { user_id: uid, feature: feat, allowed: val }); loadAudit() }
    catch { load() }
    setSaving('')
  }

  const Toggle = ({ on, onClick, busy }) => (
    <button onClick={onClick} disabled={busy} title={on ? 'Allowed — click to block' : 'Blocked — click to allow'} style={{
      width: 42, height: 23, borderRadius: 20, border: 'none', cursor: busy ? 'wait' : 'pointer', position: 'relative',
      background: on ? '#10b981' : 'var(--border)', transition: 'background .15s', flexShrink: 0,
    }}>
      <span style={{ position: 'absolute', top: 2.5, left: on ? 21 : 2.5, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .15s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }}/>
    </button>
  )

  return (
    <div>
      <div style={{ marginBottom: 6 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Access Control</h2>
        <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '4px 0 0' }}>Turn each tab on or off per role. Changes apply <strong>instantly</strong> — the next page a user opens obeys the new rule. Admins always see everything. A tab with no rule set is on by default.</p>
      </div>

      {/* ROLE MATRIX */}
      <div style={{ overflowX: 'auto', marginTop: 14, border: '1px solid var(--border)', borderRadius: 12 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5, minWidth: 640 }}>
          <thead>
            <tr style={{ background: 'var(--card-bg)' }}>
              <th style={{ textAlign: 'left', padding: '10px 12px', color: 'var(--text-muted)', fontWeight: 600, position: 'sticky', left: 0, background: 'var(--card-bg)' }}>Tab / feature</th>
              {data.roles.map(role => <th key={role} style={{ padding: '10px 8px', color: 'var(--text-muted)', fontWeight: 600, fontSize: 11 }}>{role.replace(' member', '').replace('SOURCE Water team', 'SW Team')}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.features.map(f => (
              <tr key={f.key} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={{ padding: '9px 12px', color: 'var(--text)', fontWeight: 600, position: 'sticky', left: 0, background: 'var(--bg)' }}>{f.label}</td>
                {data.roles.map(role => (
                  <td key={role} style={{ padding: '9px 8px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <Toggle on={roleAllowed(role, f.key)} busy={saving === role + '|' + f.key} onClick={() => toggleRole(role, f.key)}/>
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* PER-USER OVERRIDE */}
      <div style={{ marginTop: 22 }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', margin: '0 0 4px' }}>Override one specific user</h3>
        <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>Search a user to allow or block individual tabs for just them — this beats their role default.</p>
        <div style={{ position: 'relative', maxWidth: 360 }}>
          <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}/>
          <input value={userSearch} onChange={e => setUserSearch(e.target.value)} placeholder="Search users by name or email…"
            style={{ width: '100%', padding: '7px 9px 7px 28px', borderRadius: 8, fontSize: 12, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text)', boxSizing: 'border-box', outline: 'none' }}/>
          {searching && <RefreshCw size={12} className="animate-spin" style={{ position: 'absolute', right: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}/>}
          {!sel && userSearch.trim() && (results.length > 0 || !searching) && (
            <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8, marginTop: 4, zIndex: 5, maxHeight: 220, overflowY: 'auto' }}>
              {results.length === 0 && !searching
                ? <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-muted)' }}>No users found.</div>
                : results.map(u => (
                <div key={u.id} onClick={() => { setSel(u); setUserSearch(u.display_name || u.username) }} style={{ padding: '8px 12px', cursor: 'pointer', fontSize: 12.5, color: 'var(--text)', borderBottom: '1px solid var(--border)' }}>
                  {u.display_name || u.username} <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>· {u.role || 'Community member'}{u.is_admin ? ' · admin' : ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {sel && (
          <div style={{ marginTop: 12, background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <strong style={{ color: 'var(--text)' }}>{sel.display_name || sel.username}</strong>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{sel.role || 'Community member'}{sel.is_admin ? ' · admin (sees everything)' : ''}</span>
              <button onClick={() => { setSel(null); setUserSearch('') }} style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)', background: 'transparent', border: 'none', cursor: 'pointer' }}>✕ close</button>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {data.features.map(f => {
                const ov = userOv(sel.id, f.key)
                const Btn = ({ label, active, color, val }) => (
                  <button onClick={() => setUserOv(sel.id, f.key, val)} style={{ fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 7, cursor: 'pointer',
                    background: active ? color + '20' : 'transparent', color: active ? color : 'var(--text-muted)', border: '1px solid ' + (active ? color + '55' : 'var(--border)') }}>{label}</button>
                )
                return (
                  <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ flex: 1, fontSize: 12.5, color: 'var(--text)' }}>{f.label}</span>
                    <Btn label="Default" active={ov === null} color="#64748b" val={null}/>
                    <Btn label="Allow" active={ov === true} color="#10b981" val={true}/>
                    <Btn label="Block" active={ov === false} color="#ef4444" val={false}/>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* AUDIT LOG — who changed which access, when. Real rows from the DB. */}
      <div style={{ marginTop: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Clock size={14} style={{ color: 'var(--text-muted)' }}/>
          <h3 style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Recent access changes</h3>
          <button onClick={loadAudit} title="Refresh" style={{ marginLeft: 'auto', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><RefreshCw size={13}/></button>
        </div>
        <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>Every change here is logged with who made it and when — a real audit trail.</p>
        {audit.length === 0
          ? <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>No changes logged yet.</div>
          : (
          <div style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
            {audit.map(a => {
              const featLabel = (data.features.find(f => f.key === a.feature) || {}).label || a.feature
              const who = a.admin_name || ('admin #' + a.admin_id)
              const target = a.target_type === 'role' ? a.target : (a.target_name || ('user #' + a.target))
              const verb = a.allowed == null ? 'reset to default' : (Number(a.allowed) ? 'allowed' : 'blocked')
              const color = a.allowed == null ? '#64748b' : (Number(a.allowed) ? '#10b981' : '#ef4444')
              const when = a.created_at ? new Date(a.created_at.replace(' ', 'T') + (String(a.created_at).includes('Z') ? '' : 'Z')) : null
              return (
                <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderTop: '1px solid var(--border)', fontSize: 12 }}>
                  <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: color + '20', color, flexShrink: 0 }}>{verb}</span>
                  <span style={{ color: 'var(--text)' }}>
                    <strong>{featLabel}</strong> for {a.target_type === 'role' ? 'role ' : ''}<strong>{target}</strong>
                  </span>
                  <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: 11, textAlign: 'right', flexShrink: 0 }}>
                    {who}{when ? ' · ' + when.toLocaleString() : ''}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/* ── MAIN ── */
const TABS = [
  { key: 'overview',    label: 'Overview',    icon: BarChart2 },
  { key: 'users',       label: 'Users',       icon: Users },
  { key: 'posts',       label: 'Posts',       icon: MessageSquare },
  { key: 'quizzes',     label: 'Quizzes',     icon: GraduationCap },
  { key: 'database',    label: 'Database',    icon: Database },
  { key: 'alerts',      label: 'Alerts',      icon: AlertTriangle },
  { key: 'sponsors',    label: 'Sponsors',    icon: ImageIcon },
  { key: 'content',     label: 'CMS Content', icon: FileText },
  { key: 'activity',    label: 'Activity Log', icon: Activity },
  { key: 'usage',       label: 'Usage',        icon: Clock },
  { key: 'aitracking',  label: 'AI Tracking', icon: Eye },
  { key: 'access',      label: 'Access Control', icon: Lock },
]

export default function AdminPage() {
  const { user, isAdmin } = useAuth()
  const [tab, setTab] = useState('overview')

  if (!isAdmin) {
    return (
      <div style={{ position: 'relative', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <PageAmbience variant="admin"/>
        <div style={{ textAlign: 'center', zIndex: 1, position: 'relative' }}>
          <ShieldCheck style={{ width: 48, height: 48, color: '#6366f1', margin: '0 auto 16px' }}/>
          <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>Admin Access Required</div>
          <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>You must be an admin to access this page.</div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      <PageAmbience variant="admin"/>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 4px', position: 'relative', zIndex: 1 }}>

        {/* Header */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, background: 'linear-gradient(135deg,#6366f1,#4f46e5)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 16px rgba(99,102,241,0.35)' }}>
              <ShieldCheck style={{ width: 20, height: 20, color: '#fff' }}/>
            </div>
            <div>
              <h1 style={{ fontSize: 20, fontWeight: 900, color: 'var(--text)', margin: 0 }}>Admin Panel</h1>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>NORDIK Institute — SOURCE Water Platform Management</div>
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <PulseDot color="#10b981"/>
              <span style={{ fontSize: 12, color: '#10b981', fontWeight: 600 }}>Live</span>
              <div style={{ height: 14, width: 1, background: 'var(--border)', margin: '0 4px' }}/>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Signed in as <strong style={{ color: 'var(--text)' }}>{user?.display_name || user?.username}</strong></span>
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap', marginBottom: 20, borderBottom: '1px solid var(--border)', paddingBottom: 0 }}>
          {TABS.map(t => (
            <Tab key={t.key} active={tab === t.key} onClick={() => setTab(t.key)} icon={t.icon} label={t.label} badge={t.badge}/>
          ))}
        </div>

        {/* Tab content */}
        {tab === 'overview'  && <OverviewPanel/>}
        {tab === 'users'     && <UsersPanel/>}
        {tab === 'posts'     && <PostsPanel/>}
        {tab === 'quizzes'   && <QuizPanel/>}
        {tab === 'database'  && <DatabasePanel/>}
        {tab === 'alerts'    && <AlertsAdminPanel/>}
        {tab === 'sponsors'  && <SponsorsPanel/>}
        {tab === 'content'   && <ContentPanel/>}
        {tab === 'activity'  && <ActivityPanel/>}
        {tab === 'usage'     && <UsagePanel/>}
        {tab === 'aitracking' && <AITrackingPanel/>}
        {tab === 'access'     && <AccessControlPanel/>}
      </div>

      <style>{`
        @keyframes ping {
          75%, 100% { transform: scale(2); opacity: 0; }
        }
      `}</style>
    </div>
  )
}
