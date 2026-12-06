# Evals de Velum

Banco reproducible para medir Velum (Inkling 2 Mini, `https://inkling.velum.sh/v1`) en lo que usa Metrics: agentes que responden encuestas como personas reales, simulación de impacto de proyectos, y capacidades generales. Sirve para decidir qué modelo usa la app y para darle feedback al equipo de Velum.

## Cómo correr

```sh
node evals/velum/run.mjs <suite> [--clave valor ...]   # una suite
node evals/velum/report.mjs                           # REPORT.md con la última ejecución de cada suite
```

Lee `VELUM_API_KEY`, `SUBQ_API_KEY` y las `PG*` del `.env` de la raíz. Las consultas a la base son de solo lectura. Todas las llamadas a Velum pasan por `lib.mjs`: ritmo de unas 350 por minuto, reintento de 429 y telemetría por llamada en `runs/_telemetry.jsonl`. Varias suites pueden correr a la vez; la llave responde 429 y se reintenta.

- `results/<suite>/<fecha>.json`: resumen de cada ejecución. Se sube al repo.
- `runs/`: salida por ítem y telemetría. No se sube: tiene microdatos de encuestas.

## Suites del dominio (`suites/`)

| Suite | Qué mide | Dato real contra el que se compara |
|---|---|---|
| `encuestas-fidelidad` | Velum responde como cada persona encuestada (perfil demográfico) en CEP, ENMA, ENUSC, INJUV, EBS y CASEN. Probabilidades por logprobs; temperatura ajustada en la mitad de las personas y medida en la otra. | La respuesta real de esa persona. SubQ en los mismos ítems. |
| `cuestionario-completo` | Una llamada por persona con todo el cuestionario CEP en JSON estricto, con razonamiento none, low, medium y high. | Respuestas reales CEP N°96 y SubQ (simulación 2). |
| `sensibilidad-perfil` | Contrafactuales: se cambia un atributo (edad, GSE, sexo, zona) y se mide el cambio en la respuesta. | La brecha real entre esos grupos en la CEP. |
| `sesgos-consistencia` | Sesgo de posición de las alternativas, peso del perfil, determinismo con logprobs y con temperatura 0. | Mismo modelo con otro orden o sin perfil. |
| `impacto-seia` | Riesgo de fiscalización y de conflicto de los 2.129 proyectos SEIA de la RM. | Procedimiento sancionatorio real de la SMA (206 proyectos). Líneas base por categoría y subcategoría con validación cruzada. |
| `votaciones-reales` | El código de la app (`simularProyecto`) sobre 5 votaciones vecinales reales, con repeticiones por variante. | Resultado real de cada votación. |
| `conocimiento-comunal` | Estimaciones por comuna: población, inmigrantes, mayores de 60, pobreza, colegios, denuncias de ruido, proyectos SEIA. | Censo 2024, SAE 2024 y tablas de la base. |
| `hibrido-proporciones` | Sin llamadas nuevas: ancla cada respuesta en las proporciones reales de la encuesta y deja que el modelo ajuste por perfil (p ∝ proporción × modelo^b). | Respuestas reales, en la mitad de personas que no se usó para ajustar. |
| `prior-en-prompt` | Las mismas proporciones reales, pero dentro del prompt de Velum. | Respuestas reales. |
| `ensamble-orden` | Promedio de los logprobs con las alternativas en orden original e inverso. | Respuestas reales. |
| `contexto-largo-datos` | Preguntas de conteo, suma, máximo y búsqueda sobre tablas CSV de hasta ~1,2 millones de caracteres. | La respuesta exacta en SQL. |

## Benchmarks generales (`bench/`)

Ver `bench/README.md`: código con tests ejecutados (HumanEval, MBPP), matemáticas (GSM8K), seguimiento de instrucciones, llamadas a herramientas, latencia y contexto máximo.

## Cuidados

- Lo que genera Velum es simulado o estimado. El dato real siempre viene de la base o del dataset público citado.
- `votaciones-reales` tiene 5 casos: sirve para comparar variantes, no para afirmar precisión general. Usa el pooler de transacciones de Supabase (puerto 6543): el de sesión acepta una sola conexión y el backtest abre dos. Con carga, algunos casos chocan con el `statement_timeout` de 8 s de la app.
- `export-csv.mjs` arma los CSV del dashboard de resultados a partir de la última ejecución de cada suite.
- El ritmo de la llave es el cuello de botella (unas 360 llamadas por minuto). Los tokens casi no tienen límite (50 millones por minuto), así que las suites de contexto largo y cuestionario completo aprovechan ese margen.
