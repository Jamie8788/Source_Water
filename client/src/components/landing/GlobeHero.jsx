/**
 * GlobeHero — first screen of the landing page.
 *
 * A live, full-bleed planet of every real Water Rangers monitoring site
 * (SiteGlobe) with a mission-control HUD around it. Everything numeric comes
 * from /api/wr/landing (built from the once-a-day locations copy, so no extra
 * Water Rangers calls). If the data can't load, numbers are hidden, never
 * replaced with guesses.
 *
 * The "Now visiting" panel follows the globe's tour of the most recently
 * sampled real sites.
 */
import { useEffect, useMemo, useState, useCallback } from 'react'
import { ArrowRight, ChevronDown, MapPin } from 'lucide-react'
import api from '../../utils/api'
import SiteGlobe, { BUCKETS } from './SiteGlobe'
import { useLandingMotion, landingMotionOn, STILL_CSS } from '../../pages/landingMotion'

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

// numbers appear instantly unless the visitor has turned animation on
const reducedMotion = () => typeof window !== 'undefined' && (!landingMotionOn() || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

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

const MILITARY_RE = /\b(army|military|armou?ry|barracks|cadets?|navy|naval|air ?force|defen[cs]e|garrison|battalion|regiment|artillery|rifle|firing range|gun ?club|cfb)\b/i

export default function GlobeHero({ onEnter, onExplore }) {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | unavailable
  const [active, setActive] = useState(-1)
  const motion = useLandingMotion()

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

  // The tour features real sites, but skips any whose name sounds military
  // (e.g. "Army Trail …") so the first impression stays about water and
  // community. Those sites are still plotted on the globe like every other.
  const tour = useMemo(() => (data?.recent || [])
    .filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lng))
    .filter(r => !MILITARY_RE.test(`${r.name || ''} ${r.water_body || ''}`))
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

  // the tour (and its "Now visiting" card) only runs with animation on
  const cur = motion && active >= 0 ? tour[active] : null
  const synced = data?.updated_at ? timeAgo(data.updated_at) : null

  return (
    <div className={`gh${motion ? '' : ' sw-still'}`}>
      <div className="gh-fx" aria-hidden="true">
        <div className="gh-stars" />
        <div className="gh-aurora a1" /><div className="gh-aurora a2" />
        <div className="gh-sun" />
        <div className="gh-floor"><div className="gh-floor-grid" /></div>
        <div className="gh-scan" />
      </div>

      {/* the planet */}
      <div className="gh-globe-wrap">
        {data?.points?.length
          ? <SiteGlobe points={data.points} tour={tour} onTour={onTour} className="gh-globe" zoomed still={!motion}
              ariaLabel={`Globe showing ${fmt(data.sites)} real Water Rangers monitoring sites`} />
          : <div className="gh-globe gh-globe-empty">
              <span>{state === 'unavailable' ? 'The live site map is unavailable right now.' : 'Acquiring live site network…'}</span>
            </div>}
      </div>

      {/* HUD frame */}
      <div className="gh-hud" aria-hidden="true">
        <span className="ruler rl" /><span className="ruler rr" />
        <span className="lab side">SRC // WATER · OPEN DATA NETWORK</span>
        {data && <span className="lab tr-lab"><i className="gh-live" /> Live site network · {fmt(data.sites)} sites</span>}
      </div>

      <div className="gh-content">
        <div className="gh-copy">
          <div className="gh-chip"><i className="gh-live" /><b>LIVE</b> Updated daily from Water Rangers open data</div>
          <h1 className="gh-h1">
            <span className="gh-glitch" data-text="Where water">Where water</span><br />
            <span className="gh-glitch" data-text="meets">meets</span> <span className="gh-neon gh-glitch" data-text="community.">community.</span>
          </h1>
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
            {stats.map((s, i) => (
              <div key={s.l} className="gh-stat"><span className="gh-stat-ix">{String(i + 1).padStart(2, '0')}</span><dt><CountUp value={s.n} /></dt><dd>{s.l}</dd></div>
            ))}
          </dl>
        </div>

        {cur && (
          <aside className="gh-track" aria-live="polite">
            <div className="gh-track-head">
              <span><MapPin size={13} /> Now visiting</span>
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
            <span key={b.key}><i style={{ background: `rgb(${b.color.join(',')})`, color: `rgb(${b.color.join(',')})` }} />{b.label}</span>
          ))}
          <span className="gh-legend-note">Every point is a real site{synced ? ` · synced ${synced}` : ''} · drag the planet</span>
        </div>
      )}

      <style>{`
        .gh { position: relative; width: 100%; min-height: 100vh; min-height: 100dvh; overflow: hidden; isolation: isolate;
          background: radial-gradient(1100px 620px at 78% 88%, rgba(255,62,205,.16), transparent 60%),
                      radial-gradient(900px 600px at 70% 30%, rgba(0,240,255,.08), transparent 60%), #04020d;
          color: #eaf6ff; font-family: "DM Sans", system-ui, sans-serif;
          --cy: #00f0ff; --mg: #ff3ecd; --yl: #f5f03c; --violet: #7e70dc;
          --mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace; --muted: #8e9cc4; --line: rgba(0,240,255,.16); }
        .gh *, .gh *::before, .gh *::after { box-sizing: border-box; }

        /* background effects (pure CSS, cheap) */
        .gh-fx { position: absolute; inset: 0; z-index: -1; pointer-events: none; }
        .gh-stars { position: absolute; inset: 0; opacity: .5;
          background-image:
            radial-gradient(1px 1px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 28% 62%, #9ff, transparent),
            radial-gradient(1.2px 1.2px at 44% 12%, #fff, transparent), radial-gradient(1px 1px at 63% 34%, #f9f, transparent),
            radial-gradient(1px 1px at 81% 9%, #fff, transparent), radial-gradient(1.3px 1.3px at 91% 41%, #cff, transparent),
            radial-gradient(1px 1px at 7% 77%, #fff, transparent), radial-gradient(1px 1px at 36% 88%, #fcf, transparent);
          background-size: 420px 420px; animation: ghTwinkle 7s ease-in-out infinite alternate; }
        @keyframes ghTwinkle { from { opacity: .3; } to { opacity: .6; } }
        .gh-aurora { position: absolute; border-radius: 50%; filter: blur(80px); opacity: .55; will-change: transform; }
        .gh-aurora.a1 { width: 700px; height: 360px; right: -6%; top: 4%; background: radial-gradient(closest-side, rgba(0,240,255,.26), transparent); animation: ghD1 20s ease-in-out infinite alternate; }
        .gh-aurora.a2 { width: 620px; height: 340px; left: -8%; top: 40%; background: radial-gradient(closest-side, rgba(255,62,205,.22), transparent); animation: ghD2 24s ease-in-out infinite alternate; }
        @keyframes ghD1 { to { transform: translate(-90px, 50px) scale(1.12); } }
        @keyframes ghD2 { to { transform: translate(100px, -40px) scale(1.15); } }
        /* synthwave horizon glow behind the grid */
        .gh-sun { position: absolute; left: 0; right: 0; bottom: 38%; height: 2px; background: linear-gradient(90deg, transparent, rgba(255,62,205,.7) 30%, rgba(0,240,255,.8) 70%, transparent); box-shadow: 0 0 24px 4px rgba(255,62,205,.35); opacity: .55; }
        .gh-floor { position: absolute; left: -20%; right: -20%; bottom: 0; height: 38%; perspective: 380px; perspective-origin: 50% 0%; opacity: .7;
          -webkit-mask-image: linear-gradient(180deg, transparent, #000 40%); mask-image: linear-gradient(180deg, transparent, #000 40%); }
        .gh-floor-grid { position: absolute; inset: -100% 0 0; transform: rotateX(66deg); transform-origin: 50% 100%;
          background-image: linear-gradient(rgba(255,62,205,.42) 1px, transparent 1px), linear-gradient(90deg, rgba(0,240,255,.3) 1px, transparent 1px);
          background-size: 70px 70px; animation: ghGrid 4.5s linear infinite; }
        @keyframes ghGrid { to { transform: rotateX(66deg) translateY(70px); } }
        /* CRT scanlines + a slow bright sweep */
        .gh-scan { position: absolute; inset: 0; background: repeating-linear-gradient(180deg, rgba(255,255,255,.025) 0 1px, transparent 1px 3px); }
        .gh-scan::after { content: ""; position: absolute; left: 0; right: 0; height: 140px; top: -140px;
          background: linear-gradient(180deg, transparent, rgba(0,240,255,.06) 85%, rgba(0,240,255,.16)); animation: ghSweep 7s linear infinite; }
        @keyframes ghSweep { to { transform: translateY(calc(100vh + 140px)); } }

        /* planet */
        .gh-globe-wrap { position: absolute; right: -4%; bottom: -6%; width: min(66vw, 1000px); height: 100%; z-index: 0; animation: ghRise 1.8s cubic-bezier(.2,.7,.2,1) .15s both;
          -webkit-mask-image: linear-gradient(90deg, transparent, #000 22%); mask-image: linear-gradient(90deg, transparent, #000 22%); }
        @keyframes ghRise { from { opacity: 0; transform: translateY(60px) scale(.96); filter: hue-rotate(60deg) brightness(2); } to { opacity: 1; transform: none; filter: none; } }
        .gh-globe { position: absolute !important; inset: 0; }
        .gh-globe-empty { display: flex; align-items: center; justify-content: center; font-family: var(--mono); font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
        .sg-tip { position: absolute; transform: translate(-50%, calc(-100% - 16px)); pointer-events: none; white-space: nowrap; z-index: 5;
          background: rgba(6,4,20,.92); border: 1px solid rgba(0,240,255,.5); border-left: 3px solid var(--mg); padding: 8px 12px; box-shadow: 0 0 24px rgba(0,240,255,.18);
          clip-path: polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 9px 100%, 0 calc(100% - 9px)); }
        .sg-tip-name { font-size: 13px; font-weight: 700; color: #eaf6ff; }
        .sg-tip-meta { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-family: var(--mono); font-size: 10.5px; letter-spacing: .04em; color: var(--muted); }
        .sg-tip-dot { width: 7px; height: 7px; }

        /* HUD frame */
        .gh-hud { position: absolute; inset: 78px 22px 22px; pointer-events: none; z-index: 2; font-family: var(--mono); font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: rgba(0,240,255,.75); }
        .gh-hud .ruler { position: absolute; top: 18%; bottom: 18%; width: 8px; opacity: .45;
          background: repeating-linear-gradient(180deg, var(--cy) 0 1px, transparent 1px 12px); }
        .gh-hud .rl { left: 0; } .gh-hud .rr { right: 0; background: repeating-linear-gradient(180deg, var(--mg) 0 1px, transparent 1px 12px); }
        .gh-hud .lab { position: absolute; display: inline-flex; align-items: center; gap: 8px; }
        .gh-hud .tr-lab { top: 6px; right: 30px; text-shadow: 0 0 8px rgba(0,240,255,.6); }
        .gh-hud .side { left: -4px; top: 50%; transform: rotate(-90deg) translateX(-50%); transform-origin: 0 0; font-size: 9.5px; letter-spacing: .3em; color: rgba(255,62,205,.55); }

        /* content */
        .gh-content { position: relative; z-index: 3; width: min(1240px, 100% - 48px); margin: 0 auto; min-height: 100vh; min-height: 100dvh;
          display: flex; align-items: center; justify-content: space-between; gap: 32px; padding: 110px 0 90px; pointer-events: none; }
        .gh-content > * { pointer-events: auto; }
        .gh-copy { max-width: 620px; }
        .gh-chip { display: inline-flex; align-items: center; gap: 10px; padding: 7px 14px 7px 12px; font-family: var(--mono); font-size: 11px; letter-spacing: .08em; text-transform: uppercase;
          color: #bff8ff; background: rgba(0,240,255,.07); border: 1px solid rgba(0,240,255,.35); margin-bottom: 26px;
          clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%); }
        .gh-chip b { color: #04020d; background: var(--cy); padding: 1px 6px; font-weight: 800; letter-spacing: .12em; }
        .gh-live { display: inline-block; flex-shrink: 0; width: 7px; height: 7px; background: var(--cy); box-shadow: 0 0 8px var(--cy); animation: ghBlink 1.6s steps(2) infinite; }
        @keyframes ghBlink { 50% { opacity: .25; } }
        .gh-h1 { margin: 0 0 22px; font-size: clamp(44px, 5.9vw, 86px); line-height: .98; letter-spacing: -0.035em; font-weight: 800; color: #f3fbff;
          text-shadow: 0 0 1px rgba(255,255,255,.4), 0 0 32px rgba(0,240,255,.18); }
        .gh-neon { background: linear-gradient(100deg, var(--cy) 10%, #8fb8ff 45%, var(--mg) 80%); -webkit-background-clip: text; background-clip: text; color: transparent;
          filter: drop-shadow(0 0 18px rgba(255,62,205,.35)) drop-shadow(0 0 10px rgba(0,240,255,.3)); padding-right: .04em; }
        /* glitch: two offset colour ghosts flick in briefly every few seconds */
        .gh-glitch { position: relative; display: inline-block; }
        .gh-glitch::before, .gh-glitch::after { content: attr(data-text); position: absolute; left: 0; top: 0; width: 100%; pointer-events: none; opacity: 0; }
        .gh-glitch::before { color: var(--cy); -webkit-text-fill-color: var(--cy); animation: ghG1 5.5s steps(1) infinite; }
        .gh-glitch::after { color: var(--mg); -webkit-text-fill-color: var(--mg); animation: ghG2 5.5s steps(1) infinite; }
        .gh-neon.gh-glitch::before, .gh-neon.gh-glitch::after { animation-delay: .7s; }
        @keyframes ghG1 { 0%, 91%, 100% { opacity: 0; transform: none; clip-path: none; }
          92% { opacity: .8; transform: translate(-4px, 1px); clip-path: inset(10% 0 55% 0); }
          94% { opacity: .8; transform: translate(3px, -1px); clip-path: inset(60% 0 8% 0); }
          96% { opacity: .6; transform: translate(-2px, 0); clip-path: inset(30% 0 40% 0); } }
        @keyframes ghG2 { 0%, 91%, 100% { opacity: 0; transform: none; clip-path: none; }
          92% { opacity: .8; transform: translate(4px, -1px); clip-path: inset(50% 0 20% 0); }
          95% { opacity: .7; transform: translate(-3px, 1px); clip-path: inset(5% 0 70% 0); } }
        .gh-lead { margin: 0 0 30px; font-size: clamp(16px, 1.4vw, 19px); line-height: 1.6; color: #aebbdc; max-width: 520px; }
        .gh-lead strong { color: var(--cy); font-weight: 700; text-shadow: 0 0 12px rgba(0,240,255,.45); }
        .gh-cta { display: flex; gap: 14px; flex-wrap: wrap; }
        .gh-btn { all: unset; cursor: pointer; position: relative; display: inline-flex; align-items: center; gap: 9px; font-weight: 800; font-size: 14px; letter-spacing: .06em; text-transform: uppercase; padding: 15px 24px;
          clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px)); transition: transform .15s ease, filter .2s ease, background .2s ease; }
        .gh-btn:focus-visible { outline: 2px solid var(--yl); outline-offset: 3px; }
        .gh-btn-primary { color: #04020d; background: linear-gradient(135deg, var(--cy), #69fff2); filter: drop-shadow(0 0 14px rgba(0,240,255,.5)); }
        .gh-btn-primary::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.6) 50%, transparent 70%); transform: translateX(-120%); transition: transform .7s ease; }
        .gh-btn-primary:hover { transform: translateY(-1px); filter: drop-shadow(0 0 22px rgba(0,240,255,.75)); }
        .gh-btn-primary:hover::after { transform: translateX(120%); }
        .gh-btn-ghost { color: #ffd6f4; background: linear-gradient(var(--mg), var(--mg)) padding-box; background: rgba(255,62,205,.08);
          box-shadow: inset 0 0 0 1px rgba(255,62,205,.75); }
        .gh-btn-ghost::before { content: ""; position: absolute; right: 0; top: 0; width: 20px; height: 1px; background: var(--mg); transform: rotate(45deg) translate(3px, 7px); transform-origin: 100% 0; }
        .gh-btn-ghost:hover { background: rgba(255,62,205,.18); filter: drop-shadow(0 0 12px rgba(255,62,205,.5)); }
        .gh-stats { display: grid; grid-template-columns: repeat(4, auto); justify-content: start; gap: 14px; margin: 42px 0 0; position: relative; }
        .gh-stat { margin: 0; position: relative; padding: 12px 16px 12px 14px; background: linear-gradient(180deg, rgba(0,240,255,.06), rgba(0,240,255,.015));
          border-left: 2px solid var(--cy); clip-path: polygon(0 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%); }
        .gh-stat:nth-child(even) { border-left-color: var(--mg); background: linear-gradient(180deg, rgba(255,62,205,.07), rgba(255,62,205,.015)); }
        .gh-stat-ix { position: absolute; top: 6px; right: 9px; font-family: var(--mono); font-size: 9px; color: rgba(142,156,196,.7); }
        .gh-stat dt { font-family: var(--mono); font-size: 27px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: #f3fbff; text-shadow: 0 0 16px rgba(0,240,255,.45); }
        .gh-stat:nth-child(even) dt { text-shadow: 0 0 16px rgba(255,62,205,.5); }
        .gh-stat dd { margin: 4px 0 0; font-family: var(--mono); font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); max-width: 150px; line-height: 1.4; }
        .gh-skel { display: block; height: 28px; width: 90px; background: linear-gradient(90deg, rgba(0,240,255,.05), rgba(0,240,255,.14), rgba(0,240,255,.05)); background-size: 200% 100%; animation: ghShim 1.4s infinite; }
        .gh-skel-sm { height: 12px; width: 120px; margin-top: 8px; }
        @keyframes ghShim { to { background-position: -200% 0; } }

        /* now-visiting panel */
        .gh-track { align-self: flex-start; margin-top: 4vh; width: 310px; padding: 16px 18px 14px; position: relative;
          background: linear-gradient(180deg, rgba(10,6,30,.82), rgba(4,2,14,.78)); border: 1px solid rgba(0,240,255,.4);
          backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); box-shadow: 0 0 40px rgba(0,240,255,.12), inset 0 0 30px rgba(255,62,205,.05);
          clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px));
          animation: ghIn .9s cubic-bezier(.2,.7,.2,1) both; }
        .gh-track::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: linear-gradient(var(--mg), var(--cy)); }
        .gh-track::after { content: ""; position: absolute; left: 0; right: 0; height: 30%; top: -30%; background: linear-gradient(180deg, transparent, rgba(0,240,255,.08)); animation: ghPanelScan 3.2s linear infinite; pointer-events: none; }
        @keyframes ghPanelScan { to { top: 100%; } }
        .gh-track-head { display: flex; justify-content: space-between; align-items: center; font-family: var(--mono); font-size: 10.5px; letter-spacing: .18em; text-transform: uppercase; color: var(--mg); margin-bottom: 10px; text-shadow: 0 0 8px rgba(255,62,205,.6); }
        .gh-track-head span { display: inline-flex; align-items: center; gap: 7px; }
        .gh-track-head em { font-style: normal; color: var(--muted); text-shadow: none; }
        .gh-track-name { font-size: 18px; font-weight: 800; line-height: 1.22; animation: ghType .6s steps(12) both; }
        @keyframes ghType { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
        .gh-track-meta { font-size: 13px; color: var(--muted); margin-top: 3px; }
        .gh-track-row { display: flex; justify-content: space-between; gap: 10px; margin-top: 12px; font-family: var(--mono); font-size: 10.5px; color: #9fd8ff; }
        .gh-track-when { color: var(--cy); }
        .gh-track-bar { height: 3px; margin-top: 12px; background: rgba(0,240,255,.12); overflow: hidden; }
        .gh-track-bar i { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, var(--mg), var(--cy)); box-shadow: 0 0 8px var(--cy); transform-origin: 0 50%; animation: ghBar 6.5s linear both; }
        @keyframes ghBar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .gh-track-note { margin-top: 10px; font-family: var(--mono); font-size: 10px; letter-spacing: .06em; color: #6c7aa6; text-transform: uppercase; }

        .gh-legend { position: absolute; z-index: 3; left: 50%; bottom: 34px; transform: translateX(-50%); display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 18px;
          font-family: var(--mono); font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); width: max-content; max-width: calc(100% - 40px); pointer-events: none; }
        .gh-legend i { display: inline-block; width: 8px; height: 8px; margin-right: 7px; box-shadow: 0 0 8px currentColor; }
        .gh-legend-note { color: #6c7aa6; }

        .gh-copy > * { animation: ghIn .9s cubic-bezier(.2,.7,.2,1) both; }
        .gh-copy > *:nth-child(2) { animation-delay: .08s; } .gh-copy > *:nth-child(3) { animation-delay: .16s; }
        .gh-copy > *:nth-child(4) { animation-delay: .24s; } .gh-copy > *:nth-child(5) { animation-delay: .32s; }
        @keyframes ghIn { from { opacity: 0; transform: translateY(16px); filter: blur(4px); } to { opacity: 1; transform: none; filter: none; } }

        @media (max-width: 1100px) {
          .gh-track { display: none; }
          .gh-globe-wrap { width: 80vw; right: -18%; opacity: .9; }
          .gh-stats { grid-template-columns: repeat(2, auto); }
        }
        @media (max-width: 760px) {
          .gh { display: flex; flex-direction: column; }
          .gh-content { order: 1; min-height: 0; padding: 96px 0 8px; align-items: flex-start; }
          .gh-globe-wrap { order: 2; position: relative; right: auto; bottom: auto; width: 150vw; height: 400px; margin: -10px 0 0 -25vw;
            -webkit-mask-image: linear-gradient(180deg, transparent, #000 18%); mask-image: linear-gradient(180deg, transparent, #000 18%); }
          .gh-legend { order: 3; position: relative; left: auto; bottom: auto; transform: none; margin: 0 auto 84px; }
          .gh-cta .gh-btn { flex: 1 1 100%; justify-content: center; }
          .gh-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 30px; }
          .gh-stat dt { font-size: 22px; }
          .gh-hud { inset: 70px 10px 12px; }
          .gh-hud .lab, .gh-hud .ruler { display: none; }
          .gh-legend { bottom: 18px; font-size: 10px; gap: 4px 12px; }
          .gh-legend-note { display: none; }
          .gh-sun { bottom: auto; top: 62%; }
        }
        @media (prefers-reduced-motion: reduce) {
          .gh *, .gh *::before, .gh *::after { animation: none !important; transition: none !important; }
        }
        ${STILL_CSS}
        .gh.sw-still *, .gh.sw-still *::before, .gh.sw-still *::after { animation: none !important; transition: none !important; }
        /* futuristic display type */
        .gh-h1 { font-family: "Orbitron", "DM Sans", system-ui, sans-serif; font-weight: 800; letter-spacing: 0; font-size: clamp(32px, 4.2vw, 62px); line-height: 1.06; }
        .gh-btn, .gh-track-head, .gh-chip b, .gh-track-name { font-family: "Orbitron", "DM Sans", system-ui, sans-serif; }
        .gh-track-name { font-size: 16px; letter-spacing: .01em; }
      `}</style>
    </div>
  )
}
