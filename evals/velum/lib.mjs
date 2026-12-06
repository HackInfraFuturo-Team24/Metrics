import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = dirname(fileURLToPath(import.meta.url))
process.loadEnvFile(join(ROOT, '../../.env'))
const { default: postgres } = await import(
  createRequire(join(ROOT, '../../web/package.json')).resolve('postgres')
)

export const VELUM_URL = 'https://inkling.velum.sh/v1/chat/completions'
export const VELUM_MODEL = process.env.VELUM_MODEL ?? 'inkling-2-mini'
const SUBQ_URL = 'https://api.subq.ai/v1/systemone'
const SUBQ_MODEL = 'subq-snap-1.3'
export const STAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let sql
export async function query(text, params = []) {
  sql ??= postgres({ ssl: 'require', max: 3, onnotice: () => {}, idle_timeout: 20 })
  return sql.begin('read only', async (t) => {
    await t`set local statement_timeout = '120s'`
    return t.unsafe(text, params)
  })
}
export const closeDb = () => sql?.end({ timeout: 5 })

let suiteName = 'adhoc'
export const setSuite = (name) => (suiteName = name)
const runsDir = () => join(ROOT, 'runs', suiteName)
const telemetry = []

function pacer(intervalMs, maxConcurrent) {
  let slot = 0
  let active = 0
  const waiting = []
  return {
    async acquire() {
      while (active >= maxConcurrent) await new Promise((r) => waiting.push(r))
      active++
      const now = Date.now()
      slot = Math.max(slot, now) + intervalMs
      await sleep(slot - intervalMs - now)
    },
    release() {
      active--
      waiting.shift()?.()
    },
  }
}

// The key allows ~360 requests/min and 32 concurrent; several eval processes share it and retry 429s.
const velumPace = pacer(Number(process.env.VELUM_INTERVAL_MS ?? 170), Number(process.env.VELUM_CONCURRENCY ?? 24))
const subqPace = pacer(55, 40)

export async function velum(body, { label = '' } = {}) {
  const start = Date.now()
  let attempts = 0
  for (;;) {
    attempts++
    await velumPace.acquire()
    let res
    try {
      res = await fetch(VELUM_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.VELUM_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: VELUM_MODEL, ...body }),
        signal: AbortSignal.timeout(Number(process.env.VELUM_TIMEOUT_MS ?? 600000)),
      })
    } catch (error) {
      velumPace.release()
      if (attempts < 8) {
        await sleep(2000 * attempts)
        continue
      }
      record({ label, ok: false, status: 'network', attempts, ms: Date.now() - start, error: String(error).slice(0, 200) })
      throw error
    }
    velumPace.release()
    if ((res.status === 429 || res.status >= 500) && attempts < 40) {
      const retry = Number(res.headers.get('retry-after') ?? 1)
      await sleep(retry * 1000 * Math.min(attempts, 6) + Math.random() * 1000)
      continue
    }
    const text = await res.text()
    if (!res.ok) {
      record({ label, ok: false, status: res.status, attempts, ms: Date.now() - start, error: text.slice(0, 300) })
      throw new Error(`Velum ${res.status}: ${text.slice(0, 200)}`)
    }
    const data = JSON.parse(text)
    const u = data.usage ?? {}
    record({
      label,
      ok: true,
      status: res.status,
      attempts,
      ms: Date.now() - start,
      prompt_tokens: u.prompt_tokens ?? 0,
      completion_tokens: u.completion_tokens ?? 0,
      reasoning_tokens: u.completion_tokens_details?.reasoning_tokens ?? 0,
      content_null: data.choices?.[0]?.message?.content == null,
      finish: data.choices?.[0]?.finish_reason ?? null,
    })
    return data
  }
}

