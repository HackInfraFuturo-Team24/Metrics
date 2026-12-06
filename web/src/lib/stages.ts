import { z as zod } from 'zod'

export const ETAPAS = [
  'en_blanco',
  'en_verde',
  'en_construccion',
  'terminado_sin_recepcion',
  'paralizado',
  'habitado',
] as const

export type Etapa = (typeof ETAPAS)[number]

export const ETAPA_LABEL: Record<Etapa, string> = {
  en_blanco: 'En blanco',
  en_verde: 'En verde',
  en_construccion: 'En construcción',
  terminado_sin_recepcion: 'Terminado sin recepción',
  paralizado: 'Paralizado',
  habitado: 'Listo y habitado',
}

export const ETAPA_HINT: Record<Etapa, string> = {
  en_blanco: 'Hay permiso o anteproyecto; no empiezan las obras.',
  en_verde: 'Obras iniciadas: excavación y fundaciones.',
  en_construccion: 'Permiso con obras en curso, sin recepción final.',
  terminado_sin_recepcion: 'Edificio completo, sin recepción final municipal.',
  paralizado: 'Obras detenidas por un tribunal, la SMA o la RCA.',
  habitado: 'Con recepción final: ya vive gente.',
}

export const hito = zod.object({
  fecha: zod.string().describe('Como sale en la fuente, ej. «Nov 2021» o «2019»'),
  etapa: zod.enum(ETAPAS).describe('Etapa en que quedó el proyecto tras este hito'),
  texto: zod.string().describe('Qué pasó, en una línea'),
  fuente: zod.string().optional().describe('URL o nombre de la tabla de donde sale'),
})

export type Hito = zod.infer<typeof hito>

const TW = 32
const TH = 16
type P = readonly [number, number]
type Tones = readonly [string, string, string]
const iso = (gx: number, gy: number, z = 0): P => [((gx - gy) * TW) / 2, ((gx + gy) * TH) / 2 - z]
const f1 = (n: number) => n.toFixed(1)
const pts = (...p: P[]) => p.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ')
const poly = (p: P[], fill: string, extra = '') =>
  `<polygon points="${pts(...p)}" fill="${fill}" ${extra}/>`
const line = (a: P, b: P, stroke: string, w = 1) =>
  `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`

type Box = { x: number; y: number; w: number; d: number; z?: number; h: number }
function box({ x, y, w, d, z = 0, h }: Box, [top, left, right]: Tones, extra = '') {
  const zt = z + h
  return (
    poly(
      [iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, zt), iso(x, y + d, zt)],
      left,
      extra,
    ) +
    poly(
      [iso(x + w, y, z), iso(x + w, y + d, z), iso(x + w, y + d, zt), iso(x + w, y, zt)],
      right,
      extra,
    ) +
    poly([iso(x, y, zt), iso(x + w, y, zt), iso(x + w, y + d, zt), iso(x, y + d, zt)], top, extra)
  )
}
const flat = (x: number, y: number, w: number, d: number, fill: string, z = 0, extra = '') =>
  poly([iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)], fill, extra)

type G = readonly [number, number, number?]
// Moving parts carry their path in CSS variables; without the stylesheet they rest at the start.
const moving = (from: G, to: G, body: string, t = 6, delay = 0, cls = 'mv') => {
  const [x0, y0] = iso(from[0], from[1], from[2])
  const [x1, y1] = iso(to[0], to[1], to[2])
  return `<g class="${cls}" style="--dx:${f1(x1 - x0)}px;--dy:${f1(y1 - y0)}px;--t:${t}s;--delay:${-delay}s">${body}</g>`
}
const at = ([gx, gy, z = 0]: G, body: string) => {
  const [x, y] = iso(gx, gy, z)
  return `<g transform="translate(${f1(x)},${f1(y)})">${body}</g>`
}

const PLATE = 6
const FLOOR = 7
const B = { x: 2, y: 2, w: 4, d: 3 }
const CONCRETE: Tones = ['#e4e2dc', '#c9c6bd', '#b2aea3']
const GLASS: Tones = ['#eef1f5', '#d5dbe4', '#bcc5d2']
const GREY: Tones = ['#d9d9d6', '#bdbdb8', '#a6a6a1']
const YELLOW: Tones = ['#f6c343', '#d9a21b', '#b98a00']

