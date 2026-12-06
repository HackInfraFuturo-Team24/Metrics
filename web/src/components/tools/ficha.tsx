import { ErrorNotice } from '#/components/agentic/error-notice'
import type { ToolOutput } from '#/lib/chat-types'

const number = new Intl.NumberFormat('es-CL')

type Fila = Record<string, string | null>

const NORMA_KEYS = [
  'zona',
  'nombre_zona',
  'nombre',
  'altura_max_pisos',
  'altura_max_m',
  'densidad_max_hab_ha',
  'densidad_max_viv_ha',
  'constructibilidad',
  'ocupacion_suelo',
  'uso_preferente',
  'instrumento',
]

const NORMA_LABELS: Record<string, string> = {
  altura_max_pisos: 'Altura máx. (pisos)',
  altura_max_m: 'Altura máx. (m)',
  densidad_max_hab_ha: 'Densidad máx. (hab/ha)',
  densidad_max_viv_ha: 'Densidad máx. (viv/ha)',
  constructibilidad: 'Constructibilidad',
  ocupacion_suelo: 'Ocupación de suelo',
  uso_preferente: 'Uso preferente',
  instrumento: 'Instrumento',
}

function Norma({ titulo, filas }: { titulo: string; filas: Fila[] | null }) {
  if (filas === null)
    return (
      <div className="fact">
        <span className="muted small">{titulo}</span>
        <span className="muted small">No cargado para esta comuna</span>
      </div>
    )
  if (!filas.length)
    return (
      <div className="fact">
        <span className="muted small">{titulo}</span>
        <span className="muted small">Sin zona en este punto</span>
      </div>
    )
  return (
    <>
      {filas.map((f, i) => {
        const nombre = [f.zona, f.nombre_zona ?? f.nombre].filter(Boolean).join(' · ')
        const datos = NORMA_KEYS.filter((k) => NORMA_LABELS[k] && f[k])
        return (
          // oxlint-disable-next-line react/no-array-index-key -- zones have no stable id across sources
          <div className="fact" key={`${titulo}-${i}`}>
            <span className="muted small">
              {titulo}
              {f.a_metros ? ` · zona más cercana, a ${f.a_metros} m` : ''}
            </span>
            <b>{nombre || 'Zona sin nombre'}</b>
            {datos.map((k) => (
              <span className="muted small" key={k}>
                {NORMA_LABELS[k]}: {f[k]}
              </span>
            ))}
          </div>
        )
      })}
    </>
  )
}

type TramiteData = NonNullable<Extract<ToolOutput<'fichaDireccion'>, { error: null }>['tramite']>

