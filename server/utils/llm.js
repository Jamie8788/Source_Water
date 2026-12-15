// ── llm.js: ONE provider adapter for every AI feature ───────────────────────
//
// Before this, Ask Water / explainers (routes/ai.js) and Wet Lab
// (routes/waterrangers.js) each had their own provider chain, model names and
// fallbacks. Now both call chat() here, so:
//   • Adding a key later (Claude, OpenAI, Grok, a bigger Groq/Gemini plan)
//     upgrades EVERY AI feature at once. No code change: set the key, and
//     optionally AI_PROVIDER to put it first.
//   • The model that answered is always reported truthfully as
//     "provider/model-id" (no more fixed display names).
//   • Each provider's own rate-limit headers are remembered, so Admin → AI
//     Tracking can show real remaining capacity instead of guesses.
//
// Env (all optional):
//   AI_PROVIDER   auto | groq | gemini | anthropic | openai | xai   (default auto)
//   GROQ_MODEL, GEMINI_MODEL, ANTHROPIC_MODEL, OPENAI_MODEL, XAI_MODEL
//   OPENAI_BASE_URL  point the "openai" slot at ANY OpenAI-compatible service
//                    (OpenRouter, Together, Fireworks, Azure, a self-hosted
//                    vLLM/Ollama…), e.g. https://openrouter.ai/api/v1
//   AI_DISABLED=1 kill switch: every AI call fails fast (features show their
//                 normal "AI unavailable" message; nothing else breaks)

const MODELS = () => ({
  groq: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  gemini: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  anthropic: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
  openai: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  xai: process.env.XAI_MODEL || 'grok-2-latest',
  pollinations: 'openai',
})

const KEYS = () => ({
  groq: process.env.GROQ_API_KEY,
  gemini: process.env.GEMINI_API_KEY,
  anthropic: process.env.ANTHROPIC_API_KEY,
  openai: process.env.OPENAI_API_KEY,
  xai: process.env.XAI_API_KEY,
})

// Last rate-limit headers seen per provider (in-memory, per instance).
const limitsSeen = {}
function rememberLimits(provider, res) {
  const h = (k) => res.headers.get(k)
  const pick = {
    requestsLimit: h('x-ratelimit-limit-requests'),
    requestsRemaining: h('x-ratelimit-remaining-requests'),
    requestsReset: h('x-ratelimit-reset-requests'),
    tokensLimit: h('x-ratelimit-limit-tokens'),
    tokensRemaining: h('x-ratelimit-remaining-tokens'),
    tokensReset: h('x-ratelimit-reset-tokens'),
    retryAfter: h('retry-after'),
  }
  if (Object.values(pick).some(v => v != null)) limitsSeen[provider] = { ...pick, at: new Date().toISOString(), status: res.status }
}

class ProviderError extends Error {
  constructor(provider, status, body) {
    super(`${provider} ${status}${body ? ': ' + String(body).slice(0, 160) : ''}`)
    this.status = status
  }
}

async function post(provider, url, headers, body, timeoutMs) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal })
    rememberLimits(provider, res)
    if (!res.ok) throw new ProviderError(provider, res.status, await res.text().catch(() => ''))
    return await res.json()
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`${provider} timeout ${timeoutMs}ms`)
    throw e
  } finally { clearTimeout(timer) }
}

// OpenAI-compatible chat (Groq, OpenAI, xAI, Pollinations).
async function openAICompatible(provider, url, key, model, messages, o) {
  const body = { model, messages, max_tokens: o.maxTokens, temperature: o.temperature }
  // gpt-oss models on Groq think before answering; the thinking budget must
  // fit inside max_tokens or the visible answer gets cut off.
  if (provider === 'groq' && /gpt-oss|qwen/.test(model)) {
    body.reasoning_effort = o.reasoning || 'medium'
    body.max_tokens = o.maxTokens + 1500
  }
  const data = await post(provider, url, key ? { Authorization: `Bearer ${key}` } : {}, body, o.timeoutMs)
  return data.choices?.[0]?.message?.content || ''
}

