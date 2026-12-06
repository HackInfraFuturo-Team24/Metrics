-- Encuesta Nacional de Calidad de Vida y Salud (ENCAVI) 2023-2024, MINSAL: personas 15+ de la RM (respuestas en código) + diccionario + vista con texto.
-- Fuente: https://datos.gob.cl/dataset/encavi-2023-24 (base .sav, licencia CC0)
-- Aplicada en el PostgreSQL LOCAL de Joaquín (metrics_mejorada, vía Tailscale) el 2026-12-06. NO aplicada en Supabase (lleno: 488/500 MB).
-- Datos: node scripts/cargar_encavi.mjs --local

create table if not exists public.encavi_variables (
  anio integer not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (anio, variable)
);

create table if not exists public.encavi_personas (
  anio integer not null, id_persona text not null,          -- folio_encuesta
  comuna text, area text, sexo text, edad integer, tramo_edad text,
  nivel_educacional text, quintil_ingreso text, trabajo_12_meses text,
  ponderador double precision,                              -- w_personas_cal
  respuestas jsonb not null, fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (anio, id_persona)
);

create or replace view public.encavi_personas_texto with (security_invoker = on) as
select p.anio, p.id_persona, p.comuna, p.area, p.sexo, p.edad, p.tramo_edad, p.nivel_educacional,
       p.quintil_ingreso, p.trabajo_12_meses, p.ponderador,
       (select jsonb_object_agg(r.key, coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
          from jsonb_each(p.respuestas) r
          left join public.encavi_variables v on v.anio = p.anio and v.variable = r.key) as respuestas_texto
from public.encavi_personas p;

comment on table public.encavi_personas is 'MINSAL: Encuesta Nacional de Calidad de Vida y Salud (ENCAVI) 2023-2024, personas 15+ de la RM. Usar ponderador. https://datos.gob.cl/dataset/encavi-2023-24';
comment on table public.encavi_variables is 'Diccionario (pregunta y etiquetas de valores) de encavi_personas.';
comment on view public.encavi_personas_texto is 'encavi_personas con las respuestas en texto.';

-- RLS solo donde existen los roles de Supabase (en el Postgres local el rol equipo lee por GRANT).
do $$
declare t text;
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    foreach t in array array['encavi_variables','encavi_personas'] loop
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "lectura publica" on public.%I', t);
      execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
    end loop;
  end if;
  if exists (select 1 from pg_roles where rolname = 'equipo') then
    grant select on public.encavi_variables, public.encavi_personas, public.encavi_personas_texto to equipo;
  end if;
end $$;

-- Ejemplo: ¿cómo evalúan su barrio y les falta plazas o áreas verdes?, por comuna
-- select comuna, respuestas_texto->>'p8_10_1' falta_plazas, round((100*sum(ponderador)/sum(sum(ponderador)) over (partition by comuna))::numeric,1) pct
-- from public.encavi_personas_texto group by 1,2 order by 1,3 desc;
