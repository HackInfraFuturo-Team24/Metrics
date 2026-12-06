-- ENUSC (INE): diccionario y respuestas de percepción de inseguridad (informantes Kish, RM).
-- Ya aplicada en Supabase como migración "007_enusc" (2026-12-06). Datos: node scripts/cargar_enusc.mjs

create table if not exists public.enusc_variables (
  anio integer not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (anio, variable)
);

create table if not exists public.enusc_respuestas (
  anio integer not null, id_persona text not null, id_hogar text, region_cod integer,
  tramo_edad text, sexo text, nivel_educativo text, nse text,
  ponderador double precision,                  -- Fact_Pers_Reg
  respuestas jsonb not null, respuestas_texto jsonb not null,
  fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (anio, id_persona)
);

do $$
declare t text;
begin
  foreach t in array array['enusc_variables','enusc_respuestas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Ejemplo: % ponderado que se siente inseguro/a en plazas o parques de su barrio (RM)
-- select round(100 * sum(ponderador::numeric) filter (where (respuestas->>'P_INSEG_LUGARES_12')::int in (1,2))
--   / sum(ponderador::numeric) filter (where (respuestas->>'P_INSEG_LUGARES_12')::int in (1,2,3,4)), 1)
-- from public.enusc_respuestas where anio = 2024;
