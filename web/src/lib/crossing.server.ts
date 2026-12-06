import type postgres from 'postgres'
import { subqChoice } from './agents.server'
import { readOnly } from './db.server'

export const CROSS_SURVEYS = ['CEP', 'ENMA', 'ENUSC', 'INJUV', 'EBS', 'CASEN'] as const
export type CrossSurvey = (typeof CROSS_SURVEYS)[number]

type Spec = {
  table: string
  variables: string
  edition: string
  rm: [column: string, value: string | number] | null
  comuna: string | null
  sexo: string | null
  edad: string | null
  tramo: string | null
  nivel: string | null
  label: (edition: string) => string
}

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
    label: (e) => `CASEN ${e}`,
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
    select r.id_persona::text as id_persona, r.${sql(spec.edition)}::text as edicion,
           lower(translate(${col(spec.comuna)}::text, ${ACCENTED}, ${PLAIN})) as comuna,
           ${col(spec.comuna)}::text as comuna_texto, ${col(spec.sexo)}::text as sexo,
           ${ageMin} as emin, ${ageMax} as emax, ${nivel} as nivel,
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
}

// Each agent inherits the answers of one real respondent per survey: same comuna when the survey has it, then sex, age and education.
export async function matchValues(valores: Valor[], targets: Target[]) {
  const bySurvey = new Map<CrossSurvey, string[]>()
  for (const v of valores)
    bySurvey.set(v.encuesta, [...(bySurvey.get(v.encuesta) ?? []), v.variable])
  const answers: Answer[][] = targets.map(() => [])
  for (const [survey, variables] of bySurvey) {
    const spec = SPECS[survey]
    const keys = new Map<string, number[]>()
    targets.forEach((t, i) => {
      const key = JSON.stringify([foldComuna(t.comuna), t.sexo, t.edad, t.nivel])
      keys.set(key, [...(keys.get(key) ?? []), i])
    })
    const groups = [...keys.values()]
    const rows = await readOnly(
      (sql) => sql<{ g: number; valores: Answer[] | null }[]>`
        with r as materialized (
          select * from (${respondents(sql, spec)}) a
          where exists (select 1 from jsonb_array_elements_text(${sql.json(variables)}) as y(var) where a.respuestas ? y.var)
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
                k: list.length,
              }
            }),
          )}) as t(g int, comuna text, sexo text, edad int, nivel text, k int)
        )
        select t.g,
               (select jsonb_agg(jsonb_build_object(
                         'encuesta', ${spec.label('')} || m.edicion,
                         'pregunta', v.pregunta,
                         'respuesta', coalesce(v.etiquetas ->> (m.respuestas ->> x.var), m.respuestas ->> x.var)))
                from jsonb_array_elements_text(${sql.json(variables)}) as x(var)
                join public.${sql(spec.variables)} v
                  on v.variable = x.var and v.${sql(spec.edition)}::text = m.edicion
                where m.respuestas ? x.var) as valores
        from t
        cross join lateral (
          select r.* from r
          order by (coalesce(r.comuna = t.comuna, false))::int * 3
                 + (coalesce(r.sexo = t.sexo, false))::int * 2
                 + (coalesce(t.edad between r.emin and r.emax, false))::int * 2
                 + (coalesce(r.nivel = t.nivel, false))::int desc,
                   -ln(random()) / r.ponderador
          limit t.k
        ) m`,
    )
    const byGroup = new Map<number, (Answer[] | null)[]>()
    for (const row of rows) byGroup.set(row.g, [...(byGroup.get(row.g) ?? []), row.valores])
    groups.forEach((list, g) => {
      const found = byGroup.get(g) ?? []
      list.forEach((agent, j) => answers[agent].push(...(found[j] ?? [])))
    })
  }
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
  size = 50,
): Promise<Calibration | null> {
  const spec = SPECS[valor.encuesta]
  const sample = await readOnly(async (sql) => {
    const [meta] = await sql<
      { pregunta: string; etiquetas: Record<string, string> | null; edicion: string }[]
    >`
      select v.pregunta, v.etiquetas, v.${sql(spec.edition)}::text as edicion
      from public.${sql(spec.variables)} v where v.variable = ${valor.variable}
      order by v.${sql(spec.edition)} desc limit 1`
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
              join public.${sql(spec.variables)} v on v.variable = x.var and v.${sql(spec.edition)}::text = r.edicion
              where r.respuestas ? x.var) as otras
      from r
      where r.respuestas ? ${valor.variable} and r.edicion = ${meta.edicion}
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
  if (!people.length) return null
  const profile = (p: (typeof people)[number]) =>
    [
      p.sexo,
      p.edad_texto,
      p.comuna_texto ? `vive en ${p.comuna_texto}` : 'vive en la Región Metropolitana',
      p.nivel ? `educación ${p.nivel}` : null,
    ]
      .filter(Boolean)
      .join(', ')
  const ask = (state: string) => subqChoice(state, sample.meta.pregunta, options).catch(() => null)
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
