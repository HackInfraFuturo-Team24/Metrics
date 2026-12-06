import type { ReactNode } from 'react'
import type { ToolOutput } from '#/lib/chat-types'
import { drawOrder, type Escena, GRID, type Piece, placed } from '#/lib/scene'

const TW = 32
const TH = 16
const PLATE = 5

const iso = (gx: number, gy: number, z = 0): [number, number] => [
  ((gx - gy) * TW) / 2,
  ((gx + gy) * TH) / 2 - z,
]
const pts = (...p: [number, number][]) =>
  p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

const LABELS: Record<Piece, string> = {
  pasto: 'Pasto',
  camino: 'Camino',
  arbol: 'Árboles',
  juegos: 'Juegos infantiles',
  toldo: 'Toldo',
  maquinas: 'Máquinas de ejercicio',
  pileta: 'Pileta',
  cancha: 'Cancha',
  banca: 'Bancas',
  luminaria: 'Luminarias',
  edificio: 'Edificio',
  estacionamiento: 'Estacionamiento',
}

type Box = { x: number; y: number; w: number; d: number; z?: number; h: number }

// Three tones per solid (top, left, right) read as one light source, the way a hand-drawn isometric plate does.
function box(
  { x, y, w, d, z = 0, h }: Box,
  [top, left, right]: [string, string, string],
  key: string,
) {
  const zt = z + h
  return (
    <g key={key}>
      <polygon
        points={pts(
          iso(x, y + d, z),
          iso(x + w, y + d, z),
          iso(x + w, y + d, zt),
          iso(x, y + d, zt),
        )}
        fill={left}
      />
      <polygon
        points={pts(
          iso(x + w, y, z),
          iso(x + w, y + d, z),
          iso(x + w, y + d, zt),
          iso(x + w, y, zt),
        )}
        fill={right}
      />
      <polygon
        points={pts(iso(x, y, zt), iso(x + w, y, zt), iso(x + w, y + d, zt), iso(x, y + d, zt))}
        fill={top}
      />
    </g>
  )
}

const flat = (x: number, y: number, w: number, d: number, fill: string, key: string, inset = 0) => (
  <polygon
    key={key}
    points={pts(
      iso(x + inset, y + inset),
      iso(x + w - inset, y + inset),
      iso(x + w - inset, y + d - inset),
      iso(x + inset, y + d - inset),
    )}
    fill={fill}
  />
)

const cells = (x: number, y: number, w: number, d: number) =>
  Array.from({ length: w * d }, (_, i) => [x + (i % w), y + Math.floor(i / w)] as const)

