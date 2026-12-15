// ── askWaterData: give Ask Water real site data when a question needs it ────
//
// Ask Water used to refuse every site question ("open Wet Lab"). Now, when a
// question names a site, an area, or follows up on a site named earlier, we
// fetch that site's real Water Rangers observations and attach the same
// checked fact sheet Wet Lab uses. General questions get no data block and
// cost no Water Rangers calls.
//
// Also handles the way people actually type: misspelled or partial site names
// ("bellvue" → Bellevue Marina), "worst/best sites in <town>" (a per-site
// scorecard), and "show me" (real chart data the app draws under the answer).

const { findSitesByName, looseNameMatches, suggestSites, findRegion, sitesNear, wantsData, REFERS_BACK, norm } = require('./wrSiteFinder')
const { buildSiteBrief, focusParamsFor, pretty, siteScorecard, chartData } = require('./wrSiteBrief')

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])
const day = (s) => String(s || '').slice(0, 10)
const sourceOf = (loc, obsCount) => ({ id: loc.id, name: loc.name, permalink: loc.permalink || null, observations: obsCount ?? null, last: day(loc.last_observation_at) || null })
const wetLabLink = (loc) => `/ai-lab?site=${encodeURIComponent(loc.id)}`

// "worst / best / cleanest … sites", "rank", "compare the sites".
const RANK_RE = /\b(worst|best|cleanest|dirtiest|healthiest|unhealthiest|most polluted|least polluted|polluted|pollution|rank|ranking|top \d+|compare|comparison|which (sites?|places?|spots?|locations?))\b/i
// "show me", "chart", "graph", "trend over time" → the app draws a real chart.
const CHART_RE = /\b(chart|charts|graph|graphs|plot|plots|visuali[sz]e|draw|show me|show it|show us|show|trend|trends|over time|timeline|history)\b/i
// "what do you know about <town>", "how is the water in <town>".
const ABOUT_RE = /\b(know|about|tell|info|information|how is|how's|hows|status|doing|look like|water)\b/i

const loadObs = async (helpers, loc) => {
  try { const obs = await withTimeout(helpers.getSiteObservations(loc.id), 9000); return { loc, obs, ok: true } }
  catch { return { loc, obs: [], ok: false } }
}

// "the cleanest lake in Ontario": a province/country is not a site name
// ("Lake Ontario"), so it is dropped before matching names.
const BROAD_PLACE_RE = /\b(in|across|of|around|throughout|for)\s+(all\s+of\s+)?(ontario|canada|quebec|manitoba|saskatchewan|alberta|british columbia|bc|nova scotia|new brunswick|newfoundland|pei|prince edward island|the province|the country|canada'?s)\b/gi

// A site literally named after the town ("Toronto", "Sudbury, ON") is one
// site, not the town: "sites in Toronto" must use the area search.
const PLACE_FILLER = new Set('on ont ontario canada ca city of the qc bc'.split(' '))
function namedAfterRegion(loc, region) {
  const r = new Set(norm(region.name).split(' '))
  const words = norm(loc.name).split(' ').filter(w => w && !PLACE_FILLER.has(w))
  return words.length > 0 && words.every(w => r.has(w))
}

function findAny(text, locations) {
  text = String(text || '').replace(BROAD_PLACE_RE, ' ')
  const parts = String(text).split(/\s*(?:\band\b|\bvs\.?|\bversus\b|\bcompared? (?:to|with)\b|\bor\b|,|&)\s*/i).filter(p => p.trim().split(/\s+/).length >= 1 && p.trim())
  // "compare Bellevue Marina and Gros Cap": find each named site, not just the first.
  if (parts.length > 1 && /\b(compare|comparison|vs|versus|between|difference|better|worse|both|or|about|at|for|data|readings|info|sites?)\b/i.test(text)) {
    const whole = findAny1(text, locations)
    if (whole.matches.some(m => /\band\b|&|\bor\b|,/i.test(m.loc.name))) return whole // "Rice and Pigeon Lake"
    const seen = new Set(), matches = [], spelling = []
    let partsHit = 0
    for (const part of parts) {
      const one = findAny1(part, locations)
      if (one.matches.length) partsHit++
      for (const m of one.matches) if (!seen.has(m.loc.id)) { seen.add(m.loc.id); matches.push(m) }
      spelling.push(...one.spelling)
    }
    if (partsHit > 1) return { matches: matches.slice(0, 6), spelling }
  }
  return findAny1(text, locations)
}

function findAny1(text, locations) {
  const strict = findSitesByName(text, locations)
  const loose = looseNameMatches(text, locations)
  // "bellevue marina": the strict pass finds sites named just "Marina" and
  // ignores the rarer word the user typed. If the loose pass found sites by a
  // rarer word and none of them are in the strict list, the loose ones win.
  if (strict.length && loose.matches.length && !strict.some(m => loose.matches.some(l => l.loc === m.loc))) return loose
  if (strict.length) return { matches: strict, spelling: [] }
  return loose
}

/**
 * @returns {Promise<{ mode, context: string|null, sources: Array, label: string|null, sig: string, chart: object|null }>}
 *   mode: 'none' | 'site' | 'sites' | 'region' | 'rank' | 'not_found' | 'unavailable'
 */
async function buildAskContext({ question, history = [], helpers }) {
  const q = String(question || '')
  const none = { mode: 'none', context: null, sources: [], label: null, sig: 'none', chart: null }
  if (!helpers) return none

  const locations = await helpers.getLocationsForAI().catch(() => [])
  const dataish = wantsData(q)
  if (!locations.length) {
    return dataish
      ? { ...none, mode: 'unavailable', context: 'SITE DATA STATUS: the site list is still loading on the server, so site readings could not be looked up for this question. Say so briefly and suggest trying again in a minute or using Site Map / Wet Lab.', sig: 'unavailable' }
      : none
  }

  // 1) Sites named in this question (exact, partial or misspelled).
  let { matches, spelling } = findAny(q, locations)
  let followUp = false
  const userTurns = history.filter(m => m.role === 'user').map(m => m.content)
  // 2) Follow-up ("how many readings here?", "show me") → the site or area named earlier.
  let region = findRegion(q)
  if (region && matches.length && matches.every(m => namedAfterRegion(m.loc, region))) matches = []
  let regionFromEarlier = false
  if (!matches.length && !region && (dataish || REFERS_BACK.test(q) || q.trim().split(/\s+/).length <= 5)) {
    for (const prev of [...userTurns].reverse().slice(0, 4)) {
      const m = findAny(prev, locations)
      const r = findRegion(prev)
      if (m.matches.length && !(r && m.matches.every(x => namedAfterRegion(x.loc, r)))) { matches = m.matches; spelling = m.spelling; followUp = true; break }
      if (r) { region = r; regionFromEarlier = true; break }
    }
  }
  // Short replies ("Bellevue Marina", "pH") answer the previous turn, so the
  // previous question's topic (parameter, chart request) carries over.
  const shortReply = q.trim().split(/\s+/).length <= 5
  const topicText = q + ' ' + (followUp || regionFromEarlier ? userTurns.slice(-2).join(' ') : shortReply ? userTurns.slice(-1).join(' ') : '')
  const focus = focusParamsFor(topicText)
  // A chart is drawn when this message asks for one, or when the conversation
  // was already about a chart (the user asked for one, or the last answer
  // showed or offered one) and this is a short reply like "Bellevue Marina".
  const lastAnswer = [...history].reverse().find(m => m.role === 'assistant')?.content || ''
  const wantChart = CHART_RE.test(q) ||
    (shortReply && (CHART_RE.test(userTurns.slice(-1)[0] || '') || /\bchart\b/i.test(lastAnswer)))
  const wantRank = RANK_RE.test(topicText)

  // Area questions: "worst sites in Sault Ste. Marie", "conductivity around Elliot Lake".
  // Sites actually named for the water body ("… St. Marys River") beat a
  // radius search, except for worst/best questions, which need the scorecard.
  if (region && (dataish || ABOUT_RE.test(q) || regionFromEarlier) && (!matches.length || matches.every(m => m.partial && (!m.phrase || wantRank)))) {
    const near = sitesNear(region, locations, { params: focus })
    const withParam = focus.length ? near.filter(n => n.hasParam) : near
    const pool = withParam.length ? withParam : near
    if (!pool.length) {
      const nearest = sitesNear({ ...region, km: region.km * 4 }, locations).sort((a, b) => a.km - b.km).slice(0, 3)
      const list = nearest.map(n => `[${n.loc.name}](${wetLabLink(n.loc)}) (${n.km.toFixed(0)} km away, last sampled ${day(n.loc.last_observation_at) || 'unknown'})`).join('; ')
      return {
        ...none, mode: 'not_found', label: region.name, sig: 'region0:' + region.name,
        context: `SITE DATA STATUS: no Water Rangers sites were found within ${region.km} km of ${region.name}.${nearest.length ? ` The nearest sites are: ${list}. Offer these (with their links) and say they are not in the town itself.` : ''}`,
      }
    }

    if (wantRank) {
      // Scorecards for the most recently sampled sites in the area.
      const pick = pool.slice(0, 10)
      const loaded = await Promise.all(pick.map(({ loc }) => loadObs(helpers, loc)))
      const cards = loaded.map(e => ({ ...e, card: e.ok ? siteScorecard(e.loc, e.obs) : { text: `- ${e.loc.name}: observations could not be loaded right now.`, visits: 0, out: 0, checked: 0 } }))
      const header = `AREA COMPARISON: ${near.length} Water Rangers sites are within about ${region.km} km of ${region.name}. Scorecards below cover the ${pick.length} most recently sampled${focus.length && withParam.length ? ` that tested ${focus.slice(0, 3).map(pretty).join('/')}` : ''} (not every site in the area).
HOW TO ANSWER A "WORST/BEST" QUESTION: there is no official "worst site" score. Compare the sites using the guideline-check counts below (share of readings outside CCME aquatic-life ranges), then volunteer-reported algae and QA flags. The guideline checks cover ONLY pH, dissolved oxygen and chloride (CCME is Canada's guideline, used here as a reference); never say other parameters are "within guidelines". Show a small table (Site | visits | readings outside guideline | notes), name the few that stand out and why, and say plainly that sites with few visits can't be judged and that this compares community readings, not official health status. Mention that the full list is on Site Map.`
      return {
        mode: 'rank',
        context: header + '\n\nSITE SCORECARDS:\n' + cards.map(c => `${c.card.text} [Wet Lab: ${wetLabLink(c.loc)}]`).join('\n'),
        sources: cards.map(c => sourceOf(c.loc, c.ok ? c.obs.length : null)),
        label: region.name,
        sig: 'rank:' + region.name + ':' + cards.map(c => c.loc.id + '/' + c.obs.length).join(','),
        chart: wantChart ? chartData(cards.filter(c => c.ok), focus) : null,
      }
    }

    const pick = pool.slice(0, 5)
    const loaded = await Promise.all(pick.map(({ loc }) => loadObs(helpers, loc)))
    const briefs = loaded.map((e, i) => ({
      ...e, km: pick[i].km,
      text: e.ok ? buildSiteBrief(e.loc, e.obs, { question: topicText, compact: true }).text : `SITE: ${e.loc.name} — observations could not be loaded right now.`,
    }))
    // "mystery creek near Timmins": a named water body that no site is called.
    const NOT_NAMES = new Set('the a an my our this that which any what local nearby closest same other each every big small little'.split(' '))
    const missing = [...new Set([...` ${norm(q)} `.matchAll(/\b([a-z]{3,})\s+(creek|lake|river|pond|bay|brook|marsh|beach|stream)\b/g)]
      .map(m => m[1] + ' ' + m[2]))]
      .filter(p => !NOT_NAMES.has(p.split(' ')[0]) && !norm(region.name).includes(p.split(' ')[0]) && !locations.some(l => norm(l.name).includes(p)))
    const header = (missing.length ? `NAME NOT FOUND: no monitoring site is named "${missing.join('", "')}". Say that first. Do not describe that water body or give "typical" values for it; offer the real nearby sites below instead.\n` : '') +
      `AREA: ${near.length} Water Rangers sites are within about ${region.km} km of ${region.name}` +
      (focus.length ? `; ${withParam.length} of them have tested ${focus.slice(0, 3).map(pretty).join('/')}` : '') +
      `. Below: the ${briefs.length} most recently sampled${focus.length && withParam.length ? ' of those' : ''} (not every site in the area). Say this clearly when answering.`
    return {
      mode: 'region',
      context: header + '\n\n' + briefs.map(b => `${b.text}\n(${b.km.toFixed(0)} km from ${region.name} centre) [Wet Lab: ${wetLabLink(b.loc)}]`).join('\n\n---\n\n'),
      sources: briefs.map(b => sourceOf(b.loc, b.ok ? b.obs.length : null)),
      label: region.name,
      sig: 'region:' + region.name + ':' + briefs.map(b => b.loc.id + '/' + b.obs.length).join(','),
      chart: wantChart ? chartData(briefs.filter(b => b.ok), focus) : null,
    }
  }

  if (matches.length) {
    const many = matches.length > 1
    const loaded = await Promise.all(matches.map(({ loc }) => loadObs(helpers, loc)))
    const briefs = loaded.map(e => ({
      ...e,
      text: e.ok ? buildSiteBrief(e.loc, e.obs, { question: topicText, compact: many }).text : `SITE: ${e.loc.name} — observations could not be loaded right now (Water Rangers did not respond).`,
    }))
    const spellNote = spelling.length
      ? `NAME MATCH: no site name contains "${spelling[0].from}"; the closest site-name word is "${spelling[0].to}". Start with "I think you mean …" and name the site(s), then answer.\n`
      : (matches[0].partial ? 'NAME MATCH: the question names part of these sites\' names.\n' : '')
    const intro = many
      ? `${spellNote}MATCHING SITES: ${matches.length} sites match the name in the question. Summarise each briefly (a small table works well) or ask which one they mean.`
      : `${spellNote}MATCHED SITE${followUp ? ' (from earlier in the conversation)' : ''}:`
    return {
      mode: many ? 'sites' : 'site',
      context: intro + '\n\n' + briefs.map(b => `${b.text}\n[Wet Lab: ${wetLabLink(b.loc)}]`).join('\n\n---\n\n'),
      sources: briefs.map(b => sourceOf(b.loc, b.ok ? b.obs.length : null)),
      label: briefs.map(b => b.loc.name).join(' · '),
      sig: 'sites:' + briefs.map(b => b.loc.id + '/' + b.obs.length).join(','),
      chart: wantChart ? chartData(briefs.filter(b => b.ok), focus) : null,
    }
  }

  // Ranking without a place: ask where.
  if (wantRank && /\b(sites?|places?|spots?|locations?|lakes?|rivers?|creeks?|beach(es)?)\b/i.test(q)) {
    return {
      ...none, mode: 'not_found', sig: 'rank-noplace',
      context: `SITE DATA STATUS: the question asks to compare or rank sites but names no town or area, and there are ${locations.length.toLocaleString()} Water Rangers sites (mostly in Canada, also the UK, the US and elsewhere). Ask which town or area they mean (for example "near Sault Ste. Marie" or "around Elliot Lake"), and explain in one line that you'd then compare the most recently sampled sites there. Never guess readings.`,
    }
  }

  // A place-like word we couldn't match: offer the closest names.
  const suggestions = suggestSites(q, locations)
  if ((dataish && /\b(site|location|station|creek|river|lake|readings?|data|monitor|spike|sampled)\b/i.test(q)) || suggestions.length) {
    const did = suggestions.length
      ? ` Closest site names to the question's wording: ${suggestions.map(l => `"${l.name}"`).join('; ')}. If one of these is plausibly what they meant, ask "Did you mean …?" listing them; if the question clearly isn't about a site, ignore them.`
      : ''
    return {
      ...none, mode: 'not_found', sig: 'notfound:' + suggestions.map(l => l.id).join(','),
      context: `SITE DATA STATUS: no site or area from the ${locations.length.toLocaleString()} Water Rangers sites matched the question exactly.${did} Answer any general part, then ask for the site name as shown on Site Map, or a town/area (e.g. "East Davignon Creek" or "near Sault Ste. Marie"). Never guess readings.`,
    }
  }
  return none
}

module.exports = { buildAskContext, CHART_RE }
