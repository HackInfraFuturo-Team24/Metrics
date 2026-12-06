-- REGISTRO DE CARGAS: qué fuente está en qué tabla y quién la cargó.
-- Regla del equipo: ANTES de subir datos, revisar esta tabla. DESPUÉS de subir, registrar la carga.
-- Ya aplicada en Supabase como migración "003_registro_cargas" (2026-12-05).

create table if not exists public.registro_cargas (
  tabla          text primary key,              -- tabla de Supabase donde quedaron los datos
  fuente         text not null,                 -- nombre legible de la fuente
  organismo      text,                          -- DGA, MINEDUC, MINSAL, SMA, DTPM, INE...
  fuente_url     text not null,                 -- URL exacta de donde se descargó
  cobertura      text,                          -- ej. "Región Metropolitana"
  filas          integer,
  cargado_por    text not null,                 -- persona del equipo
  script         text,                          -- script del repo que la carga (si existe)
  notas          text,
  primera_carga  timestamptz not null default now(),
  ultima_carga   timestamptz not null default now()
);
create index if not exists registro_cargas_fuente_url_idx on public.registro_cargas (fuente_url);

alter table public.registro_cargas enable row level security;
drop policy if exists "lectura publica" on public.registro_cargas;
create policy "lectura publica" on public.registro_cargas for select to anon, authenticated using (true);

-- 1) ANTES de cargar: ¿alguien ya subió esta fuente o esta tabla?
-- select * from public.registro_cargas
-- where tabla = 'mi_tabla' or fuente_url = 'https://...';

-- 2) DESPUÉS de cargar a mano (SQL Editor, CSV import, etc.): registrar la carga
-- insert into public.registro_cargas (tabla, fuente, organismo, fuente_url, cobertura, filas, cargado_por, notas)
-- values ('mi_tabla', 'Nombre de la fuente', 'INE', 'https://...', 'Región Metropolitana',
--         (select count(*) from public.mi_tabla), 'Tu nombre', null)
-- on conflict (tabla) do update set filas = excluded.filas, ultima_carga = now(), cargado_por = excluded.cargado_por;

-- Con los scripts de scripts/ esto es automático: revisarFuente() y registrarCarga() en scripts/lib/comun.mjs.
