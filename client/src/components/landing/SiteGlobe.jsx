/**
 * SiteGlobe — an interactive globe of every real Water Rangers monitoring site.
 *
 * Each point is an actual site at its real coordinates (from /api/wr/landing),
 * coloured by how recently it was sampled. Nothing on it is decorative or
 * invented: no fake arcs, no made-up readings.
 *
 * Plain Canvas2D orthographic projection, no 3D library:
 *   - ~30 fps, and fully paused when off-screen or in a hidden tab (lesson from
 *     the mascot loop that drained the page over time).
 *   - Hover/tap a point to see the site name and when it was last sampled.
 *   - Drag to spin; it eases back to the Great Lakes when left alone.
 *   - prefers-reduced-motion: no drift or pulse, redraws only on interaction.
 */
import { useEffect, useRef, useState } from 'react'

export const BUCKETS = [
  { key: 0, label: 'Sampled in the last 30 days', color: [94, 234, 212] },   // teal
  { key: 1, label: 'Sampled in the last 12 months', color: [56, 189, 248] }, // sky
  { key: 2, label: 'Sampled earlier', color: [120, 140, 170] },               // slate
]

const HOME_LAT = 47 * Math.PI / 180    // Great Lakes, nudged north so Canada sits centred
const HOME_LNG = -84 * Math.PI / 180
const FRAME_MS = 33                    // ~30 fps

function makeSprite(rgb, size = 32) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  // Tinted (not pure white) core, so dense clusters stay coloured instead of
  // adding up to a white blob.
  const lift = (v) => Math.min(255, v + 70)
  grad.addColorStop(0, `rgba(${lift(rgb[0])},${lift(rgb[1])},${lift(rgb[2])},1)`)
  grad.addColorStop(0.22, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.95)`)
  grad.addColorStop(0.55, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.25)`)
  grad.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  return c
}

