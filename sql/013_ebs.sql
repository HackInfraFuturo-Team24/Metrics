-- Encuesta de Bienestar Social 2023: adultos de la RM (respuestas en código) + diccionario + vista con texto.
-- Ya aplicada en Supabase como migración "012_ebs" (archivo 013) (2026-12-06). Datos: node scripts/cargar_ebs.mjs

create table if not exists public.ebs_variables (
  anio integer not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (anio, variable)
);

create table if not exists public.ebs_personas (
  anio integer not null, id_persona text not null, region text, area text, sexo text, tramo_edad text,
  nivel_educacional text, decil_autonomo integer, ponderador double precision,   -- fexp
  respuestas jsonb not null, fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (anio, id_persona)
);

create or replace view public.ebs_personas_texto with (security_invoker = on) as
select p.anio, p.id_persona, p.region, p.area, p.sexo, p.tramo_edad, p.nivel_educacional, p.decil_autonomo, p.ponderador,
       (select jsonb_object_agg(r.key, coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
          from jsonb_each(p.respuestas) r
          left join public.ebs_variables v on v.anio = p.anio and v.variable = r.key) as respuestas_texto
from public.ebs_personas p;

do $$
declare t text;
begin
  foreach t in array array['ebs_variables','ebs_personas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Ejemplo: uso y seguridad en plazas
-- select sexo, tramo_edad, respuestas_texto->>'g1' visita_plazas, respuestas_texto->>'h2_a' seguridad_plazas from public.ebs_personas_texto limit 10;
