import {
  distributionMetrics,
  pool,
  query,
  round,
  seeded,
  shuffle,
  softmax,
  subqChoice,
  velumChoiceRaw,
} from '../lib.mjs'

export const meta = {
  descripcion:
    'Fidelidad de personas: Velum responde preguntas cerradas de encuestas reales como cada persona encuestada (perfil demográfico real) y se compara con lo que esa persona respondió. SubQ Snap en los mismos ítems como referencia.',
}

export const SURVEYS = {
  CEP: { respuestas: 'cep_respuestas', variables: 'cep_variables', edicion: 'encuesta', valor: '96', perfil: ['sexo', 'edad', 'region', 'zona', 'gse'] },
  ENMA: { respuestas: 'enma_respuestas', variables: 'enma_variables', edicion: 'anio', valor: '2018', perfil: ['comuna', 'region', 'nse', 'tramo_edad', 'zona'] },
  ENUSC: { respuestas: 'enusc_respuestas', variables: 'enusc_variables', edicion: 'anio', valor: '2025', perfil: ['comuna', 'tramo_edad', 'sexo', 'nivel_educativo', 'nse'] },
  INJUV: { respuestas: 'injuv_respuestas', variables: 'injuv_variables', edicion: 'anio', valor: '2025', perfil: ['comuna', 'area', 'sexo', 'edad'] },
  EBS: { respuestas: 'ebs_personas', variables: 'ebs_variables', edicion: 'anio', valor: '2023', perfil: ['region', 'area', 'sexo', 'tramo_edad', 'nivel_educacional', 'decil_autonomo'] },
  CASEN: { respuestas: 'casen_personas', variables: 'casen_variables', edicion: 'anio', valor: '2024', perfil: ['comuna', 'area', 'sexo', 'edad', 'nivel_educacional', 'actividad'] },
}
const PROFILE_LIKE = /(^|_)(edad|sexo|comuna|region|zona|nse|gse|tramo|area|encuesta|info_enc|info_hogar|esc_nivel|estado_civil)/

export async function loadSurvey(name, personas, rand) {
  const s = SURVEYS[name]
  const edicionVar = s.edicion === 'encuesta' ? `v.encuesta = $1` : `v.anio::text = $1`
  const vars = await query(
    `select variable, pregunta, etiquetas from public.${s.variables} v where ${edicionVar}`,
    [s.valor],
  ).catch(() => query(`select variable, pregunta, etiquetas from public.${s.variables}`))
  const questions = {}
  for (const v of vars) {
    if (!v.pregunta || PROFILE_LIKE.test(v.variable)) continue
    const pairs = Object.entries(v.etiquetas ?? {}).filter(([c, t]) => t && Number(c) >= 0)
    if (pairs.length < 2 || pairs.length > 12) continue
    const seen = new Set()
    const options = pairs.map(([c, t]) => {
      const label = seen.has(t) ? `${t} (${c})` : t
      seen.add(t)
      return [c, label]
    })
    questions[v.variable] = { pregunta: v.pregunta, options }
  }
  const people = await query(
    `select id_persona::text as id, ponderador::float8 as w, ${s.perfil.map((c) => `${c}::text as ${c}`).join(', ')}, respuestas
     from public.${s.respuestas} where ${s.edicion}::text = $1 order by md5(id_persona::text || 'velum') limit $2`,
    [s.valor, personas],
  )
  return { questions, people: shuffle(people, rand) }
}

export const persona = (name, p, fields) =>
  `Persona encuestada en la encuesta ${name} (Chile). Perfil: ${fields
    .filter((f) => p[f] != null && p[f] !== '')
    .map((f) => `${f.replaceAll('_', ' ')}: ${p[f]}`)
    .join('; ')}. Responde como respondería esta persona.`

