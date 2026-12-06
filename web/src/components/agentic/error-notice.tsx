import { type ErrorContext, friendlyError } from '#/lib/agentic'

export function ErrorNotice({
  raw,
  context = 'tool',
  tone,
  compact,
  alert,
}: {
  raw: string | null | undefined
  context?: ErrorContext
  tone?: 'warn' | 'error' | 'neutral'
  compact?: boolean
  alert?: boolean
}) {
  const err = friendlyError(raw, context)
  const resolvedTone = tone ?? err.tone
  const classes = [
    'notice-banner',
    'small',
    resolvedTone === 'warn' ? '' : resolvedTone,
    compact ? 'compact' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const body = (
    <>
      <span className="notice-dot" aria-hidden="true" />
      <div className="notice-copy">
        <b>{err.title}</b>
        <span>{err.message}</span>
        {err.detail ? (
          <details className="notice-detail">
            <summary>Detalle técnico</summary>
            <code>{err.detail}</code>
          </details>
        ) : null}
      </div>
    </>
  )

  if (alert) {
    return (
      <div className={classes} role="alert">
        {body}
      </div>
    )
  }

  return <output className={classes}>{body}</output>
}
