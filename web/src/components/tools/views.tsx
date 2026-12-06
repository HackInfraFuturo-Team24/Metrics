import { useState } from 'react'
import type { ToolOutput } from '#/lib/chat-types'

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
            <span className="badge">{q.encuesta}</span>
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
  return (
    <div className="distribution">
      {output.pregunta && <p className="lede">{output.pregunta}</p>}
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
      <p className="muted small">
        {output.encuesta}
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
            {a.resolucion_dga ? ` · Res. DGA ${a.resolucion_dga}` : ''}
            {a.fecha_resolucion ? ` (${a.fecha_resolucion})` : ''}
          </span>
          <span className="muted small">
            {output.lugar ?? `${output.lat}, ${output.lon}`} <Source url={a.fuente_url} />
          </span>
        </div>
      ))}
    </div>
  )
}

export function TableView({ output }: { output: ToolOutput<'consultarTabla'> }) {
  if (output.error) return <p className="muted">{output.error}</p>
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
  if (!output.proyectos.length) return <p className="muted">Sin proyectos con esos criterios.</p>
  return (
    <ul className="questions">
      {output.proyectos.map((p) => (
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
  if (output.error || !output.opciones) return <p className="muted">{output.error}</p>
  const { opciones, ejemplos = [], fallas = [] } = output
  return (
    <div className="simulation">
      <p className="lede">
        <span className="pill sim">Simulación</span> {output.modelo} · {output.respondieron} de{' '}
        {output.agentes} agentes · aciertos {output.aciertos}/{output.respondieron}
      </p>
      <p className="muted small">{output.pregunta}</p>
      <ul>
        {opciones.map((o) => (
          <li key={o.valor}>
            <span>{o.valor}</span>
            <span className="pair">
              <span className="bar">
                <i style={{ width: `${o.simulado * 100}%` }} />
              </span>
              <span className="bar real">
                <i style={{ width: `${o.real * 100}%` }} />
              </span>
            </span>
            <em>
              {percent.format(o.simulado)}
              <br />
              <span className="muted">{percent.format(o.real)}</span>
            </em>
          </li>
        ))}
      </ul>
      <p className="legend-row small">
        <span>
          <i className="swatch" /> Simulado
        </span>
        <span>
          <i className="swatch real" /> Real (las mismas personas)
        </span>
      </p>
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
      {fallas.length > 0 && <p className="tool-body error small">{fallas.join(' · ')}</p>}
    </div>
  )
}

const STANCE_COLORS: Record<string, string> = {
  'Apoya mucho': 'var(--positive)',
  Apoya: 'color-mix(in srgb, var(--positive) 55%, white)',
  'Le da lo mismo': '#d4d4d8',
  Rechaza: 'color-mix(in srgb, var(--negative) 60%, white)',
  'Rechaza mucho': 'var(--negative)',
}

type Simulation = Extract<ToolOutput<'simularProyecto'>, { error: null }>

const PALETTE = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#64748b']
const colorFor = (option: string | null, options: string[]) =>
  !option
    ? '#a1a1aa'
    : (STANCE_COLORS[option] ?? PALETTE[Math.max(options.indexOf(option), 0) % PALETTE.length])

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
              background: colorFor(stance, options),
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

function ProjectMap({
  puntos,
  mapa,
  options,
  selected,
  onSelect,
}: Pick<Simulation, 'puntos' | 'mapa'> & {
  options: string[]
  selected: number | null
  onSelect: (id: number) => void
}) {
  return (
    <figure className="sim-map">
      <svg
        viewBox="-170 -170 340 340"
        role="img"
        aria-label="Mapa referencial de posturas por distancia"
      >
        <defs>
          <clipPath id="sim-map-clip">
            <rect x="-170" y="-170" width="340" height="340" rx="18" />
          </clipPath>
        </defs>
        <g clipPath="url(#sim-map-clip)">
          <rect x="-170" y="-170" width="340" height="340" className="map-ground" />
          <g className="map-blocks" transform={`scale(${PX_PER_M})`}>
            {mapa?.manzanas.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
          <circle className="map-ring far" r={132} />
          <circle className="map-ring" r={300 * PX_PER_M} />
          <text className="map-label" x="4" y={-300 * PX_PER_M - 3}>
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
            const label = `${p.postura ?? 'Sin responder'} · ${Math.round(Math.hypot(p.x, p.y))} m`
            return p.explicado ? (
              <circle
                key={p.id}
                className={`map-dot explained${selected === p.id ? ' selected' : ''}`}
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
      <figcaption className="muted small">
        Manzanas reales del censo hasta 1 km, a escala; más allá los puntos se juntan en el borde.
        Los puntos con borde explican su postura: tócalos.
      </figcaption>
    </figure>
  )
}

const rejection = (d?: Record<string, number>) =>
  d ? (d['Rechaza'] ?? 0) + (d['Rechaza mucho'] ?? 0) : null

const topOption = (d: Record<string, number> | undefined) =>
  d
    ? Object.entries(d).reduce<[string, number] | undefined>(
        (best, entry) => (!best || entry[1] > best[1] ? entry : best),
        undefined,
      )
    : undefined

function Progress({ output }: { output: Simulation }) {
  const label =
    output.fase === 'panel'
      ? 'Panel armado. Preguntando la postura inicial…'
      : output.fase === 'rondas'
        ? output.explicando
          ? 'Postura inicial lista. Los agentes de muestra están explicando sus razones…'
          : `Ronda ${output.ronda} de ${output.rondasTotal} lista. Conversando…`
        : null
  if (!label) return null
  return (
    <output className="sim-progress">
      <span className="spinner" aria-hidden="true" />
      <span className="small">{label}</span>
      <progress max={output.rondasTotal + 1} value={output.ronda + 1} />
    </output>
  )
}

type Explained = Simulation['explicados'][number]

function AgentCard({ agent, options }: { agent: Explained; options: string[] }) {
  const initial = agent.pasos[0]?.postura
  return (
    <div className="agent-card">
      <p className="small">
        <b>{agent.perfil}</b> · {agent.grupo}
      </p>
      <p className="muted small">{agent.ubicacion}</p>
      {agent.valores.length > 0 && (
        <ul className="agent-values small">
          {agent.valores.map((v) => (
            <li key={v.encuesta + v.pregunta}>
              <span className="muted">
                {v.encuesta} · {v.pregunta}
              </span>{' '}
              → <b>{v.respuesta}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="small">
        <span className="pill">Haiku</span>{' '}
        <b style={{ color: colorFor(agent.razonamiento.postura, options) }}>●</b>{' '}
        {agent.razonamiento.postura}
        {initial && (
          <span className="muted">
            {' '}
            · SubQ al inicio: {initial}
            {agent.pasos.length > 1 ? `, al final: ${agent.pasos.at(-1)?.postura}` : ''}
          </span>
        )}
      </p>
      <ul className="agent-reasons small">
        {agent.razonamiento.razones.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {agent.razonamiento.datos_usados.length > 0 && (
        <p className="muted small">Usó: {agent.razonamiento.datos_usados.join(' · ')}</p>
      )}
      <p className="muted small">Cambiaría si: {agent.razonamiento.cambiaria_si}</p>
      {agent.pasos.length > 1 && (
        <ol className="trajectory small">
          {agent.pasos.map((step, i) => (
            <li key={i}>
              <span className="muted">{i === 0 ? 'Inicio' : `R${i}`}</span>
              {step.escucho && <span className="muted">escuchó {step.escucho} →</span>}
              <b style={{ color: colorFor(step.postura, options) }}>●</b> {step.postura}
              {step.rechazo !== null && (
                <span className="muted"> · P(rechazo) {percent.format(step.rechazo)}</span>
              )}
            </li>
          ))}
        </ol>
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
      <p className="sub small">
        Calibración del tema: ¿el modelo acierta lo que respondieron personas reales con un perfil
        como el de los agentes?
      </p>
      <table className="small">
        <thead>
          <tr>
            <th>Pregunta real</th>
            <th>Solo perfil</th>
            <th>Perfil + otras respuestas</th>
            <th>Responder lo más común</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const best = Math.max(r.acierto_perfil ?? 0, r.acierto_con_valores ?? 0)
            return (
              <tr key={r.encuesta + r.variable}>
                <td>
                  {r.pregunta}
                  <span className="muted">
                    {' '}
                    · {r.encuesta}, {r.personas} personas
                  </span>
                </td>
                <td>{r.acierto_perfil === null ? '—' : percent.format(r.acierto_perfil)}</td>
                <td>
                  {r.acierto_con_valores === null ? '—' : percent.format(r.acierto_con_valores)}
                </td>
                <td className={r.base !== null && best <= r.base ? 'warn' : ''}>
                  {r.base === null ? '—' : percent.format(r.base)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="muted small">
        Si el acierto no supera «responder lo más común», el modelo no distingue a las personas en
        este tema y los porcentajes de la simulación son orientativos.
      </p>
    </div>
  )
}

export function ProjectSimulationView({ output }: { output: ToolOutput<'simularProyecto'> }) {
  const [selected, setSelected] = useState<number | null>(null)
  if (output.error !== null) return <p className="muted">{output.error}</p>
  const { rondas, grupos, puntos, explicados, referencias, opciones } = output
  const stances = opciones.includes('Rechaza mucho')
  const final = rondas[rondas.length - 1]?.distribucion
  const done = output.fase === 'lista'
  const chosen = explicados.find((e) => e.id === selected) ?? null
  const ringSummary = (
    first?: Record<string, number>,
    last?: Record<string, number>,
    many = false,
  ) => {
    if (!last) return ''
    if (stances)
      return ` · rechazo ${percent.format(rejection(first)!)}${many ? ` → ${percent.format(rejection(last)!)}` : ''}`
    const top = topOption(last)
    return top ? ` · «${top[0]}» ${percent.format(top[1])}` : ''
  }
  return (
    <div className="project-sim">
      <p className="lede">
        <span className="pill sim">Simulación</span> {output.agentes} agentes ·{' '}
        {output.espacial
          ? `por distancia al proyecto, ${output.comuna}`
          : `vecinos de ${output.comuna}`}{' '}
        · {output.rondasTotal} rondas de conversación · SubQ Snap 1.3
      </p>
      {!stances && <p className="muted small">Pregunta: {output.pregunta}</p>}
      {output.valores.length > 0 &&
        (output.agentes_con_valores > 0 ? (
          <p className="muted small">
            {output.agentes_con_valores} de {output.agentes} agentes heredaron respuestas reales de{' '}
            {[...new Set(output.valores.map((v) => v.encuesta))].join(', ')} (
            {output.valores.length} preguntas)
          </p>
        ) : (
          <p className="tool-body error small">
            El cruce con encuestas falló
            {output.error_cruce ? ` (${output.error_cruce})` : ''}: los agentes usan solo su perfil
            CASEN.
          </p>
        ))}
      <Progress output={output} />
      {output.espacial && (
        <ProjectMap
          puntos={puntos}
          mapa={output.mapa}
          options={opciones}
          selected={selected}
          onSelect={setSelected}
        />
      )}
      {chosen && <AgentCard agent={chosen} options={opciones} />}
      <div className="rings">
        {grupos.map((g) => {
          const first = g.rondas[0]?.distribucion
          const last = g.rondas[g.rondas.length - 1]?.distribucion
          return (
            <div className="ring-row" key={g.id}>
              <div className="ring-head">
                <b>{g.nombre}</b>
                <span className="muted small">
                  {g.agentes} agentes{ringSummary(first, last, g.rondas.length > 1)}
                </span>
              </div>
              <StanceBar distribucion={last} options={opciones} />
              {g.censo && (
                <p className="muted small">
                  Censo 2024: {g.censo.personas.toLocaleString('es-CL')} personas
                  {g.censo.depto !== null && ` · ${percent.format(g.censo.depto)} en depto`}
                  {g.censo.arrienda !== null && ` · ${percent.format(g.censo.arrienda)} arrienda`}
                  {g.censo.escolaridad !== null &&
                    ` · ${g.censo.escolaridad.toFixed(1).replace('.', ',')} años de estudio`}
                  {g.censo.auto !== null && ` · ${percent.format(g.censo.auto)} viaja en auto`}
                </p>
              )}
            </div>
          )
        })}
      </div>
      {final && (
        <p className="legend-row small">
          {opciones.map((stance) => (
            <span key={stance}>
              <i className="swatch" style={{ background: colorFor(stance, opciones) }} /> {stance}{' '}
              {percent.format(final[stance] ?? 0)}
            </span>
          ))}
        </p>
      )}
      {done && (
        <div className="facts">
          {stances ? (
            <div className="fact">
              <span className="muted small">Rechazo total, inicio → final</span>
              <b>
                {percent.format(rejection(rondas[0]?.distribucion)!)} →{' '}
                {percent.format(rejection(final)!)}
              </b>
            </div>
          ) : null}
          <div className="fact">
            <span className="muted small">Terminaron con otra postura que al inicio</span>
            <b>
              {output.cambiaron} de {output.agentes}
            </b>
          </div>
          {output.coherencia !== null && (
            <div className="fact">
              <span className="muted small">Razones de Haiku coinciden con SubQ</span>
              <b>{percent.format(output.coherencia)}</b>
            </div>
          )}
          {output.fallas ? (
            <div className="fact">
              <span className="muted small">Llamadas fallidas</span>
              <b>{output.fallas}</b>
            </div>
          ) : null}
        </div>
      )}
      <CalibrationTable rows={output.calibracion} />
      {explicados.length > 0 && (
        <>
          <p className="sub small">
            {explicados.length} agentes explican su postura (toca uno en el mapa para ver el
            detalle)
          </p>
          <ul className="examples">
            {explicados.map((e) => (
              <li key={e.id}>
                <button type="button" className="agent-row" onClick={() => setSelected(e.id)}>
                  <span className="muted small">
                    {e.grupo} · {e.perfil}
                  </span>
                  <span className="small">
                    <b style={{ color: colorFor(e.razonamiento.postura, opciones) }}>●</b>{' '}
                    {e.razonamiento.postura}: {e.razonamiento.razones[0]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {referencias.length > 0 && (
        <>
          <p className="sub small">
            Precedentes reales, solo como contexto: no entran a la simulación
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
      )}
      <p className="muted small">
        Vivienda, tenencia y transporte salen del censo 2024 por manzana; edad y educación, de una
        persona de la CASEN 2024 de la misma comuna; con cruce, las opiniones son respuestas reales
        de una persona parecida en cada encuesta. Cada agente conversa con gente de su anillo y
        escucha sus razones. Su postura se sortea con las probabilidades de SubQ, con el mismo
        sorteo en todas las rondas.
      </p>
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
  if (output.error) return <p className="tool-body error small">{output.error}</p>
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

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function WebSearchView({ output }: { output: ToolOutput<'web_search'> }) {
  if (!Array.isArray(output) || !output.length)
    return <p className="muted">La búsqueda web no devolvió resultados.</p>
  return (
    <div className="web-sources">
      <p className="sub small">
        <span className="pill web">Fuente web</span> No verificado por Metrics: revisa cada enlace.
      </p>
      <ul className="places">
        {output.map((r) => (
          <li key={r.url}>
            <a href={r.url} target="_blank" rel="noreferrer">
              {r.title ?? host(r.url)}
            </a>
            <span className="muted small">
              {host(r.url)}
              {r.pageAge ? ` · ${r.pageAge}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function WebFetchView({ output }: { output: ToolOutput<'web_fetch'> }) {
  return (
    <p className="small">
      <span className="pill web">Fuente web</span>{' '}
      <a href={output.url} target="_blank" rel="noreferrer">
        {output.content?.title ?? host(output.url)}
      </a>
      {output.retrievedAt ? <span className="muted"> · leída {output.retrievedAt}</span> : null}
    </p>
  )
}

export function BacktestView({ output }: { output: ToolOutput<'validarConCasosReales'> }) {
  if (output.error !== null) return <p className="muted">{output.error}</p>
  const { casos, resumen } = output
  return (
    <div className="project-sim">
      <p className="lede">
        <span className="pill sim">Validación</span> {casos.length} votaciones reales ·{' '}
        {output.agentes} agentes por caso · {output.rondas} rondas · SubQ Snap 1.3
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
            <StanceBar distribucion={c.real} options={c.opciones} />
            <span className="muted small">
              Simulado
              {!c.listo && c.ronda >= 0 ? ` (ronda ${c.ronda} de ${c.rondasTotal})` : ''}
            </span>
            <StanceBar distribucion={c.simulado ?? undefined} options={c.opciones} />
            {c.error && <p className="tool-body error small">{c.error}</p>}
            <p className="legend-row small">
              {c.opciones.map((o) => (
                <span key={o}>
                  <i className="swatch" style={{ background: colorFor(o, c.opciones) }} /> {o}:{' '}
                  {percent.format(c.real[o] ?? 0)} real
                  {c.simulado ? ` · ${percent.format(c.simulado[o] ?? 0)} simulado` : ''}
                </span>
              ))}
            </p>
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
