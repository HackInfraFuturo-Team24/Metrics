// Colegios de la RM en funcionamiento con matrícula 2026.
// Fuente: MINEDUC, publicado por IDE Chile en el Geoportal de Chile (WFS).
// Uso: node scripts/cargar_mineduc_colegios.mjs
import { upsert, num, txt, enRM, revisarFuente, registrarCarga } from './lib/comun.mjs';

const WFS = 'https://geoportal.cl/geoserver/establecimientos_de_educacion_escolar_en_funcionamiento_con_matricula_2026/wfs';
await revisarFuente({ tabla: 'mineduc_colegios', fuente_url: WFS });
const CAPA = 'establecimientos_de_educacion_escolar_en_funcionamiento_con_matricula_2026:establecimientos_de_educacin_2026';
const q = new URLSearchParams({
  service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: CAPA,
  outputFormat: 'application/json', CQL_FILTER: "cod_reg_rb='13'",
});
const res = await fetch(`${WFS}?${q}`);
if (!res.ok) throw new Error(`Geoportal HTTP ${res.status}`);
const { features } = await res.json();

// Código de dependencia del directorio oficial MINEDUC.
const DEPENDENCIA = {
  1: 'Corporación Municipal', 2: 'Municipal DAEM', 3: 'Particular Subvencionado',
  4: 'Particular Pagado', 5: 'Corporación de Administración Delegada', 6: 'Servicio Local de Educación',
};

const filas = features
  .map(({ geometry, properties: p }) => {
    const [lon, lat] = geometry?.coordinates ?? [num(p.longitud), num(p.latitud)];
    return {
      rbd: num(p.rbd),
      nombre: txt(p.nom_rbd) ?? '(sin nombre)',
      comuna_cod: txt(p.cod_com_rb),
      comuna: txt(p.nom_com_rb),
      dependencia: DEPENDENCIA[p.cod_depe] ?? txt(p.cod_depe),
      rural: p.rural_rbd === null || p.rural_rbd === undefined ? null : String(p.rural_rbd) === '1',
      matricula: num(p.mat_total),
      pago_mensual: txt(p.pago_mensu),
      lat, lon,
      fuente_url: `${WFS}?typeNames=${CAPA}`,
    };
  })
  .filter((f) => f.rbd !== null && enRM(f.lat, f.lon));

await upsert('mineduc_colegios', filas, 'rbd');
const porDep = filas.reduce((c, f) => ((c[f.dependencia] = (c[f.dependencia] || 0) + 1), c), {});
await registrarCarga({
  tabla: 'mineduc_colegios', fuente: 'Establecimientos escolares en funcionamiento con matrícula 2026', organismo: 'MINEDUC',
  fuente_url: WFS, cobertura: 'Región Metropolitana', filas: filas.length, script: 'scripts/cargar_mineduc_colegios.mjs',
});
console.log(`Cargados ${filas.length} colegios de la RM (de ${features.length} recibidos).`, porDep);
