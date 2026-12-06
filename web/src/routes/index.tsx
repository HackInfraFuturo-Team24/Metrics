import { useChat } from '@ai-sdk/react'
import { createFileRoute } from '@tanstack/react-router'
import { Button } from '@ui-sdk/react/button'
import {
  DefaultChatTransport,
  type FileUIPart,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from 'ai'
import { useCallback, useMemo, useRef, useState } from 'react'
import { ErrorNotice } from '#/components/agentic/error-notice'
import { SurveyBadge } from '#/components/agentic/survey-badge'
import { ThinkingLoader } from '#/components/agentic/thinking-loader'
import { ChatContext, simulationsIn } from '#/components/chat-context'
import { Composer } from '#/components/composer'
import { ShareButton } from '#/components/share-button'
import { InspectorProvider } from '#/components/inspector'
import { Message } from '#/components/message'
import { Examples } from '#/components/examples'
import { Models, Stack } from '#/components/models'
import { authClient } from '#/lib/auth-client'
import type { ChatMessage } from '#/lib/chat-types'
import { getViewer } from '#/lib/session'
import { DEMOS } from '#/lib/demos'
import { type Frame, replayFrames } from '#/lib/replay'
import { getSharedChat } from '#/lib/share'
import { getHome, type Suggestion } from '#/lib/suggestions'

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
  const [hitl, setHitl] = useState(true)
  const { messages, setMessages, sendMessage, stop, addToolApprovalResponse, status, error } =
    useChat<ChatMessage>({
      transport: new DefaultChatTransport({ api: '/api/chat' }),
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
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

  const send = (text: string, files: FileUIPart[] = []) => {
    if (busy || !text.trim()) return
    follow.current = true
    toBottom()
    void sendMessage({ text, files }, { body: { hitl } })
  }

  const [opening, setOpening] = useState(false)
  const [replaying, setReplaying] = useState(false)
  const replay = useRef<{ timer: number; final: ChatMessage[] } | null>(null)
  const finishReplay = () => {
    if (!replay.current) return
    window.clearTimeout(replay.current.timer)
    setMessages(replay.current.final)
    replay.current = null
    setReplaying(false)
  }
  // A ready case plays back like a live run, without waiting for the agents: each frame is part of the saved answer.
  const play = (frames: Frame[], final: ChatMessage[], at = 0) => {
    if (at >= frames.length) {
      replay.current = { timer: 0, final }
      return finishReplay()
    }
    setMessages(frames[at].messages)
    replay.current = {
      timer: window.setTimeout(() => play(frames, final, at + 1), frames[at].wait),
      final,
    }
  }
  const pick = (s: Suggestion) => {
    if (!s.demo) return send(s.prompt)
    setOpening(true)
    void getSharedChat({ data: { id: s.demo } })
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as { messages: ChatMessage[] }) : null
        if (!saved?.messages.length) return send(s.prompt)
        follow.current = true
        setReplaying(true)
        play(replayFrames(saved.messages), saved.messages)
      })
      .catch(() => send(s.prompt))
      .finally(() => setOpening(false))
  }
  const live = busy || replaying

  const lastAssistant = messages.filter((m) => m.role === 'assistant').at(-1)
  const lastUser = messages.filter((m) => m.role === 'user').at(-1)
  const simulations = useMemo(() => simulationsIn(messages), [messages])
  const actions = {
    send: (text: string) => send(text),
    busy: live,
    lastId: lastAssistant?.id ?? null,
    lastQuestion: lastUser?.parts.map((p) => (p.type === 'text' ? p.text : '')).join('') ?? '',
    simulations,
  }

  return (
    <InspectorProvider>
      {(inspecting) => (
        <div className={inspecting ? 'workspace with-inspector' : 'workspace'}>
          <header className="topbar">
            <span className="brand">Metrics</span>
            <Button
              className="hitl-toggle"
              data-active={hitl || undefined}
              onClick={() => setHitl((v) => !v)}
              title="Pedir aprobación antes de correr simulaciones largas"
            >
              <span className="hitl-dot" aria-hidden="true" />
              {hitl ? 'Pide aprobación' : 'Sin aprobación'}
            </Button>
            <ShareButton messages={messages} disabled={busy} />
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
            <Examples
              suggestions={[...DEMOS.filter((d) => d.demo), ...home.suggestions]}
              disabled={live || opening}
              onPick={pick}
            />
            <p className="status">
              <span className={home.connected ? 'dot' : 'dot dot-error'} />
              {home.connected ? (
                <>
                  {home.source} conectado · {home.tables} tablas · encuestas{' '}
                  {home.surveys.map((survey, idx) => (
                    <span key={survey}>
                      {idx > 0 ? ', ' : ''}
                      <SurveyBadge label={survey} />
                    </span>
                  ))}
                </>
              ) : (
                'Sin conexión a Supabase: revisa las variables PG* del .env en la raíz del repo'
              )}
              {home.connected && (
                <Button
                  className="status-link"
                  disabled={busy}
                  onClick={() => send('¿Qué datos hay cargados ahora?')}
                >
                  Ver qué datos hay
                </Button>
              )}
            </p>
            <Models models={home.models} />
            <Stack />
          </section>

          <main className="chat" aria-live="polite" ref={followStream}>
            <ChatContext value={actions}>
              {messages.map((m, i) => (
                <Message
                  key={m.id}
                  message={m}
                  streaming={live && i === messages.length - 1}
                  onApprove={(args) =>
                    addToolApprovalResponse({ ...args, options: { body: { hitl } } })
                  }
                />
              ))}
            </ChatContext>
            {status === 'submitted' && (
              <div className="msg assistant">
                <ThinkingLoader label="Analizando solicitud…" status="running" />
              </div>
            )}
            {error && <ErrorNotice raw={error.message} context="chat" alert />}
          </main>

          <div className="composer">
            <Composer
              busy={live}
              onSend={send}
              onStop={() => (replaying ? finishReplay() : void stop())}
            />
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
