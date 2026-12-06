-- Encuesta ICSO-UDP «Clima Social» 2025-2026 (Universidad Diego Portales): 10 encuestas online, respuestas en código + diccionario + vista con texto.
-- Fuente: https://icsoh.udp.cl/nosotros/encuesta/ (bases .sav de cada capítulo)
-- Aplicada en el PostgreSQL LOCAL de Joaquín (metrics_mejorada, vía Tailscale) el 2026-12-06. NO aplicada en Supabase (lleno: 488/500 MB).
-- Datos: node scripts/cargar_udp_clima_social.mjs --local
-- OJO: muestra online NO probabilística (panel con cuotas por zona, sexo y edad, ponderada). Sirve para opiniones, no para estimar % exactos.

create table if not exists public.udp_variables (
  encuesta text not null, variable text not null, pregunta text, etiquetas jsonb,
  fuente_url text not null, primary key (encuesta, variable)
);

create table if not exists public.udp_respuestas (
  encuesta text not null,                   -- 'AAAA-MM' de publicación del capítulo
  id_persona text not null,
  capitulo text,                            -- tema del capítulo
  region text, region_cod integer, sexo text, edad integer, tramo_edad text, gse text,
  ponderador double precision,
  respuestas jsonb not null, fuente_url text not null, cargado_en timestamptz not null default now(),
  primary key (encuesta, id_persona)
);

create or replace view public.udp_respuestas_etiquetadas with (security_invoker = on) as
select p.encuesta, p.id_persona, p.capitulo, p.region, p.region_cod, p.sexo, p.edad, p.tramo_edad, p.gse, p.ponderador,
       (select jsonb_object_agg(r.key, coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
          from jsonb_each(p.respuestas) r
          left join public.udp_variables v on v.encuesta = p.encuesta and v.variable = r.key) as respuestas_texto
from public.udp_respuestas p;

comment on table public.udp_respuestas is 'ICSO-UDP Clima Social 2025-2026: 10 encuestas online (no probabilísticas, ponderadas), todo Chile. Filtrar por encuesta y region_cod = 13 para la RM. https://icsoh.udp.cl/nosotros/encuesta/';
comment on table public.udp_variables is 'Diccionario (pregunta y etiquetas) de udp_respuestas, por encuesta.';
comment on view public.udp_respuestas_etiquetadas is 'udp_respuestas con las respuestas en texto.';

do $$
declare t text;
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    foreach t in array array['udp_variables','udp_respuestas'] loop
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "lectura publica" on public.%I', t);
      execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
    end loop;
  end if;
  if exists (select 1 from pg_roles where rolname = 'equipo') then
    grant select on public.udp_variables, public.udp_respuestas, public.udp_respuestas_etiquetadas to equipo;
  end if;
end $$;
