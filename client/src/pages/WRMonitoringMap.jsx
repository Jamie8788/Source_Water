/**
 * WRMonitoringMap — ALL Water Rangers locations (9,444+) on interactive map
 * - Real Leaflet map with every monitoring site
 * - Color-coded by water body type
 * - Photos from locations
 * - Plain English: "What's monitored here?"
 * - Filters: country, water body type, parameter, active/dormant
 * - CSV export
 */
import { useState, useEffect, useCallback, useMemo, useRef, memo, useDeferredValue } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker, Marker, Popup, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.markercluster' // side-effect: adds L.markerClusterGroup used by SitesClusterLayer
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import {
  MapPin, RefreshCw, AlertTriangle, X, Download, Filter,
  ExternalLink, Search, Globe, Droplets, Camera, Activity, ChevronRight, Sparkles,
  Layers, Flame, MessageSquare, GitCompare, Map as MapIcon, Sun, Moon, Mountain,
} from 'lucide-react'
import { getAllLocations, getLocations, getLocationObservations } from '../api/waterRangers'
import { matchParam } from '../utils/waterParams'
import { getWRParameter, formatQaRange, WR_NA } from '../utils/wrParameters'
import { getPlainEnglish, unitPlain } from '../utils/plainEnglishParams'
import ParameterDeepDive from '../components/ParameterDeepDive'
import { useAuth } from '../context/AuthContext'
import api from '../utils/api'
import { MapToolsLayer, MapToolsToolbar, WaypointModal } from '../components/MapTools'
import HeatLayer from '../components/map/HeatLayer'
import StoryLayer, { MapClickCatcher, StoryModal, VIBES } from '../components/map/StoryLayer'
import CompareDrawer from '../components/map/CompareDrawer'
import CompareDeepDive from '../components/map/CompareDeepDive'
import { equipmentName } from '../api/wrEquipment'

// Color by water body type
const BODY_COLORS = {
  river_or_stream: '#3b82f6', lake: '#06b6d4', pond: '#14b8a6',
  wetland: '#10b981', ocean: '#1d4ed8', estuary: '#6366f1',
  canal: '#8b5cf6', reservoir: '#0ea5e9', spring: '#22d3ee',
  channelized_stream: '#a78bfa', ditch: '#a3a3a3', other: '#f59e0b',
}

// Plain English for water body types
const BODY_LABELS = {
  river_or_stream: 'River / Stream', lake: 'Lake', pond: 'Pond',
  wetland: 'Wetland', ocean: 'Ocean', estuary: 'Estuary',
  canal: 'Canal', reservoir: 'Reservoir', spring: 'Spring',
  channelized_stream: 'Channelized Stream', ditch: 'Ditch',
  other: 'Other / Unclassified',
}

// Known water body types — anything NOT in here is treated as "other"
// and rendered with the orange fallback color. Keeps the legend honest.
const KNOWN_BODY_TYPES = new Set([
  'river_or_stream','lake','pond','wetland','ocean','estuary',
  'canal','reservoir','spring','channelized_stream','ditch',
])

// Tile-layer themes for the map. Pure swap — Water Rangers data flows
// through the same `mappable` array regardless of which basemap is shown.
// NOTE: Carto's basemap CDN (basemaps.cartocdn.com) now requires an API key and
// stamps "API KEY REQUIRED" across the tiles. Use Esri's free, no-key grey
// canvas layers instead — same clean light/dark look, no key, no watermark.
// maxNativeZoom = the deepest zoom each provider actually publishes tiles for.
// Past it, Leaflet upscales the last real tile instead of requesting tiles that
// don't exist — which is what produced the "Map data not yet available"
// placeholders when zooming in. Esri's Canvas (light/dark) basemaps stop at 16,
// World_Imagery goes to 19, OpenTopoMap to 17.
const THEME_LAYERS = {
  dark:      { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',  attribution: 'Tiles &copy; Esri', icon: Moon,     label: 'Dark',      maxNativeZoom: 16 },
  light:     { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', attribution: 'Tiles &copy; Esri', icon: Sun,      label: 'Light',     maxNativeZoom: 16 },
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: 'Tiles &copy; Esri', icon: MapIcon,  label: 'Satellite', maxNativeZoom: 19 },
  topo:      { url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', attribution: '&copy; OpenTopoMap (CC-BY-SA)', icon: Mountain, label: 'Topo',      maxNativeZoom: 17 },
}
const MAP_MAX_ZOOM = 19

// Decorative emoji prefixes per parameter category. The descriptive text
// after the emoji is pulled from Water Rangers — never invented.
const PARAM_EMOJI = {
  ph: '🧪', oxygen: '💨', dissolved_oxygen: '💨', conductivity: '⚡',
  turbidity: '👁️', water_temperature: '🌡️', air_temperature: '🌡️',
  chlorine: '🧴', hardness: '💎', alkalinity: '🛡️',
  phosphate: '🌿', phosphates: '🌿', total_phosphorus: '🌿',
  nitrate: '🌱', nitrite: '🌱',
  secchi_depth: '📏', chlorophyll_a: '🟢', water_depth: '📏',
  flow: '🌊', salinity: '🧂', tds: '🧂',
  e_coli: '🦠', enterococci: '🦠', total_coliform: '🦠',
}

// Build a WR-cited explanation string. If WR publishes a "What is it?"
// popup we use it. Otherwise we fall back to the WR-listed label and
// say nothing else (no invented description, no fake range).
function getParamExplain(param) {
  if (!param) return '📋 Unknown parameter'
  const wr = getWRParameter(param)
  const key = String(param).toLowerCase().replace(/\s+/g, '_')
  const emoji = PARAM_EMOJI[key] || PARAM_EMOJI[wr?.key] || '📋'
  if (!wr) {
    return `${emoji} ${String(param).replace(/_/g, ' ')} — ${WR_NA}`
  }
  if (wr.whatIsIt) return `${emoji} ${wr.label} — ${wr.whatIsIt}`
  const safe = formatQaRange(wr.qaSafe, wr.unit)
  if (safe) return `${emoji} ${wr.label} — Water Rangers QA "needs review" band: ${safe}.`
  return `${emoji} ${wr.label} — ${WR_NA}`
}

// NOTE: a custom iconCreateFunction that summed per-site counts via
// cluster.getAllChildMarkers() was removed — on a 9,520-marker map it
// walked the entire marker subtree on every zoom/pan and froze the page.
// markercluster's default icon uses an O(1) cached child count, which is
// what we rely on now. Combo "+N" pins are a small fraction of markers,
// so cluster numbers stay within a hair of the true site total.

// Single-site marker pulled out so the parent JSX stays readable.
// Compare button is intentionally big + full-width because users were
// missing the small inline pill. The button's label and colour reflect
// the current compare state (no A picked → "Compare", A picked but not
// this → "Compare with A", this is A or B → check + label).
// Memoised so a Compare/select click only re-renders the 1–2 markers whose
// isA/isB actually changed — NOT all ~9,471 (that full re-render was the
// "hangs for minutes" freeze). Props are kept primitive (isA/isB booleans,
// stable callbacks) so React.memo can skip the untouched markers.
const SiteCircleMarker = memo(function SiteCircleMarker({ site, isA, isB, onSelect, onCompare }) {
  const color = BODY_COLORS[site.water_body_type] || BODY_COLORS.other
  const compareLabel = isA ? '✓ Comparing as Site A'
    : isB ? '✓ Comparing as Site B'
    : '⇄ Compare this site'
  const compareBg = isA ? '#60a5fa'
    : isB ? '#34d399'
    : 'linear-gradient(135deg,#6366f1,#7c3aed)'
  return (
    <CircleMarker center={[parseFloat(site.latitude), parseFloat(site.longitude)]}
      radius={isA || isB ? 8 : 5}
      fillColor={color} color={isA ? '#60a5fa' : isB ? '#34d399' : color}
      weight={isA || isB ? 2.5 : 1} opacity={0.9} fillOpacity={0.6}
      eventHandlers={{ click: () => onSelect(site) }}>
      <Popup maxWidth={340}>
        <div style={{ fontSize: 12, lineHeight: 1.5 }}>
          <strong style={{ fontSize: 13 }}>{site.name}</strong><br />
          <span style={{ color: '#666' }}>{BODY_LABELS[site.water_body_type] || site.water_body_type} · {site.country}</span><br />
          {site.body_of_water && <span style={{ color: '#888' }}>{site.body_of_water}</span>}
          {site.reference_photo_url && (
            <img src={site.reference_photo_url} alt={site.name} style={{ width: '100%', borderRadius: 6, marginTop: 6, maxHeight: 120, objectFit: 'cover' }}
              onError={e => e.target.style.display = 'none'} />
          )}
          {site.tested_parameters && (
            <div style={{ marginTop: 4, fontSize: 11 }}>
              <strong>What's monitored here:</strong><br />
              {site.tested_parameters.slice(0, 5).map(p => getParamExplain(p)).join('\n')}
              {site.tested_parameters.length > 5 && `\n+${site.tested_parameters.length - 5} more`}
            </div>
          )}
          {/* Big, full-width Compare button — was too small as a pill */}
          <button
            onClick={(e) => { e.stopPropagation(); onCompare(site) }}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              width: '100%', marginTop: 10, padding: '9px 12px',
              borderRadius: 10, fontSize: 12.5, fontWeight: 800, cursor: 'pointer',
              background: compareBg, color: '#fff',
              border: 'none', boxShadow: '0 4px 12px rgba(99,102,241,0.35)',
              letterSpacing: '0.02em',
            }}
          >{compareLabel}</button>
          {site.permalink && (
            <a href={site.permalink} target="_blank" rel="noreferrer"
              style={{ display: 'inline-block', marginTop: 6, color: '#6366f1', fontSize: 11, fontWeight: 600 }}
            >View full record on Water Rangers ↗</a>
          )}
        </div>
      </Popup>
    </CircleMarker>
  )
})

