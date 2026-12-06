# web/

Chat con UI generativa sobre los datos de Supabase. Lee primero el `AGENTS.md` de la raíz.

## Stack

- React 19 + TanStack Start (Vite, rutas por archivo en `src/routes/`). `src/routeTree.gen.ts` se genera solo: no lo edites.
- AI SDK 7 (`ai`, `@ai-sdk/react`, `@ai-sdk/anthropic`). El chat usa Claude Haiku 5.5 con streaming: `ANTHROPIC_API_KEY` y `CHAT_MODEL` en el `.env` de la raíz. SubQ Snap (respuestas de encuesta) y la Batch API de Haiku (reacciones en texto libre) son para los agentes sintéticos, no para este chat.
- UI SDK (`@ui-sdk/react`, componentes headless). Un import por componente, por ejemplo `@ui-sdk/react/button`. Sin Tailwind: los estilos están en `src/styles.css`, con los tokens `--ui-*`.
- postgres.js sobre Hyperdrive (`env.HYPERDRIVE` de `cloudflare:workers`). En local la conexión sale de las `PG*` del `.env` de la raíz, que `vite.config.ts` carga en `process.env`.
- Cloudflare Workers (`wrangler.jsonc`, `https://metrics.alex-pincheira06.workers.dev`). Los secrets del Worker están en `secrets.required`; en local se leen del `.env` de la raíz.
- Login con Better Auth y GitHub, sin base: la sesión va en una cookie cifrada. Solo entran miembros activos de la org `HackInfraFuturo-Team24`, revisado en cada login (`src/lib/auth.server.ts`). El middleware de `src/start.ts` protege todo menos `/login` y `/api/auth/*`. Con `pnpm dev` en `localhost` no pide login (`import.meta.env.DEV` es `false` en el build, así que el Worker siempre lo pide).
- pnpm. Formato con oxfmt, lint con oxlint, reglas propias con ast-grep.

## Comandos

```sh
pnpm dev          # http://localhost:3000
pnpm dev:local    # lo mismo, contra el Postgres de Joaquín (LOCAL_PG* del .env; contraseña en LOCAL_PGPASSFILE)
pnpm check        # formato, oxlint, ast-grep, tests de reglas y tipos
pnpm fmt          # formatea
pnpm run deploy   # build y deploy al Worker (pnpm deploy, sin run, es otro comando de pnpm)
pnpm secrets:push # sube las keys de los modelos del .env de la raíz al Worker
pnpm cf-typegen   # regenera worker-configuration.d.ts después de cambiar wrangler.jsonc
```

## Cómo se arma el chat

1. `src/lib/tools.server.ts` define las tools. Cada una consulta la base con `readOnly()`.
2. `src/routes/api/chat.ts` llama a `streamText` con esas tools y devuelve el stream de mensajes.
3. `src/components/message.tsx` dibuja cada parte `tool-<nombre>` con su vista de `src/components/tools/views.tsx`.
4. `src/lib/suggestions.ts` arma las sugerencias del inicio según las tablas que existan.
5. `src/lib/surveys.server.ts` registra cada encuesta: su diccionario `*_variables`, su tabla de respuestas (jsonb `respuestas` + `ponderador`), su columna de edición y si trae comuna. Una encuesta nueva con esa forma se suma agregándola al registro, y la búsqueda de preguntas, las distribuciones ponderadas y las sugerencias la toman solas.

Para agregar una tool: defínela en `tools.server.ts`, agrega su `case` en `message.tsx` y su vista en `views.tsx`. Si la tool sirve para datos nuevos, agrega una sugerencia en `suggestions.ts` que aparezca solo cuando la tabla exista.

## Reglas

- Los argumentos de las tools los elige el modelo. Los valores van como parámetros del template etiquetado `sql`, y los identificadores con `sql(nombre)`, validados contra `listTables()` o el registro de encuestas. Nunca `sql.unsafe` (regla `no-sql-unsafe`).
- Los componentes importan solo tipos del servidor (`import type`). Regla: `db-only-on-server`.
- API de AI SDK 7: `stopWhen: isStepCount(n)`, `inputSchema`, `createUIMessageStreamResponse` y `sendMessage` con `DefaultChatTransport`. Reglas: `ai-sdk-no-legacy-api` y `use-chat-no-legacy-input`.
- Sin `useEffect` salvo que sincronice con algo fuera de React y no haya otra forma. Si hace falta, va con `// useEffect: <por qué>` justo encima. Regla: `no-use-effect`.
- Diseño: blanco, grises neutros, botones negros, Inter. La referencia es dub.co, sin logo. El hover cambia un detalle, no mueve el contenedor.

## Errores conocidos

- `pnpm` bloquea los postinstall que no están en `onlyBuiltDependencies`. Si agregas una herramienta con binario, agrégala ahí y en `pnpm-workspace.yaml`.
- oxfmt también formatea Markdown, y una comilla invertida escapada dentro de código en línea rompe el formato del resto de la línea. En los `.md`, no escribas templates de JS dentro de código en línea: descríbelos con palabras.
- La búsqueda de preguntas compara palabras, no sentidos. La ENUSC pregunta «¿qué tan seguro/a se siente…?», no por «inseguridad». Las sugerencias usan las palabras que trae la encuesta.
- `anthropic.tools.webSearch_20260318` falla con Haiku 5.5 (`invalid_tool_input` en cada búsqueda). Usa `webSearch_20250305` y `webFetch_20250910` hasta probar la versión nueva con un script.
- Con `fetch_types: false`, postgres.js vuelve a codificar un `JSON.stringify(x)` que lleva `::jsonb`, y la base recibe un string. Pasa el valor con `sql.json(x)`.
- Con 64 llamadas simultáneas a Haiku, la API responde «Number of concurrent requests … exceeded your organization's limit» y los agentes quedan sin razonar. Toda llamada a Haiku de la simulación pasa por `limited()` de `src/lib/reasons.server.ts` (20 a la vez, con reintento).
- Un parámetro suelto dentro de `jsonb_build_object` (que acepta cualquier tipo) falla con «could not determine data type of parameter $N». Castéalo, por ejemplo con `::text`. Pasó al cruzar la encuesta MINVU, que no tiene edición.
- Un plugin de remark que envuelve texto en nodos nuevos no debe volver a recorrer esos nodos: el resaltado de cifras entró en recursión infinita. Lo cubre `tests/figures.test.mjs`; `pnpm check` corre `tests/`.
