import { siClaude } from 'simple-icons'
import type { ModelInfo } from '#/lib/suggestions'
import { Brand, Icon, STACK } from './icons'

function ModelIcon({ id }: { id: ModelInfo['id'] }) {
  if (id === 'haiku') return <Brand icon={siClaude} size={18} />
  return <Icon name={id === 'subq' ? 'agents' : 'scale'} size={18} />
}

export function Models({ models }: { models: ModelInfo[] }) {
  return (
    <ul className="models" aria-label="Modelos">
      {models.map((m) => (
        <li key={m.id} className={m.active ? 'active' : undefined}>
          <ModelIcon id={m.id} />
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
