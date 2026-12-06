// Carga las direcciones y calles de OpenStreetMap de la Región Metropolitana en public.osm_direcciones y public.osm_calles.
// Fuente: extracto de Chile de Geofabrik (https://download.geofabrik.de/south-america/chile-latest.osm.pbf, ODbL).
// Tablas: creadas por sql/018_direcciones.sql. Uso: node scripts/cargar_osm_direcciones.mjs --local [--reextraer] [--pbf ruta]
import { existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { LOCAL, sqlLocal, revisarFuente, registrarCarga } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Este script carga solo al PostgreSQL local: corre con --local');

const FUENTE_URL = 'https://download.geofabrik.de/south-america/chile-latest.osm.pbf';
const DIR = new URL('../data/raw/osm/', import.meta.url).pathname;
const pbfArg = process.argv.indexOf('--pbf');
const PBF = pbfArg > 0 ? process.argv[pbfArg + 1] : DIR + 'chile-latest.osm.pbf';
const TSV_DIR = DIR + 'direcciones.tsv';
const TSV_CALLES = DIR + 'calles.tsv';
// Caja de la Región Metropolitana: filtra los nodos que se guardan en memoria.
const BOX = { latMin: -34.35, latMax: -32.85, lonMin: -71.75, lonMax: -69.7 };

async function descargar() {
  mkdirSync(DIR, { recursive: true });
  console.log('Descargando ' + FUENTE_URL + ' (unos 350 MB)...');
  const res = await fetch(FUENTE_URL, { headers: { 'User-Agent': 'metrics-hackathon-loader/1.0' }, redirect: 'follow' });
  if (!res.ok) throw new Error('Geofabrik HTTP ' + res.status);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(PBF));
}

let P = 0;
function varint(b) {
  let r = 0, m = 1, x;
  do { x = b[P++]; r += (x & 127) * m; m *= 128; } while (x & 128);
  return r;
}
const zz = (n) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

function parseMsg(b, s, e, cb) {
  P = s;
  while (P < e) {
    const tag = varint(b), f = Math.floor(tag / 8), w = tag & 7;
    if (w === 0) cb(f, 0, varint(b), 0);
    else if (w === 2) { const len = varint(b), st = P; cb(f, 2, st, len); P = st + len; }
    else if (w === 1) P += 8;
    else if (w === 5) P += 4;
    else throw new Error('wire type no soportado: ' + w);
  }
}

function packed(b, s, len, signedDelta) {
  const out = [], end = s + len;
  P = s;
  let acc = 0;
  while (P < end) {
    const v = varint(b);
    if (signedDelta === 'delta') { acc += zz(v); out.push(acc); } else out.push(v);
  }
  return out;
}

let ids = new Float64Array(1 << 23), lats = new Int32Array(1 << 23), lons = new Int32Array(1 << 23), n = 0;
let ordenado = true;
function guardarNodo(id, lat, lon) {
  if (n === ids.length) {
    const g = (A, T) => { const x = new T(A.length * 2); x.set(A); return x; };
    ids = g(ids, Float64Array); lats = g(lats, Int32Array); lons = g(lons, Int32Array);
  }
  if (n > 0 && id < ids[n - 1]) ordenado = false;
  ids[n] = id; lats[n] = Math.round(lat * 1e6); lons[n] = Math.round(lon * 1e6); n++;
}
function buscarNodo(id) {
  let lo = 0, hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, v = ids[mid];
    if (v === id) return mid;
    if (v < id) lo = mid + 1; else hi = mid - 1;
  }
  return -1;
}

const limpio = (s) => s.replace(/[\t\n\r\\]/g, ' ').trim();
const dirs = [];
const calles = [];
const stats = { nodosDir: 0, viasDir: 0, vias: 0, nodos: 0 };

