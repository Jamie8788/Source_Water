// ── Activity tracking: sessions and time on each tab, kept small ────────────
//
// What is stored (and nothing else):
//   user_sessions    one row per app session: who, when it started, when it
//                    was last active, active seconds, pages opened, and a
//                    coarse device label ("mobile · Chrome").
//   page_time_daily  one row per user per day per tab: views and active seconds.
//   activity_log     a "login"/"logout" row when someone signs in or out.
//
// Not stored: URLs with ids or queries, IP addresses, clicks, keystrokes or
// anything typed. Paths are only kept if they are one of the app's own pages
// (otherwise "other"). Rows older than ACTIVITY_RETENTION_DAYS (default 400)
// are deleted daily.
//
// Cost: the browser sends one small "beat" per minute while someone is
// actively using the app (none while the tab is hidden or idle), each beat
// is one UPDATE plus one upsert per tab used. Plain SQL that works on both
// Postgres (Supabase) and SQLite, so it moves to any host unchanged.
const express = require('express')
const router = express.Router()
const db = require('../db/connection')
const { requireAuth, requireAdmin } = require('../middleware/auth')

const PAGES = new Set([
  '/dashboard', '/quick-actions', '/ask-water', '/monitoring', '/map', '/alerts', '/social', '/resources', '/quiz',
  '/quiz-admin', '/games', '/explorer', '/ai-lab', '/weather', '/research', '/methods', '/projects', '/reports',
  '/analysis', '/geoanalytics', '/profile', '/admin', '/about/storyline', '/about/this-platform', '/about/collaborators',
])
function cleanPath(p) {
  const s = String(p || '').toLowerCase().split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  if (PAGES.has(s)) return s
  const two = s.split('/').slice(0, 3).join('/')
  if (PAGES.has(two)) return two
  const one = '/' + (s.split('/')[1] || '')
  return PAGES.has(one) ? one : 'other'
}
const cleanDevice = (d) => String(d || '').replace(/[^\w ·.-]/g, '').slice(0, 40) || null
const cleanSid = (s) => (/^[a-z0-9-]{8,64}$/i.test(String(s || '')) ? String(s) : null)
const today = () => new Date().toISOString().slice(0, 10)

// In-memory bookkeeping (per server instance): when each session last sent a
// beat (a session can't report more active time than has actually passed),
// and one login/logout row per user per minute.
const lastBeat = new Map(), lastEvent = new Map()
setInterval(() => { const cut = Date.now() - 10 * 60 * 1000; for (const m of [lastBeat, lastEvent]) for (const [k, t] of m) if (t < cut) m.delete(k) }, 5 * 60 * 1000).unref()

// POST /api/activity/beat  { sid, device, pages:[{path, seconds, views}], event?: 'signed_in'|'signed_out' }
router.post('/beat', requireAuth, async (req, res) => {
  res.json({ ok: true }) // never make the browser wait on analytics
  try {
    const uid = req.user.id
    const now = Date.now()
    const { event } = req.body || {}
    if ((event === 'signed_in' || event === 'signed_out') && (now - (lastEvent.get(uid + event) || 0)) > 60000) {
      lastEvent.set(uid + event, now)
      await db.run('INSERT INTO activity_log (user_id,action,target_type,details) VALUES (?,?,?,?)',
        [uid, event === 'signed_in' ? 'login' : 'logout', 'user', event === 'signed_in' ? 'Signed in' : 'Signed out'])
    }
    const sid = cleanSid(req.body?.sid)
    if (!sid) return
    const prev = lastBeat.get(sid) || 0
    lastBeat.set(sid, now)
    // Seconds this beat may claim: the real time since this session's last
    // beat (+10 s for timer slack), never more than 5 minutes.
    const budget = prev ? Math.min(300, Math.round((now - prev) / 1000) + 10) : 300

    // Merge, validate and clamp.
    const merged = {}
    for (const p of (Array.isArray(req.body.pages) ? req.body.pages : []).slice(0, 20)) {
      const path = cleanPath(p?.path)
      const s = Math.max(0, Math.min(300, Math.round(Number(p?.seconds) || 0)))
      const v = Math.max(0, Math.min(20, Math.round(Number(p?.views) || 0)))
      merged[path] = merged[path] || { s: 0, v: 0 }
      merged[path].s += s; merged[path].v += v
    }
    let secs = 0, views = 0
    for (const m of Object.values(merged)) { secs += m.s; views += m.v }
    if (secs > budget) { // scale every tab down to fit the budget
      const k = budget / secs
      secs = 0
      for (const m of Object.values(merged)) { m.s = Math.floor(m.s * k); secs += m.s }
    }
    const iso = new Date(now).toISOString()
    const ended = event === 'signed_out' ? iso : null

    const upd = await db.run(
      'UPDATE user_sessions SET last_seen_at = ?, seconds = seconds + ?, pages = pages + ?, ended_at = COALESCE(?, ended_at) WHERE session_key = ? AND user_id = ?',
      [iso, secs, views, ended, sid, String(uid)])
    if (!upd.changes) {
      await db.run(
        'INSERT INTO user_sessions (session_key, user_id, started_at, last_seen_at, seconds, pages, device, ended_at) VALUES (?,?,?,?,?,?,?,?)',
        [sid, String(uid), iso, iso, secs, views, cleanDevice(req.body.device), ended]
      ).catch(() => db.run( // two beats raced to create it
        'UPDATE user_sessions SET last_seen_at = ?, seconds = seconds + ?, pages = pages + ? WHERE session_key = ? AND user_id = ?',
        [iso, secs, views, sid, String(uid)]))
    }
    const day = today()
    for (const [path, m] of Object.entries(merged)) {
      if (!m.s && !m.v) continue
      await db.run(
        `INSERT INTO page_time_daily (user_id, day, path, views, seconds) VALUES (?,?,?,?,?)
         ON CONFLICT (user_id, day, path) DO UPDATE SET views = page_time_daily.views + excluded.views, seconds = page_time_daily.seconds + excluded.seconds`,
        [String(uid), day, path, m.v, m.s])
    }
  } catch (e) {
    console.error('[activity] beat failed (non-fatal):', e.message)
  }
})

