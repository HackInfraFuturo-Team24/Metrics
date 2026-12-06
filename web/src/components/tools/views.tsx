import { useId, useState } from 'react'
import { DonutChart } from '#/components/agentic/donut-chart'
import { ErrorNotice } from '#/components/agentic/error-notice'
import { FilterChips } from '#/components/agentic/filter-chips'
import { GroupedBar } from '#/components/agentic/grouped-bar'
import { SimulationInsights } from '#/components/agentic/simulation-insights'
import { SurveyBadge } from '#/components/agentic/survey-badge'
import type { ToolOutput } from '#/lib/chat-types'
import { Icon } from '../icons'
import { InspectorButton, useInspector } from '../inspector'

const number = new Intl.NumberFormat('es-CL')
const percent = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 1 })

function Source({ url }: { url: string | null | undefined }) {
  if (!url) return null
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '')
    } catch {
      return url
    }
  })()
  return (
    <a className="source" href={url} target="_blank" rel="noreferrer">
      ↗ {host}
    </a>
  )
}

export function CatalogView({ output }: { output: ToolOutput<'catalogoDatos'> }) {
  return (
    <ul className="catalog">
      {output.tablas.map((t) => (
        <li key={`${t.schema}.${t.name}`}>
          <div>
            <code>
              {t.schema === 'public' ? '' : `${t.schema}.`}
              {t.name}
            </code>
            {t.description && <p>{t.description}</p>}
          </div>
          <span className="muted">
            {t.kind === 'vista'
              ? 'vista'
              : t.rows === null
                ? 'tabla'
                : `${number.format(t.rows)} filas`}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function QuestionsView({ output }: { output: ToolOutput<'buscarPreguntas'> }) {
  if (!output.preguntas.length) return <p className="muted">Sin preguntas para «{output.texto}».</p>
  return (
    <ul className="questions">
      {output.preguntas.map((q) => (
        <li key={`${q.encuesta}-${q.edicion}-${q.variable}`}>
          <div className="question-head">
            <span className="badge">
              <SurveyBadge label={q.encuesta} />
            </span>
            <code>{q.variable}</code>
            {q.edicion && <span className="muted">{q.edicion}</span>}
            {!q.tabla_respuestas && <span className="muted">· sin microdatos</span>}
          </div>
          <p>{q.pregunta}</p>
          {q.etiquetas && <Alternatives labels={Object.values(q.etiquetas)} />}
        </li>
      ))}
    </ul>
  )
}

function Alternatives({ labels }: { labels: string[] }) {
  const shown = labels.slice(0, 8)
  return (
    <p className="alternatives">
      <span>Alternativas:</span> {shown.join(' · ')}
      {labels.length > shown.length ? ` · y ${labels.length - shown.length} más` : ''}
    </p>
  )
}

export function DistributionView({ output }: { output: ToolOutput<'distribucionRespuestas'> }) {
  const max = Math.max(...output.respuestas.map((r) => r.pct), 0.0001)
  const useDonut = output.respuestas.length >= 2 && output.respuestas.length <= 6
  return (
    <div className="distribution">
      {output.pregunta && <p className="lede">{output.pregunta}</p>}
      {useDonut ? (
        <DonutChart
          slices={output.respuestas.map((r) => ({ label: r.valor, value: r.pct }))}
          totalLabel="respuestas"
          totalDisplay={number.format(output.total)}
          format={(v) => percent.format(v)}
          ariaLabel={output.pregunta ?? `Distribución ${output.encuesta}`}
        />
      ) : (
        <ul>
          {output.respuestas.map((r) => (
            <li key={r.valor}>
              <span>{r.valor}</span>
              <span className="bar">
                <i style={{ width: `${(r.pct / max) * 100}%` }} />
              </span>
              <em>{percent.format(r.pct)}</em>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">
        <SurveyBadge label={output.encuesta} />
        {output.edicion ? ` ${output.edicion}` : ''}
        {output.comuna ? ` · ${output.comuna}` : ''} · {number.format(output.total)} respuestas ·{' '}
        {output.ponderada ? 'porcentajes ponderados' : 'sin ponderar'}{' '}
        <Source url={output.fuente_url} />
      </p>
    </div>
  )
}

const STATUS_TONE: Record<string, string> = {
  'Zona de Prohibicion': 'negative',
  'Area de Restriccion': 'warning',
  Abierto: 'positive',
}

export function AquiferView({ output }: { output: ToolOutput<'acuiferoEnPunto'> }) {
  if (!output.acuiferos.length)
    return <p className="muted">El punto no cae en ningún acuífero cargado.</p>
  return (
    <div className="facts">
      {output.acuiferos.map((a) => (
        <div className="fact" key={a.cod_shac}>
          <span className={`pill ${STATUS_TONE[a.estado] ?? ''}`}>{a.estado}</span>
          <b>{a.shac}</b>
          <span className="muted small">
            {a.cod_shac}
            {a.resolucion_dga ? ` · Res. inicial DGA ${a.resolucion_dga}` : ''}
            {a.fecha_resolucion ? ` (${a.fecha_resolucion})` : ''}
          </span>
          {a.modificaciones ? (
            <span className="muted small">Modificaciones: {a.modificaciones}</span>
          ) : null}
          {a.referencia || a.tipo_estudio ? (
            <span className="muted small">
              {[a.tipo_estudio, a.referencia].filter(Boolean).join(' · ')}
            </span>
          ) : null}
          <span className="muted small">
            {output.lugar ?? `${output.lat}, ${output.lon}`} <Source url={a.fuente_url} />
          </span>
        </div>
      ))}
    </div>
  )
}

export function TableView({ output }: { output: ToolOutput<'consultarTabla'> }) {
  if (output.error) return <ErrorNotice raw={output.error} context="tool" />
  return (
    <div className="table-wrap">
      {output.descripcion && <p className="lede">{output.descripcion}</p>}
      <table>
        <thead>
          <tr>
            {output.columnas.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {output.filas.map((row, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- rows have no stable id across tables
            <tr key={i}>
              {row.map((cell, j) => (
                // oxlint-disable-next-line react/no-array-index-key -- cells are positional
                <td key={j}>{cell ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        {output.tabla}
        {output.filasTotales === null ? '' : ` · ~${number.format(output.filasTotales)} filas`}
      </p>
    </div>
  )
}

export function ProjectsView({ output }: { output: ToolOutput<'buscarProyectos'> }) {
  const [statuses, setStatuses] = useState<string[]>([])
  if (!output.proyectos.length) return <p className="muted">Sin proyectos con esos criterios.</p>
  const counts = new Map<string, number>()
  for (const p of output.proyectos) {
    const key = p.estado_rca || 'Sin estado'
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const statusOptions = [...counts.entries()].map(([value, count]) => ({
    value,
    label: value,
    count,
  }))
  const showFilters = output.proyectos.length >= 4 && statusOptions.length >= 2
  const selected = new Set(statuses)
  const visible =
    statuses.length === 0
      ? output.proyectos
      : output.proyectos.filter((p) => selected.has(p.estado_rca || 'Sin estado'))
  return (
    <div className="projects-view">
      {showFilters ? (
        <FilterChips
          options={statusOptions}
          value={statuses}
          onValueChange={setStatuses}
          all="Todos"
          aria-label="Filtrar proyectos por estado RCA"
        />
      ) : null}
      <ul className="questions">
        {visible.map((p) => (
          <li key={`${p.nombre}-${p.fecha_rca}`}>
            <div className="question-head">
              {p.estado_rca && <span className="pill">{p.estado_rca}</span>}
              {p.comunas && <span className="muted">{p.comunas}</span>}
              {p.fecha_rca && <span className="muted">· RCA {p.fecha_rca}</span>}
            </div>
            <p>
              <b>{p.nombre}</b>
            </p>
            <p className="muted small">
              {[
                p.titular,
                p.tipologia,
                p.inversion_usd ? `US$ ${number.format(p.inversion_usd)}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              <Source url={p.fuente_url} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SurroundingsView({ output }: { output: ToolOutput<'entornoDePunto'> }) {
  return (
    <div className="surroundings">
      <p className="lede">
        {output.lugar ?? `${output.lat}, ${output.lon}`} · radio {number.format(output.radio_m)} m
      </p>
      <div className="facts">
        {output.capas.map((c) => (
          <div className="fact" key={c.capa}>
            <span className="muted small">{c.capa}</span>
            <b>{number.format(c.total)}</b>
            {c.extra && <span className="muted small">{c.extra}</span>}
            {c.cercanos.length > 0 && (
              <span className="muted small">
                Más cerca: {c.cercanos[0].nombre} (~{number.format(c.cercanos[0].m)} m)
              </span>
            )}
          </div>
        ))}
      </div>
      {(output.zonas.length > 0 || output.riesgos.length > 0) && (
        <div className="options zoning">
          {output.zonas.map((z) => (
            <span key={`z-${z.zona}-${z.nombre}`}>
              PRMS {z.zona ?? ''} {z.nombre ?? z.uso_preferente ?? ''}
            </span>
          ))}
          {output.riesgos.map((r) => (
            <span key={`r-${r.nombre}`} className="risk">
              Riesgo: {r.nombre ?? r.norma}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function SimulationView({ output }: { output: ToolOutput<'simularPanel'> }) {
  if (output.error || !output.opciones) return <ErrorNotice raw={output.error} context="sim" />
  const { opciones, ejemplos = [], fallas = [] } = output
  return (
    <div className="simulation">
      <p className="lede">
        <span className="pill sim">Simulación</span> {output.modelo} · {output.respondieron} de{' '}
        {output.agentes} agentes · aciertos {output.aciertos}/{output.respondieron}
      </p>
      <p className="muted small">{output.pregunta}</p>
      <GroupedBar
        categories={opciones.map((o) => o.valor)}
        series={[
          { name: 'Simulado', values: opciones.map((o) => o.simulado), color: 'var(--brand)' },
          {
            name: 'Real (las mismas personas)',
            values: opciones.map((o) => o.real),
            color: 'color-mix(in srgb, var(--ink) 38%, var(--bg))',
          },
        ]}
        showDelta
        label={output.pregunta ?? 'Comparación simulado contra real'}
      />
      {ejemplos.length > 0 && (
        <ul className="examples">
          {ejemplos.map((e) => (
            <li key={e.perfil}>
              <span className="muted small">{e.perfil}</span>
              <span className="small">
                Real: <b>{e.real}</b> · Agente: <b>{e.simulado ?? 'sin respuesta válida'}</b>
              </span>
            </li>
          ))}
        </ul>
      )}
      {fallas.length > 0 && (
        <ErrorNotice raw={fallas.join(' · ')} context="sim" tone="warn" compact />
      )}
    </div>
  )
}

const STANCE_COLORS: Record<string, string> = {
  'Apoya mucho': 'var(--positive)',
  Apoya: 'color-mix(in srgb, var(--positive) 55%, white)',
  'Le da lo mismo': '#d4d4d8',
  Rechaza: 'color-mix(in srgb, var(--negative) 60%, white)',
  'Rechaza mucho': 'var(--negative)',
  'Sin respaldo': '#a1a1aa',
}

export type Simulation = Extract<ToolOutput<'simularProyecto'>, { error: null }>

const PALETTE = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#64748b']
// Options the chat writes itself («Lo acepta a regañadientes») get a color from what they mean, so a rejection is
// never painted green just because of its position in the list.
const SENSE: [RegExp, string][] = [
  [/dejar[ií]a|evad|protest|muy en contra|rechaza mucho/i, 'var(--negative)'],
  [/rechaz|en contra|desacuerdo|no lo acepta/i, 'color-mix(in srgb, var(--negative) 60%, white)'],
  [/rega[ñn]adientes|con dudas|condici|depende|pero/i, 'var(--warning)'],
  [/indiferente|lo mismo|no sabe|ni de acuerdo/i, '#d4d4d8'],
  [/sin problema|apoya mucho|muy de acuerdo|totalmente/i, 'var(--positive)'],
  [
    /acepta|apoy|a favor|de acuerdo|seguir|pagar/i,
    'color-mix(in srgb, var(--positive) 55%, white)',
  ],
]

export const colorFor = (option: string | null, options: string[]) =>
  !option
    ? '#a1a1aa'
    : (STANCE_COLORS[option] ??
      SENSE.find(([re]) => re.test(option))?.[1] ??
      PALETTE[Math.max(options.indexOf(option), 0) % PALETTE.length])

// Bars and legend hatch «Sin respaldo» so it never reads as one more grey stance; map dots need a solid fill.
export const paint = (option: string, options: string[]) =>
  option === 'Sin respaldo'
    ? 'repeating-linear-gradient(135deg, #a1a1aa 0 2px, #f4f4f5 2px 5px)'
    : colorFor(option, options)

function StanceBar({
  distribucion,
  options,
}: {
  distribucion?: Record<string, number>
  options: string[]
}) {
  if (!distribucion) return <div className="stack skeleton" />
  return (
    <div className="stack">
      {options.map((stance) =>
        (distribucion[stance] ?? 0) > 0 ? (
          <i
            key={stance}
            title={`${stance} ${percent.format(distribucion[stance])}`}
            style={{
              width: `${distribucion[stance] * 100}%`,
              background: paint(stance, options),
            }}
          />
        ) : null,
      )}
    </div>
  )
}

const PX_PER_M = 0.132
const toMap = (x: number, y: number) => {
  const d = Math.hypot(x, y)
  const r = d <= 1000 ? d * PX_PER_M : 132 + Math.min(Math.log(d / 1000) / Math.log(6), 1) * 30
  const k = d ? r / d : 0
  return [x * k, -y * k] as const
}

type Toast = { id: number; quien: string; donde: string; postura: string }

const NEAR_RADIUS = 300 * PX_PER_M
const FAR_RADIUS = 132

// A ring takes the color of the stance that leads in it; the tint grows toward the arc so the ring reads as an area.
function RingTint({
  id,
  color,
  inner,
  outer,
}: {
  id: string
  color: string
  inner: number
  outer: number
}) {
  return (
    <>
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={outer}>
        <stop offset={inner / outer} stopColor={color} stopOpacity="0.04" />
        <stop offset="0.82" stopColor={color} stopOpacity="0.12" />
        <stop offset="1" stopColor={color} stopOpacity="0.24" />
      </radialGradient>
      <path
        className="map-tint"
        fill={`url(#${id})`}
        fillRule="evenodd"
        d={`M${outer},0a${outer},${outer} 0 1,0 ${-2 * outer},0a${outer},${outer} 0 1,0 ${2 * outer},0z${
          inner
            ? `M${inner},0a${inner},${inner} 0 1,0 ${-2 * inner},0a${inner},${inner} 0 1,0 ${2 * inner},0z`
            : ''
        }`}
      />
    </>
  )
}

function ProjectMap({
  puntos,
  mapa,
  options,
  selected,
  onSelect,
  tints,
  toasts,
}: Pick<Simulation, 'puntos' | 'mapa'> & {
  options: string[]
  selected: number | null
  onSelect: (id: number) => void
  tints: { near: string | null; far: string | null }
  toasts: Toast[]
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const latest = toasts[0]?.id ?? null
  return (
    <figure className="sim-map">
      <div className="sim-map-frame">
        <svg
          viewBox="-250 -170 640 340"
          role="img"
          aria-label="Mapa referencial de posturas por distancia"
        >
          <defs>
            <clipPath id={`${uid}clip`}>
              <rect x="-250" y="-170" width="640" height="340" rx="18" />
            </clipPath>
          </defs>
          <g clipPath={`url(#${uid}clip)`}>
            <rect x="-250" y="-170" width="640" height="340" className="map-ground" />
            <g className="map-blocks" transform={`scale(${PX_PER_M})`}>
              {mapa?.manzanas.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
            {tints.far && (
              <RingTint id={`${uid}far`} color={tints.far} inner={NEAR_RADIUS} outer={FAR_RADIUS} />
            )}
            {tints.near && (
              <RingTint id={`${uid}near`} color={tints.near} inner={0} outer={NEAR_RADIUS} />
            )}
            <circle className="map-ring far" r={FAR_RADIUS} />
            <circle className="map-ring" r={NEAR_RADIUS} />
            <text className="map-label" x="4" y={-NEAR_RADIUS - 3}>
              300 m
            </text>
            <text className="map-label" x="4" y={-135}>
              1 km
            </text>
            {mapa?.etiquetas.map((e) => {
              const [x, y] = toMap(e.x, e.y)
              return (
                <text key={e.texto} className="map-place" x={x} y={y} textAnchor="middle">
                  {e.texto}
                </text>
              )
            })}
            {puntos.map((p) => {
              const [x, y] = toMap(p.x, p.y)
              const ready = p.postura !== null
              const label = `${p.postura ?? 'Sin responder'} · ${Math.round(Math.hypot(p.x, p.y))} m`
              return p.explicado ? (
                <circle
                  key={p.id}
                  className={`map-dot explained${selected === p.id ? ' selected' : ''}${latest === p.id ? ' latest' : ''}`}
                  data-ready={ready || undefined}
                  cx={x}
                  cy={y}
                  r="4.6"
                  style={{ fill: colorFor(p.postura, options) }}
                  aria-hidden="true"
                  onClick={() => onSelect(p.id)}
                />
              ) : (
                <circle
                  key={p.id}
                  className="map-dot"
                  data-ready={ready || undefined}
                  cx={x}
                  cy={y}
                  r="3"
                  style={{ fill: colorFor(p.postura, options) }}
                >
                  <title>{label}</title>
                </circle>
              )
            })}
            <rect className="map-site" x="-7" y="-7" width="14" height="14" rx="3" />
          </g>
        </svg>
        {toasts.length > 0 && (
          <ol className="map-toasts" aria-live="polite" aria-label="Últimas posturas">
            {toasts.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="map-toast"
                  aria-label={`${t.postura}: ${t.quien}, ${t.donde}. Ver sus razones`}
                  onClick={() => onSelect(t.id)}
                >
                  <i style={{ background: paint(t.postura, options) }} aria-hidden="true" />
                  <span className="map-toast-text">
                    <b>{t.postura}</b>
                    <span>
                      {t.quien} · {t.donde}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <figcaption className="muted small">
        Manzanas reales del censo hasta 1 km, a escala; más allá los puntos se juntan en el borde.
        El color de cada anillo es la postura que más se repite en él. Los puntos con borde explican
        su postura: tócalos.
      </figcaption>
    </figure>
  )
}

const topOption = (d: Record<string, number> | undefined) =>
  d
    ? Object.entries(d).reduce<[string, number] | undefined>(
        (best, entry) => (!best || entry[1] > best[1] ? entry : best),
        undefined,
      )
    : undefined

const ringColor = (output: Simulation, name: string) => {
  const ring = output.grupos.find((g) => g.nombre.startsWith(name))
  const d = ring?.rondas.at(-1)?.distribucion
  if (!d) return null
  const top = topOption(
    Object.fromEntries(
      Object.entries(d).filter(([option, share]) => option !== 'Sin respaldo' && share > 0),
    ),
  )
  return top ? colorFor(top[0], output.opciones) : null
}

function Progress({ output }: { output: Simulation }) {
  const label =
    output.fase === 'panel'
      ? 'Panel armado. Preguntando la postura inicial…'
      : output.fase === 'rondas'
        ? output.explicando
          ? `Cada agente busca respaldo en lo que respondió su persona parecida: ${output.razonados ?? 0} de ${output.agentes} revisados…`
          : `Ronda ${output.ronda} de ${output.rondasTotal} lista. Conversando…`
        : null
  if (!label) return null
  const max = output.explicando ? Math.max(1, output.agentes) : Math.max(1, output.rondasTotal + 1)
  const value = output.explicando ? (output.razonados ?? 0) : output.ronda + 1
  const ratio = Math.min(1, Math.max(0.02, value / max))
  return (
    <output className="sim-progress">
      <span className="spinner" aria-hidden="true" />
      <span className="small">{label}</span>
      <div className="sim-progress-track" aria-hidden="true">
        <span className="sim-progress-fill" style={{ transform: `scaleX(${ratio})` }} />
      </div>
      <progress className="sr-only" max={max} value={value} />
    </output>
  )
}

type Explained = Simulation['explicados'][number]

// The stance that counts in the bars: one that failed the filter counts as «Sin respaldo».
const counted = (e: Explained) => (e.razonamiento.rechazo ? 'Sin respaldo' : e.razonamiento.postura)

function Answers({ items }: { items: Explained['valores'] }) {
  return (
    <ul className="agent-values small">
      {items.map((v) => (
        <li key={v.encuesta + v.pregunta}>
          <span className="muted">
            <SurveyBadge label={v.encuesta} /> · {v.pregunta}
          </span>{' '}
          → <b>{v.respuesta}</b>
        </li>
      ))}
    </ul>
  )
}

const EFFECT: Record<string, string> = {
  beneficia: 'le beneficia',
  perjudica: 'le perjudica',
  'no afecta': 'no le afecta',
  mixto: 'le afecta en ambos sentidos',
}

function AgentCard({ agent, options }: { agent: Explained; options: string[] }) {
  const r = agent.razonamiento
  const stance = counted(agent)
  const last = agent.pasos.at(-1)?.postura
  const locationFacts = agent.ubicacion
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const locationLower = agent.ubicacion.toLowerCase()
  const extraFacts = (r.hechos ?? []).filter((fact) => {
    const clean = fact.trim()
    return clean.length > 0 && !locationLower.includes(clean.toLowerCase())
  })
  return (
    <div className="agent-card">
      <div className="agent-stance">
        <span
          className="stance-badge"
          style={{ '--stance': colorFor(stance, options) } as React.CSSProperties}
        >
          {stance}
        </span>
        {r.efecto && !r.rechazo && <span className="muted small">{EFFECT[r.efecto]}</span>}
      </div>
      {r.motivo && <p className="agent-motive">{r.motivo}</p>}
      {r.rechazo && (
        <p className="agent-filter small">
          No pasó el filtro tras {r.intentos} intentos: {r.rechazo}
          {r.detalle ? ` (${r.detalle})` : ''}. Había dicho «{r.postura}»; no se cuenta en ninguna
          alternativa.
        </p>
      )}

      {(agent.respaldo ?? []).length > 0 && (
        <section className="agent-backing small">
          <h4 className="section-label">Respaldo · lo que respondió su persona parecida</h4>
          <Answers items={agent.respaldo} />
        </section>
      )}

      <section>
        <h4 className="section-label">Razones</h4>
        <ul className="agent-reasons small">
          {r.razones.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        {r.cambiaria_si && (
          <p className="agent-change muted small">
            <b>Cambiaría si:</b> {r.cambiaria_si}
          </p>
        )}
      </section>

      <section className="agent-section-divided">
        <h4 className="section-label">Quién es</h4>
        <div className="agent-identity">
          <b className="small">{agent.perfil}</b>
          <span className="agent-ring-tag">{agent.grupo}</span>
        </div>
        {locationFacts.length > 0 && (
          <ul className="agent-facts small">
            {locationFacts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}
        {extraFacts.length > 0 && (
          <div className="agent-extra">
            <span className="agent-sublabel">Perfil socioeconómico usado</span>
            <ul className="agent-facts muted small">
              {extraFacts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="agent-section-divided">
        <h4 className="section-label">Comparación y conversación</h4>
        <dl className="agent-compare small">
          {agent.subq && (
            <div>
              <dt>SubQ independiente</dt>
              <dd>
                <b style={{ color: colorFor(agent.subq, options) }}>●</b> {agent.subq}
              </dd>
            </div>
          )}
          {agent.pasos.length > 1 && last && (
            <div>
              <dt>Tras conversar</dt>
              <dd>
                <b style={{ color: colorFor(last, options) }}>●</b> {last}
              </dd>
            </div>
          )}
          {r.intentos > 1 && !r.rechazo && (
            <div>
              <dt>Filtro de respaldo</dt>
              <dd>Aprobado en intento {r.intentos}</dd>
            </div>
          )}
        </dl>
        {agent.pasos.length > 1 && (
          <ol className="trajectory small">
            {agent.pasos.map((step, i) => (
              <li key={i} className="trajectory-step">
                <div className="trajectory-head">
                  <span className="trajectory-round">{i === 0 ? 'Inicio' : `Ronda ${i}`}</span>
                  <span className="trajectory-stance">
                    <b style={{ color: colorFor(step.postura, options) }}>●</b> {step.postura}
                  </span>
                </div>
                {step.escucho && <p className="trajectory-heard muted">Escuchó: {step.escucho}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>

      {agent.valores.length > 0 && (
        <details className="agent-all small">
          <summary>Todas las respuestas de su persona parecida ({agent.valores.length})</summary>
          <p className="muted">Otra persona real, de su comuna, sexo, edad y transporte.</p>
          <Answers items={agent.valores} />
        </details>
      )}
    </div>
  )
}

function CalibrationTable({ rows }: { rows: Simulation['calibracion'] }) {
  if (rows === null)
    return (
      <p className="muted small">
        <span className="spinner" aria-hidden="true" /> Calibrando el tema contra respuestas reales…
      </p>
    )
  if (!rows.length) return null
  return (
    <div className="calibration">
      <p className="muted small cal-intro">
        ¿El modelo acierta lo que respondieron personas reales con un perfil como el de los agentes?
      </p>
      <ul className="cal-list">
        {rows.map((r) => {
          const best = Math.max(r.acierto_perfil ?? 0, r.acierto_con_valores ?? 0)
          const beats = r.base !== null && best > r.base
          return (
            <li key={r.encuesta + r.variable} className="cal-card">
              <div className="cal-meta small">
                <SurveyBadge label={r.encuesta} />
                <span className="muted">· {r.personas} personas</span>
                {r.base !== null ? (
                  <span className={`cal-verdict ${beats ? 'ok' : 'warn'}`}>
                    {beats ? 'Supera línea base' : 'No supera línea base'}
                  </span>
                ) : null}
              </div>
              <p className="cal-question small">{r.pregunta}</p>
              <dl className="cal-metrics">
                <div>
                  <dt>Solo perfil</dt>
                  <dd>{r.acierto_perfil === null ? '—' : percent.format(r.acierto_perfil)}</dd>
                </div>
                <div>
                  <dt>Perfil + otras resp.</dt>
                  <dd>
                    {r.acierto_con_valores === null ? '—' : percent.format(r.acierto_con_valores)}
                  </dd>
                </div>
                <div>
                  <dt>Lo más común (base)</dt>
                  <dd className={r.base !== null && !beats ? 'warn' : undefined}>
                    {r.base === null ? '—' : percent.format(r.base)}
                  </dd>
                </div>
              </dl>
            </li>
          )
        })}
      </ul>
      <p className="muted small cal-note">
        Si el acierto no supera «lo más común», el modelo no distingue a las personas en este tema y
        los porcentajes de la simulación son orientativos.
      </p>
    </div>
  )
}

function Lead({ d, options }: { d?: Record<string, number>; options: string[] }) {
  const top = topOption(d)
  if (!top) return null
  return (
    <span className="lead">
      <b style={{ color: colorFor(top[0], options) }}>●</b> {top[0]}{' '}
      <span className="figure">{percent.format(top[1])}</span>
    </span>
  )
}

function ExplainedList({ output }: { output: Simulation }) {
  const { open } = useInspector()
  const [stances, setStances] = useState<string[]>([])
  const [groups, setGroups] = useState<string[]>([])

  const stanceCounts = new Map<string, number>()
  const groupCounts = new Map<string, number>()
  for (const e of output.explicados) {
    const stance = counted(e)
    stanceCounts.set(stance, (stanceCounts.get(stance) ?? 0) + 1)
    groupCounts.set(e.grupo, (groupCounts.get(e.grupo) ?? 0) + 1)
  }

  const stanceOptions = [...stanceCounts.entries()].map(([value, count]) => ({
    value,
    label: value,
    count,
    dot: colorFor(value, output.opciones),
  }))
  const groupOptions = [...groupCounts.entries()].map(([value, count]) => ({
    value,
    label: value,
    count,
  }))

  const stanceSet = new Set(stances)
  const groupSet = new Set(groups)
  const filtered = output.explicados.filter(
    (e) =>
      (stances.length === 0 || stanceSet.has(counted(e))) &&
      (groups.length === 0 || groupSet.has(e.grupo)),
  )
  const isFiltered = stances.length > 0 || groups.length > 0

  return (
    <div className="explained-list">
      {output.coherencia !== null && (
        <p className="muted small">
          Los agentes de esta lista deciden y explican con Haiku. En la muestra, Haiku y SubQ
          coincidieron en la postura inicial en {percent.format(output.coherencia)} de los casos.
        </p>
      )}
      {output.filtro && (
        <p className="muted small">
          Filtro de respaldo y sentido común: {output.filtro.aprobadas} razones pasaron al primer
          intento, {output.filtro.corregidas} tras corregirse y{' '}
          {output.filtro.rechazadas.reduce((n, r) => n + r.agentes, 0)} quedaron «Sin respaldo»
          {output.filtro.rechazadas.length > 0 &&
            ` (${output.filtro.rechazadas
              .slice(0, 4)
              .map((r) => `${r.agentes}: ${r.motivo}`)
              .join('; ')})`}
          .
        </p>
      )}
      {(output.contraste_subq ?? []).length > 0 && (
        <ul className="muted small">
          {output.contraste_subq.map((c) => (
            <li key={c.postura}>
              SubQ puso a {c.subq} de esta muestra en «{c.postura}»; al dar razones,{' '}
              {c.sostuvieron === 0
                ? 'ninguno la sostuvo'
                : `${c.sostuvieron} la ${c.sostuvieron === 1 ? 'sostuvo' : 'sostuvieron'}`}
              .
            </li>
          ))}
        </ul>
      )}
      {(stanceOptions.length >= 2 || groupOptions.length >= 2) && (
        <div className="explained-filters">
          {stanceOptions.length >= 2 ? (
            <FilterChips
              options={stanceOptions}
              value={stances}
              onValueChange={setStances}
              all="Todas las posturas"
              aria-label="Filtrar agentes por postura"
            />
          ) : null}
          {groupOptions.length >= 2 ? (
            <FilterChips
              options={groupOptions}
              value={groups}
              onValueChange={setGroups}
              multiple={false}
              all="Todos los sectores"
              clearLabel={false}
              aria-label="Filtrar agentes por sector"
            />
          ) : null}
          {isFiltered ? (
            <p className="muted small explained-count">
              Mostrando {filtered.length} de {output.explicados.length} agentes
            </p>
          ) : null}
        </div>
      )}
      {filtered.length === 0 ? (
        <p className="muted small">Ningún agente coincide con esa combinación de filtros.</p>
      ) : (
        <ul className="examples">
          {filtered.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="agent-row"
                onClick={() =>
                  open({
                    key: `agent-${e.id}`,
                    title: `${e.perfil} · ${e.grupo}`,
                    content: <AgentCard agent={e} options={output.opciones} />,
                  })
                }
              >
                <span className="muted small">
                  {e.grupo} · {e.perfil}
                </span>
                <span className="small">
                  <b style={{ color: colorFor(counted(e), output.opciones) }}>●</b> {counted(e)}:{' '}
                  {e.razonamiento.razones[0]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Precedents({ referencias }: { referencias: Simulation['referencias'] }) {
  return (
    <>
      <p className="muted small">
        Casos reales cercanos, solo como contexto: no entran a la simulación.
      </p>
      <ul className="examples">
        {referencias.map((r) => (
          <li key={r.caso}>
            <span className="small">
              <b>{percent.format((r.pct_rechazo ?? 0) / 100)}</b> rechazo · {r.caso}
            </span>
            <span className="muted small">
              {[
                r.comuna,
                r.anio,
                r.km !== null ? `a ${String(r.km).replace('.', ',')} km` : null,
                r.que_afecta,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {r.argumentos_contra?.length ? (
              <span className="muted small">
                En contra: {r.argumentos_contra.slice(0, 3).join('; ')}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  )
}

const questions = (output: Simulation) => [
  ...new Set(
    output.explicados.flatMap((e) => e.valores.map((v) => `${v.encuesta} · ${v.pregunta}`)),
  ),
]

function Method({ output }: { output: Simulation }) {
  return (
    <div className="small method">
      <p>
        <b>Pregunta a los agentes:</b> {output.pregunta}
      </p>
      <p>
        <b>Qué vio cada agente:</b> {output.contexto}
      </p>
      <p>
        Vivienda, tenencia, transporte y estación de Metro más cercana salen del censo 2024 por
        manzana; edad, educación, trabajo e ingreso, de una persona de la CASEN 2024 de la misma
        comuna. Cada agente hereda además las respuestas de una persona real parecida en cada
        encuesta ({output.agentes_con_valores} de {output.agentes} agentes las recibieron).
      </p>
      {questions(output).length > 0 && (
        <>
          <p>
            <b>Preguntas de encuesta usadas</b>
            {output.valores_sugeridos
              ? ` (${output.valores_sugeridos} elegidas por la simulación al revisar el catálogo completo)`
              : ''}
            :
          </p>
          <ul>
            {questions(output).map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </>
      )}
      <p>
        Cada agente decide con Haiku y su postura cuenta solo si cita una respuesta real de su
        persona parecida y pasa el filtro de sentido común; si no, queda «Sin respaldo». SubQ da una
        postura independiente para comparar. En la conversación, cada agente escucha a cuatro
        vecinos de su anillo y solo cambia si el cambio sigue calzando con cómo le afecta.
      </p>
      {output.fallas > 0 && <p>Llamadas fallidas: {output.fallas}.</p>}
    </div>
  )
}

export function ProjectSimulationView({ output }: { output: ToolOutput<'simularProyecto'> }) {
  const { open } = useInspector()
  if (output.error !== null) return <ErrorNotice raw={output.error} context="sim" />
  const { grupos, puntos, explicados, referencias, opciones } = output
  const done = output.fase === 'lista'
  const conversed = output.rondasTotal > 0 && output.ronda > 0
  const overall = output.rondas[0]?.distribucion
  const openAgent = (id: number) => {
    const agent = explicados.find((e) => e.id === id)
    if (agent)
      open({
        key: `agent-${id}`,
        title: `${agent.perfil} · ${agent.grupo}`,
        content: <AgentCard agent={agent} options={opciones} />,
      })
  }
  return (
    <div className="project-sim">
      <header className="sim-head">
        <span className="pill sim">Simulación</span>
        <span className="sim-title">
          {output.agentes} agentes ·{' '}
          {output.espacial ? `por distancia, ${output.comuna}` : `vecinos de ${output.comuna}`}
        </span>
        <span className="sim-engines muted small">
          <Icon name="agents" /> Haiku + SubQ
        </span>
      </header>
      <div className="sim-status-slot">
        {done ? (
          <div className="sim-stats">
            <span>
              <span className="figure">
                {output.agentes - (output.sin_motivo ?? 0)} de {output.agentes}
              </span>{' '}
              con respaldo de encuesta
            </span>
            {overall && (
              <span>
                Más común: <Lead d={overall} options={opciones} />
              </span>
            )}
          </div>
        ) : (
          <Progress output={output} />
        )}
      </div>
      {output.valores.length > 0 && output.agentes_con_valores === 0 && (
        <ErrorNotice raw={output.error_cruce} context="cross" />
      )}
      <SimulationInsights
        fase={output.fase}
        ronda={output.ronda}
        rondasTotal={output.rondasTotal}
        explicando={output.explicando}
        opciones={opciones}
        inicio={output.rondas[0]?.distribucion}
        final={output.rondas[output.rondas.length - 1]?.distribucion}
        cambiaron={output.cambiaron}
        agentes={output.agentes}
        conValores={output.agentes_con_valores}
        valoresCount={output.valores?.length ?? 0}
        calibrado={output.calibracion !== null}
        eventos={output.eventos}
        telemetria={output.telemetria}
      />
      {output.espacial ? (
        <ProjectMap
          puntos={puntos}
          mapa={output.mapa}
          options={opciones}
          selected={null}
          onSelect={openAgent}
          tints={{ near: ringColor(output, 'Al frente'), far: ringColor(output, 'El barrio') }}
          toasts={
            output.explicando
              ? output.explicados
                  .filter((e) => (e.orden ?? 0) > 0)
                  .reduce<Explained[]>((top, e) => {
                    const at = top.findIndex((x) => (x.orden ?? 0) < (e.orden ?? 0))
                    return (
                      at < 0 ? [...top, e] : [...top.slice(0, at), e, ...top.slice(at)]
                    ).slice(0, 3)
                  }, [])
                  .map((e) => ({
                    id: e.id,
                    quien: e.perfil,
                    donde: e.grupo.split(' · ')[0],
                    postura: counted(e),
                  }))
              : []
          }
        />
      ) : done && overall && opciones.length >= 2 && opciones.length <= 6 ? (
        <DonutChart
          slices={opciones
            .map((stance) => ({
              label: stance,
              value: overall[stance] ?? 0,
              color: paint(stance, opciones),
            }))
            .filter((s) => s.value > 0)}
          totalLabel="agentes"
          totalDisplay={number.format(output.agentes)}
          format={(v) => percent.format(v)}
          ariaLabel={`Distribución de posturas en ${output.comuna}`}
        />
      ) : null}
      <div className="rings">
        {grupos.map((g) => {
          const first = g.rondas[0]?.distribucion
          const last = g.rondas[g.rondas.length - 1]?.distribucion
          return (
            <div className="ring-row" key={g.id}>
              <div className="ring-head">
                <b>{g.nombre}</b>
                <span className="muted small">
                  {g.agentes} agentes · <Lead d={first} options={opciones} />
                </span>
              </div>
              <StanceBar distribucion={first} options={opciones} />
              {conversed && (
                <div className="ring-after">
                  <span className="muted small">
                    Tras conversar · <Lead d={last} options={opciones} />
                  </span>
                  <StanceBar distribucion={last} options={opciones} />
                </div>
              )}
            </div>
          )
        })}
      </div>
      <p className="legend-row small">
        {opciones.map((stance) => (
          <span key={stance} data-empty={(overall?.[stance] ?? 0) === 0 || undefined}>
            <i className="swatch" style={{ background: paint(stance, opciones) }} /> {stance}
            {overall && <span className="muted"> {percent.format(overall[stance] ?? 0)}</span>}
          </span>
        ))}
      </p>
      {done && (
        <div className="inspector-links">
          {explicados.length > 0 && (
            <InspectorButton
              itemKey="razones"
              title={`Razones de ${explicados.length} agentes`}
              content={<ExplainedList output={output} />}
            >
              <Icon name="agents" />
              Razones de {explicados.length} agentes
            </InspectorButton>
          )}
          {output.calibracion && output.calibracion.length > 0 && (
            <InspectorButton
              itemKey="calibracion"
              title="Calibración del tema"
              content={<CalibrationTable rows={output.calibracion} />}
            >
              <Icon name="check" />
              Calibración del tema
            </InspectorButton>
          )}
          {referencias.length > 0 && (
            <InspectorButton
              itemKey="precedentes"
              title="Precedentes reales"
              content={<Precedents referencias={referencias} />}
            >
              <Icon name="pin" />
              Precedentes reales
            </InspectorButton>
          )}
          <InspectorButton
            itemKey="metodo"
            title="Cómo se armó"
            content={<Method output={output} />}
          >
            <Icon name="layers" />
            Cómo se armó
          </InspectorButton>
        </div>
      )}
    </div>
  )
}

export function PlacesView({ output }: { output: ToolOutput<'buscarLugar'> }) {
  if (!output.lugares.length) return <p className="muted">Sin lugares para «{output.texto}».</p>
  return (
    <ul className="places">
      {output.lugares.map((l) => (
        <li key={`${l.capa}-${l.nombre}-${l.lat}`}>
          <span className="pill">{l.capa}</span> <b>{l.nombre}</b>
          <span className="muted small">
            {[l.detalle, l.direccion, l.comuna].filter(Boolean).join(' · ')} · {l.lat.toFixed(4)},{' '}
            {l.lon.toFixed(4)} <Source url={l.fuente_url} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export function GeocodeView({ output }: { output: ToolOutput<'geocodificar'> }) {
  if (output.error) return <ErrorNotice raw={output.error} context="tool" />
  if (!output.resultados.length)
    return <p className="muted">OpenStreetMap no encontró «{output.lugar}» en la RM.</p>
  return (
    <ul className="places">
      {output.resultados.map((r) => (
        <li key={r.fuente_url}>
          <span className="pill">OpenStreetMap</span> <b>{r.nombre}</b>
          <span className="muted small">
            {r.direccion} · {r.lat.toFixed(4)}, {r.lon.toFixed(4)} <Source url={r.fuente_url} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export function BacktestView({ output }: { output: ToolOutput<'validarConCasosReales'> }) {
  if (output.error !== null) return <ErrorNotice raw={output.error} context="sim" />
  const { casos, resumen } = output
  return (
    <div className="project-sim">
      <p className="lede">
        <span className="pill sim">Validación</span>
        {output.desde_cache ? <span className="pill positive">Desde caché</span> : null}{' '}
        {casos.length} votaciones reales · {output.agentes} agentes por caso · {output.rondas}{' '}
        rondas · SubQ Snap 1.3
      </p>
      {resumen.casos > 0 && (
        <div className="facts">
          <div className="fact">
            <span className="muted small">Acierta la opción ganadora</span>
            <b>
              {resumen.aciertos} de {resumen.casos}
            </b>
          </div>
          <div className="fact">
            <span className="muted small">Solo agentes a menos de 1 km</span>
            <b>
              {resumen.aciertos_cerca} de {resumen.casos}
            </b>
          </div>
          {resumen.error_medio !== null && (
            <div className="fact">
              <span className="muted small">Error medio en la opción ganadora</span>
              <b>{(resumen.error_medio * 100).toFixed(1).replace('.', ',')} pts</b>
            </div>
          )}
        </div>
      )}
      <div className="rings">
        {casos.map((c) => (
          <div className="ring-row" key={c.id}>
            <div className="ring-head">
              <b>{c.titulo}</b>
              <span className="muted small">
                {c.comuna}
                {c.anio ? ` · ${c.anio}` : ''}
                {c.acierta === null ? '' : c.acierta ? ' · acierta' : ' · no acierta'}
              </span>
            </div>
            <span className="muted small">
              Real · {c.fuente} <Source url={c.fuente_url} />
            </span>
            {c.simulado ? (
              <GroupedBar
                categories={c.opciones}
                series={[
                  {
                    name: 'Simulado',
                    values: c.opciones.map((o) => c.simulado?.[o] ?? 0),
                    color: 'var(--brand)',
                  },
                  {
                    name: 'Real',
                    values: c.opciones.map((o) => c.real[o] ?? 0),
                    color: 'color-mix(in srgb, var(--ink) 38%, var(--bg))',
                  },
                ]}
                showDelta
                label={`${c.titulo}: simulado contra resultado real`}
              />
            ) : (
              <>
                <StanceBar distribucion={c.real} options={c.opciones} />
                <span className="muted small">
                  Simulado
                  {!c.listo && c.ronda >= 0 ? ` (ronda ${c.ronda} de ${c.rondasTotal})` : ''}
                </span>
                <StanceBar distribucion={undefined} options={c.opciones} />
                <p className="legend-row small">
                  {c.opciones.map((o) => (
                    <span key={o}>
                      <i className="swatch" style={{ background: colorFor(o, c.opciones) }} /> {o}:{' '}
                      {percent.format(c.real[o] ?? 0)} real
                    </span>
                  ))}
                </p>
              </>
            )}
            {c.error && <ErrorNotice raw={c.error} context="sim" compact />}
          </div>
        ))}
      </div>
      <p className="muted small">
        Los agentes son de la población actual (censo 2024, CASEN 2024), aunque algunos casos son de
        2010 y 2011, y en las votaciones reales vota quien quiere ir, no una muestra. Solo reciben
        la pregunta, las alternativas y el entorno del lugar, nunca el resultado.
      </p>
    </div>
  )
}
