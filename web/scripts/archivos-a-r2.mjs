import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync } from 'node:zlib'
import postgres from 'postgres'

const BUCKET = 'metrics-archivos'
const PARALLEL = 4
const run = promisify(execFile)

const CONTENT_TYPES = {
  csv: 'text/csv; charset=utf-8',
  json: 'application/json',
  geojson: 'application/geo+json',
  md: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  gz: 'application/gzip',
}

function contentType(archivo) {
  const extension = archivo.split('.').pop() ?? ''
  return CONTENT_TYPES[extension] ?? 'application/octet-stream'
}

const sql = postgres({ ssl: 'require', max: 2 })
const dir = await mkdtemp(join(tmpdir(), 'archivos-r2-'))
const fuentes = await sql`
  select archivo, sha256, compresion from santiago.fuentes
  where exists (select 1 from santiago.archivos a where a.archivo = fuentes.archivo)
  order by archivo`

let done = 0
const failed = []

async function upload({ archivo, sha256, compresion }) {
  const parts =
    await sql`select contenido from santiago.archivos where archivo = ${archivo} order by parte`
  const stored = Buffer.concat(parts.map((p) => p.contenido))
  const original = compresion === 'gzip' ? gunzipSync(stored) : stored
  const digest = createHash('sha256').update(original).digest('hex')
  if (digest !== sha256)
    throw new Error(`sha256 no coincide (${digest.slice(0, 12)} ≠ ${sha256.slice(0, 12)})`)
  const file = join(dir, createHash('sha1').update(archivo).digest('hex'))
  await writeFile(file, original)
  await run('wrangler', [
    'r2',
    'object',
    'put',
    `${BUCKET}/${archivo}`,
    '--file',
    file,
    '--content-type',
    contentType(archivo),
    '--remote',
  ])
  await rm(file)
}

const queue = [...fuentes]
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        await upload(item)
        done++
        if (done % 20 === 0) console.log(`${done}/${fuentes.length}`)
      } catch (error) {
        failed.push(`${item.archivo}: ${error.message.split('\n')[0]}`)
      }
    }
  }),
)

await rm(dir, { recursive: true })
await sql.end()
console.log(`Subidos ${done} de ${fuentes.length} a R2 (${BUCKET}).`)
if (failed.length > 0) {
  console.error(`Fallaron ${failed.length}:\n${failed.join('\n')}`)
  process.exit(1)
}
