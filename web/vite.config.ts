import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig, loadEnv } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

type Db = {
  host: string
  port: string
  database: string
  user: string
  password: string
  sslmode: string
}

function supabase(): Db | null {
  const { PGHOST, PGPORT = '5432', PGDATABASE = 'postgres', PGUSER, PGPASSWORD } = process.env
  if (!PGHOST || !PGUSER || !PGPASSWORD) return null
  return {
    host: PGHOST,
    port: PGPORT,
    database: PGDATABASE,
    user: PGUSER,
    password: PGPASSWORD,
    sslmode: 'require',
  }
}

const unescape = (field: string) => field.replace(/\\(.)/g, '$1')
const match = (pattern: string, value: string) => pattern === '*' || pattern === value

// The password for Joaquín's Postgres lives only in a pgpass file (LOCAL_PGPASSFILE), the team's convention for it.
function pgpassLookup(file: string, host: string, port: string, database: string, user: string) {
  for (const line of readFileSync(file.replace(/^~/, homedir()), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue
    const fields = line.split(/(?<!\\):/).map(unescape)
    if (fields.length < 5) continue
    const [h, p, d, u] = fields
    if (match(h, host) && match(p, port) && match(d, database) && match(u, user))
      return fields.slice(4).join(':')
  }
  return null
}

function localDatabase(): Db | null {
  const host = process.env.LOCAL_PGHOST ?? '127.0.0.1'
  const port = process.env.LOCAL_PGPORT ?? '55443'
  const database = process.env.LOCAL_PGDATABASE ?? 'metrics_mejorada'
  const user = process.env.LOCAL_PGUSER
  const file = process.env.LOCAL_PGPASSFILE ?? '~/.pgpass'
  if (!user) throw new Error('METRICS_DB=local necesita LOCAL_PGUSER en el .env de la raíz.')
  const password = pgpassLookup(file, host, port, database, user)
  if (!password)
    throw new Error(`No hay contraseña para ${user}@${host}:${port}/${database} en ${file}.`)
  // Tailscale already encrypts the link and Joaquín's server may not offer TLS.
  return { host, port, database, user, password, sslmode: process.env.LOCAL_PGSSLMODE ?? 'disable' }
}

export default defineConfig(({ mode }) => {
  // The team keeps one .env at the repo root. The Cloudflare plugin reads the names in wrangler.jsonc secrets.required from process.env.
  Object.assign(process.env, loadEnv(mode, '..', ''), { ...process.env })
  const db = process.env.METRICS_DB === 'local' ? localDatabase() : supabase()
  if (db) {
    const url = new URL(`postgres://${db.host}:${db.port}/${db.database}?sslmode=${db.sslmode}`)
    url.username = db.user
    url.password = db.password
    process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??= url.toString()
  }
  return {
    resolve: { tsconfigPaths: true },
    plugins: [cloudflare({ viteEnvironment: { name: 'ssr' } }), tanstackStart(), viteReact()],
  }
})
