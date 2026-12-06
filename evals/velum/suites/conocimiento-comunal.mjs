import { mean, pool, query, round, velum } from '../lib.mjs'

export const meta = {
  descripcion:
    'Conocimiento local: Velum estima indicadores de las comunas de la Región Metropolitana (población y edad del censo 2024, inmigrantes, pobreza por ingresos SAE 2024, colegios, paraderos, denuncias de ruido a la SMA, proyectos SEIA) y se compara con el dato real de la base. Mide si el modelo ordena bien las comunas (Spearman) y cuánto se equivoca (error relativo mediano).',
}

const rank = (xs) => {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0])
  const r = new Array(xs.length)
  idx.forEach(([, i], k) => (r[i] = k))
  return r
}
const pearson = (xs, ys) => {
  const mx = mean(xs)
  const my = mean(ys)
  let n = 0
  let a = 0
  let b = 0
  xs.forEach((x, i) => {
    n += (x - mx) * (ys[i] - my)
    a += (x - mx) ** 2
    b += (ys[i] - my) ** 2
  })
  return a && b ? n / Math.sqrt(a * b) : null
}

export async function run(args) {
  const efforts = (args.esfuerzos ?? 'none,medium').split(',')
  const rows = await query(`
    with c as (
      select comuna, sum(n_per)::float8 as poblacion, sum(n_inmigrantes)::float8 / nullif(sum(n_per), 0) as inmigrantes,
             sum(n_edad_60_mas)::float8 / nullif(sum(n_per), 0) as mayores_60
      from public.censo_manzanas where cod_region::text in ('13', '13.0') group by comuna)
    select c.comuna,
      (select poblacion::float8 from croma.pobreza_comunal p where p.fuente_id = 'sae_ingresos' and lower(p.comuna) = lower(c.comuna) order by anio desc limit 1) as poblacion,
      c.inmigrantes, c.mayores_60,
      (select proporcion::float8 from croma.pobreza_comunal p where p.fuente_id = 'sae_ingresos' and lower(p.comuna) = lower(c.comuna) order by anio desc limit 1) as pobreza_ingresos,
      (select count(*)::float8 from public.mineduc_colegios m where lower(m.comuna) = lower(c.comuna)) as colegios,
      (select ingresadas::float8 from public.sma_denuncias_ruido d where lower(d.comuna) = lower(c.comuna) limit 1) as denuncias_ruido,
      (select count(*)::float8 from public.seia_proyectos s where lower(s.comunas) = lower(c.comuna)) as proyectos_seia
    from c order by c.comuna`)
  const INDICADORES = {
    poblacion: 'población total en 2024 (número de personas)',
    inmigrantes: 'proporción de personas inmigrantes según el Censo 2024 (número entre 0 y 1)',
    mayores_60: 'proporción de personas de 60 años o más según el Censo 2024 (número entre 0 y 1)',
    pobreza_ingresos: 'proporción de personas en situación de pobreza por ingresos, estimación comunal 2024 (número entre 0 y 1)',
    colegios: 'número de establecimientos educacionales (colegios) registrados por el Mineduc',
    denuncias_ruido: 'número de denuncias por ruido ingresadas a la Superintendencia del Medio Ambiente',
    proyectos_seia: 'número de proyectos con Resolución de Calificación Ambiental del SEIA cuya comuna es solo esta',
  }
  const jobs = []
  for (const r of rows)
    for (const [k, desc] of Object.entries(INDICADORES))
      if (r[k] != null) for (const effort of efforts) jobs.push({ comuna: r.comuna, k, desc, real: r[k], effort })
  console.log(`[conocimiento-comunal] ${rows.length} comunas, ${jobs.length} llamadas`)
  const filas = await pool(jobs, 48, async (j) => {
    const d = await velum(
      {
        max_tokens: j.effort === 'none' ? 200 : 8000,
        reasoning_effort: j.effort,
        response_format: { type: 'json_schema', json_schema: { name: 'estimacion', strict: true, schema: { type: 'object', additionalProperties: false, required: ['valor'], properties: { valor: { type: 'number' } } } } },
        messages: [{ role: 'user', content: `Comuna de ${j.comuna}, Región Metropolitana de Chile. Estima la ${j.desc}. Si no lo sabes con certeza, da tu mejor estimación. Devuelve solo el número en el campo valor.` }],
      },
      { label: `comuna-${j.effort}` },
    )
    const valor = JSON.parse(d.choices[0].message.content ?? '{}').valor
    return { ...j, estimado: typeof valor === 'number' ? valor : null }
  })
  const ok = filas.filter((f) => f && !f.error && f.estimado != null)
  const res = {}
  for (const effort of efforts)
    for (const k of Object.keys(INDICADORES)) {
      const rs = ok.filter((f) => f.effort === effort && f.k === k)
      if (rs.length < 5) continue
      const re = rs.map((f) => Math.abs(f.estimado - f.real) / Math.max(Math.abs(f.real), 1e-9)).sort((a, b) => a - b)
      res[`${effort} · ${k}`] = {
        comunas: rs.length,
        spearman: round(pearson(rank(rs.map((f) => f.real)), rank(rs.map((f) => f.estimado))), 3),
        error_relativo_mediano: round(re[Math.floor(re.length / 2)], 3),
        dentro_del_25_por_ciento: round(re.filter((x) => x <= 0.25).length / re.length, 3),
      }
    }
  return {
    resumen: {
      llamadas: jobs.length,
      validas: ok.length,
      fallidas_o_invalidas: jobs.length - ok.length,
      indicadores: res,
      nota: 'Población: la de la estimación comunal SAE 2024 (croma.pobreza_comunal). Inmigrantes y mayores de 60: censo_manzanas, que solo cubre manzanas (subestima zonas rurales, pero la proporción es comparable). El resto sale de croma.pobreza_comunal (SAE ingresos), mineduc_colegios, sma_denuncias_ruido y seia_proyectos. Spearman 1 = ordena las comunas igual que el dato real.',
    },
    filas,
  }
}
