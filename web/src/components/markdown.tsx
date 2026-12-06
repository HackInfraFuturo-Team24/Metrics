import type { ComponentProps } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { highlightFigures } from '#/lib/figures'

function ExternalLink({ href, children }: ComponentProps<'a'>) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

const components: Components = { a: ExternalLink }
const plugins = [remarkGfm, highlightFigures]

export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="text">
      <Markdown remarkPlugins={plugins} components={components}>
        {text}
      </Markdown>
    </div>
  )
}
