/**
 * Water Rangers API Proxy
 * Forwards requests to data.waterrangers.com to avoid CORS issues
 * API key stored server-side for security
 */
const router = require('express').Router()
const rateLimit = require('express-rate-limit')
const db = require('../db/connection')
const { requireAuth, requireAdmin } = require('../middleware/auth')
const { logAiPrompt } = require('../utils/aiLog')
const llm = require('../utils/llm')
const { buildSiteBrief } = require('../utils/wrSiteBrief')
const { makeCache, clampMessages, usageToday, reserve: reserveGlobal, isAdmin } = require('../utils/aiGuard')
const WR_PARAMS = require('../data/wrParameters.json').parameters
const { loadSnapshot, saveSnapshot } = require('../utils/wrSnapshot')

const WR_BASE = 'https://data.waterrangers.com'
const API_KEY = process.env.WATERRANGERS_API_KEY || process.env.VITE_WATERRANGERS_API_KEY

// ── AI GUARDRAIL (WetLab / Research-AI tab ONLY) ────────────────────────────
// A universal per-USER daily cap so 500 users can't run up an AI bill. The
// count lives in Postgres (table ai_usage), keyed by the logged-in user id —
// NOT the browser and NOT the IP. That means it holds across every tab, device,
// browser and network the same account signs in from, and survives instance
// restarts. The AI Lab is login-gated, so every caller has a real user id.
// Configurable via AI_DAILY_LIMIT (default 5). Provider-agnostic: the same
// guardrail protects free AI today and paid AI later — only AI_DAILY_LIMIT /
// AI_PROVIDER change. Applies ONLY to POST /api/wr/agent.
const AI_DAILY_LIMIT = parseInt(process.env.AI_DAILY_LIMIT || '5', 10)
const AI_LIMIT_MSG = `💧 You've used all ${AI_DAILY_LIMIT} of your daily drops (AI research questions). This limit keeps the assistant free and fast for everyone. The Charts, Trends and Anomaly tabs still work with no limit — your drops refill tomorrow.`

const utcDay = () => new Date().toISOString().slice(0, 10)

// Atomically reserve one drop for this user today. Returns { allowed, count,
// remaining, limit }. The ON CONFLICT ... WHERE count < limit makes the check
// and increment a single atomic statement, so concurrent tabs can't slip past.
async function reserveDrop(userId, limit = AI_DAILY_LIMIT) {
  const date = utcDay()
  const row = await db.get(
    `INSERT INTO ai_usage (user_id, usage_date, count) VALUES (?, ?, 1)
     ON CONFLICT (user_id, usage_date)
       DO UPDATE SET count = ai_usage.count + 1
       WHERE ai_usage.count < ?
     RETURNING count`,
    [String(userId), date, limit]
  )
  if (row && row.count != null) {
    return { allowed: true, count: row.count, remaining: Math.max(0, limit - row.count), limit }
  }
  // No row returned → already at the cap. Read current count for display.
  const cur = await db.get(`SELECT count FROM ai_usage WHERE user_id = ? AND usage_date = ?`, [String(userId), date])
  return { allowed: false, count: cur?.count ?? limit, remaining: 0, limit }
}

// Give a drop back — used when the AI itself fails, so an outage never costs
// the user one of their daily questions.
async function refundDrop(userId) {
  try {
    await db.run(`UPDATE ai_usage SET count = CASE WHEN count > 0 THEN count - 1 ELSE 0 END WHERE user_id = ? AND usage_date = ?`,
      [String(userId), utcDay()])
  } catch (e) { console.log('[WR Agent] refundDrop failed:', e.message) }
}

// Simple in-memory cache (5 min TTL)
const cache = new Map()
const TTL = 5 * 60 * 1000

// Global circuit breaker — when WR returns 429 with a
// "next_request_allowed_at" timestamp, BACKGROUND callers (bulk
// locations loader, ownership enrichment) honor it so we don't burn
// the rest of our quota with retries that are guaranteed to fail.
//
// IMPORTANT: user-initiated requests (a click on a single site for
// observations, a search on a specific site) are NOT blocked by the
// breaker. The user paid the click; they deserve a real attempt and
// a real error message. Otherwise the whole app appears broken every
// time a background job exhausts the rate limit.
let wrRateLimitedUntil = 0

async function wrFetch(endpoint, query = {}, opts = {}) {
  if (!API_KEY) throw new Error('WATERRANGERS_API_KEY not set')
  const { respectBreaker = false } = opts

  // Background jobs short-circuit when the breaker is open. User
  // requests fall through and try the API directly.
  if (respectBreaker && wrRateLimitedUntil > Date.now()) {
    const waitMs = wrRateLimitedUntil - Date.now()
    throw new Error(`Water Rangers 429: rate-limited for another ${Math.ceil(waitMs / 1000)}s`)
  }

  const url = new URL(`${WR_BASE}${endpoint}`)
  url.searchParams.set('api_key', API_KEY)
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v)
  })

  const cacheKey = url.toString()
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < TTL) return cached.data

  // Request de-duplication: if an identical fetch is ALREADY in flight (e.g.
  // 100 users click into the same dataset at the same moment), don't fire 100
  // requests at Water Rangers — everyone waits on the one already running. This
  // protects every WR endpoint (dataset detail, observations, locations…) from
  // a self-inflicted burst and from tripping WR's rate limit. In-memory only,
  // so it carries to any host unchanged.
  const pending = inFlightFetches.get(cacheKey)
  if (pending) return pending

  const p = doWrFetch(url, cacheKey)
  inFlightFetches.set(cacheKey, p)
  try { return await p }
  finally { inFlightFetches.delete(cacheKey) }
}

// Map of URL -> in-progress fetch promise, used by the de-dup logic above.
const inFlightFetches = new Map()

// The actual network call + cache write, split out so wrFetch can de-dupe it.
async function doWrFetch(url, cacheKey) {
  const res = await fetch(url.toString())
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    // Parse next_request_allowed_at and trip the circuit breaker so
    // future BACKGROUND callers stop hammering the API. User requests
    // ignore the breaker, so they'll keep going (they may also see
    // 429 — that's an honest signal to the user, not noise).
    if (res.status === 429) {
      try {
        const j = JSON.parse(text)
        if (j?.next_request_allowed_at) {
          const t = new Date(j.next_request_allowed_at).getTime()
          if (Number.isFinite(t) && t > Date.now()) {
            wrRateLimitedUntil = t
            console.log(`[WR] rate-limit circuit OPEN until ${j.next_request_allowed_at} (${Math.ceil((t - Date.now())/1000)}s)`)
          }
        }
      } catch { /* fall through with raw text */ }
    }
    throw new Error(`Water Rangers ${res.status}: ${text || res.statusText}`)
  }

  const data = await res.json()
  cache.set(cacheKey, { data, ts: Date.now() })
  return data
}

