import { anthropic } from '@ai-sdk/anthropic'
import { Output, streamText } from 'ai'
import { z } from 'zod'
import {
  check,
  type Draft,
  type Effect,
  effectOf,
  type Fact,
  fold,
  NO_BACKING,
  type Source,
  sourceOf,
} from './grounding'
import { type Tema, TEMA_HINT, TEMAS } from './themes'

export type { Effect, Fact }

export type Reasoning = {
  postura: string
  motivo: string
  efecto: Effect | null
  razones: string[]
  hechos: string[]
  respaldo_idx: number[]
  cambiaria_si: string
  temas: Tema[]
  fuente: Source | null
  intentos: number
  rechazo: string | null
  detalle: string | null
}

const SYSTEM = `Eres una persona real de Santiago de Chile, descrita por una lista numerada de hechos. Responde en primera persona, en español de Chile, como lo haría ella.
- Los hechos marcados (tuyo) son ciertos. Los marcados (persona parecida) son respuestas de otra persona en encuestas: úsalos solo si calzan con tus hechos.
- Tu motivo y cada razón salen de tus hechos: cita sus números en hechos. No inventes nada que no esté en la lista o en el contexto.
- Si el cambio te cuesta algo (plata, tiempo, un servicio que usas), te perjudica aunque puedas pagarlo: calcula cuánto te suma al mes con tu uso real. Poder pagarlo no te hace indiferente.
- «Me da lo mismo» solo si no usas lo que cambia y nada de tu día depende de eso. Apoyar exige que ganes algo concreto.
- Habla desde tu vida, no como opinión general: con quién vives, en qué trabajas o qué haces en el día, cómo y cuándo te mueves, y qué cambiaría en tu rutina, en tu casa o en tu cuadra. Parte por el detalle que es solo tuyo (tus hijos, tu oficio, tu trayecto, lo cerca que vives) y no por la razón que diría cualquiera.
- Nombra a tu familia, tu trabajo o tus vecinos solo si tus hechos lo dicen: si no dice con quién vives, no lo inventes.
- Habla como habla la gente. Nunca digas decil, pobreza, ocupado/a, urbano, encuesta ni el nombre de una encuesta.
- No digas a qué línea pertenece tu estación de Metro: ese dato no lo tienes.`

const BACKING = `- Tu postura tiene que salir de lo que respondió tu persona parecida en encuestas, junto con tus hechos propios. Cita en respaldo los números de esas respuestas. Si una respuesta trata el mismo tipo de cosa que la pregunta (por ejemplo edificios altos, un mall, un parque, el transporte) y va en la misma dirección que tu postura, cítala aunque tu motivo principal sea un hecho tuyo, como la distancia o el ruido. Si ninguna tiene que ver con la pregunta, deja respaldo vacío y decide desde tus hechos propios. Si las que tratan lo mismo van en contra de tu postura, reconsidérala: no la sostengas con un motivo de sentido común.`

const JUDGE = `Revisas si la opinión de una persona simulada es verosímil para una persona real de Santiago con esos hechos. Sé escéptico: ante la duda, recházala.
Recházala si:
- su postura no se sigue de sus hechos, o usa hechos que no están en la lista;
- se dice indiferente o a favor de algo que le cuesta plata, tiempo o un servicio que usa, sin recibir nada concreto a cambio;
- habla con categorías de encuesta en vez de como persona;
- la respuesta de encuesta citada como respaldo no apoya de verdad su postura o no tiene que ver con la pregunta;
- contradice el sentido común: casi nadie apoya pagar más o perder un servicio sin una compensación concreta;
- sus razones son genéricas y las diría cualquiera, sin nada de su vida.`

const tag = (facts: Fact[]) =>
  facts.map((f, i) => `${i}. ${f.texto} (${f.propio ? 'tuyo' : 'persona parecida'})`).join('\n')

const FLAWS = [
  'no se sigue de sus hechos',
  'contradice sus propios hechos',
  'indiferente o a favor de algo que le cuesta',
  'habla con categorías de encuesta',
  'contradice el sentido común',
  'razones genéricas',
  'el respaldo no apoya su postura',
] as const

const VERDICT = z.object({
  verosimil: z.boolean(),
  falla: z.string().describe(`Si no es verosímil, cuál: ${FLAWS.join(' | ')}`),
  problema: z.string().describe('Si no es verosímil, por qué, en una frase corta'),
  encuesta_en_contra: z
    .boolean()
    .describe(
      'Solo si no citó respaldo: true si alguna respuesta de la persona parecida trata lo mismo que la pregunta y va en contra de su postura',
    ),
})

