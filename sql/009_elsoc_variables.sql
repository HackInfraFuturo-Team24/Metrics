-- Diccionario de ELSOC (COES) y vista que junta las preguntas de todas las encuestas cargadas,
-- para que los agentes sintéticos respondan las mismas preguntas que las personas reales.
-- Sigue el formato de cep_variables, enma_variables y enusc_variables (variable, pregunta, etiquetas).
-- Ya aplicada en Supabase como migración "009_elsoc_variables" (2026-12-06).
-- Datos: python3 scripts/cargar_elsoc_preguntas.py > /tmp/elsoc.sql y ejecutar ese SQL.

create table if not exists public.elsoc_variables (
  variable             text primary key,       -- código longitudinal, ej. c37_07
  pregunta             text,                   -- fraseo textual (en baterías, el enunciado común)
  item                 text,                   -- ítem dentro de una batería de preguntas
  etiquetas            jsonb,                  -- {"código": "etiqueta"}; null si opciones y códigos no cuadran en la fuente
  etiqueta             text,
  modulo               text,
  concepto_general     text,
  concepto_especifico  text,
  preambulo            text,
  tipo_pregunta        text,
  tipo_variable        text,                   -- Ordinal | Nominal | Numerica | Cadena
  opciones_texto       text,                   -- alternativas tal como vienen en la fuente, separadas por |
  codigos_texto        text,
  olas                 text[] not null default '{}',
  variable_creada      boolean,                -- derivada por el equipo de ELSOC, no preguntada
  longitudinal         boolean,
  publica              boolean,
  observaciones        text,
  fuente_url           text not null,
  cargado_en           timestamptz not null default now()
);

comment on table public.elsoc_variables is 'Diccionario de ELSOC 2016-2022 (COES): fraseo de cada pregunta, alternativas y olas. Licencia CC0; citar COES.';

alter table public.elsoc_variables enable row level security;
drop policy if exists "lectura publica" on public.elsoc_variables;
create policy "lectura publica" on public.elsoc_variables for select to anon, authenticated using (true);

-- security_invoker: la vista respeta el RLS de las tablas de origen.
create or replace view public.preguntas_encuestas with (security_invoker = true) as
  select 'ELSOC'::text as encuesta, array_to_string(olas, ', ') as edicion, variable,
         concat_ws(' — ', pregunta, item) as pregunta, etiquetas,
         null::text as tabla_respuestas, fuente_url
  from public.elsoc_variables
  union all
  select 'CEP', 'N°' || encuesta, variable, pregunta, etiquetas, 'cep_respuestas', fuente_url
  from public.cep_variables
  union all
  select 'ENMA', anio::text, variable, pregunta, etiquetas, 'enma_respuestas', fuente_url
  from public.enma_variables
  union all
  select 'ENUSC', anio::text, variable, pregunta, etiquetas, 'enusc_respuestas', fuente_url
  from public.enusc_variables;

comment on view public.preguntas_encuestas is 'Todas las preguntas de encuestas cargadas (ELSOC, CEP, ENMA, ENUSC) con sus alternativas y la tabla donde están las respuestas.';

grant select on public.preguntas_encuestas to anon, authenticated;

-- Preguntas de ELSOC hechas en la ola 2022:
-- select variable, pregunta, etiquetas from public.preguntas_encuestas
-- where encuesta = 'ELSOC' and edicion like '%2022%' and etiquetas is not null;
