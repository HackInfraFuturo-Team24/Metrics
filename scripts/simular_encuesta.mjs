// Agentes sintéticos con SubQ Snap sobre una encuesta. Tablas: sql/016_respuestas_sinteticas.sql
// Uso: node scripts/simular_encuesta.mjs --encuesta CEP --edicion 96 --perfil A [--limite 20] [--simulacion 3]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

process.loadEnvFile(new URL('../.env', import.meta.url));
const { default: postgres } = await import(createRequire(new URL('../web/package.json', import.meta.url)).resolve('postgres'));

const SUBQ_URL = 'https://api.subq.ai/v1/systemone';
const MODELO = 'subq-snap-1.3';
const USD_POR_MTOK_ENTRADA = 0.04;
const MAX_PREGUNTAS = 256;
const PARALELO = 40;
const ESPACIO_MS = 55;

const { SUBQ_API_KEY, PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env;
if (!SUBQ_API_KEY) throw new Error('Falta SUBQ_API_KEY en .env');
if (!PGHOST || !PGUSER || !PGPASSWORD) throw new Error('Faltan las variables PG* en .env');
const sql = postgres({
  host: PGHOST, port: Number(PGPORT ?? 5432), database: PGDATABASE ?? 'postgres',
  username: PGUSER, password: PGPASSWORD, ssl: 'require', max: 4, onnotice: () => {},
});

const arg = (nombre) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const ENCUESTA = arg('encuesta') ?? 'CEP';
const EDICION = arg('edicion') ?? '96';
const VERSION = (arg('perfil') ?? 'A').toUpperCase();
const LIMITE = arg('limite') ? Number(arg('limite')) : undefined;
const REANUDAR = arg('simulacion') ? Number(arg('simulacion')) : undefined;

const quienCarga = () => {
  if (process.env.CARGADO_POR) return process.env.CARGADO_POR;
  try {
    return execSync('git config user.name', { encoding: 'utf8' }).trim() || 'desconocido';
  } catch {
    return 'desconocido';
  }
};

const GSE = { ABC1: 'alto', C2: 'medio alto', C3: 'medio', D: 'medio bajo', E: 'bajo' };
const sinNumero = (t) => t?.replace(/^\d+\.-\s*/, '').trim();
const capital = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t);

const ENCUESTAS = {
  CEP: {
    nombre: 'Encuesta CEP',
    respuestas: 'cep_respuestas',
    variables: 'cep_variables',
    edicion: 'encuesta',
    columnas: ['id_persona', 'region', 'zona', 'gse', 'edad', 'sexo', 'ponderador', 'respuestas'],
    noPreguntar: /^(edad|encuesta|gse|sexo|zona_u_r|region_3|estado_civil_g|esc_nivel_1_c|info_enc_|info_hogar_|iden_pol_2$|elec_pres_155$)/,
    perfiles: {
      A: ['sexo', 'edad', 'zona', 'region', 'gse', 'esc_nivel_1_c', 'info_enc_35', 'info_enc_57'],
      B: ['sexo', 'edad', 'zona', 'region', 'gse', 'esc_nivel_1_c', 'info_enc_35', 'info_enc_57', 'iden_pol_2', 'elec_pres_155'],
    },
    perfil(p, etiqueta, campos) {
      const partes = [`${p.sexo === 'Mujer' ? 'Mujer' : 'Hombre'} de ${p.edad} años, vive en zona ${p.zona === 'Rural' ? 'rural' : 'urbana'} de la región ${p.region}.`];
      if (p.gse) partes.push(`Nivel socioeconómico ${p.gse} (${GSE[p.gse] ?? p.gse}).`);
      const educacion = etiqueta('esc_nivel_1_c');
      if (educacion) partes.push(`Educación: ${educacion.toLowerCase()}.`);
      const trabajo = sinNumero(etiqueta('info_enc_35'));
      if (trabajo) partes.push(`${capital(trabajo)}.`);
      const jefe = etiqueta('info_enc_57');
      if (jefe === 'Sí') partes.push('Es jefe o jefa de hogar.');
      if (jefe === 'No') partes.push('No es jefe ni jefa de hogar.');
      if (campos.includes('iden_pol_2')) {
        const escala = etiqueta('iden_pol_2');
        partes.push(escala
          ? `En una escala de 1 (izquierda) a 10 (derecha) se ubica en ${escala.replace(/\D/g, '')}.`
          : 'No se ubica en la escala izquierda-derecha.');
      }
      if (campos.includes('elec_pres_155')) {
        const voto = etiqueta('elec_pres_155');
        if (voto) partes.push(`En la segunda vuelta presidencial: ${voto}.`);
      }
      return partes.join(' ');
    },
  },
};

