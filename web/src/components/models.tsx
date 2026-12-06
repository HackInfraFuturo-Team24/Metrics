import type { ModelInfo } from '#/lib/suggestions'

const ICONS: Record<ModelInfo['id'], string> = {
  haiku: 'M4 5h16v11H8l-4 4z',
  subq: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  velum: 'M12 4v16M6 8l-3 6h6zM18 8l-3 6h6zM6 8h12',
}

export function Models({ models }: { models: ModelInfo[] }) {
  return (
    <ul className="models" aria-label="Modelos">
      {models.map((m) => (
        <li key={m.id} className={m.active ? 'active' : undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={ICONS[m.id]} />
          </svg>
          <div>
            <b>{m.name}</b>
            <span>{m.use}</span>
            <small>{m.status}</small>
          </div>
        </li>
      ))}
    </ul>
  )
}