function bloque(b) {
  const strs = [];
  let gran = 100, latOff = 0, lonOff = 0;
  const grupos = [];
  parseMsg(b, 0, b.length, (f, w, a, l) => {
    if (f === 1) parseMsg(b, a, a + l, (f2, w2, a2, l2) => { if (f2 === 1) strs.push([a2, l2]); });
    else if (f === 2) grupos.push([a, l]);
    else if (f === 17) gran = a;
    else if (f === 19) latOff = a;
    else if (f === 20) lonOff = a;
  });
  const idx = { street: -1, num: -1, highway: -1, name: -1 };
  const nombres = { 11: ['addr:street', 'street'], 16: ['addr:housenumber', 'num'], 7: ['highway', 'highway'], 4: ['name', 'name'] };
  for (let i = 0; i < strs.length; i++) {
    const [a, l] = strs[i], c = nombres[l];
    if (c && b.toString('utf8', a, a + l) === c[0]) idx[c[1]] = i;
  }
  const str = (i) => b.toString('utf8', strs[i][0], strs[i][0] + strs[i][1]);
  const k = 1e-9;

  for (const [ga, gl] of grupos) {
    parseMsg(b, ga, ga + gl, (f, w, a, l) => {
      if (f === 2) {
        let did, dlat, dlon, kv;
        parseMsg(b, a, a + l, (f2, w2, a2, l2) => {
          if (f2 === 1) did = packed(b, a2, l2, 'delta');
          else if (f2 === 8) dlat = packed(b, a2, l2, 'delta');
          else if (f2 === 9) dlon = packed(b, a2, l2, 'delta');
          else if (f2 === 10) kv = packed(b, a2, l2);
        });
        let kvi = 0;
        for (let i = 0; i < did.length; i++) {
          const lat = k * (latOff + gran * dlat[i]), lon = k * (lonOff + gran * dlon[i]);
          const dentro = lat >= BOX.latMin && lat <= BOX.latMax && lon >= BOX.lonMin && lon <= BOX.lonMax;
          let street = -1, num = -1;
          if (kv && kv.length) {
            while (kv[kvi] !== 0) {
              const kk = kv[kvi], vv = kv[kvi + 1];
              if (kk === idx.street) street = vv; else if (kk === idx.num) num = vv;
              kvi += 2;
            }
            kvi++;
          }
          if (!dentro) continue;
          guardarNodo(did[i], lat, lon);
          stats.nodos++;
          if (street >= 0 && num >= 0) {
            dirs.push(['n', did[i], limpio(str(street)), limpio(str(num)), lat.toFixed(7), lon.toFixed(7)].join('\t'));
            stats.nodosDir++;
          }
        }
      } else if (f === 3) {
        let wid = 0, keys, vals, refs;
        parseMsg(b, a, a + l, (f2, w2, a2, l2) => {
          if (f2 === 1) wid = a2;
          else if (f2 === 2) keys = packed(b, a2, l2);
          else if (f2 === 3) vals = packed(b, a2, l2);
          else if (f2 === 8) refs = packed(b, a2, l2, 'delta');
        });
        if (!keys || !refs) return;
        let street = -1, num = -1, hw = -1, name = -1;
        for (let i = 0; i < keys.length; i++) {
          const kk = keys[i];
          if (kk === idx.street) street = vals[i]; else if (kk === idx.num) num = vals[i];
          else if (kk === idx.highway) hw = vals[i]; else if (kk === idx.name) name = vals[i];
        }
        const esDir = street >= 0 && num >= 0, esVia = hw >= 0 && name >= 0;
        if (!esDir && !esVia) return;
        if (esDir) {
          let sl = 0, so = 0, c = 0;
          for (const r of refs) { const j = buscarNodo(r); if (j >= 0) { sl += lats[j]; so += lons[j]; c++; } }
          if (c) { dirs.push(['w', wid, limpio(str(street)), limpio(str(num)), (sl / c / 1e6).toFixed(7), (so / c / 1e6).toFixed(7)].join('\t')); stats.viasDir++; }
        }
        if (esVia) {
          const j = buscarNodo(refs[refs.length >> 1]);
          if (j >= 0) { calles.push([limpio(str(name)), (lats[j] / 1e6).toFixed(7), (lons[j] / 1e6).toFixed(7), 'via'].join('\t')); stats.vias++; }
        }
      }
    });
  }
}

function extraer() {
  const buf = readFileSync(PBF);
  let pos = 0, bloques = 0;
  const t0 = Date.now();
  while (pos + 4 <= buf.length) {
    const hl = buf.readUInt32BE(pos); pos += 4;
    let tipo = '', dsize = 0;
    parseMsg(buf, pos, pos + hl, (f, w, a, l) => { if (f === 1) tipo = buf.toString('utf8', a, a + l); else if (f === 3) dsize = a; });
    pos += hl;
    if (pos + dsize > buf.length) { console.warn('Archivo truncado: se detiene en el bloque ' + bloques); break; }
    if (tipo === 'OSMData') {
      let raw;
      parseMsg(buf, pos, pos + dsize, (f, w, a, l) => {
        if (f === 1) raw = buf.subarray(a, a + l);
        else if (f === 3) raw = inflateSync(buf.subarray(a, a + l));
      });
      if (!raw) throw new Error('Blob sin datos (¿formato lzma/bz2?)');
      bloque(raw);
      if (++bloques % 500 === 0) console.log('  bloques ' + bloques + ', nodos en la RM ' + n + ', direcciones ' + dirs.length + ', vías ' + calles.length + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)');
    }
    pos += dsize;
  }
  if (!ordenado) throw new Error('El PBF no viene ordenado por id de nodo');
  for (const d of dirs) { const c = d.split('\t'); calles.push([c[2], c[4], c[5], 'direccion'].join('\t')); }
  writeFileSync(TSV_DIR, dirs.join('\n') + '\n');
  writeFileSync(TSV_CALLES, calles.join('\n') + '\n');
  console.log('Extraído: ' + dirs.length + ' direcciones (' + stats.nodosDir + ' nodos, ' + stats.viasDir + ' edificios), ' + stats.vias + ' vías con nombre.');
}

