# sql/

Migraciones de Supabase. Lee primero el `AGENTS.md` de la raíz.

- Un archivo por migración: `NNN_nombre.sql`, con el número siguiente al último aplicado en Supabase, aunque el archivo no esté en esta rama.
- Encabezado: qué carga, la fuente (URL), la línea «Ya aplicada en Supabase como migración "NNN_nombre" (fecha)» y el script que llena los datos.
- Toda tabla nueva: `enable row level security` y la policy `"lectura publica"` para `anon, authenticated`. La escritura queda solo con la llave secreta.
- Las vistas usan `with (security_invoker = true)` para respetar el RLS de sus tablas.
- PostGIS vive en el esquema `extensions`: escribe `extensions.st_contains`, `extensions.geometry`, etc.
- Las funciones fijan `set search_path = ''`.
- Escribe un `comment on table` o `comment on view` con la fuente: la app lo muestra en el catálogo.

## Errores conocidos

- `*_respuestas.respuestas_texto` ya no existe (migración 011). Para etiquetas, usa las vistas `*_respuestas_etiquetadas`, o cruza `respuestas` con `*_variables.etiquetas`.
