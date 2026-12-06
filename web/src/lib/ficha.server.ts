import { tool } from 'ai'
import type postgres from 'postgres'
import { z } from 'zod'
import { listTables } from './catalog.server'
import { readOnly } from './db.server'
import type { Etapa, Hito } from './stages'

// Background layers answer "what is around", which entornoDePunto already covers; the ficha lists records.
const BACKGROUND = new Set([
  'censo_manzanas',
  'censo_zonas',
  'censo_comunas',
  'prms_zonas',
  'prms_riesgo',
  'prc_zonas',
  'direcciones',
  'osm_direcciones',
  'direccion_registros',
  'dtpm_paraderos',
  'mineduc_colegios',
  'minsal_establecimientos',
  'energia_subestaciones',
  'dga_acuiferos',
])

const LABELS: Record<string, string> = {
  permisos_edificacion: 'Permisos y recepciones municipales',
  seia_expedientes: 'Expedientes en el SEIA',
  seia_proyectos: 'Proyectos con RCA aprobada',
  sma_unidades_fiscalizables: 'Unidades fiscalizadas por la SMA',
  sma_sancionatorios: 'Procesos sancionatorios SMA',
  sma_sanciones: 'Sanciones SMA',
  sma_fiscalizaciones: 'Fiscalizaciones SMA',
  sma_medidas: 'Medidas SMA',
  causas_judiciales: 'Causas en el Tribunal Ambiental',
  casos_conflicto_urbano: 'Conflictos vecinales documentados',
}

const NAME = ['nombre', 'proyecto_nombre', 'caratula', 'titulo', 'nombre_zona', 'direccion_texto']
const DETAIL = ['tipo_acto', 'estado', 'estado_rca', 'resultado', 'tipo', 'categoria']
const DATE = ['fecha', 'fecha_rca', 'fecha_ingreso', 'fecha_inicio', 'fecha_calificacion', 'anio']
const URL_COLUMNS = ['url', 'url_ficha', 'url_snifa', 'fuente_url']
const TITULAR = ['titular_nombre', 'titular']
const ESTADO = ['estado', 'estado_rca', 'tipo_acto', 'resultado']
const PER_TABLE = 5
const MAX_TITULARES = 3
const NEAR_ZONE_M = 40
const SAME_LOT_M = 40
// One project often lists several street numbers, so a matching street and number must also be this close.
const SAME_ADDRESS_M = 150

export type AddressKey = { calle: string; numero: string }

const wordPattern = (text: string) => `\\m${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\M`
// OGUC 1.4.11: an approved anteproyecto keeps its zoning rules for 180 days, or 1 year above 10,000 m² built.
const ANTEPROYECTO_DAYS = 180
const ANTEPROYECTO_LARGE_DAYS = 365
const LARGE_M2 = 10_000

