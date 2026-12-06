-- ENUSC 2025 trae comuna y factor de expansión comunal: se agregan a enusc_respuestas.
-- Ya aplicada en Supabase como migración "014_enusc_comuna" (2026-12-06). Datos: node scripts/cargar_enusc_2025.mjs

alter table public.enusc_respuestas add column if not exists comuna text;
alter table public.enusc_respuestas add column if not exists ponderador_comunal double precision;
comment on column public.enusc_respuestas.comuna is 'Comuna de residencia (desde ENUSC 2025; la base 2024 no la publica).';
comment on column public.enusc_respuestas.ponderador_comunal is 'Fact_Pers_Com: factor de expansión comunal (desde ENUSC 2025).';
create index if not exists enusc_respuestas_comuna_idx on public.enusc_respuestas (comuna);

-- La vista de 011_respuestas_etiquetadas usa r.*: se recrea para que incluya las columnas nuevas.
drop view if exists public.enusc_respuestas_etiquetadas;
create view public.enusc_respuestas_etiquetadas with (security_invoker = true) as
  select r.*, (select jsonb_object_agg(e.key, coalesce(v.etiquetas ->> (e.value #>> '{}'), e.value #>> '{}'))
               from jsonb_each(r.respuestas) e
               left join public.enusc_variables v on v.anio = r.anio and v.variable = e.key) as respuestas_texto
  from public.enusc_respuestas r;
grant select on public.enusc_respuestas_etiquetadas to anon, authenticated;
comment on view public.enusc_respuestas_etiquetadas is 'enusc_respuestas con respuestas_texto calculado desde enusc_variables.etiquetas.';
