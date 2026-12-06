import { Suspense, use, useState } from 'react'
import { type FollowUps, getFollowUps } from '#/lib/followups'
import { useChatActions } from '../chat-context'
import { Icon } from '../icons'

type Props = {
  id: string
  pregunta: string
  respuesta: string
  simulacion: { proyecto: string; pregunta: string } | null
}

const EMPTY: FollowUps = { seguimientos: [], variantes: [] }
const cache = new Map<string, Promise<FollowUps>>()

const load = ({ id, ...data }: Props) => {
  let pending = cache.get(id)
  if (!pending) {
    pending = getFollowUps({
      data: {
        pregunta: data.pregunta.slice(0, 2000),
        respuesta: data.respuesta.slice(0, 4000),
        simulacion: data.simulacion,
      },
    }).catch(() => EMPTY)
    cache.set(id, pending)
  }
  return pending
}

const variantPrompt = (proyecto: string, change: string) =>
  `Repite la simulación de «${proyecto}» cambiando solo esto: ${change}. Mantén el lugar, las mismas preguntas de encuesta (valores), la misma pregunta, las mismas alternativas y la misma cantidad de agentes, para comparar.`

function Suggestions(props: Props) {
  const { seguimientos, variantes } = use(load(props))
  const { send, busy } = useChatActions()
  const [own, setOwn] = useState('')
  const sim = props.simulacion
  if (!seguimientos.length && !sim) return null
  return (
    <div className="next-steps">
      {sim && (
        <section className="next-group" aria-label="Probar una variante">
          <h4>
            <Icon name="layers" /> Probar una variante
          </h4>
          <div className="next-chips">
            {variantes.map((v) => (
              <button
                type="button"
                key={v}
                className="next-chip variant"
                disabled={busy}
                onClick={() => send(variantPrompt(sim.proyecto, v))}
              >
                {v}
              </button>
            ))}
            <form
              className="next-own"
              onSubmit={(event) => {
                event.preventDefault()
                if (!own.trim()) return
                send(variantPrompt(sim.proyecto, own.trim()))
                setOwn('')
              }}
            >
              <input
                aria-label="Otra variante del proyecto"
                placeholder="Otra variante…"
                value={own}
                maxLength={120}
                disabled={busy}
                onChange={(event) => setOwn(event.target.value)}
              />
            </form>
          </div>
        </section>
      )}
      {seguimientos.length > 0 && (
        <section className="next-group" aria-label="Seguir preguntando">
          <h4>
            <Icon name="spark" /> Seguir preguntando
          </h4>
          <div className="next-chips">
            {seguimientos.map((q) => (
              <button
                type="button"
                key={q}
                className="next-chip"
                disabled={busy}
                onClick={() => send(q)}
              >
                {q}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export function NextSteps(props: Props) {
  return (
    <Suspense
      fallback={
        <div className="next-steps" aria-busy="true" aria-label="Preparando sugerencias">
          <span className="next-skeleton" />
          <span className="next-skeleton" />
          <span className="next-skeleton" />
        </div>
      }
    >
      <Suggestions {...props} />
    </Suspense>
  )
}
