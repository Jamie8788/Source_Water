// ── aiGuard: usage limits that keep the AI working for everyone at 10k users ─
//
// Layers (all configurable by env, all fail-OPEN on a database hiccup so a
// DB blip never blocks users — the provider's own limits still apply):
//
//  1. Burst limit per IP (express-rate-limit, in memory): stops scripts and
//     double-click storms. ASK: 10/min, PUBLIC (explainers etc.): 30/min.
//  2. Daily cap per person (Postgres ai_usage, atomic): signed-in users by
//     account (same count on every device), visitors by a salted hash of their
//     IP (the raw IP is never stored).
//       AI_ASK_DAILY_LIMIT        default 40   (signed-in, Ask Water)
//       AI_ASK_ANON_DAILY_LIMIT   default 20   (visitors, Ask Water)
//       AI_RESEARCH_DAILY_LIMIT   default 10   (signed-in, Research Hub chat + image scan)
//     Wet Lab keeps its own "drops" limit (AI_DAILY_LIMIT, default 5).
//     Admin accounts have no personal or global limit (still counted).
//  3. Global daily budget across ALL AI features (AI_GLOBAL_DAILY_LIMIT,
//     default 1500 ≈ what the current free Groq+Gemini tiers allow per day).
//     Raise it when you move to a paid plan. 0 = no global cap.
//  4. Answer cache (in memory, per instance): identical requests (e.g. the
//     same parameter explainer opened by 200 people) are answered once.
//     Cached answers cost no quota.
//  5. Size caps on what we send (see clampMessages) so one request can't
//     blow the per-minute token budget for everyone else.
//  6. AI_DISABLED=1 (in llm.js) switches every AI call off instantly.

const crypto = require('crypto')
const rateLimit = require('express-rate-limit')
const db = require('../db/connection')

const num = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d }
const LIMITS = () => ({
  askUser: num(process.env.AI_ASK_DAILY_LIMIT, 40),
  askAnon: num(process.env.AI_ASK_ANON_DAILY_LIMIT, 20),
  global: num(process.env.AI_GLOBAL_DAILY_LIMIT, 1500),
  research: num(process.env.AI_RESEARCH_DAILY_LIMIT, 10),
})

// Admins (users.is_admin) have no AI limits anywhere: their questions still
// count toward the shared daily total (so the admin panel stays accurate),
// but they are never refused.
const isAdmin = (user) => !!(user && user.is_admin)

const utcDay = () => new Date().toISOString().slice(0, 10)

function ipKey(req) {
  const ip = String(req.ip || req.headers['x-forwarded-for'] || 'unknown')
  const salt = process.env.JWT_SECRET || process.env.SUPABASE_URL || 'source-water'
  return 'ip:' + crypto.createHash('sha256').update(salt + '|' + ip).digest('hex').slice(0, 20)
}

// Atomic "take one if under the limit" on ai_usage (same pattern as Wet Lab drops).
async function take(key, limit) {
  if (!limit || limit <= 0) return { allowed: true, count: null, remaining: null, limit: null }
  try {
    const row = await db.get(
      `INSERT INTO ai_usage (user_id, usage_date, count) VALUES (?, ?, 1)
       ON CONFLICT (user_id, usage_date)
         DO UPDATE SET count = ai_usage.count + 1
         WHERE ai_usage.count < ?
       RETURNING count`,
      [key, utcDay(), limit]
    )
    if (row && row.count != null) return { allowed: true, count: row.count, remaining: Math.max(0, limit - row.count), limit }
    return { allowed: false, count: limit, remaining: 0, limit }
  } catch (e) {
    console.log('[aiGuard] take failed (allowing):', e.message)
    return { allowed: true, count: null, remaining: null, limit }
  }
}

// Count one use without any limit (admins).
async function bump(key) {
  try {
    await db.run(
      `INSERT INTO ai_usage (user_id, usage_date, count) VALUES (?, ?, 1)
       ON CONFLICT (user_id, usage_date) DO UPDATE SET count = ai_usage.count + 1`,
      [key, utcDay()]
    )
  } catch (e) { console.log('[aiGuard] bump failed:', e.message) }
}

