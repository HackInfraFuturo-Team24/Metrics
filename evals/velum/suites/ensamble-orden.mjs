import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { distributionMetrics, pool, query, ROOT, seeded, shuffle, softmax, velumChoiceRaw } from '../lib.mjs'
import { persona, SURVEYS } from './encuestas-fidelidad.mjs'

export const meta = {
  descripcion:
    'Corrige el sesgo de posición: sobre ítems de encuestas-fidelidad (respuesta real conocida), pregunta de nuevo a Velum con las alternativas en orden inverso y promedia los logprobs de ambos órdenes. Compara acierto y log loss contra el orden original solo.',
}

export async function run(args) {
  const n = Number(args.items ?? 2000)
  const dir = join(ROOT, 'runs', 'encuestas-fidelidad')
  const file = join(dir, readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort().at(-1))
  const rows = shuffle(readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error), seeded(3)).slice(0, n)
  const profiles = {}
  for (const name of [...new Set(rows.map((r) => r.encuesta))]) {
    const s = SURVEYS[name]
    const ids = [...new Set(rows.filter((r) => r.encuesta === name).map((r) => r.id))]
    const people = await query(
      `select id_persona::text as id, ${s.perfil.map((c) => `${c}::text as ${c}`).join(', ')} from public.${s.respuestas} where ${s.edicion}::text = $1 and id_persona::text = any($2)`,
      [s.valor, ids],
    )
    for (const p of people) profiles[`${name}:${p.id}`] = persona(name, p, s.perfil)
  }
  const filas = await pool(rows, 64, async (r) => {
    const estado = profiles[`${r.encuesta}:${r.id}`]
    if (!estado) throw new Error('sin perfil')
    const rev = await velumChoiceRaw(estado, r.pregunta, r.opciones, { label: 'orden-inverso', order: [...r.opciones].reverse() })
    return { ...r, velum_lp_inverso: rev.lp }
  })
  const ok = filas.filter((f) => f && !f.error)
  const items = (f) => ok.map((r) => ({ group: `${r.encuesta}:${r.variable}`, w: r.w, real: r.real, p: f(r) }))
  const avg = (r) => Object.fromEntries(r.opciones.map((o) => [o, (r.velum_lp[o] + r.velum_lp_inverso[o]) / 2]))
  const out = {}
  for (const T of [1, 5, 6]) {
    out[`orden_original_T${T}`] = distributionMetrics(items((r) => softmax(r.velum_lp, T)))
    out[`orden_inverso_T${T}`] = distributionMetrics(items((r) => softmax(r.velum_lp_inverso, T)))
    out[`promedio_de_ambos_T${T}`] = distributionMetrics(items((r) => softmax(avg(r), T)))
  }
  const top = (lp) => Object.entries(lp).sort((a, b) => b[1] - a[1])[0][0]
  return {
    resumen: {
      items: rows.length,
      respondidos: ok.length,
      cambia_la_opcion_ganadora: ok.filter((r) => top(r.velum_lp) !== top(r.velum_lp_inverso)).length / (ok.length || 1),
      metricas: out,
    },
    filas: ok,
  }
}
