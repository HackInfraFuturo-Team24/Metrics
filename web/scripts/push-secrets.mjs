import { execFileSync } from 'node:child_process'

const keys = [
  'ANTHROPIC_API_KEY',
  'SUBQ_API_KEY',
  'VELUM_API_KEY',
  'FIRECRAWL_API_KEY',
  'MISTRAL_API_KEY',
]

const missing = keys.filter((key) => !process.env[key])
if (missing.length > 0) {
  console.error(`Faltan en el .env de la raíz: ${missing.join(', ')}`)
  process.exit(1)
}

execFileSync('wrangler', ['secret', 'bulk'], {
  input: JSON.stringify(Object.fromEntries(keys.map((key) => [key, process.env[key]]))),
  stdio: ['pipe', 'inherit', 'inherit'],
})
