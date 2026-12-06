import { anthropic } from '@ai-sdk/anthropic'
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from 'ai'
import { createFileRoute } from '@tanstack/react-router'
import { hasDatabase } from '#/lib/db.server'
import { tools } from '#/lib/tools.server'

const SYSTEM = `Eres el asistente de Metrics, un simulador de participación ciudadana para Santiago de Chile.
Responde en español de Chile, breve y exacto.
- Usa las herramientas para cualquier dato: no inventes cifras, tablas ni preguntas.
- Si no sabes qué datos hay, llama primero a catalogoDatos.
- Cita la fuente (fuente_url) cuando la herramienta la entregue, como enlace markdown con texto corto, ej. [CASEN 2024](url). Nunca pegues la URL sola.
- Las distribuciones son porcentajes ponderados de personas reales encuestadas. Al comparar, di a quién representa cada muestra (campo universo).
- Distingue siempre dato real de simulación. simularPanel corre agentes sintéticos (SubQ o Velum) sobre perfiles reales: preséntalo como simulación y compáralo con la respuesta real de esas mismas personas. Con pocos agentes, dilo.
- Las herramientas ya muestran tablas y gráficos: no repitas sus filas, comenta lo importante.
- Para «¿qué pasa si…?» sobre un proyecto: busca sus coordenadas con buscarProyectos y corre simularProyecto (tarda cerca de un minuto). Presenta el resultado como simulación y compáralo con los casos reales que devuelve.
- Para un proyecto o lugar: busca sus coordenadas con buscarProyectos y luego usa entornoDePunto y acuiferoEnPunto.
Referencia: el data center PARAM de Quilicura (RCA 2016) está en lat -33.3577, lon -70.6977.`

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!process.env.ANTHROPIC_API_KEY) {
          return new Response('Falta ANTHROPIC_API_KEY en el .env de la raíz del repo.', {
            status: 503,
          })
        }
        if (!hasDatabase()) {
          return new Response('Faltan las variables PG* en el .env de la raíz del repo.', {
            status: 503,
          })
        }
        const { messages }: { messages: UIMessage[] } = await request.json()
        const result = streamText({
          model: anthropic(process.env.CHAT_MODEL ?? 'claude-haiku-5-5'),
          system: SYSTEM,
          messages: await convertToModelMessages(messages),
          tools,
          stopWhen: isStepCount(6),
        })
        return createUIMessageStreamResponse({
          stream: toUIMessageStream({ stream: result.stream }),
        })
      },
    },
  },
})
