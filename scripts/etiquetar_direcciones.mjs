// Etiquetado de direcciones: liga cada fila con dirección o coordenadas de las tablas de public a un registro de public.direcciones.
// Tablas: creadas por sql/018_direcciones.sql (direcciones, direccion_registros, osm_*). Es idempotente: se puede correr de nuevo cuando otros terminen de cargar.
// Cómo correrlo de nuevo cuando otros agentes terminen de cargar (B: permisos_edificacion, C: seia_expedientes, D: causas_judiciales,
// E: sma_*, F: prc_zonas): node scripts/etiquetar_direcciones.mjs --local. Sin más argumentos recorre TODAS las tablas de public con
// direccion_id, direccion_texto/direccion, lat/lon o geom puntual, así que las tablas nuevas entran solas; no hay que registrarlas.
// Los registros ya ligados se actualizan, los borrados salen de direccion_registros, y las direcciones sin punto se reintentan con el OSM local.
// Para una sola tabla: --tablas permisos_edificacion. Después de recargar OSM (scripts/cargar_osm_direcciones.mjs) también conviene correrlo.
// Uso: node scripts/etiquetar_direcciones.mjs --local [--tablas a,b] [--nominatim N] [--fallback-comuna]
//   --nominatim N      usa Nominatim público (1 consulta por segundo) para hasta N direcciones sin resultado en OSM local; el resultado queda en direcciones.
//   --fallback-comuna  a las que siguen sin punto les pone el centro de su comuna, con precisión 'comuna'.
import { LOCAL, sqlLocal } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Este script trabaja solo con el PostgreSQL local: corre con --local');

