// Acuíferos (SHAC) de la RM y su estado legal según la DGA.
// Fuente: DGA, servicio "Áreas de Restricción y Zonas de Prohibición".
// Uso: node scripts/cargar_dga_acuiferos.mjs
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';

const FUENTE =
  'https://rest-sit.mop.gob.cl/arcgis/rest/services/DGA/Areas_de_Restriccion_y_Zonas_de_Prohibicion/MapServer/0';
await revisarFuente({ tabla: 'dga_acuiferos', fuente_url: FUENTE });

const res = await fetch(`${FUENTE}/query?where=COD_REG%3D%2713%27&outFields=*&returnGeometry=true&outSR=4326&f=json`);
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
    if (signedArea(ring) > 0 || !polygons.length) polygons.push([ring]);
    else polygons.at(-1).push(ring);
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

await upsert('dga_acuiferos', filas, 'cod_shac');
await registrarCarga({
  tabla: 'dga_acuiferos', fuente: 'Áreas de restricción y zonas de prohibición de acuíferos (SHAC)', organismo: 'DGA',
  fuente_url: FUENTE, cobertura: 'Región Metropolitana', filas: filas.length, script: 'scripts/cargar_dga_acuiferos.mjs',
});
const resumen = filas.reduce((c, f) => ((c[f.estado] = (c[f.estado] || 0) + 1), c), {});
console.log(`Cargados ${filas.length} acuíferos de la RM:`, resumen);
