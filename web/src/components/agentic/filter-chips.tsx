// Adapted from uistacks.dev/components/filter-chips (MIT License).
import { type KeyboardEvent, useRef, useState } from 'react'

export type FilterChipOption = {
  value: string
  label: string
  count?: number
  dot?: string
  disabled?: boolean
}

const ALL = '\u0000all'

export function FilterChips({
  options,
  value,
  defaultValue,
  onValueChange,
  multiple = true,
  all = 'Todos',
  allCount,
  clearLabel = 'Limpiar',
  disabled = false,
  'aria-label': ariaLabel = 'Filtros',
  className = '',
}: {
  options: FilterChipOption[]
  value?: string[]
  defaultValue?: string[]
  onValueChange?: (value: string[]) => void
  multiple?: boolean
  all?: boolean | string
  allCount?: number
  clearLabel?: string | false
  disabled?: boolean
  'aria-label'?: string
  className?: string
}) {
  const [own, setOwn] = useState<string[]>(defaultValue ?? [])
  const selected = value ?? own
  const on = new Set(selected)
  const chips = useRef(new Map<string, HTMLButtonElement>())
  const [focusKey, setFocusKey] = useState<string | null>(null)

  const commit = (next: string[]) => {
    if (value === undefined) setOwn(next)
    onValueChange?.(next)
  }

  const toggle = (v: string) => {
    if (v === ALL) return commit([])
    if (!multiple) return commit(on.has(v) ? (all === false ? selected : []) : [v])
    commit(on.has(v) ? selected.filter((x) => x !== v) : [...selected, v])
  }

  const allLabel = all === false ? null : typeof all === 'string' ? all : 'Todos'
  const total =
    allCount ??
    (options.some((o) => o.count !== undefined)
      ? options.reduce((n, o) => n + (o.count ?? 0), 0)
      : undefined)

  const items: (FilterChipOption & { key: string })[] = [
    ...(allLabel ? [{ value: ALL, key: ALL, label: allLabel, count: total }] : []),
    ...options.map((o) => ({ ...o, key: o.value })),
  ]

  const isOn = (k: string) => (k === ALL ? selected.length === 0 : on.has(k))
  const enabled = items.filter((o) => !o.disabled && !disabled)
  const tabKey =
    (focusKey && enabled.some((o) => o.key === focusKey) ? focusKey : null) ??
    enabled.find((o) => isOn(o.key))?.key ??
    enabled[0]?.key

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    const i = enabled.findIndex((o) => o.key === key)
    if (i < 0) return
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? (i + 1) % enabled.length
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? (i - 1 + enabled.length) % enabled.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? enabled.length - 1
              : -1
    if (to < 0) return
    e.preventDefault()
    const next = enabled[to].key
    setFocusKey(next)
    chips.current.get(next)?.focus()
    if (!multiple) commit(next === ALL ? [] : [next])
  }

  const showClear = clearLabel !== false && selected.length > 0 && !disabled

  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      className={`filter-chips ${className}`.trim()}
    >
      {items.map((o) => {
        const active = isOn(o.key)
        const off = disabled || o.disabled
        return (
          <button
            key={o.key}
            ref={(el) => {
              if (el) chips.current.set(o.key, el)
              else chips.current.delete(o.key)
            }}
            type="button"
            role={multiple ? undefined : 'radio'}
            aria-pressed={multiple ? active : undefined}
            aria-checked={multiple ? undefined : active}
            disabled={off}
            tabIndex={o.key === tabKey ? 0 : -1}
            data-active={active || undefined}
            className="filter-chip"
            onFocus={() => setFocusKey(o.key)}
            onKeyDown={(e) => onKeyDown(e, o.key)}
            onClick={() => toggle(o.key)}
          >
            {multiple && active && o.key !== ALL ? (
              <svg
                className="filter-chip-check"
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 8.5 6.5 12 13 4.5" />
              </svg>
            ) : o.dot ? (
              <span className="filter-chip-dot" style={{ background: o.dot }} aria-hidden="true" />
            ) : null}
            <span>{o.label}</span>
            {o.count !== undefined ? (
              <span className="filter-chip-count">{o.count.toLocaleString('es-CL')}</span>
            ) : null}
          </button>
        )
      })}
      {showClear ? (
        <button
          type="button"
          className="filter-chips-clear"
          onClick={() => {
            commit([])
            const first = items[0]?.key
            if (first) {
              setFocusKey(first)
              requestAnimationFrame(() => chips.current.get(first)?.focus())
            }
          }}
        >
          {clearLabel}
        </button>
      ) : null}
    </div>
  )
}
