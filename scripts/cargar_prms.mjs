// Plan Regulador Metropolitano de Santiago (PRMS): zonificación de uso de suelo y áreas de riesgo.
// Fuente: MINVU, IDE (geoide.minvu.cl), servicio IPT/PRMS, vigente a marzo 2026.
// Geometrías simplificadas a ~10 m para que quepan en el plan gratis de Supabase.
// Uso: node scripts/cargar_prms.mjs
import { upsert, arcgisTodo, num, txt, esriAMultiPolygon, revisarFuente, registrarCarga } from './lib/comun.mjs';

const SERVICIO = 'https://geoide.minvu.cl/server/rest/services/IPT/PRMS/FeatureServer';
const ZONAS = `${SERVICIO}/5`;
const RIESGO = `${SERVICIO}/3`;
await revisarFuente({ tabla: 'prms_zonas', fuente_url: ZONAS });
await revisarFuente({ tabla: 'prms_riesgo', fuente_url: RIESGO });

// 1) Zonificación de uso de suelo
const zonas = (await arcgisTodo(ZONAS, '1=1', { geometria: true, simplificar: 0.0001 }))
  .map(({ attributes: a, geometry: g }) => ({
    objectid: a.OBJECTID,
    comuna: txt(a.COMUNA),
    sector: txt(a.SECTOR),
    zona: txt(a.ZONA),
    nombre: txt(a.NOMBRE),
    uso_preferente: txt(a.UPREF),
    usos_permitidos: txt(a.UPERM),
    usos_prohibidos: txt(a.UPROH),
    norma: txt(a.NORMA),
    superficie_ha: num(a.SUP_HA) ?? num(a.HA),
    geojson: esriAMultiPolygon(g?.rings),
    fuente_url: ZONAS,
  }))
  .filter((f) => f.geojson);
await upsert('prms_zonas', zonas, 'objectid', 200);

// Zonas muy chicas pueden desaparecer al simplificar: se vuelven a bajar sin simplificar.
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
const sinGeom = await (await fetch(`${SUPABASE_URL}/rest/v1/prms_zonas?select=objectid&geom=is.null`, {
  headers: { apikey: SUPABASE_SECRET_KEY, Authorization: `Bearer ${SUPABASE_SECRET_KEY}` },
})).json();
if (sinGeom.length) {
  const ids = sinGeom.map((r) => r.objectid).join(',');
  const exactas = await arcgisTodo(ZONAS, `OBJECTID in (${ids})`, { geometria: true });
  const porId = new Map(exactas.map((f) => [f.attributes.OBJECTID, esriAMultiPolygon(f.geometry?.rings)]));
  const corregidas = zonas.filter((z) => porId.get(z.objectid)).map((z) => ({ ...z, geojson: porId.get(z.objectid) }));
  await upsert('prms_zonas', corregidas, 'objectid', 200);
  console.log(`Recargadas sin simplificar ${corregidas.length} de ${sinGeom.length} zonas pequeñas.`);
}
await registrarCarga({
  tabla: 'prms_zonas', fuente: 'PRMS - zonificación de uso de suelo (vigente marzo 2026)', organismo: 'MINVU',
  fuente_url: ZONAS, cobertura: 'Región Metropolitana', filas: zonas.length, script: 'scripts/cargar_prms.mjs',
  notas: 'Geometría simplificada ~10 m. Referencial: la norma oficial es el plano del PRMS.',
});

// 2) Áreas de riesgo
const riesgo = (await arcgisTodo(RIESGO, '1=1', { geometria: true, simplificar: 0.0001 }))
  .map(({ attributes: a, geometry: g }) => ({
    objectid: a.OBJECTID,
    comuna: txt(a.COM),
    comuna_cod: txt(a.CUT),
    localidad: txt(a.LOCALIDAD),
    nombre: txt(a.NOMBRE),
    norma: txt(a.NORMA),
    geojson: esriAMultiPolygon(g?.rings),
    fuente_url: RIESGO,
  }))
  .filter((f) => f.geojson);
await upsert('prms_riesgo', riesgo, 'objectid', 200);
await registrarCarga({
  tabla: 'prms_riesgo', fuente: 'PRMS - áreas de riesgo', organismo: 'MINVU',
  fuente_url: RIESGO, cobertura: 'Región Metropolitana', filas: riesgo.length, script: 'scripts/cargar_prms.mjs',
  notas: 'Geometría simplificada ~10 m.',
});

const porUso = zonas.reduce((c, f) => ((c[f.uso_preferente] = (c[f.uso_preferente] || 0) + 1), c), {});
console.log(`Cargadas ${zonas.length} zonas del PRMS y ${riesgo.length} áreas de riesgo.`, porUso);
