// Encuestas CEP de opinión pública: diccionario y respuestas individuales anónimas (todas las regiones).
// Fuente: Centro de Estudios Públicos (cepchile.cl). Libre acceso; citar cada encuesta, por ejemplo:
//   Centro de Estudios Públicos. Estudio Nacional de Opinión Pública 96, abril-mayo 2026. CEP0088-v1.
// Para agregar una ola: sumar un objeto a ENCUESTAS con la base (.zip con CSV) y el diccionario (.xlsx).
// Uso: node scripts/cargar_cep_encuesta.mjs [--local]   (con --local escribe en el Postgres local; ahí están las olas 89-96)
import { upsert, parseCSV, leerDeZip, leerXlsx, num, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';

const S = 'https://static.cepchile.cl/uploads/cepchile';
const ENCUESTAS = [
  {
    numero: 89, periodo: 'junio-julio 2023', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-89/',
    base: `${S}/2023/07/Base-de-datos_ECEP_89.zip`, csv: 'Base de datos_ECEP_89/base_89.csv',
    dicc: `${S}/2023/07/Diccionario-de-variables-CEP-89.xlsx`,
  },
  {
    numero: 90, periodo: 'septiembre-octubre 2023', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-90/',
    base: `${S}/2023/11/Bases-CEP-90-1.zip`, csv: 'base_90.csv',
    dicc: `${S}/2023/11/Diccionario-Variables-CEP-90_v3.xlsx`,
  },
  {
    numero: 91, periodo: 'junio-julio 2024', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-91/',
    base: `${S}/2024/07/06-221347_zl4o_Bases-Encuesta-CEP-91.zip`, csv: 'bases 91/base_91.csv',
    dicc: `${S}/2024/07/06-220103_ncia_Diccionario-de-variables-CEP-91.xlsx`,
  },
  {
    numero: 92, periodo: 'agosto-septiembre 2024', pagina: 'https://www.cepchile.cl/encuesta/encuesta-cep-n-92-2/',
    base: `${S}/2024/10/15-122355_ylvm_Base-de-datos-Encuesta-92.zip`, csv: 'Base de datos Encuesta 92/base_92_14092026.csv',
    dicc: `${S}/2024/10/20-204623_7gqn_Diccionario-de-variables-CEP-92_v2.xlsx`,
  },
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
  // 1) Diccionario. Columnas según el encabezado: variable, pregunta, [ítem], alternativa, etiqueta
  //    (CEP 89-91 traen además "Ítem" y "Proporción"; desde la 92 son solo cuatro columnas).
  const dic = new Map();
  const [cab, ...resto] = leerXlsx(await bajar(e.dicc));
  const col = (nombre) => cab.findIndex((c) => String(c ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase() === nombre);
  const [iVar, iPreg, iItem, iAlt, iEt] = ['variable', 'pregunta', 'item', 'alternativa', 'etiqueta'].map(col);
  if (iVar < 0 || iPreg < 0 || iAlt < 0 || iEt < 0) throw new Error(`Diccionario CEP ${e.numero}: encabezado inesperado ${JSON.stringify(cab)}`);
  for (const fila of resto) {
    const variable = txt(fila[iVar]);
    const pregunta = [txt(fila[iPreg]), iItem >= 0 ? txt(fila[iItem]) : null].filter(Boolean).join(' — ');
    const alt = fila[iAlt], etiqueta = fila[iEt];
    if (!variable) continue;
    if (!dic.has(variable)) dic.set(variable, { encuesta: e.numero, variable, pregunta: pregunta || null, etiquetas: {}, fuente_url: e.dicc });
    if (alt !== undefined && alt !== null && alt !== '') dic.get(variable).etiquetas[String(alt).trim().replace(/.0$/, '')] = txt(etiqueta);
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
      // La CEP 89 trae la región en "region" en vez de "region_3"
      region: r.region_3 !== undefined ? etiqueta('region_3', r.region_3) : etiqueta('region', r.region),
      region_cod: num(r.region_3 ?? r.region),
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
