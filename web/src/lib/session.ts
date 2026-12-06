import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'

export const getViewer = createServerFn({ method: 'GET' }).handler(async () => {
  const { auth } = await import('./auth.server')
  const session = await auth.api.getSession({ headers: getRequestHeaders() })
  return session ? { name: session.user.name, image: session.user.image ?? null } : null
})
