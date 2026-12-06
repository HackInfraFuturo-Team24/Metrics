// Encuesta de uso y percepción de los espacios públicos en áreas metropolitanas 2025-2026 (MINVU CECT).
// Tablas: sql/016_minvu_espacio_publico.sql. Destino: PostgreSQL local (Supabase está lleno).
// Uso: node scripts/cargar_minvu_espacio_publico.mjs --local
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerSav } from './lib/spss.mjs';

const PAGINA = 'https://catalogo.minvu.cl/cgi-bin/koha/opac-detail.pl?biblionumber=25875';
const BASE = 'https://catalogo.minvu.cl/cgi-bin/koha/opac-retrieve-file.pl?id=368ff4e9407bc782f385f55fba8d719e';

await revisarFuente({ tabla: 'minvu_espacio_publico_respuestas', fuente_url: BASE });

const res = await fetch(BASE, { headers: { 'User-Agent': 'Mozilla/5.0' } });
if (!res.ok) throw new Error(`${BASE} HTTP ${res.status}`);
const { variables, filas } = leerSav(Buffer.from(await res.arrayBuffer()));
if (!filas.length) throw new Error('La base no trae filas');

const et = (n) => variables.find((v) => v.nombre === n)?.etiquetas ?? {};
const lbl = (n, x) => (x === null || x === undefined ? null : et(n)[String(x)] ?? String(x));
const CIUDAD = { 1: 'Gran Valparaíso', 2: 'Gran Santiago', 3: 'Gran Concepción' };
const META = new Set(['FOLIOUC', 'FECHA', 'TIEMPO', 'POND']);
// Fecha SPSS: segundos desde 1582-10-14
const fecha = (s) => (s ? new Date((s - 12219379200) * 1000).toISOString().slice(0, 10) : null);

const dicc = variables.filter((v) => !META.has(v.nombre)).map((v) => ({
  variable: v.nombre, pregunta: v.etiqueta,
  etiquetas: Object.keys(v.etiquetas).length ? v.etiquetas : null, fuente_url: BASE,
}));

const personas = filas.map((f) => {
  const respuestas = {};
  for (const [k, v] of Object.entries(f)) if (!META.has(k) && v !== null) respuestas[k] = v;
  return {
    id_persona: String(f.FOLIOUC), ciudad: CIUDAD[f.REGION] ?? String(f.REGION), fecha_encuesta: fecha(f.FECHA),
    sexo: lbl('SEXO', f.SEXO), edad: f.EDAD ?? f.C3, tramo_edad: lbl('NEDAD', f.NEDAD), gse: lbl('GSE', f.GSE),
    segmento: lbl('CUOTA', f.CUOTA), ponderador: f.POND, respuestas, fuente_url: BASE,
  };
});

await upsert('minvu_espacio_publico_variables', dicc, 'variable');
await upsert('minvu_espacio_publico_respuestas', personas, 'id_persona', 500);
const santiago = personas.filter((p) => p.ciudad === 'Gran Santiago').length;
console.log(`Cargadas ${personas.length} personas (${santiago} Gran Santiago) y ${dicc.length} variables.`);

const comun = {
  fuente: 'Encuesta de uso y percepción de los espacios públicos en áreas metropolitanas 2025-2026',
  organismo: 'MINVU - Centro de Estudios de Ciudad y Territorio (terreno DESUC-PUC)',
  fuente_url: BASE, cobertura: 'Gran Santiago, Gran Valparaíso y Gran Concepción',
  script: 'scripts/cargar_minvu_espacio_publico.mjs',
};
await registrarCarga({ ...comun, tabla: 'minvu_espacio_publico_respuestas', filas: personas.length,
  notas: `Telefónica dic-2025/ene-2026; ${santiago} casos Gran Santiago; usar ponderador. Página: ${PAGINA}. Solo en Postgres local.` });
await registrarCarga({ ...comun, tabla: 'minvu_espacio_publico_variables', filas: dicc.length, notas: 'Diccionario de la encuesta. Solo en Postgres local.' });
