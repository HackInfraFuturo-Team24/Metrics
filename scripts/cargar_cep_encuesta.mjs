// Encuestas CEP de opinión pública: diccionario y respuestas individuales anónimas (todas las regiones).
// Fuente: Centro de Estudios Públicos (cepchile.cl). Libre acceso; citar cada encuesta, por ejemplo:
//   Centro de Estudios Públicos. Estudio Nacional de Opinión Pública 96, abril-mayo 2026. CEP0088-v1.
// Para agregar una ola: sumar un objeto a ENCUESTAS con la base (.zip con CSV) y el diccionario (.xlsx).
// Uso: node scripts/cargar_cep_encuesta.mjs
import { upsert, parseCSV, leerDeZip, leerXlsx, num, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';

const S = 'https://static.cepchile.cl/uploads/cepchile';
const ENCUESTAS = [
  {
    numero: 93, periodo: 'marzo-abril 2025', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-93-marzo-abril-2025/',
    base: `${S}/2025/05/14-162841_sbt2_bases-93-20250514T162816Z-1-001.zip`, csv: 'bases 93/base_93.csv',
    dicc: `${S}/2025/05/14-162747_f63n_Diccionario-de-variables-CEP-93.xlsx`,
  },
  {
    numero: 94, periodo: 'mayo-junio 2025 (especial CEP-ISSP orientaciones laborales)',
    pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-94-mayo-junio-2025-issp-orientaciones-laborales/',
    base: `${S}/2025/07/17-153422_wp39_Base_ECEP_94.zip`, csv: 'bases/base_94.csv',
    dicc: `${S}/2025/07/17-153158_rtfs_Diccionario-de-variables-CEP-94.xlsx`,
  },
  {
    numero: 95, periodo: 'septiembre-octubre 2025', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-95-septiembre-octubre-2025/',
    base: `${S}/2025/10/03-213046_q28g_bases-20251103T213035Z-1-001.zip`, csv: 'bases/cep95.csv',
    dicc: `${S}/2025/10/03-212935_j96p_diccionario_base_95.xlsx`,
  },
  {
    numero: 96, periodo: 'abril-mayo 2026', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-96-abril-mayo-2026/',
    base: `${S}/2026/06/17-215609_gn0q_bases-96-2026.zip`, csv: 'bases/base96.csv',
    dicc: `${S}/2026/06/17-215424_04t2_diccionario_base_96.xlsx`,
  },
];
await revisarFuente({ tabla: 'cep_respuestas', fuente_url: ENCUESTAS.at(-1).base });

const bajar = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u} HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};
const META = new Set(['id_bu', 'id_bu_encuesta', 'encuesta', 'encuesta_a', 'encuesta_m', 'pond', 'secu', 'estrato', 'ump']);

let totalPersonas = 0, totalRM = 0, totalVariables = 0;
for (const e of ENCUESTAS) {
  // 1) Diccionario: filas [variable, pregunta, alternativa, etiqueta]
  const dic = new Map();
  for (const [variable, pregunta, alt, etiqueta] of leerXlsx(await bajar(e.dicc)).slice(1)) {
    if (!variable) continue;
    if (!dic.has(variable)) dic.set(variable, { encuesta: e.numero, variable, pregunta: txt(pregunta), etiquetas: {}, fuente_url: e.dicc });
    if (alt !== undefined && alt !== '') dic.get(variable).etiquetas[String(alt).trim()] = txt(etiqueta);
  }
  await upsert('cep_variables', [...dic.values()], 'encuesta,variable');

  // 2) Respuestas (códigos; el texto se ve en la vista cep_respuestas_etiquetadas)
  const etiqueta = (v, valor) => dic.get(v)?.etiquetas?.[String(valor)] ?? null;
  const filas = parseCSV(leerDeZip(await bajar(e.base), e.csv)).map((r) => {
    const respuestas = {};
    for (const [k, raw] of Object.entries(r)) {
      if (META.has(k) || raw === '' || raw === 'NA') continue;
      respuestas[k] = num(raw) ?? raw;
    }
    return {
      encuesta: e.numero,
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
      fuente_url: e.base,
    };
  }).filter((f) => f.id_persona);
  await upsert('cep_respuestas', filas, 'encuesta,id_persona', 300);

  const rm = filas.filter((f) => f.region_cod === 13).length;
  totalPersonas += filas.length; totalRM += rm; totalVariables += dic.size;
  console.log(`CEP ${e.numero} (${e.periodo}): ${filas.length} personas (${rm} RM), ${dic.size} variables.`);
}

const lista = ENCUESTAS.map((e) => `N°${e.numero} ${e.periodo}`).join('; ');
await registrarCarga({
  tabla: 'cep_respuestas', fuente: `Encuestas CEP, respuestas individuales (${ENCUESTAS.map((e) => e.numero).join(', ')})`, organismo: 'CEP',
  fuente_url: ENCUESTAS.at(-1).base, cobertura: 'Chile (todas las regiones)', filas: totalPersonas, script: 'scripts/cargar_cep_encuesta.mjs',
  notas: `${lista}. Incluye ${totalRM} personas de la RM. Usar ponderador; filtrar por columna encuesta. Diccionario en cep_variables. Citar CEP, Estudio Nacional de Opinión Pública N°.`,
});
await registrarCarga({
  tabla: 'cep_variables', fuente: 'Diccionarios de variables Encuestas CEP', organismo: 'CEP',
  fuente_url: ENCUESTAS.at(-1).dicc, cobertura: 'Chile', filas: totalVariables, script: 'scripts/cargar_cep_encuesta.mjs',
});
console.log(`Total: ${totalPersonas} personas (${totalRM} de la RM) en ${ENCUESTAS.length} encuestas.`);
