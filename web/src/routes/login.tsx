import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'
import { useState } from 'react'
import { z } from 'zod'
import { authClient } from '#/lib/auth-client'
import { GITHUB_ORG } from '#/lib/github-org'

export const Route = createFileRoute('/login')({
  validateSearch: z.object({ error: z.string().optional() }),
  component: Login,
})

function Login() {
  const { error } = Route.useSearch()
  const [pending, setPending] = useState(false)

  return (
    <main className="login">
      <span className="brand">Metrics</span>
      <h1>Entra con GitHub</h1>
      <p className="muted">
        Por ahora solo pueden entrar miembros de la organización {GITHUB_ORG}.
      </p>
      {error && (
        <p className="chat-error" role="alert">
          {error === 'not_org_member'
            ? `Tu cuenta de GitHub no es miembro de ${GITHUB_ORG}. Pide que te agreguen y vuelve a entrar.`
            : `No se pudo entrar (${error}).`}
        </p>
      )}
      <Button
        className="send"
        disabled={pending}
        onClick={() => {
          setPending(true)
          void authClient.signIn.social({ provider: 'github', callbackURL: '/' })
        }}
      >
        {pending ? 'Abriendo GitHub…' : 'Entrar con GitHub'}
      </Button>
    </main>
  )
}
