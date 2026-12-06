// Uso: node evals/velum/export-csv.mjs <carpeta> → CSV con los resultados más recientes, para el dashboard.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const out = process.argv[2] ?? join(ROOT, 'runs', 'csv')
const latest = (suite, filter = () => true) => {
  const dir = join(ROOT, 'results', suite)
  if (!existsSync(dir)) return null
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse()
  for (const f of files) {
    const r = JSON.parse(readFileSync(join(dir, f), 'utf8'))
    if (filter(r)) return r
  }
  return null
}
const cell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))
const write = (name, cols, rows) => writeFileSync(join(out, `${name}.csv`), [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n'))
const pct = (x) => (x == null ? null : Math.round(x * 1000) / 10)

const bench = []
const add = (b, key, metric) => {
  const r = latest(b)
  for (const [e, v] of Object.entries(r?.resumen?.por_esfuerzo ?? {})) bench.push({ benchmark: key, esfuerzo: e, n: v.n, puntaje_pct: pct(v[metric]) })
}
add('humaneval', 'HumanEval (código)', 'pass_at_1')
add('mbpp', 'MBPP (código)', 'pass_at_1')
add('gsm8k', 'GSM8K (matemáticas)', 'exactitud')
add('mmmlu-es', 'MMMLU en español', 'exactitud')
add('ifeval-lite', 'Instrucciones (estilo IFEval)', 'cumplimiento')
add('tool-calling', 'Uso de herramientas', 'exactitud')
write('bench', ['benchmark', 'esfuerzo', 'n', 'puntaje_pct'], bench)

const hib = latest('hibrido-proporciones')?.resumen
const nombres = { solo_proporciones_reales: 'Solo proporciones reales', solo_velum_T6: 'Solo Velum', solo_subq: 'Solo SubQ' }
const label = (k) => nombres[k] ?? (k.includes('velum') ? 'Proporciones × Velum' : 'Proporciones × SubQ')
write('encuestas', ['metodo', 'n', 'acierto_pct', 'log_loss', 'distancia_pct'], Object.entries(hib?.medido_en_mitad_impar ?? {}).map(([k, v]) => ({ metodo: label(k), n: v.n, acierto_pct: pct(v.acierto), log_loss: v.log_loss, distancia_pct: pct(v.tvd_media) })))
const pe = []
for (const [e, o] of Object.entries(hib?.por_encuesta_mitad_impar ?? {})) for (const [k, v] of Object.entries(o)) pe.push({ encuesta: e, metodo: label(k), n: v.n, acierto_pct: pct(v.acierto) })
write('encuestas_por_encuesta', ['encuesta', 'metodo', 'n', 'acierto_pct'], pe)

const imp = latest('impacto-seia', (r) => r.args?.reanalizar)?.resumen
const impRows = []
const bn = { categoria_validacion_cruzada: 'Tasa real por categoría', subcategoria_validacion_cruzada: 'Tasa real por subcategoría', log_inversion: 'Monto de inversión', antiguedad: 'Antigüedad de la RCA' }
for (const [k, v] of Object.entries(imp?.lineas_base ?? {})) impRows.push({ predictor: bn[k] ?? k, tipo: 'Dato real', auc: v.auc, auc_dentro_categoria: v.auc_dentro_de_categoria })
for (const [e, v] of Object.entries(imp?.velum_por_esfuerzo ?? {})) {
  impRows.push({ predictor: `Velum riesgo de sanción (${e})`, tipo: 'Velum', auc: v.riesgo_fiscalizacion.auc, auc_dentro_categoria: v.riesgo_fiscalizacion.auc_dentro_de_categoria })
  impRows.push({ predictor: `Velum conflicto vecinal (${e})`, tipo: 'Velum', auc: v.conflicto_vecinal.auc, auc_dentro_categoria: v.conflicto_vecinal.auc_dentro_de_categoria })
  impRows.push({ predictor: `Subcategoría + Velum conflicto (${e})`, tipo: 'Combinado', auc: v.combinado_con_subcategoria.auc, auc_dentro_categoria: v.combinado_con_subcategoria.auc_dentro_de_categoria })
}
write('impacto', ['predictor', 'tipo', 'auc', 'auc_dentro_categoria'], impRows)

const ctx = latest('contexto-largo-datos', (r) => (r.args?.fracciones ?? '').includes('1'))?.resumen
write('contexto', ['esfuerzo', 'tamano', 'tokens_entrada', 'n', 'exactas_pct'], Object.entries(ctx?.por_esfuerzo_y_tamano ?? {}).map(([k, v]) => { const [e, t] = k.split(' · '); return { esfuerzo: e, tamano: t, tokens_entrada: v.tokens_entrada_medio, n: v.n, exactas_pct: pct(v.exactas) } }))

const com = latest('conocimiento-comunal', (r) => (r.args?.esfuerzos ?? '').includes('medium'))?.resumen
write('comunal', ['indicador', 'esfuerzo', 'comunas', 'spearman', 'error_relativo_mediano_pct'], Object.entries(com?.indicadores ?? {}).map(([k, v]) => { const [e, i] = k.split(' · '); return { indicador: i, esfuerzo: e, comunas: v.comunas, spearman: v.spearman, error_relativo_mediano_pct: pct(v.error_relativo_mediano) } }))

const tl = latest('throughput-latency')?.resumen
write('latencia', ['tokens_prompt', 'ttft_s', 'recupera_dato', 'pruebas'], Object.values(tl?.contexto ?? {}).map((v) => ({ tokens_prompt: v.tokens_prompt_mediana, ttft_s: v.ttft_mediana_ms == null ? null : Math.round(v.ttft_mediana_ms / 100) / 10, recupera_dato: v.recupera_dato, pruebas: v.n })))

const ses = latest('sesgos-consistencia', (r) => Number(r.args?.items ?? 0) >= 100)?.resumen
const sen = latest('sensibilidad-perfil', (r) => Number(r.args?.preguntas ?? 0) >= 10)?.resumen
const cue = latest('cuestionario-completo')?.resumen?.por_esfuerzo ?? {}
const sesgos = [
  { metrica: 'Invertir el orden de las alternativas cambia la opción ganadora', valor_pct: pct(ses?.sin_temperatura?.cambia_la_opcion_ganadora_al_invertir), n: ses?.respondidos },
  { metrica: 'Misma opción elegida al repetir la consulta 10 veces', valor_pct: pct(ses?.determinismo_logprobs?.misma_opcion_elegida), n: ses?.determinismo_logprobs?.consultas },
  { metrica: 'Contrafactuales: brechas reales de 5 pts o más con el signo correcto (Velum)', valor_pct: pct(sen?.velum_T5?.todos?.acuerdo_de_signo_en_diferencias_reales_de_5pts_o_mas), n: sen?.velum_T5?.todos?.diferencias_reales_de_5pts_o_mas },
  { metrica: 'Contrafactuales: brechas reales de 5 pts o más con el signo correcto (SubQ)', valor_pct: pct(sen?.subq?.todos?.acuerdo_de_signo_en_diferencias_reales_de_5pts_o_mas), n: sen?.subq?.todos?.diferencias_reales_de_5pts_o_mas },
  { metrica: 'Contrafactuales: tamaño de la brecha simulada sobre la real (Velum, mediana)', valor_pct: pct(sen?.velum_T5?.todos?.magnitud_simulada_sobre_real_mediana), n: null },
  ...Object.entries(cue).filter(([e]) => e !== 'subq').map(([e, v]) => ({ metrica: `Cuestionario completo en JSON estricto: salidas inválidas (${e})`, valor_pct: pct(v.json_invalido / 300), n: 300 })),
]
write('sesgos', ['metrica', 'valor_pct', 'n'], sesgos)
write('cuestionario', ['metodo', 'acierto_pct', 'linea_base_pct', 'json_invalido', 'tokens_salida_medio'], Object.entries(cue).map(([e, v]) => ({ metodo: e === 'subq' ? 'SubQ' : `Velum ${e}`, acierto_pct: pct(v.acierto), linea_base_pct: pct(v.linea_base_mayoria), json_invalido: v.json_invalido, tokens_salida_medio: v.tokens_salida_medio })))

const vot = latest('votaciones-reales', (r) => Number(r.args?.repeticiones ?? 0) >= 3)?.resumen
write('votaciones', ['variante', 'repeticiones', 'casos_evaluados', 'casos_con_error', 'aciertos_pct', 'error_medio_pts'], Object.entries(vot?.variantes ?? {}).map(([k, v]) => ({ variante: k, repeticiones: v.ejecuciones ?? v.corridas, casos_evaluados: v.casos_evaluados, casos_con_error: v.casos_con_error, aciertos_pct: pct(v.aciertos_ganador), error_medio_pts: v.error_medio_puntos })))

const mejoras = []
const ens = latest('ensamble-orden')?.resumen
const pri = latest('prior-en-prompt')?.resumen
const addM = (prueba, metodo, v) => v && mejoras.push({ prueba, metodo, n: v.n, acierto_pct: pct(v.acierto), log_loss: v.log_loss })
addM('Orden de las alternativas', 'Velum, orden original', ens?.metricas?.orden_original_T6)
addM('Orden de las alternativas', 'Velum, promedio de ambos órdenes', ens?.metricas?.promedio_de_ambos_T6)
addM('Proporciones en el prompt', 'Velum sin proporciones', pri?.metricas?.velum_sin_proporciones_T6)
addM('Proporciones en el prompt', 'Velum con proporciones en el prompt', pri?.metricas?.velum_con_proporciones_en_prompt_T6)
addM('Proporciones en el prompt', 'Solo proporciones reales', pri?.metricas?.solo_proporciones_reales)
for (const [k, v] of Object.entries(hib?.medido_en_mitad_impar ?? {})) addM('Proporciones combinadas después', label(k), v)
write('mejoras', ['prueba', 'metodo', 'n', 'acierto_pct', 'log_loss'], mejoras)

const tele = readFileSync(join(ROOT, 'runs', '_telemetry.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
const ok = tele.filter((t) => t.ok)
const perMin = {}
for (const t of ok) perMin[Math.floor(t.at / 60000)] = (perMin[Math.floor(t.at / 60000)] ?? 0) + 1
const mins = Object.values(perMin).sort((a, b) => a - b)
write('uso', ['metrica', 'valor'], [
  { metrica: 'Llamadas exitosas', valor: ok.length },
  { metrica: 'Llamadas fallidas tras reintentos', valor: tele.length - ok.length },
  { metrica: 'Reintentos por límite de ritmo', valor: tele.reduce((s, t) => s + t.attempts - 1, 0) },
  { metrica: 'Tokens de entrada', valor: ok.reduce((s, t) => s + (t.prompt_tokens ?? 0), 0) },
  { metrica: 'Tokens de salida', valor: ok.reduce((s, t) => s + (t.completion_tokens ?? 0), 0) },
  { metrica: 'Tokens de razonamiento', valor: ok.reduce((s, t) => s + (t.reasoning_tokens ?? 0), 0) },
  { metrica: 'Llamadas por minuto (mediana de minutos activos)', valor: mins[Math.floor(mins.length / 2)] },
  { metrica: 'Respuestas con content null', valor: ok.filter((t) => t.content_null).length },
])
console.log('CSV en', out)
