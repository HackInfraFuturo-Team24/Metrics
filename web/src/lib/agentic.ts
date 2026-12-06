import { z } from 'zod'

export type SimEventKind =
  | 'phase'
  | 'panel_sampled'
  | 'values_matched'
  | 'round_completed'
  | 'agents_explained'
  | 'calibration_done'
  | 'retry'
  | 'cache_hit'
  | 'aborted'
  | 'completed'

export type SimEvent = {
  seq: number
  at: number
  kind: SimEventKind
  label: string
  data?: Record<string, string | number | boolean | null>
}

export type SimTelemetry = {
  semilla: number
  duracion_ms: number
  llamadas_subq: number
  llamadas_haiku: number
  reintentos: number
  costo_estimado_usd: number
  cancelada: boolean
  sin_respuesta: number
}

export type TraceSpan = {
  id: string
  name: string
  kind: 'llm' | 'tool'
  startedAt: number
  durationMs: number
  status: 'done' | 'failed' | 'denied'
  model?: string
  tokensIn?: number
  tokensOut?: number
  costUsd?: number
  detail?: string
}

export type RunTelemetry = {
  steps: number
  totalMs: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  reasoningTokens: number
  estimatedCostUsd: number
  aborted: boolean
  circuitBroken: boolean
  spans: TraceSpan[]
}

// platform.claude.com/docs/en/about-claude/pricing and subq.ai/snap, read 6 Dec 2026. Haiku 5.5 bills a request
// at the long-prompt rate when its input (cache reads included) passes 100K tokens; SubQ Snap output is free.
const HAIKU_LONG_PROMPT = 100_000
const HAIKU_RATES = {
  short: { input: 0.1, cacheRead: 0.01, output: 0.5 },
  long: { input: 0.5, cacheRead: 0.05, output: 2.5 },
}
const SUBQ_INPUT_PER_M = 0.04

export function estimateHaikuCostUsd(
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens = 0,
): number {
  const rate = HAIKU_RATES[inputTokens > HAIKU_LONG_PROMPT ? 'long' : 'short']
  const uncached = Math.max(0, inputTokens - cacheReadTokens)
  const usd =
    (uncached * rate.input + cacheReadTokens * rate.cacheRead + outputTokens * rate.output) /
    1_000_000
  return Math.round(usd * 10_000) / 10_000
}

export function estimateSubqCostUsd(calls: number, avgInputTokens = 320): number {
  const usd = (calls * avgInputTokens * SUBQ_INPUT_PER_M) / 1_000_000
  return Math.round(usd * 10_000) / 10_000
}

export function estimateSimulationBudget(params: {
  agentes: number
  rondas: number
  explicar: number
  valoresCount: number
  grupos?: number
  casos?: number
}) {
  const casos = params.casos ?? 1
  const grupos = params.grupos ?? 3
  const subqRounds = params.agentes * (params.rondas + 1) * casos
  const subqCalib = casos === 1 ? Math.min(params.valoresCount, 4) * 100 : 0
  const subqCalls = subqRounds + subqCalib
  const haikuCalls = casos === 1 ? Math.min(params.agentes, params.explicar * grupos) : 0
  const estimatedSeconds = Math.max(
    8,
    Math.round((subqCalls * 0.065) / Math.min(casos, 2) + haikuCalls * 0.25),
  )
  const estimatedCostUsd =
    Math.round(
      (estimateSubqCostUsd(subqCalls) + estimateHaikuCostUsd(haikuCalls * 900, haikuCalls * 180)) *
        10_000,
    ) / 10_000
  return { subqCalls, haikuCalls, estimatedSeconds, estimatedCostUsd }
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function deriveSeed(text: string): number {
  let hash = 2_166_136_261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16_777_619)
  }
  return hash >>> 0
}

export function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

const chatMessageSchema = z.object({
  id: z.string().min(1).max(128),
  role: z.enum(['user', 'assistant', 'system']),
  parts: z.array(z.record(z.string(), z.unknown())).max(2000),
  metadata: z.unknown().optional(),
})

export const chatRequestSchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(1000),
  hitl: z.boolean().optional(),
})

export function detectRepeatedToolCall(
  steps: readonly { toolCalls?: readonly { toolName: string; input: unknown }[] }[],
  limit = 2,
): string | null {
  const counts = new Map<string, number>()
  for (const step of steps) {
    for (const call of step.toolCalls ?? []) {
      const signature = `${call.toolName}:${JSON.stringify(call.input ?? null)}`
      const next = (counts.get(signature) ?? 0) + 1
      if (next > limit) return call.toolName
      counts.set(signature, next)
    }
  }
  return null
}

export const QUICK_PANEL = {
  agentes: 60,
  rondas: 2,
  reason:
    'El usuario pidió una versión rápida primero: corre simularProyecto con agentes: 60 y rondas: 2.',
  approved: 'Versión rápida elegida por el usuario',
}

type LooseMessage = { role: string; parts: unknown[] }

// The model ignores the agent count in a denial reason, so the server reads the user's choice from the answer being continued.
export function quickPanelRequested(messages: LooseMessage[]): boolean {
  const last = messages.at(-1)
  if (last?.role !== 'assistant') return false
  return last.parts.some((part) => {
    const p = part as { type?: string; approval?: { approved?: boolean; reason?: string } }
    return (
      p.type === 'tool-simularProyecto' &&
      p.approval?.approved === false &&
      p.approval.reason === QUICK_PANEL.reason
    )
  })
}

const ASKED: Record<'simularProyecto' | 'validarConCasosReales', RegExp> = {
  simularProyecto: /\bsimul/,
  validarConCasosReales: /\bvalid/,
}

