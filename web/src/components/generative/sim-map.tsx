import { Suspense, use, useId, useState } from 'react'
import { getMapShapes } from '#/lib/map'
import { ETAPA_LABEL, STAGE_ANCHOR, stageArt } from '#/lib/stages'
import { TEMA_LABEL, temasOf } from '#/lib/themes'
import { colorFor, type Simulation } from '../tools/views'

type Explained = Simulation['explicados'][number]

const HALF_W = 300
const HALF_H = 196
const EDGE_X = 312
const EDGE_Y = 202
const clamp = (v: number, edge: number) => Math.max(-edge, Math.min(edge, v))
const quantile = (values: number[], q: number) => {
  const sorted = values.reduce<number[]>((acc, v) => {
    const at = acc.findIndex((x) => x > v)
    return at < 0 ? [...acc, v] : [...acc.slice(0, at), v, ...acc.slice(at)]
  }, [])
  return sorted[Math.floor(q * (sorted.length - 1))] ?? 0
}
const NO_MOTIVE = 'Sin respaldo'

const shapes = new Map<string, Promise<string[]>>()
const shapesFor = (lat: number, lon: number, ancho: number, alto: number) => {
  const key = `${lat.toFixed(5)},${lon.toFixed(5)},${Math.round(ancho / 100)},${Math.round(alto / 100)}`
  if (!shapes.has(key))
    shapes.set(
      key,
      getMapShapes({ data: { lat, lon, ancho, alto } }).catch(() => {
        shapes.delete(key)
        return []
      }),
    )
  return shapes.get(key)!
}

function Blocks({ load }: { load: Promise<string[]> }) {
  return use(load).map((d, i) => <path key={i} d={d} />)
}

// Linear and fitted to the agents, so every agent sits where its block is.
const projector = (reach: { x: number; y: number }) => {
  const k = Math.min(HALF_W / reach.x, HALF_H / reach.y)
  return { k, at: (x: number, y: number) => [x * k, -y * k] as const }
}

const circle = (r: number) => `M${r},0a${r},${r} 0 1,0 ${-2 * r},0a${r},${r} 0 1,0 ${2 * r},0z`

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
        d={`${circle(outer)}${inner ? circle(inner) : ''}`}
      />
    </>
  )
}

const stanceOf = (e: Explained) => (e.razonamiento.rechazo ? NO_MOTIVE : e.razonamiento.postura)
const shortRing = (grupo: string) => grupo.split(' · ')[0].replace(/\s*\(.*\)$/, '')

// One arc per thing heard in a round: from who spoke to who listened, in the color of what was said.
type Arc = { from: Explained; to: Explained; said: string; convinced: boolean }

export function conversationOf(explicados: Explained[], round: number) {
  const byId = new Map(explicados.map((e) => [e.id, e]))
  const at = (e: Explained, r: number) => e.pasos[r]?.postura ?? stanceOf(e)
  const arcs: Arc[] = []
  for (const to of explicados) {
    const step = to.pasos[round]
    if (!step?.oyo?.length) continue
    const before = at(to, round - 1)
    for (const id of step.oyo) {
      const from = byId.get(id)
      if (!from) continue
      const said = at(from, round - 1)
      arcs.push({ from, to, said, convinced: step.postura !== before && step.postura === said })
    }
  }
  return arcs
}

// The next note usually comes from another stance, so the feed reads as the neighborhood and not one side.
function nextFrom(pool: Explained[], now: string | null) {
  const others = pool.filter((e) => stanceOf(e) !== now)
  const from = others.length && Math.random() < 0.7 ? others : pool
  return from[Math.floor(Math.random() * from.length)]
}

