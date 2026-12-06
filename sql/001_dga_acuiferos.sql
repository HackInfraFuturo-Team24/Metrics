-- Acuíferos (SHAC) de la Región Metropolitana y su estado legal según la DGA.
-- Fuente: DGA, servicio "Áreas de Restricción y Zonas de Prohibición".
-- Ya aplicada en Supabase como migración "001_dga_acuiferos" (2026-12-05).
-- Datos: node scripts/cargar_dga_acuiferos.mjs

create extension if not exists postgis with schema extensions;

create table if not exists public.dga_acuiferos (
  cod_shac          text primary key,          -- ej. SHAC-13-14-260
  shac              text not null,             -- nombre del sector, ej. "Santiago Central"
  estado            text not null,             -- "Abierto" | "Area de Restriccion" | "Zona de Prohibicion"
  acuifero          text,
  cuenca            text,
  resolucion_dga    integer,
  fecha_resolucion  date,
  fecha_publicacion date,
  modificaciones    text,
  tipo_estudio      text,
  referencia        text,
  geojson           jsonb not null,            -- geometría en GeoJSON (WGS84)
  geom              extensions.geometry(MultiPolygon, 4326),
  fuente_url        text not null,
  cargado_en        timestamptz not null default now()
);

comment on table public.dga_acuiferos is 'Acuíferos (SHAC) de la RM y su estado legal según la DGA (Áreas de Restricción y Zonas de Prohibición).';

-- Rellena geom a partir de geojson (la carga por REST solo envía geojson).
create or replace function public.dga_acuiferos_set_geom() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.geom := extensions.st_multi(extensions.st_setsrid(extensions.st_geomfromgeojson(new.geojson::text), 4326));
  return new;
end $$;

drop trigger if exists dga_acuiferos_geom on public.dga_acuiferos;
create trigger dga_acuiferos_geom before insert or update of geojson
  on public.dga_acuiferos for each row execute function public.dga_acuiferos_set_geom();

create index if not exists dga_acuiferos_geom_idx on public.dga_acuiferos using gist (geom);

-- Lectura pública (llave publishable); escritura solo con la llave secreta.
alter table public.dga_acuiferos enable row level security;
drop policy if exists "lectura publica" on public.dga_acuiferos;
create policy "lectura publica" on public.dga_acuiferos for select to anon, authenticated using (true);

-- ¿En qué acuífero cae un punto? (lon, lat)
-- select shac, estado from public.dga_acuiferos
-- where extensions.st_contains(geom, extensions.st_setsrid(extensions.st_point(-70.7186, -33.4925), 4326));
