import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig, loadEnv } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // The team keeps one .env at the repo root. The Cloudflare plugin reads the names in wrangler.jsonc secrets.required from process.env.
  Object.assign(process.env, loadEnv(mode, '..', ''), { ...process.env })
  const { PGHOST, PGPORT = '5432', PGDATABASE = 'postgres', PGUSER, PGPASSWORD } = process.env
  if (PGHOST && PGUSER && PGPASSWORD) {
    const url = new URL(`postgres://${PGHOST}:${PGPORT}/${PGDATABASE}?sslmode=require`)
    url.username = PGUSER
    url.password = PGPASSWORD
    process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??= url.toString()
  }
  return {
    resolve: { tsconfigPaths: true },
    plugins: [cloudflare({ viteEnvironment: { name: 'ssr' } }), tanstackStart(), viteReact()],
  }
})
