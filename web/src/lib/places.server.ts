import { tool } from 'ai'
import { env } from 'cloudflare:workers'
import type postgres from 'postgres'
import { z } from 'zod'
import { listTables, SCHEMAS } from './catalog.server'
import { readOnly } from './db.server'

const NAME_COLUMNS = ['nombre', 'name', 'titulo', 'title']
const NAME_KEYS = ['name', 'nombre', 'titulo', 'title']
const DETAIL_COLUMNS = ['tipo', 'tipologia', 'categoria', 'modo', 'dependencia', 'kind']
const DETAIL_KEYS = ['kind', 'tipo', 'categoria', 'category', 'amenity']
const ADDRESS_KEYS = ['direccion', 'address', 'addr:street']
const PER_TABLE = 5
const MAX_TEXT_BYTES = 10_000_000
const MAX_GZIP_BYTES = 3_000_000
const FILES_TABLE = { schema: 'santiago', name: 'fuentes' }

const ACCENTS = 'áéíóúüñ'
const PLAIN = 'aeiouun'
const fold = (text: string) =>
  text.toLowerCase().replace(/[áéíóúüñ]/g, (c) => PLAIN[ACCENTS.indexOf(c)])

const clip = (value: unknown, max = 140) => {
  if (value === null || value === undefined || value === '') return null
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

type Column = { schema: string; name: string; column: string; type: string; udt: string }

type Searchable = {
  schema: string
  name: string
  geom: string
  nameColumn: string | null
  jsonColumn: string | null
  comuna: string | null
  detail: string | null
  address: string | null
  layer: string | null
  url: string | null
  description: string | null
}

async function searchableTables(sql: postgres.TransactionSql): Promise<Searchable[]> {
  const catalog = await listTables()
  const columns = await sql<Column[]>`
    select table_schema as schema, table_name as name, column_name as column,
           data_type as type, udt_name as udt
    from information_schema.columns
    where table_schema in ${sql(SCHEMAS)}`
  const byTable = new Map<string, Column[]>()
  for (const column of columns) {
    const key = `${column.schema}.${column.name}`
    byTable.set(key, [...(byTable.get(key) ?? []), column])
  }
  const tables: Searchable[] = []
  for (const table of catalog) {
    const cols = byTable.get(`${table.schema}.${table.name}`) ?? []
    const find = (test: (c: Column) => boolean) => cols.find(test)?.column ?? null
    const geom = find((c) => c.udt === 'geometry')
    const nameColumn = find(
      (c) => NAME_COLUMNS.includes(c.column) && ['text', 'character varying'].includes(c.type),
    )
    const jsonColumn = nameColumn ? null : find((c) => c.type === 'jsonb')
    if (!geom || (!nameColumn && !jsonColumn)) continue
    tables.push({
      schema: table.schema,
      name: table.name,
      geom,
      nameColumn,
      jsonColumn,
      comuna: find((c) => c.column === 'comuna' || c.column === 'comunas'),
      detail: find((c) => DETAIL_COLUMNS.includes(c.column)),
      address: find((c) => c.column === 'direccion'),
      layer: find((c) => c.column === 'archivo'),
      url: find((c) => c.column === 'fuente_url'),
      description: table.description,
    })
  }
  return tables
}

function placeQuery(
  sql: postgres.TransactionSql,
  t: Searchable,
  words: string[],
  comunaFilter: string | null,
) {
  const json = t.jsonColumn ? sql`t.${sql(t.jsonColumn)}` : null
  const fromJson = (keys: string[]) =>
    json
      ? sql`coalesce(${keys.map((k) => sql`${json}->>${k}`).reduce((a, b) => sql`${a}, ${b}`)})`
      : sql`null::text`
  const column = (name: string | null, keys: string[]) =>
    name ? sql`t.${sql(name)}::text` : fromJson(keys)
  const name = column(t.nameColumn, NAME_KEYS)
  const detail = column(t.detail, DETAIL_KEYS)
  const address = column(t.address, ADDRESS_KEYS)
  const comuna = column(t.comuna, ['comuna', 'cut'])
  const layer = t.layer ? sql`t.${sql(t.layer)}::text` : sql`${t.name}::text`
  const url = t.url ? sql`t.${sql(t.url)}::text` : sql`null::text`
  const folded = sql`translate(lower(concat_ws(' ', ${name}, ${detail}, ${address})), ${ACCENTS}, ${PLAIN})`
  const score = words
    .map((word) => sql`(${folded} like ${`%${word}%`})::int`)
    .reduce((a, b) => sql`${a} + ${b}`)
  const inComuna = comunaFilter
    ? sql`and translate(lower(${comuna}), ${ACCENTS}, ${PLAIN}) like ${`%${comunaFilter}%`}`
    : sql``
  const point = sql`extensions.st_pointonsurface(t.${sql(t.geom)})`
  return sql`(
    select ${layer} as capa, ${name} as nombre, ${detail} as detalle, ${address} as direccion,
           ${comuna} as comuna, ${url} as fuente_url, ${`${t.schema}.${t.name}`}::text as tabla,
           round(extensions.st_y(${point})::numeric, 6)::float8 as lat,
           round(extensions.st_x(${point})::numeric, 6)::float8 as lon,
           ${score} as coincidencias
    from ${sql(t.schema)}.${sql(t.name)} t
    where t.${sql(t.geom)} is not null and ${name} is not null and ${score} > 0 ${inComuna}
    order by ${score} desc, length(${name})
    limit ${PER_TABLE})`
}

function parseCsv(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) rows.push([...row, field])
  return rows
}

