// Adapted from uistacks.dev/components/grouped-bar (MIT License).
import { type KeyboardEvent, useRef, useState } from 'react'

export type GroupedBarSeries = {
  name: string
  values: number[]
  color?: string
}

const DEFAULT_COLORS = [
  'var(--brand)',
  'color-mix(in srgb, var(--ink) 42%, var(--bg))',
  'var(--positive)',
]

const pctFormat = new Intl.NumberFormat('es-CL', {
  style: 'percent',
  maximumFractionDigits: 1,
})

const deltaPts = (a: number, b: number) => {
  const diff = (a - b) * 100
  if (Math.abs(diff) < 0.05) return '0 pts'
  const sign = diff > 0 ? '+' : ''
  return `${sign}${diff.toFixed(1).replace('.', ',')} pts`
}

export function GroupedBar({
  categories,
  series,
  max,
  format = (v) => pctFormat.format(v),
  showDelta = false,
  label = 'Gráfico de barras agrupadas',
}: {
  categories: string[]
  series: GroupedBarSeries[]
  max?: number
  format?: (value: number) => string
  showDelta?: boolean
  label?: string
}) {
  const [activeRaw, setActive] = useState<number | null>(null)
  const [pinnedRaw, setPinned] = useState<number | null>(null)
  const [focusIndex, setFocusIndex] = useState(0)
  const rows = useRef<(HTMLButtonElement | null)[]>([])

  const n = categories.length
  const active = activeRaw !== null && activeRaw < n ? activeRaw : null
  const pinned = pinnedRaw !== null && pinnedRaw < n ? pinnedRaw : null
  const colors = series.map((s, i) => s.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length])
  const dataMax = Math.max(0.01, ...series.flatMap((s) => s.values))
  const cap = max ?? Math.min(1, Math.max(dataMax, 0.2))

  const pin = (i: number) => {
    const next = pinned === i ? null : i
    setPinned(next)
    setActive(next)
  }

  const move = (to: number) => {
    const next = Math.max(0, Math.min(n - 1, to))
    setFocusIndex(next)
    setActive(next)
    rows.current[next]?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : null
    if (to !== null) {
      e.preventDefault()
      move(to)
    } else if (e.key === 'Escape') {
      setPinned(null)
      setActive(null)
    }
  }

  return (
    <div className="gbar" onPointerLeave={() => setActive(pinned)}>
      <div className="gbar-legend">
        {series.map((s, j) => (
          <span key={s.name} className="gbar-legend-item">
            <i className="gbar-swatch" style={{ background: colors[j] }} aria-hidden="true" />
            {s.name}
          </span>
        ))}
        {showDelta && series.length === 2 ? (
          <span className="gbar-delta-pill" data-active={active !== null || undefined}>
            {active !== null
              ? `Diferencia: ${deltaPts(series[0].values[active] ?? 0, series[1].values[active] ?? 0)}`
              : 'Diferencia: pasa por una fila'}
          </span>
        ) : null}
      </div>

      <ul className="gbar-list" aria-label={label}>
        {categories.map((cat, i) => {
          const isOn = active === i
          const isDim = active !== null && active !== i
          const summary = `${cat}: ${series.map((s) => `${s.name} ${format(s.values[i] ?? 0)}`).join(', ')}`
          return (
            <li key={cat}>
              <button
                ref={(el) => {
                  rows.current[i] = el
                }}
                type="button"
                aria-pressed={pinned === i}
                tabIndex={i === Math.min(focusIndex, n - 1) ? 0 : -1}
                aria-label={summary}
                className="gbar-row"
                data-active={isOn || undefined}
                data-dim={isDim || undefined}
                onPointerEnter={() => setActive(i)}
                onFocus={() => {
                  setFocusIndex(i)
                  setActive(i)
                }}
                onBlur={() => setActive(pinned)}
                onClick={() => pin(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                <span className="gbar-label">{cat}</span>
                <div className="gbar-bars" aria-hidden="true">
                  {series.map((s, j) => {
                    const v = Math.max(0, s.values[i] ?? 0)
                    const widthPct = Math.min(100, (v / cap) * 100)
                    return (
                      <div key={s.name} className="gbar-track">
                        <i
                          className="gbar-fill"
                          style={{
                            width: `${widthPct}%`,
                            background: colors[j],
                          }}
                        />
                      </div>
                    )
                  })}
                </div>
                <div className="gbar-values" aria-hidden="true">
                  {series.map((s, j) => (
                    <span key={s.name} className={j === 0 ? 'gbar-val primary' : 'gbar-val'}>
                      {format(s.values[i] ?? 0)}
                    </span>
                  ))}
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
