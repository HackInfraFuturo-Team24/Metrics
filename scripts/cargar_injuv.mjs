// Encuesta Nacional de Juventudes 2025 (INJUV): jóvenes 15-29 y adultos 30-59, con comuna.
// Solo Región Metropolitana. Se lee el archivo Stata oficial con scripts/lib/stata.mjs (sin dependencias).
// El .rar se descomprime con "tar" (incluido en Windows 10+ y macOS).
// Uso: node scripts/cargar_injuv.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { upsert, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerDta } from './lib/stata.mjs';

const ANIO = 2025;
const RAR = 'https://www.injuv.gob.cl/sites/default/files/bbdd_juventudes_y_personas_adultas.rar';
const DTA = 'BBDD juventudes y personas adultas/Base Final 2025 2.dta';
await revisarFuente({ tabla: 'injuv_respuestas', fuente_url: RAR });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'injuv-'));
try {
  const res = await fetch(RAR);
  if (!res.ok) throw new Error(`INJUV HTTP ${res.status}`);
  fs.writeFileSync(path.join(dir, 'bbdd.rar'), Buffer.from(await res.arrayBuffer()));
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-xf', 'bbdd.rar', DTA], { cwd: dir });
  const { variables, etiquetas, filas } = leerDta(fs.readFileSync(path.join(dir, DTA)));

  // Diccionario
  await upsert('injuv_variables', variables.map((v) => ({
    anio: ANIO, variable: v.nombre, pregunta: v.etiqueta?.replace(new RegExp(`^${v.nombre}\\.\\s*`), '') ?? null,
    etiquetas: v.valueLabel ? etiquetas[v.valueLabel] ?? null : null, fuente_url: RAR,
  })), 'anio,variable');

  // Respuestas (RM)
  const idx = Object.fromEntries(variables.map((v, i) => [v.nombre, i]));
  const etq = (nombre, valor) => {
    const vl = variables[idx[nombre]]?.valueLabel;
    return vl ? etiquetas[vl]?.[valor] ?? null : null;
  };
  const META = new Set(['folio_mapa', 'folio_encuesta', 'key', 'region', 'region_ord', 'nom_comuna', 'area', 'tipo_muestra', 'pond']);
  const salida = filas
    .filter((f) => f[idx.region] === 13)
    .map((f) => {
      const respuestas = {};
      variables.forEach((v, i) => {
        const valor = f[i];
        if (META.has(v.nombre) || valor === null || valor === '') return;
        respuestas[v.nombre] = valor;
      });
      return {
        anio: ANIO,
        id_persona: String(f[idx.key] ?? f[idx.folio_encuesta]),
        comuna: txt(f[idx.nom_comuna]),
        region_cod: 13,
        area: etq('area', f[idx.area])?.trim() ?? null,
        muestra: etq('tipo_muestra', f[idx.tipo_muestra]),
        sexo: etq('sexo_sel_fin', f[idx.sexo_sel_fin]),
        edad: f[idx.edad_sel_fin],
        tramo_edad: etq('tramos_edad', f[idx.tramos_edad]),
        ponderador: f[idx.pond],
        respuestas, fuente_url: RAR,
      };
    });

  await upsert('injuv_respuestas', salida, 'anio,id_persona', 200);
  await registrarCarga({
    tabla: 'injuv_respuestas', fuente: `Encuesta Nacional de Juventudes ${ANIO} (jóvenes 15-29 y adultos 30-59)`, organismo: 'INJUV',
    fuente_url: RAR, cobertura: 'Región Metropolitana', filas: salida.length, script: 'scripts/cargar_injuv.mjs',
    notas: `${new Set(salida.map((s) => s.comuna)).size} comunas. Usar ponderador (pond). Diccionario en injuv_variables.`,
  });
  await registrarCarga({
    tabla: 'injuv_variables', fuente: `Diccionario Encuesta Nacional de Juventudes ${ANIO}`, organismo: 'INJUV',
    fuente_url: RAR, cobertura: 'Chile', filas: variables.length, script: 'scripts/cargar_injuv.mjs',
  });
  console.log(`Cargadas ${salida.length} personas de la RM (${new Set(salida.map((s) => s.comuna)).size} comunas) y ${variables.length} variables.`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
