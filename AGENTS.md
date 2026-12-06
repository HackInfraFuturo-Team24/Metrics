# AGENTS.md

Metrics (Team24, Hack Infra Futuro 2026): simulador de participación ciudadana para Santiago. Ver `README.md`.

Cada carpeta con código tiene su propio `AGENTS.md` con las reglas de ese scope. Léelo antes de tocar la carpeta.

| Scope | Qué hay |
|---|---|
| `web/` | App: React + TanStack Start (Vite), AI SDK y UI SDK, pnpm. Chat con UI generativa sobre los datos de Supabase. |
| `sql/` | Migraciones de Supabase, numeradas. |
| `scripts/` | Cargas de datos a Supabase. |
| `datos/` | Inventario de fuentes (`RESUMEN_DATOS.md`). Los datos crudos no se suben. |

## Reglas generales

- **Verifica antes de afirmar.** Revisa el código, la doc o la base. Para APIs de librerías usa Context7: AI SDK, TanStack y UI SDK cambian rápido, y los agentes tienden a escribir APIs viejas.
- **Secretos.** Hay un solo `.env`, en la raíz (copia de `.env.example`). No se commitea ni se imprime. El código lee `PG*` para Supabase y `ANTHROPIC_API_KEY` para el chat.
- **Base de datos.** La app solo lee, dentro de una transacción `read only`. Los cambios de esquema van como migración en `sql/`, nunca desde la app.
- **Datos reales vs simulados.** Todo número en pantalla dice de dónde viene. Lo simulado se etiqueta como simulado.
- **Commits.** Conventional Commits. Antes de subir, ponte al día con `origin/main`.

## Cuando un agente se equivoca

El objetivo es que el mismo error no se repita. Al corregir un error de un agente:

1. Si el error se ve en el código (una API vieja, un import prohibido, un patrón inseguro), agrega una regla de ast-grep en `web/rules/<id>.yml` y su test en `web/rule-tests/<id>-test.yml`. La regla debe tener `message` con el error y `note` con la forma correcta. Comprueba con `pnpm lint:rules` y `pnpm lint`.
2. Si no se puede expresar como regla de código, agrega una línea en «Errores conocidos» del `AGENTS.md` del scope: qué pasó y qué hacer en su lugar.
3. Antes de terminar una tarea en `web/`, corre `pnpm check`.

## Modelos

| Uso | Modelo | Por qué |
|---|---|---|
| Chat de `web/` (tools, streaming) | Claude Haiku 5.5, API normal | Necesita responder en vivo y llamar tools. |
| Respuestas de encuesta y validación de agentes | SubQ Snap | El más barato, 100 llamadas en paralelo, elige alternativa y da la probabilidad de cada una. |
| Reacciones en texto libre de la demo | Claude Haiku 5.5, Batch API | La mitad del precio en batch. |
| Agentes sin costo y comparación con SubQ | Velum (Inkling 2 Mini) | OpenAI-compatible. Medido el 6 dic 2026: 32 llamadas simultáneas, unas 360 por minuto, 50M tokens por minuto, contexto de 1M. Da probabilidades por alternativa con logprobs (`velumChoice`). |

## Errores conocidos

- Velum (Inkling 2 Mini) razona por defecto: con `max_tokens` chico devuelve `content: null`. Para elegir una alternativa usa `reasoning_effort: 'none'`, `structured_outputs.choice` y logprobs, como `velumChoice`. Con razonamiento y salida JSON larga, dale `max_tokens` de sobra o el JSON queda cortado. Pasadas ~360 llamadas por minuto responde 429.
- El pooler de sesión de Supabase (puerto 5432 de las `PG*`) acepta una sola conexión por usuario: un script que abre dos a la vez falla con `EMAXCONNSESSION`. Para concurrencia usa el pooler de transacciones (puerto 6543) con `prepare=false`, como `evals/velum/suites/app/cloudflare-workers.mjs`.
- `web/` lee Supabase por Hyperdrive (binding `HYPERDRIVE`): un Worker no confía en la CA de Supabase y falla con `TLS_HANDSHAKE_FAILED` si abre el socket directo. En local, `vite.config.ts` arma la conexión de Hyperdrive con las `PG*` del `.env`. Los scripts de carga usan la API (`SUPABASE_*`). No mezcles: la app no necesita las llaves de la API.