const ground = () =>
  box({ x: 0, y: 0, w: 8, d: 8, z: -PLATE, h: PLATE }, ['#ece6d6', '#d9d1bd', '#c9c0aa']) +
  flat(0, 0, 8, 1.1, '#d6d3cb') +
  flat(0, 0, 1.1, 8, '#d6d3cb') +
  Array.from({ length: 7 }, (_, i) =>
    line(iso(0.55, 0.4 + i * 1.1), iso(0.55, 0.85 + i * 1.1), '#fff'),
  ).join('')

function windows(floors: number, lit: boolean) {
  const out: string[] = []
  for (let f = 0; f < floors; f++) {
    const z0 = f * FLOOR + 1.6
    const z1 = z0 + 3.6
    for (let i = 0; i < 6; i++) {
      if (f === 0 && (i === 2 || i === 3)) continue
      const x0 = B.x + 0.25 + i * 0.62
      const c = lit ? ((f * 7 + i * 3) % 5 !== 0 ? '#ffd166' : '#5b6474') : '#4b5563'
      const blink =
        lit && (f * 3 + i) % 11 === 0 ? ` class="blink" style="--delay:-${(f + i) % 5}s"` : ''
      out.push(
        poly(
          [
            iso(x0, B.y + B.d, z0),
            iso(x0 + 0.38, B.y + B.d, z0),
            iso(x0 + 0.38, B.y + B.d, z1),
            iso(x0, B.y + B.d, z1),
          ],
          c,
          blink,
        ),
      )
    }
    for (let i = 0; i < 5; i++) {
      const y0 = B.y + 0.25 + i * 0.56
      const c = lit ? ((f * 5 + i * 2) % 4 !== 0 ? '#f4b740' : '#4a5260') : '#3b4250'
      const blink =
        lit && (f * 5 + i) % 9 === 0 ? ` class="blink" style="--delay:-${(f * 2 + i) % 6}s"` : ''
      out.push(
        poly(
          [
            iso(B.x + B.w, y0, z0),
            iso(B.x + B.w, y0 + 0.34, z0),
            iso(B.x + B.w, y0 + 0.34, z1),
            iso(B.x + B.w, y0, z1),
          ],
          c,
          blink,
        ),
      )
    }
  }
  return out.join('')
}
const door = (open: boolean) =>
  poly(
    [
      iso(B.x + 1.5, B.y + B.d + 0.01),
      iso(B.x + 2.5, B.y + B.d + 0.01),
      iso(B.x + 2.5, B.y + B.d + 0.01, 5.6),
      iso(B.x + 1.5, B.y + B.d + 0.01, 5.6),
    ],
    open ? '#2b3240' : '#6b7280',
  ) +
  poly(
    [
      iso(B.x + 1.3, B.y + B.d + 0.3, 6.2),
      iso(B.x + 2.7, B.y + B.d + 0.3, 6.2),
      iso(B.x + 2.7, B.y + B.d, 6.2),
      iso(B.x + 1.3, B.y + B.d, 6.2),
    ],
    '#9aa3b2',
  )
const tower = (floors: number, colors: Tones, lit = false) =>
  `<g class="rise">${box({ ...B, h: floors * FLOOR }, colors)}${windows(floors, lit)}${door(lit)}${box({ x: B.x - 0.05, y: B.y - 0.05, w: B.w + 0.1, d: B.d + 0.1, z: floors * FLOOR, h: 1.2 }, ['#f1efe9', '#d8d5cc', '#c4c0b6'])}</g>`

function skeleton(from: number, to: number) {
  const out: string[] = []
  for (let f = from; f < to; f++) {
    out.push(box({ ...B, z: f * FLOOR + FLOOR - 1, h: 1 }, CONCRETE))
    for (const [cx, cy] of [
      [B.x, B.y + B.d],
      [B.x + B.w, B.y + B.d],
      [B.x + B.w, B.y],
      [B.x + B.w / 2, B.y + B.d],
      [B.x + B.w, B.y + B.d / 2],
    ] as const)
      out.push(line(iso(cx, cy, f * FLOOR), iso(cx, cy, f * FLOOR + FLOOR - 1), '#9c988e', 1.4))
  }
  return out.join('')
}
// Workers stand on wooden planks at each floor, between the facade and the scaffold frame.
const SCAFFOLD_Y = B.y + B.d + 0.4
const PLANK_Y = B.y + B.d + 0.05
function scaffold(floors: number) {
  const out: string[] = []
  for (let f = 1; f <= floors; f++)
    out.push(
      box({ x: B.x, y: PLANK_Y, w: B.w, d: 0.35, z: f * FLOOR - 0.6, h: 0.6 }, [
        '#d6a36b',
        '#b07d4a',
        '#94673b',
      ]),
    )
  for (let i = 0; i <= 6; i++) {
    const x = B.x + (i * B.w) / 6
    out.push(line(iso(x, SCAFFOLD_Y), iso(x, SCAFFOLD_Y, floors * FLOOR + 3), '#f59e0b', 0.8))
  }
  for (let f = 0; f <= floors; f++)
    out.push(
      line(
        iso(B.x, SCAFFOLD_Y, f * FLOOR + 3),
        iso(B.x + B.w, SCAFFOLD_Y, f * FLOOR + 3),
        '#f59e0b',
        0.8,
      ),
    )
  return out.join('')
}