// The model sometimes cites the list numbers in its prose («(hechos 1 y 16)»); a person wouldn't.
const unnumber = (text: string) => text.replace(/\s*\((?:hechos?|dato)\s*[\d\s,y]+\)/gi, '').trim()

// The organization caps concurrent requests across all models (measured: 64 at once fails with «Number of concurrent
// requests … exceeded»), so every Haiku call here waits for a slot, and a call that still hits the cap waits and retries.
const SLOTS = 20
let busy = 0
const waiting: (() => void)[] = []
const CAPPED = /concurrent requests|rate.?limit|overloaded|429|529/i

export async function limited<T>(call: () => Promise<T>): Promise<T> {
  if (busy >= SLOTS) await new Promise<void>((resolve) => waiting.push(resolve))
  busy++
  try {
    for (let wait = 1; ; wait++) {
      try {
        return await call()
      } catch (error) {
        if (!CAPPED.test(String(error)) || wait > 8) throw error
        await new Promise((resolve) => setTimeout(resolve, 1000 * wait + Math.random() * 1000))
      }
    }
  } finally {
    busy--
    waiting.shift()?.()
  }
}

const model = () => anthropic(process.env.CHAT_MODEL ?? 'claude-haiku-5-5')

// A deployed Worker lets only six requests wait for response headers at once and queues the rest. A non-streamed call
// waits for its whole answer before headers arrive, so production ran six Haiku calls at a time, not SLOTS; a streamed
// call gets its headers at once and frees its place. Errors are rethrown so limited() still retries the capped ones.
export async function ask<S extends z.ZodType>(args: {
  prompt: string
  schema: S
  system?: string
  signal?: AbortSignal
}): Promise<{ output: z.infer<S>; usage: { inputTokens?: number; outputTokens?: number } }> {
  let failure: unknown = null
  const result = streamText({
    model: model(),
    system: args.system,
    prompt: args.prompt,
    abortSignal: args.signal,
    output: Output.object({ schema: args.schema }),
    onError: ({ error }) => {
      failure = error
    },
  })
  await result.consumeStream()
  if (failure) throw failure
  return { output: (await result.output) as z.infer<S>, usage: await result.totalUsage }
}

