// Encuesta ICSO-UDP «Clima Social» 2025-2026: 10 capítulos, online (no probabilística), todo Chile.
// Tablas: sql/018_udp_clima_social.sql. Destino: PostgreSQL local (Supabase está lleno).
// Uso: node scripts/cargar_udp_clima_social.mjs --local
import { upsert, leerDeZip, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerSav } from './lib/spss.mjs';

const PAGINA = 'https://icsoh.udp.cl/nosotros/encuesta/';
const U = 'https://icsoh.udp.cl/cms/wp-content/uploads';
const ENCUESTAS = [
  { encuesta: '2025-05', capitulo: 'Cap. 1 2025: Rabias y temores', url: `${U}/2025/05/Mayo2025basededatos.zip` },
  { encuesta: '2025-06', capitulo: 'Cap. 2 2025: Los cuidados. Ternuras y cansancio', url: `${U}/2025/06/Base-de-datos.zip` },
  { encuesta: '2025-07', capitulo: 'Cap. 3 2025: Masculinidad e intimidad', url: `${U}/2025/08/Base-de-datos-cap3-2025.zip` },
  { encuesta: '2025-08', capitulo: 'Cap. 4 2025: La convivencia social', url: `${U}/2025/08/Encuesta-ICSO-UDP-Agosto.zip` },
  { encuesta: '2025-09', capitulo: 'Cap. 5 2025: Privilegios e impunidad', url: `${U}/2025/10/Encuesta-UDP-Septiembre.zip` },
  { encuesta: '2025-10', capitulo: 'Cap. 6 2025: ¿Da lo mismo quién gobierne?', url: `${U}/2025/11/Encuesta-UDP-Octubre-Datos.zip` },
  { encuesta: '2025-11', capitulo: 'Cap. 7 2025: Clima social antes del cierre', url: `${U}/2025/12/Encuesta-UDP-Noviembre.zip` },
  { encuesta: '2026-01', capitulo: 'Cap. 8 2025: El clima que viene. Expectativas y realidad', url: `${U}/2026/01/Encuesta-UDP-Enero-2026.zip` },
  { encuesta: '2026-06', capitulo: 'Cap. 1 2026: Garantías sociales en tiempos de incertidumbre', url: `${U}/2026/09/UDP-Junio-2026-Datos.zip` },
  { encuesta: '2026-08', capitulo: 'Cap. 2 2026: Tecnología e inteligencia artificial', url: `${U}/2026/11/ICSO-UDP-2026-Datos-VF.zip` },
];

await revisarFuente({ tabla: 'udp_respuestas', fuente_url: ENCUESTAS.at(-1).url });

// Variables técnicas del panel o de perfil (van en columnas propias), no son respuestas
const TECNICAS = /^(iirep|Respondent_ID|StartTime|EndTime|supplierName|cortexGuid|language|COUNTRY|SCREENER|CL01STDREGION|CL02STATE|CL04NSE|resp_age|resp_gender|respondent_gender|GENDER_|Gender|Age|AgeGender|UseGender|QUOTAGERANGE|age_group|AGE_GROUP|Bzona|Bedad|Bgse|pesoUDP|peso|PONDERADOR|FACTOR)/;
const esTecnica = (n) => TECNICAS.test(n) || /_TXT$|clone\d*$/i.test(n);

const total = { personas: 0, rm: 0, variables: 0 };
for (const e of ENCUESTAS) {
  const res = await fetch(e.url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`${e.url} HTTP ${res.status}`);
  const zip = Buffer.from(await res.arrayBuffer());
  // El nombre del .sav cambia en cada capítulo: se busca en el índice del zip
  const nombre = zip.toString('latin1').match(/[^/\0]*?\.sav/g)?.find((n) => !n.startsWith('._') && !n.includes('MACOSX'));
  if (!nombre) throw new Error(`${e.url}: sin .sav`);
  const { variables, filas } = leerSav(leerDeZip(zip, nombre, true));
  if (!filas.length) throw new Error(`${e.url}: base vacía`);
  const v = (n) => variables.find((x) => x.nombre === n);
  const lbl = (n, x) => (x === null || x === undefined ? null : v(n)?.etiquetas?.[String(x)] ?? String(x));
  const idVar = ['iirepSerial', 'Respondent_ID1', 'Respondent_ID'].find((n) => v(n));
  const pond = ['pesoUDP', 'PONDERADOR', 'peso', 'FACTOR'].find((n) => v(n));
  const edadVar = ['resp_age', 'Age'].find((n) => v(n));

  const dicc = variables.filter((x) => !esTecnica(x.nombre)).map((x) => ({
    encuesta: e.encuesta, variable: x.nombre, pregunta: x.etiqueta,
    etiquetas: Object.keys(x.etiquetas).length ? x.etiquetas : null, fuente_url: e.url,
  }));
  const personas = filas.map((f) => {
    const respuestas = {};
    for (const [k, val] of Object.entries(f)) if (!esTecnica(k) && val !== null) respuestas[k] = val;
    const edad = edadVar ? Number(lbl(edadVar, f[edadVar])) : null;
    return {
      encuesta: e.encuesta, id_persona: String(f[idVar]), capitulo: e.capitulo,
      region: lbl('CL02STATE', f.CL02STATE), region_cod: f.CL02STATE ?? null,
      sexo: lbl('resp_gender', f.resp_gender), edad: Number.isFinite(edad) ? edad : null,
      tramo_edad: lbl('QUOTAGERANGE', f.QUOTAGERANGE), gse: v('CL04NSE') ? lbl('CL04NSE', f.CL04NSE) : lbl('Bgse', f.Bgse),
      ponderador: pond ? f[pond] : null, respuestas, fuente_url: e.url,
    };
  });
  await upsert('udp_variables', dicc, 'encuesta,variable');
  await upsert('udp_respuestas', personas, 'encuesta,id_persona', 300);
  const rm = personas.filter((p) => p.region_cod === 13).length;
  total.personas += personas.length; total.rm += rm; total.variables += dicc.length;
  console.log(`${e.encuesta} ${e.capitulo}: ${personas.length} personas (${rm} RM), ${dicc.length} variables, ponderador ${pond}.`);
}

const comun = { fuente: 'Encuesta ICSO-UDP Clima Social 2025-2026', organismo: 'Universidad Diego Portales (ICSO)',
  cobertura: 'Chile (todas las regiones)', script: 'scripts/cargar_udp_clima_social.mjs' };
await registrarCarga({ ...comun, tabla: 'udp_respuestas', fuente_url: ENCUESTAS.at(-1).url, filas: total.personas,
  notas: `${ENCUESTAS.length} capítulos (may-2025 a ago-2026), ${total.rm} personas de la RM. Online NO probabilística, ponderada: útil para opiniones, no para % exactos. Página: ${PAGINA}. Solo en Postgres local.` });
await registrarCarga({ ...comun, tabla: 'udp_variables', fuente_url: PAGINA, filas: total.variables, notas: 'Diccionario por capítulo. Solo en Postgres local.' });
console.log(`Total: ${total.personas} personas (${total.rm} RM).`);
