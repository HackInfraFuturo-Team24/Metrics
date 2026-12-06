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
