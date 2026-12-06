import { anthropic } from '@ai-sdk/anthropic'
import { generateText, Output } from 'ai'
import type postgres from 'postgres'
import { z } from 'zod'
import { subqChoice } from './agents.server'
import { readOnly } from './db.server'
import { limited } from './reasons.server'
import { availableSurveys } from './surveys.server'

export const CROSS_SURVEYS = [
  'CEP',
  'ENMA',
  'ENUSC',
  'INJUV',
  'EBS',
  'CASEN',
  'ENCAVI',
  'MINVU_EP',
  'UDP',
] as const
export type CrossSurvey = (typeof CROSS_SURVEYS)[number]

type Spec = {
  table: string
  variables: string
  edition: string | null
  rm: [column: string, value: string | number] | null
  comuna: string | null
  sexo: string | null
  edad: string | null
  tramo: string | null
  nivel: string | null
  transporte: { variable: string; codes: Record<string, Mode> } | null
  label: (edition: string) => string
}

export type Mode = 'auto' | 'publico' | 'pie' | 'bici'

const SPECS: Record<CrossSurvey, Spec> = {
  CEP: {
    table: 'cep_respuestas',
    variables: 'cep_variables',
    edition: 'encuesta',
    rm: ['region', 'Metropolitana'],
    comuna: null,
    sexo: 'sexo',
    edad: 'edad',
    tramo: null,
    nivel: null,
    transporte: null,
    label: (e) => `CEP N°${e}`,
  },
  ENMA: {
    table: 'enma_respuestas',
    variables: 'enma_variables',
    edition: 'anio',
    rm: ['zona', 'RM'],
    comuna: 'comuna',
    sexo: null,
    edad: null,
    tramo: 'tramo_edad',
    nivel: null,
    transporte: {
      variable: 'P7',
      codes: {
        '1': 'publico',
        '2': 'publico',
        '5': 'publico',
        '3': 'auto',
        '4': 'auto',
        '6': 'bici',
        '7': 'pie',
      },
    },
    label: (e) => `ENMA ${e}`,
  },
  ENUSC: {
    table: 'enusc_respuestas',
    variables: 'enusc_variables',
    edition: 'anio',
    rm: ['region_cod', 13],
    comuna: 'comuna',
    sexo: 'sexo',
    edad: null,
    tramo: 'tramo_edad',
    nivel: 'nivel_educativo',
    transporte: null,
    label: (e) => `ENUSC ${e}`,
  },
  INJUV: {
    table: 'injuv_respuestas',
    variables: 'injuv_variables',
    edition: 'anio',
    rm: ['region_cod', 13],
    comuna: 'comuna',
    sexo: 'sexo',
    edad: 'edad',
    tramo: null,
    nivel: null,
    transporte: null,
    label: (e) => `INJUV ${e}`,
  },
  EBS: {
    table: 'ebs_personas',
    variables: 'ebs_variables',
    edition: 'anio',
    rm: ['region', 'Metropolitana'],
    comuna: null,
    sexo: 'sexo',
    edad: null,
    tramo: 'tramo_edad',
    nivel: 'nivel_educacional',
    transporte: null,
    label: (e) => `EBS ${e}`,
  },
  CASEN: {
    table: 'casen_personas',
    variables: 'casen_variables',
    edition: 'anio',
    rm: null,
    comuna: 'comuna',
    sexo: 'sexo',
    edad: 'edad',
    tramo: null,
    nivel: 'nivel_educacional',
    transporte: null,
    label: (e) => `CASEN ${e}`,
  },
  ENCAVI: {
    table: 'encavi_personas',
    variables: 'encavi_variables',
    edition: 'anio',
    rm: null,
    comuna: 'comuna',
    sexo: 'sexo',
    edad: 'edad',
    tramo: 'tramo_edad',
    nivel: 'nivel_educacional',
    transporte: null,
    label: (e) => `ENCAVI ${e}`,
  },
  MINVU_EP: {
    table: 'minvu_espacio_publico_respuestas',
    variables: 'minvu_espacio_publico_variables',
    edition: null,
    rm: ['ciudad', 'Gran Santiago'],
    comuna: null,
    sexo: 'sexo',
    edad: 'edad',
    tramo: 'tramo_edad',
    nivel: null,
    transporte: null,
    label: () => 'MINVU Espacio Público 2026',
  },
  UDP: {
    table: 'udp_respuestas',
    variables: 'udp_variables',
    edition: 'encuesta',
    rm: ['region_cod', 13],
    comuna: null,
    sexo: 'sexo',
    edad: 'edad',
    tramo: 'tramo_edad',
    nivel: null,
    transporte: null,
    label: (e) => `UDP ${e}`,
  },
}

