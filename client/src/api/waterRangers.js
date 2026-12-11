/**
 * Water Rangers API Client
 * Calls through backend proxy at /api/wr/* to avoid CORS
 * Server-side: WATERRANGERS_API_KEY env var
 */
import api from '../utils/api'

// In-memory cache with 5 min TTL
const cache = new Map()
const TTL = 5 * 60 * 1000

function getCached(key) {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() - entry.ts > TTL) { cache.delete(key); return null }
  return entry.data
}

async function wrGet(path, params = {}) {
  // Build cache key from path + params
  const cacheKey = path + JSON.stringify(params)
  const cached = getCached(cacheKey)
  if (cached) return cached

  const query = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') query.set(k, v)
  })
  const qs = query.toString()
  const url = `/wr${path}${qs ? '?' + qs : ''}`

  const { data } = await api.get(url)
  cache.set(cacheKey, { data, ts: Date.now() })
  return data
}

// Normalize response — API may return array or {key: array}
function norm(data, key) {
  if (Array.isArray(data)) return data
  if (data && Array.isArray(data[key])) return data[key]
  if (data && Array.isArray(data.data)) return data.data
  return []
}

// ── Locations ────────────────────────────────────────────────────────────────
export async function getLocations(opts = {}) {
  const { page = 1, perPage = 100, country, ...rest } = opts
  const data = await wrGet('/locations', { page, per_page: perPage, country, ...rest })
  return { raw: data, items: norm(data, 'locations'), page }
}

// Bulk: load ALL locations (server caches for 30min). Cached in memory for the
// life of the SPA session so navigating between the Map and Observations tabs
// doesn't re-download and re-parse the full ~10MB payload every time — that
// was the "sites take minutes to load" on every visit. First load hits the
// (warm) server; every visit after is instant. clearLocationsCache() forces a
// fresh pull if ever needed.
let _allLocationsCache = null
export async function getAllLocations() {
  if (_allLocationsCache && _allLocationsCache.length) return _allLocationsCache
  const { data } = await api.get('/wr/locations-all')
  _allLocationsCache = data.locations || []
  return _allLocationsCache
}
export const clearLocationsCache = () => { _allLocationsCache = null }

export const getLocation = (id) => wrGet(`/locations/${id}`)
export const getLocationObservations = (id, opts = {}) =>
  wrGet(`/locations/${id}/observations`, { page: opts.page || 1, per_page: opts.perPage || 50 })

// ── Observations ─────────────────────────────────────────────────────────────
export async function getObservations(opts = {}) {
  const { page = 1, perPage = 50, locationId, datasetId, ...rest } = opts
  const params = { page, per_page: perPage, ...rest }
  if (locationId) params.location_id = locationId
  if (datasetId) params.dataset_id = datasetId
  const data = await wrGet('/observations', params)
  return { raw: data, items: norm(data, 'observations'), page }
}

export const getObservation = (id) => wrGet(`/observations/${id}`)

// ── Datasets ─────────────────────────────────────────────────────────────────
export async function getDatasets(opts = {}) {
  const { page = 1, perPage = 50, ...rest } = opts
  const data = await wrGet('/datasets', { page, per_page: perPage, ...rest })
  return { raw: data, items: norm(data, 'datasets'), page }
}

// Bulk: the WHOLE datasets list in ONE request. The server keeps it warm in
// memory (stale-while-revalidate + de-duped upstream load), so this returns in
// ~ms once warm instead of the browser paging through 6× 10–20s calls. Falls
// back to the paginated getDatasets loop if this endpoint isn't available.
export async function getAllDatasets() {
  const { data } = await api.get('/wr/datasets-all')
  return data.datasets || []
}

