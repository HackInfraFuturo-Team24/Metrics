-- Opinión ciudadana: Encuesta CEP (diccionario + respuestas) y casos reales de conflicto urbano.
-- Ya aplicada en Supabase como migración "006_opinion_ciudadana" (2026-12-05).
-- Datos: node scripts/cargar_cep_encuesta.mjs | node scripts/cargar_casos_conflicto.mjs

create table if not exists public.cep_variables (
  encuesta integer not null, variable text not null, pregunta text,
  etiquetas jsonb,                              -- {"1": "Muy de acuerdo", ...}
  fuente_url text not null, primary key (encuesta, variable)
);

create table if not exists public.cep_respuestas (
  encuesta integer not null, id_persona text not null, anio integer, mes integer,
  region text, region_cod integer, zona text, gse text, edad integer, sexo text, ponderador double precision,
  respuestas jsonb not null,                    -- códigos crudos
  respuestas_texto jsonb not null,              -- etiquetas legibles (listas para un prompt)
  fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (encuesta, id_persona)
);
create index if not exists cep_respuestas_region_idx on public.cep_respuestas (region_cod);

create table if not exists public.casos_conflicto_urbano (
  id text primary key, caso text not null, comuna text, anio integer, tipo_proyecto text, que_afecta text,
  promotor text, mecanismo text, votantes integer, padron integer, pct_rechazo numeric, pct_apoyo numeric,
  argumentos_contra text[], argumentos_favor text[], resultado text, fuentes text[] not null, notas text,
  lat double precision, lon double precision,
  geom extensions.geometry(Point, 4326) generated always as (
    case when lat is null or lon is null then null
    else extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326) end) stored,
  cargado_en timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['cep_variables','cep_respuestas','casos_conflicto_urbano'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Ejemplo: perfil de un agente de la RM con sus respuestas en texto
-- select gse, edad, sexo, respuestas_texto from public.cep_respuestas where region_cod = 13 limit 1;