const ACCENTED = 'áéíóúüñÁÉÍÓÚÜÑ'
const PLAIN = 'aeiouunAEIOUUN'

export const tier = (nivel: string | null | undefined) => {
  if (!nivel) return null
  if (/superior|universit|t[eé]cnic|postgrado/i.test(nivel)) return 'superior'
  if (/media|secundaria/i.test(nivel)) return 'media'
  if (/b[aá]sica|primaria|nunca|sin educ/i.test(nivel)) return 'basica'
  return null
}

const foldComuna = (comuna: string | null | undefined) =>
  comuna ? comuna.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim() : null

function respondents(sql: postgres.TransactionSql, spec: Spec) {
  const col = (name: string | null) => (name ? sql`r.${sql(name)}` : sql`null`)
  const ageMin = spec.edad
    ? sql`r.${sql(spec.edad)}`
    : spec.tramo
      ? sql`coalesce((regexp_match(r.${sql(spec.tramo)}, '(\\d+)'))[1]::int, 0)`
      : sql`0`
  const ageMax = spec.edad
    ? sql`r.${sql(spec.edad)}`
    : spec.tramo
      ? sql`coalesce((regexp_match(r.${sql(spec.tramo)}, '\\d+\\D+(\\d+)'))[1]::int, 110)`
      : sql`110`
  const nivel = spec.nivel
    ? sql`case
        when r.${sql(spec.nivel)} ~* 'superior|universit|t[eé]cnic|postgrado' then 'superior'
        when r.${sql(spec.nivel)} ~* 'media|secundaria' then 'media'
        when r.${sql(spec.nivel)} ~* 'b[aá]sica|primaria|nunca|sin educ' then 'basica' end`
    : sql`null`
  return sql`
    select r.id_persona::text as id_persona,
           ${spec.edition ? sql`r.${sql(spec.edition)}::text` : sql`''::text`} as edicion,
           lower(translate(${col(spec.comuna)}::text, ${ACCENTED}, ${PLAIN})) as comuna,
           ${col(spec.comuna)}::text as comuna_texto, ${col(spec.sexo)}::text as sexo,
           ${ageMin} as emin, ${ageMax} as emax, ${nivel} as nivel,
           ${spec.transporte ? sql`${sql.json(spec.transporte.codes)}::jsonb ->> (r.respuestas ->> ${spec.transporte.variable})` : sql`null`} as transporte,
           ${spec.tramo ? sql`r.${sql(spec.tramo)}::text` : spec.edad ? sql`r.${sql(spec.edad)}::text || ' años'` : sql`null`} as edad_texto,
           greatest(coalesce(r.ponderador, 1), 1e-9) as ponderador, r.respuestas
    from public.${sql(spec.table)} r
    where ${spec.rm ? sql`r.${sql(spec.rm[0])} = ${spec.rm[1]}` : sql`true`}`
}

export type Valor = { encuesta: CrossSurvey; variable: string }
export type Answer = { encuesta: string; pregunta: string; respuesta: string }
export type Target = {
  comuna: string | null
  sexo: string | null
  edad: number | null
  nivel: string | null
  transporte?: Mode | null
}

