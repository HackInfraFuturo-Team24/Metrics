import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

export const getMapShapes = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      lat: z.number().min(-34.5).max(-32.9),
      lon: z.number().min(-71.8).max(-69.7),
      ancho: z.number().min(0).max(20_000),
      alto: z.number().min(0).max(20_000),
    }),
  )
  .handler(async ({ data }) => {
    const { blockShapes } = await import('./map.server')
    return blockShapes(data.lat, data.lon, data.ancho, data.alto)
  })
