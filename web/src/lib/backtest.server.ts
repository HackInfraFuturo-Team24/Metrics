import { type AgentModel, agentLabel } from './agents.server'
import { readOnly } from './db.server'
import { NO_MOTIVE, simulateProject } from './simulation.server'

// Neither table stores coordinates; these come from OpenStreetMap (Nominatim) and are approximate.
const PLACES: Record<string, { lugar: string; lat: number; lon: number }> = {
  'jardines-de-colon-2010': {
    lugar: 'Av. Cristóbal Colón con Martín de Zamora, Las Condes (aprox.)',
    lat: -33.42,
    lon: -70.5775,
  },
  'parque-los-dominicos-2011': {
    lugar: 'Parque Los Dominicos, Las Condes',
    lat: -33.4076,
    lon: -70.5437,
  },
  'providencia-barrio-el-aguilucho-altura': {
    lugar: 'Barrio El Aguilucho, Providencia',
    lat: -33.4429,
    lon: -70.5966,
  },
  'providencia-anfiteatro-parque-bustamante': {
    lugar: 'Parque Bustamante, Providencia',
    lat: -33.4409,
    lon: -70.632,
  },
  'puente-alto-2026-comercio-ambulante-plaza': {
    lugar: 'Plaza de Puente Alto',
    lat: -33.6095,
    lon: -70.5758,
  },
}

type Case = {
  id: string
  titulo: string
  comuna: string
  anio: number | null
  fuente: string
  fuente_url: string | null
  proyecto: string
  pregunta: string
  opciones: string[]
  real: Record<string, number>
  lugar: string
  lat: number
  lon: number
}

async function loadCases(): Promise<Case[]> {
  const ids = Object.keys(PLACES)
  const [conflicts, consultations] = await readOnly((sql) =>
    Promise.all([
      sql<
        {
          id: string
          caso: string
          comuna: string
          anio: number | null
          que_afecta: string | null
          mecanismo: string | null
          pct_rechazo: number
          pct_apoyo: number | null
          fuente_url: string | null
        }[]
      >`
        select id, caso, comuna, anio, que_afecta, mecanismo, pct_rechazo::float8 as pct_rechazo,
               pct_apoyo::float8 as pct_apoyo, fuentes[1] as fuente_url
        from public.casos_conflicto_urbano
        where pct_rechazo is not null and id in ${sql(ids)}`,
      sql<
        {
          id: string
          comuna: string
          pregunta: string
          alternativas: string[] | null
          mecanismo: string | null
          anio: number | null
          fuente_url: string | null
          resultados: { categoria: string; porcentaje: number }[] | null
        }[]
      >`
        select c.id, c.comuna, c.pregunta, c.alternativas, c.mecanismo, c.fuente_url,
               extract(year from c.fecha_inicio)::int as anio,
               (select jsonb_agg(jsonb_build_object('categoria', r.categoria, 'porcentaje', r.porcentaje::float8))
                from public.consultas_ciudadanas_resultados r
                where r.consulta_id = c.id and r.dimension = 'respuesta') as resultados
        from public.consultas_ciudadanas c
        where c.id in ${sql(ids)}`,
    ]),
  )
  const cases: Case[] = []
  for (const c of conflicts) {
    cases.push({
      id: c.id,
      titulo: c.caso,
      comuna: c.comuna,
      anio: c.anio,
      fuente: c.mecanismo ?? 'Caso de conflicto urbano',
      fuente_url: c.fuente_url,
      proyecto: `${c.caso}.${c.que_afecta ? ` Lugar: ${c.que_afecta}.` : ''}`,
      pregunta: `¿Apoya o rechaza este proyecto? Proyecto: ${c.caso}`,
      opciones: ['Apoya', 'Rechaza'],
      real: { Apoya: (c.pct_apoyo ?? 100 - c.pct_rechazo) / 100, Rechaza: c.pct_rechazo / 100 },
      ...PLACES[c.id],
    })
  }
  for (const c of consultations) {
    const results = c.resultados ?? []
    const options = c.alternativas?.length ? c.alternativas : results.map((r) => r.categoria)
    const total = results.reduce((s, r) => s + r.porcentaje, 0) || 1
    if (options.length < 2) continue
    cases.push({
      id: c.id,
      titulo: c.pregunta,
      comuna: c.comuna,
      anio: c.anio,
      fuente: c.mecanismo ?? 'Consulta ciudadana',
      fuente_url: c.fuente_url,
      proyecto: c.pregunta,
      pregunta: c.pregunta,
      opciones: options,
      real: Object.fromEntries(
        options.map((o) => [o, (results.find((r) => r.categoria === o)?.porcentaje ?? 0) / total]),
      ),
      ...PLACES[c.id],
    })
  }
  return cases
}