// Each agent inherits the answers of one real respondent per survey. A respondent who travels like the agent (census) comes first, so the agent's own facts and its inherited answers don't contradict; then comuna, sex, age and education.
export async function matchValues(valores: Valor[], targets: Target[]) {
  const available = new Set(await availableSurveys())
  const bySurvey = new Map<CrossSurvey, string[]>()
  for (const v of valores) {
    if (!available.has(v.encuesta)) continue
    bySurvey.set(v.encuesta, [...(bySurvey.get(v.encuesta) ?? []), v.variable])
  }
  const answers: Answer[][] = targets.map(() => [])
  const failed: string[] = []
  for (const [survey, variables] of bySurvey) {
    const spec = SPECS[survey]
    const keys = new Map<string, number[]>()
    targets.forEach((t, i) => {
      const key = JSON.stringify([
        foldComuna(t.comuna),
        t.sexo,
        t.edad,
        t.nivel,
        spec.transporte ? (t.transporte ?? null) : null,
      ])
      keys.set(key, [...(keys.get(key) ?? []), i])
    })
    const groups = [...keys.values()]
    const targetComunas = [
      ...new Set(targets.map((t) => foldComuna(t.comuna)).filter((c): c is string => Boolean(c))),
    ]
    // Cap candidate pool per survey while keeping matching-comuna respondents first so lateral joins stay under 8s.
    const rows = await readOnly(
      (sql) => sql<{ g: number; valores: Answer[] | null }[]>`
        with asked as materialized (
          select a.* from (${respondents(sql, spec)}) a
          where exists (select 1 from jsonb_array_elements_text(${sql.json(variables)}) as y(var) where a.respuestas ? y.var)
        ),
        latest as (select max(edicion) as edicion from asked),
        r as materialized (
          select a.* from asked a, latest
          where latest.edicion is null or a.edicion = latest.edicion
          order by ${spec.comuna && targetComunas.length ? sql`(a.comuna = any(${targetComunas})) desc,` : sql``} random()
          limit 3500
        ),
        t as (
          select * from jsonb_to_recordset(${sql.json(
            groups.map((list, g) => {
              const t = targets[list[0]]
              return {
                g,
                comuna: foldComuna(t.comuna),
                sexo: t.sexo,
                edad: t.edad,
                nivel: t.nivel,
                transporte: spec.transporte ? (t.transporte ?? null) : null,
                k: list.length,
              }
            }),
          )}) as t(g int, comuna text, sexo text, edad int, nivel text, transporte text, k int)
        )
        select t.g,
               (select jsonb_agg(jsonb_build_object(
                         'encuesta', ${spec.edition ? sql`${spec.label('')} || m.edicion` : sql`${spec.label('')}`},
                         'pregunta', v.pregunta,
                         'respuesta', coalesce(v.etiquetas ->> (m.respuestas ->> x.var), m.respuestas ->> x.var)))
                from jsonb_array_elements_text(${sql.json(variables)}) as x(var)
                join public.${sql(spec.variables)} v
                  on v.variable = x.var ${spec.edition ? sql`and v.${sql(spec.edition)}::text = m.edicion` : sql``}
                where m.respuestas ? x.var) as valores
        from t
        cross join lateral (
          select r.* from r
          order by (coalesce(r.transporte = t.transporte, false))::int * 4
                 + (coalesce(r.comuna = t.comuna, false))::int * 3
                 + (coalesce(r.sexo = t.sexo, false))::int * 2
                 + (coalesce(t.edad between r.emin and r.emax, false))::int * 2
                 + (coalesce(r.nivel = t.nivel, false))::int desc,
                   -ln(random()) / r.ponderador
          limit t.k
        ) m`,
      16,
    ).catch((err: unknown) => {
      failed.push(`${survey}: ${String(err).slice(0, 120)}`)
      return null
    })
    if (!rows) continue
    const byGroup = new Map<number, (Answer[] | null)[]>()
    for (const row of rows) byGroup.set(row.g, [...(byGroup.get(row.g) ?? []), row.valores])
    groups.forEach((list, g) => {
      const found = byGroup.get(g) ?? []
      list.forEach((agent, j) => answers[agent].push(...(found[j] ?? [])))
    })
  }
  // The caller treats a throw as «no survey backing»: agents then reason from their own facts instead of all ending «Sin respaldo».
  if (valores.length && answers.every((a) => a.length === 0))
    throw new Error(
      failed.length
        ? `No se pudo cruzar con las encuestas (${failed.join('; ')})`
        : bySurvey.size
          ? 'Nadie en las encuestas respondió esas preguntas'
          : 'Las encuestas pedidas no están en esta base',
    )
  return answers
}

