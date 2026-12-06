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
): Promise<AgentAnswer> {
  return velumChoice(context(encuesta, persona.perfil), pregunta, options, call)
}

// Measured 2026-12-06: Velum allows 32 concurrent requests and ~360 per minute (429 with retry-after 1 s past that).
const VELUM_INTERVAL_MS = 170
let velumSlot = 0
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
// Fitted on 5,000 real CEP 96 answers (one call each): T=5 gives the lowest distance between
// simulated and real answer shares (28.3% vs 39.5% at T=1); SubQ on the same answers: 24.9%.
const VELUM_TEMPERATURE = 5

type Logprob = {
  token: string
  logprob: number
  top_logprobs?: { token: string; logprob: number }[]
}

// Velum has no choice endpoint: options become letters, the answer is forced to one letter and its
// probabilities come from the logprobs of that token, divided by a temperature because without
// reasoning the model puts ~0.96 on one option whatever the persona.
export async function velumChoice(
  state: string,
  instructions: string,
  options: string[],
  call?: CallOptions,
) {
  const letters = options.map((_, i) => LETTERS[i])
  for (let attempt = 0; ; attempt++) {
    if (call?.signal?.aborted) throw abortError()
    const now = Date.now()
    velumSlot = Math.max(velumSlot, now) + VELUM_INTERVAL_MS
    await sleep(velumSlot - VELUM_INTERVAL_MS - now, call?.signal)
    const response = await fetch(VELUM_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${velumKey()}`, 'Content-Type': 'application/json' },
      signal: withTimeout(call?.signal, 35_000),
      body: JSON.stringify({
        model: VELUM_MODEL,
        max_tokens: 64,
        reasoning_effort: 'none',
        logprobs: true,
        top_logprobs: 20,
        structured_outputs: { choice: letters },
        messages: [
          { role: 'system', content: state },
          {
            role: 'user',
            content: `${instructions}\n${options.map((o, i) => `${letters[i]}. ${o}`).join('\n')}\nResponde solo con la letra.`,
          },
        ],
      }),
    })
    if ((response.status === 429 || response.status >= 500) && attempt < 10) {
      call?.onRetry?.(attempt + 1, response.status)
      await sleep(1000 * 2 ** Math.min(attempt, 3) + Math.random() * 500, call?.signal)
      continue
    }
    if (!response.ok)
      throw new Error(`Velum ${response.status}: ${(await response.text()).slice(0, 200)}`)
    const data = (await response.json()) as {
      choices: { message: { content: string | null }; logprobs?: { content: Logprob[] } | null }[]
    }
    const first = data.choices[0]
    const picked = first?.message.content?.trim() ?? ''
    const token = first?.logprobs?.content.find((t) => letters.includes(t.token.trim()))
    const probabilities: Record<string, number> = {}
    for (const candidate of token?.top_logprobs ?? []) {
      const i = letters.indexOf(candidate.token.trim())
      if (i >= 0)
        probabilities[options[i]] =
          (probabilities[options[i]] ?? 0) + Math.exp(candidate.logprob / VELUM_TEMPERATURE)
    }
    const total = Object.values(probabilities).reduce((s, p) => s + p, 0)
    if (!total) {
      const i = letters.indexOf(picked)
      if (i < 0) throw new Error(`Velum respondió «${picked.slice(0, 40)}», no una letra`)
      return { choice: options[i], probabilities: { [options[i]]: 1 } }
    }
    for (const option of Object.keys(probabilities)) probabilities[option] /= total
    const choice = Object.keys(probabilities).reduce((best, o) =>
      probabilities[o] > probabilities[best] ? o : best,
    )
    return { choice, probabilities }
  }
}

export type AgentModel = 'subq' | 'velum'
export const choiceFor = (modelo: AgentModel) => (modelo === 'velum' ? velumChoice : subqChoice)
export const agentKey = (modelo: AgentModel) => (modelo === 'velum' ? velumKey() : subqKey())
export const agentLabel = (modelo: AgentModel) =>
  modelo === 'velum' ? 'Velum Inkling 2 Mini' : 'SubQ Snap 1.3'
