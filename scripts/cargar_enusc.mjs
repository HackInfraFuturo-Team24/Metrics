// ENUSC 2024 (INE): percepción de inseguridad, desórdenes e incivilidades del barrio.
// Solo informantes Kish de la Región Metropolitana y solo las preguntas de percepción (la base completa pesa ~270 MB).
// Etiquetas tomadas del "Diccionario de variables ENUSC 2024" (INE, julio 2025). Licencia CC BY-SA 4.0: citar al INE.
// Uso: node scripts/cargar_enusc.mjs
import { upsert, num, revisarFuente, registrarCarga } from './lib/comun.mjs';

const ANIO = 2024;
const CSV = 'https://www.ine.gob.cl/docs/default-source/seguridad-ciudadana/bbdd/2024/base-de-datos---enusc-2024-csv.csv';
const DICC = 'https://www.ine.gob.cl/docs/default-source/seguridad-ciudadana/manuales/2024/diccionario-de-variables---enusc-2024e7482a2568a84bbbba377cfddc160293.pdf';
await revisarFuente({ tabla: 'enusc_respuestas', fuente_url: CSV });

// ---------- Diccionario (variables de percepción) ----------
const NS = { 88: 'No sabe', 99: 'No responde', 96: 'Sin dato' };
const AUMENTO = { 1: 'Aumentó', 2: 'Se mantuvo', 3: 'Disminuyó', ...NS };
const SEGURIDAD = { 1: 'Muy inseguro/a', 2: 'Inseguro/a', 3: 'Seguro/a', 4: 'Muy seguro/a', 85: 'No aplica', ...NS };
const FRECUENCIA = { 1: 'Nunca', 2: 'Casi nunca', 3: 'Ocasionalmente', 4: 'Casi siempre', 5: 'Siempre', ...NS };
const FUENTE = {
  1: 'La experiencia personal', 2: 'Información proporcionada por familiares',
  3: 'Otras personas no familiares (amigos, vecinos, conocidos)', 4: 'Redes sociales (Facebook, Twitter, TikTok y similares)',
  5: 'Noticias en televisión', 6: 'Otros programas de televisión (matinales, documentales, especiales)',
  7: 'Periódicos nacionales', 8: 'Periódicos regionales o locales', 9: 'Radio', 77: 'Otros', ...NS,
};
const SINO_AUMENTO = { 1: 'Aumentó', 0: 'No aumentó' };

const INSEG = 'Durante los últimos doce meses, según su experiencia, ¿qué tan seguro/a se siente…? ';
const LUGARES = [
  'Trasladándose en su vehículo', 'Esperando transporte público', 'Trasladándose en buses o micros de transporte público',
  'Trasladándose en taxis o colectivos', 'Trasladándose en vehículos de aplicación (Uber, Cabify, Didi o similar)',
  'Trasladándose en Metro, Biotrén, Merval o Metrotren', 'En un restaurante, bar, pub, café, discoteque u otro lugar de recreación',
  'En un terminal de buses o ferrocarriles', 'En un terminal aéreo o aeropuerto', 'En centros comerciales o malls',
  'En una bencinera o servicentro', 'En plazas o parques de su barrio', 'En comercios de su barrio', 'En su lugar de trabajo',
  'En su lugar de estudio', 'En el banco',
];
const DESORD = 'Durante los últimos doce meses ¿con qué frecuencia suceden los siguientes desórdenes en su barrio? ';
const DESORDENES = [
  'Rayados, marcas o pinturas sin autorización', 'Personas que habitan y/o duermen en la calle', 'Comercio ilegal',
  'Consumo de alcohol o droga en la vía pública', 'Venta clandestina de alcohol', 'Sitios eriazos descuidados o acumulación de basura',
  'Prostitución o comercio sexual', 'Lanzamiento de fuegos artificiales',
];
const INCIV = 'Durante los últimos doce meses ¿con qué frecuencia suceden las siguientes situaciones delictivas en su barrio? ';
const INCIVILIDADES = [
  'Vandalismo o daño a la propiedad (sin contar rayados)', 'Amenazas o peleas entre vecinos', 'Presencia de pandillas violentas',
  'Peleas callejeras con armas blancas o de fuego', 'Peleas callejeras sin armas',
];

