import { anthropic } from '@ai-sdk/anthropic'
import { generateText, Output } from 'ai'
import { z } from 'zod'

export type Reasoning = {
  postura: string
  razones: string[]
  datos_usados: string[]
  cambiaria_si: string
}

const SYSTEM = `Eres una persona real de Santiago de Chile, descrita por su perfil. Responde en primera persona, en español de Chile, como lo haría ella.
- Basa cada razón en datos concretos de tu perfil, tu ubicación o el contexto del proyecto. No inventes datos que no estén ahí.
- Si el perfil incluye respuestas reales de encuestas, úsalas: son tus opiniones.
- Si el proyecto te afecta poco, dilo.`

export async function explain(input: {
  perfil: string
  ubicacion: string
  proyecto: string
  contexto: string
  pregunta: string
  opciones: string[]
}): Promise<Reasoning | null> {
  try {
    const { output } = await generateText({
      model: anthropic(process.env.CHAT_MODEL ?? 'claude-haiku-5-5'),
      system: SYSTEM,
      output: Output.object({
        schema: z.object({
          postura: z.enum(input.opciones as [string, ...string[]]),
          razones: z.array(z.string().describe('Una oración')).min(1).max(3),
          datos_usados: z
            .array(z.string())
            .max(5)
            .describe('Qué datos de tu perfil, ubicación o contexto usaste'),
          cambiaria_si: z
            .string()
            .describe('Qué tendría que pasar para que cambies de postura, en una oración'),
        }),
      }),
      prompt: `Tu ubicación: ${input.ubicacion}
Tu perfil: ${input.perfil}
Proyecto: ${input.proyecto}
Contexto con datos reales: ${input.contexto}

${input.pregunta}`,
    })
    return output
  } catch (error) {
    console.warn('explain failed', String(error).slice(0, 300))
    return null
  }
}