function FitBounds({ locations }) {
  const map = useMap()
  useEffect(() => {
    if (locations.length === 0) return
    const bounds = locations.filter(l => l.latitude && l.longitude)
      .map(l => [parseFloat(l.latitude), parseFloat(l.longitude)])
    if (bounds.length > 0) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 10 })
  }, [locations.length > 0]) // only fit on first load
  return null
}

// When the user toggles the Stories layer on and there's at least one
// story, fly the map to fit the story pins. Elaine #81: clicking
// "Stories (1)" wasn't always making the pin visible because the user
// was zoomed out / panned elsewhere — now the click reliably brings
// them into view.
function FitStoriesOnShow({ stories, visible }) {
  const map = useMap()
  useEffect(() => {
    if (!visible) return
    const pts = (stories || [])
      .map(s => [parseFloat(s.latitude), parseFloat(s.longitude)])
      .filter(([la, ln]) => Number.isFinite(la) && Number.isFinite(ln))
    if (pts.length === 0) return
    if (pts.length === 1) {
      map.flyTo(pts[0], Math.max(map.getZoom(), 8), { duration: 0.8 })
    } else {
      map.fitBounds(pts, { padding: [40, 40], maxZoom: 9 })
    }
  }, [visible, (stories || []).length])
  return null
}

// Tablet = a touch-PRIMARY device on a narrow screen. Both conditions must
// hold, which deliberately excludes touch-enabled laptops/desktops: their
// primary pointer is a trackpad/mouse ('fine'), and they're wider than
// 1024px. So a 15" laptop never matches — the tablet-only map tuning below
// can't change the desktop/laptop experience. Computed once at load.
const IS_TABLET = typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(pointer: coarse)').matches
  && window.innerWidth <= 1024

// Below this zoom a tablet shows the heatmap; at/above it, clickable dots.
const TABLET_DOTS_ZOOM = 8

// Reports the map's zoom + bounds up to the page after every zoom/pan, so
// the tablet auto-switch (heatmap vs dots) and viewport marker-filtering can
// react. No-op visually.
function MapStateWatcher({ onChange }) {
  const map = useMapEvents({
    zoomend: () => onChange(map.getZoom(), map.getBounds()),
    moveend: () => onChange(map.getZoom(), map.getBounds()),
  })
  return null
}

