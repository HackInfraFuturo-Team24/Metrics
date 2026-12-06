import type postgres from 'postgres'
import {
  deriveSeed,
  estimateHaikuCostUsd,
  estimateSubqCostUsd,
  mulberry32,
  type SimEvent,
  type SimEventKind,
  type SimTelemetry,
} from './agentic'
import { type AgentModel, agentLabel, choiceFor } from './agents.server'
import {
  type Answer,
  type Calibration,
  calibrate,
  matchValues,
  type Mode,
  suggestValores,
  type Target as CrossTarget,
  tier,
  type Valor,
} from './crossing.server'
import { readOnly } from './db.server'
import type { Etapa } from './stages'
import { webConcerns } from './web.server'
import { consistent, side } from './grounding'
import { explain, type Fact, type Reasoning } from './reasons.server'

export const NO_MOTIVE = 'Sin respaldo'

export const STANCES = [
  'Apoya mucho',
  'Apoya',
  'Le da lo mismo',
  'Rechaza',
  'Rechaza mucho',
] as const

type GroupId = 'frente' | 'barrio' | 'comuna' | 'contraste'

export type Rasgos = {
  edad: number | null
  sexo: string | null
  vivienda: 'casa' | 'depto' | null
  tenencia: 'propia' | 'arrienda' | null
  transporte: Mode | null
}

type Agent = {
  id: number
  grupo: GroupId
  perfil: string
  opiniones: string
  ubicacion: string
  corto: string
  demo: CrossTarget
  rasgos: Rasgos
  x: number | null
  y: number | null
  valores: Answer[]
  razonamiento: Reasoning | null
  respaldo: Answer[]
  vecinos: number[]
  historia: string[]
}

function barabasiAlbert(n: number, m: number, rng: () => number) {
  const links: number[][] = Array.from({ length: n }, () => [])
  const ends: number[] = []
  const link = (a: number, b: number) => {
    links[a].push(b)
    links[b].push(a)
    ends.push(a, b)
  }
  for (let a = 0; a <= Math.min(m, n - 1); a++) for (let b = 0; b < a; b++) link(a, b)
  for (let node = m + 1; node < n; node++) {
    const targets = new Set<number>()
    while (targets.size < m) targets.add(ends[Math.floor(rng() * ends.length)])
    for (const target of targets) link(node, target)
  }
  return links
}

// Taking SubQ's top choice collapses every agent onto the mode, so each agent draws from its probabilities.
// The agent keeps one quantile for every round: a new stance then means its probabilities moved, not a fresh roll.
function draw(probabilities: Record<string, number>, quantile: number, options: readonly string[]) {
  let roll = quantile
  for (const stance of options) {
    roll -= probabilities[stance] ?? 0
    if (roll <= 0) return stance
  }
  return options.reduce((best, o) =>
    (probabilities[o] ?? 0) > (probabilities[best] ?? 0) ? o : best,
  )
}

function sample<T>(items: T[], k: number, rng: () => number): T[] {
  const pool = [...items]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, k)
}

const ACCENTED = 'áéíóúüñÁÉÍÓÚÜÑ'
const PLAIN = 'aeiouunAEIOUUN'

const norm = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

async function casenComunas() {
  return readOnly(async (sql) => {
    const rows = await sql<{ comuna: string }[]>`
      select distinct comuna from public.casen_personas where comuna is not null order by comuna`
    return rows.map((r) => r.comuna)
  })
}

type CasenRow = {
  i: number
  sexo: string | null
  edad: number | null
  nivel_educacional: string | null
  actividad: string | null
  decil_autonomo: number | null
  pobreza: string | null
  area: string | null
  numper: string | null
  tipohogar: string | null
  oficio: string | null
  opiniones: Record<string, string> | null
}

const householdColumns = (sql: postgres.TransactionSql) => sql`
  e.respuestas ->> 'numper' as numper,
  (select v.etiquetas ->> (e.respuestas ->> 'tipohogar') from public.casen_variables v
    where v.variable = 'tipohogar' and v.anio = e.anio) as tipohogar,
  (select v.etiquetas ->> (e.respuestas ->> 'oficio1_08') from public.casen_variables v
    where v.variable = 'oficio1_08' and v.anio = e.anio) as oficio`

async function panel(comuna: string, size: number) {
  return readOnly(
    (sql) => sql<CasenRow[]>`
      with elegidos as (
        select p.* from public.casen_personas p
        where p.comuna = ${comuna} and p.ponderador > 0
        order by -ln(random()) / p.ponderador
        limit ${size}
      )
      select 0 as i, e.sexo, e.edad, e.nivel_educacional, e.actividad, e.decil_autonomo, e.pobreza, e.area,
             ${householdColumns(sql)},
             (select jsonb_object_agg(left(v.pregunta, 80), coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
              from jsonb_each(e.respuestas) r
              join public.casen_variables v on v.variable = r.key and v.anio = e.anio) as opiniones
      from elegidos e`,
  )
}

type Target = {
  i: number
  comuna: string
  emin: number
  emax: number
  nivel: string | null
  k: number
}

async function matchCasen(targets: Target[]) {
  return readOnly(
    (sql) => sql<CasenRow[]>`
      select t.i, e.sexo, e.edad, e.nivel_educacional, e.actividad, e.decil_autonomo, e.pobreza, e.area,
             ${householdColumns(sql)},
             (select jsonb_object_agg(left(v.pregunta, 80), coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
              from jsonb_each(e.respuestas) r
              join public.casen_variables v on v.variable = r.key and v.anio = e.anio) as opiniones
      from jsonb_to_recordset(${sql.json(targets)})
           as t(i int, comuna text, emin int, emax int, nivel text, k int)
      cross join lateral (
        select p.* from public.casen_personas p
        where p.comuna = t.comuna and p.edad between t.emin and t.emax and p.ponderador > 0
          and (t.nivel is null or t.nivel = case
                 when p.nivel_educacional like 'Superior%' then 'superior'
                 when p.nivel_educacional like 'Media%' then 'media'
                 else 'basica' end)
        order by -ln(random()) / p.ponderador
        limit t.k
      ) e`,
    20,
  )
}

