// Carga los acuíferos (SHAC) de la RM desde la DGA a Supabase.
// Requisitos: Node 20+, un .env en la raíz del repo y haber corrido sql/001_dga_acuiferos.sql.
// Uso: node scripts/cargar_dga_acuiferos.mjs

process.loadEnvFile(new URL('../.env', import.meta.url));
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error('Faltan SUPABASE_URL o SUPABASE_SECRET_KEY en .env');

const FUENTE =
  'https://rest-sit.mop.gob.cl/arcgis/rest/services/DGA/Areas_de_Restriccion_y_Zonas_de_Prohibicion/MapServer/0';
const query = `${FUENTE}/query?where=COD_REG%3D%2713%27&outFields=*&returnGeometry=true&outSR=4326&f=json`;

const res = await fetch(query);
if (!res.ok) throw new Error(`DGA respondió HTTP ${res.status}`);
const data = await res.json();
if (!data.features?.length) throw new Error('La DGA no devolvió acuíferos');

// Esri: anillos en sentido horario = borde exterior; antihorario = hoyo.
const signedArea = (ring) =>
  ring.reduce((s, [x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    return s + (x2 - x1) * (y2 + y1);
  }, 0);

function esriToGeoJSON(rings) {
  const polygons = [];
  for (const ring of rings) {
    if (signedArea(ring) > 0) polygons.push([ring]); // exterior
    else if (polygons.length) polygons.at(-1).push(ring); // hoyo del último exterior
    else polygons.push([ring]);
  }
  return { type: 'MultiPolygon', coordinates: polygons };
}

const fecha = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : null);
const limpio = (s) => (s && s.trim() ? s.trim() : null);

const filas = data.features.map(({ attributes: a, geometry }) => ({
  cod_shac: a.COD_SHAC,
  shac: limpio(a.SHAC),
  estado: limpio(a.TIPO_LIMIT),
  acuifero: limpio(a.NOM_ACUIF),
  cuenca: limpio(a.NOM_BNA),
  resolucion_dga: a.RES_DGA,
  fecha_resolucion: fecha(a.F_RES_DGA),
  fecha_publicacion: fecha(a.F_PUB_DO),
  modificaciones: [a.RESMODIF_1, a.RESMODIF_2, a.RESMODIF_3].map(limpio).filter(Boolean).join(' | ') || null,
  tipo_estudio: limpio(a.TIPOESTUDI),
  referencia: limpio(a.REFERENCIA),
  geojson: esriToGeoJSON(geometry.rings),
  fuente_url: FUENTE,
}));

const up = await fetch(`${SUPABASE_URL}/rest/v1/dga_acuiferos?on_conflict=cod_shac`, {
  method: 'POST',
  headers: {
    apikey: SUPABASE_SECRET_KEY,
    Authorization: `Bearer ${SUPABASE_SECRET_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal',
  },
  body: JSON.stringify(filas),
});
if (!up.ok) throw new Error(`Supabase respondió HTTP ${up.status}: ${await up.text()}`);

const resumen = filas.reduce((c, f) => ((c[f.estado] = (c[f.estado] || 0) + 1), c), {});
console.log(`Cargados ${filas.length} acuíferos de la RM:`, resumen);
