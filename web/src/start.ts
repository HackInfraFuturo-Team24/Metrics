import { redirect } from '@tanstack/react-router'
import { createMiddleware, createStart } from '@tanstack/react-start'

const requireSession = createMiddleware().server(async ({ next, request }) => {
  const { pathname, hostname } = new URL(request.url)
  if (pathname === '/login' || pathname.startsWith('/api/auth/')) return next()
  if (import.meta.env.DEV && (hostname === 'localhost' || hostname === '127.0.0.1')) return next()
  const { auth } = await import('./lib/auth.server')
  if (await auth.api.getSession({ headers: request.headers })) return next()
  if (pathname === '/' || pathname.startsWith('/c/')) throw redirect({ to: '/login' })
  throw new Response('Inicia sesión con GitHub.', { status: 401 })
})

export const startInstance = createStart(() => ({
  requestMiddleware: [requireSession],
}))
