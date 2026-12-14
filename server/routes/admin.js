const router = require('express').Router()
const db = require('../db/connection')
const { requireAuth, requireAdmin } = require('../middleware/auth')
const upload = require('../middleware/upload')

// GET /api/admin/stats
// Single query: collapses 10 COUNT(*)s into ONE round-trip so the pg pool
// only consumes one client per request (was 10 — exhausted Supabase pooler).
// GET /api/admin/activity-series — REAL daily counts for the last N days,
// powering the Overview chart. Computed in JS from row timestamps so it works
// on both Postgres and SQLite. No fabricated data.
router.get('/activity-series', requireAuth, requireAdmin, async (req, res) => {
  try {
    const days = Math.min(90, Math.max(7, parseInt(req.query.days) || 30))
    const since = new Date(Date.now() - (days - 1) * 86400000)
    since.setHours(0, 0, 0, 0)
    const sinceISO = since.toISOString()
    const [users, obs] = await Promise.all([
      db.all('SELECT created_at FROM users WHERE created_at >= ?', [sinceISO]).catch(() => []),
      db.all('SELECT observed_at FROM observations WHERE observed_at >= ?', [sinceISO]).catch(() => []),
    ])
    // Build an ordered bucket per day
    const buckets = []
    const idx = {}
    for (let i = 0; i < days; i++) {
      const d = new Date(since.getTime() + i * 86400000).toISOString().slice(0, 10)
      idx[d] = i; buckets.push({ day: d, users: 0, obs: 0 })
    }
    const bump = (rows, key, field) => rows.forEach(r => {
      const v = r[key]; if (!v) return
      const d = new Date(v).toISOString().slice(0, 10)
      if (idx[d] != null) buckets[idx[d]][field]++
    })
    bump(users, 'created_at', 'users')
    bump(obs, 'observed_at', 'obs')
    res.json({ days: buckets })
  } catch (e) {
    console.error('[admin/activity-series]', e.message)
    res.json({ days: [] })
  }
})

// GET /api/admin/stats
router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  try {
    const row = await db.get(`
      SELECT
        (SELECT COUNT(*) FROM users)                                                    AS total_users,
        (SELECT COUNT(*) FROM users WHERE last_login > NOW() - INTERVAL '7 days')       AS active_users,
        (SELECT COUNT(*) FROM posts)                                                    AS total_posts,
        (SELECT COUNT(*) FROM observations)                                             AS total_observations,
        (SELECT COUNT(*) FROM sites)                                                    AS total_sites,
        (SELECT COUNT(*) FROM quiz_attempts)                                            AS total_quiz_attempts,
        (SELECT COUNT(*) FROM alerts WHERE active=1)                                    AS active_alerts,
        (SELECT COUNT(*) FROM resources)                                                AS total_resources,
        (SELECT COUNT(*) FROM direct_messages)                                          AS total_messages,
        (SELECT COUNT(*) FROM users WHERE created_at::date = CURRENT_DATE)              AS new_users_today
    `, [])
    res.json({
      total_users: parseInt(row?.total_users ?? 0),
      active_users: parseInt(row?.active_users ?? 0),
      total_posts: parseInt(row?.total_posts ?? 0),
      total_observations: parseInt(row?.total_observations ?? 0),
      total_sites: parseInt(row?.total_sites ?? 0),
      total_quiz_attempts: parseInt(row?.total_quiz_attempts ?? 0),
      active_alerts: parseInt(row?.active_alerts ?? 0),
      total_resources: parseInt(row?.total_resources ?? 0),
      total_messages: parseInt(row?.total_messages ?? 0),
      new_users_today: parseInt(row?.new_users_today ?? 0),
    })
  } catch (err) {
    console.error('[admin/stats]', err.message)
    res.status(503).json({ error: 'stats unavailable' })
  }
})