// A person who wrote «simula…» already approved the run; approval is for when the model decides to simulate on its own.
export function userAskedFor(messages: LooseMessage[], tool: keyof typeof ASKED): boolean {
  const last = messages.filter((m) => m.role === 'user').at(-1)
  const text = (last?.parts ?? [])
    .map((part) => {
      const p = part as { type?: string; text?: string }
      return p.type === 'text' ? (p.text ?? '') : ''
    })
    .join(' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  return ASKED[tool].test(text)
}

export function formatUsd(usd: number): string {
  if (usd < 0.0001) return '<$0.0001'
  if (usd < 0.01) return `$${usd.toFixed(4)}`
  return `$${usd.toFixed(3)}`
}

export type ErrorContext = 'cross' | 'chat' | 'sim' | 'tool'

export type FriendlyError = {
  title: string
  message: string
  detail?: string
  tone: 'warn' | 'error' | 'neutral'
}

const TECHNICAL_ERROR_RE =
  /\b(PostgresError|TypeError|SyntaxError|ReferenceError|RangeError|Error:|ECONN|ETIMEDOUT|ENOTFOUND|SQL|HTTP\s*\d{3}|SubQ\s+\d{3}|Velum\s+\d{3}|Nominatim\s+\d{3}|Firecrawl\s+\d{3}|status\s+\d{3}|SELECT\s+|FROM\s+|relation\s+"|column\s+"|invalid input syntax|unexpected token|JSON\.parse|socket|TLS_|SSL|HYPERDRIVE)\b/i

export function friendlyError(
  raw: string | null | undefined,
  context: ErrorContext = 'tool',
): FriendlyError {
  const text = (raw ?? '').trim()
  if (/Invalid input for tool|InvalidToolInput|Type validation failed/i.test(text)) {
    return {
      title: 'El asistente armó mal el pedido',
      message:
        'Pidió la herramienta con datos que no calzan y lo va a corregir en el paso siguiente.',
      detail: text,
      tone: 'warn',
    }
  }
  if (/versión rápida/i.test(text)) {
    return {
      title: 'Cambiado a panel rápido',
      message: 'Se canceló la simulación completa para correr una versión más rápida.',
      tone: 'neutral',
    }
  }
  if (/cancelado por el usuario|rechazada por el usuario/i.test(text)) {
    return {
      title: 'Acción cancelada',
      message: 'No se ejecutó este paso porque decidiste cancelarlo.',
      tone: 'neutral',
    }
  }
  if (/statement timeout|canceling statement/i.test(text)) {
    return {
      title:
        context === 'cross'
          ? 'El cruce con encuestas tardó más de lo permitido'
          : context === 'sim'
            ? 'La consulta espacial tardó demasiado'
            : 'La consulta tardó demasiado',
      message:
        context === 'cross'
          ? 'La simulación continúa usando los datos del Censo 2024 y la CASEN.'
          : context === 'sim'
            ? 'La base de datos demoró más de lo esperado al reunir los datos de la zona. Puedes volver a intentarlo o probar con menos agentes.'
            : 'La base de datos demoró en responder. Intenta acotar la búsqueda o volver a probar.',
      detail: text,
      tone: context === 'cross' ? 'warn' : 'error',
    }
  }
  if (/429|rate limit|too many requests|concurrent|overloaded/i.test(text)) {
    return {
      title: 'Límite temporal de solicitudes alcanzado',
      message:
        'El servicio recibió muchas consultas a la vez. Espera unos segundos y vuelve a intentar.',
      detail: text,
      tone: 'warn',
    }
  }
  if (
    /econnrefused|connect_timeout|timeout expired|fetch failed|enotfound|etimedout|econnreset|network|aborterror|signal is aborted|timed out/i.test(
      text,
    )
  ) {
    return {
      title: 'No se pudo conectar con el servicio',
      message: 'Hubo una interrupción temporal de conexión. Vuelve a intentar en unos segundos.',
      detail: text,
      tone: 'error',
    }
  }
  if (/[A-Z_]+_API_KEY|\b\.env\b/i.test(text)) {
    return {
      title: 'Servicio no disponible en este entorno',
      message: 'Falta configurar una credencial externa para ejecutar este paso.',
      detail: text,
      tone: 'warn',
    }
  }
  if (text && !TECHNICAL_ERROR_RE.test(text)) {
    return {
      title:
        context === 'sim'
          ? 'No se pudo armar la simulación'
          : context === 'cross'
            ? 'Aviso del cruce con encuestas'
            : context === 'chat'
              ? 'No se pudo completar la solicitud'
              : 'No se pudo completar este paso',
      message: text,
      tone: context === 'cross' ? 'warn' : 'error',
    }
  }
  return {
    title:
      context === 'cross'
        ? 'No se pudieron cruzar todas las encuestas'
        : context === 'sim'
          ? 'No se pudo completar la simulación'
          : context === 'tool'
            ? 'No se pudo completar este paso'
            : 'No se pudo completar la solicitud',
    message:
      context === 'cross'
        ? 'La simulación continúa usando los datos del Censo 2024 y la CASEN.'
        : context === 'sim'
          ? 'Ocurrió un problema técnico al ejecutar la simulación. Intenta nuevamente en unos segundos.'
          : context === 'tool'
            ? 'Ocurrió un problema técnico al consultar los datos. El agente puede reintentar o seguir con otra fuente.'
            : 'Ocurrió un problema inesperado al procesar tu consulta. Intenta nuevamente.',
    detail: text || undefined,
    tone: context === 'cross' ? 'warn' : 'error',
  }
}
