import { tool } from 'ai'
import { z } from 'zod'
import { escapeLike } from './agentic'
import { listTables } from './catalog.server'
import { CROSS_SURVEYS, type CrossSurvey } from './crossing.server'
import { readOnly } from './db.server'
import {
  agentKey,
  askSubq,
  askVelum,
  type AgentAnswer,
  type Persona,
  subqKey,
  velumKey,
} from './agents.server'
import { backtest } from './backtest.server'
import { bloque, evidenceOf, groundBlocks, proseOk } from './blocks'
import { escena, GRID } from './scene'
import { ETAPAS, hito } from './stages'
import { fichaTools } from './ficha.server'
import { placeTools } from './places.server'
import { simulateProject, summarizeForModel } from './simulation.server'
import { webTools } from './web.server'
import { availableSurveys, questionsUnion, SURVEYS } from './surveys.server'

const ACCENTED = 'áéíóúüñÁÉÍÓÚÜÑ'
const PLAIN = 'aeiouunAEIOUUN'
const fold = (text: string) => text.replace(/[áéíóúüñÁÉÍÓÚÜÑ]/g, (c) => PLAIN[ACCENTED.indexOf(c)])

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
let nominatimNext = 0

// Nominatim's usage policy allows one request per second and asks for an identifying User-Agent.
async function nominatim(query: string, signal?: AbortSignal) {
  const wait = nominatimNext - Date.now()
  nominatimNext = Math.max(nominatimNext, Date.now()) + 1100
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
  const url = new URL(NOMINATIM_URL)
  url.search = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    countrycodes: 'cl',
    viewbox: '-71.8,-32.5,-69.7,-34.5',
    bounded: '1',
    limit: '5',
  }).toString()
  const timeout = AbortSignal.timeout(12_000)
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Metrics-Santiago/0.1 (simulador de participacion ciudadana)' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw new Error(`Nominatim ${response.status}`)
  return (await response.json()) as {
    osm_type: string
    osm_id: number
    lat: string
    lon: string
    name: string
    display_name: string
    category: string
    type: string
  }[]
}

const WITH_RESPONSES = [
  'CEP',
  'ENMA',
  'ENUSC',
  'INJUV',
  'CASEN',
  'EBS',
  'ENCAVI',
  'MINVU_EP',
  'UDP',
] as const

type Labels = Record<string, string> | null

const clip = (value: unknown) => {
  if (value === null || value === undefined) return null
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.length > 140 ? `${text.slice(0, 139)}…` : text
}

async function aquifersAt(lat: number, lon: number, lugar?: string) {
  const acuiferos = await readOnly(
    (sql) => sql<
      {
        cod_shac: string
        shac: string
        estado: string
        acuifero: string | null
        resolucion_dga: number | null
        fecha_resolucion: string | null
        modificaciones: string | null
        tipo_estudio: string | null
        referencia: string | null
        fuente_url: string
      }[]
    >`
      select cod_shac, shac, estado, acuifero, resolucion_dga, fecha_resolucion::text,
             modificaciones, tipo_estudio, referencia, fuente_url
      from public.dga_acuiferos
      where extensions.st_contains(geom, extensions.st_setsrid(extensions.st_point(${lon}, ${lat}), 4326))`,
  )
  return { lat, lon, lugar: lugar ?? null, acuiferos }
}

function surroundings(lat: number, lon: number, radio_m: number, lugar?: string) {
  return readOnly(async (sql) => {
    const point = sql`extensions.st_setsrid(extensions.st_makepoint(${lon}, ${lat}), 4326)`
    const near = (table: string, extra = sql``) => sql<
      {
        total: number
        extra: number | null
        cercanos: { nombre: string; m: number }[] | null
      }[]
    >`
      with t as (
        select nombre, round(extensions.st_distance(geom::extensions.geography, ${point}::extensions.geography))::int as m
               ${extra}
        from public.${sql(table)}
        where extensions.st_dwithin(geom::extensions.geography, ${point}::extensions.geography, ${radio_m})
      )
      select count(*)::int as total,
             ${table === 'mineduc_colegios' ? sql`sum(matricula)::int` : sql`null::int`} as extra,
             (select json_agg(json_build_object('nombre', nombre, 'm', m) order by m)
              from (select nombre, m from t order by m limit 3) c) as cercanos
      from t`
    const layers = [
      ['Colegios', 'mineduc_colegios', 'alumnos matriculados en esos colegios'],
      ['Salud', 'minsal_establecimientos', null],
      ['Paraderos', 'dtpm_paraderos', null],
      ['Subestaciones', 'energia_subestaciones', null],
      ['Proyectos con RCA', 'seia_proyectos', null],
      ['Sancionatorios SMA', 'sma_sancionatorios', null],
    ] as const
    const capas = []
    for (const [label, table, extraLabel] of layers) {
      const [row] = await near(table, table === 'mineduc_colegios' ? sql`, matricula` : sql``)
      capas.push({
        capa: label,
        total: row?.total ?? 0,
        extra: extraLabel && row?.extra ? `${row.extra} ${extraLabel}` : null,
        cercanos: row?.cercanos ?? [],
      })
    }
    const zonas = await sql<
      { zona: string | null; nombre: string | null; uso_preferente: string | null }[]
    >`
      select zona, nombre, uso_preferente from public.prms_zonas
      where extensions.st_contains(geom, ${point}) limit 3`
    const riesgos = await sql<{ nombre: string | null; norma: string | null }[]>`
      select nombre, norma from public.prms_riesgo
      where extensions.st_contains(geom, ${point}) limit 3`
    return { lat, lon, radio_m, lugar: lugar ?? null, capas, zonas, riesgos }
  })
}