function records(data: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(data)) {
    return data.map((item) =>
      item && typeof item === 'object' ? (item as Record<string, unknown>) : { valor: item },
    )
  }
  if (!data || typeof data !== 'object') return null
  const object = data as Record<string, unknown>
  if (Array.isArray(object.features)) {
    return object.features.map(
      (f) =>
        ((f as { properties?: Record<string, unknown> }).properties ?? {}) as Record<
          string,
          unknown
        >,
    )
  }
  const firstArray = Object.values(object).find(Array.isArray)
  if (firstArray) return records(firstArray)
  return Object.entries(object).map(([clave, valor]) => ({ clave, valor }))
}

const emptyFile = {
  tipo: null as string | null,
  documentacion_url: null as string | null,
  filasTotales: null as number | null,
  coincidencias: null as number | null,
  columnas: [] as string[],
  filas: [] as (string | null)[][],
  texto: null as string | null,
}

export const placeTools = {
  buscarLugar: tool({
    description:
      'Ubica por nombre, tipo o dirección cualquier lugar o entidad con ubicación en la base: centros de salud, colegios, paraderos, proyectos con RCA, edificios y lugares de las capas de santiago (ej. el MUT) y cualquier tabla nueva con geometría. Devuelve coordenadas y fuente. Úsala antes que geocodificar.',
    inputSchema: z.object({
      texto: z
        .string()
        .min(2)
        .describe(
          'Palabras del nombre, tipo o dirección, ej. "cesfam bellavista" o "Mercado Urbano Tobalaba"',
        ),
      comuna: z.string().optional().describe('Comuna para acotar, ej. La Florida'),
    }),
    execute: async ({ texto, comuna }) => {
      const words = fold(texto)
        .split(/\s+/)
        .filter((w) => w.length > 1)
      const comunaFilter = comuna ? fold(comuna) : null
      return readOnly(async (sql) => {
        const tables = await searchableTables(sql)
        if (!words.length || !tables.length) return { texto, comuna: comuna ?? null, lugares: [] }
        const union = tables
          .map((t) => placeQuery(sql, t, words, comunaFilter))
          .reduce((a, b) => sql`${a} union all ${b}`)
        const rows = await sql<
          {
            capa: string
            nombre: string
            detalle: string | null
            direccion: string | null
            comuna: string | null
            fuente_url: string | null
            tabla: string
            lat: number
            lon: number
            coincidencias: number
          }[]
        >`select * from (${union}) r order by coincidencias desc, length(nombre) limit 20`
        const best = rows[0]?.coincidencias ?? 0
        return {
          texto,
          comuna: comuna ?? null,
          lugares: rows
            .filter((r) => r.coincidencias === best)
            .map((r) => ({ ...r, capa: r.capa.split('/').pop() ?? r.capa })),
        }
      })
    },
  }),

  buscarArchivos: tool({
    description:
      'Busca en los archivos fuente guardados en R2 (estudios, validaciones, escenarios, documentación) por palabras de su ruta o tipo. Úsala cuando un lugar o proyecto no aparece en las tablas, o para encontrar datos de respaldo. Después lee uno con leerArchivo.',
    inputSchema: z.object({
      texto: z.string().min(2).describe('Palabras de la ruta, ej. "mut validation" o "metro"'),
    }),
    execute: async ({ texto }) => {
      const words = fold(texto)
        .split(/[\s/_.-]+/)
        .filter((w) => w.length > 1)
      const known = (await listTables()).some(
        (t) => t.schema === FILES_TABLE.schema && t.name === FILES_TABLE.name,
      )
      if (!known || !words.length) return { texto, archivos: [] }
      return readOnly(async (sql) => {
        const haystack = sql`translate(lower(archivo || ' ' || coalesce(tipo, '')), ${ACCENTS}, ${PLAIN})`
        const score = words
          .map((word) => sql`(${haystack} like ${`%${word}%`})::int`)
          .reduce((a, b) => sql`${a} + ${b}`)
        const archivos = await sql<
          {
            archivo: string
            tipo: string | null
            bytes: number
            filas: number | null
            documentacion_url: string | null
          }[]
        >`
          select archivo, tipo, bytes_originales::int as bytes, nullif(filas, 0) as filas, documentacion_url
          from ${sql(FILES_TABLE.schema)}.${sql(FILES_TABLE.name)}
          where ${score} > 0
          order by ${score} desc, archivo
          limit 30`
        return { texto, archivos }
      })
    },
  }),

  leerArchivo: tool({
    description:
      'Lee un archivo fuente de R2 (CSV, JSON, GeoJSON, Markdown o texto) y devuelve sus primeras filas o las que contengan el texto buscado. El archivo debe venir de buscarArchivos.',
    inputSchema: z.object({
      archivo: z.string().describe('Ruta exacta, tal como la devuelve buscarArchivos'),
      buscar: z.string().optional().describe('Muestra solo filas o párrafos que contengan esto'),
      limite: z.number().int().min(1).max(30).default(15),
    }),
    execute: async ({ archivo, buscar, limite }) => {
      const [meta] = await readOnly(
        (sql) => sql<{ tipo: string | null; documentacion_url: string | null; bytes: number }[]>`
          select tipo, documentacion_url, bytes_originales::int as bytes
          from ${sql(FILES_TABLE.schema)}.${sql(FILES_TABLE.name)}
          where archivo = ${archivo}`,
      )
      if (!meta) return { archivo, error: 'El archivo no está en el catálogo.', ...emptyFile }
      const base = {
        archivo,
        ...emptyFile,
        tipo: meta.tipo,
        documentacion_url: meta.documentacion_url,
      }
      const gzip = archivo.endsWith('.gz')
      if (meta.bytes > (gzip ? MAX_GZIP_BYTES : MAX_TEXT_BYTES)) {
        return {
          ...base,
          error: `Pesa ${Math.round(meta.bytes / 1e6)} MB: es muy grande para leerlo en el chat.`,
        }
      }
      const object = await env.ARCHIVOS.get(archivo)
      if (!object) return { ...base, error: 'El archivo no está en R2.' }
      const stream = gzip ? object.body.pipeThrough(new DecompressionStream('gzip')) : object.body
      const extension = archivo.replace(/\.gz$/, '').split('.').pop() ?? ''
      if (!['csv', 'json', 'geojson', 'md', 'txt'].includes(extension)) {
        return { ...base, error: `Formato .${extension}: no se puede leer como texto.` }
      }
      const text = await new Response(stream).text()
      const needle = buscar ? fold(buscar) : null

      if (extension === 'md' || extension === 'txt') {
        const paragraphs = text.split(/\n\s*\n/)
        const picked = needle ? paragraphs.filter((p) => fold(p).includes(needle)) : paragraphs
        return {
          ...base,
          error: null,
          coincidencias: needle ? picked.length : null,
          texto: picked.slice(0, limite).join('\n\n').slice(0, 4000),
        }
      }

      let columnas: string[]
      let all: unknown[][]
      if (extension === 'csv') {
        const [header = [], ...rows] = parseCsv(text).filter((r) => r.some((c) => c !== ''))
        columnas = header
        all = rows
      } else {
        const items = records(JSON.parse(text)) ?? []
        columnas = [...new Set(items.slice(0, 200).flatMap((item) => Object.keys(item)))]
        all = items.map((item) => columnas.map((c) => item[c]))
      }
      const matching = needle ? all.filter((row) => fold(row.join(' ')).includes(needle)) : all
      const shown = columnas.slice(0, 12)
      return {
        ...base,
        error: null,
        filasTotales: all.length,
        coincidencias: needle ? matching.length : null,
        columnas: shown,
        filas: matching.slice(0, limite).map((row) => shown.map((_, i) => clip(row[i]))),
      }
    },
  }),
}