const winner = (d: Record<string, number>) =>
  Object.entries(d).reduce<[string, number] | null>(
    (best, entry) => (!best || entry[1] > best[1] ? entry : best),
    null,
  )

// Agents without a concrete motive would not show up to vote: the comparison spreads only the grounded ones.
function grounded(simulated: Record<string, number>) {
  const { [NO_MOTIVE]: _, ...rest } = simulated
  const total = Object.values(rest).reduce((s, v) => s + v, 0)
  return total ? Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v / total])) : rest
}

function compare(real: Record<string, number>, raw: Record<string, number> | null) {
  if (!raw) return { acierta: null, error_ganador: null, tvd: null }
  const simulated = grounded(raw)
  const top = winner(real)!
  return {
    acierta: winner(simulated)?.[0] === top[0],
    error_ganador: Math.abs((simulated[top[0]] ?? 0) - top[1]),
    tvd:
      Object.keys(real).reduce((s, o) => s + Math.abs((real[o] ?? 0) - (simulated[o] ?? 0)), 0) / 2,
  }
}

function mix(groups: { agentes: number; rondas: { distribucion: Record<string, number> }[] }[]) {
  const total = groups.reduce((s, g) => s + g.agentes, 0)
  if (!total) return null
  const out: Record<string, number> = {}
  for (const g of groups) {
    const last = g.rondas[g.rondas.length - 1]?.distribucion ?? {}
    for (const [k, v] of Object.entries(last)) out[k] = (out[k] ?? 0) + (v * g.agentes) / total
  }
  return out
}

const CACHE_TTL_MS = 15 * 60 * 1000

type BacktestSnapshot = {
  error: null
  listo: boolean
  desde_cache: boolean
  agentes: number
  rondas: number
  modelo: string
  casos: {
    id: string
    titulo: string
    comuna: string
    anio: number | null
    fuente: string
    fuente_url: string | null
    lugar: string
    pregunta: string
    opciones: string[]
    real: Record<string, number>
    ronda: number
    rondasTotal: number
    simulado: Record<string, number> | null
    cerca: Record<string, number> | null
    inicio: Record<string, number> | null
    listo: boolean
    error: string | null
    acierta: boolean | null
    error_ganador: number | null
    tvd: number | null
    cerca_comparacion: {
      acierta: boolean | null
      error_ganador: number | null
      tvd: number | null
    }
  }[]
  resumen: {
    casos: number
    aciertos: number
    aciertos_cerca: number
    error_medio: number | null
    tvd_media: number | null
  }
}

const cache = new Map<string, { at: number; snapshot: BacktestSnapshot }>()

