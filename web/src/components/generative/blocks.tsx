import { useState } from 'react'
import type { Bloque } from '#/lib/blocks'
import type { ToolOutput } from '#/lib/chat-types'
import { colorFor } from '../tools/views'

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

function Block({ b }: { b: Bloque }) {
  switch (b.tipo) {
    case 'cifras':
      return <Stats b={b} />
    case 'barras':
      return <Bars b={b} />
    case 'citas':
      return <Quotes b={b} />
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