type Block = {
  comuna: string
  d: number
  x: number
  y: number
  n_per: number
  adultos: number
  edad: [number, number, number, number]
  nivel: [number, number, number]
  vivienda: [number, number]
  tenencia: [number, number, number]
  transporte: [number, number, number, number]
  escolaridad: number
  n_hog: number
}

const n = (v: string | number | null | undefined) => Number(v ?? 0) || 0

async function blocks(lat: number, lon: number, contraste: string | null) {
  const rows = await readOnly(
    (sql) => sql<Record<string, string | number | null>[]>`
      with p as (
        select extensions.st_setsrid(extensions.st_makepoint(${lon}, ${lat}), 4326)::extensions.geography as g
      ),
      aqui as (
        select m.comuna from public.censo_manzanas m, p
        order by m.geom operator(extensions.<->) p.g::extensions.geometry limit 1
      )
      select m.comuna, m.lat::float8 as lat, m.lon::float8 as lon,
             round(extensions.st_distance(m.geom::extensions.geography, p.g))::int as d,
             (m.comuna = (select comuna from aqui)) as aqui,
             m.n_per::int, m.n_hog::int, coalesce(m.prom_escolaridad18, 0)::float8 as escolaridad,
             m.n_edad_0_5::int as e0, m.n_edad_6_13::int as e1, m.n_edad_14_17::int as e2,
             m.n_edad_18_24::int as a1, m.n_edad_25_44::int as a2, m.n_edad_45_59::int as a3, m.n_edad_60_mas::int as a4,
             (coalesce(m.n_cine_nunca_curso_primera_infancia, 0) + coalesce(m.n_cine_primaria, 0) + coalesce(m.n_cine_especial_diferencial, 0))::int as basica,
             m.n_cine_secundaria::int as media, m.n_cine_terciaria_maestria_doctorado::int as superior,
             m.n_tipo_viv_casa::int as casa, m.n_tipo_viv_depto::int as depto,
             (coalesce(m.n_tenencia_propia_pagada, 0) + coalesce(m.n_tenencia_propia_pagandose, 0))::int as propia,
             (coalesce(m.n_tenencia_arrendada_contrato, 0) + coalesce(m.n_tenencia_arrendada_sin_contrato, 0))::int as arrienda,
             m.n_transporte_auto::int as auto, m.n_transporte_publico::int as publico,
             m.n_transporte_camina::int as camina, m.n_transporte_bicicleta::int as bici
      from public.censo_manzanas m, p
      where m.n_per > 0
        and ((extensions.st_dwithin(m.geom, p.g::extensions.geometry, 0.012)
              and extensions.st_dwithin(m.geom::extensions.geography, p.g, 1000))
             or m.comuna = (select comuna from aqui)
             or (${contraste}::text is not null
                 and lower(translate(m.comuna, ${ACCENTED}, ${PLAIN})) = lower(translate(${contraste ?? ''}, ${ACCENTED}, ${PLAIN}))))`,
    20,
  )
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  return rows.map((r) => {
    const hog = n(r.n_hog)
    const block: Block & { aqui: boolean } = {
      comuna: String(r.comuna),
      aqui: Boolean(r.aqui),
      d: n(r.d),
      x: (n(r.lon) - lon) * kx,
      y: (n(r.lat) - lat) * 110_540,
      n_per: n(r.n_per),
      adultos: Math.max(n(r.n_per) - n(r.e0) - n(r.e1) - n(r.e2), 0),
      edad: [n(r.a1), n(r.a2), n(r.a3), n(r.a4)],
      nivel: [n(r.basica), n(r.media), n(r.superior)],
      vivienda: [n(r.casa), n(r.depto)],
      tenencia: [n(r.propia), n(r.arrienda), Math.max(hog - n(r.propia) - n(r.arrienda), 0)],
      transporte: [n(r.auto), n(r.publico), n(r.camina), n(r.bici)],
      escolaridad: n(r.escolaridad),
      n_hog: hog,
    }
    return block
  })
}

function pick(weights: number[]) {
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) return -1
  let roll = Math.random() * total
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]
    if (roll <= 0) return i
  }
  return weights.length - 1
}

const AGE_BANDS = [
  [18, 24],
  [25, 44],
  [45, 59],
  [60, 110],
] as const
const LEVELS = ['basica', 'media', 'superior'] as const
const TRANSPORT = ['en auto', 'en transporte público', 'a pie', 'en bicicleta'] as const
const MODES: Mode[] = ['auto', 'publico', 'pie', 'bici']

async function metroStations(lat: number, lon: number) {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180)
  const rows = await readOnly(
    (sql) => sql<{ nombre: string; lat: number; lon: number }[]>`
      select nombre, lat, lon from public.dtpm_paraderos
      where tipo = 'estacion' and modo = 'metro/tren'`,
  )
  return rows.map((r) => ({ nombre: r.nombre, x: (r.lon - lon) * kx, y: (r.lat - lat) * 110_540 }))
}

const share = (part: number, whole: number) => (whole ? part / whole : null)

function summarize(group: Block[]) {
  const sum = (f: (b: Block) => number) => group.reduce((a, b) => a + f(b), 0)
  const people = sum((b) => b.n_per)
  return {
    personas: people,
    manzanas: group.length,
    depto: share(
      sum((b) => b.vivienda[1]),
      sum((b) => b.vivienda[0] + b.vivienda[1]),
    ),
    arrienda: share(
      sum((b) => b.tenencia[1]),
      sum((b) => b.n_hog),
    ),
    auto: share(
      sum((b) => b.transporte[0]),
      sum((b) => b.transporte.reduce((a, c) => a + c, 0)),
    ),
    escolaridad: people ? sum((b) => b.escolaridad * b.n_per) / people : null,
  }
}

