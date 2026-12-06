import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ROOT, velum } from '../lib.mjs'

export const DATA = join(ROOT, 'bench', 'data')
const EXEC_ROOT = process.env.BENCH_EXEC_DIR ?? join(tmpdir(), 'velum-bench-exec')

export const readJsonl = (file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l))

export const EFFORT_TOKENS = { none: 4096, low: 12000, medium: 16000, high: 24000 }

export async function complete(messages, { effort = 'medium', label, max_tokens, extra = {} } = {}) {
  const t0 = Date.now()
  const data = await velum(
    { messages, reasoning_effort: effort, max_tokens: max_tokens ?? EFFORT_TOKENS[effort] ?? 16000, ...extra },
    { label: label ?? `bench-${effort}` },
  )
  const choice = data.choices?.[0] ?? {}
  return {
    text: choice.message?.content ?? '',
    message: choice.message ?? {},
    finish: choice.finish_reason ?? null,
    usage: data.usage ?? {},
    ms: Date.now() - t0,
  }
}

export function lastPythonBlock(text) {
  const blocks = [...(text ?? '').matchAll(/```(?:python|py)?\s*\n([\s\S]*?)```/g)].map((m) => m[1])
  return blocks.length ? blocks[blocks.length - 1] : null
}

// Model-written code runs in a throwaway directory with isolated Python (-I) and a hard timeout.
export function runPython(code, timeoutMs = 10000) {
  mkdirSync(EXEC_ROOT, { recursive: true })
  const dir = mkdtempSync(join(EXEC_ROOT, 'run-'))
  const file = join(dir, 'prog.py')
  writeFileSync(file, code)
  return new Promise((resolve) => {
    execFile('python3', ['-I', file], { cwd: dir, timeout: timeoutMs, env: { PATH: process.env.PATH, HOME: dir } }, (error, stdout, stderr) => {
      rmSync(dir, { recursive: true, force: true })
      resolve({
        ok: !error,
        timeout: Boolean(error?.killed),
        err: error ? String(stderr || error.message).slice(-400) : null,
      })
    })
  })
}

export function efforts(args, fallback) {
  return (args.efforts ?? fallback).split(',').map((s) => s.trim())
}

export function summarizeBy(rows, key, fields) {
  const groups = {}
  for (const r of rows) (groups[r[key]] ??= []).push(r)
  return Object.fromEntries(
    Object.entries(groups).map(([k, rs]) => {
      const out = { n: rs.length }
      for (const [name, fn] of Object.entries(fields)) out[name] = fn(rs)
      return [k, out]
    }),
  )
}

export const rate = (rs, pred) => (rs.length ? Math.round((rs.filter(pred).length / rs.length) * 1000) / 1000 : null)
export const avg = (rs, f) => {
  const xs = rs.map(f).filter((x) => x != null && !Number.isNaN(x))
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null
}
