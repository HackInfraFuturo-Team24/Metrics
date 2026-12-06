import { execFileSync } from 'node:child_process'

const { PGHOST, PGPORT = '5432', PGDATABASE = 'postgres', PGUSER, PGPASSWORD } = process.env
if (!PGHOST || !PGUSER || !PGPASSWORD) {
  console.error('Faltan PGHOST, PGUSER o PGPASSWORD en el .env de la raíz.')
  process.exit(1)
}

const url = new URL(`postgres://${PGHOST}:${PGPORT}/${PGDATABASE}`)
url.username = PGUSER
url.password = PGPASSWORD

let output
try {
  output = execFileSync(
    'wrangler',
    ['hyperdrive', 'create', 'metrics-db', `--connection-string=${url}`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
} catch (error) {
  console.error(`${error.stdout}\n${error.stderr}`.replaceAll(url.password, '***'))
  process.exit(1)
}
const id = output.match(/"id":\s*"([0-9a-f]{32})"/)?.[1]
console.log(id ? `Hyperdrive metrics-db: ${id}` : 'No se encontró el id en la salida de wrangler.')
