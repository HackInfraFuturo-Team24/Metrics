// Encuesta Nacional de Medio Ambiente 2018 (Ministerio del Medio Ambiente, aplicada por DESUC-UC).
// 7.601 personas con comuna; incluye respuestas abiertas (texto escrito por la persona).
// Etiquetas tomadas del libro de códigos oficial (.docx).
// Uso: node scripts/cargar_enma.mjs
import { upsert, leerDeZip, leerXlsx, num, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';

const ANIO = 2018;
const BASE = 'https://mma.gob.cl/wp-content/uploads/2018/03/Base-en-excel-Encuesta-Nacional-de-Medio-Ambiente-2018.xlsx';
const LIBRO = 'https://mma.gob.cl/wp-content/uploads/2018/03/Libro-de-codigos-Encuesta-Nacional-de-Medioa-Ambiente-2018.docx';
await revisarFuente({ tabla: 'enma_respuestas', fuente_url: BASE });

const bajar = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u} HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

const [cab, ...datos] = leerXlsx(await bajar(BASE));
const columnas = new Set(cab);

// ---------- Libro de códigos: VAR / "Etiqueta" / pregunta / "Valores válidos" / código, etiqueta, ... ----------
const docx = leerDeZip(await bajar(LIBRO), 'word/document.xml');
const lineas = [...docx.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
  .map((p) => [...p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join('').trim())
  .filter(Boolean);
const dic = new Map();
let actual = null;
for (let i = 0; i < lineas.length; i++) {
  const l = lineas[i];
  if (columnas.has(l) && ['Etiqueta', 'Valores válidos'].includes(lineas[i + 1])) {
    actual = dic.get(l) ?? { anio: ANIO, variable: l, pregunta: null, etiquetas: {}, fuente_url: LIBRO };
    dic.set(l, actual);
    continue;
  }
  if (!actual) continue;
  if (l === 'Etiqueta') { actual.pregunta = (lineas[i + 1] ?? '').replace(new RegExp(`^${actual.variable}\\s*`), '') || null; i++; continue; }
  if (/^Valores (válidos|perdidos)$/.test(l)) continue;
  if (/^-?\d+(\.\d+)?$/.test(l) && lineas[i + 1] && !/^-?\d+(\.\d+)?$/.test(lineas[i + 1]) && !columnas.has(lineas[i + 1])) {
    actual.etiquetas[l] = lineas[i + 1];
    i++;
  }
}
await upsert('enma_variables', [...dic.values()], 'anio,variable');

// ---------- Respuestas ----------
const META = new Set(['ID', 'COMUNA', 'REGION', 'NSE', 'TNSE', 'NEDAD', 'TEDAD', 'ZONAS', 'CUOTA', 'POND']);
const etiqueta = (v, valor) => dic.get(v)?.etiquetas?.[String(valor)] ?? null;
const vacio = (x) => x === undefined || x === null || String(x).trim() === '' || String(x).trim() === '.';

const filas = datos.map((r) => {
  const o = Object.fromEntries(cab.map((k, j) => [k, r[j]]));
  const respuestas = {};
  for (const [k, raw] of Object.entries(o)) {
    if (META.has(k) || vacio(raw)) continue;
    const n = num(raw);
    respuestas[k] = n ?? String(raw).trim();
  }
  return {
    anio: ANIO,
    id_persona: txt(o.ID),
    comuna_cod: txt(o.COMUNA),
    comuna: etiqueta('COMUNA', o.COMUNA),
    region: etiqueta('REGION', o.REGION) ?? txt(o.REGION),
    nse: etiqueta('NSE', o.NSE) ?? etiqueta('TNSE', o.TNSE) ?? txt(o.NSE),
    tramo_edad: etiqueta('TEDAD', o.TEDAD) ?? txt(o.TEDAD),
    zona: etiqueta('ZONAS', o.ZONAS) ?? txt(o.ZONAS),
    ponderador: num(o.POND),
    respuestas,
    fuente_url: BASE,
  };
}).filter((f) => f.id_persona);

await upsert('enma_respuestas', filas, 'anio,id_persona', 500);
const rm = filas.filter((f) => String(f.comuna_cod).startsWith('13')).length;
await registrarCarga({
  tabla: 'enma_respuestas', fuente: `Encuesta Nacional de Medio Ambiente ${ANIO} (MMA / DESUC-UC)`, organismo: 'Ministerio del Medio Ambiente',
  fuente_url: BASE, cobertura: 'Chile (113 comunas urbanas)', filas: filas.length, script: 'scripts/cargar_enma.mjs',
  notas: `Incluye ${rm} personas de comunas de la RM (comuna_cod 13xxx). Encuesta telefónica; usar ponderador. Respuestas abiertas en respuestas (texto); con etiquetas en la vista enma_respuestas_etiquetadas.`,
});
await registrarCarga({
  tabla: 'enma_variables', fuente: `Libro de códigos ENMA ${ANIO}`, organismo: 'Ministerio del Medio Ambiente',
  fuente_url: LIBRO, cobertura: 'Chile', filas: dic.size, script: 'scripts/cargar_enma.mjs',
});
console.log(`Cargadas ${filas.length} personas (${rm} de la RM) y ${dic.size} variables con etiquetas.`);
