import { useChat } from '@ai-sdk/react'
import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'
import { Textarea } from '@ui-sdk/react/textarea'
import { DefaultChatTransport } from 'ai'
import { useCallback, useRef, useState } from 'react'
import { InspectorProvider } from '#/components/inspector'
import { Message } from '#/components/message'
import { Models, Stack } from '#/components/models'
import { authClient } from '#/lib/auth-client'
import type { ChatMessage } from '#/lib/chat-types'
import { getViewer } from '#/lib/session'
import { getHome } from '#/lib/suggestions'

export const Route = createFileRoute('/')({
  beforeLoad: async () => ({ viewer: await getViewer() }),
  loader: () => getHome(),
  component: Home,
})

const toBottom = () =>
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })

function Home() {
  const home = Route.useLoaderData()
  const { viewer } = Route.useRouteContext()
  const [input, setInput] = useState('')
  const [allExamples, setAllExamples] = useState(false)
  const { messages, sendMessage, status, error } = useChat<ChatMessage>({
    transport: new DefaultChatTransport({ api: '/api/chat' }),
  })
  const busy = status === 'submitted' || status === 'streaming'

  const follow = useRef(true)
  // Follow the stream while the reader is at the bottom; scrolling up stops it until they come back down.
  const followStream = useCallback((node: HTMLElement | null) => {
    if (!node) return
    let lastY = window.scrollY
    // Only the reader scrolling up stops following; content growing or shrinking never does.
    const onScroll = () => {
      const y = window.scrollY
      if (window.innerHeight + y >= document.documentElement.scrollHeight - 120)
        follow.current = true
      else if (y < lastY - 4) follow.current = false
      lastY = y
    }
    const observer = new ResizeObserver(() => follow.current && toBottom())
    observer.observe(node)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  const send = (text: string) => {
    if (busy || !text.trim()) return
    follow.current = true
    toBottom()
    void sendMessage({ text })
    setInput('')
  }

  return (
    <InspectorProvider>
      {(inspecting) => (
        <div className={inspecting ? 'workspace with-inspector' : 'workspace'}>
          <header className="topbar">
            <span className="brand">Metrics</span>
            <span className="tag">Santiago · demo</span>
            {viewer && (
              <span className="viewer">
                {viewer.image && <img src={viewer.image} alt="" width={24} height={24} />}
                {viewer.name}
                <Button
                  className="signout"
                  onClick={() =>
                    void authClient.signOut().then(() => window.location.assign('/login'))
                  }
                >
                  Salir
                </Button>
              </span>
            )}
          </header>

          <section className="hero">
            <h1>¿Qué pasa si…?</h1>
            <p>
              Pregunta por un proyecto en tu comuna. El asistente consulta las encuestas y los datos
              territoriales cargados y responde con tablas, gráficos y la fuente de cada dato.
            </p>
            <div className="chips">
              {(allExamples ? home.suggestions : home.suggestions.slice(0, 6)).map((s) => (
                <Button
                  key={s.label}
                  className="chip"
                  disabled={busy}
                  onClick={() => send(s.prompt)}
                >
                  {s.label}
                </Button>
              ))}
              {home.suggestions.length > 6 && (
                <Button className="chip chip-more" onClick={() => setAllExamples((v) => !v)}>
                  {allExamples ? 'Menos ejemplos' : `Más ejemplos (${home.suggestions.length - 6})`}
                </Button>
              )}
            </div>
            <p className="status">
              <span className={home.connected ? 'dot' : 'dot dot-error'} />
              {home.connected
                ? `${home.source} conectado · ${home.tables} tablas · ${home.surveys.join(', ')}`
                : 'Sin conexión a Supabase: revisa las variables PG* del .env en la raíz del repo'}
            </p>
            <Models models={home.models} />
            <Stack />
          </section>

          <main className="chat" aria-live="polite" ref={followStream}>
            {messages.map((m, i) => (
              <Message key={m.id} message={m} streaming={busy && i === messages.length - 1} />
            ))}
            {status === 'submitted' && (
              <div className="msg assistant">
                <span className="spinner" aria-label="Pensando" />
              </div>
            )}
            {error && <p className="chat-error">{error.message}</p>}
          </main>

          <div className="composer">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                send(input)
              }}
            >
              <Textarea
                aria-label="Pregunta"
                placeholder="Pregunta qué pasa si…"
                value={input}
                onValueChange={(value) => setInput(value)}
                submitShortcut="enter"
                onSubmit={(value) => send(value)}
                autoResize
                rows={1}
              />
              <Button type="submit" className="send" disabled={busy || !input.trim()}>
                Preguntar
              </Button>
            </form>
            <p className="note">
              Los datos vienen de {home.source ?? 'la base de datos'}. Las respuestas del modelo
              pueden equivocarse; revisa la fuente.
            </p>
          </div>
        </div>
      )}
    </InspectorProvider>
  )
}
