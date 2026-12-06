import { useState } from 'react'
import type { Bloque } from '#/lib/blocks'
import type { ToolOutput } from '#/lib/chat-types'
import { DonutChart } from '../agentic/donut-chart'
import { colorFor, paint } from '../tools/views'

const number = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })

function Source({ fuente, simulado }: { fuente: string; simulado: boolean }) {
  return (
    <figcaption className="gen-source">
      {simulado && <span className="gen-badge">Simulación</span>}
      {fuente}
    </figcaption>
  )
}

function Stats({ b }: { b: Extract<Bloque, { tipo: 'cifras' }> }) {
  return (
    <figure className="gen-block">
      <div className="gen-stats">
        {b.items.map((i) => (
          <div key={`${i.etiqueta}-${i.valor}`} className="gen-stat" data-tone={i.tono ?? 'neutro'}>
            <strong>{i.valor}</strong>
            <span className="gen-stat-label">{i.etiqueta}</span>
            {i.detalle && <span className="gen-stat-detail">{i.detalle}</span>}
          </div>
        ))}
      </div>
      <Source fuente={b.fuente} simulado={b.simulado} />
    </figure>
  )
}

function Bars({ b }: { b: Extract<Bloque, { tipo: 'barras' }> }) {
  const [sorted, setSorted] = useState(false)
  // The model sometimes passes shares as fractions even when it labels them as percentages.
  const scale = b.unidad === '%' && b.items.every((i) => i.valor <= 1) ? 100 : 1
  const items = b.items.map((i) => ({ ...i, valor: i.valor * scale }))
  const max = b.unidad === '%' ? 100 : Math.max(...items.map((i) => i.valor), 1)
  const rows = sorted
    ? items.reduce<typeof items>((acc, item) => {
        const at = acc.findIndex((x) => x.valor < item.valor)
        return at < 0 ? [...acc, item] : [...acc.slice(0, at), item, ...acc.slice(at)]
      }, [])
    : items
  return (
    <figure className="gen-block">
      <div className="gen-block-head">
        <span className="gen-block-title">{b.titulo}</span>
        <button
          type="button"
          className="gen-toggle"
          aria-pressed={sorted}
          onClick={() => setSorted((s) => !s)}
        >
          {sorted ? 'Orden original' : 'Ordenar'}
        </button>
      </div>
      <ul className="gen-bars">
        {rows.map((i) => (
          <li key={i.etiqueta}>
            <span className="gen-bar-label">{i.etiqueta}</span>
            <span className="gen-bar-track">
              <i style={{ width: `${(i.valor / max) * 100}%` }} />
            </span>
            <span className="gen-bar-value">
              {number.format(i.valor)}
              {b.unidad === '%' ? '%' : ''}
            </span>
          </li>
        ))}
      </ul>
      <Source fuente={b.fuente} simulado={b.simulado} />
    </figure>
  )
}

function Quotes({ b }: { b: Extract<Bloque, { tipo: 'citas' }> }) {
  return (
    <div className="gen-quotes">
      {b.items.map((q) => (
        <blockquote
          key={q.texto}
          className="gen-quote"
          style={{ '--stance': colorFor(q.postura, [q.postura]) } as React.CSSProperties}
        >
          <p>«{q.texto}»</p>
          <footer>
            <span className="gen-stance">{q.postura}</span>
            <span className="gen-who">{q.quien}</span>
          </footer>
        </blockquote>
      ))}
    </div>
  )
}

