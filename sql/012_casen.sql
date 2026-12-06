-- CASEN 2024: adultos 18+ de la RM (respuestas en código) + diccionario + vista con texto.
-- Ya aplicada en Supabase como migración "011_casen" (archivo 012 para no chocar con 011_respuestas_etiquetadas) (2026-12-06). Datos: node scripts/cargar_casen.mjs

create table if not exists public.casen_variables (
  anio integer not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (anio, variable)
);

create table if not exists public.casen_personas (
  anio integer not null, folio text not null, id_persona integer not null,
  comuna text, comuna_cod integer, area text, sexo text, edad integer, jefatura text,
  nivel_educacional text, actividad text,
  decil_autonomo integer,                       -- 1 = 10% más pobre
  pobreza text,
  ponderador double precision,                  -- expr
  ponderador_comunal double precision,          -- expc (referencial)
  respuestas jsonb not null,                    -- códigos
  fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (anio, folio, id_persona)
);
create index if not exists casen_personas_comuna_idx on public.casen_personas (comuna);

-- Traduce los códigos a texto al consultar (no ocupa espacio)
create or replace view public.casen_personas_texto with (security_invoker = on) as
select p.anio, p.folio, p.id_persona, p.comuna, p.sexo, p.edad, p.nivel_educacional, p.actividad, p.decil_autonomo, p.pobreza, p.ponderador,
       (select jsonb_object_agg(r.key, coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
          from jsonb_each(p.respuestas) r
          left join public.casen_variables v on v.anio = p.anio and v.variable = r.key) as respuestas_texto
from public.casen_personas p;

do $$
declare t text;
begin
  foreach t in array array['casen_variables','casen_personas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lectura publica" on public.%I', t);
    execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- Ejemplo: vecinos de Ñuñoa con su entorno en texto
-- select comuna, sexo, edad, decil_autonomo, respuestas_texto from public.casen_personas_texto where comuna = 'Ñuñoa' limit 5;
