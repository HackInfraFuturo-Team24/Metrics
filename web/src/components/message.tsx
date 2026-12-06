import type { ChatMessage } from '#/lib/chat-types'
import { toPlainText } from '#/lib/copy-text'
import { describe, project, type ToolName, type ToolPart, toolName } from '#/lib/flow'
import { AgentTrail } from './agent-trail'
import { ThinkingLoader } from './agentic/thinking-loader'
import { type ApprovalHandler, DecisionInbox } from './agentic/decision-inbox'
import { useChatActions } from './chat-context'
import { SimulationCompare } from './generative/compare'
import { NextSteps } from './generative/next-steps'
import { Icon } from './icons'
import { InspectorButton } from './inspector'
import { MarkdownText } from './markdown'
import { MessageFooter } from './message-footer'
import { ToolView } from './tools/tool-view'
import { VerdictCard, verdictOf } from './verdict'
import { splitLinks } from '#/lib/links'

const INLINE = new Set<ToolName>([
  'simularProyecto',
  'validarConCasosReales',
  'simularPanel',
  'distribucionRespuestas',
  'mostrar',
  'ilustrarProyecto',
  'mostrarEdificio',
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
    case 'tool-fichaDireccion':
      if (part.output.error !== null) return 'Sin ficha'
      return (
        [
          ...part.output.capas.map((c) => `${c.total} ${c.etiqueta.toLowerCase()}`),
          part.output.norma.prc?.length ? 'con plan regulador' : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Nada registrado en el radio'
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

function UserMessage({ message }: { message: ChatMessage }) {
  const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')
  const files = message.parts.filter((p) => p.type === 'file')
  return (
    <div className="msg user">
      {files.length > 0 && (
        <ul className="sent-files">
          {files.map((f, i) => (
            <li key={`${f.filename ?? 'archivo'}-${i}`}>
              {f.mediaType.startsWith('image/') ? (
                <img src={f.url} alt={f.filename ?? 'Imagen adjunta'} />
              ) : (
                <span className="sent-file">
                  <Icon name="file" size={14} />
                  {f.filename ?? 'PDF adjunto'}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div>
        {splitLinks(text).map((piece, i) =>
          'url' in piece ? (
            <a
              key={i}
              className="sent-link"
              href={piece.url}
              target="_blank"
              rel="noreferrer"
              title={piece.url}
            >
              {piece.label}
            </a>
          ) : (
            piece.text
          ),
        )}
      </div>
    </div>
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
  const { lastId, lastQuestion } = useChatActions()
  if (message.role === 'user') return <UserMessage message={message} />
  const flow = project(message.parts)
  const simulation = flow.shown
    .filter((p) => p.type === 'tool-simularProyecto' && p.state === 'output-available')
    .at(-1)
  const simulated =
    simulation?.type === 'tool-simularProyecto' &&
    simulation.state === 'output-available' &&
    simulation.output.error === null
      ? { proyecto: simulation.output.proyecto, pregunta: simulation.output.pregunta }
      : null
  const { createdAt, finishedAt, telemetry } = message.metadata ?? {}
  const renderPart = (part: (typeof flow.shown)[number], i: number) => {
    const key = `${message.id}-${i}`
    if (part.type === 'text') return <MarkdownText key={key} text={part.text} />
    if (!INLINE.has(toolName(part))) return <ResultChip key={key} id={key} part={part} />
    if (
      part.type === 'tool-mostrar' &&
      part.state === 'output-available' &&
      part.output.bloques.length === 0
    )
      return null
    return (
      <section key={key} className={part.type === 'tool-mostrar' ? 'result bare' : 'result'}>
        <ToolView part={part} />
        {part.type === 'tool-simularProyecto' && part.state === 'output-available' && (
          <SimulationCompare callId={part.toolCallId} />
        )}
      </section>
    )
  }
  const verdict = streaming ? null : verdictOf(flow)
  const trail = (
    <AgentTrail
      flow={flow}
      running={streaming}
      ms={telemetry?.totalMs ?? (createdAt && finishedAt ? finishedAt - createdAt : undefined)}
      spans={telemetry?.spans}
    />
  )
  return (
    <div className="msg assistant">
      {!verdict && trail}
      {onApprove &&
        flow.approvals.map((part) => (
          <DecisionInbox
            key={part.toolCallId}
            part={part}
            onRespond={onApprove}
            disabled={streaming}
          />
        ))}
      {verdict ? (
        <>
          <VerdictCard verdict={verdict} />
          {verdict.rest && <MarkdownText text={verdict.rest} />}
          <details className="verdict-details">
            <summary>Cómo llegaron los agentes</summary>
            {trail}
            {flow.shown.map((part, i) => (i === verdict.answerIndex ? null : renderPart(part, i)))}
          </details>
        </>
      ) : (
        flow.shown.map(renderPart)
      )}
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
      {streaming && flow.current && flow.shown.length > 0 && (
        <div className="msg-live">
          <ThinkingLoader label={flow.current.title} status="running" />
        </div>
      )}
      {!streaming && (
        <MessageFooter
          id={message.id}
          text={toPlainText(flow)}
          createdAt={createdAt}
          telemetry={telemetry}
        />
      )}
      {!streaming && message.id === lastId && flow.answer && (
        <NextSteps
          id={message.id}
          pregunta={lastQuestion}
          respuesta={flow.answer}
          simulacion={simulated}
        />
      )}
    </div>
  )
}
