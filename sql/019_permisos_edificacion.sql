-- Permisos de edificación, anteproyectos, recepciones finales y modificaciones, por dirección.
-- Fuente: transparencia activa municipal (actos y resoluciones con efectos sobre terceros, art. 116 bis C LGUC).
--   Las Condes: https://transparencia.lascondes.cl/transparencia/actos_permisos_edificacion.html (y _certificados, _anteproyectos_edificacion)
--   Providencia: https://transparencia.providencia.cl/Carpeta/Listado/103 (exportación CSV de cada tabla)
-- Aplicada en el PostgreSQL local (metrics_mejorada) el 2026-12-06; no en Supabase.
-- La llena scripts/cargar_permisos_edificacion.mjs (módulos por comuna en scripts/permisos/).
-- No guarda nombre ni RUT de personas naturales: solo tipo_titular = 'persona natural'.

create table if not exists public.permisos_edificacion (
  id bigserial primary key,
  clave text not null unique,
  comuna text not null,
  cut text,
  tipo_acto text not null,
  subtipo text,
  numero text,
  fecha date,
  anio integer,
  direccion_texto text,
  descripcion text,
  rol_sii text,
  destino text,
  superficie_m2 numeric,
  pisos integer,
  unidades integer,
  titular_nombre text,
  titular_rut text,
  titular_norm text,
  tipo_titular text check (tipo_titular in ('persona jurídica', 'persona natural')),
  arquitecto text,
  lat double precision,
  lon double precision,
  geom extensions.geometry(Point, 4326),
  direccion_id bigint,
  fuente_url text not null,
  cargado_en timestamptz not null default now()
);

create index if not exists permisos_edificacion_geom_idx on public.permisos_edificacion using gist (geom);
create index if not exists permisos_edificacion_comuna_idx on public.permisos_edificacion (cut, tipo_acto, fecha);
create index if not exists permisos_edificacion_titular_idx on public.permisos_edificacion (titular_norm);
create index if not exists permisos_edificacion_direccion_idx on public.permisos_edificacion (direccion_id);

comment on table public.permisos_edificacion is
  'Permisos de edificación, anteproyectos, recepciones finales y modificaciones publicados por las direcciones de obras municipales (transparencia activa). Fuente por fila en fuente_url. Sin coordenadas: las llena el etiquetado de direcciones. pisos y unidades se extraen de la descripción cuando la fuente los trae.';

grant select on public.permisos_edificacion to public;
