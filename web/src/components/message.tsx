import type { ChatMessage } from '#/lib/chat-types'
import { toPlainText } from '#/lib/copy-text'
import { describe, project, type ToolName, type ToolPart, toolName } from '#/lib/flow'
import { AgentTrail } from './agent-trail'
import { type ApprovalHandler, DecisionInbox } from './agentic/decision-inbox'
import { InspectorButton } from './inspector'
import { MarkdownText } from './markdown'
import { MessageFooter } from './message-footer'
import { ToolView } from './tools/tool-view'

const INLINE = new Set<ToolName>([
  'simularProyecto',
  'validarConCasosReales',
  'simularPanel',
  'distribucionRespuestas',
])

function summary(part: ToolPart): string {
  if (part.state !== 'output-available') return 'Cargando…'
  switch (part.type) {
    case 'tool-entornoDePunto':
      return part.output.capas
        .filter((c) => c.total > 0)
        .map((c) => `${c.total} ${c.capa.toLowerCase()}`)
        .join(' · ')
    case 'tool-acuiferoEnPunto':
      return (
        part.output.acuiferos.map((a) => `${a.shac}: ${a.estado}`).join(' · ') || 'Sin acuífero'
      )
    default:
      return 'Ver detalle'
  }
}

function ResultChip({ part, id }: { part: ToolPart; id: string }) {
  const title = describe(toolName(part), (part.input ?? {}) as Record<string, unknown>)
  return (
    <InspectorButton itemKey={id} title={title} content={<ToolView part={part} />}>
      <span className="chip-title">{title}</span>
      <span className="chip-summary">{summary(part)}</span>
    </InspectorButton>
  )
}

export function Message({
  message,
  streaming,
  onApprove,
}: {
  message: ChatMessage
  streaming: boolean
  onApprove?: ApprovalHandler
}) {
  if (message.role === 'user') {
    const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')
    return (
      <div className="msg user">
        <div>{text}</div>
      </div>
    )
  }
  const flow = project(message.parts)
  const { createdAt, finishedAt, telemetry } = message.metadata ?? {}
  return (
    <div className="msg assistant">
      <AgentTrail
        flow={flow}
        running={streaming}
        ms={telemetry?.totalMs ?? (createdAt && finishedAt ? finishedAt - createdAt : undefined)}
        spans={telemetry?.spans}
      />
      {onApprove &&
        flow.approvals.map((part) => (
          <DecisionInbox
            key={part.toolCallId}
            part={part}
            onRespond={onApprove}
            disabled={streaming}
          />
        ))}
      {flow.shown.map((part, i) => {
        const key = `${message.id}-${i}`
        if (part.type === 'text') return <MarkdownText key={key} text={part.text} />
        if (!INLINE.has(toolName(part))) return <ResultChip key={key} id={key} part={part} />
        return (
          <section key={key} className="result">
            <ToolView part={part} />
          </section>
        )
      })}
      {flow.sources.length > 0 && (
        <InspectorButton
          itemKey={`${message.id}-sources`}
          title="Fuentes web consultadas"
          content={
            <>
              <p className="muted small">No verificadas por Metrics: revisa cada enlace.</p>
              <ul className="places small">
                {flow.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.title ?? s.url}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          }
        >
          <span className="pill web">Fuente web</span>
          <span className="chip-summary">
            {flow.sources.length} {flow.sources.length === 1 ? 'enlace' : 'enlaces'} consultados
          </span>
        </InspectorButton>
      )}
      {!streaming && (
        <MessageFooter
          id={message.id}
          text={toPlainText(flow)}
          createdAt={createdAt}
          telemetry={telemetry}
        />
      )}
    </div>
  )
}
