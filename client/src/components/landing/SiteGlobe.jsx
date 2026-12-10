/**
 * SiteGlobe — an interactive globe of every real Water Rangers monitoring site.
 *
 * Each point is an actual site at its real coordinates (from /api/wr/landing),
 * coloured by how recently it was sampled. Nothing on it is invented: no fake
 * arcs, no made-up readings.
 *
 * Visual layer (all driven by the real data):
 *   - atmosphere rim + day/night shading on a Canvas2D orthographic planet
 *   - a scanning beam that sweeps across and lights up the sites it passes
 *   - signal pings rising from sites sampled in the last 30 days
 *   - "tour": the camera flies between the most recently sampled real sites
 *     and locks a reticle on each (name + when it was sampled)
 *
 * Performance: ~30 fps, fully paused when off-screen or in a hidden tab.
 * prefers-reduced-motion: no drift, sweep, pings or tour; redraws on input.
 */
import { useEffect, useRef, useState } from 'react'

export const BUCKETS = [
  { key: 0, label: 'Sampled in the last 30 days', color: [94, 234, 212] },   // teal
  { key: 1, label: 'Sampled in the last 12 months', color: [56, 189, 248] }, // sky
  { key: 2, label: 'Sampled earlier', color: [120, 140, 170] },               // slate
]

const D2R = Math.PI / 180
const HOME_LAT = 47 * D2R    // Great Lakes, nudged north so Canada sits centred
const HOME_LNG = -84 * D2R
const FRAME_MS = 33          // ~30 fps
const TOUR_MS = 6500         // time on each toured site

function makeSprite(rgb, size = 32) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  const lift = (v) => Math.min(255, v + 70)
  grad.addColorStop(0, `rgba(${lift(rgb[0])},${lift(rgb[1])},${lift(rgb[2])},1)`)
  grad.addColorStop(0.22, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.95)`)
  grad.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.25)`)
  grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

// shortest signed angular difference a→b
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }

