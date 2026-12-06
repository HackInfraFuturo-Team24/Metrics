-- Consultas ciudadanas municipales (2022+) y Encuesta Nacional de Juventudes 2025 (INJUV).
-- Ya aplicadas en Supabase como migraciones "009_consultas_ciudadanas" y "010_injuv" (2026-12-06), después de 009_elsoc_variables
-- y antes de 011_respuestas_etiquetadas (que luego quita la columna respuestas_texto de injuv_respuestas).
-- Datos: node scripts/cargar_consultas_ciudadanas.mjs | node scripts/cargar_injuv.mjs

-- ===== Consultas ciudadanas =====

create table if not exists public.consultas_ciudadanas (
  id text primary key, comuna text not null, organismo text, pregunta text not null, alternativas text[],
  fecha_inicio date, fecha_termino date, mecanismo text, participantes integer, resultado text,
  fuente_url text not null, notas text, cargado_en timestamptz not null default now()
);

create table if not exists public.consultas_ciudadanas_resultados (
  consulta_id text not null references public.consultas_ciudadanas(id) on delete cascade,
  dimension text not null,                      -- respuesta | genero | rango_etario | nivel_educacional | sector
  categoria text not null, cantidad integer not null, porcentaje numeric, fuente_url text not null,
  primary key (consulta_id, dimension, categoria)
);

do $$
declare t text;
begin
  foreach t in array array['consultas_ciudadanas','consultas_ciudadanas_resultados'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- ===== INJUV =====

create table if not exists public.injuv_variables (
  anio integer not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (anio, variable)
);

create table if not exists public.injuv_respuestas (
  anio integer not null, id_persona text not null, comuna text, region_cod integer, area text,
  muestra text,                                 -- Jóvenes (15-29) | Adultos (30-59)
  sexo text, edad integer, tramo_edad text, ponderador double precision,
  respuestas jsonb not null, respuestas_texto jsonb not null,
  fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (anio, id_persona)
);
create index if not exists injuv_respuestas_comuna_idx on public.injuv_respuestas (comuna);

do $$
declare t text;
begin
  foreach t in array array['injuv_variables','injuv_respuestas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;