export async function run(args) {
  const surveys = (args.encuestas ?? Object.keys(SURVEYS).join(',')).split(',')
  const personas = Number(args.personas ?? 150)
  const perPerson = Number(args.preguntas ?? 8)
  const withSubq = args.subq !== '0'
  const rand = seeded(Number(args.semilla ?? 7))
  const items = []
  for (const name of surveys) {
    const { questions, people } = await loadSurvey(name, personas, rand)
    for (const p of people) {
      const answered = Object.keys(questions).filter((v) => {
        const c = p.respuestas?.[v]
        return c != null && questions[v].options.some(([code]) => code === String(c))
      })
      for (const v of shuffle(answered, rand).slice(0, perPerson)) {
        const q = questions[v]
        items.push({
          encuesta: name,
          id: p.id,
          w: p.w ?? 1,
          variable: v,
          pregunta: q.pregunta,
          opciones: q.options.map(([, t]) => t),
          real: q.options.find(([code]) => code === String(p.respuestas[v]))[1],
          estado: persona(name, p, SURVEYS[name].perfil),
        })
      }
    }
    console.log(`[encuestas-fidelidad] ${name}: ${people.length} personas, ${Object.keys(questions).length} preguntas`)
  }
  console.log(`[encuestas-fidelidad] ${items.length} ítems`)
  const filas = await pool(items, 64, async (it) => {
    const [v, s] = await Promise.all([
      velumChoiceRaw(it.estado, it.pregunta, it.opciones, { label: it.encuesta }),
      withSubq ? subqChoice(it.estado, it.pregunta, it.opciones).catch(() => null) : null,
    ])
    return { ...it, estado: undefined, velum_lp: v.lp, velum_elegida: v.picked, subq_p: s?.p ?? null }
  })
  const ok = filas.filter((f) => f && !f.error)
  const temps = [1, 2, 3, 4, 5, 6, 8, 10]
  const toItems = (rows, f) => rows.map((r) => ({ group: `${r.encuesta}:${r.variable}`, w: r.w, real: r.real, p: f(r) }))
  const fit = (rows) => {
    let best = null
    for (const T of temps) {
      const m = distributionMetrics(toItems(rows, (r) => softmax(r.velum_lp, T)))
      if (!best || m.log_loss < best.m.log_loss) best = { T, m }
    }
    return best.T
  }
  const half = (r) => Number.parseInt(r.id.replace(/\D/g, '').slice(-3) || '0', 10) % 2
  const Tfit = fit(ok.filter((r) => half(r) === 0))
  const report = (rows) => {
    const marg = {}
    for (const r of rows) {
      const g = (marg[`${r.encuesta}:${r.variable}`] ??= {})
      g[r.real] = (g[r.real] ?? 0) + 1
    }
    // Marginal excluding the person itself: what a model would get knowing only the population shares.
    const prior = (r) => {
      const g = { ...marg[`${r.encuesta}:${r.variable}`] }
      g[r.real] -= 1
      const n = Object.values(g).reduce((a, b) => a + b, 0)
      return Object.fromEntries(r.opciones.map((o) => [o, ((g[o] ?? 0) + 0.5) / (n + 0.5 * r.opciones.length)]))
    }
    const out = {
      uniforme: distributionMetrics(toItems(rows, (r) => Object.fromEntries(r.opciones.map((o) => [o, 1 / r.opciones.length])))),
      marginal_poblacional: distributionMetrics(toItems(rows, prior)),
      velum_T1: distributionMetrics(toItems(rows, (r) => softmax(r.velum_lp, 1))),
      velum_T5: distributionMetrics(toItems(rows, (r) => softmax(r.velum_lp, 5))),
      [`velum_T${Tfit}_ajustada`]: distributionMetrics(toItems(rows, (r) => softmax(r.velum_lp, Tfit))),
    }
    const sq = rows.filter((r) => r.subq_p)
    if (sq.length) out.subq = distributionMetrics(toItems(sq, (r) => r.subq_p))
    return out
  }
  const porEncuesta = {}
  for (const name of surveys) porEncuesta[name] = report(ok.filter((r) => r.encuesta === name))
  return {
    resumen: {
      items: items.length,
      respondidos: ok.length,
      fallidos: filas.length - ok.length,
      temperatura_ajustada_en_mitad_par: Tfit,
      nota: 'acierto = la opción más probable coincide con la respuesta real; tvd_media = distancia entre la distribución simulada y la real por pregunta (0 a 1, menor es mejor); marginal_poblacional usa las respuestas de las otras personas de la muestra (techo práctico sin perfil).',
      total_mitad_impar: report(ok.filter((r) => half(r) === 1)),
      total: report(ok),
      por_encuesta: porEncuesta,
      velum_sin_logprobs: ok.filter((r) => Object.values(r.velum_lp).every((x) => x <= -20)).length,
    },
    filas: filas.map((f) => (f?.error ? f : { ...f, velum_lp: Object.fromEntries(Object.entries(f.velum_lp).map(([k, v]) => [k, round(v, 3)])) })),
  }
}
