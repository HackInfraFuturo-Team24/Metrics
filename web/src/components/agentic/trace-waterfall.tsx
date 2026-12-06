import { formatUsd, type RunTelemetry } from '#/lib/agentic'

const fmtMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)
const fmtNum = (n: number) => n.toLocaleString('es-CL')

export function TraceWaterfall({ telemetry }: { telemetry: RunTelemetry }) {
  const total = Math.max(1, telemetry.totalMs)
  const slowest = telemetry.spans.reduce<string | null>((best, span) => {
    if (!best) return span.id
    const current = telemetry.spans.find((s) => s.id === best)
    return current && span.durationMs > current.durationMs ? span.id : best
  }, null)

  return (
    <div className="trace-panel">
      <div className="trace-kpis">
        <span>
          <b>{telemetry.steps}</b> {telemetry.steps === 1 ? 'paso LLM' : 'pasos LLM'}
        </span>
        <span>
          <b>{fmtMs(telemetry.totalMs)}</b> total
        </span>
        <span>
          <b>{fmtNum(telemetry.inputTokens)}</b> in / <b>{fmtNum(telemetry.outputTokens)}</b> out
          {telemetry.cacheReadTokens > 0 ? ` (${fmtNum(telemetry.cacheReadTokens)} caché)` : ''}
        </span>
        <span>
          <b>{formatUsd(telemetry.estimatedCostUsd)}</b> est.
        </span>
        {telemetry.aborted ? <span className="pill negative">Cancelado</span> : null}
        {telemetry.circuitBroken ? (
          <span className="pill warning">Circuit breaker activado</span>
        ) : null}
      </div>

      {telemetry.spans.length > 0 ? (
        <ul className="trace-list" aria-label="Traza de ejecución">
          {telemetry.spans.map((span) => {
            const left = Math.min(96, (span.startedAt / total) * 100)
            const width = Math.max(2, Math.min(100 - left, (span.durationMs / total) * 100))
            const isSlowest = span.id === slowest && telemetry.spans.length > 1
            return (
              <li key={`${span.id}-${span.startedAt}`} className="trace-row">
                <div className="trace-name">
                  <span className={`trace-kind ${span.kind}`}>
                    {span.kind === 'llm' ? 'LLM' : 'TOOL'}
                  </span>
                  <span className="trace-label">{span.name}</span>
                  {isSlowest ? <span className="trace-slow">más lento</span> : null}
                </div>
                <div className="trace-track" aria-hidden="true">
                  <span
                    className={`trace-bar ${span.kind} ${span.status}`}
                    style={{ left: `${left}%`, width: `${width}%` }}
                  />
                </div>
                <div className="trace-meta">
                  <span>{fmtMs(span.durationMs)}</span>
                  {span.costUsd !== undefined ? <span>{formatUsd(span.costUsd)}</span> : null}
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
