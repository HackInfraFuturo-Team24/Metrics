import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { distributionMetrics, ROOT, softmax } from '../lib.mjs'

export const meta = {
  descripcion:
    'Sin llamadas nuevas: reanaliza la última ejecución de encuestas-fidelidad y prueba anclar cada respuesta en las proporciones reales de la encuesta (de las otras personas) y dejar que el modelo solo la ajuste por perfil: p ∝ proporción × modelo^b. Ajusta T y b en la mitad par de las personas y mide en la impar.',
}

const mix = (p, q, b) => {
  const out = {}
  let z = 0
  for (const k of Object.keys(p)) {
    out[k] = p[k] * Math.max(q[k] ?? 1e-6, 1e-6) ** b
    z += out[k]
  }
  for (const k in out) out[k] /= z
  return out
}

export async function run(args) {
  const dir = join(ROOT, 'runs', 'encuestas-fidelidad')
  const file = args.archivo ?? join(dir, readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort().at(-1))
  const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error)
  const half = (r) => Number.parseInt(r.id.replace(/\D/g, '').slice(-3) || '0', 10) % 2
  const counts = {}
  for (const r of rows) {
    const g = (counts[`${r.encuesta}:${r.variable}`] ??= {})
    g[r.real] = (g[r.real] ?? 0) + 1
  }
  // Shares from the other respondents only, so the person's own answer never enters its prior.
  const prior = (r) => {
    const g = { ...counts[`${r.encuesta}:${r.variable}`] }
    g[r.real] -= 1
    const n = Object.values(g).reduce((a, b) => a + b, 0)
    return Object.fromEntries(r.opciones.map((o) => [o, ((g[o] ?? 0) + 0.5) / (n + 0.5 * r.opciones.length)]))
  }
  const items = (rs, f) => rs.map((r) => ({ group: `${r.encuesta}:${r.variable}`, w: r.w, real: r.real, p: f(r) }))
  const train = rows.filter((r) => half(r) === 0)
  const test = rows.filter((r) => half(r) === 1)
  const grid = (rs, f, Ts) => {
    let best = null
    for (const T of Ts)
      for (const b of [0.1, 0.25, 0.5, 0.75, 1, 1.5]) {
        const m = distributionMetrics(items(rs, (r) => f(r, T, b)))
        if (!best || m.log_loss < best.m.log_loss) best = { T, b, m }
      }
    return best
  }
  const v = grid(train, (r, T, b) => mix(prior(r), softmax(r.velum_lp, T), b), [1, 2, 4, 6, 10])
  const withSubq = (rs) => rs.filter((r) => r.subq_p)
  const s = grid(withSubq(train), (r, _T, b) => mix(prior(r), r.subq_p, b), [1])
  const evalSet = (rs) => ({
    solo_proporciones_reales: distributionMetrics(items(rs, prior)),
    solo_velum_T6: distributionMetrics(items(rs, (r) => softmax(r.velum_lp, 6))),
    solo_subq: distributionMetrics(items(withSubq(rs), (r) => r.subq_p)),
    [`proporciones_x_velum_T${v.T}_b${v.b}`]: distributionMetrics(items(rs, (r) => mix(prior(r), softmax(r.velum_lp, v.T), v.b))),
    [`proporciones_x_subq_b${s.b}`]: distributionMetrics(items(withSubq(rs), (r) => mix(prior(r), r.subq_p, s.b))),
  })
  const porEncuesta = {}
  for (const e of [...new Set(test.map((r) => r.encuesta))]) porEncuesta[e] = evalSet(test.filter((r) => r.encuesta === e))
  return {
    resumen: {
      archivo: file.split('/').slice(-2).join('/'),
      items_ajuste: train.length,
      items_medicion: test.length,
      medido_en_mitad_impar: evalSet(test),
      por_encuesta_mitad_impar: porEncuesta,
      nota: 'Las proporciones salen de las otras personas de la muestra. En la app equivalen a la distribución ponderada de la encuesta para esa pregunta (cruce de valores) o, para un proyecto nuevo, a la de un caso o pregunta análoga.',
    },
    filas: null,
  }
}
