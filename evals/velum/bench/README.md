# Benchmarks generales de Velum (Inkling 2 Mini)

Capacidades generales del modelo, aparte de las suites de dominio en `../suites/`. Cada benchmark exporta `meta` y `run(args)` y se corre con el runner común:

```sh
node evals/velum/run.mjs <benchmark> [--limit N] [--efforts none,low,medium,high]
```

El resumen queda en `evals/velum/results/<benchmark>/<fecha>.json` (se sube al repo). Las filas por ítem quedan en `evals/velum/runs/` y los datasets descargados en `bench/data/`; ninguna de las dos carpetas se sube.

| Benchmark | Dataset | Qué mide |
|---|---|---|
| `humaneval` | openai/human-eval, 164 problemas | pass@1 ejecutando los tests oficiales, por `reasoning_effort` (none, low, medium, high) |
| `mbpp` | MBPP sanitized, split de test (task_id 11–510, 257 problemas) | pass@1 con los asserts oficiales, por esfuerzo (none, medium) |
| `gsm8k` | GSM8K test, 1.319 problemas | Exactitud del número final, por esfuerzo (none, low, medium) |
| `mmmlu-es` | openai/MMMLU ES_LA (MMLU traducido al español) | Exactitud por materia y por esfuerzo, con 20 preguntas por materia |
| `ifeval-lite` | Set propio estilo IFEval, **no es el IFEval oficial**: 18 plantillas × 10 temas | Cumplimiento de restricciones verificables por código: largo, JSON, sin comas, viñetas, idioma, mayúsculas, frase final |
| `tool-calling` | Set propio: 48 casos con una llamada esperada determinista y 12 casos sin herramienta | Si el servidor acepta `tools`, si el modelo elige la función correcta, si los argumentos coinciden exactamente y si llama herramientas sin necesidad |
| `throughput-latency` | Texto del Quijote (Proyecto Gutenberg) como relleno | Tiempo al primer token, tokens/s, largo de contexto aceptado (1k a 1M tokens) y si encuentra un dato escondido a 10%, 50% y 90% de profundidad; `max_tokens` con razonamiento; determinismo con temperatura 0 y 1 |

## Advertencias

- El código que genera el modelo corre en un directorio temporal con `python3 -I` y 10 s de límite, pero sin un sandbox real: no corras estos benchmarks en una máquina con datos sensibles.
- HumanEval, MBPP y GSM8K son públicos desde hace años y pueden estar en los datos de entrenamiento. Un puntaje alto no prueba capacidad en problemas nuevos.
- Las latencias incluyen la cola del servidor y los reintentos por 429. La llave se compartió con otras suites corriendo a la vez, al límite de unas 360 llamadas por minuto. Para medir la latencia del modelo solo, corre `throughput-latency` sin nada más en paralelo.
- Para MMMLU se descargaron 13.842 de 14.042 filas: dos páginas de la API de Hugging Face fallaron.