function piece(e: ReturnType<typeof placed>, k: string): ReactNode {
  const { x, y, w, d } = e
  switch (e.tipo) {
    case 'pasto':
      return flat(x, y, w, d, '#cfe6b5', k)
    case 'camino':
      return flat(x, y, w, d, '#f8f5ee', k)
    case 'estacionamiento':
      return (
        <g key={k}>
          {flat(x, y, w, d, '#d6d6d0', `${k}a`)}
          {cells(x, y, w, d).map(([cx, cy]) => (
            <line
              key={`${cx}-${cy}`}
              x1={iso(cx + 0.5, cy + 0.15)[0]}
              y1={iso(cx + 0.5, cy + 0.15)[1]}
              x2={iso(cx + 0.5, cy + 0.85)[0]}
              y2={iso(cx + 0.5, cy + 0.85)[1]}
              stroke="#fff"
              strokeWidth="1"
            />
          ))}
        </g>
      )
    case 'cancha':
      return (
        <g key={k}>
          {flat(x, y, w, d, '#d98b62', `${k}a`)}
          <polygon
            points={pts(
              iso(x + 0.3, y + 0.3),
              iso(x + w - 0.3, y + 0.3),
              iso(x + w - 0.3, y + d - 0.3),
              iso(x + 0.3, y + d - 0.3),
            )}
            fill="none"
            stroke="#fff"
            strokeWidth="1.2"
          />
          <line
            x1={iso(x + w / 2, y + 0.3)[0]}
            y1={iso(x + w / 2, y + 0.3)[1]}
            x2={iso(x + w / 2, y + d - 0.3)[0]}
            y2={iso(x + w / 2, y + d - 0.3)[1]}
            stroke="#fff"
            strokeWidth="1.2"
          />
        </g>
      )
    case 'pileta': {
      const [cx, cy] = iso(x + w / 2, y + d / 2)
      return (
        <g key={k}>
          {flat(x, y, w, d, '#b9dcef', `${k}a`, 0.15)}
          {flat(x, y, w, d, '#8fc6e6', `${k}b`, 0.4)}
          <circle cx={cx} cy={cy - 3} r="2.2" fill="#fff" />
        </g>
      )
    }
    case 'arbol':
      return (
        <g key={k}>
          {cells(x, y, w, d).map(([cx, cy]) => {
            const [bx, by] = iso(cx + 0.5, cy + 0.5)
            return (
              <g key={`${cx}-${cy}`}>
                <ellipse cx={bx + 3} cy={by + 1} rx="9" ry="4.5" fill="rgb(40 60 20 / 0.14)" />
                <line x1={bx} y1={by} x2={bx} y2={by - 10} stroke="#8a6a4a" strokeWidth="2" />
                <circle cx={bx} cy={by - 15} r="8.5" fill="#76ad5f" />
                <circle cx={bx - 2.5} cy={by - 17.5} r="4" fill="#94c57a" />
              </g>
            )
          })}
        </g>
      )
    case 'banca':
      return (
        <g key={k}>
          {cells(x, y, w, d).map(([cx, cy]) =>
            box(
              { x: cx + 0.2, y: cy + 0.4, w: 0.6, d: 0.2, h: 3 },
              ['#c08a5b', '#a47148', '#8c5f3c'],
              `${cx}-${cy}`,
            ),
          )}
        </g>
      )
    case 'maquinas':
      return (
        <g key={k}>
          {cells(x, y, w, d).map(([cx, cy]) => (
            <g key={`${cx}-${cy}`}>
              {box(
                { x: cx + 0.2, y: cy + 0.2, w: 0.15, d: 0.15, h: 10 },
                ['#b8c0cc', '#8d99ae', '#76839b'],
                'a',
              )}
              {box(
                { x: cx + 0.65, y: cy + 0.6, w: 0.15, d: 0.15, h: 10 },
                ['#b8c0cc', '#8d99ae', '#76839b'],
                'b',
              )}
              {box(
                { x: cx + 0.2, y: cy + 0.2, w: 0.6, d: 0.55, z: 9, h: 1.2 },
                ['#5b8def', '#4a78d0', '#3c64b3'],
                'c',
              )}
            </g>
          ))}
        </g>
      )
    case 'juegos':
      return (
        <g key={k}>
          {flat(x, y, w, d, '#f3e2c2', `${k}a`, 0.05)}
          {box(
            {
              x: x + 0.15,
              y: y + 0.15,
              w: Math.max(0.6, w * 0.45),
              d: Math.max(0.6, d * 0.45),
              h: 12,
            },
            ['#f4a261', '#e07a4a', '#c8643a'],
            `${k}b`,
          )}
          {box(
            {
              x: x + w * 0.55,
              y: y + d * 0.5,
              w: Math.max(0.4, w * 0.3),
              d: Math.max(0.4, d * 0.3),
              h: 7,
            },
            ['#ffd166', '#e9b949', '#cf9f35'],
            `${k}c`,
          )}
          {box(
            { x: x + 0.15, y: y + d * 0.65, w: Math.max(0.3, w * 0.25), d: 0.25, h: 5 },
            ['#ef6f6c', '#d65654', '#b84442'],
            `${k}d`,
          )}
        </g>
      )
    case 'toldo': {
      const z = 22
      const corners: [number, number][] = [
        [x, y],
        [x + w, y],
        [x + w, y + d],
        [x, y + d],
      ]
      return (
        <g key={k}>
          {corners.map(([cx, cy]) => (
            <line
              key={`${cx}-${cy}`}
              x1={iso(cx, cy)[0]}
              y1={iso(cx, cy)[1]}
              x2={iso(cx, cy, z)[0]}
              y2={iso(cx, cy, z)[1]}
              stroke="#9a8f80"
              strokeWidth="1.2"
            />
          ))}
          <polygon
            points={pts(iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z))}
            fill="rgb(242 162 92 / 0.72)"
            stroke="#e08a43"
            strokeWidth="0.8"
          />
        </g>
      )
    }
    case 'luminaria':
      return (
        <g key={k}>
          {cells(x, y, w, d).map(([cx, cy]) => {
            const [bx, by] = iso(cx + 0.5, cy + 0.5)
            return (
              <g key={`${cx}-${cy}`}>
                <line x1={bx} y1={by} x2={bx} y2={by - 22} stroke="#6b7280" strokeWidth="1.2" />
                <circle cx={bx} cy={by - 23} r="2.4" fill="#ffd166" />
              </g>
            )
          })}
        </g>
      )
    case 'edificio':
      return box(
        {
          x: x + 0.05,
          y: y + 0.05,
          w: w - 0.1,
          d: d - 0.1,
          h: Math.min(140, (e.pisos ?? 4) * 3.2),
        },
        ['#e7eaf0', '#c9cfda', '#adb5c4'],
        k,
      )
  }
}

function Plate({ escena }: { escena: Escena }) {
  const order = drawOrder(escena.elementos)
  const tall = Math.max(
    30,
    ...escena.elementos.map((e) =>
      e.tipo === 'edificio' ? Math.min(140, (e.pisos ?? 4) * 3.2) : 0,
    ),
  )
  const [left] = iso(0, GRID)
  const [right] = iso(GRID, 0)
  const [, bottom] = iso(GRID, GRID)
  return (
    <svg
      viewBox={`${left - 8} ${-tall - 8} ${right - left + 16} ${bottom + PLATE + tall + 16}`}
      role="img"
      aria-label={`${escena.nombre}: ${[...new Set(escena.elementos.map((e) => LABELS[e.tipo].toLowerCase()))].join(', ')}`}
    >
      {box(
        { x: 0, y: 0, w: GRID, d: GRID, z: -PLATE, h: PLATE },
        ['#ece6d6', '#d9d1bd', '#c9c0aa'],
        'plate',
      )}
      {order.map((e, i) => (
        <g key={`${e.tipo}-${e.x}-${e.y}-${i}`}>
          <title>{LABELS[e.tipo]}</title>
          {piece(e, `p${i}`)}
        </g>
      ))}
    </svg>
  )
}

export function SceneView({ output }: { output: ToolOutput<'ilustrarProyecto'> }) {
  return (
    <figure className="scene">
      {output.titulo && <figcaption className="scene-title">{output.titulo}</figcaption>}
      <div className="scene-grid" data-count={output.escenas.length}>
        {output.escenas.map((escena) => (
          <section key={escena.nombre} className="scene-card">
            <Plate escena={escena} />
            <h4>{escena.nombre}</h4>
            <p>{escena.resumen}</p>
            <ul className="scene-legend">
              {[...new Set(escena.elementos.map((e) => e.tipo))]
                .filter((t) => t !== 'pasto' && t !== 'camino')
                .map((t) => (
                  <li key={t}>{LABELS[t]}</li>
                ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="scene-note">
        Ilustración de lo que describiste; no es un plano ni un diseño real.
      </p>
    </figure>
  )
}
