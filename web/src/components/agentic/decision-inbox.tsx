import { Button } from '@ui-sdk/react/button'
import { estimateSimulationBudget, formatUsd, QUICK_PANEL } from '#/lib/agentic'
import type { ToolPart } from '#/lib/flow'
import { toolName } from '#/lib/flow'
import { SurveyBadge } from './survey-badge'

export type ApprovalHandler = (args: {
  id: string
  approved: boolean
  reason?: string
}) => void | PromiseLike<void>

type SimInput = {
  proyecto?: string
  comuna?: string
  contraste?: string
  lat?: number
  lon?: number
  agentes?: number
  rondas?: number
  explicar?: number
  valores?: { encuesta: string; variable: string }[]
  semilla?: number
}

type BacktestInput = {
  agentes?: number
  rondas?: number
  forzar?: boolean
}

const fmtSeconds = (s: number) =>
  s < 60 ? `~${s} s` : `~${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`

export function DecisionInbox({
  part,
  onRespond,
  disabled,
}: {
  part: ToolPart
  onRespond: ApprovalHandler
  disabled?: boolean
}) {
  if (
    part.state !== 'approval-requested' &&
    part.state !== 'approval-responded' &&
    part.state !== 'output-denied'
  ) {
    return null
  }
  const name = toolName(part)
  const isSim = name === 'simularProyecto'
  const isBacktest = name === 'validarConCasosReales'
  const asked = (isSim ? (part.input ?? {}) : {}) as SimInput
  // The server runs the quick panel whatever the model wrote, so the card shows what actually runs.
  const quick =
    'reason' in part.approval && part.approval.reason?.startsWith(QUICK_PANEL.approved) === true
  const sim: SimInput = quick
    ? {
        ...asked,
        agentes: QUICK_PANEL.agentes,
        rondas: Math.min(asked.rondas ?? 2, QUICK_PANEL.rondas),
      }
    : asked
  const bt = (isBacktest ? (part.input ?? {}) : {}) as BacktestInput

  const budget = isSim
    ? estimateSimulationBudget({
        agentes: sim.agentes ?? 200,
        rondas: sim.rondas ?? 2,
        explicar: sim.agentes ?? 200,
        valoresCount: sim.valores?.length ?? 0,
        grupos: 1,
      })
    : isBacktest
      ? estimateSimulationBudget({
          agentes: bt.agentes ?? 100,
          rondas: bt.rondas ?? 2,
          explicar: 0,
          valoresCount: 0,
          casos: 5,
        })
      : null

  const status =
    part.state === 'approval-requested'
      ? 'pending'
      : part.state === 'output-denied' || !part.approval.approved
        ? 'denied'
        : 'approved'

  return (
    <section className="decision-card" data-status={status} aria-label="Aprobación requerida">
      <header className="decision-head">
        <span className="decision-badge" data-status={status}>
          {status === 'pending'
            ? 'Aprobación requerida'
            : status === 'approved'
              ? 'Aprobado'
              : 'Rechazado'}
        </span>
        <span className="decision-tool">{name}</span>
      </header>

      <div className="decision-body">
        {isSim ? (
          <>
            <p className="decision-title">{sim.proyecto ?? 'Simulación de proyecto'}</p>
            <p className="muted small">
              {sim.comuna ?? 'RM'}
              {sim.contraste ? ` vs ${sim.contraste}` : ''}
              {sim.lat !== undefined && sim.lon !== undefined
                ? ` · ${sim.lat.toFixed(4)}, ${sim.lon.toFixed(4)}`
                : ''}
              {' · '}
              {sim.agentes ?? 200} agentes · {sim.rondas ?? 2} rondas
              {sim.valores?.length ? ` · ${sim.valores.length} variables de encuesta` : ''}
            </p>
            {sim.valores && sim.valores.length > 0 ? (
              <div className="decision-tags">
                {sim.valores.map((v) => (
                  <span key={`${v.encuesta}-${v.variable}`} className="decision-chip">
                    <SurveyBadge label={v.encuesta} /> · {v.variable}
                  </span>
                ))}
              </div>
            ) : null}
          </>
        ) : isBacktest ? (
          <>
            <p className="decision-title">Validación contra 5 votaciones reales de Santiago</p>
            <p className="muted small">
              {bt.agentes ?? 100} agentes por caso · {bt.rondas ?? 2} rondas
              {bt.forzar ? ' · ignorando caché' : ' · usa caché si existe una ejecución reciente'}
            </p>
          </>
        ) : (
          <p className="decision-title">
            {'requestReason' in part.approval && part.approval.requestReason
              ? part.approval.requestReason
              : `Ejecutar ${name}`}
          </p>
        )}

        {budget ? (
          <dl className="decision-metrics">
            <div>
              <dt>Llamadas SubQ</dt>
              <dd>{budget.subqCalls.toLocaleString('es-CL')}</dd>
            </div>
            <div>
              <dt>Llamadas Haiku</dt>
              <dd>{budget.haikuCalls.toLocaleString('es-CL')}</dd>
            </div>
            <div>
              <dt>Tiempo est.</dt>
              <dd>{fmtSeconds(budget.estimatedSeconds)}</dd>
            </div>
            <div>
              <dt>Costo est.</dt>
              <dd>{formatUsd(budget.estimatedCostUsd)}</dd>
            </div>
          </dl>
        ) : null}
      </div>

      {part.state === 'approval-requested' ? (
        <footer className="decision-actions">
          <Button
            className="decision-btn primary"
            disabled={disabled}
            onClick={() => void onRespond({ id: part.approval.id, approved: true })}
          >
            Aprobar y ejecutar
          </Button>
          {isSim && (sim.agentes ?? 200) > QUICK_PANEL.agentes ? (
            <Button
              className="decision-btn"
              disabled={disabled}
              onClick={() =>
                void onRespond({
                  id: part.approval.id,
                  approved: false,
                  reason: QUICK_PANEL.reason,
                })
              }
            >
              Panel rápido (60)
            </Button>
          ) : null}
          <Button
            className="decision-btn ghost"
            disabled={disabled}
            onClick={() =>
              void onRespond({
                id: part.approval.id,
                approved: false,
                reason: 'Cancelado por el usuario antes de ejecutar.',
              })
            }
          >
            Cancelar
          </Button>
        </footer>
      ) : (
        <p className="muted small decision-resolution">
          {'reason' in part.approval && part.approval.reason
            ? part.approval.reason
            : status === 'approved'
              ? 'Ejecución autorizada.'
              : 'Ejecución cancelada.'}
        </p>
      )}
    </section>
  )
}
