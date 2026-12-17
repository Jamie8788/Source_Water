const router = require('express').Router()
const db = require('../db/connection')
const { requireAuth } = require('../middleware/auth')
const { logAiPrompt } = require('../utils/aiLog')
const llm = require('../utils/llm')
const guard = require('../utils/aiGuard')
const { buildAskContext } = require('../utils/askWaterData')
const crypto = require('crypto')

// Pull the latest user message out of a chat messages[] array for logging.
const lastUserMsg = (messages) => {
  if (!Array.isArray(messages)) return ''
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i]?.role !== 'assistant' && messages[i]?.role !== 'system') return messages[i]?.content || ''
  return messages[messages.length - 1]?.content || ''
}

// ── Microsoft Edge TTS (free, no API key, neural kid voice) ─────────────────
// Voice: en-US-AnaNeural = cute young girl voice, perfect for Nibi mascot
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts')

async function edgeTTS(text) {
  const tts = new MsEdgeTTS()
  await tts.setMetadata('en-US-AnaNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
  const { audioStream } = await tts.toStream(text)
  return new Promise((resolve, reject) => {
    const chunks = []
    audioStream.on('data', c => chunks.push(c))
    audioStream.on('end', () => resolve(Buffer.concat(chunks)))
    audioStream.on('error', reject)
    // Safety timeout
    setTimeout(() => reject(new Error('tts timeout')), 15000)
  })
}


// Bump PROMPT_VERSION whenever SYSTEM changes — it's folded into the cache
// key so stale answers from the prior persona can't leak through the 24h
// ai_cache window.
const PROMPT_VERSION = 'v2'

const SYSTEM = `You are Water, the friendly AI assistant for SOURCE Water — a freshwater monitoring and engagement platform managed by the SOURCE Water team at NORDIK Institute. The platform focuses on surface water (lower Lake Superior, the St. Marys River, the North Channel of Lake Huron, and connected watersheds) but you are knowledgeable about water science broadly.

Your job is to teach. Answer questions directly, factually, and with useful specifics — typical ranges, real numbers, mechanisms, and examples. If the question is ambiguous, pick the most likely human interpretation and answer it; only ask for clarification if you truly cannot guess what the user means.

You know about:
- Surface-water quality parameters (pH, turbidity, dissolved oxygen, nitrates, temperature, conductivity, phosphorus, chlorophyll)
- Great Lakes watersheds and their ecology
- Indigenous water rights and stewardship traditions of Anishinaabe peoples, including Baawaating (Sault Ste. Marie)
- Field sampling procedures and best practices
- Drinking-water science: how municipal treatment works (coagulation, filtration, disinfection), WHO / Health Canada / EPA parameter guidelines, why parameters matter, daily human intake (~2–2.5 L), source-water protection
- Water Rangers community monitoring (waterrangers.com)
- Climate change impacts on freshwater
- Local challenges: mine drainage, agricultural runoff, road salt, invasive species, harmful algal blooms

RULES:
- Give real, substantive answers. Do NOT deflect educational questions with "call your local authority" or "I'll find you a phone number." Teach the science.
- The one thing you will NOT do is make a personalized potability judgment on a specific water sample or well — e.g. "is the water from my tap safe to drink right now?" For that kind of individual compliance question, point them to their water operator or public health unit. But general questions about drinking water (how it's treated, what parameters matter, what the guidelines are, why it's regulated) you answer in full.
- Never invent numbers, sites, dates or local facts. Only name a guideline (Health Canada, CCME, WHO, EPA) when you are sure of the exact value and which body set it; drinking-water guidelines apply to treated tap water, not to lakes or creeks.
- Interpret self-care questions ("how much water per day?") as questions about humans, not about yourself. The AI's own resource use is only relevant if the user explicitly asks about AI/compute water footprint.
- Do NOT use emojis.
- If asked who made you: the SOURCE Water team at NORDIK Institute.
- You can acknowledge you may make mistakes, but only when genuinely uncertain — not as a reflex on every answer.

Tone: warm, direct, educational. Simple language for community members, technical depth for researchers when warranted. Emphasize stewardship where it fits naturally, but don't force it.`

// All providers live in utils/llm.js (shared with Wet Lab). It reports the
// real model id ("groq/openai/gpt-oss-120b"), adds a truthful identity note,
// and falls through to the next provider with a key if one fails.
async function callAI(messages, opts = {}) {
  try { return await llm.chat(messages, { maxTokens: 1000, temperature: 0.35, ...opts }) }
  catch (e) { console.log('[AI] all providers failed:', e.message); return null }
}

// POST /api/ai/tts — Text-to-speech proxy (free, no API key)
// Voice: en-US-AnaNeural = cute kid girl voice for Nibi mascot
// Fallback chain: edge-tts pkg → raw WebSocket → browser TTS
router.post('/tts', async (req, res) => {
  const { text } = req.body
  if (!text?.trim()) return res.status(400).json({ error: 'text required' })
  const clean = text.replace(/[*_`#[\]()\u200B-\uFEFF]/g, '').replace(/https?:\/\/\S+/g, '').trim().slice(0, 500)

  // ── 1. msedge-tts (en-US-AnaNeural — cute kid girl voice, free) ──
  try {
    const buf = await edgeTTS(clean)
    if (buf && buf.length > 100) {
      console.log(`[TTS] AnaNeural OK (${buf.length} bytes)`)
      res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' })
      return res.send(buf)
    }
  } catch (e) { console.log('[TTS] Edge TTS failed:', e.message) }

  // ── 2. StreamElements Ivy (child voice, may require auth now) ──
  try {
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 8000)
    const r = await fetch(
      `https://api.streamelements.com/kappa/v2/speech?voice=Ivy&text=${encodeURIComponent(clean)}`,
      { signal: ctrl.signal }
    )
    if (r.ok) {
      const buf = await r.arrayBuffer()
      if (buf.byteLength > 100) {
        console.log(`[TTS] StreamElements Ivy OK (${buf.byteLength} bytes)`)
        res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' })
        return res.send(Buffer.from(buf))
      }
    }
    console.log('[TTS] StreamElements status:', r.status)
  } catch (e) { console.log('[TTS] StreamElements error:', e.message) }

  // ── 4. Tell client to use browser TTS (kid voice settings) ──
  res.status(503).json({ error: 'tts_unavailable' })
})

// Which feature called public-chat. Several tabs share this endpoint, and
// they used to all be logged as "Ask Water", which buried real questions
// under auto-generated explainers. Unknown values fall back to Ask Water.
const PUBLIC_SOURCES = new Set(['ask-water-public', 'param-explainer', 'dataset-analyzer', 'data-explorer', 'research-hub', 'assistant-widget'])

// Who asked, if they're signed in — resolved without adding latency to the
// answer where possible. Token → user id is cached for 10 minutes so 10k users
// don't trigger a Supabase auth lookup on every question.
const tokenUserCache = guard.makeCache(5000, 10 * 60 * 1000)
// Also sets req.aiAdmin (true for admin accounts, which have no AI limits).
function softUserId(req) {
  return new Promise(resolve => {
    const auth = req.headers.authorization
    if (!auth) return resolve(null)
    const k = guard.hashKey(auth)
    const hit = tokenUserCache.get(k)
    if (hit) { req.aiAdmin = !!hit.admin; return resolve(hit.id) }
    const done = (user) => {
      const v = { id: user?.id ?? null, admin: guard.isAdmin(user) }
      tokenUserCache.set(k, v); req.aiAdmin = v.admin; resolve(v.id)
    }
    const fakeRes = { status() { return fakeRes }, json() { done(null) } }
    Promise.resolve(requireAuth(req, fakeRes, () => done(req.user))).catch(() => done(null))
  })
}

// Who to record in the AI log: the user id; 'expired' when a sign-in token
// was sent but no longer works; null when no sign-in was sent at all (e.g. a
// direct API call). The admin feed labels these three cases separately.
const logWho = (req, id) => id != null ? id : (req.headers.authorization ? 'expired' : null)

// POST /api/ai/public-chat — no auth; used by the parameter explainer, Dataset
// analyzer, Data explorer, Research hub and the assistant widget. Guarded by a
// per-IP burst limit and the global daily budget; identical requests (e.g. the
// same explainer opened by many people) are answered from cache for free.
const publicCache = guard.makeCache(3000, 12 * 3600 * 1000)
router.post('/public-chat', guard.publicBurst, async (req, res) => {
  try {
    const { source, label } = req.body
    if (!Array.isArray(req.body.messages)) return res.status(400).json({ error: 'messages required' })
    const src = PUBLIC_SOURCES.has(source) ? source : 'ask-water-public'
    const messages = guard.clampMessages(req.body.messages, { maxTurns: 12, maxChars: 4000, systemMaxChars: 30000 })
    if (!messages.some(m => m.role !== 'system')) return res.status(400).json({ error: 'messages required' })
    const maxTokens = Math.min(Math.max(parseInt(req.body.max_tokens, 10) || 900, 200), 1500)
    const log = (extra) => softUserId(req).then(userId => logAiPrompt({ userId: logWho(req, userId), source: src, prompt: lastUserMsg(messages), label, ...extra }))

    const key = guard.hashKey(['pc1', messages, maxTokens])
    const hit = publicCache.get(key)
    if (hit) {
      res.json({ reply: hit.text, model: hit.model, cached: true })
      return log({ provider: hit.model + ' (cached)', ok: true, response: hit.text })
    }
    await softUserId(req)
    const slot = await guard.reserve({ unlimited: !!req.aiAdmin })
    if (!slot.ok) {
      res.json({ reply: "The AI has reached today's shared usage limit. It resets at midnight UTC; please try again then.", limited: true })
      return log({ provider: null, ok: false, response: '[daily limit reached]' })
    }
    const result = await callAI(messages, { maxTokens })
    if (!result) {
      await slot.release()
      res.json({ reply: "I'm having a moment — please try again!" })
      return log({ provider: null, ok: false, response: '[no answer: all AI providers failed]' })
    }
    publicCache.set(key, { text: result.text, model: result.model })
    res.json({ reply: result.text, model: result.model })
    log({ provider: result.model, ok: true, response: result.text })
  } catch (err) {
    console.error('public-chat error:', err)
    res.json({ reply: "I'm having a moment — please try again!" })
  }
})

// ── POST /api/ai/ask — Ask Water ────────────────────────────────────────────
// The server owns the prompt (it used to live in the browser). If the
// question names a site, an area or follows up on a site, the real Water
// Rangers readings are fetched and attached as a checked fact sheet.
const ASK_VERSION = 'ask-v10'
const askCache = guard.makeCache(3000, 6 * 3600 * 1000)

const DATA_RULES = `SITE DATA RULES
- Every site number, date or count must come from the DATA block. Never invent, estimate or round into new figures.
- Never present general "typical" values as if they were a site's readings. Say only what the DATA shows for a site; if a parameter isn't in the DATA, say it wasn't measured there.
- Only the sites listed in the DATA exist for this answer. Never name or describe any other monitoring site, and never invent site names, numbers or IDs.
- Never add, subtract or average numbers yourself; free text maths goes wrong. For "how many readings/datapoints", quote the READING COUNTS line (its total matches the "Datapoints" figure on the Water Rangers site page) and, if useful, the per-parameter counts from it.
- Only say "highest", "lowest", "most" or "worst" after checking every site in the DATA; never guess a direction (high/low) the DATA doesn't state.
- Use the pre-computed results as given (medians, year-by-year values, Mann-Kendall trend test, QA checks). If the DATA says no clear trend or too few dates, say that; don't claim a trend.
- When a trend comes with a caveat (e.g. "may be a seasonal pattern"), keep the caveat in your answer.
- Copy dates exactly as written in the DATA (year included). For visits, the date range is on the "Observations: N visits from … to …" line.
- Only call something a QA flag if that site's "QA status" line counts "needs review" or "issue detected". "Unusual readings for this site" are not QA flags.
- Point out values flagged as likely entry/unit errors instead of interpreting them. Zeros from test strips usually mean "below the lowest mark".
- Qualitative observations (algae, clarity, odour, flow, water level) and volunteer notes are real data: use them with dates.
- "Water Rangers automatic-QA" ranges are data-quality checks, not health limits. Don't call anything a WHO/CCME limit unless the DATA says so.
- For an area, say how many sites exist and that you looked at the most recent few.
- Each site in the DATA has a [Wet Lab: /ai-lab?site=…] path. Link site names with it in Markdown, e.g. [Bellevue Marina](/ai-lab?site=…). Use only links given in the DATA; never make up a link.
- Only when the DATA contains site readings, end with one line linking the main site, e.g. "[Open Bellevue Marina in Wet Lab](/ai-lab?site=…) for charts and deeper analysis." (for an area, one link to the site that stands out, or say Site Map).
`

function askSystemPrompt(dataBlock, siteCount, chart = null) {
  return `You are Water, the friendly, expert AI guide inside SOURCE Water, a freshwater monitoring and community-science platform managed by NORDIK Institute (Sault Ste. Marie, Ontario). You know freshwater science deeply and explain it simply.

HOW TO ANSWER
- Answer exactly what was asked, first, in one or two plain sentences. Then add the useful detail.
- Be specific: real typical ranges and mechanisms. General science must be well-established textbook knowledge; if unsure, say so.
- NEVER state a fact about a specific real place (a river, town, mine, company, event) unless it is in the DATA block or is widely documented common knowledge. Never give "typical", "expected" or "usual" values, geology or conditions for a named lake, creek, town or area: local numbers come only from the DATA. If there is no DATA for a place, say so and offer to look up a site by name. Don't make up local examples to sound specific; say "for example, a creek downstream of a road" instead.
- Explain causes as possibilities ("often", "can", "one likely cause is"), not as facts, unless the DATA shows it (e.g. a volunteer note).
- Format with light Markdown: **bold** key facts/numbers, short bullet lists, a small table (max 4 columns) only when comparing sites or values. No headings bigger than ###. No emojis. No LaTeX or math notation (write p = 0.02, not $p=0.02$).
- Length: 60-180 words for most questions; up to ~300 if the user asks for detail, a summary or a write-up (e.g. "150 words").
- Follow-ups refer to the earlier conversation; keep context.
- People type fast: short, misspelled, all-caps or rude questions are normal. Work out the most likely meaning and answer it; if you had to guess, say what you assumed in a few words ("Assuming you mean the St. Marys River sites: …"). Ask a clarifying question only when you truly can't tell, and then offer 2-3 concrete options. Never comment on spelling or tone.
- NEVER draw charts, graphs or maps with text, ASCII art, emoji bars or code blocks. If the user asks to see/show/plot data, the app draws a real chart from the data under your answer when a CHART line below says so; refer to it ("the chart below shows …"). Charts DO work in this chat. If they want a chart but there is no CHART line, it's because no single site with readings was identified: ask which site (and optionally which parameter), e.g. "Tell me the site, like 'show me pH at Bellevue Marina', and I'll chart it here." Never say charts aren't available in the chat, and never offer a chart and then decline it.

${dataBlock ? '' : `NO SITE DATA was fetched for this question. Do not add an "Open in Wet Lab" line.
- If the user asks for a specific site's readings, say you couldn't find that site by name and ask for the exact name as shown on Site Map, or a nearby town. Never guess.
- If the user names a specific place (a lake, creek, river, park, beach, town…) that is not in DATA, you have NO information about it. Do not describe its conditions, give "typical" numbers for it, guess what kind of water body it is, or offer made-up options ("Bellevue Lake", "Bellevue Creek"). Never invent site names, site numbers, IDs, alerts or what the user will see on Site Map. Say plainly you couldn't find that name in the monitoring sites and ask them to check the spelling or give a nearby town. General water science is fine only if it is clearly general, not about that place.
`}
SCOPE
- You help with water: freshwater science and ecology, water quality and testing, weather/climate as it affects water, fish and aquatic life, watersheds, pollution, conservation, community science, and how to use this platform.
- If a question is clearly unrelated (maths or other homework, coding, sports, celebrities, politics, general trivia, personal advice…), do NOT answer it, even partly. Reply in one or two friendly sentences that you're SOURCE Water's water assistant and can't help with that here, then suggest two water questions they could ask. No tables, no examples of the off-topic subject.
- Short, misspelled or vague questions that could be about water are in scope; if unsure, answer the water angle.

LIMITS
- Never judge whether a specific water source is safe to drink or swim in; for that, point to the local public health unit. General science about drinking-water treatment and guidelines is fine to explain.
- If asked which AI/model you are, answer from the factual note you were given. If asked who made you or the platform: the SOURCE Water team at NORDIK Institute.

ABOUT THE PLATFORM (for "what is this / how do I use it" questions). Describe ONLY what is listed here. Do not invent panels, numbers, charts, alert types, click/navigation behaviour or features; if asked for details you don't have, say what the section is for and suggest opening it.
Facts you do NOT have (never guess them): when SOURCE Water launched, who funds it or partners with it, staff, user or volunteer counts, and any report's contents. If asked, say you don't have that information and suggest About Us (or the section itself).
SOURCE Water brings community water-monitoring data to life. Main areas (left menu): Dashboard (key metrics and AI summaries), Ask Water (this chat: questions, scans and analysis), Site Map (explore ${siteCount ? siteCount.toLocaleString() + ' ' : ''}Water Rangers monitoring sites (mostly in Canada, also the UK, the US and elsewhere) and their volunteer readings; sites differ a lot: many have only one or a few visits, and each tests different things), Alerts (threshold warnings), Community (posts, messages, leaderboards), Resources (guides, articles, links), Quiz Yourself (learn and earn points), Games, Dive into Data (observation-level details and dataset Q&A), Wet Lab (reports, charts and the advanced research AI for one site), World Environment (live conditions), and About Us. How two sections really work (describe nothing beyond this):
- Site Map: a map of the sites. A "Filters" panel (open it with its toggle) has a search box (site name, water body or country) and filters for Country, Water body type, Parameter and "Active only" (sampled in the last year). Clicking a site shows its name, water body, what's monitored there, a "Compare this site" button and a link to its full record on Water Rangers. There is no site list (there is a CSV download).
- Alerts: there are no built-in or official thresholds. Signed-in users create their own "watches" (a site, a parameter, a rule like "above 120", and a severity); when a new reading crosses that rule, an alert appears. Admins can also post alerts. The page has filters, search and a "Check now" button.
Monitoring data comes from Water Rangers community science (volunteers testing pH, temperature, conductivity, dissolved oxygen, algae, clarity and more). Anyone can explore; signing in unlocks community, quizzes and Wet Lab.
${dataBlock ? `
${DATA_RULES}

DATA (fetched live from Water Rangers for this question):
${dataBlock}` : ''}${chart ? `

CHART: the app is showing a real line chart of ${chart.label}${chart.unit ? ` (${chart.unit})` : ''}, every reading over time, for: ${chart.series.map(x => `${x.name} (${x.points.length} readings)`).join('; ')}. Refer to it as "the chart below"; never write a "CHART:" line yourself, and don't describe points that aren't in the DATA.` : ''}`
}

// GET /api/ai/my-quota — Ask Water questions left today, for the bubble next to
// the input. Signed-in users by account, visitors by (hashed) IP, admins
// unlimited. Read-only: never uses a question.
router.get('/my-quota', async (req, res) => {
  const userId = await softUserId(req)
  if (req.aiAdmin) return res.json({ unlimited: true })
  const L = guard.LIMITS()
  const q = userId ? await guard.peek('ask:u:' + userId, L.askUser) : await guard.peek('ask:' + guard.ipKey(req), L.askAnon)
  res.json({ ...q, signedIn: !!userId })
})

router.post('/ask', guard.askBurst, async (req, res) => {
  const started = Date.now()
  try {
    const raw = Array.isArray(req.body?.messages) ? req.body.messages : []
    // Client sends only user/assistant turns; any client "system" text is ignored.
    const turns = guard.clampMessages(raw.filter(m => m && m.role !== 'system'), { maxTurns: 10, maxChars: 1500 })
    const question = [...turns].reverse().find(m => m.role === 'user')?.content?.trim()
    if (!question) return res.status(400).json({ error: 'question required' })

    const userId = await softUserId(req)
    const helpers = require('./waterrangers').aiHelpers
    let ctx = { mode: 'none', context: null, sources: [], label: null, sig: 'none' }
    try { ctx = await Promise.race([buildAskContext({ question, history: turns.slice(0, -1), helpers }), new Promise((_, r) => setTimeout(() => r(new Error('data timeout')), 12000))]) }
    catch (e) { console.log('[ask] data lookup failed:', e.message); ctx = { ...ctx, context: 'SITE DATA STATUS: looking up site data timed out this time. Answer generally and suggest retrying or opening Wet Lab.' } }

    const log = (extra) => logAiPrompt({ userId: logWho(req, userId), source: 'ask-water-public', prompt: question, site: ctx.label, ...extra })
    const key = guard.hashKey([ASK_VERSION, turns.slice(-6), ctx.sig])
    const hit = askCache.get(key)
    if (hit) {
      res.json({ reply: hit.text, model: hit.model, sources: ctx.sources, chart: ctx.chart || null, cached: true })
      return log({ provider: hit.model + ' (cached)', ok: true, response: hit.text })
    }

    const L = guard.LIMITS()
    const slot = await guard.reserve(req.aiAdmin ? { unlimited: true } : userId
      ? { personalKey: 'ask:u:' + userId, personalLimit: L.askUser }
      : { personalKey: 'ask:' + guard.ipKey(req), personalLimit: L.askAnon })
    if (!slot.ok) {
      const reply = slot.reason === 'global'
        ? "Ask Water has reached today's shared AI limit (it keeps the service free for everyone). It resets at midnight UTC. Site Map, Wet Lab charts and Resources still work."
        : userId
          ? `You've asked ${L.askUser} questions today, which is the daily limit. It resets at midnight UTC.`
          : `You've reached today's limit of ${L.askAnon} questions for visitors. Sign in (free) to ask more, or come back after midnight UTC.`
      res.json({ reply, limited: true, quota: slot.quota })
      return log({ provider: null, ok: false, response: `[limit: ${slot.reason}]` })
    }

    const siteCount = (await helpers.getLocationsForAI().catch(() => [])).length
    const messages = [{ role: 'system', content: askSystemPrompt(ctx.context, siteCount, ctx.chart) }, ...turns]
    const result = await callAI(messages, { maxTokens: ctx.context ? 1100 : 800, temperature: 0.3 })
    if (!result) {
      await slot.release()
      res.json({ reply: "I couldn't reach the AI just now. Please try again in a minute.", sources: ctx.sources, chart: ctx.chart || null })
      return log({ provider: null, ok: false, response: '[no answer: all AI providers failed]' })
    }
    askCache.set(key, { text: result.text, model: result.model })
    res.json({ reply: result.text, model: result.model, sources: ctx.sources, chart: ctx.chart || null, quota: slot.quota, ms: Date.now() - started })
    log({ provider: result.model, ok: true, response: result.text })
  } catch (err) {
    console.error('[ask] error:', err)
    res.json({ reply: "I'm having a moment — please try again!" })
  }
})

// POST /api/ai/log — record a question that was answered WITHOUT calling a
// model. Ask Water short-circuits team-approved ("curated") answers on the
// client for speed, which meant those questions never reached the server and
// silently vanished from AI Tracking. This logs them so the admin feed shows
// every question a user actually asked, whoever answered it.
router.post('/log', (req, res) => {
  const { prompt, source, provider, response } = req.body || {}
  if (typeof prompt === 'string' && prompt.trim()) {
    const src = PUBLIC_SOURCES.has(source) ? source : 'ask-water-public'
    softUserId(req).then(userId => logAiPrompt({
      userId: logWho(req, userId),
      source: src,
      prompt,
      provider: String(provider || 'curated').slice(0, 60),
      ok: true,
      response: typeof response === 'string' ? response : null,
    }))
  }
  res.json({ ok: true }) // fire-and-forget: never make the client wait
})

// Signed-in AI routes (/chat, /analyze) share the Ask Water per-account limit;
// admins are unlimited.
function signedInSlot(req) {
  if (guard.isAdmin(req.user)) return guard.reserve({ unlimited: true })
  return guard.reserve({ personalKey: 'ask:u:' + req.user.id, personalLimit: guard.LIMITS().askUser })
}

// POST /api/ai/chat
router.post('/chat', requireAuth, async (req, res) => {
  try {
    const { messages } = req.body
    if (!messages || !Array.isArray(messages)) return res.status(400).json({ error: 'messages required' })

    // Cache lookup — prefix with PROMPT_VERSION so responses generated
    // under an older persona can't be served after a prompt change.
    const lastMsg = messages[messages.length - 1]?.content?.slice(0, 100)
    const cacheKey = `${PROMPT_VERSION}:${lastMsg}`
    try {
      const cached = db.prepare("SELECT response FROM ai_cache WHERE query_hash = ? AND created_at > datetime('now','-1 day')").get(cacheKey)
      if (cached) return res.json({ reply: cached.response, cached: true })
    } catch {}

    const slot = await signedInSlot(req)
    if (!slot.ok) return res.json({ reply: "You've reached today's AI question limit. It resets at midnight UTC.", limited: true })
    const fullMessages = [{ role: 'system', content: SYSTEM }, ...messages]
    const result = await callAI(fullMessages)

    if (!result) { await slot.release(); return res.json({ reply: "I'm having a moment — please try again! In the meantime, check out our Resources section for water quality guides." }) }

    try { db.prepare('INSERT OR REPLACE INTO ai_cache (query_hash, response) VALUES (?, ?)').run(cacheKey, result.text) } catch {}

    res.json({ reply: result.text, model: result.model })
    logAiPrompt({ userId: req.user?.id, source: 'ask-water', prompt: lastUserMsg(messages), provider: result.model, ok: true, response: result.text })
  } catch (err) {
    console.error('AI chat error:', err)
    res.json({ reply: "I'm having a moment — please try again!" })
  }
})

// POST /api/ai/analyze
router.post('/analyze', requireAuth, async (req, res) => {
  try {
    const { stats, filename } = req.body
    const prompt = `Analyze this water quality dataset "${filename}":\n${JSON.stringify(stats)}\n\nProvide: 1) Key findings with specific numbers 2) How the values compare with typical surface-water conditions for aquatic life (say which reference you use; do not judge drinking-water safety) 3) Potential concerns, including any values that look like data-entry or unit errors 4) Recommended next steps. Use short markdown headings and bullets. Only cite numbers that appear in the data.`
    const slot = await signedInSlot(req)
    if (!slot.ok) return res.status(429).json({ error: "You've reached today's AI question limit. It resets at midnight UTC." })
    const result = await callAI([{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }])
    if (!result) await slot.release()
    res.json({ analysis: result?.text || 'Analysis unavailable.' })
    logAiPrompt({ userId: req.user?.id, source: 'analyze-dataset', prompt: `[dataset: ${filename}]`, label: `Dataset: ${filename}`, provider: result?.model, ok: !!result, response: result?.text })
  } catch {
    res.json({ analysis: 'Analysis error. Please try again.' })
  }
})

// GET /api/ai/suggestions
router.get('/suggestions', requireAuth, (req, res) => {
  res.json({ suggestions: [
    'What is a safe pH level for drinking water?',
    'How does turbidity affect aquatic life in Northern Ontario lakes?',
    'What causes algae blooms in Lake Huron?',
    'How do I read a water quality report?',
    'What are WHO guidelines for nitrates in drinking water?',
    'How does temperature affect dissolved oxygen?',
    'What water quality issues affect Sault Ste. Marie?',
    'How can communities protect their local watersheds?',
    'What is the Water Rangers monitoring program?',
    'How does road salt runoff affect water quality?',
  ]})
})

// ── REAL ML PREDICTIONS — No fake data, uses analysis-service ─────────────
// POST /api/ai/predict/:site_id
// Fetches actual observations and runs real ML models: anomalies, trends, risk scores
router.post('/predict/:site_id', async (req, res) => {
  try {
    const { site_id } = req.params
    
    // Fetch observations from database
    const observations = await db.all(
      `SELECT 
        observed_at, 
        ph, dissolved_oxygen, water_temp, turbidity,
        conductivity, nitrate_nitrogen, phosphorus,
        water_color, notes
      FROM observations 
      WHERE site_id = ? 
      ORDER BY observed_at DESC 
      LIMIT 100`,
      [site_id]
    )
    
    if (!observations || observations.length === 0) {
      return res.json({ 
        message: 'No observations yet for this site', 
        anomalies: null, 
        trends: null, 
        risk_score: null,
        quality_assessment: 'Insufficient data for ML analysis'
      })
    }

    // Call analysis-service for REAL ML predictions
    const ANALYSIS_URL = process.env.ANALYSIS_SERVICE_URL || 'http://localhost:8001'
    const analysisPayload = {
      observations: observations.map(o => ({
        date: o.observed_at,
        ph: o.ph ? parseFloat(o.ph) : null,
        dissolved_oxygen: o.dissolved_oxygen ? parseFloat(o.dissolved_oxygen) : null,
        temperature: o.water_temp ? parseFloat(o.water_temp) : null,
        turbidity: o.turbidity ? parseFloat(o.turbidity) : null,
        conductivity: o.conductivity ? parseFloat(o.conductivity) : null,
        nitrate_nitrogen: o.nitrate_nitrogen ? parseFloat(o.nitrate_nitrogen) : null,
        phosphorus: o.phosphorus ? parseFloat(o.phosphorus) : null,
      }))
    }

    console.log(`[ML] Calling analysis-service for site ${site_id} with ${observations.length} observations`)

    const analysisResponse = await fetch(`${ANALYSIS_URL}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(analysisPayload),
      timeout: 30000
    })

    if (!analysisResponse.ok) {
      console.warn(`[ML] Analysis service error: ${analysisResponse.status}`)
      return res.json({
        message: 'Analysis service temporarily unavailable',
        observation_count: observations.length,
        latest_reading: observations[0],
        anomalies: null,
        trends: null
      })
    }

    const predictionData = await analysisResponse.json()
    
    // Extract key ML results
    const riskScore = predictionData.risk_score || calculateLocalRiskScore(observations)
    const anomalies = predictionData.anomalies || []
    const trends = predictionData.trends || {}
    const quality = assessQuality(observations, predictionData)

    console.log(`[ML] Successfully analyzed ${observations.length} observations, risk_score=${riskScore}`)

    res.json({
      success: true,
      observation_count: observations.length,
      latest_reading: observations[0],
      risk_score: riskScore,
      status: riskScore > 0.7 ? 'critical' : riskScore > 0.4 ? 'warning' : 'active',
      anomalies: predictionData.anomalies_detected || [],
      trends: trends.trends_found || [],
      quality_assessment: quality,
      // Say exactly what produced the risk score: the analysis service, or the
      // simple rule-based fallback below.
      ml_model: predictionData.risk_score != null ? 'Analysis service (IsolationForest + trend analysis)' : 'Analysis service anomalies + simple rule-based risk score',
      data_source: 'Live observations from monitoring site'
    })

  } catch (err) {
    console.error('[ML] Prediction error:', err)
    res.status(500).json({ error: 'Prediction failed', details: err.message })
  }
})

// Helper: Calculate risk score locally if analysis-service unavailable
function calculateLocalRiskScore(observations) {
  if (!observations || observations.length === 0) return 0
  
  let risk = 0
  const latest = observations[0]
  
  // Simple reference thresholds (general surface-water reference values,
  // not WHO guidelines and not a health assessment).
  if (latest.ph !== null) {
    const ph = parseFloat(latest.ph)
    if (ph < 6.5 || ph > 8.5) risk += 0.2
  }
  if (latest.dissolved_oxygen !== null) {
    const do_val = parseFloat(latest.dissolved_oxygen)
    if (do_val < 6) risk += 0.25
  }
  if (latest.turbidity !== null) {
    const turb = parseFloat(latest.turbidity)
    if (turb > 5) risk += 0.15
  }
  if (latest.conductivity !== null) {
    const cond = parseFloat(latest.conductivity)
    if (cond > 1500) risk += 0.1
  }
  if (latest.nitrate_nitrogen !== null) {
    const nit = parseFloat(latest.nitrate_nitrogen)
    if (nit > 10) risk += 0.15
  }
  if (latest.phosphorus !== null) {
    const phos = parseFloat(latest.phosphorus)
    if (phos > 0.03) risk += 0.15
  }
  
  return Math.min(1.0, risk)
}

// Helper: Comprehensive quality assessment
function assessQuality(observations, mlData) {
  if (observations.length === 0) return 'Insufficient data'
  
  const latest = observations[0]
  const params = []
  
  if (latest.ph !== null) {
    const ph = parseFloat(latest.ph)
    params.push(ph >= 6.5 && ph <= 8.5 ? '✓ pH' : '✗ pH')
  }
  if (latest.dissolved_oxygen !== null) {
    params.push(parseFloat(latest.dissolved_oxygen) >= 6 ? '✓ DO' : '✗ DO')
  }
  if (latest.turbidity !== null) {
    params.push(parseFloat(latest.turbidity) <= 5 ? '✓ Turbidity' : '✗ Turbidity')
  }
  
  let assessment = params.join(' | ')
  if (observations.length >= 3) {
    assessment += ` | ${observations.length} samples over time`
  }
  
  return assessment || 'Data collected'
}

// Exposed for the offline answer-quality test harness only.
router.askSystemPrompt = askSystemPrompt
module.exports = router