const conf = ENCUESTAS[ENCUESTA];
if (!conf) throw new Error(`Encuesta no soportada: ${ENCUESTA}. Disponibles: ${Object.keys(ENCUESTAS).join(', ')}`);
const camposPerfil = conf.perfiles[VERSION];
if (!camposPerfil) throw new Error(`Perfil no soportado: ${VERSION}. Disponibles: ${Object.keys(conf.perfiles).join(', ')}`);

const variables = await sql`
  select variable, pregunta, etiquetas from public.${sql(conf.variables)} where ${sql(conf.edicion)} = ${EDICION}`;
const diccionario = Object.fromEntries(variables.map((v) => [v.variable, v]));
const opcionesDe = (v) => {
  const pares = Object.entries(v?.etiquetas ?? {}).filter(([, t]) => t !== null && t !== '');
  if (pares.length < 2 || pares.length > 15) return null;
  const vistas = new Set();
  return pares.map(([codigo, texto]) => {
    const etiqueta = vistas.has(texto) ? `${texto} (${codigo})` : texto;
    vistas.add(texto);
    return { codigo, etiqueta };
  });
};
const preguntables = new Set(
  variables.filter((v) => v.pregunta && !conf.noPreguntar.test(v.variable) && opcionesDe(v)).map((v) => v.variable),
);

let personas = await sql`
  select ${sql(conf.columnas)} from public.${sql(conf.respuestas)}
  where ${sql(conf.edicion)} = ${EDICION} order by id_persona`;
if (!personas.length) throw new Error(`${conf.respuestas} no tiene personas en la edición ${EDICION}.`);
if (LIMITE) personas = personas.slice(0, LIMITE);