const variables = {
  P_AUMENTO_PAIS: ['Pensando en la delincuencia, durante los últimos doce meses la delincuencia en el PAÍS...', AUMENTO],
  P_AUMENTO_COM: ['Pensando en la delincuencia, durante los últimos doce meses la delincuencia en su COMUNA...', AUMENTO],
  P_AUMENTO_BARRIO: ['Pensando en la delincuencia, durante los últimos doce meses la delincuencia en su BARRIO...', AUMENTO],
  P_FUENTE_INFO_PAIS_1: ['Principal fuente de información para formarse una opinión sobre la delincuencia en el PAÍS', FUENTE],
  P_FUENTE_INFO_COM_1: ['Principal fuente de información para formarse una opinión sobre la delincuencia en su COMUNA', FUENTE],
  P_FUENTE_INFO_BARRIO_1: ['Principal fuente de información para formarse una opinión sobre la delincuencia en su BARRIO', FUENTE],
  P_INSEG_OSCURO_1: ['¿Qué tan seguro/a se siente caminando solo/a por su barrio cuando ya está oscuro?', SEGURIDAD],
  P_INSEG_DIA_1: ['¿Qué tan seguro/a se siente caminando solo/a por su barrio durante el día?', SEGURIDAD],
  P_INSEG_OSCURO_2: ['¿Qué tan seguro/a se siente solo/a en su casa cuando ya está oscuro?', SEGURIDAD],
  P_INSEG_DIA_2: ['¿Qué tan seguro/a se siente solo/a en su casa durante el día?', SEGURIDAD],
  PAD: ['Indicador: percepción de aumento de la delincuencia en el país', SINO_AUMENTO],
  PADC: ['Indicador: percepción de aumento de la delincuencia en su comuna', SINO_AUMENTO],
  PADB: ['Indicador: percepción de aumento de la delincuencia en su barrio', SINO_AUMENTO],
};
LUGARES.forEach((l, i) => (variables[`P_INSEG_LUGARES_${i + 1}`] = [INSEG + l, SEGURIDAD]));
DESORDENES.forEach((d, i) => (variables[`P_DESORDENES_${i + 1}`] = [DESORD + d, FRECUENCIA]));
INCIVILIDADES.forEach((d, i) => (variables[`P_INCIVILIDADES_${i + 1}`] = [INCIV + d, FRECUENCIA]));

const TRAMO = { 1: '15 a 19 años', 2: '20 a 29 años', 3: '30 a 39 años', 4: '40 a 49 años', 5: '50 a 59 años', 6: '60 a 69 años', 7: '70 años o más' };
const SEXO = { 1: 'Hombre', 2: 'Mujer' };
const NIVEL = { 0: 'Nunca asistió a educación formal', 1: 'Educación básica', 2: 'Educación secundaria', 3: 'Educación superior' };
const NSE = { 1: 'NSE bajo', 2: 'NSE medio', 3: 'NSE alto' };

await upsert('enusc_variables', Object.entries(variables).map(([variable, [pregunta, etiquetas]]) => ({
  anio: ANIO, variable, pregunta, etiquetas, fuente_url: DICC,
})), 'anio,variable');

// ---------- Datos: lectura en streaming, línea a línea ----------
const partir = (linea) => {
  const out = []; let campo = '', comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (comillas) { if (c === '"' && linea[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') comillas = false; else campo += c; }
    else if (c === '"') comillas = true;
    else if (c === ';') { out.push(campo); campo = ''; }
    else campo += c;
  }
  out.push(campo);
  return out;
};

const res = await fetch(CSV);
if (!res.ok) throw new Error(`INE HTTP ${res.status}`);
const decoder = new TextDecoder('utf-8');
let resto = '', cab = null, idx = null, leidas = 0;
const filas = [];

const procesar = (linea) => {
  if (!linea) return;
  const f = partir(linea.replace(/\r$/, ''));
  if (!cab) { cab = f; idx = Object.fromEntries(cab.map((k, i) => [k, i])); return; }
  leidas++;
  const g = (k) => f[idx[k]];
  if (g('enc_region') !== '13' || g('Kish') !== '1') return;
  const respuestas = {};
  for (const [v, [, etiq]] of Object.entries(variables)) {
    if (idx[v] === undefined) continue;
    const valor = num(g(v));
    if (valor === null) continue;
    respuestas[v] = valor;
  }
  filas.push({
    anio: ANIO, id_persona: g('rph_ID'), id_hogar: g('idhogar'), region_cod: 13,
    tramo_edad: TRAMO[g('rph_edad')] ?? null, sexo: SEXO[g('rph_sexo')] ?? null,
    nivel_educativo: NIVEL[g('rph_nivel')] ?? null, nse: NSE[g('rph_nse')] ?? null,
    ponderador: num(g('Fact_Pers_Reg')), respuestas, fuente_url: CSV,
  });
};

for await (const trozo of res.body) {
  resto += decoder.decode(trozo, { stream: true });
  const lineas = resto.split('\n');
  resto = lineas.pop();
  lineas.forEach(procesar);
}
procesar(resto);

await upsert('enusc_respuestas', filas, 'anio,id_persona', 500);
await registrarCarga({
  tabla: 'enusc_respuestas', fuente: `ENUSC ${ANIO}: percepción de inseguridad, desórdenes e incivilidades (informantes Kish)`, organismo: 'INE',
  fuente_url: CSV, cobertura: 'Región Metropolitana (urbana)', filas: filas.length, script: 'scripts/cargar_enusc.mjs',
  notas: `Filtrado de ${leidas} registros nacionales. Usar ponderador (Fact_Pers_Reg). La base pública no trae comuna. Licencia CC BY-SA 4.0 (citar INE).`,
});
await registrarCarga({
  tabla: 'enusc_variables', fuente: `Diccionario ENUSC ${ANIO} (variables de percepción cargadas)`, organismo: 'INE',
  fuente_url: DICC, cobertura: 'Chile', filas: Object.keys(variables).length, script: 'scripts/cargar_enusc.mjs',
});
console.log(`Leídos ${leidas} registros; cargadas ${filas.length} personas (Kish, RM) con ${Object.keys(variables).length} variables de percepción.`);