// GET /api/admin/public-stats
// Unauthenticated — powers the landing page counters AND the logged-in
// dashboard KPIs for non-admin users. Only COUNT(*) reads, no PII leak.
// Returns both the short-name keys (sites/samples/members) the landing
// page uses AND the total_* keys the dashboard uses, so callers don't
// have to translate.
router.get('/public-stats', async (req, res) => {
  try {
    const row = await db.get(`
      SELECT
        (SELECT COUNT(*) FROM sites)                   AS sites,
        (SELECT COUNT(*) FROM observations)            AS samples,
        (SELECT COUNT(*) FROM users)                   AS members,
        (SELECT COUNT(*) FROM quiz_attempts)           AS quiz_attempts,
        (SELECT COUNT(*) FROM alerts WHERE active=1)   AS active_alerts
    `, [])
    const sites = parseInt(row?.sites ?? 0)
    const samples = parseInt(row?.samples ?? 0)
    const members = parseInt(row?.members ?? 0)
    res.json({
      // short-name keys (landing page)
      sites, samples, members,
      // total_* keys (dashboard) — same numbers, alternate field names
      total_sites: sites,
      total_observations: samples,
      total_users: members,
      total_quiz_attempts: parseInt(row?.quiz_attempts ?? 0),
      active_alerts: parseInt(row?.active_alerts ?? 0),
    })
  } catch (err) {
    console.error('[admin/public-stats]', err.message)
    res.status(503).json({ error: 'stats unavailable' })
  }
})

// GET /api/admin/activity-log
router.get('/activity-log', requireAuth, requireAdmin, async (req, res) => {
  const { limit = 50, offset = 0, user_id } = req.query
  let query = 'SELECT al.*, u.username, u.display_name FROM activity_log al LEFT JOIN users u ON al.user_id=u.id'
  const params = []
  if (user_id) { query += ' WHERE al.user_id=?'; params.push(user_id) }
  query += ' ORDER BY al.created_at DESC LIMIT ? OFFSET ?'
  params.push(parseInt(limit), parseInt(offset))
  const [logs, totalRow] = await Promise.all([
    db.all(query, params),
    user_id
      ? db.get('SELECT COUNT(*) as c FROM activity_log WHERE user_id=?', [user_id])
      : db.get('SELECT COUNT(*) as c FROM activity_log', []),
  ])
  res.json({ logs, total: parseInt(totalRow?.c ?? 0) })
})

