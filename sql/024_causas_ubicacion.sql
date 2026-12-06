-- Ubicación y titular de las causas del Tribunal Ambiental tomados de su proyecto.
-- Fuente: public.sma_unidades_fiscalizables y public.seia_proyectos (y seia_expedientes si existe), cruzados por nombre de proyecto.
-- Aplicada en el PostgreSQL local (metrics_mejorada) el 2026-12-06; no en Supabase.
-- La llena scripts/ubicar_causas.mjs.

alter table public.causas_judiciales add column if not exists ubicacion_fuente text;

comment on column public.causas_judiciales.ubicacion_fuente is
  'De dónde salen lat, lon, direccion_texto y titular cuando el tribunal no los publica: tabla e id del proyecto cuyo nombre calza sin ambigüedad con proyecto_nombre en la misma comuna.';
