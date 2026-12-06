import type { ChatPart, ChatTools } from './chat-types'

export type ToolName = keyof ChatTools
export type ToolPart = Extract<ChatPart, { type: `tool-${string}` }>
type TextPart = Extract<ChatPart, { type: 'text' }>
export type StepState = 'running' | 'done' | 'failed' | 'waiting' | 'cancelled'

export type FlowStep =
  | { id: string; kind: 'think'; title: string; state: StepState; text: string }
  | { id: string; kind: 'tool'; title: string; state: StepState; part: ToolPart; error?: string }

export type Flow = {
  steps: FlowStep[]
  shown: (TextPart | ToolPart)[]
  approvals: ToolPart[]
  answer: string
  sources: { url: string; title: string | null }[]
  current: FlowStep | null
}

const PROCESS_ONLY = new Set<ToolName>([
  'catalogoDatos',
  'buscarPreguntas',
  'buscarProyectos',
  'consultarTabla',
  'buscarLugar',
  'geocodificar',
  'buscarWeb',
  'leerPagina',
  'buscarArchivos',
])

export const toolName = (part: ToolPart) => part.type.slice(5) as ToolName

const isTool = (part: ChatPart): part is ToolPart => part.type.startsWith('tool-')

type Input = Record<string, unknown>

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
const quote = (value: unknown) => (typeof value === 'string' && value ? ` «${value}»` : '')
const where = (value: unknown) => (typeof value === 'string' && value ? ` en ${value}` : '')

export function describe(name: ToolName, input: Input): string {
  switch (name) {
    case 'catalogoDatos':
      return 'Revisó qué datos hay cargados'
    case 'buscarPreguntas':
      return `Buscó preguntas${quote(input.texto)}${where(input.encuesta)}`
    case 'distribucionRespuestas':
      return `Calculó cómo respondieron ${input.variable ?? ''} (${input.encuesta ?? ''}${input.comuna ? `, ${input.comuna}` : ''})`
    case 'acuiferoEnPunto':
      return `Consultó el acuífero${where(input.lugar)}`
    case 'buscarProyectos':
      return `Buscó proyectos${quote(input.texto)}${where(input.comuna)}`
    case 'entornoDePunto':
      return `Revisó el entorno a ${input.radio_m ?? 2000} m${where(input.lugar)}`
    case 'simularPanel':
      return `Simuló ${input.agentes ?? ''} agentes ${input.modelo ?? 'subq'} en ${input.variable ?? ''}`
    case 'simularProyecto':
      return `Simuló la reacción ${input.lat === undefined ? 'de vecinos' : 'por distancia al proyecto'}${where(input.comuna)}${input.contraste ? ` y ${input.contraste}` : ''}`
    case 'consultarTabla':
      return `Miró filas de ${input.tabla ?? 'una tabla'}`
    case 'validarConCasosReales':
      return 'Validó la simulación contra votaciones reales'
    case 'buscarLugar':
      return `Buscó el lugar${quote(input.texto)}${where(input.comuna)}`
    case 'geocodificar':
      return `Ubicó${quote(input.lugar)} en OpenStreetMap`
    case 'buscarWeb':
      return `Buscó en la web${quote(input.consulta)}`
    case 'leerPagina':
      return `Leyó una página web${typeof input.url === 'string' ? ` (${hostOf(input.url)})` : ''}`
    case 'buscarArchivos':
      return `Buscó archivos fuente${quote(input.texto)}`
    case 'leerArchivo':
      return `Leyó el archivo${quote(input.archivo)}`
    case 'mostrar':
      return 'Armó el resumen visual'
    case 'ilustrarProyecto':
      return 'Dibujó cómo se vería'
    case 'mostrarEdificio':
      return 'Dibujó la etapa del proyecto'
    case 'fichaDireccion':
      return `Armó la ficha${where(input.lugar ?? input.direccion)}${typeof input.titular === 'string' && input.titular ? ` y el historial de ${input.titular}` : ''}`
  }
}

const outputError = (part: ToolPart): string | undefined => {
  if (part.state === 'output-error') return part.errorText
  if (part.state === 'output-denied')
    return part.approval.reason ?? 'Acción rechazada por el usuario.'
  if (part.state === 'output-available' && !part.preliminary) {
    const out = part.output as { error?: unknown } | null | undefined
    if (typeof out?.error === 'string' && out.error) return out.error
  }
  return undefined
}

const stateOf = (part: ToolPart, error: string | undefined): StepState =>
  part.state === 'approval-requested'
    ? 'waiting'
    : part.state === 'output-denied'
      ? 'cancelled'
      : part.state === 'output-available'
        ? part.preliminary
          ? 'running'
          : error
            ? 'failed'
            : 'done'
        : part.state === 'output-error'
          ? 'failed'
          : 'running'

// Web citations split one answer into many text parts; consecutive text is one paragraph stream.
export function project(parts: ChatPart[]): Flow {
  const flow: Flow = {
    steps: [],
    shown: [],
    approvals: [],
    answer: '',
    sources: [],
    current: null,
  }
  let inText = false
  parts.forEach((part, i) => {
    if (part.type === 'source-url') {
      if (!flow.sources.some((s) => s.url === part.url))
        flow.sources.push({ url: part.url, title: part.title ?? null })
      return
    }
    if (part.type === 'step-start') return
    if (part.type === 'text') {
      const last = flow.shown.at(-1)
      if (inText && last?.type === 'text') {
        flow.shown[flow.shown.length - 1] = { ...last, text: last.text + part.text }
        flow.answer += part.text
      } else {
        flow.shown.push(part)
        flow.answer += (flow.answer ? '\n\n' : '') + part.text
      }
      inText = true
      return
    }
    inText = false
    if (part.type === 'reasoning') {
      flow.steps.push({
        id: `think-${i}`,
        kind: 'think',
        title: part.state === 'streaming' ? 'Pensando…' : 'Pensó',
        state: part.state === 'streaming' ? 'running' : 'done',
        text: part.text,
      })
    } else if (isTool(part)) {
      const name = toolName(part)
      const isApproval =
        part.state === 'approval-requested' ||
        part.state === 'approval-responded' ||
        part.state === 'output-denied'
      const error = outputError(part)
      flow.steps.push({
        id: part.toolCallId,
        kind: 'tool',
        title: describe(name, (part.input ?? {}) as Input),
        state: stateOf(part, error),
        part,
        error,
      })
      if (isApproval) {
        flow.approvals.push(part)
      } else if (part.state !== 'output-error' && !PROCESS_ONLY.has(name)) {
        flow.shown.push(part)
      }
      if (part.state === 'output-available' && !part.preliminary) {
        const add = (url: string, title: string | null) => {
          if (!flow.sources.some((s) => s.url === url)) flow.sources.push({ url, title })
        }
        if (part.type === 'tool-leerPagina') add(part.output.url, part.output.titulo)
        if (part.type === 'tool-buscarWeb') {
          for (const r of part.output.resultados) add(r.url, r.titulo)
        }
      }
    }
  })
  flow.current =
    flow.steps.filter((s) => s.state === 'running' || s.state === 'waiting').at(-1) ?? null
  return flow
}
