// Ubica las causas del Tribunal Ambiental que no traen coordenadas, tomando la ubicación, la dirección y el titular
// de su proyecto. Tabla: public.causas_judiciales (migración 021) con la columna ubicacion_fuente (migración 024).
// Una causa se liga solo si su proyecto_nombre calza con un único proyecto de la misma comuna: todas las palabras
// distintivas del nombre aparecen en el nombre del candidato. Es idempotente.
// Uso: node scripts/ubicar_causas.mjs --local [--dry-run]
import { readFileSync } from 'node:fs';
import { LOCAL, sqlLocal } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Este script solo corre contra el Postgres local: agrega --local.');
const DRY = process.argv.includes('--dry-run');

sqlLocal(readFileSync(new URL('../sql/024_causas_ubicacion.sql', import.meta.url), 'utf8'));

const STOP = new Set([
  'PROYECTO', 'INMOBILIARIO', 'INMOBILIARIA', 'CONJUNTO', 'EDIFICIO', 'MODIFICACION', 'AMPLIACION',
  'DEL', 'DE', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'EN', 'AL', 'CON', 'PARA', 'SA', 'SPA', 'LTDA',
]);
const fold = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
const words = (text) => fold(text).split(' ').filter((w) => w.length >= 3 && !STOP.has(w));

const json = (sql) => JSON.parse(sqlLocal(sql) || '[]');
const tables = new Set(json("select coalesce(json_agg(table_name), '[]') from information_schema.tables where table_schema = 'public'"));

const sources = [
  { tabla: 'sma_unidades_fiscalizables', id: 'id_unidad', nombre: 'nombre', titular: 'titular_nombre', rut: 'titular_rut', dir: 'direccion_texto' },
  { tabla: 'seia_expedientes', id: 'id_expediente', nombre: 'nombre', titular: 'titular_nombre', rut: 'titular_rut', dir: 'direccion_texto' },
  { tabla: 'seia_proyectos', id: 'id', nombre: 'nombre', titular: 'titular', rut: null, dir: null },
].filter((s) => tables.has(s.tabla));

const candidates = sources.flatMap((s) =>
  json(`select coalesce(json_agg(x), '[]') from (
    select '${s.tabla}' as tabla, ${s.id}::text as id, ${s.nombre} as nombre, ${s.titular} as titular,
           ${s.rut ?? 'null'} as rut, ${s.dir ?? 'null'} as dir, lat, lon,
           (select c.cut::text from public.censo_comunas c where extensions.st_contains(c.geom, t.geom) limit 1) as cut
    from public.${s.tabla} t where lat is not null and lon is not null and ${s.nombre} is not null) x`),
);

const causas = json(`select coalesce(json_agg(x), '[]') from (
  select id, rol, proyecto_nombre, cut from public.causas_judiciales
  where geom is null and proyecto_nombre is not null) x`);

let ligadas = 0;
let ambiguas = 0;
const updates = [];
for (const causa of causas) {
  const need = words(causa.proyecto_nombre);
  if (need.length < 2) continue;
  const hits = candidates.filter((c) => {
    if (causa.cut && c.cut && c.cut !== causa.cut) return false;
    const have = new Set(words(c.nombre));
    return need.every((w) => have.has(w));
  });
  const places = new Set(hits.map((h) => `${Number(h.lat).toFixed(4)},${Number(h.lon).toFixed(4)}`));
  if (!hits.length) continue;
  if (places.size > 1) {
    ambiguas++;
    continue;
  }
  const best = hits.find((h) => h.titular) ?? hits[0];
  ligadas++;
  console.log(`${causa.rol}: «${causa.proyecto_nombre}» → ${best.tabla} ${best.id} «${best.nombre}»`);
  const lit = (v) => (v === null || v === undefined ? 'null' : `$q$${String(v)}$q$`);
  updates.push(`update public.causas_judiciales set
    lat = ${Number(best.lat)}, lon = ${Number(best.lon)},
    geom = extensions.st_setsrid(extensions.st_point(${Number(best.lon)}, ${Number(best.lat)}), 4326),
    direccion_texto = coalesce(direccion_texto, ${lit(best.dir)}),
    titular_nombre = coalesce(titular_nombre, ${lit(best.titular)}),
    titular_rut = coalesce(titular_rut, ${lit(best.rut)}),
    ubicacion_fuente = ${lit(`${best.tabla} ${best.id}`)}
    where id = ${Number(causa.id)};`);
}

if (!DRY && updates.length) {
  sqlLocal(`begin;\n${updates.join('\n')}\ncommit;`);
  const hasNorm = json("select coalesce(json_agg(1), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'normalizar_nombre'").length > 0;
  if (hasNorm)
    sqlLocal("update public.causas_judiciales set titular_norm = public.normalizar_nombre(titular_nombre) where titular_nombre is not null and titular_norm is distinct from public.normalizar_nombre(titular_nombre)");
}
console.log(`\n${causas.length} causas sin ubicación con nombre de proyecto: ${ligadas} ligadas, ${ambiguas} ambiguas (sin ligar).${DRY ? ' (dry-run: nada escrito)' : ''}`);
