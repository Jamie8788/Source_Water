/**
 * QuotaBubble: a small pill showing how many AI questions are left today,
 * as bubbles (filled = left, empty = used). The numbers always come from the
 * server (the user's real count for today); nothing here is guessed.
 *
 *   quota: { limit, remaining } | { unlimited: true } | null (unknown: hidden)
 *   noun:  what one question is called, e.g. "question" or "drop"
 */
export default function QuotaBubble({ quota, noun = 'question', style }) {
  if (!quota) return null
  const pill = (bg, border, color, children, title) => (
    <div title={title} style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
      fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20,
      background: bg, border: `1px solid ${border}`, color, ...style,
    }}>{children}</div>
  )

  if (quota.unlimited) {
    return pill('rgba(16,185,129,.12)', 'rgba(16,185,129,.35)', '#10b981', <>Admin · no limit</>,
      'Admin accounts have no daily AI limit (questions are still counted in AI Tracking)')
  }
  const { limit, remaining } = quota
  if (limit == null || remaining == null) return null

  const out = remaining <= 0
  const color = out ? '#f87171' : '#38bdf8'
  // One bubble per question when that fits; for bigger limits, 10 bubbles
  // that each stand for a tenth, so the row stays short.
  const n = limit <= 10 ? limit : 10
  const filled = limit <= 10 ? remaining : Math.ceil((remaining / limit) * 10)
  const plural = (k) => `${noun}${k === 1 ? '' : 's'}`

  return pill(out ? 'rgba(239,68,68,.12)' : 'rgba(56,189,248,.12)', out ? 'rgba(239,68,68,.3)' : 'rgba(56,189,248,.3)', color, <>
    <span aria-hidden="true" style={{ display: 'inline-flex', gap: 2 }}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} style={{
          width: 7, height: 7, borderRadius: '50%',
          background: i < filled ? color : 'transparent',
          border: `1px solid ${color}`, opacity: i < filled ? 1 : 0.45,
        }} />
      ))}
    </span>
    {out ? `0 ${plural(0)} left, refills at midnight UTC` : `${remaining} of ${limit} ${plural(limit)} left today`}
  </>, `Your daily AI ${plural(2)}: ${remaining} of ${limit} left. Refills at midnight UTC.`)
}
