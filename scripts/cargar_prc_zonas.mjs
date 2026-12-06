// Zonificación de los PRC de la Región Metropolitana (tabla public.prc_zonas, migración sql/023_prc_zonas.sql).
// Polígonos: MINVU GeoIDE, servicios IPT/PRC_RM_Norte e IPT/PRC_RM_Sur. Normas de Ñuñoa: scripts/datos/prc_normas_nunoa.json
// (extraído del PDF de la ordenanza). El resto de las comunas queda con usos y, si el nombre de la zona dice "N pisos", los pisos.
// Uso: node scripts/cargar_prc_zonas.mjs --local
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { arcgisTodo, esriAMultiPolygon, upsert, sqlLocal, revisarFuente, registrarCarga, txt, LOCAL } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Esta carga es solo para el PostgreSQL local: corre con --local.');

const BASE = 'https://geoide.minvu.cl/server/rest/services/IPT';
const NORTE = `${BASE}/PRC_RM_Norte/FeatureServer`;
const SUR = `${BASE}/PRC_RM_Sur/FeatureServer`;
const NORMAS_NUNOA_URL = 'https://www.nunoa.cl/app/uploads/2025/06/Ordenanza-PRC-Texto-Refundido-incluye-Fallo-Enmienda-1-1.pdf';

const CUT = {
  'Santiago': '13101', 'Cerrillos': '13102', 'Cerro Navia': '13103', 'Conchalí': '13104', 'El Bosque': '13105',
  'Estación Central': '13106', 'Huechuraba': '13107', 'Independencia': '13108', 'La Cisterna': '13109', 'La Florida': '13110',
  'La Granja': '13111', 'La Pintana': '13112', 'La Reina': '13113', 'Las Condes': '13114', 'Lo Barnechea': '13115',
  'Lo Espejo': '13116', 'Lo Prado': '13117', 'Macul': '13118', 'Maipú': '13119', 'Ñuñoa': '13120',
  'Pedro Aguirre Cerda': '13121', 'Peñalolén': '13122', 'Providencia': '13123', 'Pudahuel': '13124', 'Quilicura': '13125',
  'Quinta Normal': '13126', 'Recoleta': '13127', 'Renca': '13128', 'San Joaquín': '13129', 'San Miguel': '13130',
  'San Ramón': '13131', 'Vitacura': '13132', 'Puente Alto': '13201', 'Pirque': '13202', 'Colina': '13301',
  'San Bernardo': '13401', 'Paine': '13404', 'Melipilla': '13501', 'Curacaví': '13503', 'Talagante': '13601',
  'Isla de Maipo': '13603', 'Padre Hurtado': '13604', 'Peñaflor': '13605',
};

// [servicio, id de capa, comuna]: solo las capas de zonificación principal (no áreas de riesgo, restricción ni límite urbano).
const CAPAS = [
  [NORTE, 2, 'Colina'], [NORTE, 4, 'Cerro Navia'], [NORTE, 5, 'Conchalí'], [NORTE, 6, 'Curacaví'], [NORTE, 7, 'Estación Central'],
  [NORTE, 8, 'Huechuraba'], [NORTE, 9, 'Independencia'], [NORTE, 10, 'La Reina'], [NORTE, 11, 'Las Condes'], [NORTE, 13, 'Lo Barnechea'],
  [NORTE, 15, 'Lo Prado'], [NORTE, 17, 'Ñuñoa'], [NORTE, 19, 'Pudahuel'], [NORTE, 21, 'Providencia'], [NORTE, 22, 'Quilicura'],
  [NORTE, 23, 'Quinta Normal'], [NORTE, 24, 'Recoleta'], [NORTE, 29, 'Renca'], [NORTE, 31, 'Santiago'], [NORTE, 32, 'Vitacura'],
  [SUR, 0, 'San Ramón'], [SUR, 1, 'Cerrillos'], [SUR, 2, 'El Bosque'], [SUR, 3, 'Isla de Maipo'], [SUR, 4, 'La Cisterna'],
  [SUR, 5, 'La Florida'], [SUR, 6, 'La Granja'], [SUR, 7, 'La Pintana'], [SUR, 8, 'Lo Espejo'], [SUR, 9, 'Macul'],
  [SUR, 10, 'Maipú'], [SUR, 11, 'Melipilla'], [SUR, 12, 'Padre Hurtado'], [SUR, 13, 'Paine'], [SUR, 15, 'Pedro Aguirre Cerda'],
  [SUR, 16, 'Peñalolén'], [SUR, 17, 'Peñaflor'], [SUR, 18, 'Pirque'], [SUR, 20, 'Puente Alto'], [SUR, 21, 'San Bernardo'],
  [SUR, 23, 'San Miguel'], [SUR, 24, 'Talagante'], [SUR, 26, 'San Joaquín'],
];

