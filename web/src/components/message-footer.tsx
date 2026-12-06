import { Button } from '@ui-sdk/react/button'
import { useState } from 'react'
import { formatUsd, type RunTelemetry } from '#/lib/agentic'
import { TraceWaterfall } from './agentic/trace-waterfall'
import { InspectorButton } from './inspector'

const when = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const fmtDuration = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)

export function MessageFooter({
  id,
  text,
  createdAt,
  telemetry,
}: {
  id: string
  text: string
  createdAt?: number
  telemetry?: RunTelemetry
}) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }
  const tokens = telemetry ? telemetry.inputTokens + telemetry.outputTokens : 0
  return (
    <footer className="msg-foot">
      {createdAt && (
        <time dateTime={new Date(createdAt).toISOString()}>{when.format(createdAt)}</time>
      )}
      {telemetry ? (
        <span className="msg-metrics">
          {fmtDuration(telemetry.totalMs)}
          {tokens > 0 ? ` · ${tokens.toLocaleString('es-CL')} tok` : ''}
          {telemetry.estimatedCostUsd > 0 ? ` · ${formatUsd(telemetry.estimatedCostUsd)}` : ''}
        </span>
      ) : null}
      {telemetry && telemetry.spans.length > 0 ? (
        <InspectorButton
          itemKey={`${id}-trace`}
          title="Traza y costo de la respuesta"
          content={<TraceWaterfall telemetry={telemetry} />}
        >
          Traza ({telemetry.spans.length})
        </InspectorButton>
      ) : null}
      <Button
        className="msg-copy"
        onClick={copy}
        disabled={!text}
        aria-label={copied ? 'Copiado' : 'Copiar respuesta'}
        title={copied ? 'Copiado' : 'Copiar respuesta'}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {copied ? (
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          ) : (
            <>
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V6a2 2 0 0 1 2-2h8" />
            </>
          )}
        </svg>
      </Button>
    </footer>
  )
}