// Convenience helper for background callers that should pause on 429.
const wrFetchBackground = (endpoint, query) => wrFetch(endpoint, query, { respectBreaker: true })

// ── Bulk store: serve a whole WR collection FAST at any scale ────────────────
// The datasets and organizations lists change rarely (an org adds a dataset now
// and then — not second-to-second), but the naive path made the browser fetch
// them one 10–20s page at a time, so 500+ datasets took 1–2 minutes. This
// factory fixes that the way a backend that expects 5,000 concurrent users
// should:
//   • ONE long-lived in-memory copy of the full list (TTL below).
//   • Stale-while-revalidate: once warm, every request returns instantly from
//     memory. When the copy goes stale we still return it immediately AND kick
//     a single background refresh — so no user ever waits on WR again.
//   • In-flight de-duplication: a cold cache hit by N users triggers exactly
//     ONE upstream load; everyone else awaits that same promise. No stampede.
//   • Never caches an empty result (a rate-limited load must not poison the
//     cache), and serves the last-good copy if a refresh fails.
// This is the same shape as /locations-all, generalised.
function makeBulkStore({ name, path, ttlMs, maxPages = 40, persistKey }) {
  let store = { data: null, ts: 0 }
  let inFlight = null
  let hydrating = null

  // Restore the last saved copy from our DB once per process, so a deploy or
  // restart reuses it instead of re-walking Water Rangers.
  function hydrate() {
    if (!persistKey) return Promise.resolve()
    if (!hydrating) {
      hydrating = loadSnapshot(persistKey).then(snap => {
        if (snap && !(store.data && store.data.length)) {
          store = snap
          console.log(`[WR] ${name}: restored ${snap.data.length} from DB (age ${Math.round((Date.now() - snap.ts) / 60000)} min)`)
        }
      })
    }
    return hydrating
  }

  async function loadAll() {
    const all = []
    pageLoop: for (let page = 1; page <= maxPages; page++) {
      for (let attempt = 1; attempt <= 4; attempt++) {
        try {
          const data = await wrFetch(path, { page, per_page: 100 })
          const items = Array.isArray(data) ? data : (data.datasets || data.organizations || data.data || [])
          if (!items.length) break pageLoop
          all.push(...items)
          if (items.length < 100) break pageLoop
          break // page ok → next page
        } catch (e) {
          // Honour WR's rate-limit deadline, then retry the same page.
          if (String(e.message).includes('429') && wrRateLimitedUntil > Date.now()) {
            const waitMs = Math.min((wrRateLimitedUntil - Date.now()) + 500, 60_000)
            console.log(`[WR] ${name} page ${page} 429 — waiting ${Math.ceil(waitMs/1000)}s (have ${all.length})`)
            await new Promise(r => setTimeout(r, waitMs))
            continue
          }
          if (attempt < 4) { await new Promise(r => setTimeout(r, 800 * attempt)); continue }
          throw e // exhausted retries on a hard error → let caller decide
        }
      }
    }
    return all
  }

  // Kick a single background refresh (deduped). Never throws to the caller.
  function refresh() {
    if (inFlight) return inFlight
    inFlight = loadAll()
      .then(all => {
        if (all.length) {
          store = { data: all, ts: Date.now() }
          console.log(`[WR] ${name}: cached ${all.length}`)
          if (persistKey) saveSnapshot(persistKey, all, store.ts)
        }
        else console.log(`[WR] ${name}: loaded 0 — not caching (will retry)`)
        return all
      })
      .catch(e => { console.error(`[WR] ${name} refresh failed:`, e.message); return store.data || [] })
      .finally(() => { inFlight = null })
    return inFlight
  }

  async function get() {
    await hydrate()
    const now = Date.now()
    const has = store.data && store.data.length > 0
    const fresh = has && (now - store.ts < ttlMs)
    if (fresh) return { items: store.data, cached: true, count: store.data.length }
    if (has) {
      // Stale: serve immediately, refresh in the background.
      refresh()
      return { items: store.data, cached: true, stale: true, count: store.data.length }
    }
    // Cold: must wait, but only one upstream load runs for all waiters.
    const items = await refresh()
    return { items, cached: false, count: items.length }
  }

  // Warm on boot: restore from DB, and only call Water Rangers if that saved
  // copy is missing or older than the freshness window.
  async function warm() {
    await hydrate()
    const fresh = store.data && store.data.length && (Date.now() - store.ts < ttlMs)
    if (!fresh) refresh()
  }

  return { get, warm }
}

// Datasets & organizations change rarely. A 6-hour window (was 30 min) plus the
// DB copy keeps us a light API citizen; SWR means users never wait on refresh.
const datasetsStore     = makeBulkStore({ name: 'datasets-all',      path: '/datasets.json',      ttlMs: 6 * 60 * 60 * 1000, persistKey: 'datasets' })
const organizationsStore = makeBulkStore({ name: 'organizations-all', path: '/organizations.json', ttlMs: 6 * 60 * 60 * 1000, persistKey: 'organizations' })

// Warm the caches shortly after boot so the very first real user is fast too.
// Delayed a few seconds so it doesn't compete with app startup.
setTimeout(() => {
  console.log('[WR] warming datasets + organizations + locations caches…')
  datasetsStore.warm(); organizationsStore.warm()
  // Restore from DB first; only hit Water Rangers if the saved copy is missing
  // or more than a day old. A deploy no longer triggers a full re-walk.
  hydrateLocations().then(() => {
    const has = allLocationsCache.data && allLocationsCache.data.length
    const fresh = has && (Date.now() - allLocationsCache.ts < ALL_LOC_TTL)
    if (!fresh) refreshLocations()
  }).catch(e => console.error('[WR] locations warm failed:', e.message))
}, 4000)