let simulacionId = REANUDAR;
const hechas = new Set();
if (simulacionId) {
  for (const f of await sql`select id_persona from public.respuestas_sinteticas where simulacion_id = ${simulacionId}`) hechas.add(f.id_persona);
  console.log(`Reanudando simulación ${simulacionId}: ${hechas.size} personas ya hechas.`);
} else {
  const [fila] = await sql`
    insert into public.simulaciones (encuesta, edicion, modelo, version_perfil, campos_perfil, descripcion, fuente_url, cargado_por)
    values (${ENCUESTA}, ${EDICION}, ${MODELO}, ${`${VERSION}-v1`}, ${camposPerfil},
            ${`${conf.nombre} N°${EDICION}: un agente por persona real, perfil ${VERSION}${LIMITE ? `, primeras ${LIMITE} personas` : ''}.`},
            ${SUBQ_URL}, ${quienCarga()})
    returning id`;
  simulacionId = fila.id;
  console.log(`Simulación ${simulacionId} creada (perfil ${VERSION}, ${personas.length} personas, ${preguntables.size} preguntas posibles).`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let siguiente = 0;
async function subq(cuerpo) {
  for (let intento = 0; ; intento++) {
    const ahora = Date.now();
    siguiente = Math.max(siguiente, ahora) + ESPACIO_MS;
    await sleep(siguiente - ESPACIO_MS - ahora);
    const res = await fetch(SUBQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${SUBQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && intento < 6) {
      await sleep(1000 * 2 ** intento);
      continue;
    }
    throw new Error(`SubQ ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

let llamadas = 0;
let tokens = 0;
let fallas = 0;
const resultados = new Map();
const pendientes = [];
async function guardar(forzar = false) {
  if (!pendientes.length || (!forzar && pendientes.length < 50)) return;
  const filas = pendientes.splice(0).map((f) => ({ ...f, eleccion: sql.json(f.eleccion), probabilidades: sql.json(f.probabilidades) }));
  await sql`
    insert into public.respuestas_sinteticas ${sql(filas, 'simulacion_id', 'id_persona', 'perfil', 'eleccion', 'probabilidades')}
    on conflict (simulacion_id, id_persona) do update
    set perfil = excluded.perfil, eleccion = excluded.eleccion, probabilidades = excluded.probabilidades`;
}

async function simular(p) {
  const etiqueta = (variable) => {
    const codigo = p.respuestas?.[variable];
    if (codigo === undefined || codigo === null || Number(codigo) < 0) return null;
    return diccionario[variable]?.etiquetas?.[String(codigo)] ?? null;
  };
  const perfil = conf.perfil(p, etiqueta, camposPerfil);
  const nombres = Object.keys(p.respuestas ?? {}).filter((v) => preguntables.has(v));
  const eleccion = {};
  const probabilidades = {};
  for (let i = 0; i < nombres.length; i += MAX_PREGUNTAS) {
    const lote = nombres.slice(i, i + MAX_PREGUNTAS);
    const opciones = Object.fromEntries(lote.map((v) => [v, opcionesDe(diccionario[v])]));
    const data = await subq({
      model: MODELO,
      state: `Persona encuestada por la ${conf.nombre} (Chile). Perfil: ${perfil} Responde cada pregunta como respondería esta persona.`,
      questions: Object.fromEntries(lote.map((v) => [v, {
        type: 'choice',
        instructions: diccionario[v].pregunta,
        criteria: Object.fromEntries(opciones[v].map((o) => [o.etiqueta, null])),
      }])),
    });
    llamadas++;
    tokens += data.usage?.input_tokens ?? 0;
    for (const v of lote) {
      const r = data.answers?.[v];
      if (!r) continue;
      const porEtiqueta = Object.fromEntries(opciones[v].map((o) => [o.etiqueta, o.codigo]));
      eleccion[v] = porEtiqueta[r.choice] ?? null;
      probabilidades[v] = Object.fromEntries(
        Object.entries(r.probabilities ?? {}).map(([t, x]) => [porEtiqueta[t] ?? t, Math.round(x * 1000) / 1000]),
      );
    }
  }
  resultados.set(p.id_persona, { eleccion, probabilidades });
  pendientes.push({ simulacion_id: simulacionId, id_persona: p.id_persona, perfil, eleccion, probabilidades });
  await guardar();
}

const cola = personas.filter((p) => !hechas.has(p.id_persona));
const inicio = Date.now();
let hechasAhora = 0;
await Promise.all(Array.from({ length: PARALELO }, async () => {
  for (let p = cola.shift(); p; p = cola.shift()) {
    try {
      await simular(p);
    } catch (error) {
      fallas++;
      console.error(`Persona ${p.id_persona}: ${error.message}`);
    }
    if (++hechasAhora % 100 === 0) {
      const usd = (tokens / 1e6) * USD_POR_MTOK_ENTRADA;
      console.log(`${hechasAhora} personas · ${llamadas} llamadas · ${tokens} tokens · US$ ${usd.toFixed(3)} · ${Math.round((Date.now() - inicio) / 1000)} s`);
    }
  }
}));
await guardar(true);

if (REANUDAR) {
  for (const f of await sql`select id_persona, eleccion, probabilidades from public.respuestas_sinteticas where simulacion_id = ${simulacionId}`) {
    if (!resultados.has(f.id_persona)) resultados.set(f.id_persona, f);
  }
}

const porVariable = [];
for (const v of preguntables) {
  const real = {};
  const simulado = {};
  let peso = 0;
  let aciertos = 0;
  let n = 0;
  for (const p of personas) {
    const r = resultados.get(p.id_persona);
    const codigo = p.respuestas?.[v];
    if (!r?.probabilidades?.[v] || codigo === undefined || codigo === null) continue;
    const w = Number(p.ponderador) || 1;
    const c = String(codigo);
    n++;
    peso += w;
    real[c] = (real[c] ?? 0) + w;
    for (const [k, x] of Object.entries(r.probabilidades[v])) simulado[k] = (simulado[k] ?? 0) + w * x;
    if (r.eleccion[v] === c) aciertos += w;
  }
  if (n < 30) continue;
  const claves = new Set([...Object.keys(real), ...Object.keys(simulado)]);
  let tvd = 0;
  for (const k of claves) tvd += Math.abs((real[k] ?? 0) / peso - (simulado[k] ?? 0) / peso);
  porVariable.push({
    variable: v,
    n,
    acierto: aciertos / peso,
    linea_base: Math.max(...Object.values(real)) / peso,
    distancia: tvd / 2,
  });
}
const media = (k, filas = porVariable) => filas.reduce((s, f) => s + f[k], 0) / (filas.length || 1);
const temas = {};
for (const f of porVariable) (temas[f.variable.replace(/_[^_]*$/, '').replace(/_\d+$/, '')] ??= []).push(f);
const resumen = {
  preguntas: porVariable.length,
  acierto_medio: media('acierto'),
  linea_base_media: media('linea_base'),
  distancia_media: media('distancia'),
  preguntas_sobre_linea_base: porVariable.filter((f) => f.acierto > f.linea_base).length,
  por_tema: Object.fromEntries(Object.entries(temas).map(([t, fs]) => [t, {
    preguntas: fs.length, acierto: media('acierto', fs), linea_base: media('linea_base', fs), distancia: media('distancia', fs),
  }])),
  mejores: porVariable.toSorted((a, b) => a.distancia - b.distancia).slice(0, 5),
  peores: porVariable.toSorted((a, b) => b.distancia - a.distancia).slice(0, 5),
};

const [antes] = await sql`select llamadas, tokens_entrada from public.simulaciones where id = ${simulacionId}`;
const totalTokens = Number(antes.tokens_entrada) + tokens;
await sql`
  update public.simulaciones set
    personas = ${resultados.size}, llamadas = ${antes.llamadas + llamadas}, fallas = ${fallas},
    tokens_entrada = ${totalTokens}, costo_usd = ${(totalTokens / 1e6) * USD_POR_MTOK_ENTRADA},
    resumen = ${sql.json(resumen)}, estado = ${fallas && resultados.size < personas.length ? 'fallida' : 'terminada'},
    terminada_en = now()
  where id = ${simulacionId}`;
const [{ filas }] = await sql`select count(*)::int as filas from public.respuestas_sinteticas`;
await sql`
  insert into public.registro_cargas (tabla, fuente, organismo, fuente_url, cobertura, filas, script, notas, cargado_por, ultima_carga)
  values ('respuestas_sinteticas', 'SubQ Snap 1.3 sobre encuestas reales', 'SubQ (simulado)', ${SUBQ_URL},
          ${`${conf.nombre} N°${EDICION}`}, ${filas}, 'scripts/simular_encuesta.mjs',
          'Datos simulados: una fila por persona real y simulación.', ${quienCarga()}, now())
  on conflict (tabla) do update set filas = excluded.filas, cobertura = excluded.cobertura, ultima_carga = excluded.ultima_carga`;
await sql.end();

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const costo = (tokens / 1e6) * USD_POR_MTOK_ENTRADA;
console.log(`\nSimulación ${simulacionId} · perfil ${VERSION} · ${resultados.size} personas · ${fallas} fallas`);
console.log(`${llamadas} llamadas · ${tokens} tokens de entrada · US$ ${costo.toFixed(4)} · ${Math.round((Date.now() - inicio) / 1000)} s`);
console.log(`Acierto medio ${pct(resumen.acierto_medio)} vs línea base ${pct(resumen.linea_base_media)} · distancia media ${pct(resumen.distancia_media)} · ${resumen.preguntas_sobre_linea_base}/${resumen.preguntas} preguntas sobre la línea base`);
console.table(Object.entries(resumen.por_tema).map(([t, x]) => ({ tema: t, preguntas: x.preguntas, acierto: pct(x.acierto), linea_base: pct(x.linea_base), distancia: pct(x.distancia) })));
