-- Causas del Segundo Tribunal Ambiental de Santiago (reclamaciones, demandas por daño ambiental,
-- consultas y solicitudes de la SMA) para mostrar, en la ficha de un proyecto, cuántas causas tuvo
-- en el Tribunal Ambiental y enlazar a cada una.
-- Fuente: https://tribunalambiental.cl/sentencias-e-informes/sentencias/ (listado público de sentencias)
-- y la API pública de https://causas.tribunalambiental.cl (listar-causas-con-sentencia y
-- /api/public/causas/<id>/geolocalizacion). Solo causas con sentencia: el tribunal no publica sin
-- sesión el listado de causas en trámite.
-- Aplicada en el PostgreSQL local (metrics_mejorada) el 2026-12-06; no en Supabase.
-- La llena scripts/cargar_causas_judiciales.mjs (--local).
-- Privacidad: de las partes solo se guarda el tipo de reclamante y, cuando es un titular sancionado
-- (empresa que reclama contra la SMA), su nombre en titular_nombre. La carátula publicada oculta el
-- nombre de reclamantes personas naturales.

create table if not exists public.causas_judiciales (
  id                bigserial primary key,
  tribunal          text not null,
  rol               text not null,
  causa_id          bigint,
  tipo_causa        text not null,
  anio              integer,
  caratula          text,
  materia           text,
  organismo_reclamado text,
  resolucion_reclamada text,
  fecha_ingreso     date,
  fecha_fallo       date,
  estado            text,
  resultado         text,
  proyecto_nombre   text,
  tipo_reclamante   text,
  region            text,
  seia_nombre_match text,
  seia_proyecto_id  bigint,
  enlace_causa      text,
  enlace_sentencia  text,
  direccion_texto   text,
  comuna            text,
  cut               text,
  lat               double precision,
  lon               double precision,
  geom              extensions.geometry(Point, 4326),
  direccion_id      bigint,
  titular_nombre    text,
  titular_rut       text,
  titular_norm      text,
  fuente_url        text not null,
  cargado_en        timestamptz not null default now(),
  unique (tribunal, rol)
);

create index if not exists causas_judiciales_geom_idx on public.causas_judiciales using gist (geom);
create index if not exists causas_judiciales_seia_idx on public.causas_judiciales (seia_proyecto_id);
create index if not exists causas_judiciales_cut_idx on public.causas_judiciales (cut);
create index if not exists causas_judiciales_titular_norm_idx on public.causas_judiciales (titular_norm);

comment on table public.causas_judiciales is
  'Causas con sentencia del Segundo Tribunal Ambiental de Santiago (roles R-, D-, C-, S-). Fuente: tribunalambiental.cl/sentencias-e-informes/sentencias y causas.tribunalambiental.cl (API pública). seia_nombre_match liga por nombre de proyecto a seia_proyectos solo cuando calza con claridad. Sin nombres de personas naturales.';

grant select on public.causas_judiciales to public;
