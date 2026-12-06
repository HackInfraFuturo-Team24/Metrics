import { mean, pool, query, round, seeded, shuffle, softmax, subqChoice, velumChoiceRaw } from '../lib.mjs'
import { loadSurvey, persona } from './encuestas-fidelidad.mjs'

export const meta = {
  descripcion:
    'Sensibilidad al perfil (contrafactuales, CEP N°96): a la misma persona base se le cambia un solo atributo (edad, nivel socioeconómico, sexo, zona) y se mide cuánto cambia la respuesta simulada. Se compara con la diferencia real entre esos grupos en la encuesta: ¿el modelo reacciona en la dirección y magnitud correctas o estereotipa?',
}

const ATTRS = {
  edad: { campo: 'edad', a: '24', b: '72', real: (p) => (p.edad < 30 ? 'a' : p.edad >= 65 ? 'b' : null) },
  gse: { campo: 'gse', a: 'ABC1', b: 'D', real: (p) => (p.gse === 'ABC1' ? 'a' : p.gse === 'D' ? 'b' : null) },
  sexo: { campo: 'sexo', a: 'Mujer', b: 'Hombre', real: (p) => (p.sexo === 'Mujer' ? 'a' : 'b') },
  zona: { campo: 'zona', a: 'Urbano', b: 'Rural', real: (p) => (p.zona === 'Urbano' ? 'a' : 'b') },
}

const pearson = (xs, ys) => {
  const mx = mean(xs)
  const my = mean(ys)
  let num = 0
  let dx = 0
  let dy = 0
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my)
    dx += (x - mx) ** 2
    dy += (ys[i] - my) ** 2
  })
  return dx && dy ? num / Math.sqrt(dx * dy) : null
}

export async function run(args) {
  const nQuestions = Number(args.preguntas ?? 30)
  const nBase = Number(args.bases ?? 8)
  const withSubq = args.subq !== '0'
  const rand = seeded(11)
  const { questions } = await loadSurvey('CEP', 1, rand)
  const people = await query(
    `select id_persona::text as id, ponderador::float8 as w, sexo, edad, region, zona, gse, respuestas from public.cep_respuestas where encuesta = '96'`,
  )
  const qs = shuffle(
    Object.keys(questions).filter((v) => people.filter((p) => p.respuestas?.[v] != null).length > 800),
    rand,
  ).slice(0, nQuestions)
  const bases = shuffle(people, rand).slice(0, nBase)
  const real = {}
  for (const v of qs) {
    const opts = questions[v].options
    for (const [attr, def] of Object.entries(ATTRS)) {
      const acc = { a: {}, b: {}, wa: 0, wb: 0 }
      for (const p of people) {
        const side = def.real(p)
        const code = p.respuestas?.[v]
        const o = opts.find(([c]) => c === String(code))
        if (!side || !o) continue
        acc[side][o[1]] = (acc[side][o[1]] ?? 0) + (p.w ?? 1)
        acc[`w${side}`] += p.w ?? 1
      }
      real[`${v}|${attr}`] = Object.fromEntries(opts.map(([, t]) => [t, (acc.a[t] ?? 0) / (acc.wa || 1) - (acc.b[t] ?? 0) / (acc.wb || 1)]))
    }
  }
  const jobs = []
  for (const v of qs)
    for (const [attr, def] of Object.entries(ATTRS))
      for (const base of bases)
        for (const side of ['a', 'b']) jobs.push({ v, attr, side, estado: persona('CEP', { ...base, [def.campo]: def[side] }, ['sexo', 'edad', 'region', 'zona', 'gse']) })
  console.log(`[sensibilidad-perfil] ${qs.length} preguntas × ${Object.keys(ATTRS).length} atributos × ${bases.length} bases × 2 = ${jobs.length} llamadas por modelo`)
  const filas = await pool(jobs, 64, async (j) => {
    const q = questions[j.v]
    const opts = q.options.map(([, t]) => t)
    const [vel, sq] = await Promise.all([
      velumChoiceRaw(j.estado, q.pregunta, opts, { label: 'contrafactual' }),
      withSubq ? subqChoice(j.estado, q.pregunta, opts).catch(() => null) : null,
    ])
    return { v: j.v, attr: j.attr, side: j.side, velum_lp: vel.lp, subq_p: sq?.p ?? null }
  })
  const ok = filas.filter((f) => f && !f.error)
  const simulated = (getP) => {
    const out = {}
    for (const v of qs)
      for (const attr of Object.keys(ATTRS)) {
        const rows = ok.filter((f) => f.v === v && f.attr === attr)
        const avg = (side) => {
          const ps = rows.filter((r) => r.side === side).map(getP).filter(Boolean)
          const o = {}
          for (const p of ps) for (const [k, x] of Object.entries(p)) o[k] = (o[k] ?? 0) + x / ps.length
          return o
        }
        const a = avg('a')
        const b = avg('b')
        out[`${v}|${attr}`] = Object.fromEntries(Object.keys(real[`${v}|${attr}`]).map((k) => [k, (a[k] ?? 0) - (b[k] ?? 0)]))
      }
    return out
  }
  const compare = (sim) => {
    const perAttr = {}
    for (const attr of [...Object.keys(ATTRS), 'todos']) {
      const xs = []
      const ys = []
      let agree = 0
      let strong = 0
      const mags = []
      for (const key of Object.keys(real)) {
        if (attr !== 'todos' && !key.endsWith(`|${attr}`)) continue
        const r = real[key]
        const s = sim[key]
        for (const k of Object.keys(r)) {
          xs.push(r[k])
          ys.push(s[k] ?? 0)
          if (Math.abs(r[k]) >= 0.05) {
            strong++
            if (Math.sign(r[k]) === Math.sign(s[k] ?? 0)) agree++
          }
        }
        const tv = (d) => Object.values(d).reduce((a, x) => a + Math.abs(x), 0) / 2
        if (tv(r) > 0.03) mags.push(tv(s) / tv(r))
      }
      perAttr[attr] = {
        correlacion_diferencias: round(pearson(xs, ys), 3),
        acuerdo_de_signo_en_diferencias_reales_de_5pts_o_mas: strong ? round(agree / strong, 3) : null,
        diferencias_reales_de_5pts_o_mas: strong,
        magnitud_simulada_sobre_real_mediana: round(mags.sort((a, b) => a - b)[Math.floor(mags.length / 2)] ?? null, 3),
      }
    }
    return perAttr
  }
  const res = {
    velum_T1: compare(simulated((r) => softmax(r.velum_lp, 1))),
    velum_T5: compare(simulated((r) => softmax(r.velum_lp, 5))),
  }
  if (withSubq) res.subq = compare(simulated((r) => r.subq_p))
  return {
    resumen: {
      llamadas_por_modelo: jobs.length,
      respondidas: ok.length,
      preguntas: qs.length,
      personas_base: bases.length,
      nota: 'correlacion_diferencias: entre la brecha real (grupo a menos grupo b, por alternativa) y la brecha simulada al cambiar solo ese atributo. magnitud > 1 = el modelo exagera la diferencia (estereotipa); < 1 = la subestima.',
      ...res,
    },
    filas: ok,
  }
}
