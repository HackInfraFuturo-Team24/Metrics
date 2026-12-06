-- Proyectos con RCA (SMA) y equipamiento del barrio: colegios, salud y paraderos.
-- Ya aplicada en Supabase como migración "002_seia_y_equipamiento" (2026-12-05).
-- Datos: node scripts/cargar_seia_proyectos.mjs | cargar_mineduc_colegios.mjs | cargar_minsal_establecimientos.mjs | cargar_dtpm_paraderos.mjs
-- En todas las tablas, geom se calcula sola a partir de lat/lon.

create table if not exists public.seia_proyectos (
  id                      bigint generated always as identity primary key,
  rca                     text not null,              -- ej. "RCA 30-1997-XIII"
  numero_rca              text,
  nombre                  text not null,
  comunas                 text,
  tipo                    text,                        -- DIA | EIA
  tipologia               text,
  subtipologia            text,
  sector                  text,
  empresa                 text,
  anio_cierre             integer,
  estado_rca              text,
  fecha_rca               date,
  inversion_usd           numeric,
  unidad_fiscalizable_id  integer,
  unidad_fiscalizable     text,
  estado_uf               text,
  categoria               text,
  subcategoria            text,
  titular                 text,
  lat                     double precision not null,
  lon                     double precision not null,
  geom                    extensions.geometry(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)) stored,
  fuente_url              text not null,
  cargado_en              timestamptz not null default now(),
  unique nulls not distinct (rca, unidad_fiscalizable_id)
);

create table if not exists public.mineduc_colegios (
  rbd            integer primary key,
  nombre         text not null,
  comuna_cod     text,
  comuna         text,
  dependencia    text,
  rural          boolean,
  matricula      integer,
  pago_mensual   text,
  lat            double precision not null,
  lon            double precision not null,
  geom           extensions.geometry(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)) stored,
  fuente_url     text not null,
  cargado_en     timestamptz not null default now()
);

create table if not exists public.minsal_establecimientos (
  codigo          text primary key,
  nombre          text not null,
  tipo            text,
  nivel_atencion  text,
  complejidad     text,
  dependencia     text,
  sistema         text,                 -- Público | Privado
  urgencia        boolean,
  comuna_cod      text,
  comuna          text,
  direccion       text,
  estado          text,
  lat             double precision not null,
  lon             double precision not null,
  geom            extensions.geometry(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)) stored,
  fuente_url      text not null,
  cargado_en      timestamptz not null default now()
);

create table if not exists public.dtpm_paraderos (
  stop_id         text primary key,
  nombre          text not null,
  tipo            text not null,        -- parada | anden | estacion
  modo            text,                 -- bus | metro/tren
  parent_station  text,
  accesible       boolean,
  lat             double precision not null,
  lon             double precision not null,
  geom            extensions.geometry(Point, 4326) generated always as (extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)) stored,
  fuente_url      text not null,
  cargado_en      timestamptz not null default now()
);

create index if not exists seia_proyectos_geom_idx on public.seia_proyectos using gist (geom);
create index if not exists mineduc_colegios_geom_idx on public.mineduc_colegios using gist (geom);
create index if not exists minsal_establecimientos_geom_idx on public.minsal_establecimientos using gist (geom);
create index if not exists dtpm_paraderos_geom_idx on public.dtpm_paraderos using gist (geom);

-- Lectura pública; escritura solo con la llave secreta.
do $$
declare t text;
begin
  foreach t in array array['seia_proyectos','mineduc_colegios','minsal_establecimientos','dtpm_paraderos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Ejemplo: qué hay a menos de 1 km de un punto (lon, lat)
-- with p as (select extensions.st_setsrid(extensions.st_point(-70.6506, -33.4378), 4326)::extensions.geography g)
-- select count(*) from public.mineduc_colegios c, p
-- where extensions.st_dwithin(c.geom::extensions.geography, p.g, 1000);
