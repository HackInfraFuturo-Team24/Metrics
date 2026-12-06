import { z } from 'zod'

const fuente = z
  .string()
  .describe('De dónde sale, ej. «Simulación, 200 agentes», «CASEN 2024, Puente Alto»')
const simulado = z
  .boolean()
  .describe('true si la cifra sale de una simulación y no de datos reales')

const lado = z.object({ titulo: z.string(), puntos: z.array(z.string()).min(1).max(4) })

export const bloque = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('cifras'),
    items: z
      .array(
        z.object({
          valor: z
            .string()
            .describe('La cifra tal como sale de la herramienta, ej. «42%», «$200», «74 de 200»'),
          etiqueta: z.string(),
          detalle: z.string().optional(),
          tono: z.enum(['bueno', 'malo', 'neutro']).optional(),
        }),
      )
      .min(1)
      .max(4),
    fuente,
    simulado,
  }),
  z.object({
    tipo: z.literal('barras'),
    titulo: z.string(),
    unidad: z.enum(['%', 'personas', 'otro']),
    items: z
      .array(z.object({ etiqueta: z.string(), valor: z.number() }))
      .min(2)
      .max(8),
    fuente,
    simulado,
  }),
  z.object({
    tipo: z.literal('citas'),
    items: z
      .array(
        z.object({
          texto: z.string().describe('Copiado literal de las razones que devolvió la herramienta'),
          quien: z
            .string()
            .describe('Perfil corto del agente, ej. «Mujer, 34, arrienda, Al frente»'),
          postura: z.string(),
        }),
      )
      .min(1)
      .max(3),
  }),
  z.object({
    tipo: z.literal('dona'),
    titulo: z.string(),
    unidad: z.enum(['%', 'personas', 'otro']),
    items: z
      .array(z.object({ etiqueta: z.string(), valor: z.number() }))
      .min(2)
      .max(6)
      .describe('Partes de un mismo total, ej. posturas de los agentes'),
    fuente,
    simulado,
  }),
  z.object({
    tipo: z.literal('linea'),
    titulo: z.string(),
    unidad: z.enum(['%', 'personas', 'pesos', 'otro']),
    series: z
      .array(
        z.object({
          nombre: z.string(),
          puntos: z
            .array(z.object({ x: z.string().describe('Año, ronda o etapa'), y: z.number() }))
            .min(2)
            .max(12),
        }),
      )
      .min(1)
      .max(3)
      .describe('Cómo cambia algo en el tiempo o entre rondas'),
    fuente,
    simulado,
  }),
  z.object({
    tipo: z.literal('matriz'),
    titulo: z.string(),
    unidad: z.enum(['%', 'personas', 'otro']),
    filas: z.array(z.string()).min(2).max(6).describe('Ej. anillos o grupos de edad'),
    columnas: z.array(z.string()).min(2).max(6).describe('Ej. posturas'),
    valores: z
      .array(z.array(z.number()))
      .describe('Una fila por cada fila, con un valor por columna, en el mismo orden'),
    fuente,
    simulado,
  }),
  z.object({ tipo: z.literal('comparacion'), izquierda: lado, derecha: lado }),
  z.object({
    tipo: z.literal('pasos'),
    titulo: z.string(),
    items: z
      .array(z.object({ titulo: z.string(), detalle: z.string() }))
      .min(2)
      .max(5),
  }),
])

export type Bloque = z.infer<typeof bloque>

const SPANISH_NUMBER = /\d{1,3}(?:\.\d{3})+(?!\d)(?:,\d+)?|\d+\.\d+|\d+(?:,\d+)?/g

export const numbersIn = (text: string) =>
  (text.match(SPANISH_NUMBER) ?? []).map((raw) =>
    /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)
      ? Number(raw.replaceAll('.', '').replace(',', '.'))
      : Number(raw.replace(',', '.')),
  )

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export type Evidence = { numbers: number[]; text: string }

type Message = { role: string; content: unknown }

// Only what the person asked and what the tools returned count: the model's own earlier text does not.
export function evidenceOf(messages: Message[]): Evidence {
  const numbers: number[] = []
  const strings: string[] = []
  const walk = (value: unknown) => {
    if (typeof value === 'number') numbers.push(value)
    else if (typeof value === 'string') {
      strings.push(value)
      numbers.push(...numbersIn(value))
    } else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') Object.values(value).forEach(walk)
  }
  for (const m of messages) if (m.role === 'user' || m.role === 'tool') walk(m.content)
  return { numbers, text: fold(strings.join('\n')) }
}

