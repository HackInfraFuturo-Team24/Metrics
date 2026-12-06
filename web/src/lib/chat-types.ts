import type { InferUITools, UIDataTypes, UIMessage } from 'ai'
import type { RunTelemetry } from './agentic'
import type { tools } from './tools.server'

export type ChatTools = InferUITools<typeof tools>
export type ChatMetadata = {
  createdAt?: number
  finishedAt?: number
  telemetry?: RunTelemetry
}
export type ChatMessage = UIMessage<ChatMetadata, UIDataTypes, ChatTools>
export type ChatPart = ChatMessage['parts'][number]
export type ToolOutput<K extends keyof ChatTools> = ChatTools[K]['output']
