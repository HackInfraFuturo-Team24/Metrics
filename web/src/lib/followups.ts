import { anthropic } from '@ai-sdk/anthropic'
import { createServerFn } from '@tanstack/react-start'
import { generateText, Output } from 'ai'
import { z } from 'zod'
import { limited } from './reasons.server'

const input = z.object({
  pregunta: z.string().max(2000),
  respuesta: z.string().max(4000),
  simulacion: z.object({ proyecto: z.string().max(600), pregunta: z.string().max(400) }).nullable(),
})

export type FollowUps = { seguimientos: string[]; variantes: string[] }

export const getFollowUps = createServerFn({ method: 'POST' })
  .validator(input)
  .handler(async ({ data }): Promise<FollowUps> => {
    const { output } = await limited(() =>
      generateText({
        model: anthropic(process.env.CHAT_MODEL ?? 'claude-haiku-5-5'),
        output: Output.object({
          schema: z.object({
            seguimientos: z.array(z.string()).max(3),
            variantes: z.array(z.string()).max(3),
          }),
        }),
        prompt: `Metrics es un chat que responde «¿qué pasa si…?» sobre Santiago de Chile con encuestas reales (CEP, ENMA, ENUSC, INJUV, EBS, CASEN), datos del territorio (colegios, salud, paraderos, proyectos, acuíferos) y simulaciones de vecinos.

La persona preguntó: ${data.pregunta}
El chat respondió: ${data.respuesta}
${data.simulacion ? `Hubo una simulación del proyecto «${data.simulacion.proyecto}» con la pregunta «${data.simulacion.pregunta}».` : 'No hubo simulación.'}

Escribe:
- seguimientos: 3 preguntas que esta persona haría a continuación, en su voz, concretas sobre este mismo lugar o tema y que el chat pueda responder con esos datos. Máximo 80 caracteres cada una. Nada que ya esté respondido.
${data.simulacion ? '- variantes: 3 cambios al proyecto que podrían mover la reacción de los vecinos (mitigar, cambiar tamaño, horario, precio o quién lo hace), escritos como el cambio mismo, ej. «Con 15 pisos en vez de 30». Máximo 60 caracteres cada uno. Sin cifras que la persona no haya dado, salvo la variante misma.' : '- variantes: lista vacía.'}
En español de Chile, sin comillas ni numeración.`,
      }),
    )
    return {
      seguimientos: output.seguimientos.slice(0, 3),
      variantes: data.simulacion ? output.variantes.slice(0, 3) : [],
    }
  })
