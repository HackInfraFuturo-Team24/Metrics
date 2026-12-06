import { ErrorNotice } from '#/components/agentic/error-notice'
import type { ToolOutput } from '#/lib/chat-types'

const number = new Intl.NumberFormat('es-CL')

export function FilesView({ output }: { output: ToolOutput<'buscarArchivos'> }) {
  if (!output.archivos.length) return <p className="muted">Ningún archivo con esas palabras.</p>
  return (
    <ul className="questions">
      {output.archivos.map((a) => (
        <li key={a.archivo}>
          <p>
            <code>{a.archivo}</code>
          </p>
          <p className="muted small">
            {[
              a.tipo,
              `${number.format(Math.round(a.bytes / 1000))} kB`,
              a.filas && `${number.format(a.filas)} filas`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </li>
      ))}
    </ul>
  )
}

export function FileView({ output }: { output: ToolOutput<'leerArchivo'> }) {
  if (output.error) return <ErrorNotice raw={output.error} context="tool" />
  return (
    <div className="table-wrap">
      {output.texto !== null ? (
        <pre className="file-text">{output.texto}</pre>
      ) : (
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
              // oxlint-disable-next-line react/no-array-index-key -- file rows have no stable id
              <tr key={i}>
                {row.map((cell, j) => (
                  // oxlint-disable-next-line react/no-array-index-key -- cells are positional
                  <td key={j}>{cell ?? '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">
        {output.archivo}
        {output.filasTotales === null ? '' : ` · ${number.format(output.filasTotales)} filas`}
        {output.coincidencias === null ? '' : ` · ${number.format(output.coincidencias)} coinciden`}
      </p>
    </div>
  )
}

export function WebResultsView({ output }: { output: ToolOutput<'buscarWeb'> }) {
  if (!output.resultados.length) return <p className="muted">Sin resultados en la web.</p>
  return (
    <ul className="questions">
      {output.resultados.map((r) => (
        <li key={r.url}>
          <p>
            <a className="source" href={r.url} target="_blank" rel="noreferrer">
              {r.titulo}
            </a>
          </p>
          {r.resumen && <p className="muted small">{r.resumen}</p>}
        </li>
      ))}
    </ul>
  )
}

export function WebPageView({ output }: { output: ToolOutput<'leerPagina'> }) {
  return (
    <div className="table-wrap">
      <pre className="file-text">{output.texto || 'La página no trajo texto.'}</pre>
      <p className="muted small">
        <a className="source" href={output.url} target="_blank" rel="noreferrer">
          {output.titulo ?? output.url}
        </a>
        {output.coincidencias === null ? '' : ` · ${output.coincidencias} párrafos coinciden`}
        {output.recortado ? ' · recortado' : ''}
      </p>
    </div>
  )
}