function Compare({ b }: { b: Extract<Bloque, { tipo: 'comparacion' }> }) {
  return (
    <div className="gen-compare">
      {[b.izquierda, b.derecha].map((side, i) => (
        <section key={side.titulo} data-side={i === 0 ? 'antes' : 'despues'}>
          <h4>{side.titulo}</h4>
          <ul>
            {side.puntos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Steps({ b }: { b: Extract<Bloque, { tipo: 'pasos' }> }) {
  return (
    <figure className="gen-block">
      <span className="gen-block-title">{b.titulo}</span>
      <ol className="gen-steps">
        {b.items.map((s) => (
          <li key={s.titulo}>
            <strong>{s.titulo}</strong>
            <span>{s.detalle}</span>
          </li>
        ))}
      </ol>
    </figure>
  )
}

const SERIES = ['#2563eb', '#e5484d', '#30a46c']
const shown = (v: number, u: string) =>
  u === 'pesos' ? `$${number.format(v)}` : `${number.format(v)}${u === '%' ? '%' : ''}`
// The model sometimes passes shares as fractions even when it labels them as percentages.
const asShare = (values: number[], u: string) =>
  u === '%' && values.every((v) => v <= 1) ? 100 : 1

function Donut({ b }: { b: Extract<Bloque, { tipo: 'dona' }> }) {
  const k = asShare(
    b.items.map((i) => i.valor),
    b.unidad,
  )
  const labels = b.items.map((i) => i.etiqueta)
  const total = b.items.reduce((sum, i) => sum + i.valor * k, 0)
  return (
    <figure className="gen-block">
      <span className="gen-block-title">{b.titulo}</span>
      <DonutChart
        slices={b.items.map((i) => ({
          label: i.etiqueta,
          value: i.valor * k,
          color: paint(i.etiqueta, labels),
        }))}
        totalLabel={b.unidad === 'personas' ? 'personas' : 'total'}
        totalDisplay={b.unidad === '%' ? undefined : number.format(total)}
        format={(v) => shown(v, b.unidad)}
        ariaLabel={b.titulo}
      />
      <Source fuente={b.fuente} simulado={b.simulado} />
    </figure>
  )
}

// A series named like a stance keeps that stance's color, so «Rechaza» is red here as on the map.
const STANCE_WORD = /apoy|rechaz|lo mismo|indiferente|a favor|en contra|respaldo/i
const seriesColor = (name: string, i: number) =>
  STANCE_WORD.test(name) ? colorFor(name, [name]) : SERIES[i % SERIES.length]

function Line({ b }: { b: Extract<Bloque, { tipo: 'linea' }> }) {
  const xs = [...new Set(b.series.flatMap((s) => s.puntos.map((p) => p.x)))]
  const k = asShare(
    b.series.flatMap((s) => s.puntos.map((p) => p.y)),
    b.unidad,
  )
  const ys = b.series.flatMap((s) => s.puntos.map((p) => p.y * k))
  const top = b.unidad === '%' ? 100 : Math.max(...ys) * 1.1 || 1
  const bottom = b.unidad === '%' ? 0 : Math.min(0, ...ys)
  const W = 320
  const H = 140
  const px = (x: string) => 28 + (xs.indexOf(x) / Math.max(1, xs.length - 1)) * (W - 44)
  const py = (y: number) => 12 + (1 - (y - bottom) / (top - bottom || 1)) * (H - 36)
  return (
    <figure className="gen-block">
      <span className="gen-block-title">{b.titulo}</span>
      <svg className="gen-line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={b.titulo}>
        {[0, 0.5, 1].map((t) => {
          const y = bottom + (top - bottom) * t
          return (
            <g key={t}>
              <line x1="28" x2={W - 8} y1={py(y)} y2={py(y)} className="gen-line-grid" />
              <text x="24" y={py(y) + 3} textAnchor="end" className="gen-line-axis">
                {shown(Math.round(y), b.unidad)}
              </text>
            </g>
          )
        })}
        {xs.map((x) => (
          <text key={x} x={px(x)} y={H - 6} textAnchor="middle" className="gen-line-axis">
            {x}
          </text>
        ))}
        {b.series.map((s, i) => (
          <g key={s.nombre} style={{ color: seriesColor(s.nombre, i) }}>
            <polyline
              className="gen-line-path"
              pathLength={1}
              points={s.puntos.map((p) => `${px(p.x)},${py(p.y * k)}`).join(' ')}
            />
            {s.puntos.map((p) => (
              <circle key={p.x} cx={px(p.x)} cy={py(p.y * k)} r="3" className="gen-line-dot">
                <title>{`${s.nombre}, ${p.x}: ${shown(p.y * k, b.unidad)}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      {b.series.length > 1 && (
        <p className="legend-row small">
          {b.series.map((s, i) => (
            <span key={s.nombre}>
              <i className="swatch" style={{ background: seriesColor(s.nombre, i) }} /> {s.nombre}
            </span>
          ))}
        </p>
      )}
      <Source fuente={b.fuente} simulado={b.simulado} />
    </figure>
  )
}

function Matrix({ b }: { b: Extract<Bloque, { tipo: 'matriz' }> }) {
  const k = asShare(b.valores.flat(), b.unidad)
  const max = Math.max(...b.valores.flat().map((v) => v * k), 1)
  return (
    <figure className="gen-block">
      <span className="gen-block-title">{b.titulo}</span>
      <div className="gen-matrix-wrap">
        <table className="gen-matrix">
          <thead>
            <tr>
              <th>
                <span className="sr-only">{b.titulo}</span>
              </th>
              {b.columnas.map((c) => (
                <th key={c} scope="col">
                  <i className="swatch" style={{ background: colorFor(c, b.columnas) }} /> {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.filas.map((f, r) => (
              <tr key={f}>
                <th scope="row">{f}</th>
                {b.columnas.map((c, j) => {
                  const v = (b.valores[r]?.[j] ?? 0) * k
                  return (
                    <td
                      key={c}
                      style={
                        {
                          '--heat': `${Math.round((v / max) * 70)}%`,
                          '--tone': colorFor(c, b.columnas),
                        } as React.CSSProperties
                      }
                    >
                      {shown(v, b.unidad)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Source fuente={b.fuente} simulado={b.simulado} />
    </figure>
  )
}

function Block({ b }: { b: Bloque }) {
  switch (b.tipo) {
    case 'cifras':
      return <Stats b={b} />
    case 'barras':
      return <Bars b={b} />
    case 'citas':
      return <Quotes b={b} />
    case 'dona':
      return <Donut b={b} />
    case 'linea':
      return <Line b={b} />
    case 'matriz':
      return <Matrix b={b} />
    case 'comparacion':
      return <Compare b={b} />
    case 'pasos':
      return <Steps b={b} />
  }
}

export function BlocksView({ output }: { output: ToolOutput<'mostrar'> }) {
  if (!output.bloques.length) return null
  return (
    <div className="gen">
      {output.titulo && <h3 className="gen-title">{output.titulo}</h3>}
      {output.bloques.map((b, i) => (
        <Block key={i} b={b} />
      ))}
    </div>
  )
}