const date = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}-${m}-${y}`
}

function Tramite({ tramite }: { tramite: TramiteData }) {
  const { anteproyecto, permiso, recepcion } = tramite
  return (
    <>
      <p className="sub small">Trámite municipal en esta dirección (a 40 m o menos)</p>
      <div className="facts">
        <div className="fact">
          <span className="muted small">Anteproyecto</span>
          <b>{anteproyecto ? date(anteproyecto.fecha) : 'No registrado'}</b>
          {anteproyecto && (
            <span className="muted small">
              {anteproyecto.vigente ? 'Vigente' : 'Vencido'} · {anteproyecto.dias} días desde su
              aprobación (OGUC 1.4.11), hasta el {date(anteproyecto.vence)}
            </span>
          )}
        </div>
        <div className="fact">
          <span className="muted small">Permiso de edificación</span>
          <b>{permiso ? date(permiso) : 'No registrado'}</b>
        </div>
        <div className="fact">
          <span className="muted small">Recepción final</span>
          <b>{recepcion ? date(recepcion) : 'No registrada'}</b>
          {!recepcion && !tramite.comuna_publica_recepciones && (
            <span className="muted small">Este municipio no publica recepciones en la fuente</span>
          )}
        </div>
      </div>
      <ul className="examples">
        {tramite.actos.map((a, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- acts may repeat date and type
          <li key={`${a.tipo_acto}-${a.fecha}-${i}`}>
            <span className="small">
              {a.url ? (
                <a href={a.url} target="_blank" rel="noreferrer">
                  {a.tipo_acto}
                </a>
              ) : (
                a.tipo_acto
              )}{' '}
              {a.fecha ? date(a.fecha) : ''}
              {a.numero ? ` · N° ${a.numero}` : ''}
            </span>
            <span className="muted small">
              {[
                a.direccion,
                a.destino,
                a.pisos ? `${a.pisos} pisos` : null,
                a.unidades ? `${a.unidades} unidades` : null,
                a.superficie_m2 ? `${number.format(Math.round(a.superficie_m2))} m²` : null,
                a.titular,
                `${a.distancia_m} m`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">Fuente: {tramite.fuente}</p>
    </>
  )
}

export function FichaView({ output }: { output: ToolOutput<'fichaDireccion'> }) {
  if (output.error !== null) return <ErrorNotice raw={output.error} context="tool" />
  const { norma, capas, titulares } = output
  return (
    <div className="ficha">
      <p className="lede">
        {output.lugar ?? `${output.lat}, ${output.lon}`} · radio {number.format(output.radio_m)} m
      </p>
      <p className="muted small">{output.ubicacion}</p>

      {output.en_direccion.length > 0 && (
        <>
          <p className="sub small">Registrado en esta misma dirección</p>
          <ul className="examples">
            {output.en_direccion.map((item, i) => (
              // oxlint-disable-next-line react/no-array-index-key -- rows come from several tables without a shared id
              <li key={`${item.tabla}-${i}`}>
                <span className="small">
                  {item.url ? (
                    <a href={item.url} target="_blank" rel="noreferrer">
                      {item.titulo ?? 'Sin nombre'}
                    </a>
                  ) : (
                    (item.titulo ?? 'Sin nombre')
                  )}
                </span>
                <span className="muted small">
                  {[item.etiqueta, item.titular, item.detalle, item.fecha?.slice(0, 10)]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="sub small">Qué rige este terreno</p>
      <div className="facts">
        <Norma titulo="Plan regulador comunal" filas={norma.prc as Fila[] | null} />
        <Norma titulo="Plan metropolitano (PRMS)" filas={norma.prms as Fila[] | null} />
        {(norma.riesgo as Fila[] | null)?.map((r, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- risk zones have no stable id
          <div className="fact" key={`riesgo-${i}`}>
            <span className="muted small">Zona de riesgo PRMS</span>
            <b>{r.nombre ?? r.norma ?? 'Riesgo'}</b>
          </div>
        ))}
      </div>

      {output.tramite && <Tramite tramite={output.tramite} />}

      {titulares.length > 0 && (
        <>
          <p className="sub small">Empresas que aparecen aquí: registros en toda la base</p>
          {titulares.map((t) => (
            <div className="ficha-titular" key={t.clave}>
              <p>
                <b>{t.nombre}</b>
              </p>
              {t.pedido && (
                <p className="muted small">
                  {t.conteos.length
                    ? 'Incluye todo registro cuyo titular contiene este nombre.'
                    : 'Sin registros con este nombre en las tablas cargadas.'}
                </p>
              )}
              <div className="facts">
                {t.conteos.map((c) => (
                  <div className="fact" key={c.tabla}>
                    <span className="muted small">{c.etiqueta}</span>
                    <b>{number.format(c.total)}</b>
                    {c.por_estado.length > 1 && (
                      <span className="muted small">
                        {c.por_estado.map((e) => `${e.n} ${e.estado.toLowerCase()}`).join(' · ')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          <p className="muted small">
            Cuenta registros públicos con el mismo nombre normalizado. Una empresa suele tener una
            sociedad distinta por proyecto, así que el número puede quedarse corto.
          </p>
        </>
      )}

      <p className="sub small">Registrado a {number.format(output.radio_m)} m o menos</p>
      {capas.length === 0 ? (
        <p className="muted small">
          Nada registrado en este radio en {output.tablas_revisadas.length} tablas revisadas.
        </p>
      ) : (
        capas.map((c) => (
          <div className="ficha-capa" key={c.tabla}>
            <p>
              <b>{number.format(c.total)}</b> {c.etiqueta}
            </p>
            <ul className="examples">
              {c.items.map((item, i) => (
                // oxlint-disable-next-line react/no-array-index-key -- rows come without a shared id column
                <li key={`${c.tabla}-${i}`}>
                  <span className="small">
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noreferrer">
                        {item.titulo ?? 'Sin nombre'}
                      </a>
                    ) : (
                      (item.titulo ?? 'Sin nombre')
                    )}
                  </span>
                  <span className="muted small">
                    {[
                      item.detalle,
                      item.fecha?.slice(0, 10),
                      item.titular,
                      `${number.format(item.distancia_m)} m`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
            {c.fuente && <p className="muted small">Fuente: {c.fuente}</p>}
          </div>
        ))
      )}
    </div>
  )
}
