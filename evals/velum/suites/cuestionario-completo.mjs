import { pool, query, round, velum } from '../lib.mjs'

export const meta = {
  descripcion:
    'Cuestionario completo (CEP N°96): una llamada por persona real con todas sus preguntas cerradas (~120) y salida JSON estricta con un enum por pregunta. Compara los niveles de razonamiento (none, low, medium, high) contra SubQ (simulación 2, mismo perfil) y la línea base de la respuesta mayoritaria. Mide además JSON inválido, respuestas cortadas y tokens.',
}

const NO = /^(edad|encuesta|gse|sexo|zona_u_r|region_3|estado_civil_g|esc_nivel_1_c|info_enc_|info_hogar_|iden_pol_2$|elec_pres_155$)/

export async function run(args) {
  const efforts = (args.esfuerzos ?? 'none,low,medium,high').split(',')
  const n = Number(args.personas ?? 300)
  const vars = await query(`select variable, pregunta, etiquetas from public.cep_variables where encuesta = '96'`)
  const people = await query(
    `select r.id_persona::text as id, r.ponderador::float8 as w, r.respuestas, s.perfil, s.eleccion as subq
     from public.cep_respuestas r join public.respuestas_sinteticas s on s.simulacion_id = 2 and s.id_persona = r.id_persona::text
     where r.encuesta = '96' order by md5(r.id_persona::text || 'cuestionario') limit $1`,
    [n],
  )
  const dict = Object.fromEntries(vars.map((v) => [v.variable, v]))
  const opts = (v) => {
    const pairs = Object.entries(dict[v]?.etiquetas ?? {}).filter(([, t]) => t)
    return pairs.length >= 2 && pairs.length <= 15 ? pairs : null
  }
  const askable = new Set(vars.filter((v) => v.pregunta && !NO.test(v.variable) && opts(v.variable)).map((v) => v.variable))
  const jobs = efforts.flatMap((effort) => people.map((p) => ({ effort, p })))
  console.log(`[cuestionario-completo] ${people.length} personas × ${efforts.length} esfuerzos = ${jobs.length} llamadas`)
  const filas = await pool(jobs, 24, async ({ effort, p }) => {
    const names = Object.keys(p.respuestas ?? {}).filter((v) => askable.has(v) && p.subq?.[v] !== undefined)
    const schema = { type: 'object', additionalProperties: false, required: names, properties: Object.fromEntries(names.map((v) => [v, { enum: opts(v).map(([c]) => c) }])) }
    const d = await velum(
      {
        max_tokens: effort === 'none' ? 8000 : 40000,
        reasoning_effort: effort,
        response_format: { type: 'json_schema', json_schema: { name: 'respuestas', strict: true, schema } },
        messages: [
          { role: 'system', content: `Persona encuestada por la Encuesta CEP (Chile). Perfil: ${p.perfil} Responde cada pregunta como respondería esta persona.` },
          { role: 'user', content: `Responde cada pregunta con el código de la alternativa que elegiría esta persona. Devuelve un JSON con el código de variable como clave.\n\n${names.map((v) => `${v}: ${dict[v].pregunta}\n${opts(v).map(([c, t]) => `  ${c} = ${t}`).join('\n')}`).join('\n\n')}` },
        ],
      },
      { label: `cuestionario-${effort}` },
    )
    let answers = null
    let invalid = false
    try {
      answers = JSON.parse(d.choices[0].message.content ?? 'null')
    } catch {
      invalid = true
    }
    return { effort, id: p.id, finish: d.choices[0].finish_reason, invalid, nulo: d.choices[0].message.content == null, tokens_salida: d.usage?.completion_tokens, tokens_razonamiento: d.usage?.completion_tokens_details?.reasoning_tokens, answers }
  })
  const byPerson = Object.fromEntries(people.map((p) => [p.id, p]))
  const result = {}
  for (const effort of [...efforts, 'subq']) {
    const rows = effort === 'subq' ? people.map((p) => ({ id: p.id, answers: p.subq })) : filas.filter((f) => f && !f.error && f.effort === effort)
    const per = {}
    for (const r of rows) {
      if (!r.answers) continue
      const p = byPerson[r.id]
      for (const [v, code] of Object.entries(r.answers)) {
        const real = p.respuestas?.[v]
        if (real == null || !askable.has(v)) continue
        const q = (per[v] ??= { w: 0, hit: 0, real: {}, sim: {} })
        q.w += p.w
        q.hit += String(code) === String(real) ? p.w : 0
        q.real[real] = (q.real[real] ?? 0) + p.w
        q.sim[code] = (q.sim[code] ?? 0) + p.w
      }
    }
    const qs = Object.values(per).filter((q) => q.w > 0)
    const tvd = (q) => [...new Set([...Object.keys(q.real), ...Object.keys(q.sim)])].reduce((s, k) => s + Math.abs((q.real[k] ?? 0) - (q.sim[k] ?? 0)) / q.w, 0) / 2
    const fr = effort === 'subq' ? [] : filas.filter((f) => f?.effort === effort)
    result[effort] = {
      personas_con_respuesta: rows.filter((r) => r.answers).length,
      llamadas_fallidas: fr.filter((f) => f.error).length,
      json_invalido: fr.filter((f) => f.invalid).length,
      contenido_nulo: fr.filter((f) => f.nulo).length,
      cortadas_por_largo: fr.filter((f) => f.finish === 'length').length,
      tokens_salida_medio: fr.length ? Math.round(fr.reduce((s, f) => s + (f.tokens_salida ?? 0), 0) / fr.length) : null,
      acierto: round(qs.reduce((s, q) => s + q.hit / q.w, 0) / qs.length, 4),
      linea_base_mayoria: round(qs.reduce((s, q) => s + Math.max(...Object.values(q.real)) / q.w, 0) / qs.length, 4),
      tvd_media: round(qs.reduce((s, q) => s + tvd(q), 0) / qs.length, 4),
      preguntas_sobre_linea_base: qs.filter((q) => q.hit / q.w > Math.max(...Object.values(q.real)) / q.w).length,
      preguntas: qs.length,
    }
  }
  return { resumen: { por_esfuerzo: result, nota: 'acierto y línea base ponderados con el ponderador CEP. SubQ = simulación 2 del piloto (mismo perfil A, sin razonamiento).' }, filas }
}
