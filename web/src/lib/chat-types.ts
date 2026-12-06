import type { InferUITools, UIDataTypes, UIMessage } from 'ai'
import type { tools } from './tools.server'

export type ChatTools = InferUITools<typeof tools>
export type ChatMessage = UIMessage<unknown, UIDataTypes, ChatTools>
export type ToolOutput<K extends keyof ChatTools> = ChatTools[K]['output']