const distance = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`

// CASEN labels (decil, «pobreza no extrema», «urbano») become plain facts, so agents don't speak in survey categories.
const work = (actividad: string | null) =>
  !actividad
    ? null
    : /desocup/i.test(actividad)
      ? 'está buscando trabajo'
      : /ocup/i.test(actividad)
        ? 'trabaja'
        : /inactiv/i.test(actividad)
          ? 'no trabaja ni busca trabajo'
          : null

const income = (decil: number | null, pobreza: string | null) =>
  pobreza && /^pobreza/i.test(pobreza)
    ? 'en su hogar la plata no alcanza para lo básico'
    : !decil
      ? null
      : decil <= 3
        ? 'su hogar tiene ingresos bajos'
        : decil <= 7
          ? 'su hogar tiene ingresos medios'
          : 'su hogar tiene ingresos altos'

// Who the person lives with and what they do for a living, in plain words, so a reason can be about their home and
// their routine and still come from a real CASEN answer. An unknown label yields no fact rather than a guess.
const HOUSEHOLDS: [RegExp, string][] = [
  [/unipersonal/i, 'vive solo/a'],
  [/biparental con hijo/i, 'vive con su pareja y sus hijos'],
  [/biparental sin hijo/i, 'vive con su pareja, sin hijos'],
  [/monoparental/i, 'vive con un hijo o un padre, sin pareja en la casa'],
  [/extens/i, 'vive con familia de varias generaciones o parientes'],
  [/compuest/i, 'vive con familia y con personas que no son parientes'],
  [/sin n[uú]cleo/i, 'comparte casa con parientes o conocidos, sin pareja ni hijos'],
]

const TRADES: [RegExp, string][] = [
  [/fuerzas armadas/i, 'es de las Fuerzas Armadas'],
  [/directo|gerente/i, 'trabaja como jefe/a o gerente'],
  [/t[eé]cnico/i, 'trabaja como técnico/a'],
  [/profesional/i, 'trabaja como profesional'],
  [/administrativ/i, 'trabaja en tareas de oficina'],
  [/servicios|vendedor|comercio/i, 'trabaja atendiendo público o vendiendo'],
  [/agr[ií]col|agropecuari|forestal|pesquer/i, 'trabaja en el campo'],
  [/oficiales|operarios|artesanos/i, 'trabaja en un oficio, como construcción o mecánica'],
  [/operadores|m[aá]quinas|conductor/i, 'maneja máquinas o vehículos'],
  [/elementales/i, 'hace trabajos manuales, de aseo o de carga'],
]

const labelFor = (table: [RegExp, string][], label: string | null) =>
  label ? (table.find(([re]) => re.test(label))?.[1] ?? null) : null

function household(row: CasenRow) {
  const people = Number(row.numper)
  return [
    labelFor(HOUSEHOLDS, row.tipohogar),
    people > 1 ? `en su casa viven ${people} personas` : null,
  ]
}

function describeRow(row: CasenRow) {
  const working = work(row.actividad) === 'trabaja'
  const datos = [
    row.sexo,
    row.edad ? `${row.edad} años` : null,
    row.nivel_educacional ? `estudios: ${row.nivel_educacional.toLowerCase()}` : null,
    (working && labelFor(TRADES, row.oficio)) || work(row.actividad),
    ...household(row),
    income(row.decil_autonomo, row.pobreza),
  ].filter(Boolean)
  const opiniones = Object.entries(row.opiniones ?? {})
    .slice(0, 10)
    .map(([pregunta, respuesta]) => `${pregunta} → ${respuesta}`)
  return {
    perfil: `${datos.join(', ')}.`,
    opiniones: opiniones.length ? ` Respondió en la CASEN: ${opiniones.join('; ')}.` : '',
    corto: [row.sexo, row.edad ? `${row.edad} años` : null].filter(Boolean).join(', '),
  }
}

const SHARES: Record<GroupId, number> = { frente: 0.35, barrio: 0.3, comuna: 0.2, contraste: 0.15 }

async function spatialPanel(
  lat: number,
  lon: number,
  contraste: string | null,
  size: number,
  comunas: string[],
) {
  const [all, stations] = await Promise.all([blocks(lat, lon, contraste), metroStations(lat, lon)])
  const here = all.find((b) => b.aqui)
  if (!here) return { error: 'No hay manzanas del censo cerca de ese punto.' as const }
  const casenName = (censo: string) => comunas.find((c) => norm(c) === norm(censo)) ?? null
  const comuna = casenName(here.comuna) ?? here.comuna
  const contrastName = contraste ? casenName(contraste) : null
  const sets: Record<GroupId, Block[]> = {
    frente: all.filter((b) => b.d < 300),
    barrio: all.filter((b) => b.d >= 300 && b.d < 1000),
    comuna: all.filter((b) => b.d >= 1000 && b.aqui),
    contraste: contrastName
      ? all.filter((b) => norm(b.comuna) === norm(contrastName) && !b.aqui)
      : [],
  }
  const ids = (Object.keys(sets) as GroupId[]).filter((g) => sets[g].some((b) => b.adultos > 0))
  const shareTotal = ids.reduce((a, g) => a + SHARES[g], 0)
  const names: Record<GroupId, string> = {
    frente: 'Al frente · 0–300 m',
    barrio: 'El barrio · 300 m–1 km',
    comuna: `Resto de ${comuna}`,
    contraste: contrastName ?? '',
  }

  type Draft = {
    grupo: GroupId
    block: Block
    comuna: string
    band: number
    level: number
    vivienda: number
    tenencia: number
    transporte: number
  }
  const drafts: Draft[] = []
  for (const g of ids) {
    const set = sets[g]
    const k = Math.max(3, Math.round((size * SHARES[g]) / shareTotal))
    const weights = set.map((b) => b.adultos)
    for (let j = 0; j < k; j++) {
      const block = set[pick(weights)]
      const drawn = pick(block.edad)
      const band = drawn < 0 ? 1 : drawn
      drafts.push({
        grupo: g,
        block,
        comuna: casenName(block.comuna) ?? comuna,
        band,
        level: pick(block.nivel),
        vivienda: pick(block.vivienda),
        tenencia: pick(block.tenencia),
        transporte: pick(block.transporte),
      })
    }
  }

  const key = (d: Draft, withLevel: boolean) =>
    `${d.comuna}|${d.band}|${withLevel && d.level >= 0 ? LEVELS[d.level] : ''}`
  const fill = async (pending: Draft[], withLevel: boolean) => {
    const groups = new Map<string, Draft[]>()
    for (const d of pending)
      groups.set(key(d, withLevel), [...(groups.get(key(d, withLevel)) ?? []), d])
    const targets: Target[] = [...groups.values()].map((list, i) => ({
      i,
      comuna: list[0].comuna,
      emin: AGE_BANDS[list[0].band][0],
      emax: AGE_BANDS[list[0].band][1],
      nivel: withLevel && list[0].level >= 0 ? LEVELS[list[0].level] : null,
      k: list.length,
    }))
    const rows = targets.length ? await matchCasen(targets) : []
    const lists = [...groups.values()]
    const matched: [Draft, CasenRow][] = []
    const left: Draft[] = []
    lists.forEach((list, i) => {
      const found = rows.filter((r) => r.i === i)
      list.forEach((d, j) => (found[j] ? matched.push([d, found[j]]) : left.push(d)))
    })
    return { matched, left }
  }
  const first = await fill(drafts, true)
  const second = await fill(first.left, false)
  const pairs = [...first.matched, ...second.matched]

  const people = pairs.map(([d, row]) => {
    const described = describeRow(row)
    const depto = d.vivienda === 1
    const tenure =
      d.tenencia === 0
        ? depto
          ? ' propio'
          : ' propia'
        : d.tenencia === 1
          ? depto
            ? ' arrendado'
            : ' arrendada'
          : ''
    const home = d.vivienda < 0 ? '' : `Vive en ${depto ? 'un departamento' : 'una casa'}${tenure}`
    const where =
      d.grupo === 'contraste'
        ? `Vive en ${d.comuna}, a ${distance(d.block.d)} del proyecto; no es su barrio.`
        : `${home ? `${home} ` : 'Vive '}a ${distance(d.block.d)} del proyecto, en ${d.comuna}.`
    const moves =
      d.transporte >= 0
        ? ` Para ir al trabajo o estudio se mueve sobre todo ${TRANSPORT[d.transporte]}.`
        : ''
    const station = stations
      .map((st) => ({ ...st, d: Math.hypot(st.x - d.block.x, st.y - d.block.y) }))
      .reduce<{ nombre: string; d: number } | null>((a, b) => (!a || b.d < a.d ? b : a), null)
    const metro = station
      ? station.d < 2500
        ? ` La estación de Metro más cercana a su casa es ${station.nombre}, a ${distance(station.d)}.`
        : ' No tiene una estación de Metro a menos de 2,5 km.'
      : ''
    const rasgos: Rasgos = {
      edad: row.edad,
      sexo: row.sexo,
      vivienda: d.vivienda < 0 ? null : depto ? 'depto' : 'casa',
      tenencia: d.tenencia === 0 ? 'propia' : d.tenencia === 1 ? 'arrienda' : null,
      transporte: d.transporte >= 0 ? MODES[d.transporte] : null,
    }
    return {
      grupo: d.grupo,
      ...described,
      rasgos,
      demo: {
        comuna: d.comuna,
        sexo: row.sexo,
        edad: row.edad,
        nivel: tier(row.nivel_educacional),
        transporte: d.transporte >= 0 ? MODES[d.transporte] : null,
      },
      ubicacion: `${where}${moves}${metro}`,
      x: d.grupo === 'contraste' ? null : d.block.x,
      y: d.grupo === 'contraste' ? null : d.block.y,
    }
  })
  const labelsOf = (list: typeof all) => {
    const labels = new Map<string, { x: number; y: number; n: number }>()
    for (const b of list) {
      const l = labels.get(b.comuna) ?? { x: 0, y: 0, n: 0 }
      labels.set(b.comuna, { x: l.x + b.x, y: l.y + b.y, n: l.n + 1 })
    }
    return [...labels].map(([texto, l]) => ({
      texto: casenName(texto) ?? texto,
      x: Math.round(l.x / l.n),
      y: Math.round(l.y / l.n),
    }))
  }
  return {
    error: null,
    comuna,
    people,
    groups: ids.map((g) => ({ id: g, nombre: names[g], censo: summarize(sets[g]) })),
    mapa: {
      centro: { lat, lon },
      etiquetas: labelsOf(all.filter((block) => block.d < 1000)),
      etiquetas_todo: labelsOf(all.filter((block) => block.d < 1000 || block.aqui)),
    },
  }
}

type Step = { postura: string; rechazo: number | null; escucho: string | null; oyo: number[] }

const rejectionOf = (probabilities: Record<string, number>) =>
  (probabilities['Rechaza'] ?? 0) + (probabilities['Rechaza mucho'] ?? 0)

async function inParallel<T, R>(items: T[], size: number, run: (item: T) => Promise<R>) {
  const out: R[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await run(items[i])
      }
    }),
  )
  return out
}

function heardSummary(stances: string[], options: readonly string[]) {
  if (!stances.length) return null
  if (options !== STANCES)
    return options
      .map((o) => [stances.filter((s) => s === o).length, o] as const)
      .filter(([total]) => total > 0)
      .map(([total, o]) => `${total} «${o}»`)
      .join(', ')
  const count = (test: (s: string) => boolean) => stances.filter(test).length
  const parts = [
    [count((s) => s.startsWith('Rechaza')), 'rechaza', 'rechazan'],
    [count((s) => s.startsWith('Apoya')), 'apoya', 'apoyan'],
    [count((s) => s === 'Le da lo mismo'), 'le da lo mismo', 'les da lo mismo'],
  ] as const
  return parts
    .filter(([total]) => total > 0)
    .map(([total, one, many]) => `${total} ${total === 1 ? one : many}`)
    .join(', ')
}

async function precedents(lat: number | undefined, lon: number | undefined) {
  return readOnly(
    (sql) => sql<
      {
        caso: string
        comuna: string | null
        anio: number | null
        tipo_proyecto: string | null
        que_afecta: string | null
        pct_rechazo: number | null
        argumentos_contra: string[] | null
        km: number | null
      }[]
    >`
      select caso, comuna, anio, tipo_proyecto, que_afecta, pct_rechazo::float8 as pct_rechazo,
             argumentos_contra,
             ${
               lat === undefined || lon === undefined
                 ? sql`null::float8`
                 : sql`round((extensions.st_distance(geom::extensions.geography,
                     extensions.st_setsrid(extensions.st_makepoint(${lon}, ${lat}), 4326)::extensions.geography) / 1000)::numeric, 1)::float8`
             } as km
      from public.casos_conflicto_urbano
      where pct_rechazo is not null
      order by km nulls last, anio desc nulls last
      limit 5`,
  )
}

export async function* simulateProject(input: {
  proyecto: string
  comuna: string
  contexto: string
  agentes: number
  rondas: number
  vecinos: number
  lat?: number
  lon?: number
  contraste?: string
  pregunta?: string
  opciones?: string[]
  valores?: Valor[]
  calibrar?: boolean
  buscarWeb?: boolean
  etapa?: Etapa
  semilla?: number
  signal?: AbortSignal
  modelo?: AgentModel
}) {
  const modelo = input.modelo ?? 'subq'
  const choose = choiceFor(modelo)
  const startedAt = Date.now()
  const seed =
    input.semilla ??
    deriveSeed(`${input.proyecto}|${input.comuna}|${input.lat ?? ''}|${input.lon ?? ''}`)
  const rng = mulberry32(seed)
  const eventos: SimEvent[] = []
  const pushEvent = (
    kind: SimEventKind,
    label: string,
    data?: Record<string, string | number | boolean | null>,
  ) => {
    eventos.push({ seq: eventos.length + 1, at: Date.now() - startedAt, kind, label, data })
  }
  let subqCalls = 0
  let haikuCalls = 0
  let haikuIn = 0
  let haikuOut = 0
  let retries = 0
  let aborted = false
  const options: readonly string[] =
    input.opciones && input.opciones.length >= 2 ? input.opciones : STANCES
  pushEvent('phase', 'Iniciando simulación y validando territorio', {
    comuna: input.comuna,
    semilla: seed,
  })
  const comunas = await casenComunas()
  const spatial = input.lat !== undefined && input.lon !== undefined
  let comuna = comunas.find((c) => norm(c) === norm(input.comuna)) ?? null
  if (!spatial && !comuna) {
    yield {
      error: `«${input.comuna}» no está entre las comunas con personas de la CASEN 2024. Disponibles: ${comunas.join(', ')}.`,
    }
    return
  }
  const asked = (input.valores ?? []).slice(0, 8)
  // With fewer than two survey questions the agents have little to stand on, so the web says what people worry
  // about and that steers the catalog search.
  const web =
    asked.length < 2 && input.buscarWeb !== false
      ? await webConcerns(`${input.proyecto} ${input.comuna} vecinos preocupaciones`)
      : null
  if (web)
    pushEvent('phase', 'Busqué en la web qué le preocupa a la gente para elegir preguntas', {
      enlaces: web.enlaces.length,
    })
  const suggested = await suggestValores(
    `${input.proyecto}. ${input.pregunta ?? ''}${web ? ` Lo que se comenta en la web: ${web.texto}` : ''}`,
    asked,
  ).catch((error: unknown) => {
    console.warn('suggestValores failed', String(error).slice(0, 200))
    return [] as Valor[]
  })
  const valores = [...asked, ...suggested]
  const calibration =
    input.calibrar !== false && valores.length
      ? (async () => {
          const results: (Calibration | null)[] = []
          for (const v of valores.slice(0, 4)) {
            if (input.signal?.aborted) break
            results.push(
              await calibrate(v, valores, 80, {
                signal: input.signal,
                onCall: () => {
                  subqCalls++
                },
                onRetry: () => {
                  retries++
                },
              }).catch(() => null),
            )
          }
          pushEvent('calibration_done', 'Calibración del tema finalizada', {
            variables: results.filter(Boolean).length,
          })
          return results
        })()
      : null

  type Person = Omit<Agent, 'id' | 'vecinos' | 'historia' | 'valores' | 'razonamiento' | 'respaldo'>
  let people: Person[]
  let groups: { id: GroupId; nombre: string; censo: ReturnType<typeof summarize> | null }[]
  type Label = { texto: string; x: number; y: number }
  let mapa: {
    centro: { lat: number; lon: number }
    etiquetas: Label[]
    etiquetas_todo: Label[]
  } | null = null
  if (spatial) {
    const result = await spatialPanel(
      input.lat!,
      input.lon!,
      input.contraste ?? null,
      input.agentes,
      comunas,
    )
    if (result.error !== null) {
      yield { error: result.error }
      return
    }
    comuna = result.comuna
    people = result.people
    groups = result.groups
    mapa = result.mapa
  } else {
    const rows = await panel(comuna!, input.agentes)
    people = rows.map((row) => ({
      ...describeRow(row),
      grupo: 'comuna' as const,
      rasgos: {
        edad: row.edad,
        sexo: row.sexo,
        vivienda: null,
        tenencia: null,
        transporte: null,
      } satisfies Rasgos,
      demo: { comuna, sexo: row.sexo, edad: row.edad, nivel: tier(row.nivel_educacional) },
      ubicacion: `Vive en ${comuna}.`,
      x: null,
      y: null,
    }))
    groups = [{ id: 'comuna', nombre: comuna!, censo: null }]
  }
  if (!people.length) {
    yield { error: 'No hay personas de la CASEN para armar el panel.' }
    return
  }
  pushEvent(
    'panel_sampled',
    `Panel armado con ${people.length} agentes en ${groups.length} grupos`,
    {
      agentes: people.length,
      grupos: groups.length,
      espacial: spatial,
    },
  )

  let crossError: string | null = null
  const matched = valores.length
    ? await matchValues(
        valores,
        people.map((p) => p.demo),
      ).catch((error: unknown) => {
        crossError = String(error).slice(0, 200)
        return people.map(() => [] as Answer[])
      })
    : people.map(() => [] as Answer[])
  if (valores.length) {
    pushEvent(
      'values_matched',
      crossError
        ? 'Cruce de encuestas con error parcial'
        : `Emparejados ${matched.filter((m) => m.length > 0).length} de ${people.length} agentes con encuestas`,
      { variables: valores.length, con_valores: matched.filter((m) => m.length > 0).length },
    )
  }
  const agents: Agent[] = people.map((person, id) => ({
    ...person,
    id,
    valores: matched[id],
    razonamiento: null,
    respaldo: [],
    vecinos: [],
    historia: [],
  }))
  for (const group of groups) {
    const members = agents.filter((a) => a.grupo === group.id)
    const network = barabasiAlbert(members.length, Math.min(2, members.length - 1), rng)
    members.forEach((agent, i) => (agent.vecinos = network[i].map((j) => members[j].id)))
  }
  const quantiles = agents.map(() => rng())
  const steps: Step[][] = agents.map(() => [])
  const explained = agents.map((a) => a.id)
  let razonados = 0
  const referencias = await precedents(input.lat, input.lon)

  const question = input.pregunta ?? `¿Apoya o rechaza este proyecto? Proyecto: ${input.proyecto}`
  const factsOf = (agent: Agent): Fact[] => [
    ...agent.ubicacion
      .split(/(?<=\.)\s+/)
      .filter(Boolean)
      .map((texto) => ({ texto, propio: true })),
    { texto: agent.perfil, propio: true },
    ...agent.opiniones
      .replace(/^\s*Respondió en la CASEN:\s*/, '')
      .split('; ')
      .filter((t) => t.trim())
      .map((texto) => ({ texto: `Dijo: ${texto}`, propio: true })),
    ...agent.valores.map((v) => ({ texto: `«${v.pregunta}» → ${v.respuesta}`, propio: false })),
  ]
  const profileOf = (agent: Agent) =>
    agent.valores.length
      ? `${agent.perfil} Respuestas de otra persona real, parecida a ti, en encuestas (si alguna choca con tus datos propios, mandan tus datos): ${agent.valores
          .map((v) => `${v.encuesta}, «${v.pregunta}» → ${v.respuesta}`)
          .join('; ')}.`
      : `${agent.perfil}${agent.opiniones}`
  const base = (agent: Agent, withReasons: boolean) =>
    `Persona de Santiago de Chile. ${agent.ubicacion} Perfil: ${profileOf(agent)} Proyecto: ${input.proyecto}. Contexto del proyecto, con datos reales: ${input.contexto}${withReasons && agent.razonamiento ? ` Tus razones: ${agent.razonamiento.razones.join(' ')}` : ''}`
  const shown = () =>
    agents.some((a) => a.historia.includes(NO_MOTIVE)) ? [...options, NO_MOTIVE] : [...options]
  const distribution = (members: Agent[], round: number) =>
    Object.fromEntries(
      shown().map((s) => [
        s,
        members.filter((a) => a.historia[round] === s).length / (members.length || 1),
      ]),
    ) as Record<string, number>
  const roundsOf = (members: Agent[], done: number) =>
    Array.from({ length: done + 1 }, (_, ronda) => ({
      ronda,
      distribucion: distribution(members, ronda),
    }))

  let failures = 0
  let explicando = false
  const subqInitial = new Map<number, string>()
  const decidedAt = new Map<number, number>()
  let calibracion: (Calibration | null)[] | null = null
  calibration?.then((c) => (calibracion = c))
  const buildTelemetry = (done: number): SimTelemetry => ({
    semilla: seed,
    duracion_ms: Date.now() - startedAt,
    llamadas_subq: subqCalls,
    llamadas_haiku: haikuCalls,
    reintentos: retries,
    costo_estimado_usd:
      Math.round(
        (estimateSubqCostUsd(subqCalls) + estimateHaikuCostUsd(haikuIn, haikuOut)) * 10_000,
      ) / 10_000,
    cancelada: aborted,
    sin_respuesta: done >= 0 ? agents.filter((a) => a.historia[done] === NO_MOTIVE).length : 0,
  })
  const groupName = (id: GroupId) => groups.find((g) => g.id === id)?.nombre ?? id
  const snapshot = (done: number) => {
    const changed = (members: Agent[]) =>
      done < 1 ? 0 : members.filter((a) => a.historia[0] !== a.historia[done]).length
    const withReasons = agents.filter((a) => a.razonamiento)
    return {
      error: null,
      fase:
        done < 0
          ? ('panel' as const)
          : !aborted && done < input.rondas
            ? ('rondas' as const)
            : ('lista' as const),
      ronda: done,
      rondasTotal: input.rondas,
      modelo: agentLabel(modelo),
      proyecto: input.proyecto,
      pregunta: question,
      opciones: shown(),
      razonados,
      sin_motivo: agents.filter((a) => a.historia[done] === NO_MOTIVE).length,
      comuna,
      contraste: input.contraste ?? null,
      espacial: spatial,
      etapa: input.etapa ?? null,
      contexto: input.contexto,
      agentes: agents.length,
      rondas: roundsOf(agents, done),
      grupos: groups.map((g) => {
        const members = agents.filter((a) => a.grupo === g.id)
        return {
          ...g,
          agentes: members.length,
          rondas: roundsOf(members, done),
          cambiaron: changed(members),
        }
      }),
      mapa,
      puntos: agents
        .filter((a) => a.x !== null && a.y !== null)
        .map((a) => ({
          id: a.id,
          x: Math.round(a.x!),
          y: Math.round(a.y!),
          postura: (a.historia[done] ?? null) as string | null,
          explicado: a.razonamiento !== null,
        })),
      cambiaron: changed(agents),
      fallas: failures,
      valores,
      valores_sugeridos: suggested.length,
      busqueda_web: web && { consulta: web.consulta, enlaces: web.enlaces },
      agentes_con_valores: agents.filter((a) => a.valores.length > 0).length,
      error_cruce: crossError as string | null,
      explicando,
      calibracion: calibration
        ? (calibracion?.filter((c): c is Calibration => c !== null) ?? null)
        : [],
      filtro: {
        aprobadas: withReasons.filter(
          (a) => !a.razonamiento!.rechazo && a.razonamiento!.intentos === 1,
        ).length,
        corregidas: withReasons.filter(
          (a) => !a.razonamiento!.rechazo && a.razonamiento!.intentos > 1,
        ).length,
        rechazadas: Object.entries(
          withReasons.reduce<Record<string, number>>((acc, a) => {
            const why = a.razonamiento!.rechazo
            if (why) acc[why] = (acc[why] ?? 0) + 1
            return acc
          }, {}),
        )
          .map(([motivo, agentes]) => ({ motivo, agentes }))
          .reduce<{ motivo: string; agentes: number }[]>(
            (sorted, r) => [
              ...sorted.filter((x) => x.agentes >= r.agentes),
              r,
              ...sorted.filter((x) => x.agentes < r.agentes),
            ],
            [],
          ),
        sin_razonar: explained.filter((id) => !agents[id].razonamiento).length,
        por_situacion: withReasons.filter(
          (a) => !a.razonamiento!.rechazo && a.razonamiento!.fuente === 'situacion',
        ).length,
      },
      contraste_subq: options
        .map((o) => {
          const put = withReasons.filter((a) => subqInitial.get(a.id) === o)
          return {
            postura: o,
            subq: put.length,
            sostuvieron: put.filter((a) => a.razonamiento!.postura === o).length,
          }
        })
        .filter((c) => c.subq > 0),
      coherencia: withReasons.length
        ? withReasons.filter(
            (a) => side(a.razonamiento!.postura) === side(subqInitial.get(a.id) ?? a.historia[0]),
          ).length / withReasons.length
        : null,
      explicados: explained
        .filter((id) => agents[id].razonamiento)
        .map((id) => ({
          id,
          orden: decidedAt.get(id) ?? 0,
          grupo: groupName(agents[id].grupo),
          perfil: agents[id].corto,
          rasgos: agents[id].rasgos,
          ubicacion: agents[id].ubicacion,
          subq: subqInitial.get(id) ?? null,
          respaldo: agents[id].respaldo,
          valores: agents[id].valores,
          razonamiento: agents[id].razonamiento!,
          pasos: steps[id],
        })),
      referencias,
      eventos: [...eventos],
      telemetria: buildTelemetry(done),
    }
  }

  yield snapshot(-1)

  // Round 0 is Haiku's: every agent reasons in parallel with SubQ, which only serves as a comparison. Bars fill in
  // as each agent passes the filter, so the result streams instead of appearing at the end.
  const backing = valores.length > 0 && crossError === null
  let settled = false
  explicando = true
  const reasoning = inParallel(explained, 20, async (id) => {
    if (input.signal?.aborted) return
    const agent = agents[id]
    const facts = factsOf(agent)
    haikuCalls++
    const r = await explain({
      hechos: facts,
      proyecto: input.proyecto,
      contexto: input.contexto,
      pregunta: question,
      opciones: [...options],
      exigirRespaldo: backing,
      signal: input.signal,
      onMetrics: (m) => {
        haikuIn += m.inputTokens
        haikuOut += m.outputTokens
      },
    })
    const offset = facts.length - agent.valores.length
    agent.razonamiento = r
    agent.respaldo = (r?.respaldo_idx ?? [])
      .map((i) => agent.valores[i - offset])
      .filter((v): v is Answer => Boolean(v))
    agent.historia[0] = r && !r.rechazo && options.includes(r.postura) ? r.postura : NO_MOTIVE
    razonados++
    decidedAt.set(agent.id, razonados)
  }).finally(() => (settled = true))
  const subqFirst = Promise.all(
    agents.map((agent) => {
      if (modelo === 'subq') subqCalls++
      return choose(base(agent, false), question, [...options], {
        signal: input.signal,
        onRetry: (attempt, status) => {
          retries++
          if (retries <= 8)
            pushEvent('retry', `Reintento ${agentLabel(modelo)} #${attempt} (HTTP ${status})`, {
              ronda: 0,
            })
        },
      }).catch(() => {
        failures++
        return null
      })
    }),
  )
  const reasoned = () => settled
  while (!reasoned()) {
    if (input.signal?.aborted) break
    yield snapshot(0)
    await Promise.race([reasoning, new Promise((r) => setTimeout(r, 1500))])
  }
  if (input.signal?.aborted) {
    aborted = true
    explicando = false
    pushEvent('aborted', 'Simulación cancelada en ronda 0', { ronda: 0 })
    yield snapshot(0)
    return
  }
  const first = await subqFirst
  first.forEach((answer, i) => {
    const drawn = answer && draw(answer.probabilities, quantiles[i], options)
    if (drawn) subqInitial.set(i, drawn)
    steps[i].push({
      postura: agents[i].historia[0],
      rechazo: answer && options === STANCES ? rejectionOf(answer.probabilities) : null,
      escucho: null,
      oyo: [],
    })
  })
  explicando = false
  const respaldados = agents.filter((a) => a.historia[0] !== NO_MOTIVE).length
  pushEvent('agents_explained', `${respaldados} de ${razonados} agentes evaluados con respaldo`, {
    respaldados,
    sin_respaldo: agents.filter((a) => a.historia[0] === NO_MOTIVE).length,
  })
  if (calibration && input.rondas === 0 && !input.signal?.aborted) await calibration
  if (input.rondas === 0)
    pushEvent('completed', 'Simulación completada (solo ronda 0)', { agentes: agents.length })
  yield snapshot(0)

  for (let round = 1; round <= input.rondas; round++) {
    if (input.signal?.aborted) {
      aborted = true
      pushEvent('aborted', `Simulación cancelada antes de ronda ${round}`, { ronda: round })
      yield snapshot(round - 1)
      return
    }
    const heard: string[][] = agents.map(() => [])
    const heardFrom: number[][] = agents.map(() => [])
    const answers = await Promise.all(
      agents.map((agent) => {
        if (agent.historia[round - 1] === NO_MOTIVE) return Promise.resolve(null)
        let state = base(agent, true)
        state += ` Antes opinabas «${agent.historia[round - 1]}». Mantén tu opinión salvo que lo que escuchas te dé una razón nueva y concreta.`
        const others = sample(
          agent.vecinos.filter((j) => agents[j].historia[round - 1] !== NO_MOTIVE),
          input.vecinos,
          rng,
        )
        heard[agent.id] = others.map((j) => agents[j].historia[round - 1])
        heardFrom[agent.id] = others
        const told = others
          .map((j) => {
            const why = agents[j].razonamiento?.razones[0]
            return `una persona (${agents[j].corto}) dice «${agents[j].historia[round - 1]}»${why ? ` porque «${why}»` : ''}`
          })
          .join('; ')
        if (told) state += ` Conversando con gente de tu entorno, escuchaste que ${told}.`
        if (modelo === 'subq') subqCalls++
        return choose(state, question, [...options], {
          signal: input.signal,
          onRetry: (attempt, status) => {
            retries++
            if (retries <= 8)
              pushEvent('retry', `Reintento ${agentLabel(modelo)} #${attempt} (HTTP ${status})`, {
                ronda: round,
              })
          },
        }).catch(() => {
          failures++
          return null
        })
      }),
    )
    if (input.signal?.aborted) {
      aborted = true
      pushEvent('aborted', `Simulación cancelada en ronda ${round}`, { ronda: round })
      yield snapshot(round - 1)
      return
    }
    answers.forEach((answer, i) => {
      const before = agents[i].historia[round - 1]
      const drawn = answer && draw(answer.probabilities, quantiles[i], options)
      // A change counts only if it still fits how the change touches the agent.
      agents[i].historia[round] =
        before === NO_MOTIVE ||
        !drawn ||
        consistent(drawn, agents[i].razonamiento?.efecto ?? null) !== null
          ? before
          : drawn
      steps[i].push({
        postura: agents[i].historia[round],
        rechazo: answer && options === STANCES ? rejectionOf(answer.probabilities) : null,
        escucho: heardSummary(heard[i], options),
        oyo: heardFrom[i],
      })
    })
    pushEvent('round_completed', `Ronda ${round} completada`, { ronda: round, fallas: failures })
    if (calibration && round === input.rondas && !input.signal?.aborted) await calibration
    if (round === input.rondas) {
      pushEvent('completed', 'Simulación completada', {
        agentes: agents.length,
        cambiaron: agents.filter((a) => a.historia[0] !== a.historia[round]).length,
      })
    }
    yield snapshot(round)
  }
}

