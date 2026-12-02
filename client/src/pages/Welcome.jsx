/**
 * Welcome — public landing page (v5, "real data as the hero").
 *
 * Replaces the illustrated canvas scenes (v4). Everything numeric on this page
 * comes live from /api/wr/landing, which is built from the once-a-day copy of
 * the Water Rangers site list (no extra Water Rangers API calls):
 *   - the globe shows every real monitoring site at its real coordinates,
 *   - the counts and the "sampled recently" list are computed from that data,
 *   - if the data can't load, numbers are hidden — never replaced with guesses.
 * The pH scale in the feature grid uses the same CCME aquatic-life bands the
 * platform itself uses (utils/waterParams).
 *
 * Route: "/" for signed-out visitors. Sign-in lives at /login.
 */
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, Droplets, Map as MapIcon, Sparkles, Activity, Bell, Users,
  Database, FlaskConical, ShieldCheck, Waves, ExternalLink,
} from 'lucide-react'
import api from '../utils/api'
import SiteGlobe, { BUCKETS } from '../components/landing/SiteGlobe'
import { PARAM_META, TONE_COLOR } from '../utils/waterParams'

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

// Small flat map of the same real points, fitted to where the sites are.
function MiniScatter({ points }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    if (!c || !points?.length) return
    const draw = () => {
      const r = c.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr)
      const g = c.getContext('2d')
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, r.width, r.height)
      // Fit to the 2nd–98th percentile so a few far-flung sites don't shrink the rest.
      const lats = points.map(p => p[0]).sort((a, b) => a - b)
      const lngs = points.map(p => p[1]).sort((a, b) => a - b)
      const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(f * arr.length)))]
      const la0 = q(lats, 0.02), la1 = q(lats, 0.98), lo0 = q(lngs, 0.02), lo1 = q(lngs, 0.98)
      // Equirectangular with longitude scaled by cos(mid-latitude), so shapes
      // keep their real proportions instead of being stretched into a strip.
      const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180)
      const pad = 14
      const wDeg = Math.max(0.1, (lo1 - lo0) * kx), hDeg = Math.max(0.1, la1 - la0)
      const s = Math.min((r.width - pad * 2) / wDeg, (r.height - pad * 2) / hDeg)
      const ox = (r.width - wDeg * s) / 2, oy = (r.height - hDeg * s) / 2
      for (let pass = 2; pass >= 0; pass--) {
        const [cr, cg, cb] = BUCKETS[pass].color
        g.fillStyle = `rgba(${cr},${cg},${cb},${pass === 0 ? 0.9 : pass === 1 ? 0.6 : 0.4})`
        const d = pass === 0 ? 2 : 1.6
        for (const p of points) {
          if (p[2] !== pass) continue
          const x = ox + (p[1] - lo0) * kx * s, y = oy + (la1 - p[0]) * s
          if (x < 0 || y < 0 || x > r.width || y > r.height) continue
          g.fillRect(x - d / 2, y - d / 2, d, d)
        }
      }
    }
    draw()
    const ro = new ResizeObserver(draw); ro.observe(c)
    return () => ro.disconnect()
  }, [points])
  return <canvas ref={ref} className="lp-mini" aria-hidden="true" />
}

