-- SMA / SNIFA en la Región Metropolitana: unidades fiscalizables con titular y RUT, sanciones con multa en UTA,
-- fiscalizaciones, medidas provisionales y programas de cumplimiento. Complementa sma_sancionatorios y sma_denuncias_ruido (no las modifica).
-- Fuentes: datos abiertos de SNIFA (https://snifa.sma.gob.cl/DatosAbiertos: Sancionatorios.csv, Fiscalizaciones.csv),
-- IDE de la SMA (https://ideserver.sma.gob.cl/arcgis/rest/services/IDE: UF_total, Registro_sanciones, Medidas_provisionales, PDCxmonto)
-- y la ficha pública de cada unidad en https://snifa.sma.gob.cl/UnidadFiscalizable/Ficha/<id> (RUT del titular).
-- Aplicada en el PostgreSQL local (metrics_mejorada) el 2026-12-06; no en Supabase.
-- Datos: node scripts/cargar_sma_fiscalizacion.mjs --local
-- Denuncias: la SMA solo publica denuncias de ruido por comuna (sma_denuncias_ruido); no hay denuncias por unidad ni dirección.
-- Personas naturales: titular_nombre y titular_rut quedan null y tipo_titular = 'persona natural' (RUT < 50.000.000).

create table if not exists public.sma_unidades_fiscalizables (
  id_unidad integer primary key,
  nombre text, categoria text, subcategoria text,
  titular_nombre text, titular_rut text, titular_norm text,
  tipo_titular text check (tipo_titular in ('persona juridica', 'persona natural')),
  titular_fuente text,
  persona_id integer,
  direccion_texto text, comuna text, cut text,
  lat double precision, lon double precision,
  geom extensions.geometry(Point, 4326),
  direccion_id bigint,
  cuenta_fiscalizaciones integer, cuenta_sancionatorios integer, cuenta_pdc integer, cuenta_medidas integer,
  estado_actual text,
  url_snifa text, fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.sma_sanciones (
  proceso_sancion_id integer primary key,
  expediente text not null, id_unidad integer, nombre_unidad text, categoria text,
  titular_nombre text, titular_rut text, titular_norm text,
  tipo_procedimiento text, estado text, resultado text,
  fecha date, fecha_termino date,
  multa_uta double precision, tipos_sancion text, pago_multa text, confirma_pdc boolean,
  comuna text, cut text, lat double precision, lon double precision,
  url text, fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.sma_fiscalizaciones (
  proceso_fiscalizacion_id integer primary key,
  expediente text not null, anio integer, mes integer, organismo text,
  id_unidad integer, nombre_unidad text, categoria text, subcategoria text,
  titular_nombre text, titular_rut text, titular_norm text,
  comuna text, cut text, lat double precision, lon double precision,
  url text, fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.sma_medidas (
  expediente text primary key,
  id_unidad integer, nombre_unidad text, categoria text,
  titular_nombre text, titular_rut text, titular_norm text,
  estado text, fecha_inicio date,
  comuna text, cut text, lat double precision, lon double precision,
  url text, fuente_url text not null, cargado_en timestamptz not null default now()
);

create table if not exists public.sma_programas_cumplimiento (
  pdc_id integer primary key,
  proceso_sancion_id integer,
  expediente text not null, tipo text, estado text,
  fecha_resolucion date, fecha_termino date, monto_clp double precision,
  id_unidad integer, nombre_unidad text,
  titular_nombre text, titular_rut text, titular_norm text,
  comuna text, cut text, lat double precision, lon double precision,
  url text, fuente_url text not null, cargado_en timestamptz not null default now()
);

create index if not exists sma_uf_geom_idx on public.sma_unidades_fiscalizables using gist (geom);
create index if not exists sma_uf_titular_rut_idx on public.sma_unidades_fiscalizables (titular_rut);
create index if not exists sma_uf_titular_norm_idx on public.sma_unidades_fiscalizables (titular_norm);
create index if not exists sma_uf_cut_idx on public.sma_unidades_fiscalizables (cut);
create index if not exists sma_sanciones_unidad_idx on public.sma_sanciones (id_unidad);
create index if not exists sma_sanciones_rut_idx on public.sma_sanciones (titular_rut);
create index if not exists sma_fisc_unidad_idx on public.sma_fiscalizaciones (id_unidad);
create index if not exists sma_fisc_rut_idx on public.sma_fiscalizaciones (titular_rut);
create index if not exists sma_medidas_unidad_idx on public.sma_medidas (id_unidad);
create index if not exists sma_pdc_unidad_idx on public.sma_programas_cumplimiento (id_unidad);

comment on table public.sma_unidades_fiscalizables is 'Unidades fiscalizables de la SMA en la RM, con titular, RUT (ficha SNIFA) y dirección. Fuente: SMA IDE UF_total + SNIFA https://snifa.sma.gob.cl';
comment on table public.sma_sanciones is 'Procedimientos sancionatorios de la SMA en la RM con resultado y multa total en UTA. Fuente: SNIFA datos abiertos Sancionatorios.csv y IDE Registro_sanciones';
comment on table public.sma_fiscalizaciones is 'Fiscalizaciones ambientales publicadas en SNIFA en la RM, por unidad fiscalizable. Fuente: SNIFA datos abiertos Fiscalizaciones.csv';
comment on table public.sma_medidas is 'Medidas provisionales de la SMA en la RM. Fuente: IDE de la SMA, servicio Medidas_provisionales';
comment on table public.sma_programas_cumplimiento is 'Programas de cumplimiento (PdC) de la SMA en la RM con monto en CLP. Fuente: IDE de la SMA, servicio PDCxmonto';

do $$
declare t text;
begin
  foreach t in array array['sma_unidades_fiscalizables','sma_sanciones','sma_fiscalizaciones','sma_medidas','sma_programas_cumplimiento'] loop
    execute format('grant select on public.%I to public', t);
  end loop;
end $$;
