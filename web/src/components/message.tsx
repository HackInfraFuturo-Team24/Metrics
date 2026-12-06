import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import type { ChatMessage } from '#/lib/chat-types'
import { toPlainText } from '#/lib/copy-text'
import { project } from '#/lib/flow'
import { AgentTrail } from './agent-trail'
import { MarkdownText } from './markdown'
import { MessageFooter } from './message-footer'
import { ToolView } from './tools/tool-view'

export function Message({ message, streaming }: { message: ChatMessage; streaming: boolean }) {
  if (message.role === 'user') {
    const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')
    return (
      <div className="msg user">
        <div>{text}</div>
      </div>
    )
  }
  const flow = project(message.parts)
  const { createdAt, finishedAt } = message.metadata ?? {}
  return (
    <div className="msg assistant">
      <AgentTrail
        flow={flow}
        running={streaming}
        ms={createdAt && finishedAt ? finishedAt - createdAt : undefined}
      />
      {flow.shown.map((part, i) =>
        part.type === 'text' ? (
          <MarkdownText key={`${message.id}-${i}`} text={part.text} />
        ) : (
          <section key={`${message.id}-${i}`} className="result">
            <ToolView part={part} />
          </section>
        ),
      )}
      {flow.sources.length > 0 && (
        <Collapsible className="web-cites">
          <CollapsibleTrigger className="trail-detail-trigger small">
            <span className="pill web">Fuente web</span> {flow.sources.length}{' '}
            {flow.sources.length === 1 ? 'enlace consultado' : 'enlaces consultados'}, no
            verificados por Metrics
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <ul className="places small">
              {flow.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title ?? new URL(s.url).hostname}
                  </a>
                </li>
              ))}
            </ul>
          </CollapsiblePanel>
        </Collapsible>
      )}
      {!streaming && <MessageFooter text={toPlainText(flow)} createdAt={createdAt} />}
    </div>
  )
}
