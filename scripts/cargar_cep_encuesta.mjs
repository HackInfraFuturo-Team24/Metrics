// Encuesta CEP de opinión pública (N°96, abril-mayo 2026): diccionario y respuestas individuales anónimas.
// Fuente: Centro de Estudios Públicos (cepchile.cl). Libre acceso, citar:
//   Centro de Estudios Públicos. Estudio Nacional de Opinión Pública 96, abril-mayo 2026. CEP0088-v1.
// Uso: node scripts/cargar_cep_encuesta.mjs
import { upsert, parseCSV, leerDeZip, leerXlsx, num, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';

const ENCUESTA = 96;
const PAGINA = 'https://www.cepchile.cl/encuesta/encuesta-cep-n-96-abril-mayo-2026/';
const BASE = 'https://static.cepchile.cl/uploads/cepchile/2026/06/17-215609_gn0q_bases-96-2026.zip';
const DICC = 'https://static.cepchile.cl/uploads/cepchile/2026/06/17-215424_04t2_diccionario_base_96.xlsx';
await revisarFuente({ tabla: 'cep_respuestas', fuente_url: BASE });

const bajar = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u} HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

// 1) Diccionario: filas [variable, pregunta, alternativa, etiqueta]
const dic = new Map();
for (const [variable, pregunta, alt, etiqueta] of leerXlsx(await bajar(DICC)).slice(1)) {
  if (!variable) continue;
  if (!dic.has(variable)) dic.set(variable, { encuesta: ENCUESTA, variable, pregunta: txt(pregunta), etiquetas: {}, fuente_url: DICC });
  if (alt !== undefined && alt !== '') dic.get(variable).etiquetas[String(alt).trim()] = txt(etiqueta);
}
await upsert('cep_variables', [...dic.values()], 'encuesta,variable');

// 2) Respuestas
const csv = leerDeZip(await bajar(BASE), 'bases/base96.csv');
const META = new Set(['id_bu', 'id_bu_encuesta', 'encuesta_a', 'encuesta_m', 'pond', 'secu', 'estrato', 'ump']);
const etiqueta = (v, valor) => dic.get(v)?.etiquetas?.[String(valor)] ?? null;

const filas = parseCSV(csv).map((r) => {
  const respuestas = {};
  for (const [k, raw] of Object.entries(r)) {
    if (META.has(k) || raw === '' || raw === 'NA') continue;
    const valor = num(raw) ?? raw;
    respuestas[k] = valor;
  }
  return {
    encuesta: ENCUESTA,
    id_persona: r.id_bu_encuesta || r.id_bu,
    anio: num(r.encuesta_a),
    mes: num(r.encuesta_m),
    region: etiqueta('region_3', r.region_3),
    region_cod: num(r.region_3),
    zona: etiqueta('zona_u_r', r.zona_u_r),
    gse: etiqueta('gse', r.gse),
    edad: num(r.edad),
    sexo: etiqueta('sexo', r.sexo),
    ponderador: num(r.pond),
    respuestas,
    fuente_url: BASE,
  };
}).filter((f) => f.id_persona);

await upsert('cep_respuestas', filas, 'encuesta,id_persona', 300);
const rm = filas.filter((f) => f.region_cod === 13).length;
await registrarCarga({
  tabla: 'cep_respuestas', fuente: `Encuesta CEP N°${ENCUESTA} (abril-mayo 2026), respuestas individuales`, organismo: 'CEP',
  fuente_url: BASE, cobertura: 'Chile (todas las regiones)', filas: filas.length, script: 'scripts/cargar_cep_encuesta.mjs',
  notas: `Incluye ${rm} personas de la RM. Usar ponderador. Diccionario en cep_variables. Citar: CEP, Estudio Nacional de Opinión Pública 96, CEP0088-v1. Página: ${PAGINA}`,
});
await registrarCarga({
  tabla: 'cep_variables', fuente: `Diccionario de variables Encuesta CEP N°${ENCUESTA}`, organismo: 'CEP',
  fuente_url: DICC, cobertura: 'Chile', filas: dic.size, script: 'scripts/cargar_cep_encuesta.mjs',
});
console.log(`Cargadas ${filas.length} personas (${rm} de la RM) y ${dic.size} variables de la Encuesta CEP ${ENCUESTA}.`);
