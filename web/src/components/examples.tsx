import { useState } from 'react'
import type { Category, Suggestion } from '#/lib/suggestions'
import { type Glyph, Icon } from './icons'

const GROUPS: { id: Category; title: string; glyph: Glyph }[] = [
  { id: 'listos', title: 'Casos listos', glyph: 'spark' },
  { id: 'simular', title: 'Simular un cambio', glyph: 'agents' },
  { id: 'gente', title: 'Lo que dice la gente', glyph: 'chart' },
  { id: 'territorio', title: 'Territorio y entorno', glyph: 'pin' },
  { id: 'confianza', title: '¿Qué tan confiable es?', glyph: 'check' },
]

// Categories first, then a short list of the chosen one: fourteen prompts never sit on screen at once.
export function Examples({
  suggestions,
  disabled,
  onPick,
}: {
  suggestions: Suggestion[]
  disabled: boolean
  onPick: (suggestion: Suggestion) => void
}) {
  const groups = GROUPS.filter((g) => suggestions.some((s) => s.category === g.id))
  const [active, setActive] = useState<Category>(groups[0]?.id ?? 'simular')
  const group = groups.find((g) => g.id === active) ?? groups[0]
  if (!group) return null
  return (
    <div className="examples" data-category={group.id}>
      <fieldset className="example-tabs">
        <legend className="sr-only">Tipos de pregunta</legend>
        {groups.map((g) => (
          <button
            type="button"
            key={g.id}
            className="example-tab"
            data-category={g.id}
            aria-pressed={g.id === group.id}
            onClick={() => setActive(g.id)}
          >
            <Icon name={g.glyph} />
            {g.title}
          </button>
        ))}
      </fieldset>
      <ul className="example-list">
        {suggestions
          .filter((s) => s.category === group.id)
          .map((s) => (
            <li key={s.label}>
              <button
                type="button"
                className="example"
                disabled={disabled}
                onClick={() => onPick(s)}
              >
                <Icon name={group.glyph} />
                <span className="example-text">
                  <span className="example-label">{s.label}</span>
                  <span className="example-hint">{s.hint}</span>
                </span>
              </button>
            </li>
          ))}
      </ul>
    </div>
  )
}