if (!existsSync(PBF)) await descargar();
if (process.argv.includes('--reextraer') || !existsSync(TSV_DIR) || statSync(TSV_DIR).mtimeMs < statSync(PBF).mtimeMs) extraer();

if (process.argv.includes('--solo-extraer')) process.exit(0);

await revisarFuente({ tabla: 'osm_direcciones', fuente_url: FUENTE_URL });

const cuerpo = (ruta) => readFileSync(ruta, 'utf8').trimEnd();
const sql = `
set search_path = public, extensions;
begin;
create temp table stg_dir (tipo text, id bigint, calle text, numero text, lat double precision, lon double precision) on commit drop;
create temp table stg_calles (calle text, lat double precision, lon double precision, origen text) on commit drop;
copy stg_dir from stdin;
${cuerpo(TSV_DIR)}
\\.
copy stg_calles from stdin;
${cuerpo(TSV_CALLES)}
\\.
truncate osm_direcciones, osm_calles_puntos, osm_calles;
insert into osm_direcciones (osm_tipo, osm_id, calle, calle_clave, numero, numero_int, cut, lat, lon, geom, fuente_url)
select distinct on (s.tipo, s.id) s.tipo, s.id, s.calle, public.clave_calle(s.calle), upper(s.numero),
       nullif((regexp_match(s.numero, '^\\d+'))[1], '')::int, c.cut::text, s.lat, s.lon,
       st_setsrid(st_point(s.lon, s.lat), 4326), '${FUENTE_URL}'
from stg_dir s
join lateral (select cut from censo_comunas c where st_contains(c.geom, st_setsrid(st_point(s.lon, s.lat), 4326)) limit 1) c on true
where public.clave_calle(s.calle) is not null and s.numero ~ '[0-9]';
create temp table stg_calles_cut on commit drop as
select s.calle, public.clave_calle(s.calle) as clave, s.lat, s.lon, c.cut::text as cut, s.origen
from stg_calles s
join lateral (select cut from censo_comunas c where st_contains(c.geom, st_setsrid(st_point(s.lon, s.lat), 4326)) limit 1) c on true
where public.clave_calle(s.calle) is not null;
insert into osm_calles_puntos select calle, lat, lon, origen from stg_calles_cut;
insert into osm_calles (cut, calle_clave, calle, lat, lon, n_puntos, fuente_url)
select distinct on (p.cut, p.clave) p.cut, p.clave, p.calle, p.lat, p.lon, m.n, '${FUENTE_URL}'
from stg_calles_cut p
join (select cut, clave, count(*) n, percentile_cont(0.5) within group (order by lat) mlat,
             percentile_cont(0.5) within group (order by lon) mlon from stg_calles_cut group by 1, 2) m
  on m.cut = p.cut and m.clave = p.clave
order by p.cut, p.clave, (p.lat - m.mlat) ^ 2 + (p.lon - m.mlon) ^ 2;
commit;
select count(*) from osm_direcciones;
`;
console.log('Cargando en PostgreSQL...');
const filas = Number(sqlLocal(sql).split('\n').pop());
if (!filas) throw new Error('osm_direcciones quedó vacía: revisa el extracto');
const calleFilas = Number(sqlLocal('select count(*) from public.osm_calles'));
console.log('osm_direcciones: ' + filas + ' filas; osm_calles: ' + calleFilas);
await registrarCarga({
  tabla: 'osm_direcciones', fuente: 'OpenStreetMap: direcciones addr:street + addr:housenumber (extracto Geofabrik de Chile)',
  organismo: 'OpenStreetMap / Geofabrik', fuente_url: FUENTE_URL, cobertura: 'Región Metropolitana', filas, script: 'scripts/cargar_osm_direcciones.mjs',
  notas: 'ODbL. Base del geocodificador de scripts/etiquetar_direcciones.mjs. Cobertura de números de casa variable por comuna.',
});
await registrarCarga({
  tabla: 'osm_calles', fuente: 'OpenStreetMap: centro aproximado por calle y comuna (vías con nombre y direcciones)',
  organismo: 'OpenStreetMap / Geofabrik', fuente_url: FUENTE_URL, cobertura: 'Región Metropolitana', filas: calleFilas, script: 'scripts/cargar_osm_direcciones.mjs',
  notas: 'ODbL. Punto real de la calle más cercano a la mediana de sus puntos.',
});