export type Calibration = {
  encuesta: string
  variable: string
  pregunta: string
  personas: number
  acierto_perfil: number | null
  acierto_con_valores: number | null
  base: number | null
  tvd_perfil: number | null
}

const argmax = (p: Record<string, number>) =>
  Object.entries(p).reduce<[string | null, number]>(
    (best, [k, v]) => (v > best[1] ? [k, v] : best),
    [null, -1],
  )[0]

// Real respondents get the same kind of profile our agents get; if the model cannot recover their real answer, the topic is not reliable.
export async function calibrate(
  valor: Valor,
  others: Valor[],
  size = 80,
  call?: { signal?: AbortSignal; onCall?: () => void; onRetry?: () => void },
): Promise<Calibration | null> {
  if (call?.signal?.aborted) return null
  if (!(await availableSurveys()).includes(valor.encuesta)) return null
  const spec = SPECS[valor.encuesta]
  const sample = await readOnly(async (sql) => {
    const [meta] = await sql<
      { pregunta: string; etiquetas: Record<string, string> | null; edicion: string }[]
    >`
      select v.pregunta, v.etiquetas,
             ${spec.edition ? sql`v.${sql(spec.edition)}::text` : sql`''::text`} as edicion
      from public.${sql(spec.variables)} v where v.variable = ${valor.variable}
      ${spec.edition ? sql`order by v.${sql(spec.edition)} desc` : sql``} limit 1`
    if (!meta) return null
    const rows = await sql<
      {
        comuna_texto: string | null
        sexo: string | null
        edad_texto: string | null
        nivel: string | null
        real: string | null
        otras: Answer[] | null
      }[]
    >`
      with r as (${respondents(sql, spec)})
      select r.comuna_texto, r.sexo, r.edad_texto, r.nivel, r.respuestas ->> ${valor.variable} as real,
             (select jsonb_agg(jsonb_build_object('pregunta', v.pregunta,
                       'respuesta', coalesce(v.etiquetas ->> (r.respuestas ->> x.var), r.respuestas ->> x.var)))
              from jsonb_array_elements_text(${sql.json(others.filter((o) => o.encuesta === valor.encuesta && o.variable !== valor.variable).map((o) => o.variable))}) as x(var)
              join public.${sql(spec.variables)} v on v.variable = x.var ${spec.edition ? sql`and v.${sql(spec.edition)}::text = r.edicion` : sql``}
              where r.respuestas ? x.var) as otras
      from r
      where r.respuestas ? ${valor.variable} ${spec.edition ? sql`and r.edicion = ${meta.edicion}` : sql``}
      order by -ln(random()) / r.ponderador
      limit ${size}`
    return { meta, rows }
  })
  if (!sample) return null
  const labels = sample.meta.etiquetas ?? {}
  const options = [...new Set(Object.values(labels))]
  if (options.length < 2) return null
  const people = sample.rows
    .map((r) => ({ ...r, real: r.real === null ? null : (labels[r.real] ?? r.real) }))
    .filter((r) => r.real && options.includes(r.real))
  // Fewer than 30 respondents cannot tell a real signal from noise.
  if (people.length < 30) return null
  const profile = (p: (typeof people)[number]) =>
    [
      p.sexo,
      p.edad_texto,
      p.comuna_texto ? `vive en ${p.comuna_texto}` : 'vive en la Región Metropolitana',
      p.nivel ? `educación ${p.nivel}` : null,
    ]
      .filter(Boolean)
      .join(', ')
  const ask = (state: string) => {
    call?.onCall?.()
    return subqChoice(state, sample.meta.pregunta, options, {
      signal: call?.signal,
      onRetry: () => call?.onRetry?.(),
    }).catch(() => null)
  }
  const [plain, crossed] = await Promise.all([
    Promise.all(people.map((p) => ask(`Persona de Santiago de Chile. Perfil: ${profile(p)}.`))),
    Promise.all(
      people.map((p) =>
        p.otras?.length
          ? ask(
              `Persona de Santiago de Chile. Perfil: ${profile(p)}. Respondió: ${p.otras.map((o) => `«${o.pregunta}» → ${o.respuesta}`).join('; ')}.`,
            )
          : Promise.resolve(null),
      ),
    ),
  ])
  const hits = (answers: Awaited<ReturnType<typeof ask>>[]) => {
    const scored = answers.flatMap((a, i) =>
      a ? [argmax(a.probabilities) === people[i].real] : [],
    )
    return scored.length ? scored.filter(Boolean).length / scored.length : null
  }
  const realShare = Object.fromEntries(
    options.map((o) => [o, people.filter((p) => p.real === o).length / people.length]),
  )
  const answered = plain.filter((a): a is NonNullable<typeof a> => a !== null)
  const simShare = Object.fromEntries(
    options.map((o) => [
      o,
      answered.reduce((s, a) => s + (a.probabilities[o] ?? 0), 0) / (answered.length || 1),
    ]),
  )
  return {
    encuesta: spec.label(sample.meta.edicion),
    variable: valor.variable,
    pregunta: sample.meta.pregunta,
    personas: people.length,
    acierto_perfil: hits(plain),
    acierto_con_valores: crossed.some(Boolean) ? hits(crossed) : null,
    base: Math.max(...Object.values(realShare)),
    tvd_perfil: answered.length
      ? options.reduce((s, o) => s + Math.abs((realShare[o] ?? 0) - (simShare[o] ?? 0)), 0) / 2
      : null,
  }
}

