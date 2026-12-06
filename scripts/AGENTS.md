# scripts/

Cargas de datos a Supabase. Lee primero el `AGENTS.md` de la raíz.

- Leen el `.env` de la raíz y nunca imprimen sus valores. Node: `process.loadEnvFile(new URL('../.env', import.meta.url))`. Shell o Python: parsea solo las claves `PG*`, como `connect-db.sh`.
- La tabla destino debe existir antes de la carga, creada por una migración de `sql/`. El encabezado del script dice cuál es.
- Cada fila guarda `fuente_url` con la URL exacta de donde salió.
- Falla con un error claro si la fuente no devuelve datos. No cargues una tabla vacía.
- Los datos crudos van en `data/raw/` (ignorado por git), no en el repo.
