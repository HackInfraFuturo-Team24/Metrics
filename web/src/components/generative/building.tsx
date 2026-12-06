import { useState } from 'react'
import type { ToolOutput } from '#/lib/chat-types'
import {
  ETAPA_HINT,
  ETAPA_LABEL,
  ETAPAS,
  type Etapa,
  miniArt,
  stageArt,
  stageViewBox,
} from '#/lib/stages'

// The drawing is built from fixed pieces in lib/stages.ts; no text from the model or a tool goes into it.
export function StageSvg({ etapa, pisos, label }: { etapa: Etapa; pisos?: number; label: string }) {
  return (
    <svg
      className="bld-art"
      viewBox={stageViewBox(etapa, pisos)}
      role="img"
      aria-label={label}
      // oxlint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: stageArt(etapa, { pisos }) }}
    />
  )
}

export function StageMini({ etapa }: { etapa: Etapa }) {
  return (
    <svg
      viewBox="-22 -28 44 48"
      width="30"
      height="33"
      aria-hidden="true"
      // oxlint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: miniArt(etapa) }}
    />
  )
}

export function BuildingView({ output }: { output: ToolOutput<'mostrarEdificio'> }) {
  const [at, setAt] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const hito = at === null ? null : output.hitos[at]
  const etapa = hito?.etapa ?? output.etapa
  const pisos = output.pisos ?? undefined
  const advance = () => {
    const next = (at ?? -1) + 1
    if (next >= output.hitos.length) {
      setPlaying(false)
      setAt(null)
      return
    }
    setAt(next)
  }
  return (
    <figure className="bld">
      <header className="bld-head">
        <span className="pill">Etapa del proyecto</span>
        <b>{output.nombre}</b>
        {output.direccion && <span className="muted small">{output.direccion}</span>}
      </header>
      <div className="bld-stage">
        <StageSvg
          key={etapa}
          etapa={etapa}
          pisos={pisos}
          label={`${output.nombre}: ${ETAPA_LABEL[etapa]}`}
        />
        <div className="bld-caption">
          <b>{hito ? `${hito.fecha} · ${ETAPA_LABEL[etapa]}` : `Hoy · ${ETAPA_LABEL[etapa]}`}</b>
          <span className="muted small">{hito ? hito.texto : output.por_que}</span>
          {!hito && !output.respaldada && (
            <span className="bld-warn small">
              El dato que decide la etapa no aparece en ninguna herramienta de este chat: tómala
              como referencia.
            </span>
          )}
        </div>
      </div>
      <ol className="bld-strip" aria-label="Etapas posibles">
        {ETAPAS.map((e) => (
          <li key={e} data-on={e === etapa || undefined} title={ETAPA_HINT[e]}>
            <StageMini etapa={e} />
            <span>{ETAPA_LABEL[e]}</span>
          </li>
        ))}
      </ol>
      {output.hitos.length > 0 && (
        <div className="bld-timeline">
          <button
            type="button"
            className="bld-play"
            aria-label={playing ? 'Pausar la historia' : 'Reproducir la historia'}
            onClick={() => {
              if (playing) return setPlaying(false)
              setAt(at === null ? 0 : at)
              setPlaying(true)
            }}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <ol>
            {output.hitos.map((h, i) => (
              <li key={`${h.fecha}-${i}`}>
                <button
                  type="button"
                  aria-pressed={at === i}
                  onClick={() => {
                    setPlaying(false)
                    setAt(at === i ? null : i)
                  }}
                >
                  <StageMini etapa={h.etapa} />
                  <span>
                    <b>{h.fecha}</b>
                    <span className="muted">{h.texto}</span>
                  </span>
                </button>
                {h.fuente &&
                  (/^https?:\/\//.test(h.fuente) ? (
                    <a className="small" href={h.fuente} target="_blank" rel="noreferrer">
                      fuente
                    </a>
                  ) : (
                    <span className="muted small">{h.fuente}</span>
                  ))}
              </li>
            ))}
          </ol>
          {playing && (
            <i
              key={at}
              className="round-timer bld-timer"
              onAnimationEnd={advance}
              aria-hidden="true"
            />
          )}
        </div>
      )}
      <figcaption className="muted small">
        Ilustración de la etapa según los datos, no del edificio real. Las fechas salen de la ficha
        de la dirección o de la web.
      </figcaption>
    </figure>
  )
}
