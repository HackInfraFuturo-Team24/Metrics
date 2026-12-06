export function ThinkingLoader({
  label,
  status,
  meta,
}: {
  label: string
  status: 'running' | 'done' | 'failed' | 'waiting'
  meta?: string
}) {
  return (
    <span className="thinking-pill" data-status={status}>
      {status === 'running' ? (
        <span className="thinking-rays" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
      ) : status === 'waiting' ? (
        <span className="thinking-dot waiting" aria-hidden="true" />
      ) : status === 'failed' ? (
        <span className="thinking-dot failed" aria-hidden="true" />
      ) : (
        <svg className="thinking-check" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
        </svg>
      )}
      <span className={status === 'running' ? 'thinking-label shimmer' : 'thinking-label'}>
        {label}
      </span>
      {meta ? <span className="thinking-meta">{meta}</span> : null}
    </span>
  )
}
