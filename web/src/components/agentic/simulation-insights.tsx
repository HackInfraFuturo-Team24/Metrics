import { Button } from '@ui-sdk/react/button'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import { useState } from 'react'
import { formatUsd, type SimEvent, type SimTelemetry } from '#/lib/agentic'

type StageState = 'done' | 'running' | 'pending' | 'warn'

export function SimulationInsights({
  fase,
  ronda,
  rondasTotal,
  explicando,
  opciones,
  inicio,
  final,
  cambiaron,
  agentes,
  conValores,
  valoresCount,
  calibrado,
  eventos,
  telemetria,
}: {
  fase: 'panel' | 'rondas' | 'lista'
  ronda: number
  rondasTotal: number
  explicando: boolean
  opciones: string[]
  inicio?: Record<string, number>
  final?: Record<string, number>
  cambiaron: number
  agentes: number
  conValores: number
  valoresCount: number
  calibrado: boolean
  eventos?: SimEvent[]
  telemetria?: SimTelemetry
}) {
  const [copied, setCopied] = useState(false)

  const stages: { id: string; label: string; detail: string; state: StageState }[] = [
    {
      id: 'panel',
      label: 'Panel territorial',
      detail: `${agentes} agentes`,
      state: 'done',
    },
    {
      id: 'cross',
      label: 'Cruce encuestas',
      detail: valoresCount
        ? conValores > 0
          ? `${conValores}/${agentes}`
          : 'Solo perfil CASEN'
        : 'Sin cruce',
      state: valoresCount > 0 && conValores === 0 ? 'warn' : 'done',
    },
    {
      id: 'rounds',
      label: 'Rondas SubQ',
      detail: ronda < 0 ? 'Pendiente' : `${Math.min(ronda, rondasTotal)}/${rondasTotal}`,
      state: fase === 'lista' ? 'done' : fase === 'rondas' ? 'running' : 'pending',
    },
    {
      id: 'reasons',
      label: 'Razones Haiku',
      detail: explicando ? 'Generando…' : ronda >= 0 ? 'Listas' : 'Pendiente',
      state: explicando ? 'running' : ronda >= 0 ? 'done' : 'pending',
    },
    {
      id: 'cal',
      label: 'Calibración',
      detail: valoresCount ? (calibrado ? 'Medida' : 'En curso…') : 'N/A',
      state: !valoresCount ? 'done' : calibrado ? 'done' : 'running',
    },
  ]

  const deltas =
    inicio && final && ronda >= 1
      ? opciones.map((op) => ({
          opcion: op,
          antes: inicio[op] ?? 0,
          despues: final[op] ?? 0,
          pp: ((final[op] ?? 0) - (inicio[op] ?? 0)) * 100,
        }))
      : []

  const copyEvents = () => {
    if (!eventos?.length) return
    void navigator.clipboard
      .writeText(JSON.stringify({ telemetria, eventos }, null, 2))
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      })
  }

  return (
    <div className="sim-insights">
      <ol className="handoff-strip" aria-label="Flujo de agentes">
        {stages.map((stage) => (
          <li key={stage.id} className="handoff-node" data-state={stage.state}>
            <span className="handoff-dot" aria-hidden="true" />
            <span className="handoff-name">{stage.label}</span>
            <span className="handoff-detail">{stage.detail}</span>
          </li>
        ))}
      </ol>

      {deltas.length > 0 ? (
        <div className="change-summary">
          <div className="change-head">
            <span className="small">
              <b>Qué se movió</b> (ronda 0 → {ronda})
            </span>
            <span className="muted small">
              {cambiaron} de {agentes} agentes cambiaron (
              {Math.round((cambiaron / (agentes || 1)) * 100)}
              %)
            </span>
          </div>
          <div className="change-chips">
            {deltas.map((d) => (
              <span
                key={d.opcion}
                className="change-chip"
                data-dir={d.pp > 0.2 ? 'up' : d.pp < -0.2 ? 'down' : 'flat'}
              >
                {d.opcion}{' '}
                <b>
                  {d.pp > 0 ? '+' : ''}
                  {d.pp.toFixed(1)} pp
                </b>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {telemetria ? (
        <div className="sim-telemetry-bar small muted">
          <span>Semilla #{telemetria.semilla}</span>
          <span>· {telemetria.llamadas_subq} SubQ</span>
          {telemetria.llamadas_haiku > 0 ? <span>· {telemetria.llamadas_haiku} Haiku</span> : null}
          {telemetria.reintentos > 0 ? <span>· {telemetria.reintentos} reintentos</span> : null}
          {telemetria.sin_respuesta > 0 ? (
            <span>· {telemetria.sin_respuesta} sin respuesta (fuera del denominador)</span>
          ) : null}
          <span>· {formatUsd(telemetria.costo_estimado_usd)} est.</span>
          {telemetria.cancelada ? <span className="pill negative">Cancelada</span> : null}
        </div>
      ) : null}

      {eventos && eventos.length > 0 ? (
        <Collapsible className="event-log">
          <CollapsibleTrigger className="trail-detail-trigger small">
            Registro de eventos ({eventos.length})
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <div className="event-log-head">
              <span className="muted small">Append-only event log (event sourcing)</span>
              <Button className="event-copy" onClick={copyEvents}>
                {copied ? 'Copiado' : 'Copiar JSON'}
              </Button>
            </div>
            <ol className="event-list">
              {eventos.map((ev) => (
                <li key={ev.seq} className="event-row">
                  <span className="event-time">+{(ev.at / 1000).toFixed(1)}s</span>
                  <span className="event-kind">{ev.kind}</span>
                  <span className="event-label">{ev.label}</span>
                </li>
              ))}
            </ol>
          </CollapsiblePanel>
        </Collapsible>
      ) : null}
    </div>
  )
}
