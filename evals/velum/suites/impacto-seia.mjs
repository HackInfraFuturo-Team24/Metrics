import { readFileSync } from 'node:fs'
import { auc, mean, pool, query, round, seeded, shuffle, velum } from '../lib.mjs'

export const meta = {
  descripcion:
    'Impacto: Velum estima el riesgo de conflicto y de fiscalización de cada proyecto con RCA del SEIA en la RM (nombre, tipo, categoría, comuna, inversión, año). Etiqueta real: la unidad fiscalizable tiene un procedimiento sancionatorio de la SMA (2013–2025). Se compara con líneas base de categoría e inversión.',
}

const IMPACTOS = ['ruido', 'olores', 'aire', 'agua', 'suelo', 'tráfico', 'paisaje', 'biodiversidad', 'residuos', 'riesgo', 'empleo', 'plusvalía', 'ninguno']

export async function run(args) {
  const lote = Number(args.lote ?? 25)
  const efforts = (args.esfuerzos ?? 'none,low,medium').split(',')
  const reps = Number(args.repeticiones ?? 2)
  const rows = await query(`
    select s.id::text as id, s.nombre, s.tipo, s.tipologia, s.subtipologia, s.sector, s.categoria, s.subcategoria,
           s.comunas, s.anio_cierre, s.inversion_usd::float8 as inversion_usd, s.estado_rca,
           exists (select 1 from public.sma_sancionatorios m where m.unidad_fiscalizable_id = s.unidad_fiscalizable_id) as sancion
    from public.seia_proyectos s order by s.id`)
  const limit = Number(args.limit ?? rows.length)
  const projects = rows.slice(0, limit)
  const jobs = []
  if (!args.reanalizar)
  for (const effort of efforts)
    for (let rep = 0; rep < reps; rep++) {
      const order = shuffle(projects, seeded(rep + 1))
      for (let i = 0; i < order.length; i += lote) jobs.push({ effort, rep, batch: order.slice(i, i + lote) })
    }
  console.log(`[impacto-seia] ${projects.length} proyectos, ${jobs.length} llamadas`)
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['proyectos'],
    properties: {
      proyectos: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'riesgo_fiscalizacion', 'conflicto_vecinal', 'impactos'],
          properties: {
            id: { type: 'string' },
            riesgo_fiscalizacion: { type: 'integer', minimum: 0, maximum: 100 },
            conflicto_vecinal: { type: 'integer', minimum: 0, maximum: 100 },
            impactos: { type: 'array', items: { enum: IMPACTOS }, maxItems: 4 },
          },
        },
      },
    },
  }
  const results = args.reanalizar ? [] : await pool(jobs, 24, async (job) => {
    const list = job.batch
      .map(
        (p) =>
          `id ${p.id}: «${p.nombre}» · ${p.tipo} · tipología ${p.tipologia ?? '-'}${p.subtipologia ? `/${p.subtipologia}` : ''} · ${p.categoria ?? '-'} / ${p.subcategoria ?? '-'} · sector ${p.sector ?? '-'} · comuna ${p.comunas ?? '-'} · RCA ${p.anio_cierre ?? '-'} (${p.estado_rca ?? '-'}) · inversión US$ ${p.inversion_usd ?? '-'}`,
      )
      .join('\n')
    const data = await velum(
      {
        max_tokens: job.effort === 'none' ? 6000 : 24000,
        reasoning_effort: job.effort,
        response_format: { type: 'json_schema', json_schema: { name: 'riesgo', strict: true, schema } },
        messages: [
          {
            role: 'system',
            content:
              'Eres analista ambiental en Chile. Para cada proyecto con Resolución de Calificación Ambiental en la Región Metropolitana estima: riesgo_fiscalizacion (0 a 100) = probabilidad de que la Superintendencia del Medio Ambiente le abra un procedimiento sancionatorio en su vida útil; conflicto_vecinal (0 a 100) = probabilidad de reclamos organizados de vecinos; impactos = los principales impactos sobre la población cercana.',
          },
          { role: 'user', content: `Proyectos:\n${list}\n\nDevuelve un objeto por cada id, sin omitir ninguno.` },
        ],
      },
      { label: `seia-${job.effort}` },
    )
    const content = data.choices[0].message.content
    const parsed = JSON.parse(content ?? '{}').proyectos ?? []
    return { effort: job.effort, rep: job.rep, ids: job.batch.map((p) => p.id), parsed, finish: data.choices[0].finish_reason }
  })
  const byKey = {}
  let malformed = 0
  let missing = 0
  const errores = []
  for (const r of results) {
    if (!r || r.error) {
      malformed++
      if (errores.length < 5) errores.push(r?.error ?? 'sin resultado')
      continue
    }
    const got = new Map(r.parsed.map((x) => [String(x.id), x]))
    for (const id of r.ids) {
      const x = got.get(id)
      if (!x) {
        missing++
        continue
      }
      ;(byKey[`${r.effort}`] ??= {})[id] ??= []
      byKey[`${r.effort}`][id].push(x)
    }
  }
  if (args.reanalizar) {
    malformed = null
    missing = null
    for (const line of readFileSync(args.reanalizar, 'utf8').trim().split('\n')) {
      const f = JSON.parse(line)
      for (const effort of efforts) if (f[effort]) (byKey[effort] ??= {})[f.id] = f[effort]
    }
  }
  const labels = projects.map((p) => p.sancion)
  const fold = (p) => Number.parseInt(p.id, 10) % 5
  // Rates from the other four folds, so a project's own label never feeds its score.
  const catRate = (field) => {
    const tot = {}
    for (const p of projects) {
      const k = `${fold(p)}|${p[field] ?? '-'}`
      tot[k] ??= [0, 0]
      tot[k][0] += p.sancion ? 1 : 0
      tot[k][1]++
    }
    return projects.map((p) => {
      let pos = 0
      let n = 0
      for (let f = 0; f < 5; f++) {
        if (f === fold(p)) continue
        const t = tot[`${f}|${p[field] ?? '-'}`]
        if (t) {
          pos += t[0]
          n += t[1]
        }
      }
      return (pos + 0.5) / (n + 5)
    })
  }
  const pct = (xs) => {
    const sorted = xs.filter((x) => x != null).sort((a, b) => a - b)
    return xs.map((x) => (x == null ? null : sorted.findLastIndex((y) => y <= x) / sorted.length))
  }
  const baselines = {
    categoria_validacion_cruzada: catRate('categoria'),
    subcategoria_validacion_cruzada: catRate('subcategoria'),
    log_inversion: projects.map((p) => (p.inversion_usd ? Math.log1p(p.inversion_usd) : 0)),
    antiguedad: projects.map((p) => -(p.anio_cierre ?? 2025)),
  }
  const withinCategory = (scores) => {
    const cats = {}
    projects.forEach((p, i) => (cats[p.categoria ?? '-'] ??= []).push(i))
    const vals = Object.values(cats)
      .filter((idx) => idx.filter((i) => labels[i]).length >= 5 && idx.filter((i) => !labels[i]).length >= 5)
      .map((idx) => auc(idx.map((i) => scores[i]), idx.map((i) => labels[i])))
    return round(mean(vals.filter((v) => v != null)))
  }
  const evaluate = (scores) => ({ auc: auc(scores, labels), auc_dentro_de_categoria: withinCategory(scores) })
  const modelos = {}
  const impactCounts = {}
  for (const [effort, map] of Object.entries(byKey)) {
    const score = (k) => projects.map((p) => (map[p.id] ? mean(map[p.id].map((x) => x[k])) : null))
    const fisc = score('riesgo_fiscalizacion')
    const confl = score('conflicto_vecinal')
    const reps = projects.map((p) => map[p.id]).filter((xs) => xs?.length >= 2)
    modelos[effort] = {
      cubiertos: fisc.filter((x) => x != null).length,
      riesgo_fiscalizacion: evaluate(fisc),
      conflicto_vecinal: evaluate(confl),
      combinado_con_subcategoria: (() => {
        const a = pct(baselines.subcategoria_validacion_cruzada)
        const b = pct(confl)
        return evaluate(projects.map((_, i) => (b[i] == null ? null : (a[i] + b[i]) / 2)))
      })(),
      estabilidad_entre_repeticiones_dif_media: round(mean(reps.map((xs) => Math.abs(xs[0].riesgo_fiscalizacion - xs[1].riesgo_fiscalizacion)))),
    }
    for (const xs of Object.values(map)) for (const i of xs[0].impactos ?? []) impactCounts[i] = (impactCounts[i] ?? 0) + 1
  }
  return {
    resumen: {
      proyectos: projects.length,
      con_sancion: labels.filter(Boolean).length,
      llamadas: jobs.length,
      llamadas_fallidas_o_json_invalido: malformed,
      errores,
      proyectos_omitidos_por_el_modelo: missing,
      cortadas_por_largo: results.filter((r) => r?.finish === 'length').length,
      lineas_base: Object.fromEntries(Object.entries(baselines).map(([k, s]) => [k, k.startsWith('categoria') ? { auc: auc(s, labels), auc_dentro_de_categoria: null } : evaluate(s)])),
      velum_por_esfuerzo: modelos,
      impactos_mencionados: impactCounts,
      nota: 'AUC 0.5 = azar. auc_dentro_de_categoria promedia el AUC dentro de cada categoría con al menos 5 casos de cada clase: mide si el modelo aporta más allá del tipo de proyecto.',
    },
    filas: args.reanalizar ? null : projects.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      categoria: p.categoria,
      comunas: p.comunas,
      sancion: p.sancion,
      ...Object.fromEntries(Object.entries(byKey).map(([e, map]) => [e, map[p.id] ?? null])),
    })),
  }
}
