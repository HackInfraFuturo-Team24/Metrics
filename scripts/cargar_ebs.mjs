// Encuesta de Bienestar Social 2023 (Ministerio de Desarrollo Social y Familia): adultos de la RM.
// Todas las preguntas, en código (las etiquetas quedan en ebs_variables; la vista ebs_personas_texto las traduce).
// Uso: node scripts/cargar_ebs.mjs
import fs from 'node:fs';
import { upsert, leerDeZip, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerDta } from './lib/stata.mjs';

const ANIO = 2023;
const ZIP = 'https://bid-ckan.ministeriodesarrollosocial.gob.cl/dataset/f80237f5-9231-40d1-a1f1-ed93751dc2ac/resource/df4a19e6-3c8d-42a0-8a21-2f9cc6c933ec/download/base-de-datos-ebs-2023stata.zip';
await revisarFuente({ tabla: 'ebs_personas', fuente_url: ZIP });

const res = await fetch(ZIP);
if (!res.ok) throw new Error(`MDSF HTTP ${res.status}`);
const dta = leerDeZip(Buffer.from(await res.arrayBuffer()), 'Base de datos EBS 2023.dta', true);
void fs;

const { variables, etiquetas, filas } = leerDta(dta, {
  filtro: (g) => /metropolitana/i.test(String(g('glosa_region') ?? '')),
});
const idx = Object.fromEntries(variables.map((v, i) => [v.nombre, i]));
const limpia = (t) => (t ? t.replace(/^-?\d+\.\s*/, '') : t);
const etq = (n, val) => {
  const vl = variables[idx[n]]?.valueLabel;
  return vl ? limpia(etiquetas[vl]?.[val]) ?? null : null;
};

await upsert('ebs_variables', variables.map((v) => ({
  anio: ANIO, variable: v.nombre, pregunta: v.etiqueta?.replace(new RegExp(`^${v.nombre.replace(/_recat$/, '')}\\.\\s*`), '') ?? null,
  etiquetas: v.valueLabel && etiquetas[v.valueLabel]
    ? Object.fromEntries(Object.entries(etiquetas[v.valueLabel]).map(([k, t]) => [k, limpia(t)])) : null,
  fuente_url: ZIP,
})), 'anio,variable');

const META = new Set(['folio_et_enmascarado', 'id_unico_viv_enmascarado', 'id_hogar', 'id_persona', 'glosa_region', 'glosa_area',
  'cdf_unificado', 'hora_hr', 'fexp', 'estrato_ebs', 'varunit']);
const salida = filas.map((f) => {
  const respuestas = {};
  variables.forEach((v, i) => {
    const x = f[i];
    if (!META.has(v.nombre) && x !== null && x !== undefined && x !== '') respuestas[v.nombre] = x;
  });
  return {
    anio: ANIO,
    id_persona: String(f[idx.folio_et_enmascarado]),
    region: 'Metropolitana',
    area: f[idx.glosa_area] ? String(f[idx.glosa_area]) : null,
    sexo: etq('sg01', f[idx.sg01]),
    tramo_edad: etq('tramoebs2', f[idx.tramoebs2]),
    nivel_educacional: etq('l5_recat', f[idx.l5_recat]),
    decil_autonomo: f[idx.dau_casen] ?? null,
    ponderador: f[idx.fexp],
    respuestas,
    fuente_url: ZIP,
  };
});

await upsert('ebs_personas', salida, 'anio,id_persona', 500);
await registrarCarga({
  tabla: 'ebs_personas', fuente: `Encuesta de Bienestar Social ${ANIO}`, organismo: 'Ministerio de Desarrollo Social y Familia',
  fuente_url: ZIP, cobertura: 'Región Metropolitana', filas: salida.length, script: 'scripts/cargar_ebs.mjs',
  notas: 'Sin comuna (solo región). Respuestas en código: usar la vista ebs_personas_texto. Usar ponderador (fexp).',
});
await registrarCarga({
  tabla: 'ebs_variables', fuente: `Diccionario Encuesta de Bienestar Social ${ANIO}`, organismo: 'Ministerio de Desarrollo Social y Familia',
  fuente_url: ZIP, cobertura: 'Chile', filas: variables.length, script: 'scripts/cargar_ebs.mjs',
});
console.log(`Cargadas ${salida.length} personas de la RM con ${variables.length} variables.`);
