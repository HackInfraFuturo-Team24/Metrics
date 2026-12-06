// Uso: node evals/velum/run.mjs <suite> [--clave valor ...]
// Suites en suites/<nombre>.mjs y bench/<nombre>.mjs. Cada una exporta meta y run(args) → { resumen, filas }.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { closeDb, ROOT, saveRun, setSuite } from './lib.mjs'

const [name, ...rest] = process.argv.slice(2)
if (!name) throw new Error('Falta el nombre de la suite')
const args = {}
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1]
const file = ['suites', 'bench'].map((d) => join(ROOT, d, `${name}.mjs`)).find((f) => existsSync(f))
if (!file) throw new Error(`No existe la suite ${name}`)
const suite = await import(file)
setSuite(name)
const t0 = Date.now()
console.log(`[${name}] ${suite.meta.descripcion}`)
try {
  const { resumen, filas } = await suite.run(args)
  const saved = saveRun(name, { descripcion: suite.meta.descripcion, args, segundos: Math.round((Date.now() - t0) / 1000), resumen }, filas)
  console.log(JSON.stringify({ suite: name, resumen: saved.resumen, telemetria: saved.telemetria }, null, 1))
} finally {
  await closeDb()
}
