import { useState } from 'react'
import { fold, side } from '#/lib/grounding'
import { useChatActions } from '../chat-context'
import { paint, type Simulation } from '../tools/views'

type Dist = Record<string, number> | undefined
type Rounds = Simulation['rondas']

const NO_MOTIVE = 'Sin respaldo'
const percent = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 0 })

const stances = (s: Simulation) => s.opciones.filter((o) => o !== NO_MOTIVE)

const comparable = (a: Simulation, b: Simulation) =>
  fold(a.pregunta) === fold(b.pregunta) &&
  stances(a).length === stances(b).length &&
  stances(a).every((o) => stances(b).includes(o))

const net = (d: Dist) =>
  Object.entries(d ?? {}).reduce(
    (sum, [option, share]) =>
      sum + (side(option) === 'apoya' ? share : side(option) === 'rechaza' ? -share : 0),
    0,
  )

function Stack({ d, options, label }: { d: Dist; options: string[]; label: string }) {
  return (
    <span className="cmp-stack" aria-label={label}>
      {options.map((o) =>
        (d?.[o] ?? 0) > 0 ? (
          <i
            key={o}
            title={`${label} · ${o} ${percent.format(d?.[o] ?? 0)}`}
            style={{ width: `${(d?.[o] ?? 0) * 100}%`, background: paint(o, options) }}
          />
        ) : null,
      )}
    </span>
  )
}

function Row({
  name,
  before,
  after,
  options,
  at,
}: {
  name: string
  before: Rounds
  after: Rounds
  options: string[]
  at: 'inicio' | 'final'
}) {
  const pick = (r: Rounds) => (at === 'inicio' ? r[0] : r.at(-1))?.distribucion
  const delta = Math.round((net(pick(after)) - net(pick(before))) * 100)
  return (
    <li className="cmp-row">
      <span className="cmp-name">{name}</span>
      <span className="cmp-bars">
        <Stack d={pick(before)} options={options} label="Antes" />
        <Stack d={pick(after)} options={options} label="Ahora" />
      </span>
      <span className="cmp-delta" data-dir={delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}>
        {delta > 0 ? '+' : ''}
        {delta} pts
      </span>
    </li>
  )
}

export function SimulationCompare({ callId }: { callId: string }) {
  const { simulations } = useChatActions()
  const [at, setAt] = useState<'inicio' | 'final'>('inicio')
  const index = simulations.findIndex((s) => s.callId === callId)
  const before = index > 0 ? simulations[index - 1].output : null
  const after = index >= 0 ? simulations[index].output : null
  if (!before || !after || !comparable(before, after)) return null
  const options = [...new Set([...before.opciones, ...after.opciones])]
  const groups = after.grupos.flatMap((g) => {
    const match = before.grupos.find((b) => b.nombre === g.nombre)
    return match ? [{ name: g.nombre, before: match.rondas, after: g.rondas }] : []
  })
  const conversed = before.rondasTotal > 0 && after.rondasTotal > 0
  return (
    <section className="cmp" aria-label="Comparación con la simulación anterior">
      <header className="cmp-head">
        <span className="gen-badge">Simulación</span>
        <strong>Qué cambió respecto de la simulación anterior</strong>
        {conversed && (
          <fieldset className="cmp-toggle">
            <legend className="sr-only">Momento</legend>
            <button type="button" aria-pressed={at === 'inicio'} onClick={() => setAt('inicio')}>
              Opinión inicial
            </button>
            <button type="button" aria-pressed={at === 'final'} onClick={() => setAt('final')}>
              Tras conversar
            </button>
          </fieldset>
        )}
      </header>
      <dl className="cmp-versions">
        <dt>Antes</dt>
        <dd>{before.proyecto}</dd>
        <dt>Ahora</dt>
        <dd>{after.proyecto}</dd>
      </dl>
      <ul className="cmp-rows">
        <Row name="Todos" before={before.rondas} after={after.rondas} options={options} at={at} />
        {groups.map((g) => (
          <Row key={g.name} {...g} options={options} at={at} />
        ))}
      </ul>
      <p className="cmp-note">
        Barra de arriba: antes; de abajo: ahora. Puntos = cambio en apoyo neto (apoyan menos
        rechazan).
      </p>
    </section>
  )
}
