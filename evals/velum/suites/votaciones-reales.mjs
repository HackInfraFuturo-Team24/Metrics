import { execFileSync } from 'node:child_process'
import { mkdirSync, symlinkSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { mean, ROOT, round } from '../lib.mjs'

export const meta = {
  descripcion:
    'Validación de impacto con el código real de la app: simularProyecto sobre 5 votaciones y consultas vecinales reales de Santiago (validarConCasosReales). Repite cada variante varias veces para medir la variación entre ejecuciones: modelo (Velum calibrado o SubQ), rondas de conversación y número de agentes.',
}

async function load() {
  const out = join(ROOT, 'runs', '.build')
  mkdirSync(out, { recursive: true })
  const link = join(out, 'node_modules')
  if (!existsSync(link)) symlinkSync(join(ROOT, '../../web/node_modules'), link)
  execFileSync(
    join(ROOT, '../../web/node_modules/.bin/esbuild'),
    [
      join(ROOT, 'suites/app/backtest-entry.ts'),
      '--bundle',
      '--platform=node',
      '--format=esm',
      `--outfile=${join(out, 'backtest.mjs')}`,
      `--alias:cloudflare:workers=${join(ROOT, 'suites/app/cloudflare-workers.mjs')}`,
      '--packages=external',
      '--log-level=warning',
    ],
    { stdio: 'inherit' },
  )
  return import(join(out, 'backtest.mjs'))
}

export async function run(args) {
  const { backtest, projectContext } = await load()
  const reps = Number(args.repeticiones ?? 3)
  const variants = (args.variantes ?? 'velum:100:0,velum:100:2,velum:200:2,subq:100:0,subq:100:2')
    .split(',')
    .map((v) => {
      const [modelo, agentes, rondas] = v.split(':')
      return { modelo, agentes: Number(agentes), rondas: Number(rondas) }
    })
  const runs = []
  for (const v of variants)
    for (let r = 0; r < reps; r++) {
      const t0 = Date.now()
      let last
      for await (const snap of backtest(projectContext, v.agentes, v.rondas, { modelo: v.modelo })) last = snap
      runs.push({ ...v, rep: r, segundos: Math.round((Date.now() - t0) / 1000), resumen: last.resumen, casos: last.casos.map((c) => ({ id: c.id, real: c.real, simulado: c.simulado, inicio: c.inicio, cerca: c.cerca, acierta: c.acierta, error_ganador: c.error_ganador, error: c.error })) })
      console.log(`[votaciones-reales] ${v.modelo} ${v.agentes} agentes ${v.rondas} rondas rep ${r + 1}: ${JSON.stringify(last.resumen)}`)
    }
  const porVariante = {}
  for (const v of variants) {
    const rs = runs.filter((x) => x.modelo === v.modelo && x.agentes === v.agentes && x.rondas === v.rondas)
    const casos = rs.flatMap((x) => x.casos.filter((c) => c.acierta !== null))
    const porCaso = {}
    for (const c of casos) (porCaso[c.id] ??= []).push(c)
    porVariante[`${v.modelo} · ${v.agentes} agentes · ${v.rondas} rondas`] = {
      ejecuciones: rs.length,
      casos_evaluados: casos.length,
      casos_con_error: rs.flatMap((x) => x.casos).filter((c) => c.error).length,
      aciertos_ganador: round(casos.filter((c) => c.acierta).length / (casos.length || 1), 3),
      error_medio_puntos: round(100 * mean(casos.map((c) => c.error_ganador)), 1),
      error_por_corrida_puntos: rs.map((x) => round(100 * (x.resumen.error_medio ?? NaN), 1)),
      por_caso: Object.fromEntries(
        Object.entries(porCaso).map(([id, cs]) => [id, { aciertos: `${cs.filter((c) => c.acierta).length}/${cs.length}`, error_medio_puntos: round(100 * mean(cs.map((c) => c.error_ganador)), 1) }]),
      ),
    }
  }
  return {
    resumen: {
      variantes: porVariante,
      nota: 'Error en puntos porcentuales sobre la alternativa ganadora real. 5 casos: sirve para comparar variantes, no para afirmar precisión general.',
    },
    filas: runs,
  }
}
