import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { distributionMetrics, pool, query, ROOT, seeded, shuffle, softmax, velumChoiceRaw } from '../lib.mjs'
import { persona, SURVEYS } from './encuestas-fidelidad.mjs'

export const meta = {
  descripcion:
    'Proporciones reales en el prompt: sobre ítems de encuestas-fidelidad, Velum recibe además cómo respondió el resto de la muestra («en la población, X % eligió…», sin la propia persona) y debe ajustar por perfil. Compara contra Velum sin esa información y contra combinar las proporciones después (hibrido-proporciones).',
}

export async function run(args) {
  const n = Number(args.items ?? 2000)
  const dir = join(ROOT, 'runs', 'encuestas-fidelidad')
  const file = join(dir, readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort().at(-1))
  const all = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error)
  const counts = {}
  for (const r of all) {
    const g = (counts[`${r.encuesta}:${r.variable}`] ??= {})
    g[r.real] = (g[r.real] ?? 0) + 1
  }
  const prior = (r) => {
    const g = { ...counts[`${r.encuesta}:${r.variable}`] }
    g[r.real] -= 1
    const total = Object.values(g).reduce((a, b) => a + b, 0)
    return Object.fromEntries(r.opciones.map((o) => [o, ((g[o] ?? 0) + 0.5) / (total + 0.5 * r.opciones.length)]))
  }
  const rows = shuffle(all, seeded(9)).slice(0, n)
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
    const base = profiles[`${r.encuesta}:${r.id}`]
    if (!base) throw new Error('sin perfil')
    const p = prior(r)
    const shares = r.opciones.map((o) => `«${o}» ${Math.round(p[o] * 100)} %`).join(', ')
    const estado = `${base} Dato real: en la muestra de esta encuesta, sin contar a esta persona, respondieron ${shares}. Usa esas proporciones como punto de partida y ajústalas según el perfil.`
    const v = await velumChoiceRaw(estado, r.pregunta, r.opciones, { label: 'prior-en-prompt' })
    return { ...r, velum_lp_prior: v.lp, prior: p }
  })
  const ok = filas.filter((f) => f && !f.error)
  const items = (f) => ok.map((r) => ({ group: `${r.encuesta}:${r.variable}`, w: r.w, real: r.real, p: f(r) }))
  const out = { solo_proporciones_reales: distributionMetrics(items((r) => r.prior)) }
  for (const T of [1, 3, 5, 6]) {
    out[`velum_sin_proporciones_T${T}`] = distributionMetrics(items((r) => softmax(r.velum_lp, T)))
    out[`velum_con_proporciones_en_prompt_T${T}`] = distributionMetrics(items((r) => softmax(r.velum_lp_prior, T)))
  }
  return { resumen: { items: rows.length, respondidos: ok.length, metricas: out }, filas: ok }
}
