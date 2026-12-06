import { createFileRoute } from '@tanstack/react-router'
import { InspectorProvider } from '#/components/inspector'
import { Message } from '#/components/message'
import type { ChatMessage } from '#/lib/chat-types'
import type { SharedChat as Saved } from '#/lib/share.server'
import { getSharedChat } from '#/lib/share'

export const Route = createFileRoute('/c/$id')({
  loader: ({ params }) => getSharedChat({ data: { id: params.id } }),
  component: SharedChat,
})

const when = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' })

function SharedChat() {
  const raw = Route.useLoaderData()
  const shared = raw ? (JSON.parse(raw) as Saved) : null
  return (
    <InspectorProvider>
      {(inspecting) => (
        <div className={inspecting ? 'workspace with-inspector' : 'workspace'}>
          <header className="topbar">
            <a className="brand" href="/">
              Metrics
            </a>
            <span className="tag">
              {shared
                ? `Conversación compartida · ${when.format(new Date(shared.guardado))}`
                : 'Conversación compartida'}
            </span>
          </header>
          <main className="chat shared-chat">
            {shared ? (
              (shared.messages as unknown as ChatMessage[]).map((m) => (
                <Message key={m.id} message={m} streaming={false} />
              ))
            ) : (
              <p className="muted">
                No encontramos esta conversación: el enlace está mal o se borró.
              </p>
            )}
            <p className="shared-note">
              <a href="/">Hacer una pregunta nueva</a>
            </p>
          </main>
        </div>
      )}
    </InspectorProvider>
  )
}