export const getDataset = (id) => wrGet(`/datasets/${id}`)
// v2: server now paginates and returns the complete site list (was 20-cap).
// Bumping the cache-key salt forces a fresh fetch so users with a stale
// 5-min cache entry from before the server change don't see the old 20.
export const getDatasetLocations = (id) => wrGet(`/datasets/${id}/locations`, { _v: 2 })
export const getDatasetObservations = (id, opts = {}) =>
  wrGet(`/datasets/${id}/observations`, { page: opts.page || 1, per_page: opts.perPage || 50 })
export const getDatasetForm = (id) => wrGet(`/datasets/${id}/form`)

// ── Organizations ────────────────────────────────────────────────────────────
export async function getOrganizations(opts = {}) {
  const { page = 1, perPage = 50 } = opts
  const data = await wrGet('/organizations', { page, per_page: perPage })
  return { raw: data, items: norm(data, 'organizations'), page }
}

// Bulk: the WHOLE organizations list in ONE warm request (see getAllDatasets).
export async function getAllOrganizations() {
  const { data } = await api.get('/wr/organizations-all')
  return data.organizations || []
}

export const getOrganization = (id) => wrGet(`/organizations/${id}`)

// ── Points of Interest ───────────────────────────────────────────────────────
export async function getPOIs(opts = {}) {
  const { page = 1, perPage = 50 } = opts
  const data = await wrGet('/poi', { page, per_page: perPage })
  return { raw: data, items: norm(data, 'poi'), page }
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export const isConfigured = () => true  // Key is server-side now
export const clearCache = () => cache.clear()

export const QA_STATUS = {
  // Water Rangers' real `checked` values, worded as on data.waterrangers.com
  review_needed: { label: 'Needs review', color: '#f59e0b', desc: 'Flagged by an automatic check, not yet marked as checked' },
  marked_correct: { label: 'Marked correct by collector', color: '#38bdf8', desc: 'Marked correct by the data collector (an admin may still review it)' },
  owner_approved: { label: 'Approved by dataset admin', color: '#10b981', desc: 'Approved by the dataset admin' },
  issue_detected: { label: 'Issue detected', color: '#ef4444', desc: 'Water Rangers detected an issue with this observation' },
  raw: { label: 'Raw', color: '#94a3b8', desc: 'Unreviewed data' },
  reviewed: { label: 'Reviewed', color: '#f59e0b', desc: 'Initial review done' },
  qc_complete: { label: 'QC Complete', color: '#10b981', desc: 'Quality control passed' },
  issue_found: { label: 'Issue Found', color: '#ef4444', desc: 'Data quality issue detected' },
}

export default {
  getLocations, getLocation, getLocationObservations,
  getObservations, getObservation,
  getDatasets, getAllDatasets, getDataset, getDatasetLocations, getDatasetObservations, getDatasetForm,
  getOrganizations, getAllOrganizations, getOrganization,
  getPOIs, isConfigured, clearCache, QA_STATUS,
}

// How to show an observation's automatic-check note (qa_notes).
// Water Rangers keeps the original "Review needed: ..." text even after the
// flag has been dealt with, so the status decides how we present it:
//   - marked_correct / owner_approved / qc_complete -> 'cleared': shown with
//     who cleared it (wording from data.waterrangers.com)
//   - review_needed, or ANY other / missing / unknown status -> 'warn': the
//     original orange warning. Safe default: we never hide a warning unless
//     Water Rangers says it was cleared.
// Returns null only when there is no note at all.
const QA_CLEARED_BY = {
  marked_correct: 'Marked correct by the data collector (an admin may still review it)',
  owner_approved: 'Approved by the dataset admin',
  qc_complete: 'Quality check complete',
}
export function qaNoteInfo(o) {
  const note = String(o?.qa_notes ?? '').trim()
  if (!note) return null
  const st = String(o?.checked ?? '').trim()
  const by = Object.prototype.hasOwnProperty.call(QA_CLEARED_BY, st) ? QA_CLEARED_BY[st] : null
  if (!by) return { kind: 'warn', text: note }
  return { kind: 'cleared', text: note.replace(/^review needed:\s*/i, ''), by }
}