function record(entry) {
  entry.suite = suiteName
  entry.at = Date.now()
  telemetry.push(entry)
  mkdirSync(join(ROOT, 'runs'), { recursive: true })
  appendFileSync(join(ROOT, 'runs', '_telemetry.jsonl'), `${JSON.stringify(entry)}\n`)
}

export function telemetrySummary() {
  const ok = telemetry.filter((t) => t.ok)
  const ms = ok.map((t) => t.ms).sort((a, b) => a - b)
  const q = (p) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(p * ms.length))] : null)
  const sum = (k) => ok.reduce((s, t) => s + (t[k] ?? 0), 0)
  return {
    llamadas: telemetry.length,
    exitosas: ok.length,
    fallidas: telemetry.length - ok.length,
    reintentos: telemetry.reduce((s, t) => s + t.attempts - 1, 0),
    latencia_ms: { p50: q(0.5), p90: q(0.9), p99: q(0.99) },
    tokens: { entrada: sum('prompt_tokens'), salida: sum('completion_tokens'), razonamiento: sum('reasoning_tokens') },
    contenido_nulo: ok.filter((t) => t.content_null).length,
    cortadas_por_largo: ok.filter((t) => t.finish === 'length').length,
  }
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const FLOOR = -20

// Returns raw logprobs per option (missing options get FLOOR) so suites can apply any temperature later.
export async function velumChoiceRaw(state, question, options, { label = 'choice', order = null, effort = 'none' } = {}) {
  const shown = order ?? options
  const letters = shown.map((_, i) => LETTERS[i])
  const data = await velum(
    {
      max_tokens: effort === 'none' ? 64 : 4096,
      reasoning_effort: effort,
      logprobs: true,
      top_logprobs: 20,
      structured_outputs: { choice: letters },
      messages: [
        { role: 'system', content: state },
        {
          role: 'user',
          content: `${question}\n${shown.map((o, i) => `${letters[i]}. ${o}`).join('\n')}\nResponde solo con la letra.`,
        },
      ],
    },
    { label },
  )
  const content = data.choices[0].message.content?.trim() ?? null
  const tokens = data.choices[0].logprobs?.content ?? []
  const token = tokens.findLast((t) => letters.includes(t.token.trim()))
  const lp = Object.fromEntries(options.map((o) => [o, FLOOR]))
  for (const c of token?.top_logprobs ?? []) {
    const i = letters.indexOf(c.token.trim())
    if (i >= 0) lp[shown[i]] = Math.max(lp[shown[i]], c.logprob)
  }
  const picked = letters.indexOf(content ?? '')
  return { lp, picked: picked >= 0 ? shown[picked] : null, hasLogprobs: Boolean(token) }
}

export function softmax(lp, T = 1) {
  const e = Object.fromEntries(Object.entries(lp).map(([k, v]) => [k, Math.exp(v / T)]))
  const z = Object.values(e).reduce((a, b) => a + b, 0) || 1
  for (const k in e) e[k] /= z
  return e
}

