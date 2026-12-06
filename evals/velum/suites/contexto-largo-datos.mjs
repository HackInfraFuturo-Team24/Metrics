import { pool, query, round, seeded, shuffle, velum } from '../lib.mjs'

export const meta = {
  descripcion:
    'Contexto largo con datos reales: Velum recibe tablas completas de Supabase como CSV (de ~10 mil a ~800 mil tokens) y responde preguntas de conteo, suma, máximo y búsqueda cuya respuesta exacta sale de SQL. Mide exactitud según el tamaño del contexto y el esfuerzo de razonamiento.',
}

const csv = (rows, cols) =>
  [cols.join(','), ...rows.map((r) => cols.map((c) => String(r[c] ?? '').replaceAll(',', ' ').replaceAll('\n', ' ')).join(','))].join('\n')

async function datasets() {
  const seia = await query(`select id, nombre, comunas as comuna, categoria, anio_cierre as anio, round(inversion_usd)::bigint as inversion_usd, titular from public.seia_proyectos order by id`)
  const paraderos = await query(`select * from public.dtpm_paraderos limit 0`)
  const pcols = Object.keys(paraderos.columns ? Object.fromEntries(paraderos.columns.map((c) => [c.name, 1])) : {})
  const keep = pcols.filter((c) => !/geom|fuente|cargado/.test(c))
  const par = await query(`select ${keep.map((c) => `"${c}"`).join(', ')} from public.dtpm_paraderos order by 1`)
  const colegios = await query(`select * from public.mineduc_colegios limit 0`)
  const ccols = colegios.columns.map((c) => c.name).filter((c) => !/geom|fuente|cargado/.test(c))
  const col = await query(`select ${ccols.map((c) => `"${c}"`).join(', ')} from public.mineduc_colegios order by 1`)
  return { seia: { rows: seia, cols: Object.keys(seia[0]) }, paraderos: { rows: par, cols: keep }, colegios: { rows: col, cols: ccols } }
}