export async function projectContext(lat: number | undefined, lon: number | undefined) {
  if (lat === undefined || lon === undefined) return 'Sin datos de entorno.'
  const facts: string[] = []
  try {
    const entorno = await surroundings(lat, lon, 2000)
    for (const c of entorno.capas) {
      const near = c.cercanos[0]
        ? `, el más cercano a ${c.cercanos[0].m} m (${c.cercanos[0].nombre})`
        : ''
      facts.push(`${c.capa} a 2 km: ${c.total}${c.extra ? ` (${c.extra})` : ''}${near}`)
    }
    for (const zona of entorno.zonas)
      facts.push(`Zonificación PRMS: ${zona.nombre ?? zona.uso_preferente}`)
  } catch (error) {
    console.warn('projectContext surroundings failed', String(error).slice(0, 200))
  }
  try {
    const agua = await aquifersAt(lat, lon)
    for (const a of agua.acuiferos) facts.push(`Acuífero ${a.shac}: ${a.estado} según la DGA`)
  } catch (error) {
    console.warn('projectContext aquifers failed', String(error).slice(0, 200))
  }
  return facts.length ? facts.join('. ') : 'Sin datos de entorno disponibles en este momento.'
}

export const tools = {
  catalogoDatos: tool({
    description:
      'Lista las tablas y vistas cargadas en la base (esquemas public, data y croma) con filas aproximadas y descripción. Úsala para saber qué datos existen antes de responder.',
    inputSchema: z.object({}),
    execute: async () => ({ tablas: await listTables() }),
  }),

  buscarPreguntas: tool({
    description:
      'Busca preguntas reales de encuestas (CEP, ELSOC, ENMA, ENUSC, INJUV, CASEN, EBS) por palabras del fraseo. Devuelve variable, edición y alternativas. Prueba sinónimos si no hay resultados.',
    inputSchema: z.object({
      texto: z
        .string()
        .min(2)
        .describe('Palabras a buscar en el fraseo, ej. "confianza carabineros"'),
      encuesta: z.string().optional().describe('Filtra por encuesta, ej. CASEN'),
    }),
    execute: async ({ texto, encuesta }) => {
      const patterns = texto
        .split(/\s+/)
        .filter((word) => word.length > 2)
        .map((word) => `%${escapeLike(fold(word))}%`)
      const available = await availableSurveys()
      const surveys = encuesta
        ? available.filter((name) => name === encuesta.toUpperCase())
        : available
      if (!surveys.length) return { texto, preguntas: [] }
      const preguntas = await readOnly(
        (sql) => sql<
          {
            encuesta: string
            edicion: string | null
            variable: string
            pregunta: string
            etiquetas: Labels
            tabla_respuestas: string | null
            fuente_url: string | null
          }[]
        >`
          select encuesta, variable, pregunta,
                 string_agg(edicion, ', ' order by edicion) as edicion,
                 (array_agg(etiquetas order by edicion desc))[1] as etiquetas,
                 max(tabla_respuestas) as tabla_respuestas,
                 (array_agg(fuente_url order by edicion desc))[1] as fuente_url
          from (${questionsUnion(sql, surveys)}) q
          where translate(pregunta, ${ACCENTED}, ${PLAIN}) ilike all (${patterns.length ? patterns : [`%${escapeLike(fold(texto))}%`]})
          group by encuesta, variable, pregunta
          limit 12`,
      )
      return preguntas.length
        ? { texto, preguntas }
        : {
            texto,
            preguntas,
            siguiente:
              'Sin preguntas con esas palabras. Llama a buscarWeb sobre qué le preocupa a la gente con este proyecto y vuelve a buscarPreguntas con esos temas (ej. ruido, seguridad, precio, tráfico) antes de simular.',
          }
    },
  }),

  distribucionRespuestas: tool({
    description:
      'Cómo respondieron las personas reales una pregunta, con el ponderador de la encuesta. Solo encuestas con microdatos disponibles en la base actual (CEP, ENMA, ENUSC, INJUV, CASEN, EBS y, en base local, ENCAVI, MINVU_EP y UDP). ENMA, ENUSC, INJUV, CASEN y ENCAVI aceptan filtro por comuna. El campo universo dice a quién representa la muestra.',
    inputSchema: z.object({
      encuesta: z.enum(WITH_RESPONSES),
      variable: z.string().describe('Código de la variable, tal como lo devuelve buscarPreguntas'),
      edicion: z.string().optional().describe('Año, o número de la encuesta CEP'),
      comuna: z.string().optional().describe('Solo para encuestas con comuna'),
    }),
    execute: async ({ encuesta, variable, edicion, comuna }) => {
      if (!(await availableSurveys()).includes(encuesta)) {
        return {
          encuesta,
          variable,
          edicion: null,
          comuna: null,
          comunaIgnorada: false,
          universo: `La encuesta ${encuesta} no está disponible en esta base.`,
          pregunta: null,
          fuente_url: null,
          total: 0,
          ponderada: true,
          respuestas: [],
        }
      }
      const survey = SURVEYS[encuesta]
      const responses = survey.responses as string
      const byComuna = comuna && survey.hasComuna ? comuna : undefined
      return readOnly(async (sql) => {
        // Several editions share variable codes (CEP 93 to 96), so without an edition the latest one is used.
        let edition = edicion?.replace(/\D/g, '') || undefined
        if (!edition && survey.edition) {
          const [latest] = await sql<{ edicion: string | null }[]>`
            select max(${sql(survey.edition)})::text as edicion from public.${sql(responses)}
            where respuestas ? ${variable}`
          edition = latest?.edicion ?? undefined
        }
        const editionFilter = (alias: string) =>
          edition && survey.edition
            ? sql`and ${sql(alias)}.${sql(survey.edition)}::text = ${edition}`
            : sql``
        const [universe] = await sql<{ descripcion: string | null }[]>`
          select obj_description(${`public.${responses}`}::regclass, 'pg_class') as descripcion`
        const [meta] = await sql<
          { pregunta: string; etiquetas: Labels; fuente_url: string | null }[]
        >`
          select v.pregunta, v.etiquetas, v.fuente_url from public.${sql(survey.variables)} v
          where v.variable = ${variable} ${editionFilter('v')}
          limit 1`
        const rows = await sql<{ codigo: string | null; n: number; peso: number }[]>`
          select r.respuestas ->> ${variable} as codigo, count(*)::int as n,
                 coalesce(sum(r.ponderador), count(*))::float8 as peso
          from public.${sql(responses)} r
          where r.respuestas ? ${variable}
            ${editionFilter('r')}
            ${byComuna ? sql`and r.comuna ilike ${byComuna}` : sql``}
          group by 1
          order by peso desc
          limit 20`
        const total = rows.reduce((sum, row) => sum + row.n, 0)
        const totalWeight = rows.reduce((sum, row) => sum + row.peso, 0)
        return {
          encuesta,
          variable,
          edicion: edition ?? null,
          comuna: byComuna ?? null,
          comunaIgnorada: Boolean(comuna && !survey.hasComuna),
          universo: universe?.descripcion ?? null,
          pregunta: meta?.pregunta ?? null,
          fuente_url: meta?.fuente_url ?? null,
          total,
          ponderada: true,
          respuestas: rows.map((row) => ({
            valor: (row.codigo && meta?.etiquetas?.[row.codigo]) || row.codigo || 'Sin dato',
            n: row.n,
            pct: totalWeight ? row.peso / totalWeight : 0,
          })),
        }
      })
    },
  }),

  acuiferoEnPunto: tool({
    description:
      'Dice en qué acuífero (SHAC) de la RM cae un punto y su estado legal según la DGA (abierto, restricción o prohibición).',
    inputSchema: z.object({
      lat: z.number().min(-34.5).max(-32.5),
      lon: z.number().min(-71.8).max(-69.7),
      lugar: z.string().optional().describe('Nombre del lugar para mostrar'),
    }),
    execute: ({ lat, lon, lugar }) => aquifersAt(lat, lon, lugar),
  }),

  geocodificar: tool({
    description:
      'Convierte una dirección, cruce de calles o lugar que no está en buscarLugar en coordenadas, con OpenStreetMap (Nominatim). Solo envía el texto del lugar. Acotado a la Región Metropolitana.',
    inputSchema: z.object({
      lugar: z
        .string()
        .describe('Dirección o lugar con comuna, ej. "San José de la Estrella 1000, La Florida"'),
    }),
    execute: async ({ lugar }, { abortSignal }) => {
      try {
        const results = await nominatim(lugar, abortSignal)
        return {
          lugar,
          error: null,
          resultados: results.map((r) => ({
            nombre: r.name || r.display_name.split(',')[0],
            direccion: r.display_name,
            tipo: `${r.category}/${r.type}`,
            lat: Number(r.lat),
            lon: Number(r.lon),
            fuente_url: `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}`,
          })),
        }
      } catch (error) {
        return { lugar, error: String(error), resultados: [] }
      }
    },
  }),

  buscarProyectos: tool({
    description:
      'Busca proyectos con RCA en la RM (SEIA/SMA) por nombre, titular o tipología, y opcionalmente por comuna. Devuelve coordenadas para usar con entornoDePunto.',
    inputSchema: z.object({
      texto: z
        .string()
        .optional()
        .describe('Palabras del nombre, titular o tipología, ej. "data center"'),
      comuna: z.string().optional().describe('Comuna, ej. Quilicura'),
    }),
    execute: async ({ texto, comuna }) => {
      const patterns = (texto ?? '')
        .split(/\s+/)
        .filter((word) => word.length > 2)
        .map((word) => `%${escapeLike(word)}%`)
      const proyectos = await readOnly(
        (sql) => sql<
          {
            nombre: string
            titular: string | null
            tipologia: string | null
            comunas: string | null
            estado_rca: string | null
            fecha_rca: string | null
            inversion_usd: number | null
            lat: number | null
            lon: number | null
            fuente_url: string
          }[]
        >`
          select nombre, coalesce(titular, empresa) as titular, tipologia, comunas, estado_rca,
                 fecha_rca::text, inversion_usd::float8 as inversion_usd, lat, lon, fuente_url
          from public.seia_proyectos
          where true
            ${patterns.length ? sql`and concat_ws(' ', nombre, titular, empresa, tipologia, subtipologia) ilike all (${patterns})` : sql``}
            ${comuna ? sql`and comunas ilike ${`%${escapeLike(comuna)}%`}` : sql``}
          order by fecha_rca desc nulls last
          limit 15`,
      )
      return { texto: texto ?? null, comuna: comuna ?? null, proyectos }
    },
  }),

  entornoDePunto: tool({
    description:
      'Resume qué hay alrededor de un punto en la RM: colegios (con matrícula), salud, paraderos, subestaciones, proyectos con RCA y sancionatorios SMA dentro del radio, más la zona del PRMS y las áreas de riesgo donde cae.',
    inputSchema: z.object({
      lat: z.number().min(-34.5).max(-32.5),
      lon: z.number().min(-71.8).max(-69.7),
      radio_m: z.number().int().min(100).max(5000).default(2000),
      lugar: z.string().optional(),
    }),
    execute: ({ lat, lon, radio_m, lugar }) => surroundings(lat, lon, radio_m, lugar),
  }),

  simularPanel: tool({
    description:
      'Calibración, no proyectos: toma personas reales al azar de una encuesta con microdatos, le pide a un modelo que responda la pregunta como cada una y compara con lo que esas mismas personas respondieron. Con subq (SubQ Snap) o velum (Velum Inkling 2 Mini, sin costo), hasta 40 agentes en paralelo, con probabilidades. Para reacciones a un proyecto usa simularProyecto.',
    inputSchema: z.object({
      encuesta: z.enum(WITH_RESPONSES),
      variable: z.string().describe('Código de la variable, tal como lo devuelve buscarPreguntas'),
      edicion: z.string().optional(),
      modelo: z.enum(['subq', 'velum']).default('subq'),
      agentes: z.number().int().min(1).max(40).default(20),
    }),
    execute: async ({ encuesta, variable, edicion, modelo, agentes }, { abortSignal }) => {
      const survey = SURVEYS[encuesta]
      const responses = survey.responses as string
      const label = modelo === 'subq' ? 'SubQ Snap 1.3' : 'Velum Inkling 2 Mini'
      if (!(await availableSurveys()).includes(encuesta)) {
        return {
          error: `La encuesta ${encuesta} no está disponible en esta base.`,
          modelo: label,
          encuesta,
          variable,
        }
      }
      if (!(modelo === 'subq' ? subqKey() : velumKey())) {
        return {
          error: `Falta la llave de ${label} en el .env.`,
          modelo: label,
          encuesta,
          variable,
        }
      }
      const sample = await readOnly(async (sql) => {
        let edition = edicion?.replace(/\D/g, '') || undefined
        if (!edition && survey.edition) {
          const [latest] = await sql<{ edicion: string | null }[]>`
            select max(${sql(survey.edition)})::text as edicion from public.${sql(responses)}
            where respuestas ? ${variable}`
          edition = latest?.edicion ?? undefined
        }
        const byEdition = (alias: string) =>
          edition && survey.edition
            ? sql`and ${sql(alias)}.${sql(survey.edition)}::text = ${edition}`
            : sql``
        const [meta] = await sql<{ pregunta: string; etiquetas: Labels }[]>`
          select v.pregunta, v.etiquetas from public.${sql(survey.variables)} v
          where v.variable = ${variable} ${byEdition('v')}
          limit 1`
        const rows = await sql<{ perfil: Record<string, unknown>; codigo: string }[]>`
          select to_jsonb(r) - 'respuestas' - 'fuente_url' - 'cargado_en' - 'ponderador' - 'ponderador_comunal'
                 - 'id_persona' - 'id_hogar' - 'folio' - 'encuesta' - 'mes' - 'anio' as perfil,
                 r.respuestas ->> ${variable} as codigo
          from public.${sql(responses)} r
          where r.respuestas ? ${variable} ${byEdition('r')}
          order by random()
          limit ${agentes}`
        return { edition, meta, rows }
      })
      const labels = sample.meta?.etiquetas ?? {}
      const options = Object.values(labels)
      if (!sample.meta || options.length < 2) {
        return {
          error: 'La pregunta no tiene alternativas cerradas para simular.',
          modelo: label,
          encuesta,
          variable,
        }
      }
      const personas: Persona[] = sample.rows.map((row) => ({
        perfil: row.perfil,
        real: labels[row.codigo] ?? row.codigo,
      }))
      const ask = modelo === 'subq' ? askSubq : askVelum
      const results: (AgentAnswer | Error)[] = (
        await Promise.allSettled(
          personas.map((persona) =>
            ask(encuesta, sample.meta!.pregunta, options, persona, { signal: abortSignal }),
          ),
        )
      ).map((r) => (r.status === 'fulfilled' ? r.value : (r.reason as Error)))
      const answered = results.flatMap((r, i) =>
        r instanceof Error ? [] : [{ answer: r, persona: personas[i] }],
      )
      const share = (count: (o: string) => number) =>
        Object.fromEntries(
          options.map((o) => [o, answered.length ? count(o) / answered.length : 0]),
        )
      const simulated = share((o) =>
        answered.reduce(
          (sum, { answer }) =>
            sum +
            (answer.probabilities ? (answer.probabilities[o] ?? 0) : answer.choice === o ? 1 : 0),
          0,
        ),
      )
      const real = share((o) => answered.filter(({ persona }) => persona.real === o).length)
      return {
        error: null,
        modelo: label,
        encuesta,
        variable,
        edicion: sample.edition ?? null,
        pregunta: sample.meta.pregunta,
        agentes: personas.length,
        respondieron: answered.length,
        fallas: results
          .filter((r) => r instanceof Error)
          .map((r) => (r as Error).message)
          .slice(0, 3),
        aciertos: answered.filter(({ answer, persona }) => answer.choice === persona.real).length,
        opciones: options.map((o) => ({ valor: o, simulado: simulated[o], real: real[o] })),
        ejemplos: answered.slice(0, 6).map(({ answer, persona }) => ({
          perfil: Object.entries(persona.perfil)
            .filter(([, v]) => v !== null && v !== '')
            .slice(0, 5)
            .map(([k, v]) => `${k}: ${v}`)
            .join(' · '),
          real: persona.real,
          simulado: answer.choice,
        })),
      }
    },
  }),

  simularProyecto: tool({
    description:
      'Úsala para cualquier «¿qué pasa si…?» sobre un proyecto en la Región Metropolitana. Flujo agéntico tipo paper (arXiv 2506.12078), con cruce de datos reales. Con lat y lon arma el panel por distancia: al frente (0–300 m), el barrio (300 m–1 km), el resto de la comuna y, si das contraste, otra comuna lejana. Cada agente toma vivienda, tenencia y transporte del censo 2024 de una manzana real, edad y educación de una persona de la CASEN 2024 de su comuna y, con valores, las respuestas reales de una persona parecida en las encuestas que elijas (CEP, ENMA, ENUSC, INJUV, EBS). Con valores también calibra el tema: mide si el modelo acierta lo que respondieron personas reales. Una muestra de agentes explica su postura con Haiku. El modelo de agentes (SubQ o Velum) recoge la postura y la hace evolucionar en rondas donde cada agente escucha a gente de su anillo y sus razones. Tarda 1 a 2 minutos con 200 agentes.',
    inputSchema: z.object({
      proyecto: z.string().describe('Descripción breve y factual del proyecto'),
      comuna: z
        .string()
        .describe(
          'Comuna de la Región Metropolitana donde está el proyecto, ej. Quilicura, Providencia o Puente Alto. Si la comuna no tiene datos, la herramienta devuelve la lista de comunas disponibles.',
        ),
      lat: z.number().min(-34.5).max(-32.5).optional(),
      lon: z.number().min(-71.8).max(-69.7).optional(),
      contraste: z
        .string()
        .optional()
        .describe(
          'Otra comuna, lejos del proyecto, para comparar, ej. Puente Alto. Solo con lat y lon.',
        ),
      valores: z
        .array(z.object({ encuesta: z.string(), variable: z.string() }))
        .max(8)
        .optional()
        .describe(
          `Preguntas de encuestas relacionadas con el tema, tal como las devuelve buscarPreguntas (encuesta y código de variable). Solo sirven las de ${CROSS_SURVEYS.join(', ')}: las de otras encuestas se descartan. Ej. para un data center: preocupación por el agua (ENMA), confianza en empresas (CEP). De 2 a 6.`,
        ),
      pregunta: z
        .string()
        .optional()
        .describe('Pregunta exacta a los agentes, si no es «¿apoya o rechaza?»'),
      opciones: z
        .array(z.string())
        .min(2)
        .max(6)
        .optional()
        .describe('Alternativas de la pregunta, si no son las de apoyo y rechazo'),
      agentes: z.number().int().min(10).max(200).default(200),
      rondas: z
        .number()
        .int()
        .min(0)
        .max(5)
        .default(2)
        .describe(
          'Rondas de conversación; la opinión inicial es la ronda 0 y es el resultado principal',
        ),
      etapa: z
        .enum(ETAPAS)
        .optional()
        .describe(
          'Solo para un proyecto inmobiliario: la misma etapa que pasaste a mostrarEdificio. Permite ver el edificio sobre el mapa.',
        ),
      semilla: z
        .number()
        .int()
        .min(1)
        .max(2_147_483_647)
        .optional()
        .describe(
          'Semilla de la red de conversación y del muestreo de vecinos. No fija quiénes son los agentes ni sus respuestas: dos corridas con la misma semilla no son las mismas personas',
        ),
      modelo: z
        .enum(['subq', 'velum'])
        .default('subq')
        .describe(
          'Modelo de los agentes: subq (SubQ Snap) o velum (Velum Inkling 2 Mini, sin costo)',
        ),
    }),
    execute: async function* (
      {
        proyecto,
        comuna,
        lat,
        lon,
        contraste,
        valores,
        pregunta,
        opciones,
        agentes,
        rondas,
        semilla,
        modelo,
        etapa,
      },
      { abortSignal },
    ) {
      if (!agentKey(modelo)) {
        yield {
          error: `Falta ${modelo === 'velum' ? 'VELUM_API_KEY' : 'SUBQ_API_KEY'} en el .env.`,
        }
        return
      }
      try {
        yield* simulateProject({
          proyecto,
          comuna,
          contexto: await projectContext(lat, lon),
          agentes,
          rondas,
          vecinos: 4,
          lat,
          lon,
          contraste,
          valores: valores?.filter((v): v is { encuesta: CrossSurvey; variable: string } =>
            (CROSS_SURVEYS as readonly string[]).includes(v.encuesta),
          ),
          pregunta,
          opciones,
          semilla,
          etapa,
          signal: abortSignal,
          modelo,
        })
      } catch (error) {
        console.warn('simularProyecto failed', String(error).slice(0, 300))
        yield { error: String(error).slice(0, 240) }
      }
    },
    toModelOutput: ({ output }) => ({ type: 'json', value: summarizeForModel(output) }),
  }),

  validarConCasosReales: tool({
    description:
      'Mide qué tan bien predice la simulación: corre simularProyecto sobre consultas y votaciones vecinales reales de Santiago (altura en El Aguilucho, anfiteatro del Parque Bustamante, comercio ambulante en Puente Alto, Jardines de Colón, Parque Los Dominicos) con su pregunta y alternativas reales, y compara con el resultado verdadero. Úsala cuando pregunten por la confiabilidad o la validación. Tarda 1 a 3 minutos.',
    inputSchema: z.object({
      agentes: z.number().int().min(20).max(200).default(100),
      rondas: z.number().int().min(0).max(5).default(2),
      forzar: z.boolean().optional().describe('Ignora la caché reciente y vuelve a correr'),
      modelo: z
        .enum(['subq', 'velum'])
        .default('subq')
        .describe(
          'Modelo de los agentes: subq (SubQ Snap) o velum (Velum Inkling 2 Mini, sin costo)',
        ),
    }),
    execute: async function* ({ agentes, rondas, forzar, modelo }, { abortSignal }) {
      if (!agentKey(modelo)) {
        yield {
          error: `Falta ${modelo === 'velum' ? 'VELUM_API_KEY' : 'SUBQ_API_KEY'} en el .env.`,
        }
        return
      }
      try {
        yield* backtest(projectContext, agentes, rondas, {
          signal: abortSignal,
          force: forzar,
          modelo,
        })
      } catch (error) {
        console.warn('validarConCasosReales failed', String(error).slice(0, 300))
        yield { error: String(error).slice(0, 240) }
      }
    },
    toModelOutput: ({ output }) => ({
      type: 'json',
      value:
        output && 'casos' in output
          ? {
              modelo: output.modelo,
              resumen: {
                casos_evaluados: output.resumen.casos,
                aciertos_opcion_ganadora: output.resumen.aciertos,
                aciertos_solo_agentes_a_menos_de_1km: output.resumen.aciertos_cerca,
                error_medio_en_la_opcion_ganadora_puntos:
                  output.resumen.error_medio === null
                    ? null
                    : Math.round(output.resumen.error_medio * 1000) / 10,
                distancia_media_entre_distribuciones_0_a_1: output.resumen.tvd_media,
              },
              casos: output.casos.map((c) => ({
                caso: c.titulo,
                comuna: c.comuna,
                anio: c.anio,
                real: c.real,
                simulado: c.simulado,
                cerca_1km: c.cerca,
                acierta_ganador: c.acierta,
                error_ganador: c.error_ganador,
                error: c.error,
              })),
            }
          : output,
    }),
  }),

  consultarTabla: tool({
    description:
      'Muestra filas de ejemplo de cualquier tabla del catálogo, sin columnas de geometría. Úsala para explorar datos nuevos, como los de data centers de Quilicura.',
    inputSchema: z.object({
      tabla: z.string().describe('schema.nombre, tal como lo devuelve catalogoDatos'),
      limite: z.number().int().min(1).max(25).default(10),
    }),
    execute: async ({ tabla, limite }) => {
      const [schema, name] = tabla.includes('.') ? tabla.split('.', 2) : ['public', tabla]
      const known = (await listTables()).find((t) => t.schema === schema && t.name === name)
      if (!known) {
        return {
          tabla,
          error: 'La tabla no está en el catálogo.',
          descripcion: null,
          filasTotales: null,
          columnas: [] as string[],
          filas: [] as (string | null)[][],
        }
      }
      return readOnly(async (sql) => {
        const columns = await sql<{ column_name: string }[]>`
          select column_name from information_schema.columns
          where table_schema = ${schema} and table_name = ${name}
            and udt_name not in ('geometry', 'geography') and column_name <> 'geojson'
          order by ordinal_position
          limit 12`
        const names = columns.map((c) => c.column_name)
        const rows = names.length
          ? await sql`select ${sql(names)} from ${sql(schema)}.${sql(name)} limit ${limite}`
          : []
        return {
          tabla: `${schema}.${name}`,
          error: null,
          descripcion: known.description,
          filasTotales: known.rows,
          columnas: names,
          filas: rows.map((row) => names.map((column) => clip(row[column]))),
        }
      })
    },
  }),
  ...placeTools,
  ...fichaTools,
  ...webTools,

  ilustrarProyecto: tool({
    description: `Dibuja en isométrico simple cómo se vería lo que el usuario describe (una plaza, un parque, una cancha, un edificio), con una lámina por alternativa (hasta 3) para compararlas. Ubica piezas en una grilla de ${GRID}×${GRID} celdas (x hacia la derecha, y hacia abajo, desde 0): pasto y caminos de base, y encima solo lo que el usuario nombró. No agregues elementos que no dijo, salvo pasto, caminos, bancas y luminarias de relleno. Una plaza de barrio llena casi toda la grilla.`,
    inputSchema: z.object({
      titulo: z.string().optional(),
      escenas: z.array(escena).min(1).max(3),
    }),
    execute: async ({ titulo, escenas }) => ({ titulo: titulo ?? null, escenas }),
    toModelOutput: ({ output }) => ({
      type: 'text',
      value: `Dibujadas ${output.escenas.length} alternativas: ${output.escenas.map((e) => e.nombre).join(', ')}.`,
    }),
  }),

  mostrar: tool({
    description:
      'Muestra en la respuesta tarjetas visuales armadas con piezas fijas: cifras clave, barras, una dona (partes de un total), una línea (cambio en el tiempo o entre rondas), una matriz (cruce de dos variables, ej. postura por anillo o por edad), citas de agentes, una comparación de dos escenarios o pasos a seguir. Elige el gráfico que mejor cuente el caso y combina dos o tres. Solo con cifras que aparecen en resultados de herramientas de este chat o en la pregunta, y citas copiadas tal cual de las razones de los agentes: lo que no aparezca se descarta. No repitas las barras ni el mapa que ya muestran simularProyecto o distribucionRespuestas.',
    inputSchema: z.object({
      titulo: z.string().optional(),
      bloques: z.array(bloque).min(1).max(4),
    }),
    execute: async ({ titulo, bloques }, { messages }) => ({
      titulo: titulo ?? null,
      ...groundBlocks(bloques, evidenceOf(messages)),
    }),
    toModelOutput: ({ output }) => ({
      type: 'text',
      value: output.descartadas.length
        ? `Mostrado. Se descartaron porque no salen de ninguna herramienta: ${output.descartadas.join('; ')}. No las uses en el texto.`
        : 'Mostrado.',
    }),
  }),

  mostrarEdificio: tool({
    description:
      'Dibuja en isométrico, animado, en qué etapa está un proyecto inmobiliario y, si hay fechas, su historia hito por hito. La etapa sale de datos, nunca la supongas: recepción final → habitado; permiso de edificación sin recepción → en_construccion (o en_blanco / en_verde si una fuente dice que no han empezado o que van en excavación); edificio terminado sin recepción → terminado_sin_recepcion; obras detenidas, RCA anulada, causa o sanción que paraliza → paralizado; solo anteproyecto o venta en blanco → en_blanco. La etapa de hoy es la del hito más reciente: si después de una paralización hay una nueva aprobación o un fallo que la levanta, ya no está paralizado. Cada hito con la fecha tal como sale en fichaDireccion o en la web: los hitos cuyas fechas no salen de una herramienta se descartan.',
    inputSchema: z.object({
      nombre: z.string().describe('Nombre del proyecto o del edificio'),
      direccion: z.string().optional(),
      etapa: z.enum(ETAPAS).describe('Etapa de hoy'),
      por_que: z.string().describe('El dato que decide la etapa, con su fuente, en una línea'),
      pisos: z.number().int().min(1).max(60).optional().describe('Solo si una fuente lo dice'),
      hitos: z.array(hito).max(8).describe('En orden cronológico; vacío si no hay fechas'),
    }),
    execute: async ({ nombre, direccion, etapa, por_que, pisos, hitos }, { messages }) => {
      const evidence = evidenceOf(messages)
      const kept = hitos.filter((h) => proseOk(`${h.fecha} ${h.texto}`, evidence))
      return {
        nombre,
        direccion: direccion ?? null,
        etapa,
        por_que,
        respaldada: proseOk(por_que, evidence),
        pisos: pisos ?? null,
        hitos: kept,
        descartados: hitos.filter((h) => !kept.includes(h)).map((h) => `${h.fecha}: ${h.texto}`),
      }
    },
    toModelOutput: ({ output }) => ({
      type: 'text',
      value: `Dibujado en etapa ${output.etapa}${output.hitos.length ? ` con ${output.hitos.length} hitos` : ''}.${output.descartados.length ? ` Se descartaron porque sus fechas no salen de ninguna herramienta: ${output.descartados.join('; ')}. No las uses en el texto.` : ''}`,
    }),
  }),
}
