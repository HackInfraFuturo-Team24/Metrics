// ENCAVI 2023-2024 (MINSAL): calidad de vida y salud, personas 15+ de la RM.
// Tablas: sql/025_encavi.sql. Destino: PostgreSQL local (Supabase está lleno).
// Uso: node scripts/cargar_encavi.mjs --local
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerSav } from './lib/spss.mjs';

const PAGINA = 'https://datos.gob.cl/dataset/encavi-2023-24';
const BASE = 'https://datos.gob.cl/dataset/a20dc607-3319-45ce-8a31-0aa9ed851d2a/resource/23d131de-d654-41fb-a394-afbbdc5bdd98/download/20250808_encavi_data.sav';
const ANIO = 2023;

await revisarFuente({ tabla: 'encavi_personas', fuente_url: BASE });

const res = await fetch(BASE);
if (!res.ok) throw new Error(`${BASE} HTTP ${res.status}`);
const { variables, filas } = leerSav(Buffer.from(await res.arrayBuffer()));
const rm = filas.filter((f) => f.region === 13);
if (!rm.length) throw new Error('La base no trae personas de la RM (region = 13)');

const et = (n) => variables.find((v) => v.nombre === n)?.etiquetas ?? {};
const lbl = (n, x) => (x === null || x === undefined ? null : et(n)[String(x)] ?? String(x));
// Identificación, diseño muestral y perfil van en columnas propias, no en respuestas
const META = new Set(['folio_encuesta', 'nom_region', 'region', 'nom_comuna', 'area', 'sexo', 'edad', 'edad5', 'educ',
  'quintiles', 'trabajador', 'w_personas_cal', 'varstrat', 'varunit', 'macrozona']);

const dicc = variables.filter((v) => !META.has(v.nombre)).map((v) => ({
  anio: ANIO, variable: v.nombre, pregunta: v.etiqueta,
  etiquetas: Object.keys(v.etiquetas).length ? v.etiquetas : null, fuente_url: BASE,
}));

const personas = rm.map((f) => {
  const respuestas = {};
  for (const [k, v] of Object.entries(f)) if (!META.has(k) && v !== null) respuestas[k] = v;
  return {
    anio: ANIO, id_persona: String(f.folio_encuesta), comuna: f.nom_comuna, area: lbl('area', f.area),
    sexo: lbl('sexo', f.sexo), edad: f.edad, tramo_edad: lbl('edad5', f.edad5), nivel_educacional: lbl('educ', f.educ),
    quintil_ingreso: lbl('quintiles', f.quintiles), trabajo_12_meses: lbl('trabajador', f.trabajador),
    ponderador: f.w_personas_cal, respuestas, fuente_url: BASE,
  };
});

await upsert('encavi_variables', dicc, 'anio,variable');
await upsert('encavi_personas', personas, 'anio,id_persona', 300);
const comunas = new Set(personas.map((p) => p.comuna)).size;
console.log(`Cargadas ${personas.length} personas de la RM (${comunas} comunas) y ${dicc.length} variables.`);

const comun = {
  fuente: 'Encuesta Nacional de Calidad de Vida y Salud (ENCAVI) 2023-2024', organismo: 'MINSAL - Departamento de Epidemiología',
  fuente_url: BASE, cobertura: 'Región Metropolitana', script: 'scripts/cargar_encavi.mjs',
};
await registrarCarga({ ...comun, tabla: 'encavi_personas', filas: personas.length,
  notas: `Personas 15+ de la RM, ${comunas} comunas; terreno oct-2023 a feb-2024; usar ponderador. Página: ${PAGINA}. Solo en Postgres local.` });
await registrarCarga({ ...comun, tabla: 'encavi_variables', filas: dicc.length, notas: 'Diccionario de la encuesta. Solo en Postgres local.' });