// The chat picks a few questions and often misses the obvious ones (does this person use the Metro at all?). The
// simulation reads the whole catalog of the crossed surveys and adds the questions whose answers can back a stance.
export async function suggestValores(topic: string, chosen: Valor[], max = 8): Promise<Valor[]> {
  const room = max - chosen.length
  if (room <= 0) return []
  const available = new Set(await availableSurveys())
  const surveys = CROSS_SURVEYS.filter((s) => available.has(s))
  const catalog = await readOnly(async (sql) => {
    const out: { encuesta: CrossSurvey; variable: string; pregunta: string }[] = []
    for (const survey of surveys) {
      const spec = SPECS[survey]
      const rows = spec.edition
        ? await sql<{ variable: string; pregunta: string }[]>`
            select distinct on (variable) variable, pregunta from public.${sql(spec.variables)}
            where pregunta is not null and pregunta <> ''
            order by variable, ${sql(spec.edition)}::text desc`
        : await sql<{ variable: string; pregunta: string }[]>`
            select variable, pregunta from public.${sql(spec.variables)}
            where pregunta is not null and pregunta <> ''
            order by variable`
      out.push(...rows.map((r) => ({ encuesta: survey, ...r })))
    }
    return out
  })
  const taken = new Set(chosen.map((v) => `${v.encuesta}:${v.variable}`))
  const { output } = await limited(() =>
    generateText({
      model: anthropic(process.env.CHAT_MODEL ?? 'claude-haiku-5-5'),
      output: Output.object({
        schema: z.object({ elegidas: z.array(z.number().int()) }),
      }),
      prompt: `Vamos a simular cómo reaccionan personas de Santiago a esto: ${topic}
Cada persona simulada hereda las respuestas de una persona real parecida en estas encuestas. Elige hasta ${room} preguntas cuyas respuestas digan, para una persona concreta, si este cambio la toca y cómo lo vería: si usa lo que cambia, cuánto gasta o tarda, qué opina del tema o de algo muy cercano. Prefiere preguntas sobre su conducta y su situación antes que opiniones generales. No elijas sexo, edad, educación ni comuna. Devuelve solo los números.

${catalog.map((c, i) => `${i}. [${c.encuesta}] ${c.pregunta.slice(0, 140)}`).join('\n')}`,
    }),
  )
  return output.elegidas
    .map((i) => catalog[i])
    .filter((c): c is (typeof catalog)[number] => Boolean(c))
    .filter((c) => !taken.has(`${c.encuesta}:${c.variable}`))
    .slice(0, room)
    .map(({ encuesta, variable }) => ({ encuesta, variable }))
}
