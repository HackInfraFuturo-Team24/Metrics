-- Santiago urban data snapshot from https://github.com/platanus-hack/platanus-hack-26-cl-team-14.
-- Ya aplicada en Supabase como migración "015_santiago_team14" (2026-12-06).
-- Imported by scripts/cargar_santiago.py; see the README for coverage and provenance.

create schema santiago;
revoke all on schema santiago from public, anon, authenticated;

create table santiago.fuentes (
  archivo text primary key,
  fuente_url text not null unique,
  documentacion_url text not null,
  tipo text not null,
  tratamiento text not null check (tratamiento in ('archivo', 'csv', 'geojson', 'json')),
  sha256 text not null check (length(sha256) = 64),
  bytes_originales integer not null check (bytes_originales > 0),
  compresion text not null check (compresion in ('original', 'gzip')),
  bytes_guardados integer not null check (bytes_guardados > 0),
  partes integer not null check (partes > 0),
  filas integer not null check (filas >= 0),
  check ((tratamiento = 'archivo') = (filas = 0))
);

create table santiago.archivos (
  archivo text not null references santiago.fuentes(archivo),
  parte integer not null check (parte > 0),
  contenido bytea not null,
  primary key (archivo, parte)
);

create table santiago.registros (
  archivo text not null references santiago.fuentes(archivo),
  fila integer not null check (fila > 0),
  fuente_url text not null,
  atributos jsonb not null,
  geom extensions.geometry(Geometry, 4326),
  primary key (archivo, fila)
);

create index registros_geom_idx on santiago.registros using gist (geom) where geom is not null;

revoke all on all tables in schema santiago from public, anon, authenticated;
alter table santiago.fuentes enable row level security;
alter table santiago.archivos enable row level security;
alter table santiago.registros enable row level security;
-- The schema and table grants remain private, as with croma.
create policy "lectura publica" on santiago.fuentes for select to anon, authenticated using (true);
create policy "lectura publica" on santiago.archivos for select to anon, authenticated using (true);
create policy "lectura publica" on santiago.registros for select to anon, authenticated using (true);

comment on table santiago.fuentes is 'Provenance and inventory of the pinned Team 14 urban data snapshot (platanus-hack/platanus-hack-26-cl-team-14).';
comment on table santiago.archivos is 'Losslessly archived Team 14 source files; concatenate contenido by parte and gzip-decompress only when fuentes.compresion = gzip.';
comment on table santiago.registros is 'Queryable urban layers from the Team 14 Santiago data pack. See fuentes for source, documentation and evidence type; not legal zoning or ground truth.';
