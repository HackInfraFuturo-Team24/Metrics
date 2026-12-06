import type { Flow } from '#/lib/flow'
import { ETAPA_LABEL, type Etapa } from '#/lib/stages'
import { StageSvg } from './generative/building'
import { MarkdownText } from './markdown'

const NO_MOTIVE = 'Sin respaldo'
const MAX_RINGS = 3
const CONCLUSION = /\*\*Conclusi[oó]n:?\*\*:?\s*([^\n]+)/

type Ring = {
  nombre: string
  postura: string
  pct: number
  final: number | null
  sin: number
  agentes: number
}

export type Verdict = {
  conclusion: string | null
  rest: string
  answerIndex: number
  rings: Ring[]
  agentes: number | null
  sinRespaldo: number | null
  porSituacion: number | null
  building: { etapa: Etapa; pisos: number | null; nombre: string } | null
}

const percent = (n: number) => `${Math.round(n * 100)} %`

const lastIndex = <T,>(items: T[], test: (item: T) => boolean) => {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i])) return i
  return -1
}

// The verdict is only built when the answer ends with a simulation or a building: plain data answers keep their order.
export function verdictOf(flow: Flow): Verdict | null {
  const answerIndex = lastIndex(flow.shown, (p) => p.type === 'text')
  const answer = answerIndex >= 0 ? flow.shown[answerIndex] : null
  const text = answer?.type === 'text' ? answer.text : ''
  const match = text.match(CONCLUSION)
  const sim =
    flow.shown[
      lastIndex(
        flow.shown,
        (p) => p.type === 'tool-simularProyecto' && p.state === 'output-available',
      )
    ]
  const output =
    sim?.type === 'tool-simularProyecto' &&
    sim.state === 'output-available' &&
    sim.output.error === null
      ? sim.output
      : null
  const building =
    flow.shown[
      lastIndex(
        flow.shown,
        (p) => p.type === 'tool-mostrarEdificio' && p.state === 'output-available',
      )
    ]
  const drawn =
    building?.type === 'tool-mostrarEdificio' && building.state === 'output-available'
      ? building.output
      : null
  if (!output && !drawn) return null
  const rings: Ring[] = (output?.grupos ?? [])
    .map((g) => {
      const share: Record<string, number> = g.rondas[0]?.distribucion ?? {}
      const [postura, pct] = Object.entries(share)
        .filter(([k]) => k !== NO_MOTIVE)
        .reduce<[string, number]>((best, cur) => (cur[1] > best[1] ? cur : best), ['', 0])
      const last: Record<string, number> | undefined =
        g.rondas.length > 1 ? g.rondas[g.rondas.length - 1]?.distribucion : undefined
      return {
        nombre: g.nombre,
        postura,
        pct,
        final: last ? (last[postura] ?? 0) : null,
        sin: share[NO_MOTIVE] ?? 0,
        agentes: g.agentes,
      }
    })
    .filter((r) => r.postura && r.agentes > 0)
    .slice(0, MAX_RINGS)
  return {
    conclusion: match?.[1]?.trim() ?? null,
    rest: match ? text.replace(match[0], '').trim() : text,
    answerIndex,
    rings,
    agentes: output?.agentes ?? null,
    sinRespaldo: output ? (output.sin_motivo ?? 0) : null,
    porSituacion: output?.filtro?.por_situacion ?? null,
    building: drawn ? { etapa: drawn.etapa, pisos: drawn.pisos, nombre: drawn.nombre } : null,
  }
}

export function VerdictCard({ verdict }: { verdict: Verdict }) {
  const { building, rings, conclusion } = verdict
  return (
    <section className="verdict" aria-label="Conclusión">
      {building && (
        <figure className="verdict-building">
          <StageSvg
            etapa={building.etapa}
            pisos={building.pisos ?? undefined}
            label={`${building.nombre}: ${ETAPA_LABEL[building.etapa]}`}
          />
          <figcaption className="small">{ETAPA_LABEL[building.etapa]}</figcaption>
        </figure>
      )}
      <div className="verdict-body">
        <p className="verdict-kicker">
          {rings.length ? 'Lo que decidieron los agentes' : 'Conclusión'}
        </p>
        {conclusion && <MarkdownText text={conclusion} />}
        {rings.length > 0 && (
          <div className="verdict-rings">
            {rings.map((r) => (
              <div className="verdict-ring" key={r.nombre}>
                <b>{percent(r.pct)}</b>
                <span>{r.postura.toLowerCase()}</span>
                <span className="muted small">{r.nombre}</span>
                {r.final !== null && Math.round(r.final * 100) !== Math.round(r.pct * 100) && (
                  <span className="muted small">{percent(r.final)} tras conversar</span>
                )}
                {r.sin >= 0.3 && <span className="muted small">{percent(r.sin)} sin respaldo</span>}
              </div>
            ))}
          </div>
        )}
        {verdict.agentes !== null && (
          <p className="muted small">
            Simulación de {verdict.agentes} agentes
            {verdict.porSituacion
              ? ` · ${verdict.porSituacion} sin pregunta de encuesta sobre el tema, desde su situación`
              : ''}
            {verdict.sinRespaldo ? ` · ${verdict.sinRespaldo} sin respaldo` : ''}
          </p>
        )}
      </div>
    </section>
  )
}