export function SimMap({
  output,
  onSelect,
  tints,
}: {
  output: Simulation
  onSelect: (id: number) => void
  tints: { near: string | null; far: string | null }
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const { puntos, explicados, opciones, mapa } = output
  const [round, setRound] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [tilted, setTilted] = useState(false)
  const etapa = 'etapa' in output ? output.etapa : null
  const [note, setNote] = useState<{ n: number; id: number | null }>({ n: 0, id: null })

  // Most agents fill the frame; the few far ones sit on its edge instead of shrinking the whole sector.
  const far = (axis: 'x' | 'y') =>
    Math.max(
      1300,
      quantile(
        puntos.map((p) => Math.abs(p[axis])),
        0.85,
      ) * 1.15,
    )
  const reach = { x: far('x'), y: far('y') }
  const { k, at: project } = projector(reach)
  const at = (x: number, y: number) => {
    const [px, py] = project(x, y)
    return [clamp(px, EDGE_X), clamp(py, EDGE_Y)] as const
  }
  const isFar = (p: { x: number; y: number }) => {
    const [px, py] = project(p.x, p.y)
    return Math.abs(px) > EDGE_X || Math.abs(py) > EDGE_Y
  }
  const farIds = new Set(puntos.filter(isFar).map((p) => p.id))
  const outside = farIds.size
  // Far agents are counted but not drawn: stacked on the edge they read as a wall of dots in the wrong place.
  const farSides = [...farIds].reduce<Map<string, { n: number; x: number; y: number }>>(
    (sides, id) => {
      const p = puntos.find((q) => q.id === id)!
      const [px, py] = project(p.x, p.y)
      const side =
        Math.abs(px) / EDGE_X >= Math.abs(py) / EDGE_Y ? (px < 0 ? '←' : '→') : py < 0 ? '↑' : '↓'
      const prev = sides.get(side) ?? { n: 0, x: 0, y: 0 }
      const [cx, cy] = at(p.x, p.y)
      sides.set(side, { n: prev.n + 1, x: prev.x + cx, y: prev.y + cy })
      return sides
    },
    new Map(),
  )
  const byId = new Map(explicados.map((e) => [e.id, e]))
  const done = output.fase === 'lista'
  const talked =
    done && output.ronda > 0 && explicados.some((e) => e.pasos.some((s) => s.oyo?.length))
  const shown = round ?? output.ronda
  const stanceAt = (id: number, fallback: string | null) => {
    const e = byId.get(id)
    return (e && (e.pasos[shown]?.postura ?? (shown === 0 ? stanceOf(e) : null))) ?? fallback
  }
  const arcs = talked && round !== null && shown > 0 ? conversationOf(explicados, shown) : []
  const changed = new Set(arcs.filter((a) => a.convinced).map((a) => a.to.id))

  const pool = explicados.filter((e) => stanceOf(e) !== NO_MOTIVE && e.razonamiento.razones[0])
  const current = (note.id !== null && byId.get(note.id)) || pool[0] || null
  const nextNote = () => {
    if (!pool.length) return
    const next = nextFrom(pool, current ? stanceOf(current) : null)
    setNote((s) => ({ n: s.n + 1, id: next.id }))
  }

  const nearR = 300 * k
  const farR = 1000 * k
  const centro = mapa && 'centro' in mapa ? mapa.centro : null
  const legacy = mapa && 'manzanas' in mapa ? (mapa as { manzanas: string[] }).manzanas : null
  // Older saved runs only carry labels for the first kilometer.
  const labels = mapa?.etiquetas_todo ?? mapa?.etiquetas ?? []
  const advance = () => {
    const next = (round ?? 0) + 1
    if (next > output.ronda) {
      setPlaying(false)
      return
    }
    setRound(next)
  }

  return (
    <figure className="sim-map">
      <div className="map-tools">
        {etapa && (
          <button
            type="button"
            className="map-tilt"
            aria-pressed={tilted}
            onClick={() => setTilted((t) => !t)}
          >
            {tilted ? 'Volver al plano' : `Ver edificio · ${ETAPA_LABEL[etapa]}`}
          </button>
        )}
        {talked && (
          <fieldset className="seg rounds">
            <legend className="sr-only">Ronda de conversación</legend>
            <button
              type="button"
              className="play"
              aria-label={playing ? 'Pausar la conversación' : 'Reproducir la conversación'}
              onClick={() => {
                if (playing) return setPlaying(false)
                setRound(shown >= output.ronda ? 0 : shown)
                setPlaying(true)
              }}
            >
              {playing ? '❚❚' : '▶'}
            </button>
            {Array.from({ length: output.ronda + 1 }, (_, r) => (
              <button
                key={r}
                type="button"
                aria-pressed={round === r}
                onClick={() => {
                  setPlaying(false)
                  setRound(r)
                }}
              >
                {r === 0 ? 'Inicio' : `Ronda ${r}`}
              </button>
            ))}
          </fieldset>
        )}
        {playing && (
          <i key={shown} className="round-timer" onAnimationEnd={advance} aria-hidden="true" />
        )}
      </div>
      <div className="sim-map-frame">
        <svg viewBox="-320 -210 640 420" role="img" aria-label="Mapa de posturas por distancia">
          <defs>
            <clipPath id={`${uid}clip`}>
              <rect x="-320" y="-210" width="640" height="420" rx="18" />
            </clipPath>
          </defs>
          <g clipPath={`url(#${uid}clip)`}>
            <rect x="-320" y="-210" width="640" height="420" className="map-ground" />
            <g className="map-world" data-tilted={tilted || undefined}>
              <g className="map-blocks" transform={`scale(${k})`}>
                {centro ? (
                  <Suspense fallback={null}>
                    <Blocks load={shapesFor(centro.lat, centro.lon, 320 / k, 210 / k)} />
                  </Suspense>
                ) : (
                  legacy?.map((d, i) => <path key={i} d={d} />)
                )}
              </g>
              {tints.far && (
                <RingTint id={`${uid}far`} color={tints.far} inner={nearR} outer={farR} />
              )}
              {tints.near && (
                <RingTint id={`${uid}near`} color={tints.near} inner={0} outer={nearR} />
              )}
              <circle className="map-ring far" r={farR} />
              <circle className="map-ring" r={nearR} />
              <text className="map-label" x="4" y={-nearR - 3}>
                300 m
              </text>
              <text className="map-label" x="4" y={-farR - 3}>
                1 km
              </text>
              {labels.map((e) => {
                const [x, y] = at(e.x, e.y)
                return (
                  <text key={e.texto} className="map-place" x={x} y={y} textAnchor="middle">
                    {e.texto}
                  </text>
                )
              })}
              <g className="map-arcs" key={`arcs-${shown}`}>
                {arcs.map((a, i) => {
                  const from = puntos.find((p) => p.id === a.from.id)
                  const to = puntos.find((p) => p.id === a.to.id)
                  if (!from || !to || farIds.has(from.id) || farIds.has(to.id)) return null
                  const [x1, y1] = at(from.x, from.y)
                  const [x2, y2] = at(to.x, to.y)
                  const mx = (x1 + x2) / 2 - (y2 - y1) * 0.25
                  const my = (y1 + y2) / 2 + (x2 - x1) * 0.25
                  return (
                    <path
                      key={`${a.from.id}-${a.to.id}`}
                      className={`map-arc${a.convinced ? ' convinced' : ''}`}
                      d={`M${x1},${y1}Q${mx},${my} ${x2},${y2}`}
                      pathLength={1}
                      style={
                        {
                          stroke: colorFor(a.said, opciones),
                          '--d': `${(i % 40) * 30}ms`,
                        } as React.CSSProperties
                      }
                    >
                      <title>
                        {`${a.from.perfil} → ${a.to.perfil}: «${a.said}»${a.from.razonamiento.razones[0] ? `, porque ${a.from.razonamiento.razones[0]}` : ''}`}
                      </title>
                    </path>
                  )
                })}
              </g>
              {[...farSides].map(([side, f]) => {
                const x = (f.x / f.n) * 0.94
                const y = (f.y / f.n) * 0.94
                const anchor = side === '←' ? 'start' : side === '→' ? 'end' : 'middle'
                return (
                  <text key={side} className="map-far" x={x} y={y} textAnchor={anchor}>
                    {side === '→' ? `${f.n} más lejos ${side}` : `${side} ${f.n} más lejos`}
                  </text>
                )
              })}
              {puntos.map((p) => {
                if (farIds.has(p.id)) return null
                const [x, y] = at(p.x, p.y)
                const stance = stanceAt(p.id, p.postura)
                const ready = stance !== null
                const classes = [
                  'map-dot',
                  p.explicado && 'explained',
                  changed.has(p.id) && 'changed',
                  current?.id === p.id && 'speaking',
                ]
                  .filter(Boolean)
                  .join(' ')
                return (
                  <circle
                    key={p.id}
                    className={classes}
                    data-ready={ready || undefined}
                    cx={x}
                    cy={y}
                    r={p.explicado ? 4.6 : 3}
                    style={{ fill: colorFor(stance, opciones) }}
                    onClick={p.explicado ? () => onSelect(p.id) : undefined}
                  >
                    <title>{`${stance ?? 'Sin responder'} · ${Math.round(Math.hypot(p.x, p.y))} m`}</title>
                  </circle>
                )
              })}
              <rect className="map-site" x="-7" y="-7" width="14" height="14" rx="3" />
            </g>
            {etapa && tilted && (
              <g
                className="map-building"
                transform={`scale(0.8) translate(${-STAGE_ANCHOR[0]},${-STAGE_ANCHOR[1]})`}
                // oxlint-disable-next-line react/no-danger
                dangerouslySetInnerHTML={{ __html: stageArt(etapa, { suelo: false }) }}
              />
            )}
          </g>
        </svg>
        {current && !playing && (
          <div className="map-feed" aria-live="polite">
            <button
              key={note.n}
              type="button"
              className="map-note"
              onAnimationEnd={(e) => e.target === e.currentTarget && nextNote()}
              onClick={() => onSelect(current.id)}
            >
              <i
                className="map-note-icon"
                style={{ background: colorFor(stanceOf(current), opciones) }}
                aria-hidden="true"
              >
                {current.perfil.trim().charAt(0)}
              </i>
              <span className="map-note-body">
                <span className="map-note-who">
                  <b>{current.perfil}</b> · {shortRing(current.grupo)} ·{' '}
                  <span style={{ color: colorFor(stanceOf(current), opciones) }}>
                    {stanceOf(current)}
                  </span>
                </span>
                <q>{current.razonamiento.razones[0]}</q>
                <span className="tema-row">
                  {temasOf(current.razonamiento).map((t) => (
                    <span key={t} className="tema">
                      {TEMA_LABEL[t]}
                    </span>
                  ))}
                </span>
              </span>
            </button>
          </div>
        )}
      </div>
      {talked && <Conversation output={output} round={shown} onSelect={onSelect} />}
      <figcaption className="muted small">
        {`Manzanas reales del censo, todo a escala: cada punto está en la manzana del agente${outside ? `; ${outside} ${outside === 1 ? 'agente vive' : 'agentes viven'} más lejos: ${outside === 1 ? 'se cuenta' : 'se cuentan'} en los anillos, pero no ${outside === 1 ? 'se dibuja' : 'se dibujan'}` : ''}.`}{' '}
        El color de cada anillo es la postura que más se repite en él. Los puntos con borde explican
        su postura: tócalos.
      </figcaption>
    </figure>
  )
}

function Conversation({
  output,
  round,
  onSelect,
}: {
  output: Simulation
  round: number
  onSelect: (id: number) => void
}) {
  const all = Array.from({ length: output.ronda }, (_, r) =>
    conversationOf(output.explicados, r + 1),
  ).flat()
  const convinced = all.filter((a) => a.convinced)
  const themes = new Map<string, number>()
  for (const a of convinced)
    for (const t of temasOf(a.from.razonamiento)) themes.set(t, (themes.get(t) ?? 0) + 1)
  const top = [...themes].reduce<[string, number] | null>(
    (b, e) => (!b || e[1] > b[1] ? e : b),
    null,
  )
  const moved =
    round > 0 ? conversationOf(output.explicados, round).filter((a) => a.convinced) : convinced
  const shown = [...new Set(moved.map((a) => a.to))].slice(0, 5).map((to) => ({
    to,
    from: moved.filter((a) => a.to === to),
  }))
  return (
    <div className="talk">
      <p className="small">
        <b>
          En {output.ronda} {output.ronda === 1 ? 'ronda' : 'rondas'}, {output.cambiaron} de{' '}
          {output.agentes} cambiaron de postura.
        </b>{' '}
        <span className="muted">
          {all.length} conversaciones entre vecinos
          {top && output.cambiaron > 0
            ? `; lo que más convenció: «${TEMA_LABEL[top[0] as keyof typeof TEMA_LABEL]}».`
            : '.'}{' '}
          Un cambio solo cuenta si sigue calzando con cómo le afecta el proyecto, así que las líneas
          tenues no movieron a nadie.
        </span>
      </p>
      {shown.length > 0 && (
        <ul className="talk-list small">
          {shown.map(({ to, from }) => (
            <li key={to.id}>
              <button type="button" onClick={() => onSelect(to.id)}>
                <span>
                  <b>{to.perfil}</b> ({shortRing(to.grupo)}) pasó a{' '}
                  <b style={{ color: colorFor(from[0].said, output.opciones) }}>«{from[0].said}»</b>{' '}
                  tras escuchar a {from.map((a) => a.from.perfil).join(' y a ')}
                </span>
                {from[0].from.razonamiento.razones[0] && (
                  <q className="muted">{from[0].from.razonamiento.razones[0]}</q>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
