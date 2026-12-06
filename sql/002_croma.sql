-- Private source data for the Santiago consultation pilot. Applied by scripts/cargar_croma.py.
create schema if not exists croma;
revoke all on schema croma from public, anon, authenticated;

create table if not exists croma.fuentes (
  id text primary key,
  organismo text not null,
  titulo text not null,
  url text not null,
  sha256 text not null
);

create table if not exists croma.evidencia (
  fuente_id text references croma.fuentes(id),
  clave text,
  territorio text not null,
  tema text not null,
  resumen text not null,
  pagina integer not null check (pagina > 0),
  primary key (fuente_id, clave)
);

create table if not exists croma.indicadores (
  fuente_id text references croma.fuentes(id),
  clave text,
  territorio text,
  anio integer,
  valor numeric not null,
  unidad text not null,
  pagina integer not null check (pagina > 0),
  primary key (fuente_id, clave, territorio, anio)
);

create table if not exists croma.pobreza_comunal (
  fuente_id text references croma.fuentes(id),
  codigo_comuna integer,
  comuna text not null,
  anio integer not null,
  poblacion integer not null,
  personas_estimadas numeric not null,
  proporcion numeric not null check (proporcion between 0 and 1),
  limite_inferior numeric not null,
  limite_superior numeric not null,
  en_muestra_casen boolean not null,
  metodo text not null,
  check (0 <= limite_inferior and limite_inferior <= proporcion and proporcion <= limite_superior and limite_superior <= 1),
  primary key (fuente_id, codigo_comuna)
);

create table if not exists croma.red_paradas (
  fuente_id text references croma.fuentes(id),
  stop_id text,
  nombre text not null,
  latitud double precision not null,
  longitud double precision not null,
  distancia_m double precision not null check (distancia_m between 0 and 500),
  location_type smallint not null,
  wheelchair_boarding smallint not null,
  primary key (fuente_id, stop_id)
);

create table if not exists croma.red_recorridos (
  fuente_id text references croma.fuentes(id),
  route_id text,
  codigo text,
  nombre text,
  route_type integer not null,
  primary key (fuente_id, route_id)
);

create table if not exists croma.red_servicios (
  fuente_id text references croma.fuentes(id),
  service_id text,
  calendario jsonb not null,
  excepciones jsonb not null,
  primary key (fuente_id, service_id)
);

create table if not exists croma.red_horarios (
  fuente_id text,
  stop_id text,
  trip_id text,
  stop_sequence integer,
  route_id text not null,
  service_id text not null,
  destino text,
  salida_gtfs text,
  frecuencias jsonb not null,
  primary key (fuente_id, stop_id, trip_id, stop_sequence),
  foreign key (fuente_id, stop_id) references croma.red_paradas(fuente_id, stop_id),
  foreign key (fuente_id, route_id) references croma.red_recorridos(fuente_id, route_id),
  foreign key (fuente_id, service_id) references croma.red_servicios(fuente_id, service_id)
);
create index if not exists red_horarios_recorrido_idx on croma.red_horarios(fuente_id, route_id);
create index if not exists red_horarios_servicio_idx on croma.red_horarios(fuente_id, service_id);
comment on table croma.red_horarios is 'GTFS: salida_gtfs es un offset de la plantilla cuando hay frecuencias; cuando no las hay, es la hora programada. Ambos pueden superar 24:00. No son llegadas en vivo.';

revoke all on all tables in schema croma from public, anon, authenticated;
alter table croma.fuentes enable row level security;
alter table croma.evidencia enable row level security;
alter table croma.indicadores enable row level security;
alter table croma.pobreza_comunal enable row level security;
alter table croma.red_paradas enable row level security;
alter table croma.red_recorridos enable row level security;
alter table croma.red_servicios enable row level security;
alter table croma.red_horarios enable row level security;
