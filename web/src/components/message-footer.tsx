import { Button } from '@ui-sdk/react/button'
import { useState } from 'react'

const when = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

export function MessageFooter({ text, createdAt }: { text: string; createdAt?: number }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }
  return (
    <footer className="msg-foot">
      {createdAt && (
        <time dateTime={new Date(createdAt).toISOString()}>{when.format(createdAt)}</time>
      )}
      <Button
        className="msg-copy"
        onClick={copy}
        disabled={!text}
        aria-label={copied ? 'Copiado' : 'Copiar respuesta'}
        title={copied ? 'Copiado' : 'Copiar respuesta'}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {copied ? (
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          ) : (
            <>
              <rect x="9" y="9" width="11" height="11" rx="2" />
              <path d="M5 15V6a2 2 0 0 1 2-2h8" />
            </>
          )}
        </svg>
      </Button>
    </footer>
  )
}