export default function SiteGlobe({ points, className, ariaLabel, zoomed = false }) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const tipRef = useRef(null)
  const [tip, setTip] = useState(null) // { x, y, name, count, bucket }

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap || !points?.length) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const n = points.length
    // Precompute trig once; each frame is then just a rotation + projection.
    const cl = new Float32Array(n), sl = new Float32Array(n)
    const cg = new Float32Array(n), sg = new Float32Array(n)
    const bucket = new Uint8Array(n), phase = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const lat = points[i][0] * Math.PI / 180, lng = points[i][1] * Math.PI / 180
      cl[i] = Math.cos(lat); sl[i] = Math.sin(lat)
      cg[i] = Math.cos(lng); sg[i] = Math.sin(lng)
      bucket[i] = points[i][2] | 0
      phase[i] = (i * 2.399) % (Math.PI * 2)
    }
    const sprites = BUCKETS.map(b => makeSprite(b.color))

    let W = 0, H = 0, dpr = 1, R = 0, cx = 0, cy = 0
    const resize = () => {
      const r = wrap.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = Math.max(1, r.width); H = Math.max(1, r.height)
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`
      // Zoomed-in "rising planet": the sites cluster in one region, so a whole
      // Earth would leave them as a small patch. The wrapper fades the edges.
      R = Math.min(W, H) * (zoomed ? 0.64 : 0.44); cx = W / 2; cy = H * (zoomed ? 0.7 : 0.5)
      dirty = true
    }

    // View state
    let userYaw = 0, userPitch = 0, velYaw = 0, velPitch = 0
    let dragging = false, lastX = 0, lastY = 0, lastInteract = 0
    let mouse = null, hoverIdx = -1, dirty = true
    let visible = true, raf = 0, lastFrame = 0
    const start = performance.now()

    const draw = (now) => {
      const t = (now - start) / 1000
      const drift = reduced ? 0 : Math.sin(t * 0.05) * 0.55
      // Ease the user's offset back home after a few idle seconds.
      if (!dragging) {
        userYaw += velYaw; userPitch += velPitch
        velYaw *= 0.92; velPitch *= 0.92
        if (now - lastInteract > 3500) { userYaw *= 0.985; userPitch *= 0.985 }
      }
      userPitch = Math.max(-0.9, Math.min(0.9, userPitch))
      const yaw = -HOME_LNG + drift + userYaw
      // Zoomed view tilts so the sites sit mid-frame while the planet's upper
      // edge stays visible as a horizon arc.
      const pitch = HOME_LAT + userPitch - (zoomed ? 0.3 : 0)
      const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      // Atmosphere halo
      const halo = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.28)
      halo.addColorStop(0, 'rgba(56,189,248,0.28)')
      halo.addColorStop(0.35, 'rgba(56,189,248,0.10)')
      halo.addColorStop(1, 'rgba(56,189,248,0)')
      ctx.fillStyle = halo
      ctx.beginPath(); ctx.arc(cx, cy, R * 1.28, 0, Math.PI * 2); ctx.fill()

      // Globe body, lit from the upper left
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R)
      body.addColorStop(0, '#12304a')
      body.addColorStop(0.65, '#0a1c2e')
      body.addColorStop(1, '#06111d')
      ctx.fillStyle = body
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = 'rgba(125,211,252,0.35)'; ctx.lineWidth = 1
      ctx.stroke()

      // Graticule (every 20°), front hemisphere only
      ctx.lineWidth = 0.6
      const proj = (latR, lngR) => {
        const x = Math.cos(latR) * Math.sin(lngR), y = Math.sin(latR), z = Math.cos(latR) * Math.cos(lngR)
        const x1 = x * ca + z * sa, z1 = -x * sa + z * ca
        const y2 = y * cb - z1 * sb, z2 = y * sb + z1 * cb
        return [cx + x1 * R, cy - y2 * R, z2]
      }
      ctx.strokeStyle = 'rgba(148,197,232,0.09)'
      ctx.beginPath()
      for (let lat = -60; lat <= 60; lat += 20) {
        let on = false
        for (let k = 0; k <= 72; k++) {
          const [x, y, z] = proj(lat * Math.PI / 180, (k * 5 - 180) * Math.PI / 180)
          if (z > 0) { on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true } else on = false
        }
      }
      for (let lng = -180; lng < 180; lng += 20) {
        let on = false
        for (let k = 0; k <= 36; k++) {
          const [x, y, z] = proj((k * 5 - 90) * Math.PI / 180, lng * Math.PI / 180)
          if (z > 0) { on ? ctx.lineTo(x, y) : ctx.moveTo(x, y); on = true } else on = false
        }
      }
      ctx.stroke()

      // Sites. Older first so recent ones sit on top. Hover search rides along.
      let best = -1, bestD = 14 * 14
      const mx = mouse?.x, my = mouse?.y
      // Small, soft points. Only recently-sampled sites glow additively; the
      // rest draw normally, because thousands of overlapping additive glows
      // wash dense areas out to white and hide the actual distribution.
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
          const y2 = y * cb - z1 * sb
          const sx = cx + x1 * R, sy = cy - y2 * R
          let a = Math.min(1, z2 * 4) * (pass === 0 ? 0.6 : pass === 1 ? 0.55 : 0.35)
          let s = base
          if (pass === 0 && !reduced) { const p = 0.7 + 0.3 * Math.sin(t * 1.6 + phase[i]); s *= p; a *= p }
          ctx.globalAlpha = a
          ctx.drawImage(sprite, sx - s, sy - s, s * 2, s * 2)
          if (mx != null) {
            const dx = sx - mx, dy = sy - my, d = dx * dx + dy * dy
            if (d < bestD) { bestD = d; best = i }
          }
        }
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'

      // Hover ring + tooltip. React state changes only when the hovered site
      // changes; the tooltip follows the drifting point via direct DOM updates.
      if (best >= 0) {
        const x = cl[best] * sg[best], y = sl[best], z = cl[best] * cg[best]
        const x1 = x * ca + z * sa, z1 = -x * sa + z * ca
        const y2 = y * cb - z1 * sb
        const sx = cx + x1 * R, sy = cy - y2 * R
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
  }, [points, zoomed])

  const fade = zoomed
    ? 'radial-gradient(ellipse 72% 80% at 50% 40%, #000 62%, transparent 100%)'
    : undefined
  return (
    <div ref={wrapRef} className={className} style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, WebkitMaskImage: fade, maskImage: fade }}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel}
        style={{ display: 'block', width: '100%', height: '100%', cursor: 'grab', touchAction: 'pan-y' }} />
      </div>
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