// Read-only: how many of a personal limit are left today (for the UI bubble).
async function peek(key, limit) {
  try {
    const row = await db.get(`SELECT count FROM ai_usage WHERE user_id = ? AND usage_date = ?`, [key, utcDay()])
    const used = row?.count ?? 0
    return { limit, used, remaining: Math.max(0, limit - used) }
  } catch { return { limit, used: null, remaining: null } }
}

async function giveBack(key) {
  try {
    await db.run(`UPDATE ai_usage SET count = CASE WHEN count > 0 THEN count - 1 ELSE 0 END WHERE user_id = ? AND usage_date = ?`, [key, utcDay()])
  } catch { /* non-fatal */ }
}

// Reserve the global budget, then the personal one. Returns
// { ok, reason, quota, release() } — call release() if the AI then fails so
// an outage never costs anyone a question.
async function reserve({ personalKey, personalLimit, unlimited = false }) {
  const L = LIMITS()
  if (unlimited) {
    await bump('__global__')
    return { ok: true, quota: { unlimited: true }, release: async () => { await giveBack('__global__') } }
  }
  const g = await take('__global__', L.global)
  if (!g.allowed) return { ok: false, reason: 'global', quota: null, release: async () => {} }
  let p = { allowed: true, remaining: null, limit: null }
  if (personalKey) {
    p = await take(personalKey, personalLimit)
    if (!p.allowed) { await giveBack('__global__'); return { ok: false, reason: 'personal', quota: { limit: p.limit, remaining: 0 }, release: async () => {} } }
  }
  return {
    ok: true,
    quota: personalKey ? { limit: p.limit, remaining: p.remaining } : null,
    release: async () => { await giveBack('__global__'); if (personalKey) await giveBack(personalKey) },
  }
}

// Read-only usage summary for the admin panel.
async function usageToday() {
  const L = LIMITS()
  try {
    const g = await db.get(`SELECT count FROM ai_usage WHERE user_id = '__global__' AND usage_date = ?`, [utcDay()])
    return { day: utcDay(), globalUsed: g?.count ?? 0, limits: L }
  } catch { return { day: utcDay(), globalUsed: null, limits: L } }
}

// ── tiny in-memory LRU cache with TTL ──
function makeCache(max = 2000, ttlMs = 6 * 3600 * 1000) {
  const m = new Map()
  return {
    get(k) {
      const e = m.get(k)
      if (!e) return null
      if (Date.now() - e.t > ttlMs) { m.delete(k); return null }
      m.delete(k); m.set(k, e) // refresh LRU position
      return e.v
    },
    set(k, v) {
      m.set(k, { v, t: Date.now() })
      if (m.size > max) m.delete(m.keys().next().value)
    },
    size: () => m.size,
  }
}
const hashKey = (obj) => crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex')

// Keep requests small: last N turns, each message capped.
function clampMessages(messages, { maxTurns = 10, maxChars = 2000, systemMaxChars = 24000 } = {}) {
  const sys = messages.filter(m => m && m.role === 'system').map(m => ({ role: 'system', content: String(m.content || '').slice(0, systemMaxChars) }))
  const rest = messages.filter(m => m && m.role !== 'system' && m.content)
    .slice(-maxTurns)
    .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, maxChars) }))
  return [...sys, ...rest]
}

const limitMsg = { error: 'rate_limited', reply: 'You are sending questions very quickly. Please wait a minute and try again.' }
const askBurst = rateLimit({ windowMs: 60_000, max: num(process.env.AI_ASK_PER_MINUTE, 10), standardHeaders: true, legacyHeaders: false, message: limitMsg })
const publicBurst = rateLimit({ windowMs: 60_000, max: num(process.env.AI_PUBLIC_PER_MINUTE, 30), standardHeaders: true, legacyHeaders: false, message: limitMsg })

module.exports = { reserve, peek, isAdmin, usageToday, LIMITS, ipKey, makeCache, hashKey, clampMessages, askBurst, publicBurst }
