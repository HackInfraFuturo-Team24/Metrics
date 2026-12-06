import { execFileSync } from 'node:child_process'

const { PGHOST, PGPORT = '5432', PGDATABASE = 'postgres', PGUSER, PGPASSWORD } = process.env
const url = new URL(`postgres://${PGHOST}:${PGPORT}/${PGDATABASE}?sslmode=require`)
url.username = PGUSER ?? ''
url.password = PGPASSWORD ?? ''

export const env = {
  HYPERDRIVE: { connectionString: url.toString() },
  ARCHIVOS: {
    async get(key) {
      try {
        const bytes = execFileSync(
          'wrangler',
          ['r2', 'object', 'get', `metrics-archivos/${key}`, '--remote', '--pipe'],
          { maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] },
        )
        return { body: new Blob([bytes]).stream() }
      } catch {
        return null
      }
    },
  },
}
