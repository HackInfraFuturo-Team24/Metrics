// Paraderos y estaciones del transporte público de Santiago.
// Fuente: GTFS estático vigente de DTPM (Metro, Red Movilidad, EFE, buses aeropuerto).
// Uso: node scripts/cargar_dtpm_paraderos.mjs
import { upsert, parseCSV, leerDeZip, num, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';

const PAGINA = 'https://www.dtpm.cl/index.php/gtfs-vigente';
const html = await (await fetch(PAGINA)).text();
const ruta = /href="([^"]*GTFS[^"]*\.zip)"/i.exec(html)?.[1];
if (!ruta) throw new Error('No encontré el link al GTFS vigente en dtpm.cl');
const GTFS = new URL(ruta, PAGINA).href;
await revisarFuente({ tabla: 'dtpm_paraderos', fuente_url: GTFS });

const zip = Buffer.from(await (await fetch(GTFS)).arrayBuffer());
const stops = parseCSV(leerDeZip(zip, 'stops.txt'));

// location_type: 0 = parada/andén, 1 = estación. Se omiten accesos, nodos internos y zonas de abordaje.
const filas = stops
  .filter((s) => (s.location_type || '0') === '0' || s.location_type === '1')
  .map((s) => {
    const estacion = s.location_type === '1';
    const anden = !estacion && !!txt(s.parent_station);
    return {
      stop_id: s.stop_id,
      nombre: txt(s.stop_name) ?? s.stop_id,
      tipo: estacion ? 'estacion' : anden ? 'anden' : 'parada',
      modo: estacion || anden ? 'metro/tren' : 'bus',
      parent_station: txt(s.parent_station),
      accesible: s.wheelchair_boarding === '1' ? true : s.wheelchair_boarding === '2' ? false : null,
      lat: num(s.stop_lat),
      lon: num(s.stop_lon),
      fuente_url: GTFS,
    };
  })
  .filter((f) => f.lat !== null && f.lon !== null);

await upsert('dtpm_paraderos', filas, 'stop_id');
const porTipo = filas.reduce((c, f) => ((c[f.tipo] = (c[f.tipo] || 0) + 1), c), {});
await registrarCarga({
  tabla: 'dtpm_paraderos', fuente: 'GTFS estático vigente: paradas y estaciones', organismo: 'DTPM',
  fuente_url: GTFS, cobertura: 'Gran Santiago', filas: filas.length, script: 'scripts/cargar_dtpm_paraderos.mjs',
  notas: 'Solo paradas (location_type 0) y estaciones (1).',
});
console.log(`Cargados ${filas.length} paraderos y estaciones (${GTFS}).`, porTipo);
