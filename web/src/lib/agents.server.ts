const SUBQ_URL = 'https://api.subq.ai/v1/systemone'
const SUBQ_MODEL = 'subq-snap-1.3'
const VELUM_URL = 'https://inkling.velum.sh/v1/chat/completions'
const VELUM_MODEL = 'inkling-2-mini'
const FETCH_TIMEOUT_MS = 25_000

export type Persona = { perfil: Record<string, unknown>; real: string }
export type AgentAnswer = { choice: string | null; probabilities: Record<string, number> | null }

export type CallOptions = {
  signal?: AbortSignal
  onRetry?: (attempt: number, status: number) => void
}

const describe = (perfil: Record<string, unknown>) =>
  Object.entries(perfil)
    .filter(([, value]) => value !== null && value !== '')
    .map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`)
    .join('; ')

const context = (encuesta: string, perfil: Record<string, unknown>) =>
  `Persona encuestada en la encuesta ${encuesta} (Chile). Perfil: ${describe(perfil)}. Responde como respondería esta persona.`

export const subqKey = () => process.env.SUBQ_API_KEY
export const velumKey = () => process.env.VELUM_API_KEY ?? process.env.INKLING_API_KEY

function abortError() {
  return new DOMException('Operación cancelada', 'AbortError')
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  if (signal?.aborted) return Promise.reject(abortError())
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function withTimeout(signal?: AbortSignal, ms = FETCH_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(ms)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

export function subqRequest(
  encuesta: string,
  pregunta: string,
  options: string[],
  persona: Persona,
) {
  return {
    model: SUBQ_MODEL,
    state: context(encuesta, persona.perfil),
    questions: {
      respuesta: {
        type: 'choice',
        instructions: pregunta,
        criteria: Object.fromEntries(options.map((option) => [option, null])),
      },
    },
  }
}

export function velumRequest(
  encuesta: string,
  pregunta: string,
  options: string[],
  persona: Persona,
) {
  return {
    model: VELUM_MODEL,
    max_tokens: 1024,
    messages: [
      { role: 'system', content: context(encuesta, persona.perfil) },
      {
        role: 'user',
        content: `${pregunta}\nAlternativas:\n${options.map((o) => `- ${o}`).join('\n')}\nResponde solo con el texto exacto de una alternativa.`,
      },
    ],
  }
}

// SubQ allows 1,200 requests/min per organization and sends no Retry-After, so calls are spaced and 429/5xx retried.
const SUBQ_INTERVAL_MS = 55
let nextSlot = 0

export async function subqChoice(
  state: string,
  instructions: string,
  options: string[],
  call?: CallOptions,
) {
  for (let attempt = 0; ; attempt++) {
    if (call?.signal?.aborted) throw abortError()
    const now = Date.now()
    nextSlot = Math.max(nextSlot, now) + SUBQ_INTERVAL_MS
    await sleep(nextSlot - SUBQ_INTERVAL_MS - now, call?.signal)
    const response = await fetch(SUBQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${subqKey()}`, 'Content-Type': 'application/json' },
      signal: withTimeout(call?.signal),
      body: JSON.stringify({
        model: SUBQ_MODEL,
        state,
        questions: {
          respuesta: {
            type: 'choice',
            instructions,
            criteria: Object.fromEntries(options.map((option) => [option, null])),
          },
        },
      }),
    })
    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      call?.onRetry?.(attempt + 1, response.status)
      await sleep(1000 * 2 ** attempt + Math.random() * 500, call?.signal)
      continue
    }
    if (!response.ok)
      throw new Error(`SubQ ${response.status}: ${(await response.text()).slice(0, 200)}`)
    const data = (await response.json()) as {
      answers: { respuesta: { choice: string; probabilities: Record<string, number> } }
    }
    return data.answers.respuesta
  }
}

export async function askSubq(
  encuesta: string,
  pregunta: string,
  options: string[],
  persona: Persona,
  call?: CallOptions,
) {
  return subqChoice(context(encuesta, persona.perfil), pregunta, options, call)
}

export async function askVelum(
  encuesta: string,
  pregunta: string,
  options: string[],
  persona: Persona,
  call?: CallOptions,
) {
  for (let attempt = 0; ; attempt++) {
    if (call?.signal?.aborted) throw abortError()
    const response = await fetch(VELUM_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${velumKey()}`, 'Content-Type': 'application/json' },
      signal: withTimeout(call?.signal, 35_000),
      body: JSON.stringify(velumRequest(encuesta, pregunta, options, persona)),
    })
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      call?.onRetry?.(attempt + 1, response.status)
      await sleep(1000 * 2 ** attempt + Math.random() * 400, call?.signal)
      continue
    }
    if (!response.ok)
      throw new Error(`Velum ${response.status}: ${(await response.text()).slice(0, 200)}`)
    const data = (await response.json()) as { choices: { message: { content: string | null } }[] }
    const text = data.choices[0]?.message.content?.trim().toLowerCase() ?? ''
    const choice =
      options.find((o) => text === o.toLowerCase()) ??
      options.find((o) => text.includes(o.toLowerCase())) ??
      null
    return { choice, probabilities: null }
  }
}
