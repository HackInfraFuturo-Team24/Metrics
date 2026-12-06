import { tool } from 'ai'
import { z } from 'zod'
import { listTables } from './catalog.server'
import { readOnly } from './db.server'
import {
  askSubq,
  askVelum,
  type AgentAnswer,
  type Persona,
  subqKey,
  velumKey,
} from './agents.server'
import { simulateProject } from './simulation.server'
import { availableSurveys, questionsUnion, SURVEYS } from './surveys.server'

const ACCENTED = 'áéíóúüñÁÉÍÓÚÜÑ'
const PLAIN = 'aeiouunAEIOUUN'
const fold = (text: string) => text.replace(/[áéíóúüñÁÉÍÓÚÜÑ]/g, (c) => PLAIN[ACCENTED.indexOf(c)])

const WITH_RESPONSES = ['CEP', 'ENMA', 'ENUSC', 'INJUV', 'CASEN', 'EBS'] as const

type Labels = Record<string, string> | null

const clip = (value: unknown) => {
  if (value === null || value === undefined) return null
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.length > 140 ? `${text.slice(0, 139)}…` : text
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
        .map((word) => `%${fold(word)}%`)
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
          where translate(pregunta, ${ACCENTED}, ${PLAIN}) ilike all (${patterns.length ? patterns : [`%${fold(texto)}%`]})
          group by encuesta, variable, pregunta
          limit 12`,
      )
      return { texto, preguntas }
    },
  }),

  distribucionRespuestas: tool({
    description:
      'Cómo respondieron las personas reales una pregunta, con el ponderador de la encuesta. Solo encuestas con microdatos (CEP, ENMA, ENUSC, INJUV, CASEN, EBS). ENMA, INJUV y CASEN aceptan filtro por comuna. El campo universo dice a quién representa la muestra.',
    inputSchema: z.object({
      encuesta: z.enum(WITH_RESPONSES),
      variable: z.string().describe('Código de la variable, tal como lo devuelve buscarPreguntas'),
      edicion: z.string().optional().describe('Año, o número de la encuesta CEP'),
      comuna: z.string().optional().describe('Solo para ENMA, INJUV y CASEN'),
    }),
    execute: async ({ encuesta, variable, edicion, comuna }) => {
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
    execute: async ({ lat, lon, lugar }) => {
      const acuiferos = await readOnly(
        (sql) => sql<
          {
            cod_shac: string
            shac: string
            estado: string
            acuifero: string | null
            resolucion_dga: number | null
            fecha_resolucion: string | null
            fuente_url: string
          }[]
        >`
          select cod_shac, shac, estado, acuifero, resolucion_dga, fecha_resolucion::text, fuente_url
          from public.dga_acuiferos
          where extensions.st_contains(geom, extensions.st_setsrid(extensions.st_point(${lon}, ${lat}), 4326))`,
      )
      return { lat, lon, lugar: lugar ?? null, acuiferos }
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
        .map((word) => `%${word}%`)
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
            ${comuna ? sql`and comunas ilike ${`%${comuna}%`}` : sql``}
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
    execute: async ({ lat, lon, radio_m, lugar }) =>
      readOnly(async (sql) => {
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
      }),
  }),

  simularPanel: tool({
    description:
      'Calibración, no proyectos: toma personas reales al azar de una encuesta con microdatos, le pide a un modelo que responda la pregunta como cada una y compara con lo que esas mismas personas respondieron. modelo subq (SubQ Snap): hasta 40 agentes en paralelo, con probabilidades. modelo velum: hasta 8 agentes, uno a la vez. Para reacciones a un proyecto usa simularProyecto.',
    inputSchema: z.object({
      encuesta: z.enum(WITH_RESPONSES),
      variable: z.string().describe('Código de la variable, tal como lo devuelve buscarPreguntas'),
      edicion: z.string().optional(),
      modelo: z.enum(['subq', 'velum']).default('subq'),
      agentes: z.number().int().min(1).max(40).default(20),
    }),
    execute: async ({ encuesta, variable, edicion, modelo, agentes }) => {
      const survey = SURVEYS[encuesta]
      const responses = survey.responses as string
      const label = modelo === 'subq' ? 'SubQ Snap 1.3' : 'Velum Inkling 2 Mini'
      if (!(modelo === 'subq' ? subqKey() : velumKey())) {
        return {
          error: `Falta la llave de ${label} en el .env.`,
          modelo: label,
          encuesta,
          variable,
        }
      }
      const size = modelo === 'velum' ? Math.min(agentes, 8) : agentes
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
          limit ${size}`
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
      const results: (AgentAnswer | Error)[] = []
      if (modelo === 'subq') {
        const settled = await Promise.allSettled(
          personas.map((persona) => ask(encuesta, sample.meta!.pregunta, options, persona)),
        )
        for (const r of settled)
          results.push(r.status === 'fulfilled' ? r.value : (r.reason as Error))
      } else {
        for (const persona of personas) {
          results.push(
            await ask(encuesta, sample.meta.pregunta, options, persona).catch((e: Error) => e),
          )
        }
      }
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
      'Úsala para cualquier «¿qué pasa si…?» sobre un proyecto en una comuna. Flujo agéntico tipo paper (arXiv 2506.12078): arma un panel de vecinos reales de la comuna (CASEN, ponderado), les da el proyecto y su entorno con datos reales, recoge su postura con SubQ y la hace evolucionar en rondas donde cada agente escucha a sus vecinos de una red. Tarda cerca de un minuto con 200 agentes y 5 rondas.',
    inputSchema: z.object({
      proyecto: z.string().describe('Descripción breve y factual del proyecto'),
      comuna: z.string().default('Quilicura'),
      lat: z.number().min(-34.5).max(-32.5).optional(),
      lon: z.number().min(-71.8).max(-69.7).optional(),
      agentes: z.number().int().min(10).max(200).default(200),
      rondas: z.number().int().min(1).max(5).default(5),
    }),
    execute: async ({ proyecto, comuna, lat, lon, agentes, rondas }, options) => {
      if (!subqKey()) return { error: 'Falta SUBQ_API_KEY en el .env.' }
      const facts: string[] = []
      if (lat !== undefined && lon !== undefined) {
        const entorno = (await tools.entornoDePunto.execute!(
          { lat, lon, radio_m: 2000 },
          options,
        )) as {
          capas: {
            capa: string
            total: number
            extra: string | null
            cercanos: { nombre: string; m: number }[]
          }[]
          zonas: { nombre: string | null; uso_preferente: string | null }[]
        }
        for (const c of entorno.capas) {
          const near = c.cercanos[0]
            ? `, el más cercano a ${c.cercanos[0].m} m (${c.cercanos[0].nombre})`
            : ''
          facts.push(`${c.capa} a 2 km: ${c.total}${c.extra ? ` (${c.extra})` : ''}${near}`)
        }
        for (const zona of entorno.zonas)
          facts.push(`Zonificación PRMS: ${zona.nombre ?? zona.uso_preferente}`)
        const agua = (await tools.acuiferoEnPunto.execute!({ lat, lon }, options)) as {
          acuiferos: { shac: string; estado: string }[]
        }
        for (const a of agua.acuiferos) facts.push(`Acuífero ${a.shac}: ${a.estado} según la DGA`)
      }
      return simulateProject({
        proyecto,
        comuna,
        contexto: facts.join('. ') || 'Sin datos de entorno.',
        agentes,
        rondas,
        vecinos: 4,
      })
    },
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
}
