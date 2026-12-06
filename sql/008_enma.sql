-- Encuesta Nacional de Medio Ambiente 2018 (MMA): libro de códigos y respuestas por persona (con comuna).
-- Ya aplicada en Supabase como migración "008_enma" (2026-12-06). Datos: node scripts/cargar_enma.mjs

create table if not exists public.enma_variables (
  anio integer not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (anio, variable)
);

create table if not exists public.enma_respuestas (
  anio integer not null, id_persona text not null, comuna_cod text, comuna text, region text,
  nse text, tramo_edad text, zona text, ponderador double precision,
  respuestas jsonb not null,                    -- códigos crudos
  respuestas_texto jsonb not null,              -- etiquetas + respuestas abiertas escritas por la persona
  fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (anio, id_persona)
);
create index if not exists enma_respuestas_comuna_idx on public.enma_respuestas (comuna_cod);

do $$
declare t text;
begin
  foreach t in array array['enma_variables','enma_respuestas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Ejemplo: qué dicen los vecinos de Ñuñoa sobre su principal problema ambiental (respuesta abierta)
-- select nse, tramo_edad, respuestas_texto->>'P2' from public.enma_respuestas where comuna = 'Ñuñoa';
