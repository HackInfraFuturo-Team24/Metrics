import { z } from 'zod'

export const GRID = 10

export const PIECES = [
  'pasto',
  'camino',
  'arbol',
  'juegos',
  'toldo',
  'maquinas',
  'pileta',
  'cancha',
  'banca',
  'luminaria',
  'edificio',
  'estacionamiento',
] as const

export type Piece = (typeof PIECES)[number]

const cell = z
  .number()
  .int()
  .min(0)
  .max(GRID - 1)
const span = z.number().int().min(1).max(GRID)

export const elemento = z.object({
  tipo: z.enum(PIECES),
  x: cell,
  y: cell,
  ancho: span.optional().describe('Celdas hacia la derecha; por defecto 1'),
  largo: span.optional().describe('Celdas hacia abajo; por defecto 1'),
  pisos: z.number().int().min(1).max(60).optional().describe('Solo para edificio'),
})

export const escena = z.object({
  nombre: z.string().describe('Nombre corto de la alternativa, ej. «A · Juegos con toldo»'),
  resumen: z
    .string()
    .describe('Una línea con lo que tiene y lo que le falta, en palabras del usuario'),
  elementos: z.array(elemento).min(1).max(60),
})

export type Elemento = z.infer<typeof elemento>
export type Escena = z.infer<typeof escena>

// Pieces are clipped to the plot so a stray coordinate never draws outside the drawing.
export function placed(e: Elemento) {
  const w = Math.min(e.ancho ?? 1, GRID - e.x)
  const d = Math.min(e.largo ?? 1, GRID - e.y)
  return { ...e, w, d }
}

// Painter's order for an isometric view: lawn, then paths, then courts and water, then solids from the back corner forward.
const LAYER: Partial<Record<Piece, number>> = {
  pasto: 0,
  camino: 1,
  estacionamiento: 1,
  cancha: 2,
  pileta: 2,
}
type Ordered = { e: ReturnType<typeof placed>; i: number }

const depth = ({ e, i }: Ordered) =>
  (LAYER[e.tipo] ?? 3) * 1000 + (e.x + e.w + e.y + e.d) * 10 + (i % 10) / 10

export function drawOrder(elementos: Elemento[]) {
  return elementos
    .map((e, i) => ({ e: placed(e), i }))
    .reduce<Ordered[]>((sorted, item) => {
      const at = sorted.findIndex((s) => depth(s) > depth(item))
      return at < 0 ? [...sorted, item] : [...sorted.slice(0, at), item, ...sorted.slice(at)]
    }, [])
    .map((x) => x.e)
}
