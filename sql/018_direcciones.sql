-- Etiquetado de direcciones: registro único por dirección, geocodificador de la RM y ficha por punto.
-- Fuentes: OpenStreetMap (extracto Geofabrik de Chile, ODbL) https://download.geofabrik.de/south-america/chile-latest.osm.pbf
--          y, como último recurso, Nominatim https://nominatim.openstreetmap.org (con caché en public.direcciones).
-- Aplicada en el PostgreSQL local (metrics_mejorada) el 2026-12-06; no en Supabase.
-- Datos: node scripts/cargar_osm_direcciones.mjs --local (OSM) y node scripts/etiquetar_direcciones.mjs --local (etiquetado).
-- Las minúsculas acentuadas se traducen antes de upper(): con collation C, upper() no toca letras no ASCII.
-- Sin RLS ni policies: en el PostgreSQL local no existen los roles anon/authenticated.

create or replace function public.normalizar_nombre(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        upper(translate(coalesce(t, ''), 'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑáàäâéèëêíìïîóòöôúùüûñ', 'AAAAEEEEIIIIOOOOUUUUNaaaaeeeeiiiioooouuuun')),
        '[^A-Z0-9 ]', ' ', 'g'),
      '(\s+(S\s?A\s?C|S\s?A|S\s?P\s?A|LTDA|LIMITADA|E\s?I\s?R\s?L|SOCIEDAD ANONIMA))+\s*$', '', 'g'),
    '\s+', ' ', 'g')), '')
$$;

create or replace function public.normalizar_rut(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case when length(x) >= 2 and length(ltrim(left(x, -1), '0')) > 0
         then ltrim(left(x, -1), '0') || '-' || right(x, 1) end
  from (select upper(regexp_replace(coalesce(t, ''), '[^0-9kK]', '', 'g')) as x) s
$$;

create or replace function public.normalizar_direccion(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(btrim(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
      upper(translate(coalesce(t, ''), 'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑáàäâéèëêíìïîóòöôúùüûñ', 'AAAAEEEEIIIIOOOOUUUUNaaaaeeeeiiiioooouuuun')),
      '(\d)[\s,]+(DEPTO|DPTO|DEPARTAMENTO|DEP|OF|OFIC|OFICINA|LOCAL|LOC|PISO|BLOCK|BLOQUE|CASA|PARCELA|SITIO|STAND|MODULO|TORRE)\M.*$', '\1', 'g'),
      '(^|[^A-Z])(N°|N º|NRO|NUM|NUMERO|Nº)\.?\s*(\d)', '\1 \3', 'g'),
      '[#°º.,;:/\-]+', ' ', 'g'),
      '\m(AV|AVDA|AVD)\M', 'AVENIDA', 'g'),
      '\m(PJE|PSJE|PSJ)\M', 'PASAJE', 'g'),
      '\m(GRAL)\M', 'GENERAL', 'g'),
      '\m(PDTE|PTE)\M', 'PRESIDENTE', 'g'),
      '\m(STA)\M', 'SANTA', 'g'),
      '[^A-Z0-9 ]', ' ', 'g'),
    '\s+', ' ', 'g')), '')
$$;

