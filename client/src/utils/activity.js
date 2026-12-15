// ── Activity tracker: time on each tab, sent once a minute ──────────────────
//
// Counts time only while the tab is visible AND the person did something in
// the last 2 minutes (a tab left open overnight doesn't count as 8 hours).
// Sends one small batch per minute while in use, plus a last one when the tab
// is hidden or closed. Only the page path (e.g. "/ask-water") and seconds are
// sent; the server keeps known app pages only. A session is one browser tab;
// 30 minutes without activity starts a new one.
import api from './api'

const TICK = 5000, IDLE = 2 * 60 * 1000, NEW_SESSION_AFTER = 30 * 60 * 1000, FLUSH_EVERY = 60 * 1000
const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const newSid = () => (crypto?.randomUUID?.() || (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)))
function sid(reset = false) {
  try {
    let s = sessionStorage.getItem('sw_sid')
    if (!s || reset) { s = newSid(); sessionStorage.setItem('sw_sid', s) }
    return s
  } catch { return (sid.mem = (!sid.mem || reset) ? newSid() : sid.mem) }
}
function device() {
  const ua = navigator.userAgent || ''
  const kind = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'desktop'
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other'
  return `${kind} · ${br}`
}
const token = () => { try { return localStorage.getItem('sb_access_token') || localStorage.getItem('sw_token') } catch { return null } }

let pending = {}, current = null, lastInput = Date.now(), started = false

function add(path, seconds, views) {
  if (!path) return
  const p = (pending[path] = pending[path] || { path, seconds: 0, views: 0 })
  p.seconds += seconds; p.views += views
}

function payload(extra = {}) {
  const pages = Object.values(pending).filter(p => p.seconds >= 1 || p.views)
  pending = {}
  return { sid: sid(), device: device(), pages: pages.map(p => ({ ...p, seconds: Math.round(p.seconds) })), ...extra }
}

function flush({ closing = false, event } = {}) {
  if (!token()) { pending = {}; return Promise.resolve() }
  const body = payload(event ? { event } : {})
  if (!body.pages.length && !event) return Promise.resolve()
  if (closing) {
    // keepalive lets the request finish after the tab closes (and, unlike
    // sendBeacon, can carry the sign-in header).
    try {
      return fetch(`${API}/activity/beat`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` }, body: JSON.stringify(body) }).catch(() => {})
    } catch { return Promise.resolve() }
  }
  return api.post('/activity/beat', body).catch(() => {})
}

/** Call on every route change (Layout does this). */
export function trackPage(path) {
  if (!started) start()
  if (path !== current) { current = path; add(path, 0, 1) }
}

/** 'signed_in' after a successful login; 'signed_out' just before logout. */
export function trackAuthEvent(event) {
  if (event === 'signed_in') { sid(true); lastInput = Date.now() }
  const p = flush({ event })
  return Promise.race([p, new Promise(r => setTimeout(r, 1500))])
}

function start() {
  started = true
  const touch = () => {
    const now = Date.now()
    if (now - lastInput > NEW_SESSION_AFTER) { flush(); sid(true); if (current) add(current, 0, 1) }
    lastInput = now
  }
  let lastMove = 0
  const onMove = () => { const n = Date.now(); if (n - lastMove > 10000) { lastMove = n; touch() } }
  ;['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => window.addEventListener(ev, touch, { passive: true, capture: true }))
  window.addEventListener('mousemove', onMove, { passive: true })

  setInterval(() => {
    if (current && document.visibilityState === 'visible' && Date.now() - lastInput < IDLE) add(current, TICK / 1000, 0)
  }, TICK)
  setInterval(() => flush(), FLUSH_EVERY)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush({ closing: true }) })
  window.addEventListener('pagehide', () => flush({ closing: true }))
}