// Native Leaflet cluster layer. This is the whole reason the map is now fast at
// every zoom: instead of React creating ~9,500 <CircleMarker> components (each
// with a popup subtree) and reconciling them on every render — which froze the
// map — we add plain L.circleMarker layers to an L.markerClusterGroup in one
// bulk call. Leaflet does the clustering itself, exactly like the Water Rangers
// map. Clicking a marker opens the rich detail card (onSelect); the Compare
// button lives inside that card.
function SitesClusterLayer({ sites, compareAId, compareBId, onSelect }) {
  const map = useMap()
  const groupRef = useRef(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  useEffect(() => {
    const group = L.markerClusterGroup({
      chunkedLoading: true,
      chunkInterval: 200,
      chunkDelay: 50,
      maxClusterRadius: 55,
      showCoverageOnHover: false,
      removeOutsideVisibleBounds: true,
      spiderfyOnMaxZoom: true,
    })
    groupRef.current = group
    map.addLayer(group)
    return () => { map.removeLayer(group); groupRef.current = null }
  }, [map])

  useEffect(() => {
    const group = groupRef.current
    if (!group) return
    group.clearLayers()
    const markers = []
    for (const site of sites) {
      const lat = parseFloat(site.latitude), lng = parseFloat(site.longitude)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
      const isA = site.id === compareAId
      const isB = site.id === compareBId
      const color = BODY_COLORS[site.water_body_type] || BODY_COLORS.other
      const m = L.circleMarker([lat, lng], {
        radius: isA || isB ? 8 : 5,
        fillColor: color,
        color: isA ? '#60a5fa' : isB ? '#34d399' : color,
        weight: isA || isB ? 2.5 : 1,
        opacity: 0.9,
        fillOpacity: 0.6,
      })
      m.on('click', () => onSelectRef.current?.(site))
      markers.push(m)
    }
    group.addLayers(markers) // one bulk insert — the fast native path
  }, [sites, compareAId, compareBId])

  return null
}

export default function WRMonitoringMap() {
  const { user } = useAuth()
  const isAuthed = !!user

  const [allLocations, setAllLocations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selected, setSelected] = useState(null)
  // Press Escape to close the site detail card — one more easy way out besides
  // the × button and clicking the dimmed backdrop.
  useEffect(() => {
    if (!selected) return
    const onKey = e => { if (e.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])
  const [showFilters, setShowFilters] = useState(false)

  // ── Map tools (additive overlay — never touches WR data) ──
  const [toolMode, setToolMode] = useState('off')           // 'off' | 'measure' | 'waypoint' | 'story'
  const [measurePoints, setMeasurePoints] = useState([])
  const [measureClosed, setMeasureClosed] = useState(false)
  const [waypoints, setWaypoints] = useState([])
  const [waypointsVisible, setWaypointsVisible] = useState(true)
  const [wpModal, setWpModal] = useState({ open: false, mode: 'create', latlng: null, initial: null })
  const [wpBusy, setWpBusy] = useState(false)
  const [wpError, setWpError] = useState(null)

  // ── Visualization controls (additive — purely client-side, no API impact) ──
  const [theme, setTheme]           = useState('light')       // dark | light | satellite | topo — Elaine #81 wants light by default
  const [viewMode, setViewMode]     = useState('dots')        // dots | heat (user's explicit choice)
  // Tablet auto-switch: zoomed out → heatmap (no cluster freeze), zoomed in
  // → real clickable dots (few in view = fast). On by default for tablets,
  // turned off the moment the user taps Dots/Heat themselves. Never active
  // on desktop/laptop (IS_TABLET is false there).
  const [tabletAuto, setTabletAuto] = useState(IS_TABLET)
  const [mapZoom, setMapZoom]       = useState(3)
  const [mapBounds, setMapBounds]   = useState(null)
  const [storiesVisible, setStoriesVisible] = useState(true)
  const [stories, setStories]       = useState([])
  const [storyModal, setStoryModal] = useState({ open: false, mode: 'create', latlng: null, initial: null })
  const [storyBusy, setStoryBusy]   = useState(false)
  const [storyError, setStoryError] = useState(null)

  // ── Compare two sites side-by-side (Stories never trigger this) ──
  const [compareA, setCompareA] = useState(null)
  const [compareB, setCompareB] = useState(null)
  const [obsA, setObsA] = useState([])
  const [obsB, setObsB] = useState([])
  const [obsCmpLoading, setObsCmpLoading] = useState(false)
  const [deepDiveOpen, setDeepDiveOpen] = useState(false)

  // Load community stories — globally visible to all signed-in users
  useEffect(() => {
    if (!isAuthed) { setStories([]); return }
    let cancelled = false
    api.get('/map-stories')
      .then(r => { if (!cancelled) setStories(r.data?.stories || []) })
      .catch(() => { /* silent — story layer is optional */ })
    return () => { cancelled = true }
  }, [isAuthed])

  const openCreateStory = (latlng) => {
    if (!isAuthed) return
    setStoryError(null)
    setStoryModal({ open: true, mode: 'create', latlng, initial: null })
  }
  const openEditStory = (s) => {
    setStoryError(null)
    setStoryModal({ open: true, mode: 'edit', latlng: { lat: s.latitude, lng: s.longitude }, initial: s })
  }
  const closeStoryModal = () => { if (!storyBusy) setStoryModal({ open: false, mode: 'create', latlng: null, initial: null }) }
  const saveStory = async (form) => {
    setStoryBusy(true); setStoryError(null)
    try {
      if (storyModal.mode === 'edit' && storyModal.initial) {
        const r = await api.put(`/map-stories/${storyModal.initial.id}`, form)
        const updated = r.data?.story
        setStories(list => list.map(s => s.id === updated.id ? updated : s))
      } else {
        const payload = { ...form, latitude: storyModal.latlng.lat, longitude: storyModal.latlng.lng }
        const r = await api.post('/map-stories', payload)
        const created = r.data?.story
        setStories(list => [created, ...list])
        setToolMode('off')
      }
      setStoryModal({ open: false, mode: 'create', latlng: null, initial: null })
    } catch (e) {
      setStoryError(e?.response?.data?.error || e?.message || 'Could not save story')
    } finally { setStoryBusy(false) }
  }
  const deleteStory = async (s) => {
    if (!confirm('Delete this story for everyone?')) return
    try {
      await api.delete(`/map-stories/${s.id}`)
      setStories(list => list.filter(x => x.id !== s.id))
    } catch (e) {
      alert(e?.response?.data?.error || e?.message || 'Could not delete story')
    }
  }

  // Esc cancels story-drop mode so the user is never trapped in cross-hair mode.
  useEffect(() => {
    if (toolMode !== 'story') return
    const onKey = (e) => { if (e.key === 'Escape') setToolMode('off') }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toolMode])

  // Compare flow — pick A from a popup, then B; we fetch B's observations on demand.
  // A's observations are already loaded by the deep-dive flow when A is the
  // currently-selected site, but we re-fetch defensively so Compare works
  // even if A was picked without ever opening the deep-dive panel.
  // Refs mirror the compare state so pickForCompare can be a STABLE callback
  // (empty deps). If it changed identity on every compare, every marker would
  // get a new onCompare prop and React.memo couldn't skip them — bringing the
  // freeze back. With a stable callback, only the 1–2 markers whose isA/isB
  // flips actually re-render.
  const compareARef = useRef(null); compareARef.current = compareA
  const compareBRef = useRef(null); compareBRef.current = compareB
  const pickForCompare = useCallback(async (loc) => {
    const A = compareARef.current, B = compareBRef.current
    if (!A) {
      setCompareA(loc); setCompareB(null); setObsA([]); setObsB([])
      // The search box is usually still holding the name of the site the
      // user just picked, which filters the map down to that ONE site — so
      // they can't see any other site to pick as B. Clear the search and
      // close the popup so the whole map reappears for picking the 2nd site.
      setSearchText('')
      setSelected(null)
      setObsCmpLoading(true)
      try {
        const data = await getLocationObservations(loc.id, { perPage: 200 })
        const items = Array.isArray(data?.observations) ? data.observations
          : Array.isArray(data) ? data
          : Array.isArray(data?.data) ? data.data : []
        setObsA(items)
      } catch { setObsA([]) }
      finally { setObsCmpLoading(false) }
      return
    }
    if (A && !B && loc.id !== A.id) {
      setCompareB(loc)
      setObsCmpLoading(true)
      try {
        const data = await getLocationObservations(loc.id, { perPage: 200 })
        const items = Array.isArray(data?.observations) ? data.observations
          : Array.isArray(data) ? data
          : Array.isArray(data?.data) ? data.data : []
        setObsB(items)
      } catch { setObsB([]) }
      finally { setObsCmpLoading(false) }
      // Auto-open the full-screen deep-dive the moment the 2nd site is
      // locked in. The bottom drawer was getting buried under WR popups
      // + scoreboard so users couldn't find the launch button.
      setSelected(null)            // close any open site detail modal
      setDeepDiveOpen(true)
      return
    }
    // Already comparing two — re-anchor: this becomes the new A, clear B.
    setCompareA(loc); setCompareB(null); setObsB([])
    setObsCmpLoading(true)
    try {
      const data = await getLocationObservations(loc.id, { perPage: 200 })
      const items = Array.isArray(data?.observations) ? data.observations
        : Array.isArray(data) ? data
        : Array.isArray(data?.data) ? data.data : []
      setObsA(items)
    } catch { setObsA([]) }
    finally { setObsCmpLoading(false) }
  }, [])
  const clearCompare = () => { setCompareA(null); setCompareB(null); setObsA([]); setObsB([]); setDeepDiveOpen(false) }

  // Load this user's personal waypoints (scoped server-side by user_id)
  useEffect(() => {
    if (!isAuthed) { setWaypoints([]); return }
    let cancelled = false
    api.get('/waypoints')
      .then(r => { if (!cancelled) setWaypoints(r.data?.waypoints || []) })
      .catch(() => { /* silent — toolbar still works for measure */ })
    return () => { cancelled = true }
  }, [isAuthed])

  const clearMeasure = () => { setMeasurePoints([]); setMeasureClosed(false) }

  const openCreateWaypoint = (latlng) => {
    if (!isAuthed) return
    setWpError(null)
    setWpModal({ open: true, mode: 'create', latlng, initial: null })
  }
  const openEditWaypoint = (w) => {
    setWpError(null)
    setWpModal({ open: true, mode: 'edit', latlng: { lat: w.latitude, lng: w.longitude }, initial: w })
  }
  const closeWaypointModal = () => { if (!wpBusy) setWpModal({ open: false, mode: 'create', latlng: null, initial: null }) }

  const saveWaypoint = async (form) => {
    setWpBusy(true); setWpError(null)
    try {
      if (wpModal.mode === 'edit' && wpModal.initial) {
        const r = await api.put(`/waypoints/${wpModal.initial.id}`, form)
        const updated = r.data?.waypoint
        setWaypoints(list => list.map(w => w.id === updated.id ? updated : w))
      } else {
        const payload = { ...form, latitude: wpModal.latlng.lat, longitude: wpModal.latlng.lng }
        const r = await api.post('/waypoints', payload)
        const created = r.data?.waypoint
        setWaypoints(list => [created, ...list])
        setToolMode('off')
      }
      setWpModal({ open: false, mode: 'create', latlng: null, initial: null })
    } catch (e) {
      setWpError(e?.response?.data?.error || e?.message || 'Could not save waypoint')
    } finally {
      setWpBusy(false)
    }
  }

  const deleteWaypoint = async (id) => {
    if (!confirm('Delete this waypoint? This cannot be undone.')) return
    try {
      await api.delete(`/waypoints/${id}`)
      setWaypoints(list => list.filter(w => w.id !== id))
    } catch (e) {
      alert(e?.response?.data?.error || e?.message || 'Could not delete waypoint')
    }
  }

  // Site observations + deep-dive panel state — fetched on demand when a site is selected
  const [siteObs, setSiteObs] = useState([])
  const [siteObsLoading, setSiteObsLoading] = useState(false)
  const [siteObsError, setSiteObsError] = useState(null)
  const [deepDiveParam, setDeepDiveParam] = useState(null)

  // Filters — initial searchText comes from ?q= so the global TopBar search
  // can deep-link straight into the map with the user's query already applied.
  const [searchParams, setSearchParams] = useSearchParams()
  const [countryFilter, setCountryFilter] = useState('')
  const [bodyFilter, setBodyFilter] = useState('')
  const [paramFilter, setParamFilter] = useState('')
  const [searchText, setSearchText] = useState(() => searchParams.get('q') || '')
  const [activeOnly, setActiveOnly] = useState(false)
  // The text input updates `searchText` instantly (snappy typing), but the
  // expensive filtering of ~9,500 sites + re-clustering runs against this
  // deferred copy at a lower priority — so keystrokes never block the UI.
  const deferredSearch = useDeferredValue(searchText)

  // Keep state and URL in sync — clearing the search drops ?q= from the URL too.
  useEffect(() => {
    const current = searchParams.get('q') || ''
    if (current === searchText) return
    const next = new URLSearchParams(searchParams)
    if (searchText) next.set('q', searchText); else next.delete('q')
    setSearchParams(next, { replace: true })
  }, [searchText])

  // URL → state sync. The searchText useState initializer only runs on
  // first mount. If the user is ALREADY on this page and uses the global
  // TopBar search, react-router just updates ?q= without remounting — so
  // the new query was silently ignored and "nothing happened" (Elaine).
  // This pulls an externally-changed ?q= into searchText, which then
  // re-keys the map and FitBounds zooms to the matching site.
  useEffect(() => {
    const current = searchParams.get('q') || ''
    setSearchText(prev => (prev === current ? prev : current))
  }, [searchParams])

  const [loadMsg, setLoadMsg] = useState('')

  // Load ALL locations via bulk endpoint (server fetches in parallel, cached 1hr)
  const loadAll = useCallback(async () => {
    setLoading(true); setError(null)
    setLoadMsg('Connecting to Water Rangers...')
    try {
      const locations = await getAllLocations()
      setAllLocations(locations)
      setLoadMsg('')
    } catch (e) {
      setError(e.message)
      setLoadMsg('')
    }
    finally { setLoading(false) }
  }, [])

  // Fetch this site's observations whenever a new one is selected.
  // We need real readings for the deep-dive panels (chart, anomalies, AI).
  useEffect(() => {
    if (!selected) { setSiteObs([]); setSiteObsError(null); return }
    let cancelled = false
    setSiteObsLoading(true); setSiteObsError(null); setSiteObs([])
    getLocationObservations(selected.id, { perPage: 200 })
      .then(data => {
        if (cancelled) return
        const items = Array.isArray(data?.observations) ? data.observations
          : Array.isArray(data) ? data
          : Array.isArray(data?.data) ? data.data : []
        setSiteObs(items)
      })
      .catch(e => { if (!cancelled) setSiteObsError(e?.message || 'Could not load observations.') })
      .finally(() => { if (!cancelled) setSiteObsLoading(false) })
    return () => { cancelled = true }
  }, [selected])

  useEffect(() => {
    loadAll()
    // Update loading message while waiting
    const msgs = [
      'Fetching monitoring sites from Water Rangers...',
      'Loading locations across Canada, US, UK...',
      'Almost there — caching for instant future loads...',
      'First load takes ~15 seconds, then it\'s instant...',
    ]
    let i = 0
    const iv = setInterval(() => { i = (i + 1) % msgs.length; setLoadMsg(msgs[i]) }, 4000)
    return () => clearInterval(iv)
  }, [loadAll])

  // Unique values for filters
  const countries = useMemo(() => [...new Set(allLocations.map(l => l.country).filter(Boolean))].sort(), [allLocations])
  const bodyTypes = useMemo(() => [...new Set(allLocations.map(l => l.water_body_type).filter(Boolean))].sort(), [allLocations])
  // Precomputed once per data load. These counts were previously recomputed by
  // filtering all ~9,500 sites for EVERY <option>, on EVERY render — roughly
  // 9,500 × (countries + body types) scans per paint. Now a single pass.
  const countryCounts = useMemo(() => {
    const m = new Map()
    for (const l of allLocations) if (l.country) m.set(l.country, (m.get(l.country) || 0) + 1)
    return m
  }, [allLocations])
  const bodyCounts = useMemo(() => {
    const m = new Map()
    for (const l of allLocations) if (l.water_body_type) m.set(l.water_body_type, (m.get(l.water_body_type) || 0) + 1)
    return m
  }, [allLocations])
  const allParams = useMemo(() => {
    const s = new Set()
    allLocations.forEach(l => (l.tested_parameters || []).forEach(p => s.add(p)))
    return [...s].sort()
  }, [allLocations])
  // Apply filters
  const filtered = useMemo(() => {
    return allLocations.filter(l => {
      if (countryFilter && l.country !== countryFilter) return false
      if (bodyFilter) {
        if (bodyFilter === 'other') {
          if (KNOWN_BODY_TYPES.has(l.water_body_type)) return false
        } else if (l.water_body_type !== bodyFilter) return false
      }
      if (paramFilter && !(l.tested_parameters || []).includes(paramFilter)) return false
      if (activeOnly) {
        if (!l.last_observation_at) return false
        const last = new Date(l.last_observation_at)
        const yearAgo = new Date(); yearAgo.setFullYear(yearAgo.getFullYear() - 1)
        if (last < yearAgo) return false
      }
      if (deferredSearch) {
        const s = deferredSearch.toLowerCase()
        if (!(l.name || '').toLowerCase().includes(s) && !(l.body_of_water || '').toLowerCase().includes(s) && !(l.country || '').toLowerCase().includes(s)) return false
      }
      return true
    })
  }, [allLocations, countryFilter, bodyFilter, paramFilter, deferredSearch, activeOnly])

  // Only sites with a real, in-range coordinate can be plotted. WR has a
  // handful (≈7) with 0,0 or out-of-range junk coords — excluding them keeps
  // the cluster total honest and stops a phantom marker off the Gulf of
  // Guinea. `mappable.length` is what the header reports as "shown".
  // Memoized: without this, `mappable` was a brand-new array on every render
  // (pan, zoom, hover, select), so the dotsSource memo below saw a changed
  // reference every time and rebuilt all ~9,500 marker elements — a major
  // source of the interaction lag.
  const mappable = useMemo(() => filtered.filter(l => {
    const lat = parseFloat(l.latitude), lng = parseFloat(l.longitude)
    return Number.isFinite(lat) && Number.isFinite(lng) &&
           lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 &&
           !(lat === 0 && lng === 0)
  }), [filtered])
  const withPhotos = useMemo(() => allLocations.filter(l => l.reference_photo_url).length, [allLocations])

  const TABLET_DOTS_ZOOM = 8
  // Heatmap only when the user picks it, or the tablet auto-switch at low zoom.
  // Dots/clusters stay dots at every zoom on desktop — like Water Rangers.
  const showHeat = viewMode === 'heat'
    || (IS_TABLET && tabletAuto && mapZoom < TABLET_DOTS_ZOOM)

  // The full mappable set is handed straight to a NATIVE Leaflet cluster layer
  // (see SitesClusterLayer). Leaflet clusters all ~9,500 points itself, fast, at
  // every zoom — no React element is created per marker, which is what used to
  // freeze the map. No viewport filtering needed.
  const dotsSource = mappable

  // Build the ~9,500 marker elements ONCE per data/selection change, not on
  // every render. Background context updates (access heartbeat, message polls,
  // etc.) re-render this component; without this memo each of those re-created
  // all marker elements, which is what made the map progressively janky and
  // laggy on zoom when the app was left open. Only compare-selection ids and the
  // source list can change the markers, so those are the only deps.
  // Heatmap points — MEMOIZED so leaflet.heat isn't destroyed and rebuilt
  // over thousands of points on every pan (that rebuild was the tablet pan
  // lag). On tablet, also down-sample to ~2,000 points: a density heatmap
  // looks identical but redraws far faster on a weak GPU. Desktop/laptop
  // keeps the full point set (IS_TABLET false) — only the stable reference
  // changes there, which is visually identical and slightly cheaper.
  const heatPoints = useMemo(() => {
    const pts = mappable.map(l => ({ lat: parseFloat(l.latitude), lng: parseFloat(l.longitude), intensity: 0.6 }))
    if (IS_TABLET && pts.length > 2000) {
      const step = Math.ceil(pts.length / 2000)
      return pts.filter((_, i) => i % step === 0)
    }
    return pts
  }, [mappable])

  // Country stats
  const countryStats = useMemo(() => {
    const c = {}
    allLocations.forEach(l => { c[l.country || 'Unknown'] = (c[l.country || 'Unknown'] || 0) + 1 })
    return Object.entries(c).sort((a, b) => b[1] - a[1])
  }, [allLocations])

  // CSV export
  const exportCSV = () => {
    const headers = ['Name', 'Latitude', 'Longitude', 'Country', 'Water Body', 'Type', 'Parameters', 'Equipment', 'First Obs', 'Last Obs', 'Has Photo', 'Investigative', 'Permalink']
    const rows = filtered.map(l => [
      l.name, l.latitude, l.longitude, l.country, l.body_of_water,
      l.water_body_type, (l.tested_parameters || []).join('; '),
      (l.tested_equipment || []).join('; '),
      l.first_observation_at || '', l.last_observation_at || '',
      l.reference_photo_url ? 'Yes' : 'No', l.investigative || false, l.permalink || '',
    ])
    const csv = [headers, ...rows].map(r => r.map(c => `"${(c || '').toString().replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
    a.download = `water-rangers-all-locations-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }

  return (
    <div style={{ minHeight: 'calc(100vh - 130px)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div>
          <h1 style={{ color: 'var(--text)', fontSize: 20, fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <MapPin size={20} color="#6366f1" /> Monitoring Map
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 11, marginTop: 2 }}>
            {loading ? 'Loading all Water Rangers sites...' : `${allLocations.length.toLocaleString()} real monitoring sites · ${mappable.length.toLocaleString()} shown`}
          </p>
        </div>
        <div data-tour="map-filters" style={{ display: 'flex', gap: 4 }}>
          <button onClick={() => setShowFilters(f => !f)} style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px',
            background: showFilters ? 'rgba(99,102,241,.12)' : 'rgba(255,255,255,.04)',
            border: `1px solid ${showFilters ? 'rgba(99,102,241,.3)' : 'var(--border)'}`,
            borderRadius: 8, color: showFilters ? '#a78bfa' : 'var(--text-muted)', fontSize: 10, fontWeight: 600, cursor: 'pointer',
          }}><Filter size={11} /> Filters</button>
          <button onClick={exportCSV} style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px',
            background: 'rgba(20,184,166,.06)', border: '1px solid rgba(20,184,166,.15)',
            borderRadius: 8, color: '#14b8a6', fontSize: 10, fontWeight: 600, cursor: 'pointer',
          }}><Download size={11} /> CSV</button>
          <button onClick={loadAll} disabled={loading} style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px',
            background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.15)',
            borderRadius: 8, color: '#a78bfa', fontSize: 10, fontWeight: 600, cursor: 'pointer',
          }}><RefreshCw size={11} className={loading ? 'animate-spin' : ''} /> Reload</button>
        </div>
      </div>

      {/* Stats bar */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {[
          { label: 'Total Sites', value: allLocations.length.toLocaleString(), color: '#6366f1', icon: '📍' },
          { label: 'Countries', value: countries.length, color: '#f59e0b', icon: '🌍' },
          { label: 'With Photos', value: withPhotos.toLocaleString(), color: '#ec4899', icon: '📸' },
          { label: 'Parameters Tracked', value: allParams.length, color: '#14b8a6', icon: '🧪' },
        ].map(s => (
          <div key={s.label} style={{
            background: 'var(--card-bg)', border: '1px solid var(--border)',
            borderRadius: 8, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 6,
          }}>
            <span style={{ fontSize: 14 }}>{s.icon}</span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 900, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{s.label}</div>
            </div>
          </div>
        ))}
        {countryStats.slice(0, 4).map(([country, count]) => (
          <div key={country} style={{
            background: 'var(--card-bg)', border: '1px solid var(--border)',
            borderRadius: 8, padding: '6px 12px',
          }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{count.toLocaleString()}</div>
            <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>{country}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      {showFilters && (
        <div style={{
          background: 'var(--card-bg)', border: '1px solid var(--border)',
          borderRadius: 10, padding: 10, marginBottom: 10,
          display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 6,
        }}>
          <div>
            <label style={{ fontSize: 9, color: 'var(--text-muted)', display: 'block', marginBottom: 2 }}>Search</label>
            <input data-tour="map-search" value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="Name, water body, country..."
              style={{ width: '100%', padding: '5px 7px', borderRadius: 6, fontSize: 11, background: 'rgba(0,0,0,.12)', border: '1px solid var(--border)', color: 'var(--text)', boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: 9, color: 'var(--text-muted)', display: 'block', marginBottom: 2 }}>Country</label>
            <select value={countryFilter} onChange={e => setCountryFilter(e.target.value)}
              style={{ width: '100%', padding: '5px 7px', borderRadius: 6, fontSize: 11, background: 'rgba(0,0,0,.12)', border: '1px solid var(--border)', color: 'var(--text)' }}>
              <option value="">All ({allLocations.length})</option>
              {countries.map(c => <option key={c} value={c}>{c} ({countryCounts.get(c) || 0})</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 9, color: 'var(--text-muted)', display: 'block', marginBottom: 2 }}>Water Body Type</label>
            <select value={bodyFilter} onChange={e => setBodyFilter(e.target.value)}
              style={{ width: '100%', padding: '5px 7px', borderRadius: 6, fontSize: 11, background: 'rgba(0,0,0,.12)', border: '1px solid var(--border)', color: 'var(--text)' }}>
              <option value="">All types</option>
              {bodyTypes.map(t => <option key={t} value={t}>{BODY_LABELS[t] || t} ({bodyCounts.get(t) || 0})</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 9, color: 'var(--text-muted)', display: 'block', marginBottom: 2 }}>Parameter</label>
            <select value={paramFilter} onChange={e => setParamFilter(e.target.value)}
              style={{ width: '100%', padding: '5px 7px', borderRadius: 6, fontSize: 11, background: 'rgba(0,0,0,.12)', border: '1px solid var(--border)', color: 'var(--text)' }}>
              <option value="">All parameters</option>
              {allParams.map(p => <option key={p} value={p}>{p.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={activeOnly} onChange={e => setActiveOnly(e.target.checked)} /> Active only
            </label>
            <button onClick={() => { setCountryFilter(''); setBodyFilter(''); setParamFilter(''); setSearchText(''); setActiveOnly(false) }}
              style={{ padding: '4px 8px', borderRadius: 6, fontSize: 10, background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.15)', color: '#f87171', cursor: 'pointer' }}>
              Clear
            </button>
          </div>
        </div>
      )}

      {error && (
        <div style={{ padding: 8, borderRadius: 8, marginBottom: 8, background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.15)', color: '#fca5a5', fontSize: 11 }}>
          <AlertTriangle size={12} style={{ marginRight: 4 }} />{error}
        </div>
      )}

      {/* Active filter summary */}
      {(countryFilter || bodyFilter || paramFilter || searchText || activeOnly) && (
        <div data-tour="map-result" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8, padding: '6px 10px', background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.15)', borderRadius: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: '#a78bfa', fontWeight: 700 }}>🔍 Showing {mappable.length.toLocaleString()} of {allLocations.length.toLocaleString()}:</span>
          {countryFilter && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(245,158,11,.1)', color: '#f59e0b' }}>🌍 {countryFilter}</span>}
          {bodyFilter && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(20,184,166,.1)', color: '#14b8a6' }}>{BODY_LABELS[bodyFilter] || bodyFilter}</span>}
          {paramFilter && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(99,102,241,.1)', color: '#a78bfa' }}>🧪 {paramFilter.replace(/_/g, ' ')}</span>}
          {searchText && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(255,255,255,.06)', color: 'var(--text-muted)' }}>"{searchText}"</span>}
          {activeOnly && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: 'rgba(16,185,129,.1)', color: '#10b981' }}>Active only</span>}
        </div>
      )}

      {/* Visualization controls — additive, never affect WR data flow */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8, alignItems: 'center' }}>
        {/* Theme switcher */}
        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8 }}>
          {Object.entries(THEME_LAYERS).map(([k, v]) => {
            const Ic = v.icon
            const active = theme === k
            return (
              <button key={k} onClick={() => setTheme(k)} title={`Theme: ${v.label}`} style={{
                display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px',
                fontSize: 10, fontWeight: 700, borderRadius: 5,
                background: active ? 'rgba(99,102,241,.18)' : 'transparent',
                color: active ? '#a78bfa' : 'var(--text-muted)',
                border: '1px solid ' + (active ? 'rgba(99,102,241,.45)' : 'transparent'),
                cursor: 'pointer',
              }}><Ic size={11}/> {v.label}</button>
            )
          })}
        </div>

        {/* View mode: dots vs heatmap. Highlight reflects the user's CHOICE
            (viewMode), not the auto-state — in Dots mode the map shows a
            heatmap while zoomed way out (too many to render) and swaps to
            clickable dots as you zoom in. */}
        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8 }}>
          <button onClick={() => { setTabletAuto(false); setViewMode('dots') }} title="Show individual sites as dots (zoom in to see them; density heatmap when zoomed way out)" style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 10, fontWeight: 700, borderRadius: 5,
            background: viewMode === 'dots' ? 'rgba(99,102,241,.18)' : 'transparent',
            color: viewMode === 'dots' ? '#a78bfa' : 'var(--text-muted)',
            border: '1px solid ' + (viewMode === 'dots' ? 'rgba(99,102,241,.45)' : 'transparent'), cursor: 'pointer',
          }}><Layers size={11}/> Dots</button>
          <button onClick={() => { setTabletAuto(false); setViewMode('heat') }} title="Show monitoring density as a heatmap" style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 10, fontWeight: 700, borderRadius: 5,
            background: viewMode === 'heat' ? 'rgba(239,68,68,.18)' : 'transparent',
            color: viewMode === 'heat' ? '#fca5a5' : 'var(--text-muted)',
            border: '1px solid ' + (viewMode === 'heat' ? 'rgba(239,68,68,.45)' : 'transparent'), cursor: 'pointer',
          }}><Flame size={11}/> Heatmap</button>
        </div>

        {/* Stories layer toggle + drop-mode */}
        <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8 }}>
          <button onClick={() => setStoriesVisible(v => !v)} title="Toggle community story pins" style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 10, fontWeight: 700, borderRadius: 5,
            background: storiesVisible ? 'rgba(167,139,250,.18)' : 'transparent',
            color: storiesVisible ? '#c4b5fd' : 'var(--text-muted)',
            border: '1px solid ' + (storiesVisible ? 'rgba(167,139,250,.45)' : 'transparent'), cursor: 'pointer',
          }}><MessageSquare size={11}/> Stories ({stories.length})</button>
          {isAuthed && (
            <button
              onClick={() => setToolMode(m => m === 'story' ? 'off' : 'story')}
              title="Click anywhere on the map to drop a story"
              style={{
                display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 10, fontWeight: 700, borderRadius: 5,
                background: toolMode === 'story' ? 'rgba(34,197,94,.22)' : 'transparent',
                color: toolMode === 'story' ? '#86efac' : 'var(--text-muted)',
                border: '1px solid ' + (toolMode === 'story' ? 'rgba(34,197,94,.5)' : 'transparent'), cursor: 'pointer',
              }}
            >＋ Drop a story</button>
          )}
        </div>

        {compareA && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 10, fontWeight: 700, borderRadius: 8, background: 'rgba(96,165,250,.10)', color: '#60a5fa', border: '1px solid rgba(96,165,250,.3)' }}>
            <GitCompare size={11}/> Comparing: {compareA.name}{compareB ? ` ↔ ${compareB.name}` : ' (pick a 2nd)'}
            <button onClick={clearCompare} style={{ marginLeft: 4, background: 'none', border: 'none', color: '#60a5fa', cursor: 'pointer', display: 'flex' }}><X size={11}/></button>
          </div>
        )}
      </div>

      {/* Compare banner — sticks to the top of the map when Site A is picked.
          Without this, users missed that they were mid-comparison. */}
      {compareA && !compareB && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          padding: '10px 14px', marginBottom: 8, borderRadius: 10,
          background: 'linear-gradient(135deg, rgba(96,165,250,0.18), rgba(99,102,241,0.18))',
          border: '1px solid rgba(96,165,250,0.45)', color: '#dbeafe', fontSize: 12.5,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ background: '#60a5fa', color: '#fff', borderRadius: 999, padding: '3px 10px', fontWeight: 800, fontSize: 11 }}>SITE A</span>
            <strong>{compareA.name}</strong>
            <span style={{ color: '#94a3b8' }}>· now click any 2nd site's <strong style={{ color: '#fff' }}>Compare</strong> button to see them side-by-side</span>
          </div>
          <button onClick={clearCompare} style={{
            padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', fontSize: 11, fontWeight: 700, cursor: 'pointer',
          }}>Cancel</button>
        </div>
      )}

      {/* Map — the container is kept MOUNTED across filter/search changes.
          It used to be re-keyed on every filter and on every keystroke, which
          tore down and rebuilt the entire Leaflet map (tiles, controls, and all
          ~9,500 markers) each time — the cause of the search/zoom lag in the
          demo. Markers now update reactively through dotsSource instead. */}
      <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)', height: 500, marginBottom: compareA ? 220 : 10, position: 'relative', cursor: toolMode === 'story' ? 'crosshair' : 'auto' }}>
        {loading && (
          <div style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: 'rgba(0,0,0,.8)', color: 'white', padding: '8px 16px', borderRadius: 10, fontSize: 11, display: 'flex', alignItems: 'center', gap: 6, maxWidth: 340, textAlign: 'center' }}>
            <RefreshCw size={12} className="animate-spin" /> {loadMsg || `Loading ${allLocations.length.toLocaleString()} sites...`}
          </div>
        )}
        {!loading && showHeat && viewMode !== 'heat' && (
          <div style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: 'rgba(2,6,23,.82)', backdropFilter: 'blur(6px)', color: '#e2e8f0', padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 600, border: '1px solid rgba(255,255,255,.12)', display: 'flex', alignItems: 'center', gap: 6 }}>
            🔥 Density view — <strong style={{ color: '#fff' }}>zoom in</strong> to see individual sites
          </div>
        )}
        {toolMode === 'story' && (
          <div style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1000, background: 'rgba(34,197,94,.95)', color: 'white', padding: '6px 12px', borderRadius: 8, fontSize: 11, fontWeight: 700 }}>
            Click anywhere on the map to drop a story · Esc to cancel
          </div>
        )}
        <MapContainer center={[45, -40]} zoom={3} maxZoom={MAP_MAX_ZOOM} style={{ height: '100%', width: '100%' }} scrollWheelZoom={true} preferCanvas={true}>
          <TileLayer
            key={theme}
            attribution={THEME_LAYERS[theme].attribution}
            url={THEME_LAYERS[theme].url}
            maxZoom={MAP_MAX_ZOOM}
            maxNativeZoom={THEME_LAYERS[theme].maxNativeZoom}
          />
          <FitBounds locations={mappable} />
          {/* Now on every device: desktop needs the viewport bounds too, so the
              cluster only ever holds on-screen markers. Bounds updates are
              guarded to only fire React state when the values actually change,
              so panning the heatmap stays free. */}
          <MapStateWatcher onChange={(z, b) => {
            setMapZoom(prev => (prev === z ? prev : z))
            setMapBounds(prev => (prev && prev.equals(b) ? prev : b))
          }} />
          <FitStoriesOnShow stories={stories} visible={storiesVisible} />
          <MapToolsLayer
            mode={toolMode}
            measurePoints={measurePoints} setMeasurePoints={setMeasurePoints}
            measureClosed={measureClosed} setMeasureClosed={setMeasureClosed}
            onWaypointMapClick={openCreateWaypoint}
            waypoints={waypoints}
            waypointsVisible={waypointsVisible}
            onWaypointEdit={openEditWaypoint}
            onWaypointDelete={deleteWaypoint}
          />

          {/* Click-to-drop story (separate from MapToolsLayer's waypoint mode) */}
          <MapClickCatcher enabled={toolMode === 'story'} onMapClick={openCreateStory} />

          {/* WR sites — heatmap OR clustered dots, never both at once.
              showHeat reflects the tablet auto-switch (heat when zoomed out)
              or the user's explicit toggle. dotsSource is viewport-limited
              on tablet so the cluster tree stays tiny. */}
          {/* WR sites — heatmap OR native clustered dots, never both. The dots
              path is a native Leaflet cluster (SitesClusterLayer) so all ~9,500
              points cluster fast at every zoom, matching Water Rangers. */}
          {showHeat ? (
            <HeatLayer points={heatPoints} />
          ) : (
            <SitesClusterLayer
              sites={dotsSource}
              compareAId={compareA?.id}
              compareBId={compareB?.id}
              onSelect={setSelected}
            />
          )}

          {/* Community stories — globally visible, additive */}
          {storiesVisible && stories.length > 0 && (
            <StoryLayer
              stories={stories}
              currentUserId={user?.id}
              isAdmin={!!user?.is_admin}
              onEdit={openEditStory}
              onDelete={deleteStory}
            />
          )}
        </MapContainer>
        <MapToolsToolbar
          mode={toolMode} setMode={setToolMode}
          measurePoints={measurePoints} measureClosed={measureClosed} clearMeasure={clearMeasure}
          waypoints={waypoints}
          waypointsVisible={waypointsVisible} setWaypointsVisible={setWaypointsVisible}
          isAuthed={isAuthed}
        />
      </div>

      {/* Portaled for the same reason as the site card: the page wrapper runs a
          CSS animation, which creates a stacking context that traps any fixed
          overlay rendered inside it regardless of its z-index. */}
      {createPortal((
        <CompareDrawer
          siteA={compareA} siteB={compareB}
          obsA={obsA} obsB={obsB}
          loading={obsCmpLoading}
          onClose={clearCompare}
          onClear={clearCompare}
          onPickB={() => { setCompareA(null); setCompareB(null); setObsA([]); setObsB([]) }}
          onOpenDeepDive={() => setDeepDiveOpen(true)}
        />
      ), document.body)}
      {createPortal((
        <CompareDeepDive
          open={deepDiveOpen && !!compareA && !!compareB}
          siteA={compareA} siteB={compareB}
          obsA={obsA} obsB={obsB}
          loading={obsCmpLoading}
          onClose={() => setDeepDiveOpen(false)}
        />
      ), document.body)}
      <StoryModal
        open={storyModal.open}
        mode={storyModal.mode}
        latlng={storyModal.latlng}
        initial={storyModal.initial}
        onClose={closeStoryModal}
        onSave={saveStory}
        busy={storyBusy}
        error={storyError}
      />

      <WaypointModal
        open={wpModal.open}
        mode={wpModal.mode}
        latlng={wpModal.latlng}
        initial={wpModal.initial}
        onClose={closeWaypointModal}
        onSave={saveWaypoint}
        busy={wpBusy}
        error={wpError}
      />

      {/* Legend */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10, padding: '6px 10px', background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 8 }}>
        {Object.entries(BODY_COLORS).filter(([type]) => {
          // Show a legend chip if any site matches this exact type, OR for
          // the "other" swatch if any site has an unknown type that falls
          // through to BODY_COLORS.other on the map.
          if (type === 'other') return allLocations.some(l => !KNOWN_BODY_TYPES.has(l.water_body_type))
          return allLocations.some(l => l.water_body_type === type)
        }).map(([type, color]) => (
          <button key={type} onClick={() => setBodyFilter(bodyFilter === type ? '' : type)} style={{
            display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, padding: '2px 6px', borderRadius: 4,
            color: bodyFilter === type ? 'white' : 'var(--text-muted)', cursor: 'pointer',
            background: bodyFilter === type ? color : 'transparent', border: 'none',
          }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
            {BODY_LABELS[type] || type}
          </button>
        ))}
      </div>

      {/* Detail modal */}
      {/* Rendered through a PORTAL onto document.body. The page content sits
          inside a wrapper that runs a CSS animation, and an animated element
          creates its own stacking context — which trapped this overlay inside
          it. That's why the fixed top bar (z-30) still painted over a z-1000
          modal and clipped the card's title. Portaling to body escapes the
          stacking context so the overlay truly covers the whole viewport. */}
      {selected && createPortal((
        <div style={{
          position: 'fixed', inset: 0, zIndex: 4000,
          background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(6px)',
          // Top-anchored + scrollable overlay. Centering (align-items:center)
          // pushed the top of a tall card ABOVE the viewport where it couldn't
          // be scrolled to — the "cut off" bug. Anchoring from the top with a
          // small gutter and letting the overlay scroll guarantees the header
          // and Compare button are always reachable.
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
          padding: '3vh 16px', overflowY: 'auto',
        }} onClick={() => setSelected(null)}>
          <div data-tour="map-detail" onClick={e => e.stopPropagation()} style={{
            background: 'var(--card-bg, #1e1e2e)', border: '1px solid var(--border)',
            borderRadius: 16, padding: '0 20px 20px', maxWidth: 680, width: '94%', maxHeight: '94vh', overflowY: 'auto',
            boxShadow: '0 24px 60px rgba(0,0,0,0.45)', flexShrink: 0,
          }}>
            {/* Sticky header — stays pinned while the body scrolls, so the title
                and close button are always reachable (the card used to scroll
                them off-screen and feel "broken / cut off"). */}
            <div style={{
              position: 'sticky', top: 0, zIndex: 5,
              background: 'var(--card-bg, #1e1e2e)',
              margin: '0 -20px 14px', padding: '18px 20px 12px',
              borderBottom: '1px solid var(--border)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10,
            }}>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ color: 'var(--text)', fontSize: 18, fontWeight: 900, margin: 0, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{selected.name}</h2>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>{[selected.body_of_water, selected.country].filter(Boolean).join(' · ') || '—'}</div>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close" style={{ flexShrink: 0, width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, background: 'rgba(148,163,184,0.14)', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={16} /></button>
            </div>

            {/* Compare button — reachable straight from the detail modal so the
                user doesn't have to navigate back through a popup to start
                or finish a comparison. State-aware label mirrors the popup's. */}
            {(() => {
              const isA = compareA?.id === selected.id
              const isB = compareB?.id === selected.id
              const label = isA ? '✓ Comparing as Site A'
                : isB ? '✓ Comparing as Site B'
                : compareA && !compareB ? `Compare with ${compareA.name.length > 28 ? compareA.name.slice(0, 28) + '…' : compareA.name}`
                : '⇄ Compare this site with another'
              const bg = isA ? '#60a5fa'
                : isB ? '#34d399'
                : compareA && !compareB ? 'linear-gradient(135deg,#60a5fa,#3b82f6)'
                : 'linear-gradient(135deg,#6366f1,#7c3aed)'
              return (
                <button
                  onClick={() => pickForCompare(selected)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    width: '100%', marginBottom: 12, padding: '10px 14px',
                    borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: 'pointer',
                    background: bg, color: '#fff', border: 'none',
                    boxShadow: '0 4px 14px rgba(99,102,241,0.35)', letterSpacing: '0.02em',
                  }}
                >{label}</button>
              )
            })()}

            {selected.reference_photo_url && (
              <img src={selected.reference_photo_url} alt={selected.name}
                style={{ width: '100%', borderRadius: 10, marginBottom: 12, maxHeight: 200, objectFit: 'cover', border: '1px solid var(--border)' }}
                onError={e => e.target.style.display = 'none'} />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 12, fontSize: 12 }}>
              <div style={{ background: 'rgba(99,102,241,.06)', borderRadius: 8, padding: 8 }}>
                <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>Water Body</div>
                <div style={{ color: 'var(--text)', fontWeight: 700 }}>{selected.body_of_water || '—'}</div>
                <div style={{ color: 'var(--text-muted)', fontSize: 10 }}>{BODY_LABELS[selected.water_body_type] || selected.water_body_type}</div>
              </div>
              <div style={{ background: 'rgba(20,184,166,.06)', borderRadius: 8, padding: 8 }}>
                <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>Location</div>
                <div style={{ color: 'var(--text)', fontWeight: 700 }}>{selected.country || '—'}</div>
                <div style={{ color: 'var(--text-muted)', fontSize: 10 }}>{Number(selected.latitude).toFixed(4)}, {Number(selected.longitude).toFixed(4)}</div>
              </div>
              <div style={{ background: 'rgba(245,158,11,.06)', borderRadius: 8, padding: 8 }}>
                <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>Monitoring Since</div>
                <div style={{ color: 'var(--text)', fontWeight: 700 }}>{selected.first_observation_at ? new Date(selected.first_observation_at).toLocaleDateString() : 'No data yet'}</div>
              </div>
              <div style={{ background: 'rgba(16,185,129,.06)', borderRadius: 8, padding: 8 }}>
                <div style={{ fontSize: 9, color: 'var(--text-muted)' }}>Last Checked</div>
                <div style={{ color: 'var(--text)', fontWeight: 700 }}>{selected.last_observation_at ? new Date(selected.last_observation_at).toLocaleDateString() : 'Never'}</div>
              </div>
            </div>

            {selected.investigative && (
              <div style={{ padding: '6px 10px', borderRadius: 8, marginBottom: 10, background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.2)', color: '#fbbf24', fontSize: 11 }}>
                🔍 <strong>Investigative Site</strong> — This location is being monitored to investigate a specific concern
              </div>
            )}

            {/* What's monitored — every parameter is now a clickable deep-dive trigger.
                Click → opens ParameterDeepDive with this site's actual observations,
                CCME band analysis, anomaly detection, and a real AI summary. */}
            {selected.tested_parameters && selected.tested_parameters.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <h4 style={{ color: 'var(--text)', fontSize: 12, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>🧪 What's Monitored Here ({selected.tested_parameters.length} parameters)</span>
                  {siteObsLoading && <span style={{ fontSize: 9, fontWeight: 500, color: 'var(--text-muted)' }}>loading readings…</span>}
                  {!siteObsLoading && siteObs.length > 0 && <span style={{ fontSize: 9, fontWeight: 500, color: '#10b981' }}>{siteObs.length} readings loaded</span>}
                </h4>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Sparkles size={10} color="#a78bfa" /> Click any parameter for full chart, reference bands, anomalies, and AI analysis of this site
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 6 }}>
                  {(() => {
                    // One clean, scannable row per parameter — icon badge, name,
                    // unit pill, and a single-line description. We intentionally
                    // do NOT de-duplicate: Water Rangers lists the same parameter
                    // more than once when it was measured with different equipment,
                    // and each entry is a real, distinct measurement. Collapsing
                    // them would hide data, so every entry is shown.
                    const rows = []
                    selected.tested_parameters.forEach((p, i) => {
                      const mapped = matchParam(p)
                      const key = mapped || String(p).toLowerCase().replace(/\s+/g, '_')
                      const wr = getWRParameter(p)
                      const emoji = PARAM_EMOJI[key] || PARAM_EMOJI[wr?.key] || '📋'
                      const label = wr?.label || String(p).replace(/_/g, ' ')
                      const unit = wr?.unit ? String(wr.unit).trim() : ''
                      const band = wr ? formatQaRange(wr.qaSafe, wr.unit) : null
                      const desc = wr?.whatIsIt ? wr.whatIsIt
                        : band ? `Water Rangers reference range ${band}`
                        : 'No published guideline band'
                      rows.push(
                        <button
                          key={key + '-' + i}
                          onClick={() => setDeepDiveParam(key)}
                          disabled={siteObsLoading}
                          title={mapped ? 'Open full deep-dive with reference bands' : 'Open AI-powered analysis (no reference band for this parameter)'}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 11, width: '100%', textAlign: 'left',
                            padding: '9px 11px', borderRadius: 11, border: '1px solid var(--border)',
                            background: 'rgba(99,102,241,0.04)', cursor: siteObsLoading ? 'wait' : 'pointer',
                            transition: 'background 0.15s, border-color 0.15s',
                          }}
                          onMouseEnter={e => { if (!siteObsLoading) { e.currentTarget.style.background = 'rgba(99,102,241,0.12)'; e.currentTarget.style.borderColor = 'rgba(129,140,248,0.5)' } }}
                          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.04)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                        >
                          <span style={{ flexShrink: 0, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, background: 'rgba(99,102,241,0.1)', fontSize: 18 }}>{emoji}</span>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
                              {unit && <span style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 700, fontFamily: 'ui-monospace, monospace', color: '#818cf8', background: 'rgba(99,102,241,0.14)', padding: '2px 7px', borderRadius: 999 }}>{unit}</span>}
                            </span>
                            <span style={{ display: 'block', marginTop: 3, fontSize: 10.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{desc}</span>
                          </span>
                          <ChevronRight size={15} style={{ flexShrink: 0, opacity: 0.5 }} />
                        </button>
                      )
                    })
                    return rows
                  })()}
                </div>
                {siteObsError && (
                  <div style={{ marginTop: 6, fontSize: 10, color: '#fca5a5' }}>
                    Could not load readings: {siteObsError}. Deep-dive will still show reference bands and AI context.
                  </div>
                )}
              </div>
            )}

            {/* Equipment */}
            {selected.tested_equipment && selected.tested_equipment.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <h4 style={{ color: 'var(--text)', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>🔬 Equipment Used</h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                  {[...new Set(selected.tested_equipment.map(equipmentName))].map((e, i) => (
                    <span key={i} style={{ fontSize: 9, padding: '2px 6px', borderRadius: 4, background: 'rgba(20,184,166,.06)', color: '#14b8a6', border: '1px solid rgba(20,184,166,.12)' }}>
                      {e}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selected.permalink && (
              <a href={selected.permalink} target="_blank" rel="noreferrer" style={{
                display: 'inline-flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 8,
                background: 'rgba(99,102,241,.08)', color: '#a78bfa', fontSize: 11, fontWeight: 600,
                textDecoration: 'none', border: '1px solid rgba(99,102,241,.15)',
              }}><ExternalLink size={11} /> View on Water Rangers</a>
            )}
          </div>
        </div>
      ), document.body)}

      {/* Parameter deep-dive — slides in over the site modal when a chip is clicked */}
      {deepDiveParam && selected && (
        createPortal((
          <ParameterDeepDive
            paramKey={deepDiveParam}
            observations={siteObs}
            siteName={selected.name}
            siteId={selected.id}
            onClose={() => setDeepDiveParam(null)}
          />
        ), document.body)
      )}
    </div>
  )
}
