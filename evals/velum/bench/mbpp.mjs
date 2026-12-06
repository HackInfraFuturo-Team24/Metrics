import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pool } from '../lib.mjs'
import { avg, complete, DATA, efforts, lastPythonBlock, rate, runPython, summarizeBy } from './_common.mjs'

export const meta = { descripcion: 'MBPP sanitized, split de test (task_id 11–510): pass@1 ejecutando los asserts oficiales, por reasoning_effort' }

export async function run(args) {
  const all = JSON.parse(readFileSync(join(DATA, 'mbpp', 'sanitized-mbpp.json'), 'utf8'))
  const problems = all.filter((p) => p.task_id >= 11 && p.task_id <= 510).slice(0, Number(args.limit ?? 1000))
  const jobs = efforts(args, 'none,medium').flatMap((effort) => problems.map((p) => ({ p, effort })))
  const filas = await pool(jobs, Number(args.concurrency ?? 24), async ({ p, effort }) => {
    let r
    try {
      r = await complete(
        [
          {
            role: 'user',
            content: `${p.prompt}\nYour code must pass these tests:\n${p.test_list.join('\n')}\nReturn only the solution in a single \`\`\`python code block.`,
          },
        ],
        { effort, label: `mbpp-${effort}` },
      )
    } catch (e) {
      return { task: p.task_id, effort, api_error: String(e.message).slice(0, 200), pasa: false }
    }
    const code = lastPythonBlock(r.text)
    if (!code) return { task: p.task_id, effort, extraido: false, pasa: false, finish: r.finish, ms: r.ms }
    const program = `${(p.test_imports ?? []).join('\n')}\n${code}\n\n${p.test_list.join('\n')}\n`
    const exec = await runPython(program)
    return { task: p.task_id, effort, extraido: true, pasa: exec.ok, timeout: exec.timeout, error: exec.err?.slice(-160) ?? null, finish: r.finish, ms: r.ms, tokens_salida: r.usage.completion_tokens }
  })
  const resumen = summarizeBy(filas, 'effort', {
    pass_at_1: (rs) => rate(rs, (r) => r.pasa),
    sin_codigo: (rs) => rs.filter((r) => r.extraido === false).length,
    cortadas_por_largo: (rs) => rs.filter((r) => r.finish === 'length').length,
    fallas_api: (rs) => rs.filter((r) => r.api_error).length,
    latencia_media_ms: (rs) => avg(rs, (r) => r.ms),
    tokens_salida_medios: (rs) => avg(rs, (r) => r.tokens_salida),
  })
  return { resumen: { problemas: problems.length, por_esfuerzo: resumen }, filas }
}
