import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pool, sleep, velum, VELUM_MODEL, VELUM_URL } from '../lib.mjs'
import { DATA } from './_common.mjs'

export const meta = {
  descripcion:
    'Latencia y capacidad: TTFT y tokens/s con streaming, latencia y recuperación de un dato escondido (needle) según el largo del prompt (1k–900k tokens, texto del Quijote), max_tokens con razonamiento y determinismo',
}

const STATE = { lastStatus: null }

// Streaming is not in lib.velum(); this local client retries 429/5xx and times only the final attempt.
async function stream(body) {
  for (let attempt = 1; ; attempt++) {
    const t0 = Date.now()
    const res = await fetch(VELUM_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.VELUM_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: VELUM_MODEL, stream: true, stream_options: { include_usage: true }, ...body }),
    })
    if ((res.status === 429 || res.status >= 500) && attempt < 60) {
      await sleep(1000 + Math.random() * 2000)
      continue
    }
    if (!res.ok) throw new Error(`Velum ${res.status}: ${(await res.text()).slice(0, 200)}`)
    let first = null
    let firstContent = null
    let usage = null
    let text = ''
    let buffer = ''
    const decoder = new TextDecoder()
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true })
      let i
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i).trim()
        buffer = buffer.slice(i + 1)
        if (!line.startsWith('data:')) continue
        const payload = line.slice(5).trim()
        if (payload === '[DONE]') continue
        const event = JSON.parse(payload)
        const delta = event.choices?.[0]?.delta ?? {}
        if (first === null && (delta.content || delta.reasoning || delta.reasoning_content)) first = Date.now()
        if (delta.content) {
          firstContent ??= Date.now()
          text += delta.content
        }
        if (event.usage) usage = event.usage
      }
    }
    const end = Date.now()
    return { attempts: attempt, ttft_ms: first ? first - t0 : null, ttfc_ms: firstContent ? firstContent - t0 : null, total_ms: end - t0, gen_ms: first ? end - first : null, usage, text }
  }
}

const tokensOf = (chars) => Math.round(chars / 3.6)