// GET /api/wr/locations — single page (backwards compat)
router.get('/locations', async (req, res) => {
  try {
    const data = await wrFetch('/locations.json', req.query)
    res.json(data)
  } catch (e) {
    console.error('[WR] locations error:', e.message)
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/locations-all — the full ~9,471-site list for the map.
// Now stale-while-revalidate, so 1,000+ concurrent users never wait, even at
// the hourly boundary: a warm copy is served instantly; when it goes stale we
// STILL return it immediately and refresh once in the background; a cold cache
// hit by N users triggers exactly ONE upstream load (dedup) that everyone
// shares. Empty results are never cached, and the last-good copy is served if
// a refresh fails. All in-memory — carries to Hostinger unchanged.
//
// API-citizenship (Oct 2026, at Water Rangers' request): the list barely changes
// day to day, so we refresh it at most ONCE A DAY and keep the copy in our own
// DB (utils/wrSnapshot). Previously the copy lived only in memory, expired
// hourly and was lost on every deploy/restart, which re-walked all ~95 pages
// ~20+ times a day (~67k calls/month). Now: ~95 calls/day, zero on deploys.
let allLocationsCache = { data: null, ts: 0 }
const ALL_LOC_TTL = 24 * 60 * 60 * 1000 // refresh at most once a day
let loadingInProgress = null       // the one in-flight load (dedup)
let locationsHydrating = null      // one DB restore per process

function hydrateLocations() {
  if (!locationsHydrating) {
    locationsHydrating = loadSnapshot('locations').then(snap => {
      if (snap && !(allLocationsCache.data && allLocationsCache.data.length)) {
        allLocationsCache = snap
        console.log(`[WR] locations restored ${snap.data.length} from DB (age ${Math.round((Date.now() - snap.ts) / 60000)} min)`)
      }
    })
  }
  return locationsHydrating
}

// Resilient loader: skips any page that fails after retries so a single bad
// page never zeroes the map ("rather have 9,400 than zero"), and waits out
// Water Rangers rate limits instead of bailing.
async function loadAllLocations() {
  const all = []
  pageLoop: for (let page = 1; page <= 110; page++) {
    if (wrRateLimitedUntil > Date.now()) {
      const waitMs = Math.min(wrRateLimitedUntil - Date.now() + 500, 5 * 60_000)
      console.log(`[WR] locations rate-limited at page ${page}, waiting ${Math.ceil(waitMs / 1000)}s (have ${all.length})`)
      await new Promise(r => setTimeout(r, waitMs))
    }
    let pageOK = false
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const data = await wrFetch('/locations.json', { page, per_page: 100 })
        const items = Array.isArray(data) ? data : []
        if (items.length === 0) { pageOK = true; break pageLoop }
        all.push(...items)
        if (page % 10 === 0) console.log(`[WR] locations page ${page}: total ${all.length}`)
        pageOK = true
        break
      } catch (e) {
        if (String(e.message).includes('429') || wrRateLimitedUntil > Date.now()) {
          const waitMs = Math.min((wrRateLimitedUntil - Date.now()) + 500, 5 * 60_000)
          if (waitMs > 0) { console.log(`[WR] locations page ${page} 429 — sleeping ${Math.ceil(waitMs / 1000)}s`); await new Promise(r => setTimeout(r, waitMs)) }
          continue
        }
        console.log(`[WR] locations page ${page} attempt ${attempt} failed: ${e.message}`)
        if (attempt < 4) await new Promise(r => setTimeout(r, 1000 * attempt))
      }
    }
    if (!pageOK) console.log(`[WR] locations page ${page} skipped after retries`)
  }
  return all
}

// Deduped background refresh — one at a time; never caches empty; keeps the
// last-good copy on failure.
function refreshLocations() {
  if (loadingInProgress) return loadingInProgress
  loadingInProgress = loadAllLocations()
    .then(all => {
      if (all.length > 0) {
        allLocationsCache = { data: all, ts: Date.now() }
        console.log(`[WR] locations cached ${all.length} for 24h`)
        saveSnapshot('locations', all, allLocationsCache.ts)
      }
      else console.log('[WR] locations loaded 0 — NOT caching (will retry next request)')
      return all
    })
    .catch(e => { console.error('[WR] locations refresh failed:', e.message); return allLocationsCache.data || [] })
    .finally(() => { loadingInProgress = null })
  return loadingInProgress
}

router.get('/locations-all', async (req, res) => {
  try {
    await hydrateLocations() // reuse the DB copy before ever calling WR
    const now = Date.now()
    const has = allLocationsCache.data && allLocationsCache.data.length > 0
    const fresh = has && (now - allLocationsCache.ts < ALL_LOC_TTL)
    if (fresh) {
      return res.json({ locations: allLocationsCache.data, cached: true, count: allLocationsCache.data.length })
    }
    if (has) {
      // STALE-WHILE-REVALIDATE: hand back the slightly-old copy instantly and
      // refresh in the background (deduped). No user waits at the hourly mark.
      refreshLocations()
      return res.json({ locations: allLocationsCache.data, cached: true, stale: true, count: allLocationsCache.data.length })
    }
    // COLD (server just booted / first ever load): must wait once, but all
    // concurrent requests share the SAME single load — no stampede on WR.
    const all = await refreshLocations()
    if (all.length > 0) return res.json({ locations: all, cached: false, count: all.length })
    return res.status(502).json({ error: 'Water Rangers locations are temporarily unavailable. Please try again in a moment.' })
  } catch (e) {
    console.error('[WR] locations-all error:', e.message)
    if (allLocationsCache.data) return res.json({ locations: allLocationsCache.data, cached: true, count: allLocationsCache.data.length, partial: true })
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/landing — compact summary for the public landing page.
// Built ONLY from the once-a-day locations copy above, so it makes no extra
// Water Rangers calls. Every site's real position (rounded to ~1 km and merged
// when sites share a spot), how recently it was sampled, honest counts, and the
// most recently sampled sites. ~1% of the size of /locations-all.
let landingCache = { ts: -1, body: null }
function buildLandingSummary(locs, ts) {
  const DAY = 86400000
  const now = Date.now()
  const cells = new Map()               // "lat,lng" -> [lat, lng, bucket, name, count]
  const bodies = new Set(), countries = new Set()
  const dated = []
  let sampled30 = 0, sampled365 = 0
  for (const l of locs) {
    const t = l.last_observation_at ? Date.parse(l.last_observation_at) : NaN
    const age = Number.isFinite(t) ? (now - t) / DAY : Infinity
    // 0 = sampled in the last 30 days, 1 = in the last 12 months, 2 = earlier / never
    const bucket = age <= 30 ? 0 : age <= 365 ? 1 : 2
    if (bucket === 0) sampled30++
    if (bucket <= 1) sampled365++
    if (l.body_of_water) bodies.add(String(l.body_of_water).trim().toLowerCase())
    if (l.country) countries.add(String(l.country).trim().toLowerCase())
    if (Number.isFinite(t) && t <= now) dated.push({ l, t })
    const lat = parseFloat(l.latitude), lng = parseFloat(l.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue
    const rl = Math.round(lat * 100) / 100, rg = Math.round(lng * 100) / 100
    const key = `${rl},${rg}`
    const cell = cells.get(key)
    if (!cell) cells.set(key, [rl, rg, bucket, String(l.name || 'Monitoring site').slice(0, 48), 1])
    else { cell[4]++; if (bucket < cell[2]) { cell[2] = bucket; cell[3] = String(l.name || cell[3]).slice(0, 48) } }
  }
  dated.sort((a, b) => b.t - a.t)
  return {
    sites: locs.length,
    water_bodies: bodies.size,
    countries: countries.size,
    sampled_30d: sampled30,
    sampled_365d: sampled365,
    points: [...cells.values()],
    recent: dated.slice(0, 8).map(({ l }) => ({
      name: String(l.name || 'Monitoring site').slice(0, 80),
      // same ~1 km rounding as the points, so the globe can fly to the site
      lat: Number.isFinite(parseFloat(l.latitude)) ? Math.round(parseFloat(l.latitude) * 100) / 100 : null,
      lng: Number.isFinite(parseFloat(l.longitude)) ? Math.round(parseFloat(l.longitude) * 100) / 100 : null,
      water_body: l.body_of_water ? String(l.body_of_water).slice(0, 60) : null,
      country: l.country ? String(l.country).slice(0, 40) : null,
      last_observation_at: l.last_observation_at,
    })),
    updated_at: new Date(ts).toISOString(),
  }
}

router.get('/landing', async (req, res) => {
  try {
    await hydrateLocations()
    const locs = allLocationsCache.data
    if (!locs || !locs.length) {
      refreshLocations() // deduped; the boot warm-up normally already did this
      return res.status(503).json({ ready: false })
    }
    if (landingCache.ts !== allLocationsCache.ts) {
      landingCache = { ts: allLocationsCache.ts, body: buildLandingSummary(locs, allLocationsCache.ts) }
    }
    // Dataset / organization counts from their cached stores; never let them
    // hold up the landing page.
    const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))])
    const [ds, orgs] = await Promise.all([
      within(datasetsStore.get().catch(() => null), 1500),
      within(organizationsStore.get().catch(() => null), 1500),
    ])
    res.set('Cache-Control', 'public, max-age=300')
    res.json({
      ...landingCache.body,
      datasets: ds?.items?.length || null,
      organizations: orgs?.items?.length || null,
    })
  } catch (e) {
    console.error('[WR] landing error:', e.message)
    res.status(500).json({ ready: false })
  }
})

// GET /api/wr/locations/:id
router.get('/locations/:id', async (req, res) => {
  try {
    const data = await wrFetch(`/locations/${req.params.id}.json`)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/locations/:id/observations
router.get('/locations/:id/observations', async (req, res) => {
  try {
    const data = await wrFetch(`/locations/${req.params.id}/observations.json`, req.query)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/observations
router.get('/observations', async (req, res) => {
  try {
    const data = await wrFetch('/observations.json', req.query)
    res.json(data)
  } catch (e) {
    console.error('[WR] observations error:', e.message)
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/observations/:id
router.get('/observations/:id', async (req, res) => {
  try {
    const data = await wrFetch(`/observations/${req.params.id}.json`)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/datasets-all — the WHOLE datasets list, fast, at any scale.
// Backed by the stale-while-revalidate bulk store above: warm cache returns in
// ~ms, one upstream load serves all concurrent users, never blocks after the
// first warm-up. This is what the Data Explorer's Datasets tab now calls.
router.get('/datasets-all', async (req, res) => {
  try {
    const r = await datasetsStore.get()
    res.json({ datasets: r.items, count: r.count, cached: r.cached, stale: !!r.stale })
  } catch (e) {
    console.error('[WR] datasets-all error:', e.message)
    res.status(502).json({ error: "Water Rangers' datasets service is temporarily unavailable (their server, not ours). Please try again in a few minutes — the map, sites and AI Lab still work." })
  }
})

// GET /api/wr/organizations-all — the WHOLE organizations list, same fast path.
router.get('/organizations-all', async (req, res) => {
  try {
    const r = await organizationsStore.get()
    res.json({ organizations: r.items, count: r.count, cached: r.cached, stale: !!r.stale })
  } catch (e) {
    console.error('[WR] organizations-all error:', e.message)
    res.status(502).json({ error: 'Water Rangers organizations service is temporarily unavailable. Please try again shortly.' })
  }
})

// GET /api/wr/datasets
// Water Rangers' datasets service goes down independently of ours (Heroku
// "Application Error" 503s). Keep the last good response so a WR outage serves
// slightly-stale data instead of a blank error screen; only show a message if
// we've never loaded it this process.
let lastGoodDatasets = null
router.get('/datasets', async (req, res) => {
  try {
    const data = await wrFetch('/datasets.json', req.query)
    lastGoodDatasets = data
    res.json(data)
  } catch (e) {
    console.error('[WR] datasets error:', e.message)
    if (lastGoodDatasets) {
      console.log('[WR] datasets: serving last-good copy (Water Rangers upstream is down)')
      return res.json(lastGoodDatasets)
    }
    res.status(503).json({
      error: "Water Rangers' datasets service is temporarily unavailable (their server, not ours). Please try again in a few minutes — the map, sites and AI Lab still work.",
      upstream: 'waterrangers',
    })
  }
})

// GET /api/wr/datasets-health — a live test pull of Water Rangers' datasets
// AND locations endpoints, run from the server (which can reach WR). Open it in
// a browser to see, plainly, whether WR's datasets service is up or down and
// whether it's their side or ours. No secrets echoed (the api_key is not shown).
router.get('/datasets-health', async (req, res) => {
  const probe = async (path, parseFirst) => {
    const t0 = Date.now()
    try {
      const url = new URL(`${WR_BASE}${path}`)
      if (API_KEY) url.searchParams.set('api_key', API_KEY)
      url.searchParams.set('per_page', '1')
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 25000)
      const r = await fetch(url, { signal: ctrl.signal })
      clearTimeout(timer)
      const text = await r.text()
      const heroku = /Application Error|herokucdn|herokuapp/i.test(text)
      const out = { httpStatus: r.status, ms: Date.now() - t0, ok: r.ok, herokuAppError: heroku }
      if (parseFirst && r.ok) {
        // Return the FULL first object so we can see every field name (owner_id,
        // org, counts…) and wire dataset↔organization linking correctly.
        try { const j = JSON.parse(text); out.firstObject = Array.isArray(j) ? j[0] : (j.data?.[0] || j) }
        catch { out.sample = text.slice(0, 600) }
      } else if (!parseFirst) {
        out.sample = text.slice(0, 200).replace(/\s+/g, ' ')
      }
      return out
    } catch (e) { return { httpStatus: 0, ms: Date.now() - t0, ok: false, error: e.message } }
  }
  const [datasets, organizations, locations] = await Promise.all([
    probe('/datasets.json', true), probe('/organizations.json', true), probe('/locations.json', false),
  ])
  res.json({
    checkedAt: new Date().toISOString(),
    verdict: datasets.ok
      ? '✅ Water Rangers datasets is UP right now.'
      : (locations.ok
          ? '❌ Water Rangers DATASETS is down, but LOCATIONS is up — confirms it is their datasets service (not our server).'
          : '❌ Both Water Rangers endpoints are unreachable from the server right now.'),
    datasets, organizations, locations,
  })
})

// GET /api/wr/datasets/:id
router.get('/datasets/:id', async (req, res) => {
  try {
    const data = await wrFetch(`/datasets/${req.params.id}.json`)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/datasets/:id/form
router.get('/datasets/:id/form', async (req, res) => {
  try {
    const data = await wrFetch(`/datasets/${req.params.id}/form.json`)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/datasets/:id/locations
// Paginates until WR stops returning a full page. The WR locations endpoint
// defaults to 20 per page when per_page isn't set, which caused us to ship
// the Locations stat tile + map markers with only 20 of (for example) 78
// real sites in County Sustainability Group. We always want every site.
// Cached 6h per dataset (in memory) — a dataset's site list rarely changes, and
// without this every dataset open re-paged Water Rangers.
const dsLocCache = new Map()
const DS_LOC_TTL = 6 * 60 * 60 * 1000
router.get('/datasets/:id/locations', async (req, res) => {
  const cacheKey = `${req.params.id}|${JSON.stringify(req.query)}`
  const hit = dsLocCache.get(cacheKey)
  if (hit && Date.now() - hit.ts < DS_LOC_TTL) return res.json({ locations: hit.data })
  try {
    const all = []
    for (let page = 1; page <= 20; page++) {
      const data = await wrFetch(
        `/datasets/${req.params.id}/locations.json`,
        { ...req.query, per_page: 100, page }
      )
      const items = Array.isArray(data) ? data : data.locations || data.data || []
      all.push(...items)
      if (items.length < 100) break
    }
    if (all.length) {
      if (dsLocCache.size > 500) dsLocCache.delete(dsLocCache.keys().next().value) // bound memory
      dsLocCache.set(cacheKey, { data: all, ts: Date.now() })
    }
    res.json({ locations: all })
  } catch (e) {
    if (hit) return res.json({ locations: hit.data }) // serve last-good copy on failure
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/datasets/:id/observations
router.get('/datasets/:id/observations', async (req, res) => {
  try {
    const data = await wrFetch(`/datasets/${req.params.id}/observations.json`, req.query)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/organizations
router.get('/organizations', async (req, res) => {
  try {
    const data = await wrFetch('/organizations.json', req.query)
    res.json(data)
  } catch (e) {
    console.error('[WR] organizations error:', e.message)
    res.status(502).json({ error: e.message })
  }
})

// GET /api/wr/poi
router.get('/poi', async (req, res) => {
  try {
    const data = await wrFetch('/poi.json', req.query)
    res.json(data)
  } catch (e) {
    res.status(502).json({ error: e.message })
  }
})

// ═══════════════════════════════════════════════════════════════════════════
// AI RESEARCH AGENT — Fetches REAL data first, then sends to Gemini
// No hallucination — every answer grounded in actual Water Rangers data
// ═══════════════════════════════════════════════════════════════════════════

const GEMINI_KEY = process.env.GEMINI_API_KEY
const GROQ_KEY = process.env.GROQ_API_KEY

// Global-mode summary across recent observations from all sites. Flags use
// Water Rangers' OWN automatic-QA ranges (data/wrParameters.json) — the old
// table here was labelled "WHO" but mixed drinking-water and made-up bands.
function analyzeObservations(observations) {
  const anomalies = []
  const paramStats = {}
  const qaCounts = {}
  for (const obs of observations) {
    qaCounts[obs.checked] = (qaCounts[obs.checked] || 0) + 1
    for (const r of (obs.readings || [])) {
      const val = parseFloat(r.value)
      if (r.qualitative || isNaN(val) || !r.unit || r.unit === 'nil') continue
      const param = r.parameter
      if (!paramStats[param]) paramStats[param] = { values: [], unit: r.unit }
      paramStats[param].values.push(val)
      const qa = WR_PARAMS[param]?.qaSafe
      if (qa && ((qa.min != null && val < qa.min) || (qa.max != null && val > qa.max))) {
        anomalies.push({ param, value: val, unit: r.unit, threshold: `WR usual range ${qa.min ?? ''}–${qa.max ?? ''}`, date: String(obs.observed_at || '').slice(0, 10) })
      }
    }
  }
  const trends = Object.entries(paramStats).map(([param, { values, unit }]) => {
    const mean = values.reduce((s, v) => s + v, 0) / values.length
    return { param, mean: +mean.toFixed(3), min: +Math.min(...values).toFixed(3), max: +Math.max(...values).toFixed(3), count: values.length, unit }
  }).sort((a, b) => b.count - a.count)
  return { anomalies, trends, qaCounts, totalReadings: Object.values(paramStats).reduce((s, p) => s + p.values.length, 0) }
}

// All providers now live in utils/llm.js (shared with Ask Water etc.).
// messages = [system, ...history, user]
async function askLLM(messages) {
  const r = await llm.chat(messages, { maxTokens: 1400, temperature: 0.25, timeoutMs: 28000 })
  return { text: r.text, provider: r.model }
}

// ── Helpers the Ask Water route uses to answer site questions from real data ──
// Locations come from the once-a-day cache (no WR calls); observations for a
// site are cached 30 min so popular sites don't hit Water Rangers repeatedly.
const siteObsCache = makeCache(600, 30 * 60 * 1000)
async function getLocationsForAI() {
  await hydrateLocations()
  const has = allLocationsCache.data && allLocationsCache.data.length > 0
  if (!has) { refreshLocations(); return [] }          // never make a chat wait for the full walk
  if (Date.now() - allLocationsCache.ts > ALL_LOC_TTL) refreshLocations()
  return allLocationsCache.data
}
async function getSiteObservations(locationId) {
  const hit = siteObsCache.get(locationId)
  if (hit) return hit
  const all = []
  for (let page = 1; page <= 3; page++) {               // up to 300 visits per site
    const d = await wrFetch(`/locations/${locationId}/observations.json`, { page, per_page: 100 })
    const items = Array.isArray(d) ? d : []
    all.push(...items)
    if (items.length < 100) break
  }
  siteObsCache.set(locationId, all)
  return all
}
async function getLocationForAI(locationId) {
  const fromCache = (allLocationsCache.data || []).find(l => l.id === locationId)
  if (fromCache) return fromCache
  try { return await wrFetch(`/locations/${locationId}.json`) } catch { return { id: locationId } }
}
router.aiHelpers = { getLocationsForAI, getSiteObservations, getLocationForAI, wetLabSystemPrompt: (c) => wetLabSystemPrompt(c) }

function wetLabSystemPrompt(context) {
  return `You are the Wet Lab research assistant on SOURCE Water: a careful freshwater scientist answering from REAL Water Rangers community-monitoring data.

GROUNDING (most important):
- Every number, date, count and site detail you state must appear in the DATA below. Never invent or estimate readings.
- Never add up or average numbers yourself. For "how many readings/datapoints", quote the READING COUNTS line (its total matches the "Datapoints" figure on the Water Rangers site page).
- Use the pre-computed results as given (medians, year-by-year values, the Mann-Kendall trend test, QA checks). Do not run your own trend maths or call something a trend when the DATA says there is no clear trend or not enough dates.
- If something isn't in the DATA, say "not in this site's data" and suggest what to record.
- Values marked as likely data-entry/unit errors: point them out, don't interpret them as real.
- A reading of 0 from test strips usually means below the lowest mark.
- "Water Rangers automatic-QA" ranges are data-quality checks, not health or safety limits. Do not call anything WHO or CCME unless the DATA says so. Never judge drinking-water safety or potability; this is environmental / aquatic-life monitoring.
- Qualitative observations (algae, clarity, colour, odour, flow, water level) and volunteer notes are real data — use them, with dates.

STYLE:
- Start with a one-sentence direct answer in **bold**.
- Then 3-6 short bullet points or a compact Markdown table (max 4 columns) with the key values and dates.
- End with one line starting "**Next:**" suggesting what to check or record next.
- Plain language a community volunteer understands; explain a term in a few words when you use it. No emojis. No LaTeX or math notation (write p = 0.02).
- Give likely causes as possibilities unless the DATA (e.g. a volunteer note) confirms them. Never state facts about the local area that are not in the DATA. Around 120-250 words unless the user asks for more (e.g. a report section).
- For follow-up questions, use the earlier conversation.

DATA (fetched from Water Rangers for this request):
${context}`
}

// POST /api/wr/agent — AI Research Agent
// 1. Fetches real-time Water Rangers data
// 2. Analyzes it (anomalies, trends, stats)
// 3. Feeds everything to Gemini as context
// 4. Returns grounded answer — no hallucination
router.post('/agent', requireAuth, async (req, res) => {
  const { question, pages = 3, siteContext, siteName, siteId, history } = req.body
  if (!question?.trim()) return res.status(400).json({ error: 'question required' })

  // ── Per-user daily guardrail (Postgres-backed). Reserve one drop up front;
  //    if the user is at their cap, refuse before spending any AI. ──
  const userId = req.user?.id
  // Admin accounts have no drops limit (their questions are still counted
  // in the shared daily total).
  const admin = isAdmin(req.user)
  const refund = () => admin ? null : refundDrop(userId)
  let drop
  try {
    drop = admin ? { allowed: true, unlimited: true } : await reserveDrop(userId)
  } catch (e) {
    console.error('[WR Agent] reserveDrop failed:', e.message)
    drop = { allowed: true, remaining: null, limit: AI_DAILY_LIMIT } // fail-open on DB hiccup, never block a paying feature
  }
  if (drop && drop.allowed === false) {
    return res.status(429).json({
      error: 'daily_limit',
      answer: AI_LIMIT_MSG,
      quota: { limit: drop.limit, remaining: 0, used: drop.count },
    })
  }

  try {
    let context

    let mode = siteContext ? 'site-specific' : 'global'
    if (siteId && /^[0-9a-f-]{36}$/i.test(String(siteId))) {
      // ── Site mode, server-built: fetch this site's real observations and
      //    build the checked fact sheet (dated values, year-by-year, trend
      //    test, WR QA ranges, algae/clarity observations, volunteer notes).
      //    Focused on what the question asks about, incl. a year like "2025".
      try {
        const [loc, obs] = await Promise.all([getLocationForAI(siteId), getSiteObservations(siteId)])
        const brief = buildSiteBrief(loc, obs, { question: [question, ...(Array.isArray(history) ? history.filter(h => h?.role === 'user').map(h => h.content) : [])].join(' ') })
        context = brief.text   // complete on its own (equipment, QA, notes included)
        mode = 'site-specific'
      } catch (e) {
        console.log('[WR Agent] server brief failed, using page context:', e.message)
        context = siteContext || null
      }
    }
    if (context) {
      // ── Site-specific mode ──
      console.log(`[WR Agent] Site-specific: ${siteName}`)
    } else if (siteContext) {
      console.log(`[WR Agent] Site-specific (page context): ${siteName}`)
      context = siteContext
    } else {
      // ── Global mode: fetch data from API ──
      console.log('[WR Agent] Global mode, fetching data...')
      const obsData = []
      for (let i = 1; i <= Math.min(pages, 5); i++) {
        try { const d = await wrFetch('/observations.json', { page: i, per_page: 100 }); if (Array.isArray(d)) obsData.push(...d) } catch {}
      }
      const analysis = analyzeObservations(obsData)
      context = `${obsData.length} observations, ${analysis.totalReadings} readings, ${analysis.anomalies.length} anomalies.\n` +
        `Anomalies: ${analysis.anomalies.slice(0, 15).map(a => `${a.param}: ${a.value} ${a.unit} (${a.threshold})`).join('; ')}\n` +
        `Parameters: ${analysis.trends.slice(0, 10).map(t => `${t.param}: mean=${t.mean} ${t.unit}, range ${t.min}–${t.max}, n=${t.count}`).join('; ')}`
    }

    const systemPrompt = wetLabSystemPrompt(context)

    const priorTurns = clampMessages(Array.isArray(history) ? history : [], { maxTurns: 6, maxChars: 1500 }).filter(m => m.role !== 'system')
    const messages = [{ role: 'system', content: systemPrompt }, ...priorTurns, { role: 'user', content: String(question).slice(0, 1500) }]

    // Shared daily budget across all AI features (see utils/aiGuard.js).
    const globalSlot = await reserveGlobal({ unlimited: admin })
    if (!globalSlot.ok) {
      await refund()
      return res.status(429).json({ error: 'global_limit', answer: "The AI has reached today's shared usage limit for the whole platform (it keeps the service free for everyone). It resets at midnight UTC. Charts, trends and anomalies still work. This attempt did not use one of your drops." })
    }
    let result
    try {
      result = await askLLM(messages)
      console.log(`[WR Agent] ${result.provider} response OK`)
    } catch (e) {
      console.log('[WR Agent] all AI providers failed:', e.message)
      // record the attempt (failed) — fire-and-forget, never blocks
      logAiPrompt({ userId, source: 'wetlab-agent', prompt: question, provider: null, ok: false, response: '[no answer: all AI providers failed]', site: siteName || 'global' })
      // The AI never answered — give the reserved drop back so an outage
      // doesn't cost the user one of their daily questions.
      await refund()
      await globalSlot.release()
      return res.status(503).json({
        error: 'AI unavailable',
        answer: 'The research assistant is momentarily unavailable — the AI service did not respond. Your site data, charts, anomalies and trends all still work; please try the assistant again in a minute. (This attempt did not use one of your drops.)',
        details: e.message,
      })
    }

    // Real per-user quota straight from the DB reservation above.
    res.json({
      answer: result.text,
      provider: result.provider,
      grounding: { site: siteName || 'global', mode },
      quota: admin ? { unlimited: true } : {
        limit: drop?.limit ?? AI_DAILY_LIMIT,
        used: drop?.count ?? null,
        remaining: drop?.remaining ?? null,
      },
    })
    // record the successful question AFTER responding — fire-and-forget
    logAiPrompt({ userId, source: 'wetlab-agent', prompt: question, provider: result.provider, ok: true, site: siteName || 'global', response: result.text })

  } catch (e) {
    console.error('[WR Agent] Error:', e)
    // Unexpected server error after reserving — refund so a crash isn't charged.
    await refund()
    res.status(500).json({ error: e.message })
  }
})

// GET /api/wr/my-drops — the logged-in user's real remaining drops for today,
// so the UI shows the correct number the moment the tab opens (on any device),
// not just after the first question.
router.get('/my-drops', requireAuth, async (req, res) => {
  if (isAdmin(req.user)) return res.json({ unlimited: true, limit: AI_DAILY_LIMIT, used: null, remaining: null })
  try {
    const cur = await db.get(`SELECT count FROM ai_usage WHERE user_id = ? AND usage_date = ?`, [String(req.user.id), utcDay()])
    const used = cur?.count ?? 0
    res.json({ limit: AI_DAILY_LIMIT, used, remaining: Math.max(0, AI_DAILY_LIMIT - used) })
  } catch (e) {
    res.json({ limit: AI_DAILY_LIMIT, used: null, remaining: null, error: e.message })
  }
})

// ── Water Rangers test-page slugs (their public education pages live at
//    waterrangers.com/testkits/tests/<slug>/). Used for the "Learn more" link
//    and the best-effort live prose fetch below. Unknown params fall back to a
//    slug derived from the label; a wrong slug just 404s and we degrade to the
//    app's own plain-English layer — nothing breaks. ──
const WR_TEST_SLUGS = {
  oxygen: 'dissolved-oxygen', alkalinity: 'alkalinity', ph: 'ph',
  water_temperature: 'water-temperature', air_temperature: 'air-temperature',
  conductivity: 'conductivity', turbidity: 'turbidity', secchi_depth: 'water-clarity',
  water_depth: 'water-depth', nitrate: 'nitrates', nitrite: 'nitrites',
  phosphate: 'phosphates', total_phosphorus: 'phosphorus', chloride: 'chloride',
  salinity: 'salinity', hardness: 'hardness', tds: 'total-dissolved-solids',
  ammonia: 'ammonia', e_coli: 'e-coli', total_coliform: 'coliforms', flow: 'flow-rate',
}
function wrSlugFor(name) {
  const key = String(name || '').toLowerCase().trim().replace(/\s+/g, '_')
  return WR_TEST_SLUGS[key] || key.replace(/_/g, '-')
}

// 24h cache for the scraped WR education prose (separate from the 5-min data cache).
const wrGuideCache = new Map()
const WR_GUIDE_TTL = 24 * 60 * 60 * 1000

// ── GET /api/wr/param-guide?name=<parameter> — BEST-EFFORT. Fetches Water
//    Rangers' own test-page prose (What is it / Why important / What does it
//    mean / How to test) server-side, where egress to their site is allowed.
//    Always returns 200 with { ok: true, guide } or { ok: false } — never
//    throws to the client, so the UI can safely fall back to its own layer. ──
router.get('/param-guide', async (req, res) => {
  const name = req.query.name
  if (!name) return res.json({ ok: false, reason: 'no name' })
  const slug = wrSlugFor(name)
  const cached = wrGuideCache.get(slug)
  if (cached && Date.now() - cached.at < WR_GUIDE_TTL) return res.json(cached.payload)

  const url = `https://www.waterrangers.com/testkits/tests/${slug}/`
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 8000)
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'SourceWater/1.0' } })
    clearTimeout(timer)
    if (!r.ok) throw new Error(`WR ${r.status}`)
    const html = await r.text()

    // Strip tags to plain text, decode entities (incl. numeric curly quotes /
    // en-dashes), then pull sections by heading.
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
      .replace(/&[a-z]+;/gi, ' ')
      .replace(/\s+/g, ' ').trim()
    const between = (startRe, endRes) => {
      const m = text.match(startRe)
      if (!m) return null
      const from = m.index + m[0].length
      let to = text.length
      for (const e of endRes) { const em = text.slice(from).search(e); if (em >= 0) to = Math.min(to, from + em) }
      const seg = text.slice(from, to).trim()
      return seg.length > 8 ? seg.slice(0, 750) : null
    }
    // WR headings are parameter-specific — "What is dissolved oxygen?",
    // "Why is X important?", "What impacts X levels?", "What does a X
    // measurement mean?" — so match the SHAPE, not fixed words.
    const H = {
      what:    /What is\s+[^?]{2,45}\?/i,
      why:     /Why is\s+[^?]{2,45}important\?/i,
      impacts: /What impacts\s+[^?]{2,45}\?/i,
      means:   /What does\s+[^?]{2,60}mean\?/i,
      common:  /Some common values/i,
      howto:   /How to test/i,
      watch:   /Watch the protocol/i,
      learn:   /Learn more/i,
    }
    const guide = {
      whatIsIt:     between(H.what,    [H.why, H.impacts, H.means, H.common, H.howto, H.watch]),
      whyImportant: between(H.why,     [H.impacts, H.means, H.common, H.howto, H.watch, H.learn]),
      whatImpacts:  between(H.impacts, [H.means, H.common, H.howto, H.watch, H.learn]),
      whatItMeans:  between(H.means,   [H.common, H.howto, H.watch, H.learn]),
      url,
    }
    const ok = !!(guide.whatIsIt || guide.whyImportant || guide.whatItMeans || guide.whatImpacts)
    // Debug mode (?debug=1): return a sample of the cleaned text so we can see
    // WR's real page structure and fix the parser. Not cached.
    if (req.query.debug) {
      return res.json({ ok, url, textLength: text.length, textSample: text.slice(0, 3500), parsed: guide })
    }
    const payload = ok ? { ok: true, source: 'waterrangers.com', guide } : { ok: false, reason: 'no sections parsed', url }
    wrGuideCache.set(slug, { at: Date.now(), payload })
    res.json(payload)
  } catch (e) {
    const payload = { ok: false, reason: e.message, url }
    // Cache negatives briefly (5 min) so a blocked/500 site isn't hammered.
    wrGuideCache.set(slug, { at: Date.now() - (WR_GUIDE_TTL - 5 * 60 * 1000), payload })
    res.json(payload)
  }
})

// ── GET /api/wr/ai-health — diagnostic. Open this in a browser to see, in
//    plain language, which AI providers actually work right now, which keys
//    are set (booleans only — never the secret), and the current provider
//    order. Turns "AI still broken??" into an exact answer. Safe, read-only. ──
// Admin-only: every call pings each AI provider, so an open URL could be
// hammered to burn the free quota. Admins run it from Admin → AI Tracking.
router.get('/ai-health', requireAuth, requireAdmin, async (req, res) => {
  const withTimeout = (p, ms) => Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout after ${ms}ms`)), ms)),
  ])
  const results = []
  for (const p of llm.providerOrder().filter(p => p !== 'pollinations')) results.push(await llm.probe(p))

  // Ask each account which models it actually allows — the definitive fix for
  // 404s. This lists real, usable model IDs for THESE keys so we stop guessing.
  const available = {}
  if (GROQ_KEY) {
    try {
      const r = await withTimeout(fetch('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': `Bearer ${GROQ_KEY}` },
      }), 12000)
      available.groq = r.ok
        ? (await r.json()).data?.map(m => m.id).sort()
        : { httpStatus: r.status, body: (await r.text()).slice(0, 300) }
    } catch (e) { available.groq = { error: e.message } }
  }
  if (GEMINI_KEY) {
    try {
      const r = await withTimeout(fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${GEMINI_KEY}`), 12000)
      available.gemini = r.ok
        ? (await r.json()).models?.filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
            .map(m => m.name.replace('models/', '')).filter(n => /flash|pro/.test(n)).sort()
        : { httpStatus: r.status, body: (await r.text()).slice(0, 300) }
    } catch (e) { available.gemini = { error: e.message } }
  }

  const working = results.filter(r => r.ok).map(r => r.provider)
  res.json({
    summary: working.length
      ? `✅ Working now: ${working.join(', ')}. The AI Lab will answer.`
      : `❌ No provider answered. Look at "availableModels" for the model IDs your keys actually allow, and "results" for the exact error.`,
    aiProvider: process.env.AI_PROVIDER || 'auto',
    keysPresent: {
      GROQ_API_KEY: !!GROQ_KEY,
      GEMINI_API_KEY: !!GEMINI_KEY,
      XAI_API_KEY: !!process.env.XAI_API_KEY,
      ANTHROPIC_API_KEY: !!process.env.ANTHROPIC_API_KEY,
      OPENAI_API_KEY: !!process.env.OPENAI_API_KEY,
    },
    modelsTried: llm.MODELS(),
    providerOrder: llm.providerOrder(),
    // Real limits reported by each provider on its last response (headers).
    providerLimits: llm.limitsSeen,
    usage: await usageToday(),
    availableModels: available,
    results,
    note: '"availableModels" is the real list your keys can use. If groq/gemini there is an object with httpStatus 401, the KEY is invalid/revoked. If it is a list of IDs but our modelsTried is not in it, the MODEL name is the problem — set GROQ_MODEL / GEMINI_MODEL to one from the list (or tell Claude and it will bake it in).',
  })
})

module.exports = router
