import { useState } from 'react'
import type { ChatMessage } from '#/lib/chat-types'
import { shareChat } from '#/lib/share'

type State = 'idle' | 'saving' | 'copied' | 'error'

const LABEL: Record<State, string> = {
  idle: 'Compartir',
  saving: 'Guardando…',
  copied: 'Enlace copiado',
  error: 'No se pudo compartir',
}

export function ShareButton({
  messages,
  disabled,
}: {
  messages: ChatMessage[]
  disabled: boolean
}) {
  const [state, setState] = useState<State>('idle')
  const share = async () => {
    setState('saving')
    try {
      const { id } = await shareChat({
        data: { messages: messages as unknown as Record<string, unknown>[] },
      })
      await navigator.clipboard.writeText(`${window.location.origin}/c/${id}`)
      setState('copied')
    } catch {
      setState('error')
    }
    setTimeout(() => setState('idle'), 2400)
  }
  return (
    <button
      type="button"
      className="share-button"
      data-state={state}
      disabled={disabled || !messages.length || state === 'saving'}
      title="Guarda esta conversación y copia un enlace de solo lectura (lo abre quien tenga acceso a Metrics)"
      onClick={() => void share()}
    >
      {LABEL[state]}
    </button>
  )
}
