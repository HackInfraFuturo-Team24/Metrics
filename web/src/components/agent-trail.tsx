import { useState } from 'react'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTitle,
} from '@ui-sdk/react/timeline'
import type { ErrorContext, TraceSpan } from '#/lib/agentic'
import { type Flow, type FlowStep, toolName } from '#/lib/flow'
import { ErrorNotice } from './agentic/error-notice'
import { ThinkingLoader } from './agentic/thinking-loader'
import { Icon, TOOL_GLYPHS } from './icons'
import { InspectorButton } from './inspector'
import { ToolView } from './tools/tool-view'

const seconds = (ms: number) =>
  ms < 1000
    ? `${ms} ms`
    : ms < 60_000
      ? `${(ms / 1000).toFixed(1)} s`
      : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`

function Mark({ state }: { state: FlowStep['state'] }) {
  if (state === 'running') return <span className="spinner" aria-label="En curso" />
  if (state === 'waiting')
    return <span className="trail-mark waiting" aria-label="Esperando aprobación" />
  if (state === 'cancelled') return <span className="trail-mark cancelled" aria-label="Cancelado" />
  if (state === 'failed') return <span className="trail-mark failed" aria-label="Falló" />
  return <span className="trail-mark done" aria-label="Listo" />
}

// The model's thinking can run long (and comes in English): two lines by default, the rest on demand.
function Thought({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  return (
    <button
      type="button"
      className="trail-thought"
      data-open={open || undefined}
      aria-expanded={open}
      onClick={() => setOpen((v) => !v)}
    >
      {text}
    </button>
  )
}

const SIM_TOOLS = new Set(['simularProyecto', 'simularPanel', 'validarConCasosReales'])

function errorContextOf(step: Extract<FlowStep, { kind: 'tool' }>): ErrorContext {
  return SIM_TOOLS.has(toolName(step.part)) ? 'sim' : 'tool'
}

function StepDetail({ step }: { step: FlowStep }) {
  if (step.kind === 'think') return step.text ? <Thought text={step.text} /> : null
  if (step.error)
    return (
      <ErrorNotice
        raw={step.error}
        context={errorContextOf(step)}
        tone={step.state === 'cancelled' ? 'neutral' : undefined}
        compact
      />
    )
  return null
}

function StepTitle({ step, span }: { step: FlowStep; span?: TraceSpan }) {
  const glyph = step.kind === 'think' ? 'spark' : (TOOL_GLYPHS[toolName(step.part)] ?? 'layers')
  const part = step.kind === 'tool' && step.part.state === 'output-available' ? step.part : null
  return (
    <>
      <Icon name={glyph} />
      <span className="trail-step-text">{step.title}</span>
      {span ? <span className="trail-step-ms">{seconds(span.durationMs)}</span> : null}
      {part && !(step.kind === 'tool' && step.error) && (
        <InspectorButton itemKey={step.id} title={step.title} content={<ToolView part={part} />}>
          Ver
        </InspectorButton>
      )}
    </>
  )
}

export function AgentTrail({
  flow,
  running,
  ms,
  spans,
}: {
  flow: Flow
  running: boolean
  ms?: number
  spans?: TraceSpan[]
}) {
  if (!flow.steps.length) return null
  const failed = flow.steps.filter((s) => s.state === 'failed').length
  const waiting = flow.steps.some((s) => s.state === 'waiting')
  const spanById = new Map((spans ?? []).map((s) => [s.id, s]))

  const status = running
    ? 'running'
    : waiting
      ? 'waiting'
      : failed === flow.steps.length
        ? 'failed'
        : 'done'
  const label = running
    ? (flow.current?.title ?? (flow.answer ? 'Escribiendo la respuesta…' : 'Pensando…'))
    : waiting
      ? 'Esperando aprobación para continuar'
      : `${flow.steps.length} ${flow.steps.length === 1 ? 'paso' : 'pasos'}${failed ? ` · ${failed} con error` : ''}`
  const meta = !running && ms ? seconds(ms) : undefined

  return (
    <Collapsible className="trail" data-running={running || undefined}>
      <CollapsibleTrigger className="trail-trigger">
        <ThinkingLoader label={label} status={status} meta={meta} />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <Timeline aria-label="Proceso" className="trail-steps">
          {flow.steps.map((step) => (
            <TimelineItem
              key={step.id}
              className="trail-step"
              status={step.state === 'running' || step.state === 'waiting' ? 'current' : 'complete'}
              data-failed={step.state === 'failed' || undefined}
            >
              <TimelineMarker className="trail-step-mark">
                <Mark state={step.state} />
              </TimelineMarker>
              <TimelineConnector className="trail-step-line" />
              <TimelineTitle className="trail-step-title">
                <StepTitle step={step} span={spanById.get(step.id)} />
              </TimelineTitle>
              <TimelineDescription className="trail-step-body">
                <StepDetail step={step} />
              </TimelineDescription>
            </TimelineItem>
          ))}
        </Timeline>
      </CollapsiblePanel>
    </Collapsible>
  )
}
