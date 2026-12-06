import { useState } from 'react'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import { InspectorButton } from './inspector'
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTitle,
} from '@ui-sdk/react/timeline'
import { type Flow, type FlowStep, toolName } from '#/lib/flow'
import { Icon, TOOL_GLYPHS } from './icons'
import { ToolView } from './tools/tool-view'

const seconds = (ms: number) =>
  ms < 60_000
    ? `${Math.max(1, Math.round(ms / 1000))} s`
    : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`

function Mark({ state }: { state: FlowStep['state'] }) {
  if (state === 'running') return <span className="spinner" aria-label="En curso" />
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

function StepDetail({ step }: { step: FlowStep }) {
  if (step.kind === 'think') return step.text ? <Thought text={step.text} /> : null
  if (step.error) return <p className="trail-error">{step.error}</p>
  return null
}

function StepTitle({ step }: { step: FlowStep }) {
  const glyph = step.kind === 'think' ? 'spark' : (TOOL_GLYPHS[toolName(step.part)] ?? 'layers')
  const part = step.kind === 'tool' && step.part.state === 'output-available' ? step.part : null
  return (
    <>
      <Icon name={glyph} />
      <span className="trail-step-text">{step.title}</span>
      {part && !(step.kind === 'tool' && step.error) && (
        <InspectorButton itemKey={step.id} title={step.title} content={<ToolView part={part} />}>
          Ver
        </InspectorButton>
      )}
    </>
  )
}

export function AgentTrail({ flow, running, ms }: { flow: Flow; running: boolean; ms?: number }) {
  if (!flow.steps.length) return null
  const failed = flow.steps.filter((s) => s.state === 'failed').length
  const label = running
    ? (flow.current?.title ?? (flow.answer ? 'Escribiendo la respuesta…' : 'Pensando…'))
    : `${flow.steps.length} ${flow.steps.length === 1 ? 'paso' : 'pasos'}${failed ? ` · ${failed} con error` : ''}${ms ? ` · ${seconds(ms)}` : ''}`
  return (
    <Collapsible className="trail" data-running={running || undefined}>
      <CollapsibleTrigger className="trail-trigger">
        <Mark state={running ? 'running' : failed === flow.steps.length ? 'failed' : 'done'} />
        <span className="trail-label">{label}</span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <Timeline aria-label="Proceso" className="trail-steps">
          {flow.steps.map((step) => (
            <TimelineItem
              key={step.id}
              className="trail-step"
              status={step.state === 'running' ? 'current' : 'complete'}
              data-failed={step.state === 'failed' || undefined}
            >
              <TimelineMarker className="trail-step-mark">
                <Mark state={step.state} />
              </TimelineMarker>
              <TimelineConnector className="trail-step-line" />
              <TimelineTitle className="trail-step-title">
                <StepTitle step={step} />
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