const normasNunoa = JSON.parse(readFileSync(new URL('./datos/prc_normas_nunoa.json', import.meta.url), 'utf8'));
const fechaDMY = (v) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(v ?? '').trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const wkt = (mp) => 'SRID=4326;MULTIPOLYGON(' + mp.coordinates.map((p) => '(' + p.map((r) => '(' + r.map(([x, y]) => `${x} ${y}`).join(',') + ')').join(',') + ')').join(',') + ')';
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

await revisarFuente({ tabla: 'prc_zonas', fuente_url: NORTE });

const filas = [];
const porCapa = {};
for (const [servicio, id, comuna] of CAPAS) {
  const url = `${servicio}/${id}`;
  const feats = await arcgisTodo(url, '1=1', { geometria: true, simplificar: 0.00001 });
  porCapa[comuna] = feats.length;
  for (const { attributes: a, geometry: g } of feats) {
    const mp = esriAMultiPolygon(g?.rings);
    if (!mp) continue;
    const zona = txt(a.ZONA);
    const clave = zona?.replace(/\s+/g, '');
    const nombre = txt(a.NOM);
    const doc = [txt(a.T_DO), txt(a.N_DOC)].filter(Boolean).join(' ');
    const fila = {
      comuna, cut: CUT[comuna], capa: `${servicio.split('/').at(-2)}/${id}`, fuente_objectid: a.OBJECTID,
      instrumento: `PRC ${comuna}${doc ? ` - ${doc}` : ''}${a.P_DO ? ` (${a.P_DO})` : ''}; fecha y número según la capa MINVU`,
      fecha_vigencia: fechaDMY(a.P_DO), zona, nombre_zona: nombre,
      usos_permitidos: txt(a.UPERM), usos_prohibidos: txt(a.UPROH),
      norma_estado: txt(a.UPERM) ? 'solo_usos' : 'sin_norma_numerica',
      geom: wkt(mp), fuente_url: url,
    };
    const n = comuna === 'Ñuñoa' ? normasNunoa[clave] : null;
    if (n) {
      Object.assign(fila, {
        instrumento: 'PRC Ñuñoa - Decreto 129 (1989) con modificaciones; normas del texto refundido que incluye Modificación 18 y fallo Enmienda 1',
        altura_max_pisos: n.altura_max_pisos, altura_max_m: n.altura_max_m, constructibilidad: n.constructibilidad,
        ocupacion_suelo: n.ocupacion_suelo, densidad_max_hab_ha: n.densidad_max_hab_ha, densidad_tipo: n.densidad_tipo,
        usos_permitidos: n.usos_permitidos, usos_prohibidos: n.usos_prohibidos, normas_texto: n.normas_texto,
        norma_nota: n.nota, norma_estado: 'ordenanza', fuente_normas_url: NORMAS_NUNOA_URL,
      });
    } else if (comuna !== 'Ñuñoa') {
      const p = /(\d+)\s*pisos/i.exec(nombre ?? '');
      if (p) {
        fila.altura_max_pisos = Number(p[1]);
        fila.norma_estado = 'nombre_zona';
        fila.norma_nota = 'Pisos tomados del nombre de la zona en la capa MINVU; metros, constructibilidad y densidad no verificados.';
      }
    }
    filas.push(fila);
  }
  await pausa(500);
}
if (!filas.length) throw new Error('Los servicios del MINVU no devolvieron zonas.');

mkdirSync(new URL('../data/raw/prc_zonas/', import.meta.url), { recursive: true });
writeFileSync(new URL('../data/raw/prc_zonas/resumen_capas.json', import.meta.url), JSON.stringify(porCapa, null, 1));

await upsert('prc_zonas', filas, 'cut,capa,fuente_objectid', 100);
sqlLocal(`update public.prc_zonas set geom = extensions.st_multi(extensions.st_collectionextract(extensions.st_makevalid(geom), 3))
          where not extensions.st_isvalid(geom) or extensions.geometrytype(geom) <> 'MULTIPOLYGON';`);
const total = Number(sqlLocal('select count(*) from public.prc_zonas'));
const comunas = Number(sqlLocal('select count(distinct cut) from public.prc_zonas'));
await registrarCarga({
  tabla: 'prc_zonas', fuente: 'Zonificación de Planes Reguladores Comunales de la RM (MINVU GeoIDE) con normas de ordenanza (Ñuñoa)',
  organismo: 'MINVU; Municipalidad de Ñuñoa', fuente_url: NORTE, cobertura: `${comunas} comunas de la Región Metropolitana`,
  filas: total, script: 'scripts/cargar_prc_zonas.mjs',
  notas: 'Normas numéricas solo en Ñuñoa (ordenanza) y pisos por nombre de zona (Lo Barnechea). Providencia, Santiago, Las Condes, Estación Central: solo zona y usos. La capa de Estación Central es el PRC de 1993, no la actualización DA 709 de 2025.',
});
console.log(`Cargadas ${filas.length} zonas de ${comunas} comunas.`);