export async function run(args) {
  const book = readFileSync(join(DATA, 'quijote', 'pg2000.txt'), 'utf8')
  const corpus = book.repeat(3)
  const filas = []

  // 1. Throughput: plain generation, no reasoning.
  const gen = await pool(Array.from({ length: Number(args.gen ?? 20) }), 4, async () => {
    const r = await stream({
      reasoning_effort: 'none',
      max_tokens: 800,
      messages: [{ role: 'user', content: 'Escribe un ensayo de unas 500 palabras sobre la historia del ferrocarril en Chile.' }],
    })
    const out = r.usage?.completion_tokens ?? null
    return { prueba: 'generacion', ...r, text: undefined, tokens_salida: out, tokens_por_s: out && r.gen_ms ? Math.round((out / r.gen_ms) * 10000) / 10 : null }
  })
  filas.push(...gen)

  // 2. Context length and needle recall.
  const sizes = (args.sizes ?? '1000,10000,100000,300000,500000,750000,900000,1000000').split(',').map(Number)
  const depths = [0.1, 0.5, 0.9]
  const ctxJobs = sizes.flatMap((size) => depths.map((depth) => ({ size, depth })))
  const ctx = await pool(ctxJobs, 3, async ({ size, depth }, k) => {
    const code = `${(k * 7919 + 1013) % 9000 + 1000}-${['ROJO', 'AZUL', 'VERDE', 'NEGRO'][k % 4]}`
    const chars = Math.round(size * 3.6)
    const start = (k * 104729) % (corpus.length - chars - 1)
    const hay = corpus.slice(start, start + chars)
    const cut = Math.floor(hay.length * depth)
    const needle = `\n\nNOTA DEL ARCHIVO: la clave secreta del depósito de Lampa es ${code}.\n\n`
    const doc = hay.slice(0, cut) + needle + hay.slice(cut)
    try {
      const r = await stream({
        reasoning_effort: 'none',
        max_tokens: 64,
        messages: [
          { role: 'user', content: `${doc}\n\nPregunta: ¿cuál es la clave secreta del depósito de Lampa? Responde solo con la clave.` },
        ],
      })
      return { prueba: 'contexto', size_objetivo: size, profundidad: depth, tokens_prompt: r.usage?.prompt_tokens ?? tokensOf(doc.length), ...r, recupera: r.text.includes(code), text: r.text.slice(0, 80) }
    } catch (e) {
      return { prueba: 'contexto', size_objetivo: size, profundidad: depth, error: String(e.message).slice(0, 300) }
    }
  })
  filas.push(...ctx)

  // 3. max_tokens with reasoning: how often content comes back null.
  const caps = [16, 64, 256, 1024, 4096]
  const capJobs = caps.flatMap((cap) => ['low', 'medium'].flatMap((effort) => Array.from({ length: 8 }, () => ({ cap, effort }))))
  const capRows = await pool(capJobs, 16, async ({ cap, effort }) => {
    const data = await velum(
      { reasoning_effort: effort, max_tokens: cap, messages: [{ role: 'user', content: '¿Cuál es la capital de Chile? Responde en una palabra.' }] },
      { label: `cap-${effort}` },
    )
    const c = data.choices[0]
    return { prueba: 'max_tokens', cap, effort, contenido_nulo: c.message.content == null, finish: c.finish_reason, correcto: /santiago/i.test(c.message.content ?? '') }
  })
  filas.push(...capRows)

  // 4. Determinism.
  const prompt = [{ role: 'user', content: 'Escribe una frase original de 20 palabras sobre la cordillera de los Andes.' }]
  for (const temperature of [0, 1]) {
    const reps = await pool(Array.from({ length: 20 }), 10, async () => {
      const data = await velum({ reasoning_effort: 'none', temperature, max_tokens: 200, messages: prompt }, { label: `det-${temperature}` })
      return data.choices[0].message.content ?? ''
    })
    const texts = reps.filter((t) => typeof t === 'string')
    filas.push({ prueba: 'determinismo', temperature, n: texts.length, distintas: new Set(texts).size })
  }
  void STATE

  const med = (xs) => {
    const s = xs.filter((x) => x != null).sort((a, b) => a - b)
    return s.length ? s[Math.floor(s.length / 2)] : null
  }
  const porTam = {}
  for (const r of ctx) {
    const s = (porTam[r.size_objetivo] ??= { n: 0, aceptadas: 0, recupera: 0, tokens_prompt: [], ttft: [], total: [], error: null })
    s.n++
    if (r.error) s.error ??= r.error
    else {
      s.aceptadas++
      if (r.recupera) s.recupera++
      s.tokens_prompt.push(r.tokens_prompt)
      s.ttft.push(r.ttft_ms)
      s.total.push(r.total_ms)
    }
  }
  const porCap = {}
  for (const r of capRows.filter((x) => x.cap)) {
    const s = (porCap[`${r.effort}:${r.cap}`] ??= { n: 0, nulo: 0, cortadas: 0, correcto: 0 })
    s.n++
    if (r.contenido_nulo) s.nulo++
    if (r.finish === 'length') s.cortadas++
    if (r.correcto) s.correcto++
  }
  return {
    resumen: {
      generacion: {
        n: gen.filter((g) => g.tokens_por_s).length,
        ttft_mediana_ms: med(gen.map((g) => g.ttft_ms)),
        tokens_por_s_mediana: med(gen.map((g) => g.tokens_por_s)),
        total_mediana_ms: med(gen.map((g) => g.total_ms)),
        intentos_medios: gen.reduce((s, g) => s + (g.attempts ?? 0), 0) / (gen.length || 1),
      },
      contexto: Object.fromEntries(
        Object.entries(porTam).map(([k, s]) => [
          k,
          { n: s.n, aceptadas: s.aceptadas, recupera_dato: s.recupera, tokens_prompt_mediana: med(s.tokens_prompt), ttft_mediana_ms: med(s.ttft), total_mediana_ms: med(s.total), error: s.error },
        ]),
      ),
      max_tokens: porCap,
      determinismo: filas.filter((f) => f.prueba === 'determinismo'),
      nota: 'Las latencias incluyen la cola del servidor; la llave estaba compartida con otras suites corriendo al límite de 360 llamadas/min.',
    },
    filas,
  }
}
