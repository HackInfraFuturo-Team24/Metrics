// Adapted from uistacks.dev/components/donut-chart (MIT License).
import { type KeyboardEvent, useRef, useState } from 'react'

export type DonutSlice = {
  label: string
  value: number
  color?: string
}

const MONO = [46, 33, 23, 16, 11, 7].map((p) => `color-mix(in srgb, var(--ink) ${p}%, var(--bg))`)
const GAP = 3
const GROW = 4
const round = (v: number) => Math.round(v * 1000) / 1000
const fmtPct = (v: number) =>
  `${(v >= 10 || v === 0 ? Math.round(v) : Number(v.toFixed(1))).toString().replace('.', ',')}%`

const keyAt = (labels: string[], i: number) =>
  `${labels[i]}\u0000${labels.slice(0, i).filter((x) => x === labels[i]).length}`

export function DonutChart({
  slices,
  totalLabel = 'Total',
  totalDisplay,
  format = (v) => fmtPct(v),
  size = 156,
  thickness = 19,
  ariaLabel = 'Distribución en gráfico de dona',
}: {
  slices: DonutSlice[]
  totalLabel?: string
  totalDisplay?: string
  format?: (value: number) => string
  size?: number
  thickness?: number
  ariaLabel?: string
}) {
  const [activeRaw, setActive] = useState<number | null>(null)
  const [pinnedRaw, setPinned] = useState<number | null>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  const n = slices.length
  const active = activeRaw !== null && activeRaw >= 0 && activeRaw < n ? activeRaw : null
  const pinned = pinnedRaw !== null && pinnedRaw >= 0 && pinnedRaw < n ? pinnedRaw : null

  const pin = (i: number) => {
    const next = pinned === i ? null : i
    setPinned(next)
    setActive(next)
  }

  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0)
  const share = (v: number) => (total > 0 ? (Math.max(0, v) / total) * 100 : 0)
  const center = size / 2
  const radius = center - thickness / 2 - GROW / 2
  const circumference = 2 * Math.PI * radius
  const gapFrac = n > 1 ? GAP / circumference : 0

  const starts: number[] = []
  slices.reduce((acc, s, i) => {
    starts[i] = acc
    return acc + (total > 0 ? Math.max(0, s.value) / total : 0)
  }, 0)

  const hasExplicitColors = slices.some((s) => Boolean(s.color))
  const accentIndex = active ?? 0
  const sliceColor = (i: number) =>
    slices[i].color ?? (i === accentIndex ? 'var(--brand)' : MONO[Math.min(i, MONO.length - 1)])

  const labels = slices.map((s) => s.label)
  const summary = `${ariaLabel}: ${slices.map((s) => `${s.label} ${fmtPct(share(s.value))}`).join('; ')}.`
  const picked = active !== null ? slices[active] : null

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
      buttons.current[(to + n) % n]?.focus()
    } else if (e.key === 'Escape') {
      setPinned(null)
      setActive(null)
    }
  }

  return (
    <div className="donut-card">
      <div
        className="donut-ring-wrap"
        style={{ width: size, height: size }}
        onPointerLeave={() => setActive(pinned)}
      >
        <svg
          role="img"
          aria-label={summary}
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="donut-svg"
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="color-mix(in srgb, var(--ink) 6%, transparent)"
            strokeWidth={thickness}
          />
          {slices.map((s, i) => {
            const frac = total > 0 ? Math.max(0, s.value) / total : 0
            const usable = Math.max(0, frac - (frac > gapFrac * 2 ? gapFrac : 0))
            const dash = round(usable * circumference)
            const angle = round((starts[i] + (frac > gapFrac * 2 ? gapFrac / 2 : 0)) * 360 - 90)
            const isOn = active === i
            const isDim = hasExplicitColors && active !== null && active !== i
            return (
              <circle
                key={keyAt(labels, i)}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={sliceColor(i)}
                strokeWidth={isOn ? thickness + GROW : thickness}
                strokeDasharray={`${dash} ${round(circumference)}`}
                strokeLinecap="butt"
                transform={`rotate(${angle} ${center} ${center})`}
                className="donut-slice"
                data-dim={isDim || undefined}
                onPointerEnter={() => setActive(i)}
                onClick={() => pin(i)}
              />
            )
          })}
        </svg>
        <div className="donut-center" aria-hidden="true">
          <span className="donut-center-value">
            {picked ? format(picked.value) : (totalDisplay ?? format(total))}
          </span>
          <span className="donut-center-label">{picked ? picked.label : totalLabel}</span>
          {picked && totalDisplay ? (
            <span className="donut-center-share">{fmtPct(share(picked.value))}</span>
          ) : null}
        </div>
      </div>

      <ul
        className="donut-legend"
        aria-label="Alternativas"
        onPointerLeave={() => setActive(pinned)}
      >
        {slices.map((s, i) => {
          const isOn = active === i
          const isDim = active !== null && active !== i
          return (
            <li key={keyAt(labels, i)}>
              <button
                ref={(el) => {
                  buttons.current[i] = el
                }}
                type="button"
                className="donut-row"
                aria-pressed={pinned === i}
                aria-label={`${s.label}: ${format(s.value)} (${fmtPct(share(s.value))})`}
                data-active={isOn || undefined}
                data-pinned={pinned === i || undefined}
                data-dim={isDim || undefined}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(pinned)}
                onClick={() => pin(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                <span
                  className="donut-dot"
                  style={{ background: sliceColor(i) }}
                  aria-hidden="true"
                />
                <span className="donut-row-label">{s.label}</span>
                <span className="donut-row-value">{format(s.value)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