// The trolley rides the jib and the cable hangs from it: only the load moves down, the cable stretches with it.
function crane(h: number, color = '#f2b705', still = false) {
  const bx = 6.8
  const by = 1.6
  const top = iso(bx + 0.17, by + 0.17, h)
  const hook = iso(bx - 3.2, by + 0.17, h - 1.2)
  const trolley = box({ x: bx - 3.38, y: by + 0.02, w: 0.36, d: 0.3, z: h - 1.4, h: 1.4 }, [
    '#6b7280',
    '#4b5563',
    '#374151',
  ])
  const rope = `<line class="rope" x1="${f1(hook[0])}" y1="${f1(hook[1])}" x2="${f1(hook[0])}" y2="${f1(hook[1] + 30)}" stroke="#6b7280" stroke-width="0.8"/>`
  const load = box({ x: bx - 3.45, y: by - 0.08, w: 0.5, d: 0.5, z: h - 34.2, h: 3 }, [
    '#c08a5b',
    '#a47148',
    '#8c5f3c',
  ])
  const hanging = `${trolley}${rope}<g class="load">${load}</g>`
  return (
    box({ x: bx, y: by, w: 0.35, d: 0.35, h }, [color, '#d49e00', '#b98a00']) +
    line(top, iso(bx - 4.8, by + 0.17, h), color, 2.2) +
    line(top, iso(bx + 1.6, by + 0.17, h), color, 2.2) +
    box({ x: bx + 1.2, y: by - 0.1, w: 0.5, d: 0.55, z: h - 4, h: 4 }, [
      '#9ca3af',
      '#6b7280',
      '#4b5563',
    ]) +
    box({ x: bx - 0.15, y: by - 0.15, w: 0.65, d: 0.65, z: h - 6, h: 5 }, [
      '#fde68a',
      '#f59e0b',
      '#d97706',
    ]) +
    (still ? hanging : moving([bx - 3.2, by + 0.17, h], [bx - 1.2, by + 0.17, h], hanging, 9))
  )
}
function fence(tape = false) {
  const c: Tones = tape ? ['#fde047', '#eab308', '#ca8a04'] : ['#e5e7eb', '#cbd5e1', '#94a3b8']
  let out =
    box({ x: 1.4, y: 6.2, w: 2.2, d: 0.08, h: 6 }, c) +
    box({ x: 4.6, y: 6.2, w: 2, d: 0.08, h: 6 }, c) +
    box({ x: 6.6, y: 1.4, w: 0.08, d: 4.8, h: 6 }, c)
  if (tape)
    for (let i = 0; i < 9; i++) {
      const x0 = 1.4 + i * 0.6
      if (x0 > 3.4 && x0 < 4.6) continue
      out += poly(
        [iso(x0, 6.28, 1), iso(x0 + 0.3, 6.28, 1), iso(x0 + 0.3, 6.28, 5), iso(x0, 6.28, 5)],
        '#111827',
      )
    }
  return out
}
function sign(text: string, color: string, gx: number, gy: number) {
  const [x, y] = iso(gx, gy)
  const w = text.length * 4.6 + 12
  return (
    `<ellipse cx="${f1(x + 2)}" cy="${f1(y + 1)}" rx="6" ry="2.5" fill="#283c14" fill-opacity="0.1"/>` +
    line([x, y], [x, y - 22], '#6b7280', 1.4) +
    `<rect x="${f1(x - w / 2)}" y="${f1(y - 40)}" width="${f1(w)}" height="18" rx="3" fill="${color}"/>` +
    `<text x="${f1(x)}" y="${f1(y - 28)}" font-size="7.5" font-weight="700" fill="#fff" text-anchor="middle">${text}</text>`
  )
}
function tree(gx: number, gy: number) {
  const [x, y] = iso(gx, gy)
  return (
    `<ellipse cx="${f1(x + 3)}" cy="${f1(y + 1)}" rx="9" ry="4.5" fill="#283c14" fill-opacity="0.14"/>` +
    line([x, y], [x, y - 10], '#8a6a4a', 2) +
    `<circle cx="${f1(x)}" cy="${f1(y - 15)}" r="8.5" fill="#76ad5f"/><circle cx="${f1(x - 2.5)}" cy="${f1(y - 17.5)}" r="4" fill="#94c57a"/>`
  )
}
const figure = (body: string, hat: boolean) =>
  `<g class="walk"><ellipse rx="3" ry="1.2" fill="#000" fill-opacity="0.12"/><rect x="-2" y="-7" width="4" height="7" rx="2" fill="${body}"/>` +
  (hat
    ? '<circle cy="-9" r="2" fill="#7c5a43"/><path d="M-2.8,-9.6 a2.8,2.8 0 0 1 5.6,0 z" fill="#facc15"/>'
    : '<circle cy="-9" r="2.2" fill="#374151"/>') +
  '</g>'