const seen = (n: number, evidence: Evidence) =>
  evidence.numbers.some(
    (v) =>
      Math.abs(v - n) <= Math.max(0.05, Math.abs(n) * 0.005) ||
      (Math.abs(v) <= 1 && Math.abs(v * 100 - n) <= 0.6),
  )

// Prose like «los 3 anillos» carries small counts that no tool states; a figure the reader is meant to trust does not get that pass.
export const proseOk = (text: string, evidence: Evidence) =>
  numbersIn(text).every((n) => (Number.isInteger(n) && n <= 10) || seen(n, evidence))

const figureOk = (value: string | number, evidence: Evidence) => {
  const numbers = typeof value === 'number' ? [value] : numbersIn(value)
  return numbers.length > 0 && numbers.every((n) => seen(n, evidence))
}

const quoted = (text: string, evidence: Evidence) => {
  const q = fold(text)
  return q.length >= 12 && evidence.text.includes(q)
}

export function groundBlocks(bloques: Bloque[], evidence: Evidence) {
  const descartadas: string[] = []
  const keep = <T>(items: T[], ok: (item: T) => boolean, label: (item: T) => string) =>
    items.filter((item) => {
      if (ok(item)) return true
      descartadas.push(label(item))
      return false
    })
  const kept = bloques.flatMap((b): Bloque[] => {
    switch (b.tipo) {
      case 'cifras': {
        const items = keep(
          b.items,
          (i) =>
            figureOk(i.valor, evidence) && proseOk(`${i.etiqueta} ${i.detalle ?? ''}`, evidence),
          (i) => `«${i.valor}» (${i.etiqueta})`,
        )
        return items.length ? [{ ...b, items }] : []
      }
      case 'barras': {
        const items = keep(
          b.items,
          (i) => figureOk(i.valor, evidence) && proseOk(i.etiqueta, evidence),
          (i) => `${i.etiqueta}: ${i.valor}`,
        )
        return items.length >= 2 ? [{ ...b, items }] : []
      }
      case 'dona': {
        const items = keep(
          b.items,
          (i) => figureOk(i.valor, evidence) && proseOk(i.etiqueta, evidence),
          (i) => `${i.etiqueta}: ${i.valor}`,
        )
        return items.length >= 2 ? [{ ...b, items }] : []
      }
      case 'linea': {
        const series = b.series
          .map((serie) => ({
            ...serie,
            puntos: keep(
              serie.puntos,
              (p) => figureOk(p.y, evidence) && proseOk(p.x, evidence),
              (p) => `${serie.nombre} ${p.x}: ${p.y}`,
            ),
          }))
          .filter((serie) => serie.puntos.length >= 2)
        return series.length ? [{ ...b, series }] : []
      }
      case 'matriz': {
        // A table with a hole misleads, so one unseen cell drops the whole matrix.
        const shaped =
          b.valores.length === b.filas.length &&
          b.valores.every((row) => row.length === b.columnas.length)
        const ok =
          shaped &&
          b.valores.flat().every((v) => v === 0 || figureOk(v, evidence)) &&
          [...b.filas, ...b.columnas].every((l) => proseOk(l, evidence))
        if (!ok) descartadas.push(`matriz «${b.titulo}»`)
        return ok ? [b] : []
      }
      case 'citas': {
        const items = keep(
          b.items,
          (i) => quoted(i.texto, evidence) && proseOk(i.quien, evidence),
          (i) => `cita «${i.texto.slice(0, 60)}»`,
        )
        return items.length ? [{ ...b, items }] : []
      }
      case 'comparacion': {
        const side = (s: { titulo: string; puntos: string[] }) => ({
          ...s,
          puntos: keep(
            s.puntos,
            (p) => proseOk(p, evidence),
            (p) => `«${p.slice(0, 60)}»`,
          ),
        })
        const izquierda = side(b.izquierda)
        const derecha = side(b.derecha)
        return izquierda.puntos.length && derecha.puntos.length
          ? [{ ...b, izquierda, derecha }]
          : []
      }
      case 'pasos': {
        const items = keep(
          b.items,
          (i) => proseOk(`${i.titulo} ${i.detalle}`, evidence),
          (i) => `paso «${i.titulo}»`,
        )
        return items.length ? [{ ...b, items }] : []
      }
    }
  })
  return { bloques: kept, descartadas }
}