function questionsFor(name, rows, cols, rand) {
  const qs = []
  const byKey = (k) => {
    const m = {}
    for (const r of rows) if (r[k] != null && r[k] !== '') m[r[k]] = (m[r[k]] ?? 0) + 1
    return m
  }
  const textCols = cols.filter((c) => rows.some((r) => typeof r[c] === 'string') && Object.keys(byKey(c)).length > 3 && Object.keys(byKey(c)).length < rows.length / 3)
  const numCols = cols.filter((c) => rows.filter((r) => r[c] != null && r[c] !== '' && !Number.isNaN(Number(r[c]))).length > rows.length * 0.8 && !/^id|cod|rbd|cut|lat|lon/i.test(c))
  for (const k of shuffle(textCols, rand).slice(0, 3)) {
    const counts = Object.entries(byKey(k))
    for (const [value, n] of shuffle(counts, rand).slice(0, 2)) qs.push({ tipo: 'conteo', pregunta: `¿Cuántas filas tienen ${k} = «${value}»? Responde solo el número.`, respuesta: n })
    const [top] = counts.sort((a, b) => b[1] - a[1])
    qs.push({ tipo: 'moda', pregunta: `¿Qué valor de ${k} aparece en más filas? Responde solo el valor.`, respuesta: top[0] })
  }
  for (const k of shuffle(numCols, rand).slice(0, 2)) {
    const vals = rows.map((r) => Number(r[k])).filter((x) => !Number.isNaN(x))
    qs.push({ tipo: 'maximo', pregunta: `¿Cuál es el valor máximo de ${k}? Responde solo el número.`, respuesta: Math.max(...vals) })
    if (textCols[0]) {
      const v = Object.keys(byKey(textCols[0]))[0]
      const sub = rows.filter((r) => r[textCols[0]] === v).map((r) => Number(r[k])).filter((x) => !Number.isNaN(x))
      qs.push({ tipo: 'suma_filtrada', pregunta: `Suma ${k} de las filas con ${textCols[0]} = «${v}». Responde solo el número.`, respuesta: sub.reduce((a, b) => a + b, 0) })
    }
  }
  const needle = rows[Math.floor(rand() * rows.length)]
  const [idc, other] = [cols[0], cols.find((c) => c !== cols[0] && typeof needle[c] === 'string' && needle[c])]
  if (other) qs.push({ tipo: 'aguja', pregunta: `¿Qué ${other} tiene la fila con ${idc} = ${needle[idc]}? Responde solo el valor.`, respuesta: needle[other] })
  qs.push({ tipo: 'total_filas', pregunta: '¿Cuántas filas de datos tiene la tabla (sin contar el encabezado)? Responde solo el número.', respuesta: rows.length })
  return qs.map((q) => ({ ...q, dataset: name }))
}

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[«»"'.]/g, '').trim()
function score(q, text) {
  const t = String(text ?? '').trim()
  if (typeof q.respuesta === 'number') {
    const nums = (t.replaceAll('.', '').replaceAll(',', '.').match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    const x = nums.at(-1)
    if (x == null) return { exacto: 0, error_relativo: null }
    return { exacto: Math.abs(x - q.respuesta) <= Math.max(0.5, Math.abs(q.respuesta) * 1e-6) ? 1 : 0, error_relativo: Math.abs(x - q.respuesta) / Math.max(1, Math.abs(q.respuesta)) }
  }
  return { exacto: norm(t).includes(norm(q.respuesta)) && norm(t).length <= norm(q.respuesta).length + 40 ? 1 : 0, error_relativo: null }
}

export async function run(args) {
  const efforts = (args.esfuerzos ?? 'none,medium').split(',')
  const fractions = (args.fracciones ?? '0.02,0.1,0.3,1').split(',').map(Number)
  const rand = seeded(5)
  const data = await datasets()
  const jobs = []
  for (const [name, d] of Object.entries(data))
    for (const f of fractions) {
      const rows = d.rows.slice(0, Math.max(50, Math.round(d.rows.length * f)))
      const table = csv(rows, d.cols)
      for (const q of questionsFor(name, rows, d.cols, rand)) for (const effort of efforts) jobs.push({ ...q, fraccion: f, filas: rows.length, caracteres: table.length, table, effort })
    }
  console.log(`[contexto-largo-datos] ${jobs.length} llamadas, hasta ${Math.max(...jobs.map((j) => j.caracteres))} caracteres`)
  const filas = await pool(jobs, 12, async (j) => {
    const t0 = Date.now()
    const d = await velum(
      {
        max_tokens: j.effort === 'none' ? 300 : 32000,
        reasoning_effort: j.effort,
        messages: [
          { role: 'system', content: 'Respondes preguntas sobre la tabla CSV que te entregan. Cuenta con cuidado. Responde solo lo que se pide.' },
          { role: 'user', content: `Tabla ${j.dataset} (${j.cols ?? ''}):\n${j.table}\n\nPregunta: ${j.pregunta}` },
        ],
      },
      { label: `ctx-${j.dataset}-${j.effort}` },
    )
    const text = d.choices[0].message.content
    return { dataset: j.dataset, tipo: j.tipo, fraccion: j.fraccion, filas: j.filas, caracteres: j.caracteres, effort: j.effort, tokens_entrada: d.usage?.prompt_tokens, ms: Date.now() - t0, pregunta: j.pregunta, esperado: j.respuesta, respuesta: text, finish: d.choices[0].finish_reason, ...score(j, text) }
  })
  const ok = filas.filter((f) => f && !f.error)
  const group = (keyFn) => {
    const g = {}
    for (const r of ok) {
      const k = keyFn(r)
      ;(g[k] ??= []).push(r)
    }
    return Object.fromEntries(
      Object.entries(g).map(([k, rs]) => [k, { n: rs.length, exactas: round(rs.reduce((s, r) => s + r.exacto, 0) / rs.length, 3), tokens_entrada_medio: Math.round(rs.reduce((s, r) => s + (r.tokens_entrada ?? 0), 0) / rs.length), contenido_nulo: rs.filter((r) => r.respuesta == null).length }]),
    )
  }
  return {
    resumen: {
      llamadas: jobs.length,
      respondidas: ok.length,
      fallidas: filas.length - ok.length,
      errores: filas.filter((f) => f?.error).slice(0, 5).map((f) => f.error),
      max_tokens_entrada_aceptado: Math.max(0, ...ok.map((r) => r.tokens_entrada ?? 0)),
      por_esfuerzo_y_tamano: group((r) => `${r.effort} · ${r.fraccion === 1 ? 'tabla completa' : `${r.fraccion * 100}%`}`),
      por_tipo_de_pregunta: group((r) => `${r.effort} · ${r.tipo}`),
      por_tabla: group((r) => `${r.dataset} (${data[r.dataset].rows.length} filas)`),
    },
    filas: ok.map(({ table, ...r }) => r),
  }
}