export async function subqChoice(state, question, options) {
  for (let attempt = 1; ; attempt++) {
    await subqPace.acquire()
    const res = await fetch(SUBQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.SUBQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: SUBQ_MODEL,
        state,
        questions: {
          r: { type: 'choice', instructions: question, criteria: Object.fromEntries(options.map((o) => [o, null])) },
        },
      }),
    }).finally(() => subqPace.release())
    if ((res.status === 429 || res.status >= 500) && attempt < 8) {
      await sleep(1000 * 2 ** Math.min(attempt, 4))
      continue
    }
    if (!res.ok) throw new Error(`SubQ ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const data = await res.json()
    const p = Object.fromEntries(options.map((o) => [o, Math.max(data.answers.r.probabilities?.[o] ?? 0, 1e-6)]))
    const z = Object.values(p).reduce((a, b) => a + b, 0)
    for (const k in p) p[k] /= z
    return { p, tokens: data.usage?.input_tokens ?? 0 }
  }
}

export async function pool(items, size, fn) {
  const out = new Array(items.length)
  let next = 0
  let done = 0
  const t0 = Date.now()
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      for (let i = next++; i < items.length; i = next++) {
        try {
          out[i] = await fn(items[i], i)
        } catch (error) {
          out[i] = { error: String(error?.message ?? error).slice(0, 300) }
        }
        if (++done % 250 === 0) console.log(`[${suiteName}] ${done}/${items.length} · ${Math.round((Date.now() - t0) / 1000)} s`)
      }
    }),
  )
  return out
}

export function shuffle(a, rand = Math.random) {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
export const round = (x, d = 4) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d)

// items: { group, w, real, p } where p is a distribution over options and real is one option.
export function distributionMetrics(items, minPerGroup = 15) {
  let nll = 0
  let acc = 0
  let brier = 0
  const bins = Array.from({ length: 10 }, () => ({ n: 0, conf: 0, hit: 0 }))
  const groups = {}
  for (const it of items) {
    const p = it.p
    nll -= Math.log(Math.max(p[it.real] ?? 0, 1e-6))
    const [top, conf] = Object.entries(p).sort((a, b) => b[1] - a[1])[0]
    const hit = top === it.real ? 1 : 0
    acc += hit
    for (const [k, v] of Object.entries(p)) brier += (v - (k === it.real ? 1 : 0)) ** 2
    const b = bins[Math.min(9, Math.floor(conf * 10))]
    b.n++
    b.conf += conf
    b.hit += hit
    const g = (groups[it.group] ??= { real: {}, sim: {}, w: 0, n: 0 })
    const w = it.w ?? 1
    g.w += w
    g.n++
    g.real[it.real] = (g.real[it.real] ?? 0) + w
    for (const [k, v] of Object.entries(p)) g.sim[k] = (g.sim[k] ?? 0) + w * v
  }
  const n = items.length
  const gs = Object.values(groups).filter((g) => g.n >= minPerGroup)
  const tvd = gs.map((g) => {
    const keys = new Set([...Object.keys(g.real), ...Object.keys(g.sim)])
    let t = 0
    for (const k of keys) t += Math.abs((g.real[k] ?? 0) / g.w - (g.sim[k] ?? 0) / g.w)
    return t / 2
  })
  const base = gs.map((g) => Math.max(...Object.values(g.real)) / g.w)
  const ece = bins.reduce((s, b) => s + (b.n ? Math.abs(b.conf / b.n - b.hit / b.n) * b.n : 0), 0) / (n || 1)
  return {
    n,
    log_loss: round(nll / n),
    acierto: round(acc / n),
    brier: round(brier / n),
    ece: round(ece),
    preguntas: gs.length,
    tvd_media: round(mean(tvd)),
    linea_base_mayoria: round(mean(base)),
  }
}

export function auc(scores, labels) {
  const pairs = scores.map((s, i) => [s, labels[i]]).filter(([s]) => s != null)
  const pos = pairs.filter(([, l]) => l).map(([s]) => s)
  const neg = pairs.filter(([, l]) => !l).map(([s]) => s)
  if (!pos.length || !neg.length) return null
  let wins = 0
  for (const p of pos) for (const q of neg) wins += p > q ? 1 : p === q ? 0.5 : 0
  return round(wins / (pos.length * neg.length))
}

export function saveRun(name, summary, rows = null) {
  const resultsDir = join(ROOT, 'results', name)
  mkdirSync(resultsDir, { recursive: true })
  const payload = { suite: name, modelo: VELUM_MODEL, fecha: new Date().toISOString(), ...summary, telemetria: telemetrySummary() }
  writeFileSync(join(resultsDir, `${STAMP}.json`), `${JSON.stringify(payload, null, 2)}\n`)
  if (rows) {
    mkdirSync(runsDir(), { recursive: true })
    writeFileSync(join(runsDir(), `${STAMP}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n'))
  }
  return payload
}
