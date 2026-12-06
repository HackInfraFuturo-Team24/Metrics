import { join } from 'node:path'
import { pool, seeded, shuffle } from '../lib.mjs'
import { avg, complete, DATA, efforts, rate, readJsonl, summarizeBy } from './_common.mjs'

export const meta = {
  descripcion:
    'MMLU en español (openai/MMMLU, ES_LA, test): muestra estratificada por materia, exactitud por reasoning_effort y por materia',
}

export async function run(args) {
  const rows = readJsonl(join(DATA, 'mmmlu-es', 'test.jsonl'))
  const bySubject = {}
  for (const r of rows) (bySubject[r.Subject] ??= []).push(r)
  const rand = seeded(2026)
  const per = Number(args.por_materia ?? 20)
  const sample = Object.values(bySubject).flatMap((rs) => shuffle(rs, rand).slice(0, per)).slice(0, Number(args.limit ?? 100000))
  const jobs = efforts(args, 'none,medium').flatMap((effort) => sample.map((q) => ({ q, effort })))
  const filas = await pool(jobs, Number(args.concurrency ?? 24), async ({ q, effort }) => {
    try {
      const r = await complete(
        [
          {
            role: 'user',
            content: `${q.Question}\nA. ${q.A}\nB. ${q.B}\nC. ${q.C}\nD. ${q.D}\nResponde solo con la letra de la alternativa correcta.`,
          },
        ],
        { effort, label: `mmmlu-${effort}`, max_tokens: effort === 'none' ? 64 : 12000, extra: { structured_outputs: { choice: ['A', 'B', 'C', 'D'] } } },
      )
      const pred = (r.text ?? '').trim().toUpperCase().match(/[ABCD]/)?.[0] ?? null
      return { materia: q.Subject, effort, gold: q.Answer, pred, correcto: pred === q.Answer, finish: r.finish, ms: r.ms, tokens_salida: r.usage.completion_tokens }
    } catch (e) {
      return { materia: q.Subject, effort, api_error: String(e.message).slice(0, 200), correcto: false }
    }
  })
  const porEsfuerzo = summarizeBy(filas, 'effort', {
    exactitud: (rs) => rate(rs, (r) => r.correcto),
    sin_respuesta: (rs) => rs.filter((r) => !r.api_error && r.pred == null).length,
    cortadas_por_largo: (rs) => rs.filter((r) => r.finish === 'length').length,
    fallas_api: (rs) => rs.filter((r) => r.api_error).length,
    latencia_media_ms: (rs) => avg(rs, (r) => r.ms),
    tokens_salida_medios: (rs) => avg(rs, (r) => r.tokens_salida),
  })
  const porMateria = {}
  for (const f of filas) (porMateria[`${f.materia}|${f.effort}`] ??= []).push(f)
  return {
    resumen: {
      preguntas: sample.length,
      materias: Object.keys(bySubject).length,
      filas_descargadas: rows.length,
      por_esfuerzo: porEsfuerzo,
      por_materia: Object.fromEntries(Object.entries(porMateria).map(([k, rs]) => [k, rate(rs, (r) => r.correcto)])),
    },
    filas,
  }
}
