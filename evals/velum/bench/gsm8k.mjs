import { join } from 'node:path'
import { pool } from '../lib.mjs'
import { avg, complete, DATA, efforts, rate, readJsonl, summarizeBy } from './_common.mjs'

export const meta = { descripcion: 'GSM8K test (openai/grade-school-math, 1.319 problemas): exactitud numérica de la respuesta final, por reasoning_effort' }

const num = (s) => {
  const clean = String(s ?? '').replace(/,/g, '').replace(/\$/g, '')
  const m = clean.match(/-?\d+(?:\.\d+)?/g)
  return m ? Number(m[m.length - 1]) : null
}

function extract(text) {
  const t = text ?? ''
  const tagged = t.match(/####\s*([^\n]+)/) ?? t.match(/\\boxed\{([^}]*)\}/) ?? t.match(/(?:final answer|respuesta final|answer)\s*(?:is|es|:)?\s*([^\n]+)/i)
  return num(tagged ? tagged[1] : t)
}

export async function run(args) {
  const problems = readJsonl(join(DATA, 'gsm8k', 'test.jsonl')).slice(0, Number(args.limit ?? 1319))
  const jobs = efforts(args, 'none,low,medium').flatMap((effort) => problems.map((p, i) => ({ p, i, effort })))
  const filas = await pool(jobs, Number(args.concurrency ?? 24), async ({ p, i, effort }) => {
    const gold = num(p.answer.split('####').pop())
    let r
    try {
      r = await complete(
        [{ role: 'user', content: `${p.question}\nSolve it and end your reply with a final line of the form "#### <number>".` }],
        { effort, label: `gsm8k-${effort}` },
      )
    } catch (e) {
      return { i, effort, api_error: String(e.message).slice(0, 200), correcto: false }
    }
    const pred = extract(r.text)
    return { i, effort, gold, pred, correcto: pred !== null && Math.abs(pred - gold) < 1e-6, finish: r.finish, ms: r.ms, tokens_salida: r.usage.completion_tokens, sin_respuesta: pred === null }
  })
  const resumen = summarizeBy(filas, 'effort', {
    exactitud: (rs) => rate(rs, (r) => r.correcto),
    sin_respuesta: (rs) => rs.filter((r) => r.sin_respuesta).length,
    cortadas_por_largo: (rs) => rs.filter((r) => r.finish === 'length').length,
    fallas_api: (rs) => rs.filter((r) => r.api_error).length,
    latencia_media_ms: (rs) => avg(rs, (r) => r.ms),
    tokens_salida_medios: (rs) => avg(rs, (r) => r.tokens_salida),
  })
  return { resumen: { problemas: problems.length, por_esfuerzo: resumen }, filas }
}
