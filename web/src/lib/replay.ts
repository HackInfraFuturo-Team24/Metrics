import type { ChatMessage, ChatPart, ToolOutput } from './chat-types'

type Sim = Extract<ToolOutput<'simularProyecto'>, { error: null }>
export type Frame = { messages: ChatMessage[]; wait: number }

const DECIDE_STEPS = 8
const TEXT_STEPS = 8

// A saved run only keeps the final snapshot; the earlier ones are rebuilt from it in the order agents decided
// (orden) and the stance each agent held in every round (pasos), so nothing shown is new data.
export function simulationSteps(final: Sim): Sim[] {
  const order = (e: Sim['explicados'][number], i: number) => e.orden || i + 1
  const ranked = final.explicados.map((e, i) => ({ id: e.id, at: order(e, i), pasos: e.pasos }))
  const byId = new Map(ranked.map((r) => [r.id, r]))
  const total = ranked.length
  const out: Sim[] = []
  for (let k = 1; k <= DECIDE_STEPS; k++) {
    const decided = Math.round((total * k) / DECIDE_STEPS)
    const done = (id: number) => (byId.get(id)?.at ?? Infinity) <= decided
    out.push({
      ...final,
      fase: 'rondas',
      explicando: true,
      ronda: 0,
      razonados: decided,
      cambiaron: 0,
      calibracion: null,
      rondas: [],
      grupos: final.grupos.map((g) => ({ ...g, rondas: [], cambiaron: 0 })),
      explicados: final.explicados.filter((e, i) => order(e, i) <= decided),
      puntos: final.puntos.map((p) => ({
        ...p,
        postura: done(p.id) ? (byId.get(p.id)?.pasos[0]?.postura ?? p.postura) : null,
        explicado: done(p.id) && p.explicado,
      })),
    })
  }
  for (let r = 0; r < final.ronda; r++) {
    out.push({
      ...final,
      fase: 'rondas',
      explicando: false,
      ronda: r,
      rondas: final.rondas.slice(0, r + 1),
      grupos: final.grupos.map((g) => ({ ...g, rondas: g.rondas.slice(0, r + 1) })),
      puntos: final.puntos.map((p) => ({
        ...p,
        postura: byId.get(p.id)?.pasos[r]?.postura ?? p.postura,
      })),
    })
  }
  return out
}

const isTool = (part: ChatPart): part is Extract<ChatPart, { toolCallId: string }> =>
  'toolCallId' in part

function textSteps(text: string) {
  const words = text.split(/(?<=\s)/)
  const size = Math.max(1, Math.ceil(words.length / TEXT_STEPS))
  return Array.from({ length: Math.ceil(words.length / size) }, (_, i) =>
    words.slice(0, (i + 1) * size).join(''),
  )
}

// Frames for replaying a saved conversation in about half a minute: text arrives in pieces, each tool shows its
// loading state, and a simulation goes through its agents and rounds before its final result.
export function replayFrames(messages: ChatMessage[]): Frame[] {
  const frames: Frame[] = []
  messages.forEach((message, m) => {
    const before = messages.slice(0, m)
    if (message.role !== 'assistant') {
      frames.push({ messages: [...before, message], wait: 700 })
      return
    }
    const shown: ChatPart[] = []
    const emit = (part: ChatPart | null, wait: number) =>
      frames.push({
        messages: [...before, { ...message, parts: part ? [...shown, part] : [...shown] }],
        wait,
      })
    for (const part of message.parts) {
      if (part.type === 'text') {
        for (const text of textSteps(part.text)) emit({ ...part, text }, 90)
      } else if (isTool(part) && part.state === 'output-available') {
        emit({ ...part, state: 'input-available', output: undefined } as ChatPart, 650)
        if (part.type === 'tool-simularProyecto' && part.output.error === null)
          for (const output of simulationSteps(part.output))
            emit({ ...part, output, preliminary: true } as ChatPart, 700)
      }
      shown.push(part)
    }
    emit(null, 500)
  })
  return frames
}
