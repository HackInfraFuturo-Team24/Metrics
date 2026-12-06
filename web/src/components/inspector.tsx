import { Button } from '@ui-sdk/react/button'
import { createContext, type ReactNode, use, useState } from 'react'

type Item = { key: string; title: string; content: ReactNode }

const InspectorContext = createContext<{
  open: (item: Item) => void
  close: () => void
  current: string | null
}>({ open: () => {}, close: () => {}, current: null })

export const useInspector = () => use(InspectorContext)

export function InspectorProvider({ children }: { children: (open: boolean) => ReactNode }) {
  const [item, setItem] = useState<Item | null>(null)
  const close = () => setItem(null)
  return (
    <InspectorContext value={{ open: setItem, close, current: item?.key ?? null }}>
      {children(item !== null)}
      {item && (
        <>
          <button
            type="button"
            className="inspector-backdrop"
            aria-label="Cerrar"
            onClick={close}
          />
          <aside className="inspector" aria-label={item.title}>
            <header className="inspector-head">
              <b>{item.title}</b>
              <Button className="inspector-close" aria-label="Cerrar panel" onClick={close}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </Button>
            </header>
            <div className="inspector-body" key={item.key}>
              {item.content}
            </div>
          </aside>
        </>
      )}
    </InspectorContext>
  )
}

export function InspectorButton({
  title,
  itemKey,
  children,
  content,
}: {
  title: string
  itemKey: string
  children: ReactNode
  content: ReactNode
}) {
  const { open, current } = useInspector()
  return (
    <Button
      className="inspector-link"
      aria-pressed={current === itemKey}
      onClick={() => open({ key: itemKey, title, content })}
    >
      {children}
    </Button>
  )
}
