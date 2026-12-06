-- respuestas_texto duplicaba respuestas con la etiqueta escrita (~26 MB, la mitad de las tablas de respuestas).
-- Se reemplaza por vistas que la calculan desde *_variables.etiquetas. Antes de aplicarla se verificó que la
-- reconstrucción coincide en las 16.862 filas (CEP 1.466, ENMA 7.601, ENUSC 5.431, INJUV 2.364).
-- Ya aplicada en Supabase como migración "011_respuestas_etiquetadas" (2026-12-06).
-- Después: vacuum full de las cuatro tablas (fuera de una transacción) para devolver el espacio.
-- Los scripts de carga deben dejar de enviar respuestas_texto.

alter table public.cep_respuestas   drop column if exists respuestas_texto;
alter table public.enma_respuestas  drop column if exists respuestas_texto;
alter table public.enusc_respuestas drop column if exists respuestas_texto;
alter table public.injuv_respuestas drop column if exists respuestas_texto;

-- Valor sin etiqueta (respuesta abierta o numérica) queda como texto, igual que antes.
create or replace view public.cep_respuestas_etiquetadas with (security_invoker = true) as
  select r.*, (select jsonb_object_agg(e.key, coalesce(v.etiquetas ->> (e.value #>> '{}'), e.value #>> '{}'))
               from jsonb_each(r.respuestas) e
               left join public.cep_variables v on v.encuesta = r.encuesta and v.variable = e.key) as respuestas_texto
  from public.cep_respuestas r;

create or replace view public.enma_respuestas_etiquetadas with (security_invoker = true) as
  select r.*, (select jsonb_object_agg(e.key, coalesce(v.etiquetas ->> (e.value #>> '{}'), e.value #>> '{}'))
               from jsonb_each(r.respuestas) e
               left join public.enma_variables v on v.anio = r.anio and v.variable = e.key) as respuestas_texto
  from public.enma_respuestas r;

create or replace view public.enusc_respuestas_etiquetadas with (security_invoker = true) as
  select r.*, (select jsonb_object_agg(e.key, coalesce(v.etiquetas ->> (e.value #>> '{}'), e.value #>> '{}'))
               from jsonb_each(r.respuestas) e
               left join public.enusc_variables v on v.anio = r.anio and v.variable = e.key) as respuestas_texto
  from public.enusc_respuestas r;

create or replace view public.injuv_respuestas_etiquetadas with (security_invoker = true) as
  select r.*, (select jsonb_object_agg(e.key, coalesce(v.etiquetas ->> (e.value #>> '{}'), e.value #>> '{}'))
               from jsonb_each(r.respuestas) e
               left join public.injuv_variables v on v.anio = r.anio and v.variable = e.key) as respuestas_texto
  from public.injuv_respuestas r;

grant select on public.cep_respuestas_etiquetadas, public.enma_respuestas_etiquetadas,
  public.enusc_respuestas_etiquetadas, public.injuv_respuestas_etiquetadas to anon, authenticated;

comment on view public.cep_respuestas_etiquetadas   is 'cep_respuestas con respuestas_texto calculado desde cep_variables.etiquetas.';
comment on view public.enma_respuestas_etiquetadas  is 'enma_respuestas con respuestas_texto calculado desde enma_variables.etiquetas.';
comment on view public.enusc_respuestas_etiquetadas is 'enusc_respuestas con respuestas_texto calculado desde enusc_variables.etiquetas.';
comment on view public.injuv_respuestas_etiquetadas is 'injuv_respuestas con respuestas_texto calculado desde injuv_variables.etiquetas.';