-- Quita el tipo de vía inicial (AVENIDA, CALLE, PASAJE, CAMINO) para comparar nombres de calle.
create or replace function public.clave_calle(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(btrim(regexp_replace(coalesce(public.normalizar_direccion(t), ''),
    '^(AVENIDA|CALLE|PASAJE|CAMINO|CALLEJON|PJE|DIAGONAL|COSTANERA)\s+', '')), '')
$$;

-- Separa «calle número» de un texto ya normalizado con normalizar_direccion.
create or replace function public.separar_direccion(t text, out calle text, out numero text)
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(m[1], x), m[2]
  from (select public.normalizar_direccion(t) as x) s
  left join lateral regexp_match(s.x, '^(.*\S)\s+(\d{1,6}(?:\s?[A-Z])?)$') m on true
$$;

create table if not exists public.comunas_ref (
  cut text primary key,
  nombre text not null,
  nombre_norm text not null
);
insert into public.comunas_ref (cut, nombre, nombre_norm)
select cut, nombre, public.normalizar_nombre(nombre) from (values
  ('13101','Santiago'),('13102','Cerrillos'),('13103','Cerro Navia'),('13104','Conchalí'),('13105','El Bosque'),
  ('13106','Estación Central'),('13107','Huechuraba'),('13108','Independencia'),('13109','La Cisterna'),('13110','La Florida'),
  ('13111','La Granja'),('13112','La Pintana'),('13113','La Reina'),('13114','Las Condes'),('13115','Lo Barnechea'),
  ('13116','Lo Espejo'),('13117','Lo Prado'),('13118','Macul'),('13119','Maipú'),('13120','Ñuñoa'),
  ('13121','Pedro Aguirre Cerda'),('13122','Peñalolén'),('13123','Providencia'),('13124','Pudahuel'),('13125','Quilicura'),
  ('13126','Quinta Normal'),('13127','Recoleta'),('13128','Renca'),('13129','San Joaquín'),('13130','San Miguel'),
  ('13131','San Ramón'),('13132','Vitacura'),('13201','Puente Alto'),('13202','Pirque'),('13203','San José de Maipo'),
  ('13301','Colina'),('13302','Lampa'),('13303','Tiltil'),('13401','San Bernardo'),('13402','Buin'),
  ('13403','Calera de Tango'),('13404','Paine'),('13501','Melipilla'),('13502','Alhué'),('13503','Curacaví'),
  ('13504','María Pinto'),('13505','San Pedro'),('13601','Talagante'),('13602','El Monte'),('13603','Isla de Maipo'),
  ('13604','Padre Hurtado'),('13605','Peñaflor')
) c(cut, nombre)
on conflict (cut) do nothing;

create table if not exists public.direcciones (
  id bigserial primary key,
  texto_original text,
  texto_normalizado text not null,
  calle text,
  numero text,
  comuna text,
  cut text,
  lat double precision,
  lon double precision,
  geom extensions.geometry(Point, 4326),
  "precision" text check ("precision" in ('exacta', 'calle', 'manzana', 'comuna')),
  geocodificador text,
  manzent bigint,
  zona_prms text,
  nominatim_intentado boolean not null default false,
  creada_en timestamptz not null default now()
);
create unique index if not exists direcciones_texto_cut_uq on public.direcciones (texto_normalizado, (coalesce(cut, '')));
create index if not exists direcciones_geom_idx on public.direcciones using gist (geom);
create index if not exists direcciones_cut_idx on public.direcciones (cut);

create table if not exists public.direccion_registros (
  direccion_id bigint not null references public.direcciones (id) on delete cascade,
  tabla text not null,
  registro_id text not null,
  primary key (tabla, registro_id)
);
create index if not exists direccion_registros_direccion_idx on public.direccion_registros (direccion_id);

create table if not exists public.osm_direcciones (
  osm_tipo text not null check (osm_tipo in ('n', 'w')),
  osm_id bigint not null,
  calle text not null,
  calle_clave text not null,
  numero text not null,
  numero_int integer,
  cut text not null,
  lat double precision not null,
  lon double precision not null,
  geom extensions.geometry(Point, 4326) not null,
  fuente_url text not null,
  cargado_en timestamptz not null default now(),
  primary key (osm_tipo, osm_id)
);
create index if not exists osm_direcciones_busqueda_idx on public.osm_direcciones (cut, calle_clave, numero_int);
create index if not exists osm_direcciones_geom_idx on public.osm_direcciones using gist (geom);

create table if not exists public.osm_calles_puntos (
  calle text not null,
  lat double precision not null,
  lon double precision not null,
  origen text not null check (origen in ('via', 'direccion'))
);

create table if not exists public.osm_calles (
  cut text not null,
  calle_clave text not null,
  calle text not null,
  lat double precision not null,
  lon double precision not null,
  n_puntos integer not null,
  fuente_url text not null,
  cargado_en timestamptz not null default now(),
  primary key (cut, calle_clave)
);

-- Geocodifica un texto ya normalizado en una comuna con las tablas osm_*: número exacto, interpolación
-- entre los números vecinos de la misma calle (máx. 600 de diferencia) o centro de la calle.
create or replace function public.geocodificar_osm(p_texto text, p_cut text)
returns table (lat double precision, lon double precision, "precision" text, geocodificador text)
language sql stable set search_path = '' as $$
  with s as (select * from public.separar_direccion(p_texto)),
  k as (
    select public.clave_calle(s.calle) as clave, replace(s.numero, ' ', '') as num,
           nullif((regexp_match(s.numero, '^\d+'))[1], '')::int as n
    from s
  ),
  ex as (
    select o.lat, o.lon, 'exacta'::text as pr, 'osm'::text as g, 1 as ord
    from public.osm_direcciones o, k
    where o.cut = p_cut and o.calle_clave = k.clave and k.num is not null and replace(o.numero, ' ', '') = k.num
    order by o.osm_tipo limit 1
  ),
  lo as (
    select o.numero_int, o.lat, o.lon from public.osm_direcciones o, k
    where o.cut = p_cut and o.calle_clave = k.clave and k.n is not null and o.numero_int <= k.n
    order by o.numero_int desc limit 1
  ),
  hi as (
    select o.numero_int, o.lat, o.lon from public.osm_direcciones o, k
    where o.cut = p_cut and o.calle_clave = k.clave and k.n is not null and o.numero_int >= k.n
    order by o.numero_int asc limit 1
  ),
  it as (
    select case when lo.numero_int is not null and hi.numero_int is not null and hi.numero_int > lo.numero_int
                     and hi.numero_int - lo.numero_int <= 600
                then lo.lat + (hi.lat - lo.lat) * (k.n - lo.numero_int)::double precision / (hi.numero_int - lo.numero_int)
                when lo.numero_int is not null and k.n - lo.numero_int <= 150 and (hi.numero_int is null or hi.numero_int - lo.numero_int > 600) then lo.lat
                when hi.numero_int is not null and hi.numero_int - k.n <= 150 and (lo.numero_int is null or hi.numero_int - lo.numero_int > 600) then hi.lat end as la,
           case when lo.numero_int is not null and hi.numero_int is not null and hi.numero_int > lo.numero_int
                     and hi.numero_int - lo.numero_int <= 600
                then lo.lon + (hi.lon - lo.lon) * (k.n - lo.numero_int)::double precision / (hi.numero_int - lo.numero_int)
                when lo.numero_int is not null and k.n - lo.numero_int <= 150 and (hi.numero_int is null or hi.numero_int - lo.numero_int > 600) then lo.lon
                when hi.numero_int is not null and hi.numero_int - k.n <= 150 and (lo.numero_int is null or hi.numero_int - lo.numero_int > 600) then hi.lon end as lo_
    from k left join lo on true left join hi on true
    where k.n is not null
  ),
  cal as (
    select c.lat, c.lon, 'calle'::text as pr, 'osm-calle'::text as g, 3 as ord
    from public.osm_calles c, k where c.cut = p_cut and c.calle_clave = k.clave
  ),
  todo as (
    select lat, lon, pr, g, ord from ex
    union all select la, lo_, 'calle', 'osm-interpolado', 2 from it where la is not null
    union all select lat, lon, pr, g, ord from cal
  )
  select lat, lon, pr, g from todo order by ord limit 1
$$;

-- Dirección más cercana a un punto y registros ligados dentro de radio_m metros.
-- En grados el filtro es holgado (1° de longitud mide ~93 km a -33°) para usar el índice GiST; la distancia final es geográfica.
create or replace function public.ficha_direccion(p_lat double precision, p_lon double precision, p_radio_m double precision default 200)
returns table (
  direccion_id bigint, direccion text, comuna text, manzent bigint, zona_prms text,
  distancia_direccion_m double precision, tabla text, registro_id text, distancia_m double precision
)
language sql stable set search_path = '' as $$
  with p as (select extensions.st_setsrid(extensions.st_point(p_lon, p_lat), 4326) as g),
  cerca as (
    select d.id, d.texto_original, d.comuna, d.manzent, d.zona_prms,
           extensions.st_distance(d.geom::extensions.geography, p.g::extensions.geography) as dist
    from public.direcciones d, p
    where d.geom is not null and extensions.st_dwithin(d.geom, p.g, greatest(p_radio_m, 1000) / 90000.0)
  ),
  mas_cercana as (select * from cerca order by dist limit 1)
  select m.id, m.texto_original, m.comuna, m.manzent, m.zona_prms, m.dist,
         r.tabla, r.registro_id, c.dist
  from mas_cercana m
  left join cerca c on c.dist <= p_radio_m
  left join public.direccion_registros r on r.direccion_id = c.id
  order by c.dist, r.tabla, r.registro_id
$$;

grant select on public.comunas_ref, public.direcciones, public.direccion_registros, public.osm_direcciones,
  public.osm_calles_puntos, public.osm_calles to public;
grant execute on function public.normalizar_nombre(text), public.normalizar_rut(text), public.normalizar_direccion(text),
  public.clave_calle(text), public.separar_direccion(text), public.geocodificar_osm(text, text), public.ficha_direccion(double precision, double precision, double precision) to public;

comment on table public.direcciones is 'Registro único por dirección (texto normalizado + comuna) con coordenadas, manzana censal 2024 y zona PRMS. Coordenadas de la fuente, de OpenStreetMap (ODbL, Geofabrik) o de Nominatim; "precision" y "geocodificador" dicen cuál. https://download.geofabrik.de/south-america/chile-latest.osm.pbf';
comment on table public.direccion_registros is 'Tabla puente: qué registro de qué tabla está ligado a qué dirección. Se llena con scripts/etiquetar_direcciones.mjs.';
comment on table public.osm_direcciones is 'Direcciones (addr:street + addr:housenumber) de OpenStreetMap en la Región Metropolitana. © colaboradores de OpenStreetMap, ODbL. https://download.geofabrik.de/south-america/chile-latest.osm.pbf';
comment on table public.osm_calles is 'Centro aproximado de cada calle por comuna, de las vías y direcciones de OpenStreetMap. © colaboradores de OpenStreetMap, ODbL.';
comment on table public.osm_calles_puntos is 'Puntos de vías con nombre y direcciones de OpenStreetMap, base de osm_calles. © colaboradores de OpenStreetMap, ODbL.';
comment on table public.comunas_ref is 'Comunas de la Región Metropolitana: código CUT y nombre oficial con tildes (DPA, SUBDERE).';
comment on function public.ficha_direccion(double precision, double precision, double precision) is 'Dirección más cercana a (lat, lon) y los registros ligados dentro de radio_m metros: tabla, registro_id y distancia.';
comment on function public.geocodificar_osm(text, text) is 'Geocodifica un texto normalizado en una comuna (CUT) con osm_direcciones y osm_calles: exacta, interpolada o centro de calle.';
