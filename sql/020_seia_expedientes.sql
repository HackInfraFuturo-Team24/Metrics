-- Todos los expedientes del SEIA de la Región Metropolitana, con cualquier estado:
-- aprobados, rechazados, desistidos, no admitidos, en calificación, abandonados, caducados.
-- Fuente: e-SEIA, Servicio de Evaluación Ambiental (https://seia.sea.gob.cl/busqueda/buscarProyecto.php):
-- listado de resultados, descarga Excel por año de presentación, KMZ de puntos, ficha del expediente,
-- pestaña de participación ciudadana y directorio de titulares (RUT).
-- Aplicada en el PostgreSQL local (metrics_mejorada) el 2026-12-06; no en Supabase.
-- Datos: node scripts/cargar_seia_expedientes.mjs --local
-- No toca public.seia_proyectos (solo RCA aprobadas, desde la SMA).

create table if not exists public.seia_expedientes (
  id_expediente       bigint primary key,
  nombre              text not null,
  tipo                text,                         -- DIA | EIA
  estado              text,                         -- tal como lo publica el SEA
  fecha_ingreso       date,                         -- fecha de presentación (o de ingreso si no fue admitido)
  fecha_calificacion  date,
  region              text,
  comuna              text,                         -- primera comuna del listado
  comunas             text[],
  cut                 text,                         -- código de la comuna principal
  provincia           text,
  sector              text,                         -- sector productivo del SEA
  tipologia_codigo    text,                         -- letra del art. 3 del RSEIA, ej. 'h.1'
  tipologia           text,
  es_inmobiliario     boolean,
  inversion_musd      numeric,                      -- millones de dólares, declarada por el titular
  tipo_titular        text,                         -- 'empresa' | 'persona natural' (por heurística sobre el nombre)
  titular_nombre      text,                         -- null si es persona natural
  titular_rut         text,
  titular_norm        text,
  tuvo_pac            boolean,                      -- null si no se pudo consultar la pestaña PAC
  observaciones_pac   integer,                      -- documentos de observación ciudadana en la pestaña PAC
  url_ficha           text,
  direccion_texto     text,
  lat                 double precision,
  lon                 double precision,
  geom                extensions.geometry(Point, 4326),
  direccion_id        bigint,
  fuente_url          text not null,
  cargado_en          timestamptz not null default now()
);

create index if not exists seia_expedientes_geom_idx on public.seia_expedientes using gist (geom);
create index if not exists seia_expedientes_titular_norm_idx on public.seia_expedientes (titular_norm);
create index if not exists seia_expedientes_estado_idx on public.seia_expedientes (estado);
create index if not exists seia_expedientes_cut_idx on public.seia_expedientes (cut);

grant select on public.seia_expedientes to public;

comment on table public.seia_expedientes is
  'Expedientes del SEIA en la Región Metropolitana, todos los estados (e-SEIA, SEA: https://seia.sea.gob.cl/busqueda/buscarProyecto.php). Coordenadas: punto representativo del SEA. observaciones_pac cuenta documentos de observación ciudadana, no observaciones individuales. Titulares personas naturales sin nombre.';