const clip = (value: unknown, max = 160) => {
  if (value === null || value === undefined || value === '') return null
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

type Sql = postgres.TransactionSql
type Fragment = postgres.PendingQuery<postgres.Row[]>
type Column = { name: string; column: string; udt: string }

type RecordTable = {
  name: string
  label: string
  source: string | null
  geom: string | null
  nameCol: string | null
  fallbackName: string | null
  detail: string | null
  date: string | null
  url: string | null
  titular: string | null
  titularNorm: string | null
  estado: string | null
  address: string | null
}

export type FichaItem = {
  misma_direccion: boolean
  titulo: string | null
  detalle: string | null
  fecha: string | null
  titular: string | null
  distancia_m: number
  url: string | null
}

export type FichaCapa = {
  tabla: string
  etiqueta: string
  fuente: string | null
  total: number
  items: FichaItem[]
}

export type FichaConteo = {
  tabla: string
  etiqueta: string
  total: number
  por_estado: { estado: string; n: number }[]
}

export type FichaTitular = {
  nombre: string
  clave: string
  conteos: FichaConteo[]
  pedido: boolean
}

async function recordTables(sql: Sql): Promise<RecordTable[]> {
  const catalog = (await listTables()).filter((t) => t.schema === 'public' && t.kind === 'tabla')
  const columns = await sql<Column[]>`
    select table_name as name, column_name as column, udt_name as udt
    from information_schema.columns where table_schema = 'public'`
  const byTable = new Map<string, Column[]>()
  for (const c of columns) byTable.set(c.name, [...(byTable.get(c.name) ?? []), c])
  const tables: RecordTable[] = []
  for (const t of catalog) {
    if (BACKGROUND.has(t.name)) continue
    const cols = byTable.get(t.name) ?? []
    const has = (name: string) => cols.some((c) => c.column === name)
    const first = (names: string[]) => names.find(has) ?? null
    const geom = cols.find((c) => c.udt === 'geometry')?.column ?? null
    const titularNorm = has('titular_norm') ? 'titular_norm' : null
    const titular = first(TITULAR)
    if (!geom && !titularNorm && !titular) continue
    tables.push({
      name: t.name,
      label: LABELS[t.name] ?? t.name.replaceAll('_', ' '),
      source: clip(t.description, 200),
      geom,
      nameCol: first(NAME),
      fallbackName: first(['descripcion', 'destino']),
      detail: first(DETAIL),
      date: first(DATE),
      url: first(URL_COLUMNS),
      titular,
      titularNorm,
      estado: first(ESTADO),
      address: first(['direccion_texto', 'direccion']),
    })
  }
  return tables
}

const text = (sql: Sql, column: string | null) =>
  column ? sql`t.${sql(column)}::text` : sql`null::text`

async function nearby(
  sql: Sql,
  t: RecordTable,
  lat: number,
  lon: number,
  radio: number,
  key: AddressKey | null,
): Promise<FichaCapa | null> {
  if (!t.geom) return null
  const point = sql`extensions.st_setsrid(extensions.st_point(${lon}, ${lat}), 4326)::extensions.geography`
  const geog = sql`t.${sql(t.geom)}::extensions.geography`
  const within = sql`t.${sql(t.geom)} is not null and extensions.st_dwithin(${geog}, ${point}, ${radio})`
  const [{ total }] = await sql<{ total: number }[]>`
    select count(*)::int as total from public.${sql(t.name)} t where ${within}`
  if (!total) return null
  const normalizedAddress = t.address
    ? sql`public.normalizar_direccion(t.${sql(t.address)}::text)`
    : null
  const same =
    key && normalizedAddress
      ? sql`(extensions.st_distance(${geog}, ${point}) <= ${SAME_ADDRESS_M}
             and ${normalizedAddress} ~ ${wordPattern(key.calle)}
             and ${normalizedAddress} ~ ${wordPattern(key.numero)})`
      : sql`false`
  const items = await sql<FichaItem[]>`
    select ${same} as misma_direccion, coalesce(${text(sql, t.nameCol)}, ${text(sql, t.fallbackName)}) as titulo, ${text(sql, t.detail)} as detalle,
           ${text(sql, t.date)} as fecha, ${text(sql, t.titular)} as titular,
           round(extensions.st_distance(${geog}, ${point}))::int as distancia_m,
           ${text(sql, t.url)} as url
    from public.${sql(t.name)} t where ${within}
    order by 1 desc, distancia_m limit ${PER_TABLE}`
  return {
    tabla: t.name,
    etiqueta: t.label,
    fuente: t.source,
    total,
    items: items.map((i) => ({
      ...i,
      titulo: clip(i.titulo),
      detalle: clip(i.detalle, 80),
      titular: clip(i.titular, 100),
    })),
  }
}

async function hasFunction(sql: Sql, name: string) {
  const [row] = await sql<{ ok: boolean }[]>`
    select exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname = ${name}) as ok`
  return row.ok
}

// Before migration 018 adds normalizar_nombre, names compare upper-cased and without accents.
const normalized = (sql: Sql, value: Fragment, fn: boolean) =>
  fn
    ? sql`public.normalizar_nombre(${value})`
    : sql`upper(translate(trim(${value}), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'))`

async function titularCounts(
  sql: Sql,
  tables: RecordTable[],
  clave: string,
  fn: boolean,
  contains: boolean,
): Promise<FichaConteo[]> {
  const pattern = `%${clave.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const counts: FichaConteo[] = []
  for (const t of tables) {
    const column = t.titularNorm ?? t.titular
    if (!column) continue
    const value = t.titularNorm
      ? sql`t.${sql(column)}`
      : normalized(sql, sql`t.${sql(column)}::text`, fn)
    const estado = t.estado ? sql`coalesce(t.${sql(t.estado)}::text, 'sin estado')` : sql`'—'`
    const rows = await sql<{ estado: string; n: number }[]>`
      select ${estado} as estado, count(*)::int as n
      from public.${sql(t.name)} t
      where ${value} = ${clave} ${contains ? sql`or ${value} like ${pattern}` : sql``}
      group by 1 order by 2 desc`
    const total = rows.reduce((s, r) => s + r.n, 0)
    if (!total) continue
    counts.push({
      tabla: t.name,
      etiqueta: t.label,
      total,
      por_estado: t.estado ? rows.slice(0, 5) : [],
    })
  }
  return counts
}

async function zoning(sql: Sql, lat: number, lon: number) {
  const names = new Set((await listTables()).map((t) => `${t.schema}.${t.name}`))
  const point = sql`extensions.st_setsrid(extensions.st_point(${lon}, ${lat}), 4326)`
  const inside = async (table: string) => {
    if (!names.has(`public.${table}`)) return null
    const rows = await sql<{ fila: Record<string, unknown> }[]>`
      select to_jsonb(z) - 'geom' - 'geojson' - 'normas_texto' - 'cargado_en' as fila
      from public.${sql(table)} z
      where z.geom is not null and extensions.st_contains(z.geom, ${point}) limit 3`
    // A geocoded address often lands on the street, between zoning polygons.
    if (!rows.length)
      rows.push(
        ...(await sql<{ fila: Record<string, unknown> }[]>`
          select to_jsonb(z) - 'geom' - 'geojson' - 'normas_texto' - 'cargado_en'
                 || jsonb_build_object('a_metros', round(extensions.st_distance(z.geom::extensions.geography, ${point}::extensions.geography))) as fila
          from public.${sql(table)} z
          where z.geom is not null
            and extensions.st_dwithin(z.geom::extensions.geography, ${point}::extensions.geography, ${NEAR_ZONE_M})
          order by z.geom operator(extensions.<->) ${point} limit 1`),
      )
    return rows.map((r) =>
      Object.fromEntries(
        Object.entries(r.fila)
          .filter(([, v]) => v !== null && v !== '')
          .map(([k, v]) => [k, clip(v, 200)]),
      ),
    )
  }
  return {
    prc: await inside('prc_zonas'),
    prms: await inside('prms_zonas'),
    riesgo: await inside('prms_riesgo'),
  }
}

export type TramiteActo = {
  tipo_acto: string
  fecha: string | null
  numero: string | null
  direccion: string | null
  destino: string | null
  pisos: number | null
  superficie_m2: number | null
  unidades: number | null
  titular: string | null
  distancia_m: number
  url: string | null
}

export type Tramite = {
  actos: TramiteActo[]
  anteproyecto: { fecha: string; vence: string; vigente: boolean; dias: number } | null
  permiso: string | null
  recepcion: string | null
  comuna_publica_recepciones: boolean
  fuente: string
}

async function tramite(sql: Sql, lat: number, lon: number): Promise<Tramite | null> {
  const names = new Set((await listTables()).map((t) => `${t.schema}.${t.name}`))
  if (!names.has('public.permisos_edificacion') || !names.has('public.direcciones')) return null
  // A street-centre geocode puts every number of a long avenue on one point, so those rows are left out.
  const point = sql`extensions.st_setsrid(extensions.st_point(${lon}, ${lat}), 4326)::extensions.geography`
  const actos = await sql<(TramiteActo & { comuna: string | null })[]>`
    select p.tipo_acto, p.fecha::text as fecha, p.numero, p.direccion_texto as direccion, p.destino,
           p.pisos, p.superficie_m2::float8 as superficie_m2, p.unidades,
           case when p.tipo_titular = 'persona natural' then null else p.titular_nombre end as titular,
           round(extensions.st_distance(p.geom::extensions.geography, ${point}))::int as distancia_m,
           p.fuente_url as url, p.comuna
    from public.permisos_edificacion p
    left join public.direcciones d on d.id = p.direccion_id
    where p.geom is not null
      and coalesce(d.geocodificador, '') <> 'osm-calle'
      and extensions.st_dwithin(p.geom::extensions.geography, ${point}, ${SAME_LOT_M})
    order by p.fecha desc nulls last limit 12`
  if (!actos.length) return null
  const latest = (tipo: string) => actos.find((a) => a.tipo_acto === tipo && a.fecha)?.fecha ?? null
  const ante = actos.find((a) => a.tipo_acto === 'anteproyecto' && a.fecha)
  let anteproyecto: Tramite['anteproyecto'] = null
  if (ante?.fecha) {
    const dias = (ante.superficie_m2 ?? 0) > LARGE_M2 ? ANTEPROYECTO_LARGE_DAYS : ANTEPROYECTO_DAYS
    const vence = new Date(`${ante.fecha}T00:00:00Z`)
    vence.setUTCDate(vence.getUTCDate() + dias)
    anteproyecto = {
      fecha: ante.fecha,
      vence: vence.toISOString().slice(0, 10),
      vigente: vence.getTime() >= Date.now(),
      dias,
    }
  }
  const comuna = actos[0].comuna
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.permisos_edificacion
    where comuna = ${comuna} and tipo_acto = 'recepción final'`
  return {
    actos: actos.map((a) => ({
      tipo_acto: a.tipo_acto,
      fecha: a.fecha,
      numero: a.numero,
      direccion: clip(a.direccion, 120),
      destino: a.destino,
      pisos: a.pisos,
      superficie_m2: a.superficie_m2,
      unidades: a.unidades,
      titular: a.titular,
      distancia_m: a.distancia_m,
      url: a.url,
    })),
    anteproyecto,
    permiso: latest('permiso de edificación'),
    recepcion: latest('recepción final'),
    comuna_publica_recepciones: n > 0,
    fuente: 'Transparencia activa de la Dirección de Obras municipal',
  }
}

export type FichaEtapa = { etapa: Etapa | null; por_que: string; hitos: Hito[] }

const STAGE_OF: Record<string, Etapa> = {
  anteproyecto: 'en_blanco',
  'permiso de edificación': 'en_construccion',
  'recepción final': 'habitado',
}

// Only dated municipal acts on the same lot decide the stage; «paralizado» needs a source that says works stopped.
function stageOf(municipal: Tramite | null): FichaEtapa {
  const actos = municipal?.actos ?? []
  const hitos: Hito[] = []
  // Acts come newest first; milestones read oldest first.
  for (let i = actos.length - 1; i >= 0; i--) {
    const a = actos[i]
    if (!a.fecha || !STAGE_OF[a.tipo_acto]) continue
    hitos.push({
      fecha: a.fecha,
      etapa: STAGE_OF[a.tipo_acto],
      texto: `${a.tipo_acto[0].toUpperCase()}${a.tipo_acto.slice(1)}${a.numero ? ` N° ${a.numero}` : ''}`,
      fuente: a.url ?? 'permisos_edificacion',
    })
  }
  const last = hitos.at(-1)
  return last
    ? {
        etapa: last.etapa,
        por_que: `${last.texto} del ${last.fecha} en la Dirección de Obras (fuente municipal)`,
        hitos,
      }
    : {
        etapa: null,
        por_que: municipal
          ? 'Hay actos municipales cerca pero sin fecha: la etapa sale de otra fuente'
          : 'Sin anteproyecto, permiso ni recepción en la fuente municipal: la etapa sale de otra fuente',
        hitos: [],
      }
}

// geocodificar_osm and comunas_ref come from migration 018, which only the local database has.
async function addressKey(sql: Sql, direccion: string | undefined): Promise<AddressKey | null> {
  if (!direccion || !(await hasFunction(sql, 'separar_direccion'))) return null
  const [row] = await sql<{ calle: string | null; numero: string | null }[]>`
    select public.clave_calle((s).calle) as calle, (s).numero as numero
    from (select public.separar_direccion(${direccion}) as s) x`
  return row?.calle && row.numero ? { calle: row.calle, numero: row.numero } : null
}

async function locate(sql: Sql, direccion: string | undefined, comuna: string | undefined) {
  if (!direccion || !comuna) return null
  if (!(await hasFunction(sql, 'geocodificar_osm'))) return null
  const [cut] = await sql<{ cut: string }[]>`
    select cut from public.comunas_ref
    where translate(lower(nombre), 'áéíóúüñ', 'aeiouun') = translate(lower(trim(${comuna})), 'áéíóúüñ', 'aeiouun')
    limit 1`
  if (!cut) return null
  const [hit] = await sql<{ lat: number; lon: number; precision: string; metodo: string }[]>`
    select g.lat, g.lon, g.precision, g.geocodificador as metodo
    from public.geocodificar_osm(${direccion}, ${cut.cut}) g limit 1`
  return hit ?? null
}

export const fichaTools = {
  fichaDireccion: tool({
    description:
      'Ficha de una dirección o punto: qué hay registrado ahí y alrededor (permisos y recepciones municipales, expedientes del SEIA con su estado, fiscalización y sanciones de la SMA, causas del Tribunal Ambiental, conflictos documentados), la norma que rige el terreno (plan regulador comunal si está cargado, PRMS y zonas de riesgo) el trámite municipal en esa misma dirección (anteproyecto con su vigencia según OGUC 1.4.11, permiso de edificación y recepción final, donde el municipio lo publica) y, por cada empresa titular que aparece, cuántos registros tiene en toda la base: N proyectos, N procesos de sanción, N causas. Solo cuenta registros públicos con su fuente; no califica a nadie. Úsala cuando pregunten por un terreno, un edificio en construcción, una dirección o una inmobiliaria. Pasa direccion y comuna tal como las dijo el usuario (se ubica con las direcciones de OpenStreetMap cargadas en la base), o lat y lon si ya los tienes; con titular, agrega la ficha de esa empresa aunque no esté cerca.',
    inputSchema: z.object({
      direccion: z.string().optional().describe('Calle y número, ej. «Av. Irarrázaval 5631»'),
      comuna: z.string().optional().describe('Comuna de la dirección, ej. «Ñuñoa»'),
      lat: z.number().min(-34.5).max(-32.5).optional(),
      lon: z.number().min(-71.8).max(-69.7).optional(),
      radio_m: z.number().int().min(25).max(2000).default(250),
      lugar: z.string().optional().describe('Cómo llamó el usuario al lugar, para el título'),
      titular: z.string().optional().describe('Nombre de una empresa titular o inmobiliaria'),
    }),
    execute: async ({
      direccion,
      comuna,
      lat: givenLat,
      lon: givenLon,
      radio_m,
      lugar,
      titular,
    }) => {
      try {
        return await readOnly(async (sql) => {
          const located = await locate(sql, direccion, comuna)
          const lat = located?.lat ?? givenLat
          const lon = located?.lon ?? givenLon
          if (lat === undefined || lon === undefined)
            return {
              error: direccion
                ? `No encontré «${direccion}»${comuna ? ` en ${comuna}` : ''} en las direcciones cargadas. Ubícala con geocodificar y pasa lat y lon.`
                : 'Falta la dirección o las coordenadas.',
            }
          const tables = await recordTables(sql)
          const key = await addressKey(sql, direccion)
          const fn = await hasFunction(sql, 'normalizar_nombre')
          const capas: FichaCapa[] = []
          for (const t of tables) {
            const capa = await nearby(sql, t, lat, lon, radio_m, key)
            if (capa) capas.push(capa)
          }
          const seen = new Map<string, { nombre: string; veces: number; pedido: boolean }>()
          const remember = async (nombre: string | null, pedido = false) => {
            if (!nombre) return
            const [row] = await sql<{ clave: string | null }[]>`
              select ${normalized(sql, sql`${nombre}::text`, fn)} as clave`
            if (!row?.clave) return
            const prev = seen.get(row.clave)
            seen.set(row.clave, {
              nombre: prev?.nombre ?? nombre,
              veces: (prev?.veces ?? 0) + 1,
              pedido: pedido || Boolean(prev?.pedido),
            })
          }
          if (titular) await remember(titular, true)
          for (const capa of capas)
            for (const item of capa.items) await remember(item.titular, item.misma_direccion)
          const ordered = [...seen.entries()]
            // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the TS lib target has no toSorted
            .sort((a, b) => Number(b[1].pedido) - Number(a[1].pedido) || b[1].veces - a[1].veces)
            .slice(0, MAX_TITULARES)
          const titulares: FichaTitular[] = []
          for (const [clave, { nombre, pedido }] of ordered) {
            const conteos = await titularCounts(sql, tables, clave, fn, pedido && clave.length >= 5)
            if (conteos.length || pedido) titulares.push({ nombre, clave, conteos, pedido })
          }
          return {
            error: null,
            lugar: lugar ?? (direccion ? [direccion, comuna].filter(Boolean).join(', ') : null),
            lat,
            lon,
            ubicacion: located
              ? `Dirección ubicada con OpenStreetMap (${located.metodo}, precisión ${located.precision})`
              : 'Coordenadas entregadas al llamar la herramienta',
            radio_m,
            norma: await zoning(sql, lat, lon),
            ...(await tramite(sql, lat, lon).then((t) => ({ tramite: t, etapa: stageOf(t) }))),
            capas,
            en_direccion: capas.flatMap((c) =>
              c.items
                .filter((i) => i.misma_direccion)
                .map((i) => ({ ...i, tabla: c.tabla, etiqueta: c.etiqueta })),
            ),
            titulares,
            tablas_revisadas: tables.map((t) => t.name),
          }
        }, 20)
      } catch (error) {
        return { error: String(error).slice(0, 240) }
      }
    },
  }),
}
