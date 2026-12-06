// Uso: node evals/velum/report.mjs → escribe evals/velum/REPORT.md con el último resultado de cada suite.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const fmt = (v) => (v == null ? '—' : typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('es-CL') : v.toFixed(3)) : Array.isArray(v) ? v.join(', ') : String(v))
const isScalar = (v) => v == null || typeof v !== 'object' || Array.isArray(v)

function render(obj, depth = 3) {
  const lines = []
  const scalars = Object.entries(obj).filter(([, v]) => isScalar(v))
  if (scalars.length) lines.push(...scalars.map(([k, v]) => `- **${k}**: ${fmt(v)}`), '')
  for (const [k, v] of Object.entries(obj).filter(([, v]) => !isScalar(v))) {
    const rows = Object.entries(v)
    if (rows.length && rows.every(([, r]) => r && typeof r === 'object' && !Array.isArray(r) && Object.values(r).every(isScalar))) {
      const cols = [...new Set(rows.flatMap(([, r]) => Object.keys(r)))]
      lines.push(`${'#'.repeat(depth)} ${k}`, '', `| | ${cols.join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`)
      for (const [name, r] of rows) lines.push(`| ${name} | ${cols.map((c) => fmt(r[c])).join(' | ')} |`)
      lines.push('')
    } else if (Object.values(v).every(isScalar)) {
      lines.push(`${'#'.repeat(depth)} ${k}`, '', ...Object.entries(v).map(([a, b]) => `- ${a}: ${fmt(b)}`), '')
    } else {
      lines.push(`${'#'.repeat(depth)} ${k}`, '', render(v, Math.min(depth + 1, 6)))
    }
  }
  return lines.join('\n')
}

function telemetry() {
  const file = join(ROOT, 'runs', '_telemetry.jsonl')
  if (!existsSync(file)) return ''
  const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const ok = rows.filter((r) => r.ok)
  const ms = ok.map((r) => r.ms).sort((a, b) => a - b)
  const q = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))]
  const sum = (k) => ok.reduce((s, r) => s + (r[k] ?? 0), 0)
  const byMinute = {}
  for (const r of ok) byMinute[Math.floor(r.at / 60000)] = (byMinute[Math.floor(r.at / 60000)] ?? 0) + 1
  const perMin = Object.values(byMinute).sort((a, b) => b - a)
  const errors = {}
  for (const r of rows.filter((x) => !x.ok)) errors[`${r.status}: ${String(r.error ?? '').slice(0, 80)}`] = (errors[`${r.status}: ${String(r.error ?? '').slice(0, 80)}`] ?? 0) + 1
  const span = (Math.max(...rows.map((r) => r.at)) - Math.min(...rows.map((r) => r.at))) / 3600000
  return [
    '## Uso de la API (todas las suites)',
    '',
    `- Llamadas registradas: ${fmt(rows.length)} (exitosas ${fmt(ok.length)}, fallidas ${fmt(rows.length - ok.length)}) en ${span.toFixed(1)} h`,
    `- Reintentos por 429/5xx: ${fmt(rows.reduce((s, r) => s + r.attempts - 1, 0))}`,
    `- Llamadas exitosas por minuto: máximo ${fmt(perMin[0])}, mediana de los minutos activos ${fmt(perMin[Math.floor(perMin.length / 2)])}`,
    `- Latencia de extremo a extremo con reintentos (ms): p50 ${fmt(q(0.5))}, p90 ${fmt(q(0.9))}, p99 ${fmt(q(0.99))}`,
    `- Tokens: entrada ${fmt(sum('prompt_tokens'))}, salida ${fmt(sum('completion_tokens'))}, de ellos razonamiento ${fmt(sum('reasoning_tokens'))}`,
    `- Respuestas con content null: ${fmt(ok.filter((r) => r.content_null).length)}; cortadas por max_tokens: ${fmt(ok.filter((r) => r.finish === 'length').length)}`,
    ...(Object.keys(errors).length ? ['', 'Errores finales:', '', ...Object.entries(errors).map(([k, n]) => `- ${n} × ${k}`)] : []),
    '',
  ].join('\n')
}

const sections = []
for (const dir of ['results']) {
  const base = join(ROOT, dir)
  if (!existsSync(base)) continue
  for (const suite of readdirSync(base).sort()) {
    const files = readdirSync(join(base, suite)).filter((f) => f.endsWith('.json')).sort()
    if (!files.length) continue
    const r = JSON.parse(readFileSync(join(base, suite, files.at(-1)), 'utf8'))
    sections.push(
      [`## ${suite}`, '', r.descripcion ?? '', '', `Ejecución ${r.fecha} · modelo ${r.modelo} · ${r.segundos ?? '—'} s · argumentos ${JSON.stringify(r.args ?? {})}`, '', render(r.resumen ?? {}), `Llamadas de esta ejecución: ${fmt(r.telemetria?.llamadas)}, latencia p50 ${fmt(r.telemetria?.latencia_ms?.p50)} ms, tokens de entrada ${fmt(r.telemetria?.tokens?.entrada)}.`, ''].join('\n'),
    )
  }
}
const md = [
  '# Evals de Velum (Inkling 2 Mini)',
  '',
  `Generado el ${new Date().toISOString()} con \`node evals/velum/report.mjs\`. Cada sección es la última ejecución de la suite; el historial queda en \`evals/velum/results/\`.`,
  '',
  telemetry(),
  ...sections,
].join('\n')
writeFileSync(join(ROOT, 'REPORT.md'), md)
console.log(`REPORT.md: ${sections.length} suites`)
