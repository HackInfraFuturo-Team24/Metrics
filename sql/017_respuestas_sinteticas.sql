-- Respuestas sintéticas: un agente (SubQ Snap, https://api.subq.ai/v1/systemone) por cada persona real de una
-- encuesta responde la misma encuesta con su perfil, para medir cuánto acierta contra lo que esa persona respondió.
-- Ya aplicada en Supabase como migración "016_respuestas_sinteticas" (2026-12-06); el archivo pasó a 017 porque
-- sql/016_minvu_espacio_publico.sql tomó el 016 en el Postgres local de Joaquín.
-- Datos: node scripts/simular_encuesta.mjs --encuesta CEP --edicion 96 --perfil A

create table public.simulaciones (
  id bigint generated always as identity primary key,
  encuesta text not null,
  edicion text not null,
  modelo text not null,
  version_perfil text not null,
  campos_perfil text[] not null,
  descripcion text,
  personas integer not null default 0,
  llamadas integer not null default 0,
  fallas integer not null default 0,
  tokens_entrada bigint not null default 0,
  costo_usd numeric(10, 4),
  resumen jsonb,
  estado text not null default 'corriendo' check (estado in ('corriendo', 'terminada', 'fallida')),
  fuente_url text not null,
  cargado_por text,
  iniciada_en timestamptz not null default now(),
  terminada_en timestamptz
);

create table public.respuestas_sinteticas (
  simulacion_id bigint not null references public.simulaciones (id) on delete cascade,
  id_persona text not null,
  perfil text not null,
  eleccion jsonb not null,
  probabilidades jsonb not null,
  creado_en timestamptz not null default now(),
  primary key (simulacion_id, id_persona)
);

comment on table public.simulaciones is
  'Ejecuciones de agentes sintéticos (SubQ Snap) sobre una encuesta: modelo, versión del perfil, costo y resumen de aciertos contra las respuestas reales. Datos simulados.';
comment on table public.respuestas_sinteticas is
  'Respuestas simuladas, una fila por persona real: perfil usado, alternativa elegida (código) y probabilidades por pregunta. Se comparan con *_respuestas por id_persona. Datos simulados.';

alter table public.simulaciones enable row level security;
alter table public.respuestas_sinteticas enable row level security;
create policy "lectura publica" on public.simulaciones for select to anon, authenticated using (true);
create policy "lectura publica" on public.respuestas_sinteticas for select to anon, authenticated using (true);