export type ProjectSnapshot = Extract<
  Awaited<ReturnType<ReturnType<typeof simulateProject>['next']>>['value'],
  { error: null }
>

const lastOf = (r: { distribucion: Record<string, number> }[]) => r[r.length - 1]?.distribucion

export function summarizeForModel(output: ProjectSnapshot | { error: string } | undefined) {
  if (!output || output.error !== null) return output ?? { error: 'Sin resultado.' }
  return {
    proyecto: output.proyecto,
    pregunta: output.pregunta,
    comuna: output.comuna,
    agentes: output.agentes,
    rondas: output.rondasTotal,
    inicio: output.rondas[0]?.distribucion,
    final: lastOf(output.rondas),
    cambiaron: output.cambiaron,
    fallas: output.fallas,
    semilla: output.telemetria.semilla,
    costo_estimado_usd: output.telemetria.costo_estimado_usd,
    grupos: output.grupos.map((g) => ({
      grupo: g.nombre,
      agentes: g.agentes,
      censo: g.censo,
      inicio: g.rondas[0]?.distribucion,
      final: lastOf(g.rondas),
      cambiaron: g.cambiaron,
    })),
    valores_pedidos: output.valores,
    agentes_con_valores_reales: output.agentes_con_valores,
    error_del_cruce: output.error_cruce,
    calibracion_del_tema: output.calibracion,
    coherencia_razones_vs_subq: output.coherencia,
    muestra_explicada_por_postura_subq: output.contraste_subq,
    filtro_de_razones: output.filtro,
    sin_respaldo: {
      agentes: output.sin_motivo,
      nota: 'Agentes con una respuesta de encuesta sobre el mismo tema que contradice su postura, o que no pasaron el filtro de sentido común. No se reparten entre las alternativas: repórtalos aparte y di por qué.',
    },
    desde_su_situacion: {
      agentes: output.filtro.por_situacion,
      nota: 'Agentes sin ninguna pregunta de encuesta sobre el tema: su postura sale de sus hechos del censo y pasó el filtro. Sí se cuentan en las alternativas; dilo en una línea si son muchos.',
    },
    razones_de_agentes: output.explicados.slice(0, 16).map((e) => ({
      grupo: e.grupo,
      perfil: e.perfil,
      postura_inicial_subq: e.subq,
      postura_haiku: e.razonamiento.postura,
      base: e.razonamiento.fuente === 'situacion' ? 'su situación (censo)' : 'encuesta',
      respaldo_de_encuesta: e.respaldo.map(
        (v) => `${v.encuesta}: «${v.pregunta}» → ${v.respuesta}`,
      ),
      razones: e.razonamiento.razones,
      cambiaria_si: e.razonamiento.cambiaria_si,
    })),
    contexto_que_vieron_los_agentes: output.contexto,
    precedentes_no_usados_en_la_simulacion: output.referencias,
  }
}