// GET /api/admin/ai-prompts — what users are asking our AI, across every tab.
// Admin-only. Returns a recent feed plus lightweight aggregates (by tab, by
// day, and the busiest users) so we can see demand at a glance.
router.get('/ai-prompts', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { limit = 50, offset = 0, source, q, kind } = req.query
    // "auto" = prompts the app builds by itself (the parameter explainer).
    // Older rows were all logged as Ask Water, so we also recognise them by
    // their fixed "Parameter:" opening line. Everything else was typed or
    // clicked by a person.
    // 'kind' is stored per row (indexed) — see utils/aiLog.js + schema backfill.
    const AUTO = `(p.kind = 'auto')`
    // Rows written by an older server copy (e.g. while a deploy rolls over)
    // have no kind yet — tag them now so every count below includes them.
    // Uses the kind index, so it is a no-op lookup when nothing is missing.
    await db.run(`UPDATE ai_prompts SET kind = CASE WHEN source = 'param-explainer' OR prompt LIKE 'Parameter:%' THEN 'auto' ELSE 'people' END WHERE kind IS NULL`, []).catch(() => {})
    let where = 'WHERE 1=1'
    const params = []
    if (source) { where += ' AND p.source = ?'; params.push(source) }
    if (kind === 'auto') where += ` AND ${AUTO}`
    if (kind === 'people') where += ` AND p.kind = 'people'`
    if (q) {
      where += ' AND (p.prompt LIKE ? OR p.label LIKE ? OR p.response LIKE ? OR p.site LIKE ?)'
      const like = '%' + q + '%'
      params.push(like, like, like, like)
    }

    const feedSql = `SELECT p.id, p.user_id, p.source, p.prompt, p.provider, p.ok, p.site, p.created_at,
                            p.response, p.label, p.kind,
                            u.username, u.display_name
                     FROM ai_prompts p LEFT JOIN users u ON CAST(u.id AS TEXT) = p.user_id
                     ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
    const [feed, totalRow, byTab, kinds, answered] = await Promise.all([
      db.all(feedSql, [...params, Math.min(200, parseInt(limit) || 50), parseInt(offset) || 0]),
      db.get(`SELECT COUNT(*) as c FROM ai_prompts p ${where}`, params),
      db.all(`SELECT p.source, COUNT(*) as c FROM ai_prompts p WHERE NOT ${AUTO} GROUP BY p.source ORDER BY c DESC`, []),
      db.get(`SELECT SUM(CASE WHEN ${AUTO} THEN 1 ELSE 0 END) as auto, SUM(CASE WHEN ${AUTO} THEN 0 ELSE 1 END) as people,
                     SUM(CASE WHEN p.ok = 0 THEN 1 ELSE 0 END) as failed FROM ai_prompts p`, []),
      // (At millions of rows these counts become the slow part; add a
      //  retention policy or a daily rollup table at that point.)
      db.get(`SELECT COUNT(*) as c FROM ai_prompts p WHERE p.response IS NOT NULL`, []),
    ])

    // Older rows have no label: derive one from the explainer's fixed
    // "Parameter: …" / "Site: …" lines so the feed reads "pH · Brady Beach".
    const prompts = feed.map(r => {
      const isAuto = r.kind === 'auto' || r.source === 'param-explainer' || /^Parameter:/.test(r.prompt || '')
      let label = r.label
      if (!label && isAuto) {
        const param = /^Parameter:\s*([^\n(]+)/.exec(r.prompt || '')?.[1]?.trim()
        const site = /\nSite:\s*([^\n]+?)(?:\s*\(id [^)]*\))?\s*(?:\n|$)/.exec(r.prompt || '')?.[1]?.trim()
        label = [param, site].filter(Boolean).join(' · ') || null
      }
      return { ...r, kind: isAuto ? 'auto' : 'people', label }
    })

    res.json({
      prompts,
      total: parseInt(totalRow?.c ?? 0),
      byTab,
      counts: {
        people: parseInt(kinds?.people ?? 0),
        auto: parseInt(kinds?.auto ?? 0),
        failed: parseInt(kinds?.failed ?? 0),
        answered: parseInt(answered?.c ?? 0),
      },
    })
  } catch (e) {
    console.error('[admin/ai-prompts]', e.message)
    res.status(500).json({ error: 'Could not load AI prompts.' })
  }
})

// GET /PUT /api/admin/settings
router.get('/settings', requireAuth, requireAdmin, async (req, res) => {
  const settings = await db.all('SELECT * FROM site_settings', [])
  const obj = {}
  settings.forEach(s => { try { obj[s.key] = JSON.parse(s.value) } catch { obj[s.key] = s.value } })
  res.json(obj)
})

router.put('/settings', requireAuth, requireAdmin, async (req, res) => {
  const updates = req.body
  for (const [k, v] of Object.entries(updates)) {
    await db.run(
      `INSERT INTO site_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value`,
      [k, JSON.stringify(v)]
    )
  }
  await db.run('INSERT INTO activity_log (user_id,action,target_type) VALUES (?,?,?)',
    [req.user.id, 'updated_settings', 'settings'])
  res.json({ success: true })
})

// Sponsors CRUD
router.get('/sponsors', requireAuth, requireAdmin, async (req, res) => {
  const active = req.query.active === 'true'
  const sponsors = active
    ? await db.all(`SELECT * FROM sponsors WHERE status='active' ORDER BY tier DESC`, [])
    : await db.all('SELECT * FROM sponsors ORDER BY created_at DESC', [])
  res.json(sponsors.map(s => ({ ...s, placement: s.placement ? JSON.parse(s.placement) : [] })))
})

router.post('/sponsors', requireAuth, requireAdmin, upload.single('logo'), async (req, res) => {
  const { name, website_url, tagline, tier, placement, status, start_date, end_date, custom_html } = req.body
  const logo = req.file ? `/uploads/images/${req.file.filename}` : null
  const { lastInsertRowid } = await db.run(
    'INSERT INTO sponsors (name,website_url,logo_path,tagline,tier,placement,status,start_date,end_date,custom_html) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [name, website_url, logo, tagline, tier, JSON.stringify(placement || []), status || 'active', start_date, end_date, custom_html])
  res.json(await db.get('SELECT * FROM sponsors WHERE id=?', [lastInsertRowid]))
})

router.put('/sponsors/:id', requireAuth, requireAdmin, upload.single('logo'), async (req, res) => {
  const { name, website_url, tagline, tier, placement, status, start_date, end_date } = req.body
  const logo = req.file ? `/uploads/images/${req.file.filename}` : undefined
  const updates = ['name=?', 'website_url=?', 'tagline=?', 'tier=?', 'placement=?', 'status=?', 'start_date=?', 'end_date=?']
  const vals = [name, website_url, tagline, tier, JSON.stringify(placement || []), status, start_date, end_date]
  if (logo) { updates.push('logo_path=?'); vals.push(logo) }
  vals.push(req.params.id)
  await db.run(`UPDATE sponsors SET ${updates.join(',')} WHERE id=?`, vals)
  res.json(await db.get('SELECT * FROM sponsors WHERE id=?', [req.params.id]))
})

router.delete('/sponsors/:id', requireAuth, requireAdmin, async (req, res) => {
  await db.run('DELETE FROM sponsors WHERE id=?', [req.params.id])
  res.json({ success: true })
})

// Alerts CRUD
router.get('/alerts', requireAuth, async (req, res) => {
  const alerts = await db.all(`SELECT a.*, s.name as site_name FROM alerts a LEFT JOIN sites s ON a.site_id=s.id ORDER BY a.created_at DESC`, [])
  res.json({ alerts })
})

router.post('/alerts', requireAuth, requireAdmin, async (req, res) => {
  const { title, site_id, parameter, current_value, threshold_value, severity, message, type } = req.body
  const { lastInsertRowid } = await db.run(
    'INSERT INTO alerts (site_id,parameter,current_value,threshold_value,severity,message,created_by) VALUES (?,?,?,?,?,?,?)',
    [site_id || null, parameter || title || 'General Alert', current_value || null,
      threshold_value || null, severity || 'medium', message || title || '', req.user.id])
  res.json({ alert: await db.get('SELECT * FROM alerts WHERE id=?', [lastInsertRowid]) })
})

router.put('/alerts/:id', requireAuth, requireAdmin, async (req, res) => {
  const { active, severity, message } = req.body
  await db.run('UPDATE alerts SET active=?,severity=?,message=? WHERE id=?', [active ? 1 : 0, severity, message, req.params.id])
  res.json(await db.get('SELECT * FROM alerts WHERE id=?', [req.params.id]))
})

router.delete('/alerts/:id', requireAuth, requireAdmin, async (req, res) => {
  await db.run('DELETE FROM alerts WHERE id=?', [req.params.id])
  res.json({ success: true })
})

// Notifications
router.get('/notifications', requireAuth, async (req, res) => {
  const notifs = await db.all('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 30', [req.user.id])
  res.json(notifs)
})

router.put('/notifications/read', requireAuth, async (req, res) => {
  await db.run('UPDATE notifications SET read=1 WHERE user_id=?', [req.user.id])
  res.json({ success: true })
})

module.exports = router
