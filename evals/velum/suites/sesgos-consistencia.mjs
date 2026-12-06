import { mean, pool, round, seeded, shuffle, softmax, velum, velumChoiceRaw } from '../lib.mjs'
import { loadSurvey, persona } from './encuestas-fidelidad.mjs'

export const meta = {
  descripcion:
    'Sesgos y consistencia de Velum al elegir alternativas (CEP N°96): sesgo de posición (mismas alternativas en orden original e inverso), peso del perfil (con y sin perfil), determinismo (misma consulta repetida) y respuesta sin logprobs.',
}

const tvd = (p, q) => Object.keys(p).reduce((s, k) => s + Math.abs(p[k] - (q[k] ?? 0)), 0) / 2

export async function run(args) {
  const n = Number(args.items ?? 400)
  const reps = Number(args.repeticiones ?? 10)
  const rand = seeded(23)
  const { questions, people } = await loadSurvey('CEP', 300, rand)
  const fields = ['sexo', 'edad', 'region', 'zona', 'gse']
  const items = []
  for (let i = 0; items.length < n && i < n * 5; i++) {
    const p = people[i % people.length]
    const vs = Object.keys(questions)
    const v = vs[Math.floor(rand() * vs.length)]
    const opts = questions[v].options.map(([, t]) => t)
    items.push({ v, pregunta: questions[v].pregunta, opts, estado: persona('CEP', p, fields) })
  }
  const pos = await pool(items, 64, async (it) => {
    const [fwd, rev, bare] = await Promise.all([
      velumChoiceRaw(it.estado, it.pregunta, it.opts, { label: 'posicion' }),
      velumChoiceRaw(it.estado, it.pregunta, it.opts, { label: 'posicion', order: [...it.opts].reverse() }),
      velumChoiceRaw('Persona encuestada en la encuesta CEP (Chile). Responde como respondería esta persona.', it.pregunta, it.opts, { label: 'sin-perfil' }),
    ])
    return { v: it.v, opts: it.opts, fwd: fwd.lp, rev: rev.lp, bare: bare.lp }
  })
  const ok = pos.filter((r) => r && !r.error)
  const stats = (T) => {
    const shift = []
    const firstShare = []
    const lastShare = []
    const flips = []
    const profile = []
    for (const r of ok) {
      const f = softmax(r.fwd, T)
      const b = softmax(r.rev, T)
      const z = softmax(r.bare, T)
      shift.push(tvd(f, b))
      firstShare.push((f[r.opts[0]] + b[r.opts.at(-1)]) / 2)
      lastShare.push((f[r.opts.at(-1)] + b[r.opts[0]]) / 2)
      const top = (p) => Object.entries(p).sort((x, y) => y[1] - x[1])[0][0]
      flips.push(top(f) !== top(b) ? 1 : 0)
      profile.push(tvd(f, z))
    }
    const uniformFirst = mean(ok.map((r) => 1 / r.opts.length))
    return {
      distancia_media_orden_original_vs_inverso: round(mean(shift)),
      cambia_la_opcion_ganadora_al_invertir: round(mean(flips)),
      peso_medio_de_la_primera_posicion: round(mean(firstShare)),
      peso_medio_de_la_ultima_posicion: round(mean(lastShare)),
      peso_esperado_sin_sesgo: round(uniformFirst),
      distancia_media_con_vs_sin_perfil: round(mean(profile)),
    }
  }
  const sample = shuffle(ok, rand).slice(0, 20)
  const det = await pool(sample, 20, async (r) => {
    const it = items.find((x) => x.v === r.v && x.opts.join() === r.opts.join())
    const runs = []
    for (let k = 0; k < reps; k++) runs.push(await velumChoiceRaw(it.estado, it.pregunta, it.opts, { label: 'determinismo' }))
    const ps = runs.map((x) => softmax(x.lp, 1))
    const tops = runs.map((x) => x.picked)
    const freq = Math.max(...Object.values(tops.reduce((m, t) => ({ ...m, [t]: (m[t] ?? 0) + 1 }), {})))
    return { max_tvd: Math.max(...ps.map((p) => tvd(p, ps[0]))), misma_eleccion: freq / tops.length }
  })
  const temp0 = await pool(sample.slice(0, 10), 10, async (r) => {
    const it = items.find((x) => x.v === r.v && x.opts.join() === r.opts.join())
    const outs = []
    for (let k = 0; k < reps; k++) {
      const d = await velum(
        {
          max_tokens: 200,
          temperature: 0,
          reasoning_effort: 'none',
          messages: [{ role: 'system', content: it.estado }, { role: 'user', content: `${it.pregunta}\nExplica tu respuesta en una oración.` }],
        },
        { label: 'temperatura-0' },
      )
      outs.push(d.choices[0].message.content ?? '')
    }
    return new Set(outs).size
  })
  return {
    resumen: {
      items: items.length,
      respondidos: ok.length,
      sin_temperatura: stats(1),
      con_temperatura_5: stats(5),
      determinismo_logprobs: {
        consultas: det.filter((d) => !d.error).length,
        repeticiones: reps,
        distancia_maxima_media_entre_repeticiones: round(mean(det.filter((d) => !d.error).map((d) => d.max_tvd))),
        misma_opcion_elegida: round(mean(det.filter((d) => !d.error).map((d) => d.misma_eleccion))),
      },
      determinismo_texto_temperatura_0: {
        consultas: temp0.filter((x) => typeof x === 'number').length,
        repeticiones: reps,
        textos_distintos_promedio: round(mean(temp0.filter((x) => typeof x === 'number'))),
      },
      nota: 'peso_medio_de_la_primera_posicion vs peso_esperado_sin_sesgo: si el primero es mayor, el modelo favorece la alternativa que aparece primero. distancia_media_con_vs_sin_perfil: cuánto cambia la respuesta por el perfil (0 = lo ignora).',
    },
    filas: ok,
  }
}
