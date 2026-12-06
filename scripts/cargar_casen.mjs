// CASEN 2024 (Ministerio de Desarrollo Social y Familia): adultos (18+) de la Región Metropolitana.
// Perfil socioeconómico + entorno del barrio + participación, con comuna (base auxiliar oficial).
// El archivo descomprimido pesa ~1,6 GB: se lee localmente y solo se suben ~50 variables de la RM.
// Uso: node scripts/cargar_casen.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerDta } from './lib/stata.mjs';

const ANIO = 2024;
const B = 'https://bid-ckan.ministeriodesarrollosocial.gob.cl/dataset/105286d9-10a8-410a-b060-a335f3168a46/resource';
const ZIP = `${B}/eb715dc7-76ee-4857-af52-8b2e24991013/download/casen_2024stata.zip`;
const COMUNAS = `${B}/8a8136a7-a842-47fc-8c2f-50806131645a/download/casen_2024_provincia_comuna.dta`;
await revisarFuente({ tabla: 'casen_personas', fuente_url: ZIP });

// Variables que se suben en "respuestas" (además de las columnas de perfil)
const VARIABLES = [
  'edad', 'sexo', 'pco1', 'ecivil', 'e6a', 'educc', 'esc', 'activ', 'o1', 'oficio1_08', 's13',
  'r1a', 'r3', 'r6', 'r9a', 'r9o', 'r9t', 'r14',
  'v35a', 'v35b', 'v35c', 'v35d',
  'v36a', 'v36b', 'v36c', 'v36d', 'v36e',
  'v37a', 'v37b', 'v37c', 'v37d', 'v37e', 'v37f', 'v37g',
  'dau', 'qaut', 'pobreza', 'pobreza_multi', 'numper', 'tipohogar', 'ind_hacina', 'ind_cal_glob', 'area',
];
const META = ['folio', 'id_persona', 'region', 'expr'];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casen-'));
try {
  const bajar = async (u, destino) => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`${u} HTTP ${r.status}`);
    fs.writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
  };
  await bajar(ZIP, path.join(dir, 'casen.zip'));
  await bajar(COMUNAS, path.join(dir, 'comunas.dta'));
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  execFileSync(tar, ['-xf', 'casen.zip'], { cwd: dir });
  fs.rmSync(path.join(dir, 'casen.zip'));

  // Comuna por persona (base auxiliar)
  const cb = leerDta(fs.readFileSync(path.join(dir, 'comunas.dta')));
  const ci = Object.fromEntries(cb.variables.map((v, i) => [v.nombre, i]));
  const etqComuna = cb.etiquetas[cb.variables[ci.comuna].valueLabel] ?? {};
  const comunaDe = new Map(cb.filas.map((f) => [`${f[ci.folio]}|${f[ci.id_persona]}`, {
    cod: f[ci.comuna], nombre: etqComuna[f[ci.comuna]] ?? null, expc: f[ci.expc],
  }]));

  // Base principal: solo RM y 18+
  const { variables, etiquetas, filas } = leerDta(fs.readFileSync(path.join(dir, 'casen_2024.dta')), {
    columnas: new Set([...META, ...VARIABLES]),
    filtro: (g) => g('region') === 13 && g('edad') >= 18,
  });
  const idx = Object.fromEntries(variables.map((v, i) => [v.nombre, i]));
  const etq = (n, val) => {
    const vl = variables[idx[n]]?.valueLabel;
    const t = vl ? etiquetas[vl]?.[val] : null;
    return t ? t.replace(/^\d+\.\s*/, '') : null;
  };

  await upsert('casen_variables', VARIABLES.filter((n) => idx[n] !== undefined).map((n) => {
    const v = variables[idx[n]];
    const tabla = v.valueLabel ? etiquetas[v.valueLabel] ?? null : null;
    return {
      anio: ANIO, variable: n, pregunta: v.etiqueta?.replace(new RegExp(`^${n}\\.\\s*`), '') ?? null,
      etiquetas: tabla ? Object.fromEntries(Object.entries(tabla).map(([k, t]) => [k, t.replace(/^\d+\.\s*/, '')])) : null,
      fuente_url: ZIP,
    };
  }), 'anio,variable');

  const salida = filas.map((f) => {
    const respuestas = {};
    for (const n of VARIABLES) if (idx[n] !== undefined && f[idx[n]] !== null && f[idx[n]] !== undefined && f[idx[n]] !== '') respuestas[n] = f[idx[n]];
    const com = comunaDe.get(`${f[idx.folio]}|${f[idx.id_persona]}`);
    return {
      anio: ANIO,
      folio: String(f[idx.folio]),
      id_persona: f[idx.id_persona],
      comuna: com?.nombre ?? null,
      comuna_cod: com?.cod ?? null,
      area: etq('area', f[idx.area]),
      sexo: etq('sexo', f[idx.sexo]),
      edad: f[idx.edad],
      jefatura: etq('pco1', f[idx.pco1]),
      nivel_educacional: etq('educc', f[idx.educc]),
      actividad: etq('activ', f[idx.activ]),
      decil_autonomo: f[idx.dau],
      pobreza: etq('pobreza', f[idx.pobreza]),
      ponderador: f[idx.expr],
      ponderador_comunal: com?.expc ?? null,
      respuestas,
      fuente_url: ZIP,
    };
  });

  await upsert('casen_personas', salida, 'anio,folio,id_persona', 1000);
  const comunas = new Set(salida.map((s) => s.comuna).filter(Boolean)).size;
  await registrarCarga({
    tabla: 'casen_personas', fuente: `CASEN ${ANIO}: adultos 18+ (perfil, entorno del barrio, participación)`, organismo: 'Ministerio de Desarrollo Social y Familia',
    fuente_url: ZIP, cobertura: 'Región Metropolitana', filas: salida.length, script: 'scripts/cargar_casen.mjs',
    notas: `${comunas} comunas (base auxiliar oficial). Respuestas en código: usar la vista casen_personas_texto. Usar ponderador (expr). CASEN no es representativa a nivel comunal.`,
  });
  await registrarCarga({
    tabla: 'casen_variables', fuente: `Diccionario de variables CASEN ${ANIO} cargadas`, organismo: 'Ministerio de Desarrollo Social y Familia',
    fuente_url: ZIP, cobertura: 'Chile', filas: VARIABLES.length, script: 'scripts/cargar_casen.mjs',
  });
  console.log(`Cargadas ${salida.length} personas adultas de la RM (${comunas} comunas) con ${VARIABLES.length} variables.`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