// Gemini with a real system instruction and alternating user/model turns
// (the old code flattened everything into one string, losing the roles).
async function gemini(key, model, messages, o) {
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
  const contents = []
  for (const m of messages.filter(m => m.role !== 'system')) {
    const role = m.role === 'assistant' ? 'model' : 'user'
    const last = contents[contents.length - 1]
    if (last && last.role === role) last.parts[0].text += '\n\n' + m.content
    else contents.push({ role, parts: [{ text: String(m.content) }] })
  }
  if (!contents.length || contents[0].role !== 'user') contents.unshift({ role: 'user', parts: [{ text: '(start)' }] })
  const body = {
    contents,
    generationConfig: { temperature: o.temperature, maxOutputTokens: o.maxTokens + 1024, thinkingConfig: { thinkingBudget: 1024 } },
  }
  if (system) body.systemInstruction = { parts: [{ text: system }] }
  const data = await post('gemini', `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {}, body, o.timeoutMs)
  return (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('')
}

async function anthropic(key, model, messages, o) {
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
  const chat = []
  for (const m of messages.filter(m => m.role !== 'system')) {
    const role = m.role === 'assistant' ? 'assistant' : 'user'
    const last = chat[chat.length - 1]
    if (last && last.role === role) last.content += '\n\n' + m.content
    else chat.push({ role, content: String(m.content) })
  }
  if (!chat.length || chat[0].role !== 'user') chat.unshift({ role: 'user', content: '(start)' })
  const data = await post('anthropic', 'https://api.anthropic.com/v1/messages',
    { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    { model, max_tokens: o.maxTokens, temperature: o.temperature, system, messages: chat }, o.timeoutMs)
  return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
}

function callProvider(p, messages, o) {
  const k = KEYS()[p]
  const m = MODELS()[p]
  if (p === 'groq') return openAICompatible('groq', 'https://api.groq.com/openai/v1/chat/completions', k, m, messages, o)
  if (p === 'openai') return openAICompatible('openai', `${(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`, k, m, messages, o)
  if (p === 'xai') return openAICompatible('xai', 'https://api.x.ai/v1/chat/completions', k, m, messages, o)
  if (p === 'pollinations') return openAICompatible('pollinations', 'https://text.pollinations.ai/openai', null, m, messages, { ...o, timeoutMs: Math.min(o.timeoutMs, 15000) })
  if (p === 'gemini') return gemini(k, m, messages, o)
  if (p === 'anthropic') return anthropic(k, m, messages, o)
  throw new Error(`unknown provider ${p}`)
}

// Provider order: AI_PROVIDER first (if its key is set), then the free
// workhorses, then any other keyed provider, then keyless Pollinations.
function providerOrder() {
  const keys = KEYS()
  const pref = (process.env.AI_PROVIDER || 'auto').toLowerCase()
  const base = ['groq', 'gemini', 'anthropic', 'openai', 'xai']
  const ordered = pref !== 'auto' && base.includes(pref) ? [pref, ...base.filter(p => p !== pref)] : base
  return [...ordered.filter(p => keys[p]), 'pollinations']
}

// Tell the model, truthfully, which model it is: users do ask, and free
// models otherwise guess or claim to be something else.
function identityNote(modelName) {
  return { role: 'system', content: `Factual note: this reply is generated by the model "${modelName}", chosen by the SOURCE Water team (they can switch providers). Mention this only if the user asks which AI or model you are, and then say it plainly; never claim to be a different model.` }
}

/**
 * chat(messages, { maxTokens, temperature, timeoutMs, reasoning })
 * → { text, model: 'provider/model-id', provider }   or throws if all fail.
 */
async function chat(messages, opts = {}) {
  if (process.env.AI_DISABLED === '1') throw new Error('AI is switched off by the administrator (AI_DISABLED=1)')
  const o = { maxTokens: 900, temperature: 0.3, timeoutMs: 25000, ...opts }
  let lastErr
  for (const p of providerOrder()) {
    const modelId = MODELS()[p]
    const label = `${p}/${modelId}`
    try {
      const ask = () => callProvider(p, [identityNote(label), ...messages], o)
      let raw
      try { raw = await ask() }
      catch (e) {
        // "Busy, try again shortly" (rate limit / overloaded): one short wait
        // and retry beats failing the user. Longer waits fall through to the
        // next provider instead.
        const ra = Number(limitsSeen[p]?.retryAfter)
        const wait = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000
        if (![429, 503].includes(e.status) || wait > 6000) throw e
        console.log(`[llm] ${label} busy (${e.status}); retrying in ${wait} ms`)
        await new Promise(r => setTimeout(r, wait))
        raw = await ask()
      }
      const text = String(raw || '').trim()
      if (text.length > 3) { console.log(`[llm] ${label} ok`); return { text, model: label, provider: p } }
      lastErr = new Error(`${p} returned an empty answer`)
    } catch (e) {
      lastErr = e
      console.log(`[llm] ${label} failed: ${e.message}`)
    }
  }
  throw lastErr || new Error('no AI provider available')
}

// Single tiny call to one provider (for the admin status check).
async function probe(p) {
  const t0 = Date.now()
  try {
    const text = await callProvider(p, [{ role: 'user', content: 'Reply with the single word: OK' }], { maxTokens: 20, temperature: 0, timeoutMs: 12000, reasoning: 'low' })
    return { provider: p, model: MODELS()[p], ok: true, ms: Date.now() - t0, sample: String(text).slice(0, 40) }
  } catch (e) {
    return { provider: p, model: MODELS()[p], ok: false, ms: Date.now() - t0, error: e.message }
  }
}

module.exports = { chat, probe, providerOrder, MODELS, KEYS, limitsSeen }
