import { createContext, useContext } from 'react'
import type { ChatMessage } from '#/lib/chat-types'
import type { Simulation } from './tools/views'

export type ChatActions = {
  send: (text: string) => void
  busy: boolean
  lastId: string | null
  lastQuestion: string
  simulations: { callId: string; output: Simulation }[]
}

export const ChatContext = createContext<ChatActions>({
  send: () => {},
  busy: false,
  lastId: null,
  lastQuestion: '',
  simulations: [],
})

export const useChatActions = () => useContext(ChatContext)

export const simulationsIn = (messages: ChatMessage[]) =>
  messages.flatMap((m) =>
    m.parts.flatMap((p) =>
      p.type === 'tool-simularProyecto' &&
      p.state === 'output-available' &&
      !p.preliminary &&
      p.output.error === null
        ? [{ callId: p.toolCallId, output: p.output }]
        : [],
    ),
  )
