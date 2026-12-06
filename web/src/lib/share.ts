import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

export const shareChat = createServerFn({ method: 'POST' })
  .validator(z.object({ messages: z.array(z.record(z.string(), z.unknown())).min(1).max(1000) }))
  .handler(async ({ data }) => {
    const { saveChat } = await import('./share.server')
    return { id: await saveChat(data.messages) }
  })

export const getSharedChat = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().max(64) }))
  .handler(async ({ data }) => {
    const { loadChat } = await import('./share.server')
    return loadChat(data.id)
  })
