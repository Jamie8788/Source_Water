// ── aiLog: record what users ask our AI, without ever slowing a response ────
//
// logAiPrompt() is FIRE-AND-FORGET: it kicks off the DB insert and returns
// immediately, so the request handler never awaits it and the user's answer is
// never delayed by logging. Any failure is swallowed (logging must never break
// the AI feature). One small indexed INSERT per question — negligible load.
//
// Stored per prompt: which user, which tab/endpoint (source), the question
// text (truncated), which provider answered, whether it succeeded, and any
// site context. Used for product analytics — the common questions, which tabs
// drive AI use, and which provider is carrying the load.
const db = require('../db/connection')

// `response` is the answer the user actually saw, and `label` is a short
// human title for auto-built prompts (e.g. "pH · Brady Beach") so the admin
// feed can show what happened without dumping a 40-line machine prompt.
// Both are optional: rows written before they existed simply have NULL.
function logAiPrompt({ userId = null, source, prompt, provider = null, ok = true, site = null, response = null, label = null }) {
  const text = String(prompt == null ? '' : prompt).slice(0, 4000) // cap row size
  const answer = response == null ? null : String(response).slice(0, 8000)
  const title = label == null ? null : String(label).slice(0, 200)
  const uid = userId == null ? null : String(userId)
  // 'auto' = prompts the app builds itself (parameter explainer); 'people' =
  // typed or clicked by a person. Stored once so the admin feed can filter
  // with an index instead of scanning prompt text.
  const kind = source === 'param-explainer' ? 'auto' : 'people'
  // Detach from the request: schedule the write, don't await it.
  Promise.resolve()
    .then(() => db.run(
      `INSERT INTO ai_prompts (user_id, source, prompt, provider, ok, site, response, label, kind)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid, source || null, text, provider, ok ? 1 : 0, site, answer, title, kind]
    ))
    // If the new columns aren't there yet (migration hasn't run), still keep
    // the question rather than losing the row.
    .catch(() => db.run(
      `INSERT INTO ai_prompts (user_id, source, prompt, provider, ok, site)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [uid, source || null, text, provider, ok ? 1 : 0, site]
    ))
    .catch(e => console.error('[aiLog] insert failed (non-fatal):', e.message))
}

module.exports = { logAiPrompt }