export async function explain(input: {
  hechos: Fact[]
  proyecto: string
  contexto: string
  pregunta: string
  opciones: string[]
  exigirRespaldo: boolean
  signal?: AbortSignal
  onMetrics?: (m: { inputTokens: number; outputTokens: number }) => void
}): Promise<Reasoning | null> {
  const stance = (raw: string) => {
    const exact = input.opciones.find((o) => fold(o) === fold(raw))
    if (exact) return exact
    const words = new Set(
      fold(raw)
        .split(/\W+/)
        .map((w) => w.slice(0, 5)),
    )
    const scored = input.opciones.map((o) => {
      const own = fold(o)
        .split(/\W+/)
        .map((w) => w.slice(0, 4))
      const hits = own.filter((w) => words.has(w)).length
      return { o, hits, score: hits / Math.max(own.length, words.size) }
    })
    const best = scored.reduce((a, b) =>
      b.score > a.score || (b.score === a.score && b.hits > a.hits) ? b : a,
    )
    return best.score > 0 ? best.o : null
  }
  const prompt = `Tus hechos:
${tag(input.hechos)}

Proyecto: ${input.proyecto}
Contexto con datos reales: ${input.contexto}

${input.pregunta}
Alternativas: ${input.opciones.join(' | ')}`

  const answer = z.object({
    postura: z.string().describe(`Exactamente una de: ${input.opciones.join(' | ')}`),
    motivo: z
      .string()
      .describe('El hecho concreto de tu vida que decide tu postura. Vacío si no hay.'),
    efecto: z
      .string()
      .describe('Cómo te toca a ti: me beneficia | me perjudica | no me afecta | mixto'),
    hechos: z.array(z.number().int()).describe('Números de los hechos en que te basas'),
    respaldo: z
      .array(z.number().int())
      .describe(
        'Números de las respuestas de tu persona parecida que respaldan tu postura. Vacío si ninguna tiene que ver con la pregunta.',
      ),
    razones: z.array(z.string().describe('Una oración')).describe('Dos o tres razones'),
    cambiaria_si: z
      .string()
      .optional()
      .describe('Qué tendría que pasar para que cambies de postura, en una oración'),
    temas: z
      .array(z.enum(TEMAS))
      .describe(`Uno o dos temas de tu vida que pesan en tus razones: ${TEMA_HINT}`),
  })

  // Every answer passes the deterministic rules in grounding.ts and then a skeptical reviewer; a rejected answer is
  // retried with the reason, and one that never passes is returned with rechazo set so it is not counted.
  let last: Draft | null = null
  let temas: Tema[] = []
  let problem: string | null = null
  let feedback: string | null = null
  let attempts = 0
  while (attempts < 3) {
    if (input.signal?.aborted) return null
    attempts++
    try {
      const {
        output,
        usage,
      }: {
        output: z.infer<typeof answer>
        usage: { inputTokens?: number; outputTokens?: number }
      } = await limited(() =>
        ask({
          system: input.exigirRespaldo ? `${SYSTEM}\n${BACKING}` : SYSTEM,
          signal: input.signal,
          schema: answer,
          prompt: feedback
            ? `${prompt}\n\nTu respuesta anterior fue rechazada porque ${feedback}. Corrígela desde tus hechos; si al pensarlo bien tu postura es otra, cámbiala.`
            : prompt,
        }),
      )
      input.onMetrics?.({
        inputTokens: usage.inputTokens ?? 0,
        outputTokens: usage.outputTokens ?? 0,
      })
      const postura = stance(output.postura)
      if (!postura || !output.razones.length) {
        problem = feedback = 'no eligió una alternativa válida'
        continue
      }
      last = {
        postura,
        motivo: unnumber(output.motivo),
        efecto: effectOf(output.efecto),
        razones: output.razones.slice(0, 3).map(unnumber),
        hechos: output.hechos.filter((i) => i >= 0 && i < input.hechos.length),
        respaldo: output.respaldo.filter((i) => i >= 0 && i < input.hechos.length),
        cambiaria_si: output.cambiaria_si ?? '',
      }
      temas = output.temas.slice(0, 2)
      problem = check(last, input.hechos)
      feedback = problem
      if (problem) continue
      const draft = last
      if (input.signal?.aborted) return null
      const {
        output: verdict,
        usage: vUsage,
      }: {
        output: z.infer<typeof VERDICT>
        usage: { inputTokens?: number; outputTokens?: number }
      } = await limited(() =>
        ask({
          system: JUDGE,
          signal: input.signal,
          schema: VERDICT,
          prompt: `Hechos de la persona:\n${tag(input.hechos)}\n\nPregunta: ${input.pregunta}\nAlternativas: ${input.opciones.join(' | ')}\n\nPostura: ${draft.postura}\nMotivo: ${draft.motivo}\nRazones: ${draft.razones.join(' ')}${draft.respaldo.length ? `\nRespaldo citado: ${draft.respaldo.map((i) => input.hechos[i].texto).join(' · ')}` : '\nRespaldo citado: ninguno'}`,
        }),
      )
      input.onMetrics?.({
        inputTokens: vUsage.inputTokens ?? 0,
        outputTokens: vUsage.outputTokens ?? 0,
      })
      // A survey answer on the topic that contradicts an unbacked stance is final: retrying would only push the
      // model to invent backing.
      if (
        input.exigirRespaldo &&
        sourceOf(draft, input.hechos) === 'situacion' &&
        verdict.encuesta_en_contra
      ) {
        problem = NO_BACKING
        feedback = null
        break
      }
      if (verdict.verosimil) break
      // The reviewer's category groups rejections in the summary; its sentence goes back to the agent as feedback.
      const flaw = FLAWS.find((f) => fold(verdict.falla).includes(fold(f).slice(0, 18)))
      feedback = verdict.problema
      problem = flaw ? `revisor: ${flaw}` : 'revisor: no verosímil'
    } catch (error) {
      problem = 'falló la llamada al modelo'
      feedback = null
      console.warn('explain failed', String(error).slice(0, 300))
    }
  }
  if (!last) return null
  return {
    ...last,
    temas,
    fuente: input.exigirRespaldo ? sourceOf(last, input.hechos) : null,
    hechos: last.hechos.map((i) => input.hechos[i].texto),
    respaldo_idx: last.respaldo,
    intentos: attempts,
    rechazo: problem,
    detalle: problem && feedback !== problem ? feedback : null,
  }
}
