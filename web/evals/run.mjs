import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const JUDGE_MODEL = process.env.EVAL_JUDGE_MODEL ?? 'mistral-large-latest'
const args = process.argv.slice(2)
const withSlow = args.includes('--lentos')
const only = args.filter((a) => !a.startsWith('--'))

if (!process.env.MISTRAL_API_KEY) {
  console.error('Falta MISTRAL_API_KEY en el .env de la raíz.')
  process.exit(1)
}

const bundle = join(HERE, '.build', 'chat.mjs')
const esbuild = execFileSync('node', ['-p', "require.resolve('esbuild/bin/esbuild')"], {
  cwd: join(HERE, '..'),
  encoding: 'utf8',
}).trim()
execFileSync(
  esbuild,
  [
    'src/routes/api/chat.ts',
    '--bundle',
    '--platform=node',
    '--format=esm',
    `--outfile=${bundle}`,
    `--alias:cloudflare:workers=${join(HERE, 'stub-workers.mjs')}`,
    '--packages=external',
    '--log-level=error',
  ],
  { cwd: join(HERE, '..'), stdio: 'inherit' },
)
const { Route } = await import(bundle)
const post = Route.options.server.handlers.POST

async function ask(question) {
  const request = new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: question }] }],
    }),
  })
  const started = Date.now()
  const response = await post({ request })
  if (!response.ok) return { error: `HTTP ${response.status}: ${await response.text()}`, ms: 0 }
  const tools = []
  const errors = []
  let text = ''
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    for (const event of events) {
      const data = event.replace(/^data: /, '').trim()
      if (!data || data === '[DONE]') continue
      const part = JSON.parse(data)
      if (part.type === 'text-delta') text += part.delta
      else if (part.type === 'tool-input-available')
        tools.push({ name: part.toolName, input: part.input })
      else if (part.type === 'tool-output-error' || part.type === 'error')
        errors.push(part.errorText)
    }
  }
  return { text, tools, errors, ms: Date.now() - started }
}

async function judge(caso, run) {
  const rubric = caso.criterios.map((c, i) => `${i + 1}. ${c}`).join('\n')
  const toolLog =
    run.tools.map((t) => `${t.name}(${JSON.stringify(t.input)})`).join('\n') || '(ninguna)'
  const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${process.env.MISTRAL_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: JUDGE_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Eres un evaluador estricto de un chatbot de datos públicos de Santiago de Chile. Evalúa cada criterio por separado, solo con la respuesta y las herramientas que se te muestran. Un criterio se cumple solo si la respuesta lo cumple claramente. Responde JSON: {"criterios":[{"n":1,"cumple":true,"razon":"..."}]}, con razones de una frase en español.',
        },
        {
          role: 'user',
          content: `Pregunta del usuario:\n${caso.pregunta}\n\nHerramientas que llamó el chatbot:\n${toolLog}\n\nRespuesta final del chatbot:\n${run.text || '(vacía)'}\n\nCriterios:\n${rubric}`,
        },
      ],
    }),
  })
  if (!response.ok)
    throw new Error(`Mistral ${response.status}: ${(await response.text()).slice(0, 200)}`)
  const body = await response.json()
  const content = body.choices[0].message.content
  const json = Array.isArray(content)
    ? content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('')
    : content
  return JSON.parse(json).criterios ?? []
}

const casos = JSON.parse(await readFile(join(HERE, 'casos.json'), 'utf8')).filter((c) =>
  only.length ? only.includes(c.id) : withSlow || !c.lento,
)

const results = []
for (const caso of casos) {
  process.stdout.write(`· ${caso.id} … `)
  const run = await ask(caso.pregunta)
  if (run.error) {
    console.log(run.error)
    results.push({ id: caso.id, error: run.error })
    continue
  }
  const called = new Set(run.tools.map((t) => t.name))
  const toolChecks = caso.herramientas.map((options) => ({
    espera: options.join(' | '),
    cumple: options.some((name) => called.has(name)),
  }))
  const criterios = await judge(caso, run)
  const passed =
    toolChecks.filter((t) => t.cumple).length + criterios.filter((c) => c.cumple).length
  const total = toolChecks.length + caso.criterios.length
  console.log(`${passed}/${total} · ${Math.round(run.ms / 1000)} s`)
  results.push({
    id: caso.id,
    pregunta: caso.pregunta,
    puntaje: `${passed}/${total}`,
    segundos: Math.round(run.ms / 1000),
    herramientas: run.tools.map((t) => t.name),
    llamadas: run.tools,
    chequeoHerramientas: toolChecks,
    criterios: criterios.map((c, i) => ({ criterio: caso.criterios[i], ...c })),
    erroresTools: run.errors,
    respuesta: run.text,
  })
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
await mkdir(join(HERE, 'resultados'), { recursive: true })
const out = join(HERE, 'resultados', `${stamp}.json`)
await writeFile(out, JSON.stringify({ juez: JUDGE_MODEL, results }, null, 2))

for (const r of results) {
  if (r.error) continue
  const fails = [
    ...r.chequeoHerramientas.filter((t) => !t.cumple).map((t) => `tool esperada: ${t.espera}`),
    ...r.criterios.filter((c) => !c.cumple).map((c) => `${c.criterio} → ${c.razon}`),
  ]
  if (fails.length) console.log(`\n✗ ${r.id}\n  - ${fails.join('\n  - ')}`)
}
console.log(`\nResultados: ${out}`)
