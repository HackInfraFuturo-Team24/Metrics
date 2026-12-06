-- Encuesta de uso y percepción de los espacios públicos en áreas metropolitanas 2025-2026 (MINVU, CECT; terreno DESUC-PUC).
-- 4.543 encuestas telefónicas (dic-2025 a ene-2026): 2.301 Gran Santiago, 1.127 Gran Valparaíso, 1.115 Gran Concepción.
-- Fuente: https://catalogo.minvu.cl/cgi-bin/koha/opac-detail.pl?biblionumber=25875 (base .sav)
-- Aplicada en el PostgreSQL LOCAL de Joaquín (metrics_mejorada, vía Tailscale) el 2026-12-06. NO aplicada en Supabase (lleno: 488/500 MB).
-- Datos: node scripts/cargar_minvu_espacio_publico.mjs --local

create table if not exists public.minvu_espacio_publico_variables (
  variable text primary key, pregunta text, etiquetas jsonb, fuente_url text not null
);

create table if not exists public.minvu_espacio_publico_respuestas (
  id_persona text primary key,              -- FOLIOUC
  ciudad text not null,                     -- Gran Santiago / Gran Valparaíso / Gran Concepción
  fecha_encuesta date, sexo text, edad integer, tramo_edad text, gse text, segmento text,
  ponderador double precision,              -- POND (raking)
  respuestas jsonb not null,                -- todas las preguntas en código (ver _variables)
  fuente_url text not null, cargado_en timestamptz not null default now()
);

create or replace view public.minvu_espacio_publico_texto with (security_invoker = on) as
select p.id_persona, p.ciudad, p.fecha_encuesta, p.sexo, p.edad, p.tramo_edad, p.gse, p.segmento, p.ponderador,
       (select jsonb_object_agg(r.key, coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
          from jsonb_each(p.respuestas) r
          left join public.minvu_espacio_publico_variables v on v.variable = r.key) as respuestas_texto
from public.minvu_espacio_publico_respuestas p;

comment on table public.minvu_espacio_publico_respuestas is 'MINVU CECT: Encuesta de uso y percepción de los espacios públicos en áreas metropolitanas 2025-2026 (telefónica, DESUC-PUC). Usar ponderador. https://catalogo.minvu.cl/cgi-bin/koha/opac-detail.pl?biblionumber=25875';
comment on table public.minvu_espacio_publico_variables is 'Diccionario (pregunta y etiquetas de valores) de minvu_espacio_publico_respuestas.';
comment on view public.minvu_espacio_publico_texto is 'minvu_espacio_publico_respuestas con las respuestas en texto.';

-- RLS solo donde existen los roles de Supabase (en el Postgres local no existen y el rol equipo lee por GRANT).
do $$
declare t text;
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    foreach t in array array['minvu_espacio_publico_variables','minvu_espacio_publico_respuestas'] loop
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "lectura publica" on public.%I', t);
      execute format('create policy "lectura publica" on public.%I for select to anon, authenticated using (true)', t);
    end loop;
  end if;
  if exists (select 1 from pg_roles where rolname = 'equipo') then
    grant select on public.minvu_espacio_publico_variables, public.minvu_espacio_publico_respuestas,
                    public.minvu_espacio_publico_texto to equipo;
  end if;
end $$;

-- Ejemplo: ¿cómo evalúan los santiaguinos un mall en su barrio? (P9_3), ponderado
-- select respuestas_texto->>'P9_3' impacto_mall, round((100*sum(ponderador)/sum(sum(ponderador)) over ())::numeric,1) pct
-- from public.minvu_espacio_publico_texto where ciudad = 'Gran Santiago' group by 1 order by 2 desc;
