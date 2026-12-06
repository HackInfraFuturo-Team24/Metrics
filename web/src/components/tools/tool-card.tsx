import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible'
import type { ReactNode } from 'react'

type Props = {
  name: string
  state: string
  input: unknown
  errorText?: string
  children?: ReactNode
}

export function ToolCard({ name, state, input, errorText, children }: Props) {
  const done = state === 'output-available'
  const failed = state === 'output-error'
  return (
    <section className="tool" aria-busy={!done && !failed}>
      <Collapsible className="tool-head">
        <CollapsibleTrigger className="tool-trigger">
          <code>{name}</code>
          <span className="tool-state">
            {failed ? (
              <span className="dot dot-error" />
            ) : done ? (
              <span className="dot" />
            ) : (
              <span className="spinner" />
            )}
            {failed ? 'Error' : done ? 'Listo' : 'Consultando…'}
          </span>
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <pre className="tool-args">{JSON.stringify(input ?? {}, null, 2)}</pre>
        </CollapsiblePanel>
      </Collapsible>
      {failed && <p className="tool-body error">{errorText}</p>}
      {done && children && <div className="tool-body">{children}</div>}
    </section>
  )
}