const worker = (from: G, to: G, t: number, delay: number, vest = '#f97316') =>
  at(from, moving(from, to, figure(vest, true), t, delay))
const person = (from: G, to: G, t: number, delay: number, color: string) =>
  at(from, moving(from, to, figure(color, false), t, delay, 'mv fade'))

function excavator(gx: number, gy: number) {
  const [px, py] = iso(gx + 0.9, gy + 0.2, 9)
  return (
    box({ x: gx, y: gy, w: 1.2, d: 0.9, h: 3 }, ['#4b5563', '#374151', '#1f2937']) +
    box({ x: gx + 0.1, y: gy + 0.05, w: 1, d: 0.8, z: 3, h: 4.5 }, YELLOW) +
    box({ x: gx + 0.6, y: gy + 0.1, w: 0.45, d: 0.5, z: 7.5, h: 4 }, [
      '#fde68a',
      '#93c5fd',
      '#60a5fa',
    ]) +
    `<g class="arm" style="transform-origin:${f1(px)}px ${f1(py)}px">` +
    line([px, py], [px + 22, py - 12], '#d9a21b', 3) +
    line([px + 22, py - 12], [px + 34, py + 6], '#d9a21b', 2.6) +
    poly(
      [
        [px + 30, py + 4],
        [px + 38, py + 4],
        [px + 36, py + 11],
        [px + 31, py + 10],
      ],
      '#4b5563',
    ) +
    '</g>'
  )
}
// The earth truck drives along the back street (gx) and the mixer along the side one (gy): each is drawn lengthwise
// on its own street, with the cab at the front.
function truck(load: 'tierra' | 'mixer') {
  if (load === 'tierra')
    return (
      wheels(1.6, 0.7, 'x') +
      box({ x: 0, y: 0, w: 1.6, d: 0.7, h: 3 }, ['#9ca3af', '#4b5563', '#374151']) +
      box({ x: 0.05, y: 0.05, w: 1.5, d: 0.6, z: 3, h: 3 }, ['#b08968', '#8d6e52', '#6f5640']) +
      box({ x: -0.6, y: 0, w: 0.6, d: 0.7, h: 6 }, ['#fca5a5', '#ef4444', '#b91c1c'])
    )
  // The drum is a cylinder along the street, tilted up toward the back; a dashed spiral line on it scrolls to
  // read as turning.
  const front = iso(0.35, 0.35, 6.5)
  const back = iso(0.35, 1.5, 9.5)
  const dx = back[0] - front[0]
  const dy = back[1] - front[1]
  const len = Math.hypot(dx, dy)
  const r = 5
  const nx = (-dy / len) * r
  const ny = (dx / len) * r
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  const cap = (c: P, fill: string) =>
    `<ellipse cx="${f1(c[0])}" cy="${f1(c[1])}" rx="${f1(r * 0.45)}" ry="${r}" transform="rotate(${f1(angle)} ${f1(c[0])} ${f1(c[1])})" fill="${fill}"/>`
  return (
    wheels(0.7, 1.6, 'y') +
    box({ x: 0, y: -0.6, w: 0.7, d: 0.6, h: 6 }, ['#fca5a5', '#ef4444', '#b91c1c']) +
    box({ x: 0.08, y: -0.58, w: 0.54, d: 0.04, z: 3.2, h: 2.2 }, [
      '#bae6fd',
      '#7dd3fc',
      '#7dd3fc',
    ]) +
    box({ x: 0, y: 0, w: 0.7, d: 1.6, h: 3 }, ['#9ca3af', '#4b5563', '#374151']) +
    cap(back, '#cbd5e1') +
    poly(
      [
        [front[0] + nx, front[1] + ny],
        [back[0] + nx, back[1] + ny],
        [back[0] - nx, back[1] - ny],
        [front[0] - nx, front[1] - ny],
      ],
      '#e5e7eb',
      'stroke="#9ca3af" stroke-width="0.6"',
    ) +
    `<line class="drum" x1="${f1(front[0])}" y1="${f1(front[1])}" x2="${f1(back[0])}" y2="${f1(back[1])}" stroke="#f97316" stroke-width="${r * 1.6}" stroke-dasharray="2 4" stroke-opacity="0.85"/>` +
    cap(front, '#f1f5f9')
  )
}

