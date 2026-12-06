// Mide el geocodificador local (public.geocodificar_osm) contra las coordenadas de la fuente en minsal_establecimientos.
// Solo lee. Uso: node scripts/evaluar_geocodificador.mjs --local [--n 200]
import { LOCAL, sqlLocal } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Corre con --local');
const i = process.argv.indexOf('--n');
const N = i > 0 ? Number(process.argv[i + 1]) : 200;

const base = `
with muestra as (
  select codigo, direccion, comuna_cod::text as cut, geom from public.minsal_establecimientos
  where direccion is not null and geom is not null order by md5(codigo::text) limit ${N}),
r as (
  select m.codigo, g."precision" as pr, g.geocodificador as gc,
         extensions.st_distance(m.geom::extensions.geography, extensions.st_setsrid(extensions.st_point(g.lon, g.lat), 4326)::extensions.geography) as dist
  from muestra m left join lateral public.geocodificar_osm(public.normalizar_direccion(m.direccion), m.cut) g on true)`;

console.log(sqlLocal(`${base}
select 'muestra=' || count(*) || ' con_punto=' || count(pr) || ' (' || round(100.0 * count(pr) / count(*), 1) || '%) mediana_m=' || round(percentile_cont(0.5) within group (order by dist)::numeric) ||
       ' p90_m=' || round(percentile_cont(0.9) within group (order by dist)::numeric) || ' <=50m=' || round(100.0 * count(*) filter (where dist <= 50) / nullif(count(pr), 0), 1) || '%' ||
       ' <=200m=' || round(100.0 * count(*) filter (where dist <= 200) / nullif(count(pr), 0), 1) || '%' || ' <=1km=' || round(100.0 * count(*) filter (where dist <= 1000) / nullif(count(pr), 0), 1) || '%' from r;
${base}
select coalesce(gc, 'sin resultado') || ': n=' || count(*) || ' mediana_m=' || coalesce(round(percentile_cont(0.5) within group (order by dist)::numeric)::text, '-') ||
       ' p90_m=' || coalesce(round(percentile_cont(0.9) within group (order by dist)::numeric)::text, '-') from r group by gc order by count(*) desc;`));
