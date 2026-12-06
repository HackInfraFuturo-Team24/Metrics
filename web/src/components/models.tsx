import type { ModelInfo } from '#/lib/suggestions'
import { Brand, ModelLogo, STACK } from './icons'

export function Models({ models }: { models: ModelInfo[] }) {
  return (
    <ul className="models" aria-label="Modelos">
      {models.map((m) => (
        <li key={m.id} className={m.active ? 'active' : undefined}>
          <ModelLogo id={m.id} />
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

export function Stack() {
  return (
    <ul className="stack-strip" aria-label="Tecnologías">
      {STACK.map((s) => (
        <li key={s.label}>
          <Brand icon={s.icon} size={14} />
          {s.label}
        </li>
      ))}
    </ul>
  )
}
