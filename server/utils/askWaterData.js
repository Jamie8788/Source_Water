// ── askWaterData: give Ask Water real site data when a question needs it ────
//
// Ask Water used to refuse every site question ("open Wet Lab"). Now, when a
// question names a site, an area, or follows up on a site named earlier, we
// fetch that site's real Water Rangers observations and attach the same
// checked fact sheet Wet Lab uses. General questions get no data block and
// cost no Water Rangers calls.

const { findSitesByName, findRegion, sitesNear, wantsData, REFERS_BACK } = require('./wrSiteFinder')
const { buildSiteBrief, focusParamsFor, pretty } = require('./wrSiteBrief')

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])
const day = (s) => String(s || '').slice(0, 10)
const sourceOf = (loc, obsCount) => ({ id: loc.id, name: loc.name, permalink: loc.permalink || null, observations: obsCount ?? null, last: day(loc.last_observation_at) || null })

/**
 * @returns {Promise<{ mode, context: string|null, sources: Array, label: string|null, sig: string }>}
 *   mode: 'none' | 'site' | 'sites' | 'region' | 'not_found' | 'unavailable'
 */
async function buildAskContext({ question, history = [], helpers }) {
  const q = String(question || '')
  const none = { mode: 'none', context: null, sources: [], label: null, sig: 'none' }
  if (!helpers) return none

  const locations = await helpers.getLocationsForAI().catch(() => [])
  const dataish = wantsData(q)
  if (!locations.length) {
    return dataish
      ? { mode: 'unavailable', context: 'SITE DATA STATUS: the site list is still loading on the server, so site readings could not be looked up for this question. Say so briefly and suggest trying again in a minute or using Site Map / Wet Lab.', sources: [], label: null, sig: 'unavailable' }
      : none
  }

  // 1) Sites named in this question.
  let matches = findSitesByName(q, locations)
  let followUp = false
  // 2) Follow-up ("how many readings here?") → the site named earlier.
  if (!matches.length && (dataish || REFERS_BACK.test(q))) {
    const earlier = history.filter(m => m.role === 'user').map(m => m.content).reverse().slice(0, 4)
    for (const prev of earlier) {
      const m = findSitesByName(prev, locations)
      if (m.length) { matches = m; followUp = true; break }
    }
  }
  const region = findRegion(q)
  const focus = focusParamsFor(q + ' ' + (followUp ? history.filter(m => m.role === 'user').slice(-2).map(m => m.content).join(' ') : ''))

  // Region questions ("any conductivity spike around Sault Ste. Marie?").
  if (region && dataish && (!matches.length || matches.every(m => m.partial))) {
    const near = sitesNear(region, locations, { params: focus })
    const withParam = focus.length ? near.filter(n => n.hasParam) : near
    const pick = (withParam.length ? withParam : near).slice(0, 5)
    if (!pick.length) {
      return { mode: 'not_found', context: `SITE DATA STATUS: no Water Rangers sites were found within ${region.km} km of ${region.name}.`, sources: [], label: region.name, sig: 'region0:' + region.name }
    }
    const briefs = await Promise.all(pick.map(async ({ loc, km }) => {
      try {
        const obs = await withTimeout(helpers.getSiteObservations(loc.id), 9000)
        const b = buildSiteBrief(loc, obs, { question: q, compact: true })
        return { loc, km, obs: obs.length, text: b.text }
      } catch { return { loc, km, obs: null, text: `SITE: ${loc.name} — observations could not be loaded right now.` } }
    }))
    const header = `AREA: ${near.length} Water Rangers sites are within about ${region.km} km of ${region.name}` +
      (focus.length ? `; ${withParam.length} of them have tested ${focus.slice(0, 3).map(pretty).join('/')}` : '') +
      `. Below: the ${briefs.length} most recently sampled${focus.length && withParam.length ? ' of those' : ''} (not every site in the area). Say this clearly when answering.`
    return {
      mode: 'region',
      context: header + '\n\n' + briefs.map(b => `${b.text}\n(${b.km.toFixed(0)} km from ${region.name} centre)`).join('\n\n---\n\n'),
      sources: briefs.map(b => sourceOf(b.loc, b.obs)),
      label: region.name,
      sig: 'region:' + region.name + ':' + briefs.map(b => b.loc.id + '/' + b.obs).join(','),
    }
  }

  if (matches.length) {
    const many = matches.length > 1
    const briefs = await Promise.all(matches.map(async ({ loc }) => {
      try {
        const obs = await withTimeout(helpers.getSiteObservations(loc.id), 9000)
        const b = buildSiteBrief(loc, obs, { question: q, compact: many })
        return { loc, obs: obs.length, text: b.text }
      } catch { return { loc, obs: null, text: `SITE: ${loc.name} — observations could not be loaded right now (Water Rangers did not respond).` } }
    }))
    const intro = many
      ? `MATCHING SITES: ${matches.length} sites match the name in the question${matches[0].partial ? ' (partial name match)' : ''}. Summarise each briefly or ask which one they mean.`
      : `MATCHED SITE${followUp ? ' (from earlier in the conversation)' : ''}:`
    return {
      mode: many ? 'sites' : 'site',
      context: intro + '\n\n' + briefs.map(b => b.text).join('\n\n---\n\n'),
      sources: briefs.map(b => sourceOf(b.loc, b.obs)),
      label: briefs.map(b => b.loc.name).join(' · '),
      sig: 'sites:' + briefs.map(b => b.loc.id + '/' + b.obs).join(','),
    }
  }

  // Asked about readings but no site/area could be identified.
  if (dataish && /\b(site|location|station|creek|river|lake|readings?|data|monitor|spike|sampled)\b/i.test(q)) {
    return {
      mode: 'not_found',
      context: `SITE DATA STATUS: the question seems to ask about monitoring data, but no site name or area from the ${locations.length.toLocaleString()} Water Rangers sites was recognised in it. Answer any general part, then ask for the exact site name (as shown on Site Map) or a town/area, e.g. "East Davignon Creek" or "near Sault Ste. Marie". Never guess readings.`,
      sources: [], label: null, sig: 'notfound',
    }
  }
  return none
}

module.exports = { buildAskContext }