export default function SiteGlobe({ points, tour = [], onTour, className, ariaLabel, zoomed = false }) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const tipRef = useRef(null)
  const [tip, setTip] = useState(null) // { x, y, name, count, bucket }
  const onTourRef = useRef(onTour)
  onTourRef.current = onTour

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap || !points?.length) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const n = points.length
    const cl = new Float32Array(n), sl = new Float32Array(n)
    const cg = new Float32Array(n), sg = new Float32Array(n)
    const lngR = new Float32Array(n)
    const bucket = new Uint8Array(n), phase = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const lat = points[i][0] * D2R, lng = points[i][1] * D2R
      cl[i] = Math.cos(lat); sl[i] = Math.sin(lat)
      cg[i] = Math.cos(lng); sg[i] = Math.sin(lng)
      lngR[i] = lng
      bucket[i] = points[i][2] | 0
      phase[i] = (i * 2.399) % (Math.PI * 2)
    }
    // Pings come from a fixed, spread-out subset of the recently sampled sites
    // so the effect stays light (and every ping is a real recent site).
    const pingIdx = []
    for (let i = 0; i < n; i++) if (bucket[i] === 0 && (i * 7919) % 23 === 0) pingIdx.push(i)
    const sprites = BUCKETS.map(b => makeSprite(b.color))
    const stops = (tour || []).filter(s => Number.isFinite(s?.lat) && Number.isFinite(s?.lng))

    let W = 0, H = 0, dpr = 1, R = 0, cx = 0, cy = 0
    const resize = () => {
      const r = wrap.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = Math.max(1, r.width); H = Math.max(1, r.height)
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`
      R = Math.min(W, H) * (zoomed ? 0.62 : 0.44); cx = W / 2; cy = H * (zoomed ? 0.7 : 0.5)
      dirty = true
    }

    // Camera. Base = home view; the tour eases the base toward each stop.
    let baseYaw = -HOME_LNG, basePitch = HOME_LAT
    let userYaw = 0, userPitch = 0, velYaw = 0, velPitch = 0
    let dragging = false, lastX = 0, lastY = 0, lastInteract = -1e9
    let mouse = null, hoverIdx = -1, dirty = true
    let visible = true, raf = 0, lastFrame = 0
    let tourI = -1, tourAt = 0, lockAt = 0
    const start = performance.now()

    const nextStop = (now) => {
      if (!stops.length || reduced) return
      tourI = (tourI + 1) % stops.length
      tourAt = now; lockAt = 0
      onTourRef.current?.(tourI)
    }

    const draw = (now) => {
      const t = (now - start) / 1000
      // tour clock: advance when idle; pause while the user is exploring
      const idle = now - lastInteract > 5000
      if (stops.length && !reduced && idle && (tourI < 0 || now - tourAt > TOUR_MS)) nextStop(now)
      if (tourI >= 0 && idle) {
        const st = stops[tourI]
        const ty = -st.lng * D2R, tp = st.lat * D2R
        const k = 0.045
        baseYaw += angDiff(baseYaw, ty) * k
        basePitch += (tp - basePitch) * k
        if (!lockAt && Math.abs(angDiff(baseYaw, ty)) < 0.01 && Math.abs(tp - basePitch) < 0.01) lockAt = now
      }
      const drift = reduced || tourI >= 0 ? 0 : Math.sin(t * 0.05) * 0.55
      if (!dragging) {
        userYaw += velYaw; userPitch += velPitch
        velYaw *= 0.92; velPitch *= 0.92
        if (idle) { userYaw *= 0.97; userPitch *= 0.97 }
      }
      userPitch = Math.max(-0.9, Math.min(0.9, userPitch))
      const yaw = baseYaw + drift + userYaw
      const pitch = basePitch + userPitch - (zoomed ? 0.3 : 0)
      const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch)
      const project = (cosLat, sinLat, cosLng, sinLng) => {
        const x = cosLat * sinLng, y = sinLat, z = cosLat * cosLng
        const x1 = x * ca + z * sa, z1 = -x * sa + z * ca
        return [cx + x1 * R, cy - (y * cb - z1 * sb) * R, y * sb + z1 * cb]
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      // Outer atmosphere
      const halo = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.32)
      halo.addColorStop(0, 'rgba(56,189,248,0.34)')
      halo.addColorStop(0.3, 'rgba(94,234,212,0.10)')
      halo.addColorStop(1, 'rgba(56,189,248,0)')
      ctx.fillStyle = halo
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.32, 0, Math.PI * 2); ctx.fill()

      // Planet body, lit from the upper left, night side to the lower right
      const body = ctx.createRadialGradient(cx - R * 0.42, cy - R * 0.48, R * 0.05, cx, cy, R)
      body.addColorStop(0, '#163a57')
      body.addColorStop(0.55, '#0b2033')
      body.addColorStop(1, '#040b14')
      ctx.fillStyle = body
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()

      ctx.save()
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip()

      // Graticule (every 15°), front hemisphere only
      ctx.lineWidth = 0.6
      ctx.strokeStyle = 'rgba(148,197,232,0.075)'
      ctx.beginPath()
      for (let lat = -75; lat <= 75; lat += 15) {
        let on = false
        const c1 = Math.cos(lat * D2R), s1 = Math.sin(lat * D2R)
        for (let k = 0; k <= 96; k++) {
          const l = (k * 3.75 - 180) * D2R
          const [x, y, z] = project(c1, s1, Math.cos(l), Math.sin(l))
          if (z > 0) { on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true } else on = false
        }
      }
      for (let lng = -180; lng < 180; lng += 15) {
        let on = false
        const cL = Math.cos(lng * D2R), sL = Math.sin(lng * D2R)
        for (let k = 0; k <= 48; k++) {
          const la = (k * 3.75 - 90) * D2R
          const [x, y, z] = project(Math.cos(la), Math.sin(la), cL, sL)
          if (z > 0) { on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true } else on = false
        }
      }
      ctx.stroke()

      // Scanning beam: a meridian that sweeps the visible face
      const sweepLng = reduced ? null : (-yaw + Math.sin(t * 0.32) * 1.25)
      if (sweepLng != null) {
        const cL = Math.cos(sweepLng), sL = Math.sin(sweepLng)
        ctx.lineWidth = 1.4
        ctx.strokeStyle = 'rgba(94,234,212,0.45)'
        ctx.beginPath()
        let on = false
        for (let k = 0; k <= 60; k++) {
          const la = (k * 3 - 90) * D2R
          const [x, y, z] = project(Math.cos(la), Math.sin(la), cL, sL)
          if (z > 0) { on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true } else on = false
        }
        ctx.stroke()
      }
      ctx.restore()

      // Sites
      let best = -1, bestD = 14 * 14
      const mx = mouse?.x, my = mouse?.y
      const zoom = R / 260
      for (let pass = 2; pass >= 0; pass--) {
        ctx.globalCompositeOperation = pass === 0 ? 'lighter' : 'source-over'
        const sprite = sprites[pass]
        const base = (pass === 0 ? 3.1 : pass === 1 ? 2.4 : 1.9) * Math.max(0.8, Math.min(1.4, zoom))
        for (let i = 0; i < n; i++) {
          if (bucket[i] !== pass) continue
          const x = cl[i] * sg[i], y = sl[i], z = cl[i] * cg[i]
          const x1 = x * ca + z * sa, z1 = -x * sa + z * ca
          const z2 = y * sb + z1 * cb
          if (z2 <= 0.02) continue
          const sx = cx + x1 * R, sy = cy - (y * cb - z1 * sb) * R
          let a = Math.min(1, z2 * 4) * (pass === 0 ? 0.6 : pass === 1 ? 0.55 : 0.35)
          let s = base
          if (pass === 0 && !reduced) { const p = 0.7 + 0.3 * Math.sin(t * 1.6 + phase[i]); s *= p; a *= p }
          // lit up as the scanning beam passes over
          if (sweepLng != null) {
            const d = Math.abs(angDiff(lngR[i], sweepLng))
            if (d < 0.06) { const k = 1 - d / 0.06; a = Math.min(1, a + k * 0.6); s *= 1 + k * 0.9 }
          }
          ctx.globalAlpha = a
          ctx.drawImage(sprite, sx - s, sy - s, s * 2, s * 2)
          if (mx != null) {
            const dx = sx - mx, dy = sy - my, dd = dx * dx + dy * dy
            if (dd < bestD) { bestD = dd; best = i }
          }
        }
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'

      // Signal pings from recently sampled sites
      if (!reduced) {
        ctx.lineWidth = 1
        for (const i of pingIdx) {
          const cyc = (t * 0.32 + phase[i] / (Math.PI * 2)) % 1
          if (cyc > 0.6) continue
          const [sx, sy, z] = project(cl[i], sl[i], cg[i], sg[i])
          if (z <= 0.15) continue
          const q = cyc / 0.6
          ctx.strokeStyle = `rgba(94,234,212,${(0.55 * (1 - q) * Math.min(1, z * 2)).toFixed(3)})`
          ctx.beginPath(); ctx.ellipse(sx, sy, 2 + q * 12, (2 + q * 12) * Math.max(0.35, z), 0, 0, Math.PI * 2); ctx.stroke()
        }
      }

      // Limb light: the thin bright edge of the atmosphere
      const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R)
      rim.addColorStop(0, 'rgba(165,243,252,0.85)')
      rim.addColorStop(0.5, 'rgba(56,189,248,0.35)')
      rim.addColorStop(1, 'rgba(56,189,248,0.05)')
      ctx.strokeStyle = rim; ctx.lineWidth = 1.6
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke()

      // Tour reticle on the current real site
      if (tourI >= 0 && stops[tourI]) {
        const st = stops[tourI]
        const la = st.lat * D2R, lo = st.lng * D2R
        const [sx, sy, z] = project(Math.cos(la), Math.sin(la), Math.cos(lo), Math.sin(lo))
        if (z > 0.1) {
          const since = lockAt ? Math.min(1, (now - lockAt) / 450) : 0
          const fade = Math.min(1, (TOUR_MS - (now - tourAt)) / 500)
          const A = Math.max(0, Math.min(since, fade))
          if (A > 0) {
            const r = 16 + (1 - since) * 22
            ctx.save(); ctx.globalAlpha = A
            ctx.strokeStyle = 'rgba(165,243,252,0.95)'; ctx.lineWidth = 1.4
            ctx.translate(sx, sy); ctx.rotate(t * 0.8)
            for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(0, 0, r, k * Math.PI / 2 + 0.2, k * Math.PI / 2 + 1.1); ctx.stroke() }
            ctx.rotate(-t * 0.8)
            ctx.fillStyle = '#e6fffb'; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill()
            // leader line + label
            const lx = 34, ly = -34
            ctx.strokeStyle = 'rgba(165,243,252,0.6)'; ctx.lineWidth = 1
            ctx.beginPath(); ctx.moveTo(r * 0.7, -r * 0.7); ctx.lineTo(lx, ly); ctx.lineTo(lx + 14, ly); ctx.stroke()
            ctx.font = '600 12.5px "DM Sans", system-ui, sans-serif'
            const name = String(st.name || '').slice(0, 34)
            const sub = st.sub || ''
            ctx.font = '600 12.5px "DM Sans", system-ui, sans-serif'
            const w1 = ctx.measureText(name).width
            ctx.font = '500 10px ui-monospace, Menlo, monospace'
            const w2 = ctx.measureText(sub).width
            const bw = Math.max(w1, w2) + 20, bx = lx + 16, by = ly - 22
            // keep the label inside the canvas
            const shift = Math.min(0, W - (sx + bx + bw) - 8)
            ctx.translate(shift, 0)
            ctx.fillStyle = 'rgba(4,12,22,0.82)'; ctx.strokeStyle = 'rgba(94,234,212,0.45)'
            ctx.beginPath(); ctx.roundRect(bx, by, bw, 40, 8); ctx.fill(); ctx.stroke()
            ctx.fillStyle = '#e8f1fa'; ctx.font = '600 12.5px "DM Sans", system-ui, sans-serif'
            ctx.fillText(name, bx + 10, by + 17)
            ctx.fillStyle = 'rgba(94,234,212,0.9)'; ctx.font = '500 10px ui-monospace, Menlo, monospace'
            ctx.fillText(sub, bx + 10, by + 32)
            ctx.restore()
          }
        }
      }

      // Hover ring + tooltip
      if (best >= 0) {
        const [sx, sy] = project(cl[best], sl[best], cg[best], sg[best])
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.stroke()
        if (tipRef.current) { tipRef.current.style.left = `${sx}px`; tipRef.current.style.top = `${sy}px` }
        if (best !== hoverIdx) {
          const p = points[best]
          setTip({ name: p[3], count: p[4], bucket: p[2], x: sx, y: sy })
        }
      } else if (hoverIdx !== -1) setTip(null)
      hoverIdx = best
      dirty = false
    }

    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      if (!visible || document.visibilityState !== 'visible') return
      if (reduced && !dirty && !dragging) return
      if (now - lastFrame < FRAME_MS) return
      lastFrame = now
      draw(now)
    }

    // Interaction
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const onDown = (e) => {
      dragging = true; lastInteract = performance.now()
      const p = pos(e); lastX = p.x; lastY = p.y; mouse = p
      canvas.setPointerCapture?.(e.pointerId)
      dirty = true
    }
    const onMove = (e) => {
      const p = pos(e); mouse = p; dirty = true
      if (!dragging) return
      const dx = p.x - lastX, dy = p.y - lastY
      lastX = p.x; lastY = p.y
      velYaw = dx / R * 0.9; velPitch = dy / R * 0.9
      userYaw += velYaw; userPitch += velPitch
      lastInteract = performance.now()
    }
    const onUp = () => { dragging = false; lastInteract = performance.now(); dirty = true }
    const onLeave = () => { mouse = null; dirty = true }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)
    canvas.addEventListener('pointerleave', onLeave)

    const ro = new ResizeObserver(resize); ro.observe(wrap)
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; dirty = true }, { threshold: 0.01 })
    io.observe(canvas)
    resize()
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect(); io.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
    }
  }, [points, tour, zoomed])

  return (
    <div ref={wrapRef} className={className} style={{ position: 'relative' }}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel}
        style={{ display: 'block', width: '100%', height: '100%', cursor: 'grab', touchAction: 'pan-y' }} />
      {tip && (
        <div ref={tipRef} className="sg-tip" style={{ left: tip.x, top: tip.y }}>
          <div className="sg-tip-name">{tip.name}{tip.count > 1 ? ` +${tip.count - 1} nearby` : ''}</div>
          <div className="sg-tip-meta">
            <span className="sg-tip-dot" style={{ background: `rgb(${BUCKETS[tip.bucket].color.join(',')})` }} />
            {BUCKETS[tip.bucket].label}
          </div>
        </div>
      )}
    </div>
  )
}