export default function Welcome() {
  const navigate = useNavigate()
  const rootRef = useRef(null)
  const [data, setData] = useState(null)      // /api/wr/landing payload
  const [state, setState] = useState('loading') // loading | ready | unavailable
  const [scrolled, setScrolled] = useState(false)

  const goSignIn = useCallback(() => navigate('/login'), [navigate])
  const scrollToId = useCallback((id) => {
    rootRef.current?.querySelector(`#${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  // Live data. One retry if the server is still warming up its copy.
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

  // Reveal-on-scroll + glass nav
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } })
    }, { root, threshold: 0.15 })
    root.querySelectorAll('.lp-reveal').forEach(el => io.observe(el))
    const onScroll = () => setScrolled(root.scrollTop > 24)
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => { io.disconnect(); root.removeEventListener('scroll', onScroll) }
  }, [])

  const stats = useMemo(() => {
    if (!data) return []
    return [
      { n: data.sites, l: 'monitoring sites' },
      { n: data.water_bodies, l: 'water bodies' },
      { n: data.datasets, l: 'community datasets' },
      { n: data.sampled_30d, l: 'sampled in the last 30 days' },
    ].filter(s => Number.isFinite(s.n) && s.n > 0)
  }, [data])

  const phRanges = PARAM_META?.ph?.ranges || []

  return (
    <div className="lp" ref={rootRef}>
      {/* ── Nav ─────────────────────────────────────────────── */}
      <header className={`lp-nav${scrolled ? ' glass' : ''}`}>
        <div className="lp-wrap lp-nav-in">
          <button className="lp-brand" onClick={() => rootRef.current?.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="SOURCE Water — back to top">
            <span className="lp-logo"><Droplets size={17} /></span>
            SOURCE <em>Water</em>
          </button>
          <nav className="lp-links" aria-label="Page sections">
            <button onClick={() => scrollToId('platform')}>Platform</button>
            <button onClick={() => scrollToId('principles')}>Our data</button>
            <button onClick={() => scrollToId('community')}>Community</button>
          </nav>
          <div className="lp-nav-cta">
            <button className="lp-btn lp-btn-quiet" onClick={goSignIn}>Sign in</button>
            <button className="lp-btn lp-btn-primary lp-btn-sm" onClick={goSignIn}>Open the platform</button>
          </div>
        </div>
      </header>

      {/* ── Hero ────────────────────────────────────────────── */}
      <section className="lp-hero">
        <div className="lp-wrap lp-hero-grid">
          <div className="lp-hero-copy">
            <div className="lp-chip">
              <span className="lp-live" /> Updated daily from Water Rangers open data
            </div>
            <h1 className="lp-h1">
              Where water<br />meets <span className="lp-serif">community.</span>
            </h1>
            <p className="lp-lead">
              {fmt(data?.sites)
                ? <>Water-quality data from <strong>{fmt(data.sites)}</strong> community monitoring sites, </>
                : <>Water-quality data from community monitoring sites, </>}
              explained in plain language, checked against science, and shared openly.
            </p>
            <div className="lp-cta-row">
              <button className="lp-btn lp-btn-primary" onClick={goSignIn}>
                Open the platform <ArrowRight size={17} />
              </button>
              <button className="lp-btn lp-btn-ghost" onClick={() => scrollToId('platform')}>
                See what's inside
              </button>
            </div>
            <dl className="lp-stats" aria-live="polite">
              {state === 'loading' && [0, 1, 2].map(i => (
                <div key={i} className="lp-stat"><dt className="lp-skel" /><dd className="lp-skel lp-skel-sm" /></div>
              ))}
              {stats.map(s => (
                <div key={s.l} className="lp-stat">
                  <dt>{fmt(s.n)}</dt>
                  <dd>{s.l}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lp-hero-globe">
            <div className="lp-globe-glow" aria-hidden="true" />
            {data?.points?.length
              ? <SiteGlobe points={data.points} className="lp-globe" zoomed
                  ariaLabel={`Globe showing ${fmt(data.sites)} real Water Rangers monitoring sites`} />
              : <div className="lp-globe lp-globe-empty">
                  {state === 'unavailable' ? 'The live site map is unavailable right now.' : 'Loading live sites…'}
                </div>}
            {data?.points?.length > 0 && (
              <div className="lp-legend">
                {BUCKETS.map(b => (
                  <span key={b.key}><i style={{ background: `rgb(${b.color.join(',')})` }} />{b.label}</span>
                ))}
                <span className="lp-legend-note">Every point is a real site · drag to explore</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Sampled recently (real) ─────────────────────────── */}
      {data?.recent?.length > 0 && (
        <section className="lp-recent lp-reveal" aria-label="Recently sampled sites">
          <div className="lp-wrap">
            <div className="lp-recent-head"><Waves size={15} /> Latest sampling visits</div>
            <div className="lp-recent-row">
              {data.recent.map((r, i) => (
                <div key={i} className="lp-recent-card">
                  <div className="lp-recent-name">{r.name}</div>
                  <div className="lp-recent-meta">
                    {[r.water_body, r.country].filter(Boolean).join(' · ') || 'Water Rangers site'}
                  </div>
                  {timeAgo(r.last_observation_at) && <div className="lp-recent-when">Sampled {timeAgo(r.last_observation_at)}</div>}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Platform ────────────────────────────────────────── */}
      <section id="platform" className="lp-section">
        <div className="lp-wrap">
          <div className="lp-head lp-reveal">
            <div className="lp-kicker">The platform</div>
            <h2 className="lp-h2">From a field reading to real understanding.</h2>
            <p className="lp-p">Volunteers collect the readings. SOURCE Water turns them into something everyone can read, question and act on.</p>
          </div>

          <div className="lp-bento">
            <article className="lp-card lp-span2 lp-reveal">
              <div className="lp-card-top">
                <span className="lp-ico"><MapIcon size={17} /></span>
                <h3>Every monitoring site, on one map</h3>
              </div>
              <p>
                {fmt(data?.sites)
                  ? <>Explore {fmt(data.sites)} sites{fmt(data?.water_bodies) ? <> across {fmt(data.water_bodies)} water bodies</> : null}. Open any site to see every reading ever taken there.</>
                  : <>Explore every community monitoring site and open any one to see every reading ever taken there.</>}
              </p>
              {data?.points?.length > 0 && <MiniScatter points={data.points} />}
            </article>

            <article className="lp-card lp-reveal">
              <div className="lp-card-top">
                <span className="lp-ico"><FlaskConical size={17} /></span>
                <h3>Readings, explained</h3>
              </div>
              <p>Each value is placed on a colour scale built from CCME aquatic-life guidelines, with what it means for fish, insects and plants.</p>
              {phRanges.length > 0 && (
                <div className="lp-ph" aria-label="pH scale used on the platform">
                  <div className="lp-ph-bar">
                    {phRanges.map((r, i) => (
                      <span key={i} style={{ flex: Math.max(0.6, r.max - r.min), background: TONE_COLOR[r.tone] }} title={`${r.min}–${r.max}: ${r.label}`} />
                    ))}
                  </div>
                  <div className="lp-ph-scale"><span>pH 0</span><span>7</span><span>14</span></div>
                  <ul className="lp-ph-legend">
                    {phRanges.map((r, i) => (
                      <li key={i}>
                        <i style={{ background: TONE_COLOR[r.tone] }} />
                        <span>{r.label}</span>
                        <em>{r.min}–{r.max}</em>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>

            <article className="lp-card lp-reveal">
              <div className="lp-card-top">
                <span className="lp-ico"><Sparkles size={17} /></span>
                <h3>AI grounded in the real numbers</h3>
              </div>
              <p>Ask about any site or dataset. Answers are built from that site's actual readings, and it flags values that don't look physically possible.</p>
              <ul className="lp-ai-steps">
                <li>What this is</li><li>What's happening here</li><li>What to watch next</li>
              </ul>
            </article>

            <article className="lp-card lp-reveal">
              <div className="lp-card-top">
                <span className="lp-ico"><Activity size={17} /></span>
                <h3>Patterns in any dataset</h3>
              </div>
              <p>Trends over time, record readings, seasonal swings, and which parameters move together, all calculated from the data itself.</p>
            </article>

            <article className="lp-card lp-reveal">
              <div className="lp-card-top">
                <span className="lp-ico"><Bell size={17} /></span>
                <h3>Alerts that watch for you</h3>
              </div>
              <p>Follow the sites you care about and get notified when a reading moves outside its usual range.</p>
            </article>

            <article className="lp-card lp-wide lp-reveal">
              <div className="lp-card-top">
                <span className="lp-ico"><Users size={17} /></span>
                <h3>A community around the water</h3>
              </div>
              <p>Share observations, pin stories to the map, message other water protectors, and learn through quizzes and games.</p>
            </article>
          </div>
        </div>
      </section>

      {/* ── Principles ─────────────────────────────────────── */}
      <section id="principles" className="lp-section lp-principles">
        <div className="lp-wrap">
          <div className="lp-head lp-reveal">
            <div className="lp-kicker">Our data</div>
            <h2 className="lp-h2">Every number is real.</h2>
            <p className="lp-p">No placeholder readings, no invented thresholds. When we don't have a number, we say so.</p>
          </div>
          <div className="lp-grid4">
            {[
              { i: Database, t: 'Open community data', d: 'Readings come from Water Rangers’ open data, collected by trained volunteers and refreshed daily.' },
              { i: ShieldCheck, t: 'Science-based guidance', d: 'Colour scales follow CCME aquatic-life guidelines and Water Rangers’ published ranges, never made-up limits.' },
              { i: Sparkles, t: 'Honest AI', d: 'Explanations use each site’s actual numbers and say plainly when there isn’t enough data to draw a conclusion.' },
              { i: Waves, t: 'Surface water & ecology', d: 'Built for lakes, rivers and the life in them. It is not a drinking-water safety service.' },
            ].map(({ i: Icon, t, d }) => (
              <div key={t} className="lp-principle lp-reveal">
                <span className="lp-ico"><Icon size={17} /></span>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Community / place ──────────────────────────────── */}
      <section id="community" className="lp-section">
        <div className="lp-wrap lp-place lp-reveal">
          <div className="lp-kicker">Built at Baawaating</div>
          <blockquote className="lp-quote">
            Data belongs to the people who live beside the water.
          </blockquote>
          <p className="lp-p lp-place-p">
            In Anishinaabe teaching, North America is <strong>Turtle Island</strong>, the land
            carried on a turtle's back, with water flowing from it to every community below.
            SOURCE Water is built in that spirit at Baawaating (Sault Ste. Marie) by the
            NORDIK Institute: science and stewardship, together.
          </p>
        </div>
      </section>

      {/* ── Final CTA ─────────────────────────────────────── */}
      <section className="lp-final lp-reveal">
        <div className="lp-wrap lp-final-in">
          <h2 className="lp-h2">The water is waiting.</h2>
          <p className="lp-p">Join researchers, students, elders and neighbours already protecting the water, one reading at a time.</p>
          <button className="lp-btn lp-btn-primary lp-btn-lg" onClick={goSignIn}>
            Create your free account <ArrowRight size={18} />
          </button>
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <div className="lp-foot-brand"><span className="lp-logo"><Droplets size={15} /></span> SOURCE Water · NORDIK Institute</div>
          <div className="lp-foot-links">
            <a href="https://data.waterrangers.com" target="_blank" rel="noreferrer">Water Rangers open data <ExternalLink size={11} /></a>
            <a href="mailto:water@nordikinstitute.com">water@nordikinstitute.com</a>
          </div>
          <div className="lp-foot-note">Surface-water and aquatic-life information only, not drinking-water advice.</div>
        </div>
      </footer>

      <style>{`
        .lp {
          --bg: #050b14; --ink: #e8f1fa; --muted: #8fa5bb; --line: rgba(148,197,232,0.13);
          --card: rgba(255,255,255,0.028); --teal: #5eead4; --sky: #38bdf8;
          height: 100vh; height: 100dvh; overflow-y: auto; overflow-x: hidden;
          background:
            radial-gradient(1100px 620px at 78% 8%, rgba(56,189,248,0.10), transparent 60%),
            radial-gradient(900px 600px at 8% 30%, rgba(94,234,212,0.06), transparent 60%),
            var(--bg);
          color: var(--ink); font-family: "DM Sans", system-ui, sans-serif;
          -webkit-font-smoothing: antialiased; scroll-behavior: smooth;
        }
        .lp *, .lp *::before, .lp *::after { box-sizing: border-box; }
        .lp-wrap { width: min(1200px, 100% - 40px); margin: 0 auto; }

        /* Nav */
        .lp-nav { position: sticky; top: 0; z-index: 50; transition: background .3s, border-color .3s; border-bottom: 1px solid transparent; }
        .lp-nav.glass { background: rgba(5,11,20,0.72); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); border-bottom-color: var(--line); }
        .lp-nav-in { display: flex; align-items: center; gap: 24px; height: 68px; }
        .lp-brand { all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 16.5px; letter-spacing: .01em; }
        .lp-brand em { font-style: normal; color: var(--teal); }
        .lp-logo { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 9px;
          background: linear-gradient(135deg, rgba(94,234,212,.22), rgba(56,189,248,.22)); border: 1px solid rgba(94,234,212,.35); color: var(--teal); }
        .lp-links { display: flex; gap: 4px; margin-left: 12px; }
        .lp-links button { all: unset; cursor: pointer; padding: 8px 12px; border-radius: 8px; font-size: 14px; color: var(--muted); font-weight: 600; }
        .lp-links button:hover { color: var(--ink); background: rgba(255,255,255,0.04); }
        .lp-nav-cta { margin-left: auto; display: flex; gap: 8px; align-items: center; }

        /* Buttons */
        .lp-btn { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; font-weight: 700; border-radius: 12px;
          transition: transform .15s ease, box-shadow .2s ease, background .2s ease; }
        .lp-btn:focus-visible, .lp-links button:focus-visible, .lp-brand:focus-visible { outline: 2px solid var(--sky); outline-offset: 3px; }
        .lp-btn-primary { padding: 14px 22px; font-size: 15px; color: #03141b; background: linear-gradient(135deg, var(--teal), var(--sky));
          box-shadow: 0 8px 30px rgba(56,189,248,.28), inset 0 1px 0 rgba(255,255,255,.4); }
        .lp-btn-primary:hover { transform: translateY(-1px); box-shadow: 0 12px 38px rgba(56,189,248,.38), inset 0 1px 0 rgba(255,255,255,.4); }
        .lp-btn-ghost { padding: 14px 20px; font-size: 15px; color: var(--ink); border: 1px solid var(--line); background: rgba(255,255,255,0.03); }
        .lp-btn-ghost:hover { background: rgba(255,255,255,0.07); }
        .lp-btn-quiet { padding: 9px 14px; font-size: 14px; color: var(--ink); }
        .lp-btn-quiet:hover { background: rgba(255,255,255,0.05); }
        .lp-btn-sm { padding: 9px 16px; font-size: 14px; border-radius: 10px; }
        .lp-btn-lg { padding: 17px 28px; font-size: 16.5px; }

        /* Hero */
        .lp-hero { padding: 40px 0 30px; }
        .lp-hero-grid { display: grid; grid-template-columns: minmax(0, 1.02fr) minmax(0, 1fr); gap: 40px; align-items: center; min-height: calc(100dvh - 170px); }
        .lp-chip { display: inline-flex; align-items: center; gap: 9px; padding: 7px 13px; border-radius: 999px; font-size: 12.5px; font-weight: 600;
          color: #bfe9f5; background: rgba(56,189,248,0.08); border: 1px solid rgba(56,189,248,0.22); margin-bottom: 26px; }
        .lp-live { width: 7px; height: 7px; border-radius: 50%; background: var(--teal); box-shadow: 0 0 0 0 rgba(94,234,212,.6); animation: lpPulse 2.4s infinite; }
        @keyframes lpPulse { 0% { box-shadow: 0 0 0 0 rgba(94,234,212,.55); } 70% { box-shadow: 0 0 0 9px rgba(94,234,212,0); } 100% { box-shadow: 0 0 0 0 rgba(94,234,212,0); } }
        .lp-h1 { margin: 0 0 22px; font-size: clamp(42px, 5.4vw, 76px); line-height: 1.02; letter-spacing: -0.035em; font-weight: 750; }
        .lp-serif { font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; font-style: italic; font-weight: 500; letter-spacing: -0.02em;
          background: linear-gradient(120deg, var(--teal), var(--sky)); -webkit-background-clip: text; background-clip: text; color: transparent; padding-right: .06em; }
        .lp-lead { margin: 0 0 30px; font-size: clamp(16px, 1.45vw, 19px); line-height: 1.6; color: #b4c6d8; max-width: 540px; }
        .lp-lead strong { color: var(--ink); }
        .lp-cta-row { display: flex; gap: 12px; flex-wrap: wrap; }
        .lp-stats { display: grid; grid-template-columns: repeat(4, auto); justify-content: start; gap: 30px; margin: 42px 0 0; padding-top: 26px; border-top: 1px solid var(--line); }
        .lp-stat { margin: 0; }
        .lp-stat dt { font-size: 30px; font-weight: 750; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
        .lp-stat dd { margin: 4px 0 0; font-size: 13px; color: var(--muted); max-width: 170px; line-height: 1.35; }
        .lp-skel { display: block; height: 28px; width: 90px; border-radius: 6px; background: linear-gradient(90deg, rgba(255,255,255,.04), rgba(255,255,255,.09), rgba(255,255,255,.04)); background-size: 200% 100%; animation: lpShimmer 1.4s infinite; }
        .lp-skel-sm { height: 12px; width: 120px; margin-top: 8px; }
        @keyframes lpShimmer { to { background-position: -200% 0; } }

        .lp-hero-globe { position: relative; display: flex; flex-direction: column; align-items: center; }
        .lp-globe { width: 100%; max-width: 620px; aspect-ratio: 1 / 1; }
        .lp-globe-empty { display: flex; align-items: center; justify-content: center; color: var(--muted); font-size: 14px;
          border-radius: 50%; border: 1px dashed var(--line); max-width: 480px; }
        .lp-globe-glow { position: absolute; inset: 8% 8% 18%; border-radius: 50%; background: radial-gradient(circle, rgba(56,189,248,.16), transparent 65%); filter: blur(20px); pointer-events: none; }
        .lp-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 16px; margin-top: 6px; font-size: 12px; color: var(--muted); }
        .lp-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; box-shadow: 0 0 8px currentColor; }
        .lp-legend-note { width: 100%; text-align: center; color: #6f879e; }
        .sg-tip { position: absolute; transform: translate(-50%, calc(-100% - 14px)); pointer-events: none; white-space: nowrap; z-index: 5;
          background: rgba(6,16,28,.92); border: 1px solid rgba(94,234,212,.35); border-radius: 10px; padding: 8px 11px; box-shadow: 0 10px 30px rgba(0,0,0,.4); }
        .sg-tip-name { font-size: 13px; font-weight: 700; color: var(--ink); }
        .sg-tip-meta { display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 11.5px; color: var(--muted); }
        .sg-tip-dot { width: 7px; height: 7px; border-radius: 50%; }

        /* Recent */
        .lp-recent { padding: 10px 0 30px; }
        .lp-recent-head { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-bottom: 14px; }
        .lp-recent-row { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(230px, 1fr); gap: 12px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: thin; }
        .lp-recent-card { padding: 14px 16px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); }
        .lp-recent-name { font-weight: 700; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lp-recent-meta { font-size: 12.5px; color: var(--muted); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .lp-recent-when { font-size: 12px; color: var(--teal); margin-top: 8px; font-weight: 600; }

        /* Sections */
        .lp-section { padding: 110px 0; }
        .lp-head { max-width: 720px; margin-bottom: 44px; }
        .lp-kicker { font-size: 12.5px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--teal); margin-bottom: 14px; }
        .lp-h2 { margin: 0 0 16px; font-size: clamp(32px, 4vw, 52px); line-height: 1.05; letter-spacing: -0.03em; font-weight: 750; text-wrap: balance; }
        .lp-p { margin: 0; font-size: 17px; line-height: 1.65; color: #a9bdd1; }
        .lp-p strong { color: var(--ink); }

        .lp-bento { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        .lp-card { position: relative; padding: 24px; border-radius: 20px; background: var(--card); border: 1px solid var(--line); overflow: hidden;
          transition: border-color .25s, transform .25s; }
        .lp-card:hover { border-color: rgba(94,234,212,.32); transform: translateY(-2px); }
        .lp-card::before { content: ""; position: absolute; inset: 0; background: radial-gradient(500px 200px at 0% 0%, rgba(94,234,212,.06), transparent 60%); pointer-events: none; }
        .lp-span2 { grid-column: span 2; display: flex; flex-direction: column; }
        .lp-wide { grid-column: 1 / -1; }
        .lp-card-top { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
        .lp-card h3, .lp-principle h3 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
        .lp-card p, .lp-principle p { margin: 0; font-size: 14.5px; line-height: 1.6; color: #a3b7cb; }
        .lp-ico { flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 11px;
          color: var(--teal); background: rgba(94,234,212,.08); border: 1px solid rgba(94,234,212,.2); }
        .lp-mini { display: block; width: 100%; height: 240px; min-height: 0; margin-top: auto; padding-top: 0; border-radius: 14px; background: rgba(2,8,16,.5); border: 1px solid var(--line); }
        .lp-span2 p { margin-bottom: 20px; }
        .lp-ph-legend { list-style: none; margin: 16px 0 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
        .lp-ph-legend li { display: flex; align-items: center; gap: 9px; font-size: 13px; color: #c3d4e4; }
        .lp-ph-legend i { width: 9px; height: 9px; border-radius: 3px; flex-shrink: 0; }
        .lp-ph-legend em { margin-left: auto; font-style: normal; font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12px; }
        .lp-ph { margin-top: 18px; }
        .lp-ph-bar { display: flex; height: 12px; border-radius: 999px; overflow: hidden; gap: 2px; }
        .lp-ph-bar span { opacity: .9; }
        .lp-ph-scale { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 6px; font-variant-numeric: tabular-nums; }
        .lp-ai-steps { list-style: none; margin: 16px 0 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
        .lp-ai-steps li { font-size: 12.5px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: #cfe9f5;
          padding: 8px 12px; border-radius: 9px; background: rgba(56,189,248,.06); border-left: 3px solid var(--sky); }
        .lp-ai-steps li:nth-child(1) { border-left-color: #0ea5e9; } .lp-ai-steps li:nth-child(2) { border-left-color: #8b5cf6; } .lp-ai-steps li:nth-child(3) { border-left-color: #10b981; }

        .lp-principles { background: linear-gradient(180deg, transparent, rgba(56,189,248,.035), transparent); }
        .lp-grid4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
        .lp-principle { padding: 24px; border-radius: 18px; border: 1px solid var(--line); background: var(--card); display: flex; flex-direction: column; gap: 12px; }

        .lp-place { max-width: 860px; text-align: center; }
        .lp-quote { margin: 0 0 26px; font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; font-style: italic;
          font-size: clamp(30px, 4.2vw, 54px); line-height: 1.12; letter-spacing: -0.02em; color: var(--ink); text-wrap: balance; }
        .lp-place-p { max-width: 680px; margin: 0 auto; }

        .lp-final { padding: 40px 0 110px; }
        .lp-final-in { text-align: center; padding: 64px 24px; border-radius: 28px; border: 1px solid rgba(94,234,212,.22);
          background: radial-gradient(700px 300px at 50% 0%, rgba(94,234,212,.12), transparent 70%), rgba(255,255,255,.02); }
        .lp-final-in .lp-p { max-width: 560px; margin: 0 auto 30px; }

        .lp-foot { border-top: 1px solid var(--line); padding: 30px 0 40px; }
        .lp-foot-in { display: flex; flex-wrap: wrap; gap: 14px 28px; align-items: center; font-size: 13.5px; color: var(--muted); }
        .lp-foot-brand { display: flex; align-items: center; gap: 9px; font-weight: 700; color: var(--ink); }
        .lp-foot-links { display: flex; gap: 20px; flex-wrap: wrap; }
        .lp-foot a { color: var(--muted); text-decoration: none; display: inline-flex; align-items: center; gap: 4px; }
        .lp-foot a:hover { color: var(--ink); }
        .lp-foot-note { width: 100%; font-size: 12px; color: #61788e; }

        /* Reveal */
        .lp-reveal { opacity: 0; transform: translateY(18px); transition: opacity .8s cubic-bezier(.2,.7,.2,1), transform .8s cubic-bezier(.2,.7,.2,1); }
        .lp-reveal.in { opacity: 1; transform: none; }
        .lp-hero-copy > * { animation: lpIn .9s cubic-bezier(.2,.7,.2,1) both; }
        .lp-hero-copy > *:nth-child(2) { animation-delay: .08s; } .lp-hero-copy > *:nth-child(3) { animation-delay: .16s; }
        .lp-hero-copy > *:nth-child(4) { animation-delay: .24s; } .lp-hero-copy > *:nth-child(5) { animation-delay: .32s; }
        .lp-hero-globe { animation: lpFade 1.4s ease .2s both; }
        @keyframes lpIn { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
        @keyframes lpFade { from { opacity: 0; transform: scale(.97); } to { opacity: 1; transform: none; } }

        /* Responsive */
        @media (max-width: 1020px) {
          .lp-hero-grid { grid-template-columns: 1fr; min-height: 0; gap: 20px; }
          .lp-hero-copy { text-align: left; }
          .lp-globe { max-width: 520px; }
          .lp-bento { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .lp-grid4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 680px) {
          .lp-links { display: none; }
          .lp-nav-cta .lp-btn-primary { display: none; }
          .lp-btn-quiet { border: 1px solid var(--line); border-radius: 10px; }
          .lp-hero { padding-top: 24px; }
          .lp-cta-row .lp-btn { flex: 1 1 100%; justify-content: center; }
          .lp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
          .lp-stat dt { font-size: 25px; }
          .lp-bento, .lp-grid4 { grid-template-columns: 1fr; }
          .lp-span2 { grid-column: auto; grid-row: auto; }
          .lp-mini { min-height: 200px; }
          .lp-section { padding: 76px 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .lp *, .lp *::before, .lp *::after { animation: none !important; transition: none !important; }
          .lp-reveal { opacity: 1; transform: none; }
        }
      `}</style>
    </div>
  )
}
