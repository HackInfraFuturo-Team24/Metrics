import { join } from 'node:path'
import { pool } from '../lib.mjs'
import { avg, complete, DATA, efforts, lastPythonBlock, rate, readJsonl, runPython, summarizeBy } from './_common.mjs'

export const meta = { descripcion: 'HumanEval (openai/human-eval, 164 problemas): pass@1 ejecutando los tests oficiales, por reasoning_effort' }

export async function run(args) {
  const problems = readJsonl(join(DATA, 'humaneval', 'HumanEval.jsonl')).slice(0, Number(args.limit ?? 164))
  const jobs = efforts(args, 'none,low,medium,high').flatMap((effort) => problems.map((p) => ({ p, effort })))
  const filas = await pool(jobs, Number(args.concurrency ?? 24), async ({ p, effort }) => {
    let r
    try {
      r = await complete(
      [
        {
          role: 'user',
          content: `Complete the following Python function. Return the full function (with its signature and any imports it needs) in a single \`\`\`python code block.\n\n\`\`\`python\n${p.prompt}\`\`\``,
        },
      ],
      { effort, label: `humaneval-${effort}` },
      )
    } catch (e) {
      return { task: p.task_id, effort, api_error: String(e.message).slice(0, 200), pasa: false }
    }
    const code = lastPythonBlock(r.text)
    if (!code) return { task: p.task_id, effort, extraido: false, pasa: false, finish: r.finish, ms: r.ms, tokens_salida: r.usage.completion_tokens }
    const program = `${p.prompt}\n${code}\n\n${p.test}\ncheck(${p.entry_point})\n`
    const exec = await runPython(program)
    return { task: p.task_id, effort, extraido: true, pasa: exec.ok, timeout: exec.timeout, error: exec.err?.slice(-160) ?? null, finish: r.finish, ms: r.ms, tokens_salida: r.usage.completion_tokens }
  })
  const resumen = summarizeBy(filas, 'effort', {
    pass_at_1: (rs) => rate(rs, (r) => r.pasa),
    sin_codigo: (rs) => rs.filter((r) => r.extraido === false).length,
    cortadas_por_largo: (rs) => rs.filter((r) => r.finish === 'length').length,
    fallas_api: (rs) => rs.filter((r) => r.api_error).length,
    pass_at_1_sin_fallas_api: (rs) => rate(rs.filter((r) => !r.api_error), (r) => r.pasa),
    latencia_media_ms: (rs) => avg(rs, (r) => r.ms),
    tokens_salida_medios: (rs) => avg(rs, (r) => r.tokens_salida),
  })
  return { resumen: { problemas: problems.length, por_esfuerzo: resumen }, filas }
}