// ── Admin views ─────────────────────────────────────────────────────────────
const sinceDays = (n) => new Date(Date.now() - n * 86400000)

// GET /api/activity/admin/summary?days=30
router.get('/admin/summary', requireAuth, requireAdmin, async (req, res) => {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365)
    const sinceIso = sinceDays(days).toISOString()
    const sinceDay = sinceIso.slice(0, 10)
    const [tot, sess, tabs, people, daily] = await Promise.all([
      db.get('SELECT COUNT(DISTINCT user_id) AS users, COALESCE(SUM(seconds),0) AS seconds, COALESCE(SUM(views),0) AS views FROM page_time_daily WHERE day >= ?', [sinceDay]),
      db.get('SELECT COUNT(*) AS sessions, COALESCE(AVG(seconds),0) AS avg_seconds FROM user_sessions WHERE started_at >= ?', [sinceIso]),
      db.all(`SELECT path, SUM(views) AS views, SUM(seconds) AS seconds, COUNT(DISTINCT user_id) AS users
              FROM page_time_daily WHERE day >= ? GROUP BY path ORDER BY SUM(seconds) DESC`, [sinceDay]),
      db.all(`SELECT s.user_id, u.username, u.display_name, COUNT(*) AS sessions, SUM(s.seconds) AS seconds,
                     MAX(s.last_seen_at) AS last_seen, MIN(s.started_at) AS first_seen
              FROM user_sessions s LEFT JOIN users u ON CAST(u.id AS TEXT) = s.user_id
              WHERE s.started_at >= ? GROUP BY s.user_id, u.username, u.display_name
              ORDER BY MAX(s.last_seen_at) DESC LIMIT 300`, [sinceIso]),
      db.all(`SELECT day, COUNT(DISTINCT user_id) AS users, SUM(seconds) AS seconds FROM page_time_daily
              WHERE day >= ? GROUP BY day ORDER BY day`, [sinceDay]),
    ])
    res.json({ days, totals: { ...tot, ...sess }, tabs, people, daily })
  } catch (e) {
    console.error('[activity] summary:', e.message)
    res.status(500).json({ error: 'Could not load usage' })
  }
})

// GET /api/activity/admin/user/:id — one person's recent sessions and tabs
router.get('/admin/user/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const uid = String(req.params.id)
    const sinceDay = sinceDays(90).toISOString().slice(0, 10)
    const [sessions, tabs, logins] = await Promise.all([
      db.all('SELECT started_at, last_seen_at, ended_at, seconds, pages, device FROM user_sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT 40', [uid]),
      db.all('SELECT path, SUM(views) AS views, SUM(seconds) AS seconds, MAX(day) AS last_day FROM page_time_daily WHERE user_id = ? AND day >= ? GROUP BY path ORDER BY SUM(seconds) DESC', [uid, sinceDay]),
      db.all("SELECT action, created_at FROM activity_log WHERE CAST(user_id AS TEXT) = ? AND action IN ('login','logout') ORDER BY created_at DESC LIMIT 20", [uid]),
    ])
    res.json({ sessions, tabs, logins })
  } catch (e) {
    console.error('[activity] user:', e.message)
    res.status(500).json({ error: 'Could not load this user' })
  }
})

// Daily cleanup so the tables never grow without bound.
const RETAIN = Math.max(30, parseInt(process.env.ACTIVITY_RETENTION_DAYS, 10) || 400)
function cleanup() {
  const cut = sinceDays(RETAIN).toISOString()
  db.run('DELETE FROM user_sessions WHERE last_seen_at < ?', [cut]).catch(() => {})
  db.run('DELETE FROM page_time_daily WHERE day < ?', [cut.slice(0, 10)]).catch(() => {})
}
setTimeout(cleanup, 60 * 1000).unref()
setInterval(cleanup, 24 * 3600 * 1000).unref()

module.exports = router