const arg = (nombre) => { const i = process.argv.indexOf(nombre); return i > 0 ? process.argv[i + 1] : undefined; };
const SOLO = arg('--tablas')?.split(',');
const NOMINATIM = Number(arg('--nominatim') ?? 0);
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const id = (s) => '"' + s.replace(/"/g, '""') + '"';
const json = (sql) => JSON.parse(sqlLocal(sql) || 'null');

const EXCLUIDAS = /^(direcciones|direccion_registros|osm_.*|comunas_ref|censo_.*|prms_.*|dga_acuiferos|registro_cargas)$/;

const columnas = json(`
  select coalesce(json_object_agg(table_name, cols), '{}') from (
    select c.table_name, json_agg(json_build_object('n', c.column_name, 't', c.udt_name)) cols
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' group by c.table_name) x`);
const pks = json(`
  select coalesce(json_object_agg(t, cols), '{}') from (
    select tc.table_name t, json_agg(k.column_name order by k.ordinal_position) cols
    from information_schema.table_constraints tc
    join information_schema.key_column_usage k on k.constraint_name = tc.constraint_name and k.table_schema = tc.table_schema
    where tc.table_schema = 'public' and tc.constraint_type = 'PRIMARY KEY' group by tc.table_name) x`);
const geomTipos = json(`select coalesce(json_object_agg(f_table_name, type), '{}') from extensions.geometry_columns where f_table_schema = 'public' and f_geometry_column = 'geom'`);

function plan(tabla) {
  const cols = Object.fromEntries(columnas[tabla].map((c) => [c.n, c.t]));
  const tieneGeom = 'geom' in cols;
  if (tieneGeom && geomTipos[tabla] !== 'POINT') return { tabla, omitir: 'geom no es un punto (' + geomTipos[tabla] + ')' };
  const textoCol = ['direccion_texto', 'direccion'].find((c) => c in cols && cols[c] === 'text');
  const tieneLatLon = 'lat' in cols && 'lon' in cols;
  if (!textoCol && !tieneGeom && !tieneLatLon) return { tabla, omitir: 'sin dirección ni coordenadas' };
  if (!pks[tabla]) return { tabla, omitir: 'sin clave primaria' };
  return {
    tabla, cols, tieneGeom, tieneLatLon, textoCol, pk: pks[tabla],
    contrato: 'direccion_id' in cols,
    comunaCol: 'comuna' in cols && cols.comuna === 'text' ? 'comuna' : null,
    cutCol: ['cut', 'comuna_cod'].find((c) => c in cols) ?? null,
    titular: 'titular_nombre' in cols && 'titular_norm' in cols,
  };
}

const pkExpr = (p, alias) => (p.pk.length === 1 ? `${alias}.${id(p.pk[0])}::text` : `concat_ws('|', ${p.pk.map((c) => `${alias}.${id(c)}::text`).join(', ')})`);

function sqlRegistrar(p) {
  const lat = p.tieneLatLon ? 'x.lat' : p.tieneGeom ? 'extensions.st_y(x.geom)' : 'null::double precision';
  const lon = p.tieneLatLon ? 'x.lon' : p.tieneGeom ? 'extensions.st_x(x.geom)' : 'null::double precision';
  const latFull = p.tieneLatLon && p.tieneGeom ? `coalesce(x.lat, extensions.st_y(x.geom))` : lat;
  const lonFull = p.tieneLatLon && p.tieneGeom ? `coalesce(x.lon, extensions.st_x(x.geom))` : lon;
  const texto = p.textoCol ? `nullif(btrim(x.${id(p.textoCol)}), '')` : 'null::text';
  const comuna = p.comunaCol ? `x.${id(p.comunaCol)}` : 'null::text';
  const cutDecl = p.cutCol ? `nullif(btrim(x.${id(p.cutCol)}::text), '')` : 'null::text';
  return `
begin;
set local search_path = public, extensions;
create temp table src on commit drop as
select ${pkExpr(p, 'x')} as rid, ${texto} as texto, ${comuna} as comuna_txt, ${cutDecl} as cut_decl,
       ${latFull} as lat, ${lonFull} as lon
from public.${id(p.tabla)} x;
delete from direccion_registros r where r.tabla = ${lit(p.tabla)} and not exists (select 1 from src s where s.rid = r.registro_id);
create temp table src2 on commit drop as
select s.rid, s.texto, s.lat, s.lon,
       coalesce(
         case when s.lat is not null and s.lon is not null then (select c.cut::text from censo_comunas c where st_contains(c.geom, st_setsrid(st_point(s.lon, s.lat), 4326)) limit 1) end,
         (select r.cut from comunas_ref r where r.cut = s.cut_decl),
         (select r.cut from comunas_ref r where r.nombre_norm = public.normalizar_nombre(s.comuna_txt))) as cut
from src s where s.texto is not null or (s.lat is not null and s.lon is not null);
alter table src2 add column clave text;
update src2 set clave = case when texto is not null and public.normalizar_direccion(texto) is not null then public.normalizar_direccion(texto)
                             else 'PUNTO ' || round(lat::numeric, 5) || ' ' || round(lon::numeric, 5) end;
delete from src2 where clave is null;
insert into direcciones (texto_original, texto_normalizado, calle, numero, cut, lat, lon, geom, "precision", geocodificador)
select distinct on (s.clave, coalesce(s.cut, '')) s.texto, s.clave,
       case when s.clave like 'PUNTO %' then null else (public.separar_direccion(s.clave)).calle end,
       case when s.clave like 'PUNTO %' then null else (public.separar_direccion(s.clave)).numero end,
       s.cut, s.lat, s.lon,
       case when s.lat is not null and s.lon is not null then st_setsrid(st_point(s.lon, s.lat), 4326) end,
       case when s.lat is not null and s.lon is not null then 'exacta' end,
       case when s.lat is not null and s.lon is not null then 'fuente' end
from src2 s order by s.clave, coalesce(s.cut, ''), s.rid
on conflict (texto_normalizado, (coalesce(cut, ''))) do nothing;
update direcciones d set lat = s.lat, lon = s.lon, geom = st_setsrid(st_point(s.lon, s.lat), 4326), "precision" = 'exacta', geocodificador = 'fuente'
from (select distinct on (clave, coalesce(cut, '')) clave, cut, lat, lon from src2 where lat is not null and lon is not null order by clave, coalesce(cut, ''), rid) s
where d.texto_normalizado = s.clave and coalesce(d.cut, '') = coalesce(s.cut, '') and d.geom is null;
insert into direccion_registros (direccion_id, tabla, registro_id)
select d.id, ${lit(p.tabla)}, s.rid from src2 s
join direcciones d on d.texto_normalizado = s.clave and coalesce(d.cut, '') = coalesce(s.cut, '')
on conflict (tabla, registro_id) do update set direccion_id = excluded.direccion_id;
commit;`;
}

function sqlPropagar(p) {
  const piezas = [];
  const rid = pkExpr(p, 'x');
  const lig = `from direccion_registros r join direcciones d on d.id = r.direccion_id where r.tabla = ${lit(p.tabla)} and r.registro_id = ${rid}`;
  if (p.contrato) piezas.push(`update public.${id(p.tabla)} x set direccion_id = r.direccion_id from direccion_registros r where r.tabla = ${lit(p.tabla)} and r.registro_id = ${rid} and x.direccion_id is distinct from r.direccion_id;`);
  if (p.contrato && p.tieneGeom) {
    const sets = ['geom = d.geom'];
    if (p.tieneLatLon) sets.push('lat = coalesce(x.lat, d.lat)', 'lon = coalesce(x.lon, d.lon)');
    piezas.push(`update public.${id(p.tabla)} x set ${sets.join(', ')} ${lig} and x.geom is null and d.geom is not null;`);
  } else if (p.contrato && p.tieneLatLon) {
    piezas.push(`update public.${id(p.tabla)} x set lat = d.lat, lon = d.lon ${lig} and (x.lat is null or x.lon is null) and d.geom is not null;`);
  }
  if (p.titular) piezas.push(`update public.${id(p.tabla)} x set titular_norm = public.normalizar_nombre(x.titular_nombre) where x.titular_nombre is not null and x.titular_norm is distinct from public.normalizar_nombre(x.titular_nombre);`);
  return piezas.length ? `begin;\nset local search_path = public, extensions;\n${piezas.join('\n')}\ncommit;` : '';
}

const SQL_GEOCODIFICAR = `
begin;
set local search_path = public, extensions;
update direcciones d set lat = g.lat, lon = g.lon, geom = st_setsrid(st_point(g.lon, g.lat), 4326), "precision" = g."precision", geocodificador = g.geocodificador
from (select d2.id, x.* from direcciones d2 cross join lateral public.geocodificar_osm(d2.texto_normalizado, d2.cut) x
      where d2.geom is null and d2.cut is not null and d2.texto_normalizado not like 'PUNTO %') g
where d.id = g.id;
${process.argv.includes('--fallback-comuna') ? `update direcciones d set lat = c.lat, lon = c.lon, geom = st_setsrid(st_point(c.lon, c.lat), 4326), "precision" = 'comuna', geocodificador = 'censo-comuna'
from censo_comunas c where d.geom is null and d.cut is not null and c.cut::text = d.cut;` : ''}
commit;`;

const SQL_ENRIQUECER = `
begin;
set local search_path = public, extensions;
update direcciones d set comuna = r.nombre from comunas_ref r where r.cut = d.cut and d.comuna is distinct from r.nombre;
update direcciones d set manzent = (select m.manzent from censo_manzanas m where st_contains(m.geom, d.geom) limit 1)
where d.geom is not null and d.manzent is null;
update direcciones d set zona_prms = (select coalesce(z.nombre, z.zona) from prms_zonas z where st_contains(z.geom, d.geom) order by z.superficie_ha nulls last limit 1)
where d.geom is not null and d.zona_prms is null;
commit;`;

async function nominatim(max) {
  const pendientes = json(`select coalesce(json_agg(t), '[]') from (select d.id, d.calle, d.numero, c.nombre comuna from public.direcciones d join public.comunas_ref c on c.cut = d.cut
    where d.geom is null and d.cut is not null and d.calle is not null and not d.nominatim_intentado order by d.id limit ${max}) t`);
  let ok = 0;
  for (const d of pendientes) {
    const q = new URLSearchParams({ street: [d.numero, d.calle].filter(Boolean).join(' '), city: d.comuna, country: 'Chile', format: 'jsonv2', limit: '1', viewbox: '-71.75,-32.85,-69.7,-34.35', bounded: '1' });
    let hit = null;
    try {
      const res = await fetch('https://nominatim.openstreetmap.org/search?' + q, { headers: { 'User-Agent': 'metrics-hackathon-loader/1.0' } });
      if (res.status === 429 || res.status === 403) throw new Error('Nominatim bloqueó (HTTP ' + res.status + '): detengo las consultas');
      if (res.ok) hit = (await res.json())[0] ?? null;
    } finally { await new Promise((r) => setTimeout(r, 1100)); }
    const exacta = hit && ['house', 'building', 'yes', 'apartments', 'residential'].includes(hit.type) && d.numero;
    sqlLocal(hit
      ? `update public.direcciones set nominatim_intentado = true, lat = ${Number(hit.lat)}, lon = ${Number(hit.lon)}, geom = extensions.st_setsrid(extensions.st_point(${Number(hit.lon)}, ${Number(hit.lat)}), 4326),
         "precision" = ${exacta ? "'exacta'" : "'calle'"}, geocodificador = 'nominatim' where id = ${d.id}`
      : `update public.direcciones set nominatim_intentado = true where id = ${d.id}`);
    if (hit) ok++;
  }
  console.log(`Nominatim: ${ok} de ${pendientes.length} direcciones resueltas.`);
}

const disponibles = Object.keys(columnas).filter((t) => !EXCLUIDAS.test(t) && (!SOLO || SOLO.includes(t)));
const planes = disponibles.map(plan);
for (const p of planes.filter((x) => x.omitir)) console.log(`· ${p.tabla}: omitida (${p.omitir})`);
const utiles = planes.filter((x) => !x.omitir);

for (const p of utiles) {
  sqlLocal(sqlRegistrar(p));
  console.log(`· ${p.tabla}: registrada${p.contrato ? ' (contrato: llena direccion_id)' : ' (solo tabla puente)'}`);
}
sqlLocal(SQL_GEOCODIFICAR);
if (NOMINATIM > 0) await nominatim(NOMINATIM);
sqlLocal(SQL_ENRIQUECER);
for (const p of utiles) { const s = sqlPropagar(p); if (s) sqlLocal(s); }

console.log('\nFilas ligadas por tabla:');
console.log(sqlLocal(`select r.tabla || ': ' || count(*) || ' registros, ' || count(distinct r.direccion_id) || ' direcciones, ' || count(*) filter (where d.geom is not null) || ' con coordenadas'
  from public.direccion_registros r join public.direcciones d on d.id = r.direccion_id group by r.tabla order by r.tabla`));
console.log('\nDirecciones por precisión y geocodificador:');
console.log(sqlLocal(`select coalesce("precision", 'sin punto') || ' / ' || coalesce(geocodificador, '-') || ': ' || count(*) from public.direcciones group by "precision", geocodificador order by count(*) desc`));
console.log('\nCon manzana censal: ' + sqlLocal('select count(manzent) || \' de \' || count(*) from public.direcciones') + '; con zona PRMS: ' + sqlLocal('select count(zona_prms) from public.direcciones'));