export async function* backtest(
  context: (lat: number, lon: number) => Promise<string>,
  agentes: number,
  rondas: number,
  options?: { signal?: AbortSignal; force?: boolean; modelo?: AgentModel },
) {
  const modelo = options?.modelo ?? 'subq'
  const key = `${modelo}:${agentes}:${rondas}`
  const hit = !options?.force ? cache.get(key) : undefined
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    yield { ...hit.snapshot, desde_cache: true }
    return
  }
  const cases = await loadCases()
  const states = cases.map((c) => ({
    id: c.id,
    titulo: c.titulo,
    comuna: c.comuna,
    anio: c.anio,
    fuente: c.fuente,
    fuente_url: c.fuente_url,
    lugar: c.lugar,
    pregunta: c.pregunta,
    opciones: c.opciones,
    real: c.real,
    ronda: -1,
    rondasTotal: rondas,
    simulado: null as Record<string, number> | null,
    cerca: null as Record<string, number> | null,
    inicio: null as Record<string, number> | null,
    listo: false,
    error: null as string | null,
  }))
  let pending = cases.length
  const remaining = () => pending
  let dirty = false
  let wake: (() => void) | null = null
  const bump = () => {
    dirty = true
    wake?.()
    wake = null
  }
  // Each simulation opens its own connections; more than two at once overflows the local Hyperdrive proxy.
  let next = 0
  const run = async (): Promise<void> => {
    if (options?.signal?.aborted) {
      pending = 0
      bump()
      return
    }
    const i = next++
    if (i >= cases.length) return
    const c = cases[i]
    try {
      for await (const snap of simulateProject({
        proyecto: c.proyecto,
        comuna: c.comuna,
        contexto: await context(c.lat, c.lon),
        agentes,
        rondas,
        vecinos: 4,
        lat: c.lat,
        lon: c.lon,
        pregunta: c.pregunta,
        opciones: c.opciones,
        calibrar: false,
        // A backtest replays a past vote: the web could hand it the real result.
        buscarWeb: false,
        signal: options?.signal,
        modelo,
      })) {
        if (options?.signal?.aborted) break
        if (snap.error !== null) {
          states[i].error = snap.error
          continue
        }
        states[i].ronda = snap.ronda
        if (snap.ronda >= 0) {
          states[i].inicio = snap.rondas[0]?.distribucion ?? null
          states[i].simulado = snap.rondas[snap.rondas.length - 1]?.distribucion ?? null
          states[i].cerca = mix(snap.grupos.filter((g) => g.id === 'frente' || g.id === 'barrio'))
        }
        bump()
      }
    } catch (error) {
      states[i].error = String(error).slice(0, 200)
    }
    states[i].listo = true
    pending = Math.max(0, pending - 1)
    bump()
    return run()
  }
  options?.signal?.addEventListener('abort', bump, { once: true })
  void run()
  void run()
  const snapshot = (): BacktestSnapshot => {
    const rows = states.map((s) => ({
      ...s,
      ...compare(s.real, s.listo ? s.simulado : null),
      cerca_comparacion: compare(s.real, s.listo ? s.cerca : null),
    }))
    const done = rows.filter((r) => r.acierta !== null)
    return {
      error: null,
      listo: pending === 0,
      desde_cache: false,
      agentes,
      rondas,
      modelo: agentLabel(modelo),
      casos: rows,
      resumen: {
        casos: done.length,
        aciertos: done.filter((r) => r.acierta).length,
        aciertos_cerca: done.filter((r) => r.cerca_comparacion.acierta).length,
        error_medio: done.length
          ? done.reduce((s, r) => s + (r.error_ganador ?? 0), 0) / done.length
          : null,
        tvd_media: done.length ? done.reduce((s, r) => s + (r.tvd ?? 0), 0) / done.length : null,
      },
    }
  }
  yield snapshot()
  while (remaining() > 0 && !options?.signal?.aborted) {
    if (!dirty) await new Promise<void>((resolve) => (wake = resolve))
    dirty = false
    yield snapshot()
  }
  const final = snapshot()
  if (
    final.listo &&
    !options?.signal?.aborted &&
    final.resumen.casos > 0 &&
    final.casos.every((c) => c.error === null)
  ) {
    cache.set(key, { at: Date.now(), snapshot: final })
  }
  yield final
}
