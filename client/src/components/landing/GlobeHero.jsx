/**
 * GlobeHero — first screen of the landing page.
 *
 * A live, full-bleed planet of every real Water Rangers monitoring site
 * (SiteGlobe) with a mission-control HUD around it. Everything numeric comes
 * from /api/wr/landing (built from the once-a-day locations copy, so no extra
 * Water Rangers calls). If the data can't load, numbers are hidden, never
 * replaced with guesses.
 *
 * The "Now tracking" panel follows the globe's tour of the most recently
 * sampled real sites.
 */
import { useEffect, useMemo, useState, useCallback } from 'react'
import { ArrowRight, ChevronDown, Radar } from 'lucide-react'
import api from '../../utils/api'
import SiteGlobe, { BUCKETS } from './SiteGlobe'

const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString() : null)

function timeAgo(iso) {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  const days = Math.round((Date.now() - t) / 86400000)
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (days < 1) return 'today'
  if (days < 30) return rtf.format(-days, 'day')
  if (days < 365) return rtf.format(-Math.round(days / 30), 'month')
  return rtf.format(-Math.round(days / 365), 'year')
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Counts up to the real value; always lands exactly on it.
function CountUp({ value }) {
  const [shown, setShown] = useState(reducedMotion() ? value : 0)
  useEffect(() => {
    if (!Number.isFinite(value)) return
    if (reducedMotion()) { setShown(value); return }
    let raf, t0
    const step = (now) => {
      if (t0 == null) t0 = now
      const q = Math.min(1, (now - t0) / 1500)
      setShown(Math.round(value * (1 - Math.pow(1 - q, 3))))
      if (q < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{Number(shown).toLocaleString()}</>
}

const fmtCoord = (lat, lng) =>
  `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lng).toFixed(2)}°${lng >= 0 ? 'E' : 'W'}`

export default function GlobeHero({ onEnter, onExplore }) {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | unavailable
  const [active, setActive] = useState(-1)

  useEffect(() => {
    let cancelled = false, retry
    const load = (attempt) => {
      api.get('/wr/landing', { timeout: 20000 })
        .then(r => { if (!cancelled && r.data?.points) { setData(r.data); setState('ready') } })
        .catch(() => {
          if (cancelled) return
          if (attempt === 0) retry = setTimeout(() => load(1), 15000)
          else setState('unavailable')
        })
    }
    load(0)
    return () => { cancelled = true; clearTimeout(retry) }
  }, [])

  const tour = useMemo(() => (data?.recent || [])
    .filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng))
    .map(r => ({ ...r, sub: [r.water_body, timeAgo(r.last_observation_at) && `sampled ${timeAgo(r.last_observation_at)}`].filter(Boolean).join(' · ') })),
  [data])
  const onTour = useCallback((i) => setActive(i), [])

  const stats = useMemo(() => {
    if (!data) return []
    return [
      { n: data.sites, l: 'monitoring sites' },
      { n: data.water_bodies, l: 'water bodies' },
      { n: data.datasets, l: 'community datasets' },
      { n: data.sampled_30d, l: 'sampled in the last 30 days' },
    ].filter(s => Number.isFinite(s.n) && s.n > 0)
  }, [data])

  const cur = active >= 0 ? tour[active] : null
  const synced = data?.updated_at ? timeAgo(data.updated_at) : null

  return (
    <div className="gh">
      <div className="gh-fx" aria-hidden="true">
        <div className="gh-stars" />
        <div className="gh-aurora a1" /><div className="gh-aurora a2" />
        <div className="gh-floor"><div className="gh-floor-grid" /></div>
      </div>

      {/* the planet */}
      <div className="gh-globe-wrap">
        {data?.points?.length
          ? <SiteGlobe points={data.points} tour={tour} onTour={onTour} className="gh-globe" zoomed
              ariaLabel={`Globe showing ${fmt(data.sites)} real Water Rangers monitoring sites`} />
          : <div className="gh-globe gh-globe-empty">
              <span>{state === 'unavailable' ? 'The live site map is unavailable right now.' : 'Acquiring live site network…'}</span>
            </div>}
      </div>

      {/* HUD frame */}
      <div className="gh-hud" aria-hidden="true">
        <span className="c tl" /><span className="c tr" /><span className="c bl" /><span className="c br" />
        {data && <span className="lab tr-lab"><i className="gh-live" /> Live site network · {fmt(data.sites)} sites</span>}
      </div>

      <div className="gh-content">
        <div className="gh-copy">
          <div className="gh-chip"><i className="gh-live" /> Updated daily from Water Rangers open data</div>
          <h1 className="gh-h1">Where water<br />meets <span className="gh-serif">community.</span></h1>
          <p className="gh-lead">
            {fmt(data?.sites)
              ? <>Water-quality data from <strong>{fmt(data.sites)}</strong> community monitoring sites, </>
              : <>Water-quality data from community monitoring sites, </>}
            explained in plain language, checked against science, and shared openly.
          </p>
          <div className="gh-cta">
            <button className="gh-btn gh-btn-primary" onClick={onEnter}>Open the platform <ArrowRight size={17} /></button>
            <button className="gh-btn gh-btn-ghost" onClick={onExplore}>Step onto the shore <ChevronDown size={16} /></button>
          </div>
          <dl className="gh-stats" aria-live="polite">
            {state === 'loading' && [0, 1, 2].map(i => (
              <div key={i} className="gh-stat"><dt className="gh-skel" /><dd className="gh-skel gh-skel-sm" /></div>
            ))}
            {stats.map(s => (
              <div key={s.l} className="gh-stat"><dt><CountUp value={s.n} /></dt><dd>{s.l}</dd></div>
            ))}
          </dl>
        </div>

        {cur && (
          <aside className="gh-track" aria-live="polite">
            <div className="gh-track-head">
              <span><Radar size={13} /> Now tracking</span>
              <em>{String(active + 1).padStart(2, '0')} / {String(tour.length).padStart(2, '0')}</em>
            </div>
            <div className="gh-track-name" key={`n${active}`}>{cur.name}</div>
            <div className="gh-track-meta">{[cur.water_body, cur.country].filter(Boolean).join(' · ') || 'Water Rangers site'}</div>
            <div className="gh-track-row">
              <span>{fmtCoord(cur.lat, cur.lng)}</span>
              {timeAgo(cur.last_observation_at) && <span className="gh-track-when">Sampled {timeAgo(cur.last_observation_at)}</span>}
            </div>
            <div className="gh-track-bar"><i key={`b${active}`} /></div>
            <div className="gh-track-note">Touring the latest real sampling visits</div>
          </aside>
        )}
      </div>

      {data?.points?.length > 0 && (
        <div className="gh-legend">
          {BUCKETS.map(b => (
            <span key={b.key}><i style={{ background: `rgb(${b.color.join(',')})` }} />{b.label}</span>
          ))}
          <span className="gh-legend-note">Every point is a real site{synced ? ` · synced ${synced}` : ''} · drag the planet</span>
        </div>
      )}

      <style>{`
        .gh { position: relative; width: 100%; min-height: 100vh; min-height: 100dvh; overflow: hidden; isolation: isolate;
          background: radial-gradient(1200px 700px at 75% 85%, rgba(56,189,248,.10), transparent 60%), #030812;
          color: #e8f1fa; font-family: "DM Sans", system-ui, sans-serif; --teal: #5eead4; --sky: #38bdf8; --violet: #a78bfa;
          --mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace; --muted: #8fa5bb; --line: rgba(148,197,232,.14); }
        .gh *, .gh *::before, .gh *::after { box-sizing: border-box; }

        /* background effects (pure CSS, cheap) */
        .gh-fx { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
        .gh-stars { position: absolute; inset: 0; opacity: .55;
          background-image:
            radial-gradient(1px 1px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 28% 62%, #cfe, transparent),
            radial-gradient(1.2px 1.2px at 44% 12%, #fff, transparent), radial-gradient(1px 1px at 63% 34%, #bdf, transparent),
            radial-gradient(1px 1px at 81% 9%, #fff, transparent), radial-gradient(1.3px 1.3px at 91% 41%, #def, transparent),
            radial-gradient(1px 1px at 7% 77%, #fff, transparent), radial-gradient(1px 1px at 36% 88%, #cfe, transparent);
          background-size: 420px 420px; animation: ghTwinkle 7s ease-in-out infinite alternate; }
        @keyframes ghTwinkle { from { opacity: .35; } to { opacity: .65; } }
        .gh-aurora { position: absolute; border-radius: 50%; filter: blur(80px); opacity: .5; will-change: transform; }
        .gh-aurora.a1 { width: 700px; height: 360px; right: -6%; top: 6%; background: radial-gradient(closest-side, rgba(56,189,248,.32), transparent); animation: ghD1 20s ease-in-out infinite alternate; }
        .gh-aurora.a2 { width: 560px; height: 320px; left: -8%; top: 38%; background: radial-gradient(closest-side, rgba(167,139,250,.2), transparent); animation: ghD2 24s ease-in-out infinite alternate; }
        @keyframes ghD1 { to { transform: translate(-90px, 50px) scale(1.12); } }
        @keyframes ghD2 { to { transform: translate(100px, -40px) scale(1.15); } }
        .gh-floor { position: absolute; left: -20%; right: -20%; bottom: 0; height: 40%; perspective: 420px; perspective-origin: 50% 0%; opacity: .45;
          -webkit-mask-image: linear-gradient(180deg, transparent, #000 50%); mask-image: linear-gradient(180deg, transparent, #000 50%); }
        .gh-floor-grid { position: absolute; inset: -100% 0 0; transform: rotateX(64deg); transform-origin: 50% 100%;
          background-image: linear-gradient(rgba(94,234,212,.2) 1px, transparent 1px), linear-gradient(90deg, rgba(94,234,212,.14) 1px, transparent 1px);
          background-size: 64px 64px; animation: ghGrid 7s linear infinite; }
        @keyframes ghGrid { to { transform: rotateX(64deg) translateY(64px); } }

        /* planet */
        .gh-globe-wrap { position: absolute; right: -4%; bottom: -6%; width: min(66vw, 1000px); height: 100%; z-index: 0; animation: ghRise 1.8s cubic-bezier(.2,.7,.2,1) .15s both;
          -webkit-mask-image: linear-gradient(90deg, transparent, #000 22%); mask-image: linear-gradient(90deg, transparent, #000 22%); }
        @keyframes ghRise { from { opacity: 0; transform: translateY(60px) scale(.96); } to { opacity: 1; transform: none; } }
        .gh-globe { position: absolute !important; inset: 0; }
        .gh-globe-empty { display: flex; align-items: center; justify-content: center; font-family: var(--mono); font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
        .sg-tip { position: absolute; transform: translate(-50%, calc(-100% - 14px)); pointer-events: none; white-space: nowrap; z-index: 5;
          background: rgba(6,16,28,.92); border: 1px solid rgba(94,234,212,.35); border-radius: 10px; padding: 8px 11px; box-shadow: 0 10px 30px rgba(0,0,0,.4); }
        .sg-tip-name { font-size: 13px; font-weight: 700; color: #e8f1fa; }
        .sg-tip-meta { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 11.5px; color: var(--muted); }
        .sg-tip-dot { width: 7px; height: 7px; border-radius: 50%; }

        /* HUD frame */
        .gh-hud { position: absolute; inset: 78px 22px 22px; pointer-events: none; z-index: 2; font-family: var(--mono); font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: rgba(165,220,240,.72); }
        .gh-hud .c { position: absolute; width: 18px; height: 18px; border-color: rgba(94,234,212,.5); border-style: solid; }
        .gh-hud .tl { top: 0; left: 0; border-width: 1px 0 0 1px; } .gh-hud .tr { top: 0; right: 0; border-width: 1px 1px 0 0; }
        .gh-hud .bl { bottom: 0; left: 0; border-width: 0 0 1px 1px; } .gh-hud .br { bottom: 0; right: 0; border-width: 0 1px 1px 0; }
        .gh-hud .lab { position: absolute; display: inline-flex; align-items: center; gap: 8px; }
        .gh-hud .tr-lab { top: 6px; right: 28px; } .gh-hud .bl-lab { bottom: 6px; left: 28px; }

        /* content */
        .gh-content { position: relative; z-index: 3; width: min(1240px, 100% - 48px); margin: 0 auto; min-height: 100vh; min-height: 100dvh;
          display: flex; align-items: center; justify-content: space-between; gap: 32px; padding: 110px 0 90px; pointer-events: none; }
        .gh-content > * { pointer-events: auto; }
        .gh-copy { max-width: 600px; }
        .gh-chip { display: inline-flex; align-items: center; gap: 9px; padding: 7px 13px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
          color: #bfe9f5; background: rgba(56,189,248,.08); border: 1px solid rgba(56,189,248,.24); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); margin-bottom: 26px; }
        .gh-live { display: inline-block; flex-shrink: 0; width: 7px; height: 7px; border-radius: 50%; background: var(--teal); animation: ghPulse 2.4s infinite; }
        @keyframes ghPulse { 0% { box-shadow: 0 0 0 0 rgba(94,234,212,.55); } 70% { box-shadow: 0 0 0 9px rgba(94,234,212,0); } 100% { box-shadow: 0 0 0 0 rgba(94,234,212,0); } }
        .gh-h1 { margin: 0 0 22px; font-size: clamp(44px, 5.8vw, 84px); line-height: 1.0; letter-spacing: -0.04em; font-weight: 750;
          background: linear-gradient(180deg, #fff 35%, #b4cfe6); -webkit-background-clip: text; background-clip: text; color: transparent;
          text-shadow: 0 0 60px rgba(56,189,248,.12); }
        .gh-serif { font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; font-style: italic; font-weight: 500; letter-spacing: -0.02em;
          background: linear-gradient(110deg, var(--teal), var(--sky) 40%, var(--violet) 62%, var(--teal)); background-size: 250% 100%;
          -webkit-background-clip: text; background-clip: text; color: transparent; padding-right: .06em; animation: ghSheen 9s ease-in-out infinite; }
        @keyframes ghSheen { 0%, 100% { background-position: 0% 0; } 50% { background-position: 100% 0; } }
        .gh-lead { margin: 0 0 30px; font-size: clamp(16px, 1.4vw, 19px); line-height: 1.6; color: #b4c6d8; max-width: 520px; }
        .gh-lead strong { color: #fff; }
        .gh-cta { display: flex; gap: 12px; flex-wrap: wrap; }
        .gh-btn { all: unset; cursor: pointer; position: relative; overflow: hidden; display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; border-radius: 12px; padding: 14px 22px;
          transition: transform .15s ease, box-shadow .2s ease, background .2s ease, border-color .2s; }
        .gh-btn:focus-visible { outline: 2px solid var(--sky); outline-offset: 3px; }
        .gh-btn-primary { color: #03141b; background: linear-gradient(135deg, var(--teal), var(--sky)); box-shadow: 0 8px 30px rgba(56,189,248,.3), inset 0 1px 0 rgba(255,255,255,.4); }
        .gh-btn-primary::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.5) 50%, transparent 70%); transform: translateX(-120%); transition: transform .7s ease; }
        .gh-btn-primary:hover { transform: translateY(-1px); box-shadow: 0 12px 40px rgba(56,189,248,.42), inset 0 1px 0 rgba(255,255,255,.4); }
        .gh-btn-primary:hover::after { transform: translateX(120%); }
        .gh-btn-ghost { color: #e8f1fa; border: 1px solid var(--line); background: rgba(255,255,255,.04); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
        .gh-btn-ghost:hover { background: rgba(255,255,255,.08); border-color: rgba(94,234,212,.4); }
        .gh-stats { display: grid; grid-template-columns: repeat(4, auto); justify-content: start; gap: 30px; margin: 44px 0 0; padding-top: 24px; border-top: 1px solid var(--line); position: relative; }
        .gh-stats::before { content: ""; position: absolute; top: -1px; left: 0; width: 140px; height: 1px; background: linear-gradient(90deg, var(--teal), transparent); }
        .gh-stat { margin: 0; }
        .gh-stat dt { font-size: 30px; font-weight: 750; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; text-shadow: 0 0 24px rgba(94,234,212,.28); }
        .gh-stat dd { margin: 4px 0 0; font-size: 13px; color: var(--muted); max-width: 160px; line-height: 1.35; }
        .gh-skel { display: block; height: 28px; width: 90px; border-radius: 6px; background: linear-gradient(90deg, rgba(255,255,255,.04), rgba(255,255,255,.09), rgba(255,255,255,.04)); background-size: 200% 100%; animation: ghShim 1.4s infinite; }
        .gh-skel-sm { height: 12px; width: 120px; margin-top: 8px; }
        @keyframes ghShim { to { background-position: -200% 0; } }

        /* now-tracking panel */
        .gh-track { align-self: flex-start; margin-top: 4vh; width: 300px; padding: 16px 18px; border-radius: 16px;
          background: linear-gradient(180deg, rgba(8,20,34,.78), rgba(4,12,22,.7)); border: 1px solid rgba(94,234,212,.28);
          backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: 0 20px 60px rgba(0,0,0,.45), 0 0 40px rgba(94,234,212,.07);
          animation: ghIn .9s cubic-bezier(.2,.7,.2,1) both; }
        .gh-track-head { display: flex; justify-content: space-between; align-items: center; font-family: var(--mono); font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--teal); margin-bottom: 10px; }
        .gh-track-head span { display: inline-flex; align-items: center; gap: 7px; }
        .gh-track-head em { font-style: normal; color: var(--muted); }
        .gh-track-name { font-size: 17px; font-weight: 750; line-height: 1.25; animation: ghIn .6s ease both; }
        .gh-track-meta { font-size: 13px; color: var(--muted); margin-top: 3px; }
        .gh-track-row { display: flex; justify-content: space-between; gap: 10px; margin-top: 12px; font-family: var(--mono); font-size: 10.5px; color: #a5dcf0; }
        .gh-track-when { color: var(--teal); }
        .gh-track-bar { height: 2px; margin-top: 12px; border-radius: 2px; background: rgba(148,197,232,.14); overflow: hidden; }
        .gh-track-bar i { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, var(--teal), var(--sky)); transform-origin: 0 50%; animation: ghBar 6.5s linear both; }
        @keyframes ghBar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .gh-track-note { margin-top: 10px; font-size: 11px; color: #6f879e; }

        .gh-legend { position: absolute; z-index: 3; left: 50%; bottom: 34px; transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 16px;
          font-size: 12px; color: var(--muted); width: max-content; max-width: calc(100% - 40px); pointer-events: none; }
        .gh-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; box-shadow: 0 0 8px currentColor; }
        .gh-legend-note { color: #6f879e; }

        .gh-copy > * { animation: ghIn .9s cubic-bezier(.2,.7,.2,1) both; }
        .gh-copy > *:nth-child(2) { animation-delay: .08s; } .gh-copy > *:nth-child(3) { animation-delay: .16s; }
        .gh-copy > *:nth-child(4) { animation-delay: .24s; } .gh-copy > *:nth-child(5) { animation-delay: .32s; }
        @keyframes ghIn { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }

        @media (max-width: 1100px) {
          .gh-track { display: none; }
          .gh-globe-wrap { width: 80vw; right: -18%; opacity: .9; }
        }
        @media (max-width: 760px) {
          .gh { display: flex; flex-direction: column; }
          .gh-content { order: 1; min-height: 0; padding: 96px 0 8px; align-items: flex-start; }
          .gh-globe-wrap { order: 2; position: relative; right: auto; bottom: auto; width: 150vw; height: 400px; margin: -10px 0 0 -25vw;
            -webkit-mask-image: linear-gradient(180deg, transparent, #000 18%); mask-image: linear-gradient(180deg, transparent, #000 18%); }
          .gh-legend { order: 3; position: relative; left: auto; bottom: auto; transform: none; margin: 0 auto 84px; }
          .gh-cta .gh-btn { flex: 1 1 100%; justify-content: center; }
          .gh-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; margin-top: 32px; }
          .gh-stat dt { font-size: 24px; }
          .gh-hud { inset: 70px 10px 12px; }
          .gh-hud .lab { display: none; }
          .gh-legend { bottom: 18px; font-size: 11px; gap: 4px 12px; }
          .gh-legend-note { display: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .gh *, .gh *::before, .gh *::after { animation: none !important; transition: none !important; }
        }
      `}</style>
    </div>
  )
}
