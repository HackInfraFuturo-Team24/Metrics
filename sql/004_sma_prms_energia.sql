-- SMA (sancionatorios, denuncias de ruido), PRMS (zonas y riesgo) y subestaciones eléctricas.
-- Ya aplicada en Supabase como migraciones "004_sma_prms_energia" y "005_fix_set_geom_multipolygon" (2026-12-05).
-- Datos: node scripts/cargar_sma_sancionatorios.mjs | cargar_sma_denuncias_ruido.mjs | cargar_prms.mjs | cargar_energia_subestaciones.mjs

-- Trigger genérico: geom (MultiPolygon válido) desde geojson
create or replace function public.set_geom_multipolygon() returns trigger
language plpgsql set search_path = '' as $$
declare g extensions.geometry;
begin
  g := extensions.st_collectionextract(
         extensions.st_makevalid(extensions.st_setsrid(extensions.st_geomfromgeojson(new.geojson::text), 4326)), 3);
  new.geom := case when extensions.st_isempty(g) then null else extensions.st_multi(g) end;
  return new;
end $$;

create table if not exists public.sma_sancionatorios (
  expediente text primary key, unidad_fiscalizable_id integer, nombre text, categoria text, comuna text,
  fecha_inicio date, fecha_termino date, estado text, url_snifa text,
  lat double precision not null, lon double precision not null,
  geom extensions.geometry(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)) stored,
  fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.sma_denuncias_ruido (
  comuna text primary key, ingresadas integer, terminadas integer,
  fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.prms_zonas (
  objectid integer primary key, comuna text, sector text, zona text, nombre text,
  uso_preferente text, usos_permitidos text, usos_prohibidos text, norma text, superficie_ha double precision,
  geojson jsonb not null, geom extensions.geometry(MultiPolygon, 4326),
  fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.prms_riesgo (
  objectid integer primary key, comuna text, comuna_cod text, localidad text, nombre text, norma text,
  geojson jsonb not null, geom extensions.geometry(MultiPolygon, 4326),
  fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.energia_subestaciones (
  id_subestacion integer primary key, nombre text, propietario text, tension_kv text, estado text, sistema text, comuna_cod text,
  lat double precision not null, lon double precision not null,
  geom extensions.geometry(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)) stored,
  fuente_url text not null, cargado_en timestamptz not null default now()
);

create trigger prms_zonas_geom before insert or update of geojson on public.prms_zonas
  for each row execute function public.set_geom_multipolygon();
create trigger prms_riesgo_geom before insert or update of geojson on public.prms_riesgo
  for each row execute function public.set_geom_multipolygon();

create index if not exists sma_sancionatorios_geom_idx on public.sma_sancionatorios using gist (geom);
create index if not exists prms_zonas_geom_idx on public.prms_zonas using gist (geom);
create index if not exists prms_riesgo_geom_idx on public.prms_riesgo using gist (geom);
create index if not exists energia_subestaciones_geom_idx on public.energia_subestaciones using gist (geom);

do $$
declare t text;
begin
  foreach t in array array['sma_sancionatorios','sma_denuncias_ruido','prms_zonas','prms_riesgo','energia_subestaciones'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;
