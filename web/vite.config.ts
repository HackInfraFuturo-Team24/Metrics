import { defineConfig, loadEnv } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // The team keeps one .env at the repo root (PG* for Supabase, AI_* for the model); server code reads process.env.
  Object.assign(process.env, loadEnv(mode, '..', ''), { ...process.env })
  return {
    resolve: { tsconfigPaths: true },
    plugins: [tanstackStart(), viteReact()],
  }
})