// Two dark wheels under each visible side, so a box reads as a vehicle.
function wheels(w: number, d: number, axis: 'x' | 'y') {
  const spots: [number, number][] =
    axis === 'y'
      ? [
          [w, 0.25],
          [w, d - 0.3],
          [0, d - 0.3],
        ]
      : [
          [0.3, d],
          [w - 0.3, d],
          [w - 0.3, 0],
        ]
  return spots
    .map(([gx, gy]) => {
      const [x, y] = iso(gx, gy, 0.6)
      return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="2.6" ry="2" fill="#1f2937"/>`
    })
    .join('')
}

const car = () =>
  wheels(0.55, 1.1, 'y') +
  box({ x: 0, y: 0, w: 0.55, d: 1.1, h: 3 }, ['#93c5fd', '#2563eb', '#1d4ed8']) +
  box({ x: 0.05, y: 0.25, w: 0.45, d: 0.6, z: 3, h: 2.2 }, ['#e0f2fe', '#bae6fd', '#7dd3fc'])

// Without the lot and its street, only the building and its crew: that is what stands on the map.
export function stageArt(etapa: Etapa, { pisos = 10, suelo = true } = {}) {
  const floors = Math.max(3, Math.min(30, Math.round(pisos)))
  const base = suelo ? ground() : ''
  switch (etapa) {
    case 'en_blanco':
      return (
        base +
        (suelo ? tree(1.6, 2.2) : '') +
        flat(
          B.x,
          B.y,
          B.w,
          B.d,
          '#6b7280',
          0,
          'fill-opacity="0.08" stroke="#6b7280" stroke-width="1.2" stroke-dasharray="4 3"',
        ) +
        (suelo
          ? box({ x: 6.2, y: 5.4, w: 1.3, d: 1, h: 9 }, ['#fafafa', '#e5e7eb', '#d1d5db']) +
            person([3.2, 7.4], [6.2, 7], 7, 0, '#2563eb') +
            person([4, 7.6], [6.1, 7.2], 7, 3.5, '#e5484d') +
            sign('VENTA EN BLANCO', '#2563eb', 3, 6.6)
          : '')
      )
    case 'en_verde':
      return (
        base +
        (suelo ? moving([6.2, 0.2], [0.7, 0.2], at([6.2, 0.2], truck('tierra')), 8) : '') +
        flat(B.x - 0.2, B.y - 0.2, B.w + 0.4, B.d + 0.4, '#b08968') +
        flat(B.x, B.y, B.w, B.d, '#8d6e52', -1) +
        box({ x: B.x + 2, y: B.y, w: 2, d: B.d, h: 2 }, CONCRETE) +
        excavator(1.3, 3.4) +
        worker([2.4, 5.6], [5.4, 5.6], 6, 0) +
        worker([5.6, 2.4], [5.6, 4.8], 5, 2, '#22c55e') +
        crane(96) +
        (suelo ? fence() : '')
      )
    case 'en_construccion': {
      const built = Math.max(2, Math.round(floors / 2))
      return (
        base +
        (suelo ? moving([0.2, 6.2], [0.2, 3.4], at([0.2, 6.2], truck('mixer')), 9) : '') +
        `<g class="rise">${box({ ...B, h: built * FLOOR }, CONCRETE)}${windows(built, false)}</g>` +
        skeleton(built, built + 3) +
        scaffold(built + 3) +
        worker([B.x + 0.4, PLANK_Y + 0.2, 2 * FLOOR], [B.x + 3.4, PLANK_Y + 0.2, 2 * FLOOR], 7, 0) +
        worker(
          [B.x + 3.2, PLANK_Y + 0.2, built * FLOOR],
          [B.x + 0.6, PLANK_Y + 0.2, built * FLOOR],
          8,
          2,
          '#22c55e',
        ) +
        worker([1.5, 5.8], [1.5, 2.2], 7, 3) +
        worker([6.2, 5.6], [6.2, 2.6], 6, 1.5, '#22c55e') +
        worker([2.2, 5.8], [5.6, 5.8], 9, 4, '#0ea5e9') +
        crane((built + 3) * FLOOR + 40) +
        (suelo ? fence() : '')
      )
    }
    case 'terminado_sin_recepcion':
      return (
        base +
        tower(floors, GLASS) +
        (suelo
          ? fence() +
            worker([1.6, 6.6], [6.4, 6.6], 12, 0, '#1f2937') +
            sign('SIN RECEPCIÓN', '#6b7280', 7.2, 7.2)
          : '')
      )
    case 'paralizado': {
      const built = Math.max(2, Math.round(floors * 0.4))
      return (
        `<g class="gray">${base}${box({ ...B, h: built * FLOOR }, GREY)}${windows(built, false)}${skeleton(built, built + 2)}${crane((built + 2) * FLOOR + 40, '#c7c7c2', true)}</g>` +
        (suelo ? fence(true) + sign('PARALIZADA', '#e5484d', 7.2, 7.2) : '')
      )
    }
    case 'habitado':
      return (
        base +
        (suelo
          ? moving([0.25, 6.8], [0.25, 0.1], at([0.25, 6.8], car()), 6) +
            tree(1.4, 2.2) +
            tree(7.2, 2.2)
          : '') +
        tower(floors, GLASS, true) +
        person([B.x + 2, B.y + B.d + 0.2], [2.4, 7.4], 7, 0, '#2563eb') +
        person([5.6, 7.4], [B.x + 2.1, B.y + B.d + 0.2], 7, 2.3, '#e5484d') +
        person([B.x + 2.2, B.y + B.d + 0.2], [6.8, 6.6], 7, 4.6, '#30a46c') +
        (suelo ? tree(7, 7) : '')
      )
  }
}

// The frame fits the tallest thing actually drawn (crane or tower), so a half-built building is not lost in sky.
export const stageViewBox = (etapa: Etapa, pisos = 10) => {
  const floors = Math.max(3, Math.min(30, Math.round(pisos)))
  const craneBase = iso(6.8, 1.6)[1]
  const towerBase = iso(B.x, B.y)[1]
  const tall: Record<Etapa, number> = {
    en_blanco: -70,
    en_verde: craneBase - 96 - 14,
    en_construccion: craneBase - ((Math.max(2, Math.round(floors / 2)) + 3) * FLOOR + 40) - 14,
    terminado_sin_recepcion: towerBase - floors * FLOOR - 16,
    paralizado: craneBase - ((Math.max(2, Math.round(floors * 0.4)) + 2) * FLOOR + 40) - 14,
    habitado: towerBase - floors * FLOOR - 16,
  }
  const top = Math.floor(Math.min(-70, tall[etapa]))
  return `-150 ${top} 300 ${140 - top}`
}

// Footprint center of the building, so the map can stand it on the project's point.
export const STAGE_ANCHOR = iso(B.x + B.w / 2, B.y + B.d / 2)

export const MINI: Record<Etapa, readonly [string, string, string, number]> = {
  en_blanco: ['#dbeafe', '#93c5fd', '#60a5fa', 0],
  en_verde: ['#e7d6c3', '#b08968', '#8d6e52', 1],
  en_construccion: ['#fde68a', '#f59e0b', '#d97706', 2.4],
  terminado_sin_recepcion: [...GLASS, 4],
  paralizado: ['#fecaca', '#e5484d', '#b42318', 2],
  habitado: ['#bbf7d0', '#30a46c', '#1f7a4d', 4],
}

export const miniArt = (etapa: Etapa) => {
  const [t, l, r, floors] = MINI[etapa]
  return floors === 0
    ? flat(0, 0, 1, 1, 'none', 0, `stroke="${r}" stroke-width="1.2" stroke-dasharray="3 2"`)
    : box(
        { x: 0, y: 0, w: 1, d: 1, h: floors * 6 },
        [t, l, r],
        'stroke="#0a0a0a" stroke-width="0.6" stroke-linejoin="round"',
      )
}
