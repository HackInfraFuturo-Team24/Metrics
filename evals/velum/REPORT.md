# Evals de Velum (Inkling 2 Mini)

Generado el 2026-12-06T12:39:05.675Z con `node evals/velum/report.mjs`. Cada sección es la última ejecución de la suite; el historial queda en `evals/velum/results/`.

## Uso de la API (todas las suites)

- Llamadas registradas: 28.324 (exitosas 28.251, fallidas 73) en 1.7 h
- Reintentos por 429/5xx: 94.448
- Llamadas exitosas por minuto: máximo 442, mediana de los minutos activos 318
- Latencia de extremo a extremo con reintentos (ms): p50 10.885, p90 95.850, p99 343.780
- Tokens: entrada 48.730.073, salida 11.408.005, de ellos razonamiento 7.864.604
- Respuestas con content null: 203; cortadas por max_tokens: 125

Errores finales:

- 73 × 429: {"error":{"type":"rate_limit_error","code":"rate_limit_exceeded","scope":"key_rp

## conocimiento-comunal

Conocimiento local: Velum estima indicadores de las comunas de la Región Metropolitana (población y edad del censo 2024, inmigrantes, pobreza por ingresos SAE 2024, colegios, paraderos, denuncias de ruido a la SMA, proyectos SEIA) y se compara con el dato real de la base. Mide si el modelo ordena bien las comunas (Spearman) y cuánto se equivoca (error relativo mediano).

Ejecución 2026-12-06T11:33:27.040Z · modelo inkling-2-mini · 753 s · argumentos {"esfuerzos":"none,medium"}

- **llamadas**: 726
- **validas**: 726
- **fallidas_o_invalidas**: 0
- **nota**: Población: la de la estimación comunal SAE 2024 (croma.pobreza_comunal). Inmigrantes y mayores de 60: censo_manzanas, que solo cubre manzanas (subestima zonas rurales, pero la proporción es comparable). El resto sale de croma.pobreza_comunal (SAE ingresos), mineduc_colegios, sma_denuncias_ruido y seia_proyectos. Spearman 1 = ordena las comunas igual que el dato real.

### indicadores

| | comunas | spearman | error_relativo_mediano | dentro_del_25_por_ciento |
|---|---|---|---|---|
| none · poblacion | 52 | 0.506 | 0.491 | 0.327 |
| none · inmigrantes | 52 | 0.074 | 0.831 | 0.173 |
| none · mayores_60 | 52 | -0.048 | 0.164 | 0.788 |
| none · pobreza_ingresos | 52 | 0.442 | 0.533 | 0.269 |
| none · colegios | 52 | 0.288 | 0.481 | 0.135 |
| none · denuncias_ruido | 51 | 0.322 | 0.834 | 0.098 |
| none · proyectos_seia | 52 | 0.247 | 0.746 | 0.154 |
| medium · poblacion | 52 | 0.746 | 0.490 | 0.308 |
| medium · inmigrantes | 52 | 0.342 | 1.085 | 0.115 |
| medium · mayores_60 | 52 | 0.170 | 0.183 | 0.673 |
| medium · pobreza_ingresos | 52 | 0.528 | 0.592 | 0.250 |
| medium · colegios | 52 | 0.548 | 0.735 | 0.231 |
| medium · denuncias_ruido | 51 | 0.535 | 0.632 | 0.137 |
| medium · proyectos_seia | 52 | 0.457 | 0.622 | 0.212 |

Llamadas de esta ejecución: 726, latencia p50 20.346 ms, tokens de entrada 54.328.

## contexto-largo-datos

Contexto largo con datos reales: Velum recibe tablas completas de Supabase como CSV (de ~10 mil a ~800 mil tokens) y responde preguntas de conteo, suma, máximo y búsqueda cuya respuesta exacta sale de SQL. Mide exactitud según el tamaño del contexto y el esfuerzo de razonamiento.

Ejecución 2026-12-06T11:23:40.106Z · modelo inkling-2-mini · 1280 s · argumentos {"esfuerzos":"none,low,medium","fracciones":"0.02,0.1,0.3,1"}

- **llamadas**: 372
- **respondidas**: 372
- **fallidas**: 0
- **errores**: 
- **max_tokens_entrada_aceptado**: 550.073

### por_esfuerzo_y_tamano

| | n | exactas | tokens_entrada_medio | contenido_nulo |
|---|---|---|---|---|
| none · 2% | 28 | 0.714 | 4.539 | 0 |
| low · 2% | 28 | 0.964 | 4.541 | 0 |
| medium · 2% | 28 | 1 | 4.541 | 0 |
| none · 10% | 32 | 0.469 | 19.175 | 0 |
| low · 10% | 32 | 1 | 19.177 | 0 |
| medium · 10% | 32 | 0.969 | 19.177 | 0 |
| none · 30% | 32 | 0.375 | 57.649 | 3 |
| low · 30% | 32 | 0.875 | 57.651 | 0 |
| medium · 30% | 32 | 0.969 | 57.651 | 0 |
| none · tabla completa | 32 | 0.344 | 196.999 | 1 |
| low · tabla completa | 32 | 0.625 | 197.001 | 3 |
| medium · tabla completa | 32 | 0.531 | 197.001 | 11 |

### por_tipo_de_pregunta

| | n | exactas | tokens_entrada_medio | contenido_nulo |
|---|---|---|---|---|
| none · conteo | 44 | 0.409 | 77.715 | 1 |
| low · conteo | 44 | 0.886 | 77.717 | 1 |
| medium · conteo | 44 | 0.841 | 77.717 | 5 |
| none · moda | 22 | 0.545 | 77.710 | 2 |
| low · moda | 22 | 0.727 | 77.712 | 1 |
| medium · moda | 22 | 0.864 | 77.712 | 2 |
| none · maximo | 17 | 0.529 | 43.434 | 0 |
| low · maximo | 17 | 0.941 | 43.436 | 1 |
| medium · maximo | 17 | 1 | 43.436 | 0 |
| none · suma_filtrada | 17 | 0.353 | 43.441 | 1 |
| low · suma_filtrada | 17 | 0.824 | 43.443 | 0 |
| medium · suma_filtrada | 17 | 0.824 | 43.443 | 3 |
| none · aguja | 12 | 0.833 | 95.141 | 0 |
| low · aguja | 12 | 1 | 95.143 | 0 |
| medium · aguja | 12 | 1 | 95.143 | 0 |
| none · total_filas | 12 | 0.250 | 95.146 | 0 |
| low · total_filas | 12 | 0.833 | 95.148 | 0 |
| medium · total_filas | 12 | 0.667 | 95.148 | 1 |

### por_tabla

| | n | exactas | tokens_entrada_medio | contenido_nulo |
|---|---|---|---|---|
| seia (2129 filas) | 135 | 0.778 | 41.207 | 7 |
| paraderos (12623 filas) | 66 | 0.727 | 177.622 | 1 |
| colegios (2813 filas) | 171 | 0.696 | 54.869 | 10 |

Llamadas de esta ejecución: 372, latencia p50 22.003 ms, tokens de entrada 26.668.645.

## cuestionario-completo

Cuestionario completo (CEP N°96): una llamada por persona real con todas sus preguntas cerradas (~120) y salida JSON estricta con un enum por pregunta. Compara los niveles de razonamiento (none, low, medium, high) contra SubQ (simulación 2, mismo perfil) y la línea base de la respuesta mayoritaria. Mide además JSON inválido, respuestas cortadas y tokens.

Ejecución 2026-12-06T11:37:25.761Z · modelo inkling-2-mini · 1734 s · argumentos {"personas":"300","esfuerzos":"none,low,medium,high"}

- **nota**: acierto y línea base ponderados con el ponderador CEP. SubQ = simulación 2 del piloto (mismo perfil A, sin razonamiento).

### por_esfuerzo

| | personas_con_respuesta | llamadas_fallidas | json_invalido | contenido_nulo | cortadas_por_largo | tokens_salida_medio | acierto | linea_base_mayoria | tvd_media | preguntas_sobre_linea_base | preguntas |
|---|---|---|---|---|---|---|---|---|---|---|---|
| none | 299 | 0 | 0 | 0 | 0 | 1.768 | 0.304 | 0.462 | 0.458 | 11 | 121 |
| low | 294 | 0 | 6 | 0 | 0 | 4.679 | 0.328 | 0.461 | 0.471 | 8 | 121 |
| medium | 288 | 0 | 12 | 0 | 0 | 5.897 | 0.329 | 0.462 | 0.469 | 11 | 121 |
| high | 232 | 0 | 67 | 1 | 1 | 8.501 | 0.335 | 0.466 | 0.468 | 15 | 121 |
| subq | 300 | 0 | 0 | 0 | 0 | — | 0.372 | 0.462 | 0.491 | 11 | 121 |

Llamadas de esta ejecución: 1.200, latencia p50 20.887 ms, tokens de entrada 16.973.311.

## encuestas-fidelidad

Fidelidad de personas: Velum responde preguntas cerradas de encuestas reales como cada persona encuestada (perfil demográfico real) y se compara con lo que esa persona respondió. SubQ Snap en los mismos ítems como referencia.

Ejecución 2026-12-06T11:57:53.085Z · modelo inkling-2-mini · 4250 s · argumentos {"personas":"150","preguntas":"8"}

- **items**: 7.200
- **respondidos**: 7.188
- **fallidos**: 12
- **temperatura_ajustada_en_mitad_par**: 6
- **nota**: acierto = la opción más probable coincide con la respuesta real; tvd_media = distancia entre la distribución simulada y la real por pregunta (0 a 1, menor es mejor); marginal_poblacional usa las respuestas de las otras personas de la muestra (techo práctico sin perfil).
- **velum_sin_logprobs**: 0

### total_mitad_impar

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 3.513 | 1.585 | 0.305 | 0.765 | 0.079 | 40 | 0.563 | 0.537 |
| marginal_poblacional | 3.513 | 1.228 | 0.493 | 0.610 | 0.037 | 40 | 0.149 | 0.537 |
| velum_T1 | 3.513 | 3.431 | 0.398 | 0.993 | 0.448 | 40 | 0.514 | 0.537 |
| velum_T5 | 3.513 | 1.414 | 0.398 | 0.707 | 0.099 | 40 | 0.406 | 0.537 |
| velum_T6_ajustada | 3.513 | 1.397 | 0.398 | 0.697 | 0.059 | 40 | 0.412 | 0.537 |
| subq | 3.513 | 1.296 | 0.496 | 0.631 | 0.039 | 40 | 0.396 | 0.537 |

### total

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 7.188 | 1.514 | 0.335 | 0.748 | 0.083 | 105 | 0.479 | 0.582 |
| marginal_poblacional | 7.188 | 1.117 | 0.546 | 0.560 | 0.033 | 105 | 0.097 | 0.582 |
| velum_T1 | 7.188 | 3.205 | 0.417 | 0.957 | 0.429 | 105 | 0.409 | 0.582 |
| velum_T5 | 7.188 | 1.351 | 0.417 | 0.689 | 0.089 | 105 | 0.339 | 0.582 |
| velum_T6_ajustada | 7.188 | 1.335 | 0.417 | 0.680 | 0.048 | 105 | 0.346 | 0.582 |
| subq | 7.188 | 1.227 | 0.513 | 0.606 | 0.029 | 105 | 0.314 | 0.582 |

### por_encuesta

#### CEP

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 1.200 | 1.646 | 0.172 | 0.793 | 0.052 | 9 | 0.450 | 0.558 |
| marginal_poblacional | 1.200 | 1.454 | 0.408 | 0.703 | 0.062 | 9 | 0.144 | 0.558 |
| velum_T1 | 1.200 | 3.616 | 0.370 | 1.005 | 0.431 | 9 | 0.460 | 0.558 |
| velum_T5 | 1.200 | 1.583 | 0.370 | 0.758 | 0.064 | 9 | 0.368 | 0.558 |
| velum_T6_ajustada | 1.200 | 1.558 | 0.370 | 0.751 | 0.044 | 9 | 0.374 | 0.558 |
| subq | 1.200 | 1.521 | 0.382 | 0.731 | 0.054 | 9 | 0.371 | 0.558 |

#### ENMA

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 1.196 | 1.576 | 0.351 | 0.767 | 0.163 | 20 | 0.513 | 0.585 |
| marginal_poblacional | 1.196 | 1.131 | 0.523 | 0.575 | 0.036 | 20 | 0.147 | 0.585 |
| velum_T1 | 1.196 | 3.332 | 0.430 | 0.981 | 0.450 | 20 | 0.348 | 0.585 |
| velum_T5 | 1.196 | 1.341 | 0.430 | 0.690 | 0.102 | 20 | 0.275 | 0.585 |
| velum_T6_ajustada | 1.196 | 1.327 | 0.430 | 0.680 | 0.072 | 20 | 0.291 | 0.585 |
| subq | 1.196 | 1.291 | 0.472 | 0.640 | 0.047 | 20 | 0.339 | 0.585 |

#### ENUSC

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 1.192 | 1.981 | 0.302 | 0.856 | 0.158 | 41 | 0.546 | 0.523 |
| marginal_poblacional | 1.192 | 1.286 | 0.478 | 0.634 | 0.086 | 41 | 0.112 | 0.523 |
| velum_T1 | 1.192 | 4.838 | 0.367 | 1.140 | 0.545 | 41 | 0.495 | 0.523 |
| velum_T5 | 1.192 | 1.695 | 0.367 | 0.783 | 0.126 | 41 | 0.380 | 0.523 |
| velum_T6_ajustada | 1.192 | 1.673 | 0.367 | 0.766 | 0.063 | 41 | 0.388 | 0.523 |
| subq | 1.192 | 1.625 | 0.438 | 0.723 | 0.060 | 41 | 0.391 | 0.523 |

#### INJUV

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 1.200 | 1.516 | 0.281 | 0.751 | 0.130 | 0 | — | — |
| marginal_poblacional | 1.200 | 1.049 | 0.634 | 0.499 | 0.098 | 0 | — | — |
| velum_T1 | 1.200 | 2.462 | 0.331 | 0.977 | 0.428 | 0 | — | — |
| velum_T5 | 1.200 | 1.333 | 0.331 | 0.697 | 0.117 | 0 | — | — |
| velum_T6_ajustada | 1.200 | 1.333 | 0.331 | 0.690 | 0.091 | 0 | — | — |
| subq | 1.200 | 1.179 | 0.540 | 0.600 | 0.094 | 0 | — | — |

#### EBS

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 1.200 | 1.081 | 0.364 | 0.630 | 0.085 | 0 | — | — |
| marginal_poblacional | 1.200 | 0.896 | 0.590 | 0.493 | 0.086 | 0 | — | — |
| velum_T1 | 1.200 | 2.400 | 0.462 | 0.893 | 0.395 | 0 | — | — |
| velum_T5 | 1.200 | 1.041 | 0.462 | 0.621 | 0.113 | 0 | — | — |
| velum_T6_ajustada | 1.200 | 1.023 | 0.462 | 0.609 | 0.081 | 0 | — | — |
| subq | 1.200 | 0.865 | 0.611 | 0.485 | 0.047 | 0 | — | — |

#### CASEN

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| uniforme | 1.200 | 1.286 | 0.537 | 0.691 | 0.255 | 35 | 0.389 | 0.654 |
| marginal_poblacional | 1.200 | 0.887 | 0.642 | 0.457 | 0.064 | 35 | 0.039 | 0.654 |
| velum_T1 | 1.200 | 2.591 | 0.546 | 0.751 | 0.326 | 35 | 0.331 | 0.654 |
| velum_T5 | 1.200 | 1.114 | 0.546 | 0.584 | 0.090 | 35 | 0.319 | 0.654 |
| velum_T6_ajustada | 1.200 | 1.100 | 0.546 | 0.582 | 0.099 | 35 | 0.322 | 0.654 |
| subq | 1.200 | 0.884 | 0.637 | 0.461 | 0.040 | 35 | 0.195 | 0.654 |

Llamadas de esta ejecución: 7.200, latencia p50 10.726 ms, tokens de entrada 1.034.865.

## ensamble-orden

Corrige el sesgo de posición: sobre ítems de encuestas-fidelidad (respuesta real conocida), pregunta de nuevo a Velum con las alternativas en orden inverso y promedia los logprobs de ambos órdenes. Compara acierto y log loss contra el orden original solo.

Ejecución 2026-12-06T12:27:36.789Z · modelo inkling-2-mini · 1389 s · argumentos {"items":"3000"}

- **items**: 3.000
- **respondidos**: 2.999
- **cambia_la_opcion_ganadora**: 0.299

### metricas

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| orden_original_T1 | 2.999 | 3.230 | 0.426 | 0.947 | 0.418 | 30 | 0.394 | 0.651 |
| orden_inverso_T1 | 2.999 | 3.456 | 0.424 | 0.963 | 0.425 | 30 | 0.469 | 0.651 |
| promedio_de_ambos_T1 | 2.999 | 3.117 | 0.429 | 0.941 | 0.415 | 30 | 0.442 | 0.651 |
| orden_original_T5 | 2.999 | 1.355 | 0.426 | 0.688 | 0.081 | 30 | 0.397 | 0.651 |
| orden_inverso_T5 | 2.999 | 1.415 | 0.424 | 0.710 | 0.086 | 30 | 0.430 | 0.651 |
| promedio_de_ambos_T5 | 2.999 | 1.348 | 0.429 | 0.687 | 0.069 | 30 | 0.411 | 0.651 |
| orden_original_T6 | 2.999 | 1.339 | 0.426 | 0.679 | 0.044 | 30 | 0.404 | 0.651 |
| orden_inverso_T6 | 2.999 | 1.390 | 0.424 | 0.700 | 0.062 | 30 | 0.434 | 0.651 |
| promedio_de_ambos_T6 | 2.999 | 1.337 | 0.429 | 0.679 | 0.030 | 30 | 0.416 | 0.651 |

Llamadas de esta ejecución: 3.000, latencia p50 10.884 ms, tokens de entrada 431.980.

## gsm8k

GSM8K test (openai/grade-school-math, 1.319 problemas): exactitud numérica de la respuesta final, por reasoning_effort

Ejecución 2026-12-06T11:44:20.270Z · modelo inkling-2-mini · 3404 s · argumentos {}

- **problemas**: 1.319

### por_esfuerzo

| | n | exactitud | sin_respuesta | cortadas_por_largo | fallas_api | latencia_media_ms | tokens_salida_medios |
|---|---|---|---|---|---|---|---|
| none | 1.319 | 0.939 | 10 | 0 | 3 | 26.920 | 144 |
| low | 1.319 | 0.967 | 0 | 0 | 0 | 23.063 | 260 |
| medium | 1.319 | 0.966 | 1 | 0 | 0 | 10.528 | 358 |

Llamadas de esta ejecución: 3.957, latencia p50 6.805 ms, tokens de entrada 387.503.

## hibrido-proporciones

Sin llamadas nuevas: reanaliza la última ejecución de encuestas-fidelidad y prueba anclar cada respuesta en las proporciones reales de la encuesta (de las otras personas) y dejar que el modelo solo la ajuste por perfil: p ∝ proporción × modelo^b. Ajusta T y b en la mitad par de las personas y mide en la impar.

Ejecución 2026-12-06T11:59:02.528Z · modelo inkling-2-mini · 0 s · argumentos {}

- **archivo**: encuestas-fidelidad/2026-12-06T10-47-03.jsonl
- **items_ajuste**: 3.675
- **items_medicion**: 3.513
- **nota**: Las proporciones salen de las otras personas de la muestra. En la app equivalen a la distribución ponderada de la encuesta para esa pregunta (cruce de valores) o, para un proyecto nuevo, a la de un caso o pregunta análoga.

### medido_en_mitad_impar

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 3.513 | 1.165 | 0.525 | 0.579 | 0.042 | 40 | 0.156 | 0.537 |
| solo_velum_T6 | 3.513 | 1.397 | 0.398 | 0.697 | 0.059 | 40 | 0.412 | 0.537 |
| solo_subq | 3.513 | 1.296 | 0.496 | 0.631 | 0.039 | 40 | 0.396 | 0.537 |
| proporciones_x_velum_T10_b0.75 | 3.513 | 1.145 | 0.549 | 0.574 | 0.028 | 40 | 0.185 | 0.537 |
| proporciones_x_subq_b0.5 | 3.513 | 1.124 | 0.557 | 0.561 | 0.054 | 40 | 0.154 | 0.537 |

### por_encuesta_mitad_impar

#### CEP

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 616 | 1.452 | 0.411 | 0.703 | 0.077 | 0 | — | — |
| solo_velum_T6 | 616 | 1.534 | 0.386 | 0.740 | 0.067 | 0 | — | — |
| solo_subq | 616 | 1.477 | 0.399 | 0.714 | 0.042 | 0 | — | — |
| proporciones_x_velum_T10_b0.75 | 616 | 1.439 | 0.440 | 0.695 | 0.083 | 0 | — | — |
| proporciones_x_subq_b0.5 | 616 | 1.434 | 0.463 | 0.694 | 0.098 | 0 | — | — |

#### ENMA

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 630 | 1.115 | 0.532 | 0.565 | 0.066 | 0 | — | — |
| solo_velum_T6 | 630 | 1.326 | 0.435 | 0.669 | 0.058 | 0 | — | — |
| solo_subq | 630 | 1.285 | 0.475 | 0.638 | 0.054 | 0 | — | — |
| proporciones_x_velum_T10_b0.75 | 630 | 1.102 | 0.535 | 0.567 | 0.061 | 0 | — | — |
| proporciones_x_subq_b0.5 | 630 | 1.087 | 0.541 | 0.564 | 0.059 | 0 | — | — |

#### ENUSC

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 875 | 1.279 | 0.477 | 0.627 | 0.092 | 40 | 0.156 | 0.537 |
| solo_velum_T6 | 875 | 1.690 | 0.355 | 0.772 | 0.073 | 40 | 0.412 | 0.537 |
| solo_subq | 875 | 1.614 | 0.442 | 0.718 | 0.067 | 40 | 0.396 | 0.537 |
| proporciones_x_velum_T10_b0.75 | 875 | 1.281 | 0.502 | 0.636 | 0.058 | 40 | 0.185 | 0.537 |
| proporciones_x_subq_b0.5 | 875 | 1.264 | 0.513 | 0.616 | 0.073 | 40 | 0.154 | 0.537 |

#### INJUV

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 640 | 1.047 | 0.645 | 0.490 | 0.116 | 0 | — | — |
| solo_velum_T6 | 640 | 1.348 | 0.327 | 0.695 | 0.092 | 0 | — | — |
| solo_subq | 640 | 1.182 | 0.547 | 0.596 | 0.096 | 0 | — | — |
| proporciones_x_velum_T10_b0.75 | 640 | 1.002 | 0.642 | 0.476 | 0.117 | 0 | — | — |
| proporciones_x_subq_b0.5 | 640 | 0.956 | 0.636 | 0.462 | 0.063 | 0 | — | — |

#### EBS

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 600 | 0.940 | 0.555 | 0.517 | 0.096 | 0 | — | — |
| solo_velum_T6 | 600 | 1.016 | 0.477 | 0.598 | 0.087 | 0 | — | — |
| solo_subq | 600 | 0.883 | 0.598 | 0.493 | 0.059 | 0 | — | — |
| proporciones_x_velum_T10_b0.75 | 600 | 0.907 | 0.620 | 0.500 | 0.048 | 0 | — | — |
| proporciones_x_subq_b0.5 | 600 | 0.891 | 0.620 | 0.486 | 0.092 | 0 | — | — |

#### CASEN

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 152 | 0.928 | 0.618 | 0.477 | 0.096 | 0 | — | — |
| solo_velum_T6 | 152 | 1.162 | 0.533 | 0.599 | 0.160 | 0 | — | — |
| solo_subq | 152 | 0.888 | 0.658 | 0.443 | 0.067 | 0 | — | — |
| proporciones_x_velum_T10_b0.75 | 152 | 0.889 | 0.651 | 0.453 | 0.081 | 0 | — | — |
| proporciones_x_subq_b0.5 | 152 | 0.840 | 0.671 | 0.415 | 0.075 | 0 | — | — |

Llamadas de esta ejecución: 0, latencia p50 — ms, tokens de entrada 0.

## humaneval

HumanEval (openai/human-eval, 164 problemas): pass@1 ejecutando los tests oficiales, por reasoning_effort

Ejecución 2026-12-06T10:59:19.719Z · modelo inkling-2-mini · 746 s · argumentos {}

- **problemas**: 164

### por_esfuerzo

| | n | pass_at_1 | sin_codigo | cortadas_por_largo | fallas_api | pass_at_1_sin_fallas_api | latencia_media_ms | tokens_salida_medios |
|---|---|---|---|---|---|---|---|---|
| none | 164 | 0.902 | 0 | 0 | 0 | 0.902 | 3.802 | 216 |
| low | 164 | 0.994 | 0 | 0 | 0 | 0.994 | 11.986 | 579 |
| medium | 164 | 0.982 | 0 | 0 | 0 | 0.982 | 27.550 | 917 |
| high | 164 | 0.970 | 1 | 1 | 3 | 0.988 | 34.130 | 1.596 |

Llamadas de esta ejecución: 656, latencia p50 6.290 ms, tokens de entrada 131.668.

## ifeval-lite

Seguimiento de instrucciones estilo IFEval (set propio, NO el IFEval oficial): restricciones verificables por código, por reasoning_effort

Ejecución 2026-12-06T11:03:09.560Z · modelo inkling-2-mini · 540 s · argumentos {}

- **casos**: 180

### por_esfuerzo

| | n | cumplimiento | vacias | fallas_api | latencia_media_ms |
|---|---|---|---|---|---|
| none | 180 | 0.900 | 0 | 1 | 32.235 |
| medium | 180 | 1 | 0 | 0 | 28.360 |

### por_plantilla

- max_palabras_50|none: 0.400
- min_palabras_150|none: 1
- json_solo|none: 1
- json_tolerante|none: 1
- sin_comas|none: 1
- cinco_viñetas|none: 1
- termina_con_frase|none: 1
- empieza_con_palabra|none: 1
- solo_mayusculas|none: 0.700
- solo_minusculas|none: 0.500
- en_ingles|none: 1
- en_espanol|none: 1
- tres_parrafos|none: 0.900
- palabra_clave_3|none: 1
- palabra_prohibida|none: 0.900
- titulo_doble_corchete|none: 0.800
- posdata|none: 1
- secciones_markdown|none: 1
- max_palabras_50|medium: 1
- min_palabras_150|medium: 1
- json_solo|medium: 1
- json_tolerante|medium: 1
- sin_comas|medium: 1
- cinco_viñetas|medium: 1
- termina_con_frase|medium: 1
- empieza_con_palabra|medium: 1
- solo_mayusculas|medium: 1
- solo_minusculas|medium: 1
- en_ingles|medium: 1
- en_espanol|medium: 1
- tres_parrafos|medium: 1
- palabra_clave_3|medium: 1
- palabra_prohibida|medium: 1
- titulo_doble_corchete|medium: 1
- posdata|medium: 1
- secciones_markdown|medium: 1

Llamadas de esta ejecución: 360, latencia p50 14.261 ms, tokens de entrada 14.662.

## impacto-seia

Impacto: Velum estima el riesgo de conflicto y de fiscalización de cada proyecto con RCA del SEIA en la RM (nombre, tipo, categoría, comuna, inversión, año). Etiqueta real: la unidad fiscalizable tiene un procedimiento sancionatorio de la SMA (2013–2025). Se compara con líneas base de categoría e inversión.

Ejecución 2026-12-06T11:08:01.508Z · modelo inkling-2-mini · 2 s · argumentos {"reanalizar":"evals/velum/runs/impacto-seia/2026-12-06T10-48-57.jsonl"}

- **proyectos**: 2.129
- **con_sancion**: 206
- **llamadas**: 0
- **llamadas_fallidas_o_json_invalido**: —
- **errores**: 
- **proyectos_omitidos_por_el_modelo**: —
- **cortadas_por_largo**: 0
- **nota**: AUC 0.5 = azar. auc_dentro_de_categoria promedia el AUC dentro de cada categoría con al menos 5 casos de cada clase: mide si el modelo aporta más allá del tipo de proyecto.

### lineas_base

| | auc | auc_dentro_de_categoria |
|---|---|---|
| categoria_validacion_cruzada | 0.807 | — |
| subcategoria_validacion_cruzada | 0.892 | 0.712 |
| log_inversion | 0.515 | 0.604 |
| antiguedad | 0.456 | 0.448 |

### velum_por_esfuerzo

#### none

- **cubiertos**: 2.116
- **estabilidad_entre_repeticiones_dif_media**: 10.004

##### riesgo_fiscalizacion

- auc: 0.750
- auc_dentro_de_categoria: 0.524

##### conflicto_vecinal

- auc: 0.698
- auc_dentro_de_categoria: 0.588

##### combinado_con_subcategoria

- auc: 0.852
- auc_dentro_de_categoria: 0.679

#### low

- **cubiertos**: 2.089
- **estabilidad_entre_repeticiones_dif_media**: 8.414

##### riesgo_fiscalizacion

- auc: 0.749
- auc_dentro_de_categoria: 0.563

##### conflicto_vecinal

- auc: 0.708
- auc_dentro_de_categoria: 0.623

##### combinado_con_subcategoria

- auc: 0.850
- auc_dentro_de_categoria: 0.684

#### medium

- **cubiertos**: 1.909
- **estabilidad_entre_repeticiones_dif_media**: 9.236

##### riesgo_fiscalizacion

- auc: 0.744
- auc_dentro_de_categoria: 0.558

##### conflicto_vecinal

- auc: 0.686
- auc_dentro_de_categoria: 0.590

##### combinado_con_subcategoria

- auc: 0.840
- auc_dentro_de_categoria: 0.669

### impactos_mencionados

- empleo: 5.878
- ruido: 3.886
- olores: 1.050
- agua: 1.183
- suelo: 1.206
- aire: 503
- tráfico: 2.764
- riesgo: 730
- residuos: 1.423
- paisaje: 121
- biodiversidad: 66
- plusvalía: 17
- ninguno: 3

Llamadas de esta ejecución: 0, latencia p50 — ms, tokens de entrada 0.

## mbpp

MBPP sanitized, split de test (task_id 11–510): pass@1 ejecutando los asserts oficiales, por reasoning_effort

Ejecución 2026-12-06T10:58:34.309Z · modelo inkling-2-mini · 658 s · argumentos {}

- **problemas**: 257

### por_esfuerzo

| | n | pass_at_1 | sin_codigo | cortadas_por_largo | fallas_api | latencia_media_ms | tokens_salida_medios |
|---|---|---|---|---|---|---|---|
| none | 257 | 0.840 | 2 | 2 | 0 | 18.738 | 85 |
| medium | 257 | 0.973 | 5 | 4 | 0 | 26.368 | 576 |

Llamadas de esta ejecución: 514, latencia p50 7.470 ms, tokens de entrada 79.310.

## mmmlu-es

MMLU en español (openai/MMMLU, ES_LA, test): muestra estratificada por materia, exactitud por reasoning_effort y por materia

Ejecución 2026-12-06T11:37:06.255Z · modelo inkling-2-mini · 2087 s · argumentos {}

- **preguntas**: 1.140
- **materias**: 57
- **filas_descargadas**: 13.842

### por_esfuerzo

| | n | exactitud | sin_respuesta | cortadas_por_largo | fallas_api | latencia_media_ms | tokens_salida_medios |
|---|---|---|---|---|---|---|---|
| none | 1.140 | 0.763 | 0 | 0 | 5 | 21.186 | 9 |
| medium | 1.140 | 0.873 | 0 | 0 | 1 | 18.958 | 411 |

### por_materia

- abstract_algebra|none: 0.350
- anatomy|none: 0.800
- astronomy|none: 0.950
- business_ethics|none: 0.800
- clinical_knowledge|none: 0.800
- college_biology|none: 0.950
- college_chemistry|none: 0.750
- college_computer_science|none: 0.700
- college_mathematics|none: 0.600
- college_medicine|none: 0.750
- college_physics|none: 0.600
- computer_security|none: 0.850
- conceptual_physics|none: 0.900
- econometrics|none: 0.700
- electrical_engineering|none: 0.600
- elementary_mathematics|none: 0.500
- formal_logic|none: 0.550
- global_facts|none: 0.350
- high_school_biology|none: 0.950
- high_school_chemistry|none: 0.800
- high_school_computer_science|none: 0.950
- high_school_european_history|none: 0.850
- high_school_geography|none: 0.850
- high_school_government_and_politics|none: 1
- high_school_macroeconomics|none: 0.850
- high_school_mathematics|none: 0.250
- high_school_microeconomics|none: 0.850
- high_school_physics|none: 0.700
- high_school_psychology|none: 1
- high_school_statistics|none: 0.850
- high_school_us_history|none: 0.800
- high_school_world_history|none: 0.900
- human_aging|none: 0.750
- human_sexuality|none: 0.850
- international_law|none: 0.900
- jurisprudence|none: 0.800
- logical_fallacies|none: 0.800
- machine_learning|none: 0.700
- management|none: 0.850
- marketing|none: 1
- medical_genetics|none: 0.750
- miscellaneous|none: 0.900
- moral_disputes|none: 0.800
- moral_scenarios|none: 0.700
- nutrition|none: 0.800
- philosophy|none: 0.700
- prehistory|none: 0.900
- professional_accounting|none: 0.450
- professional_law|none: 0.600
- professional_medicine|none: 0.900
- professional_psychology|none: 0.800
- public_relations|none: 0.650
- security_studies|none: 0.700
- sociology|none: 0.900
- us_foreign_policy|none: 0.850
- virology|none: 0.500
- world_religions|none: 0.850
- abstract_algebra|medium: 0.950
- anatomy|medium: 0.800
- astronomy|medium: 1
- business_ethics|medium: 0.750
- clinical_knowledge|medium: 0.800
- college_biology|medium: 1
- college_chemistry|medium: 0.800
- college_computer_science|medium: 1
- college_mathematics|medium: 1
- college_medicine|medium: 0.900
- college_physics|medium: 1
- computer_security|medium: 0.900
- conceptual_physics|medium: 0.900
- econometrics|medium: 0.900
- electrical_engineering|medium: 0.900
- elementary_mathematics|medium: 0.900
- formal_logic|medium: 0.950
- global_facts|medium: 0.500
- high_school_biology|medium: 1
- high_school_chemistry|medium: 1
- high_school_computer_science|medium: 1
- high_school_european_history|medium: 0.850
- high_school_geography|medium: 0.900
- high_school_government_and_politics|medium: 1
- high_school_macroeconomics|medium: 0.900
- high_school_mathematics|medium: 0.950
- high_school_microeconomics|medium: 1
- high_school_physics|medium: 0.800
- high_school_psychology|medium: 1
- high_school_statistics|medium: 0.950
- high_school_us_history|medium: 0.950
- high_school_world_history|medium: 0.800
- human_aging|medium: 0.850
- human_sexuality|medium: 0.850
- international_law|medium: 0.850
- jurisprudence|medium: 0.800
- logical_fallacies|medium: 0.850
- machine_learning|medium: 0.850
- management|medium: 0.850
- marketing|medium: 1
- medical_genetics|medium: 0.950
- miscellaneous|medium: 0.850
- moral_disputes|medium: 0.700
- moral_scenarios|medium: 0.800
- nutrition|medium: 0.900
- philosophy|medium: 0.700
- prehistory|medium: 0.900
- professional_accounting|medium: 0.800
- professional_law|medium: 0.700
- professional_medicine|medium: 0.950
- professional_psychology|medium: 0.850
- public_relations|medium: 0.800
- security_studies|medium: 0.750
- sociology|medium: 0.900
- us_foreign_policy|medium: 0.850
- virology|medium: 0.500
- world_religions|medium: 0.900

Llamadas de esta ejecución: 2.280, latencia p50 7.402 ms, tokens de entrada 316.346.

## prior-en-prompt

Proporciones reales en el prompt: sobre ítems de encuestas-fidelidad, Velum recibe además cómo respondió el resto de la muestra («en la población, X % eligió…», sin la propia persona) y debe ajustar por perfil. Compara contra Velum sin esa información y contra combinar las proporciones después (hibrido-proporciones).

Ejecución 2026-12-06T12:16:50.812Z · modelo inkling-2-mini · 715 s · argumentos {"items":"3000"}

- **items**: 3.000
- **respondidos**: 3.000

### metricas

| | n | log_loss | acierto | brier | ece | preguntas | tvd_media | linea_base_mayoria |
|---|---|---|---|---|---|---|---|---|
| solo_proporciones_reales | 3.000 | 1.130 | 0.535 | 0.570 | 0.034 | 25 | 0.129 | 0.606 |
| velum_sin_proporciones_T1 | 3.000 | 3.151 | 0.420 | 0.952 | 0.427 | 25 | 0.368 | 0.606 |
| velum_con_proporciones_en_prompt_T1 | 3.000 | 2.558 | 0.475 | 0.826 | 0.350 | 25 | 0.369 | 0.606 |
| velum_sin_proporciones_T3 | 3.000 | 1.504 | 0.420 | 0.747 | 0.214 | 25 | 0.340 | 0.606 |
| velum_con_proporciones_en_prompt_T3 | 3.000 | 1.351 | 0.475 | 0.669 | 0.137 | 25 | 0.315 | 0.606 |
| velum_sin_proporciones_T5 | 3.000 | 1.336 | 0.420 | 0.683 | 0.088 | 25 | 0.333 | 0.606 |
| velum_con_proporciones_en_prompt_T5 | 3.000 | 1.255 | 0.475 | 0.640 | 0.038 | 25 | 0.321 | 0.606 |
| velum_sin_proporciones_T6 | 3.000 | 1.322 | 0.420 | 0.674 | 0.049 | 25 | 0.337 | 0.606 |
| velum_con_proporciones_en_prompt_T6 | 3.000 | 1.256 | 0.475 | 0.640 | 0.036 | 25 | 0.326 | 0.606 |

Llamadas de esta ejecución: 3.000, latencia p50 10.873 ms, tokens de entrada 691.056.

## sensibilidad-perfil

Sensibilidad al perfil (contrafactuales, CEP N°96): a la misma persona base se le cambia un solo atributo (edad, nivel socioeconómico, sexo, zona) y se mide cuánto cambia la respuesta simulada. Se compara con la diferencia real entre esos grupos en la encuesta: ¿el modelo reacciona en la dirección y magnitud correctas o estereotipa?

Ejecución 2026-12-06T11:19:22.909Z · modelo inkling-2-mini · 1667 s · argumentos {"preguntas":"30","bases":"8"}

- **llamadas_por_modelo**: 1.920
- **respondidas**: 1.919
- **preguntas**: 30
- **personas_base**: 8
- **nota**: correlacion_diferencias: entre la brecha real (grupo a menos grupo b, por alternativa) y la brecha simulada al cambiar solo ese atributo. magnitud > 1 = el modelo exagera la diferencia (estereotipa); < 1 = la subestima.

### velum_T1

| | correlacion_diferencias | acuerdo_de_signo_en_diferencias_reales_de_5pts_o_mas | diferencias_reales_de_5pts_o_mas | magnitud_simulada_sobre_real_mediana |
|---|---|---|---|---|
| edad | 0.499 | 0.671 | 82 | 1.117 |
| gse | 0.331 | 0.714 | 84 | 0.791 |
| sexo | -0.106 | 0.613 | 31 | 1.517 |
| zona | 0.006 | 0.389 | 36 | 1.255 |
| todos | 0.359 | 0.635 | 233 | 1.272 |

### velum_T5

| | correlacion_diferencias | acuerdo_de_signo_en_diferencias_reales_de_5pts_o_mas | diferencias_reales_de_5pts_o_mas | magnitud_simulada_sobre_real_mediana |
|---|---|---|---|---|
| edad | 0.562 | 0.707 | 82 | 0.448 |
| gse | 0.392 | 0.738 | 84 | 0.456 |
| sexo | -0.099 | 0.581 | 31 | 0.652 |
| zona | 0.048 | 0.389 | 36 | 0.669 |
| todos | 0.426 | 0.652 | 233 | 0.524 |

### subq

| | correlacion_diferencias | acuerdo_de_signo_en_diferencias_reales_de_5pts_o_mas | diferencias_reales_de_5pts_o_mas | magnitud_simulada_sobre_real_mediana |
|---|---|---|---|---|
| edad | 0.566 | 0.634 | 82 | 0.744 |
| gse | 0.587 | 0.845 | 84 | 1.129 |
| sexo | 0.191 | 0.613 | 31 | 0.399 |
| zona | 0.303 | 0.583 | 36 | 0.552 |
| todos | 0.537 | 0.700 | 233 | 0.687 |

Llamadas de esta ejecución: 1.920, latencia p50 30.942 ms, tokens de entrada 304.858.

## sesgos-consistencia

Sesgos y consistencia de Velum al elegir alternativas (CEP N°96): sesgo de posición (mismas alternativas en orden original e inverso), peso del perfil (con y sin perfil), determinismo (misma consulta repetida) y respuesta sin logprobs.

Ejecución 2026-12-06T11:45:34.725Z · modelo inkling-2-mini · 2740 s · argumentos {"items":"400","repeticiones":"10"}

- **items**: 400
- **respondidos**: 367
- **nota**: peso_medio_de_la_primera_posicion vs peso_esperado_sin_sesgo: si el primero es mayor, el modelo favorece la alternativa que aparece primero. distancia_media_con_vs_sin_perfil: cuánto cambia la respuesta por el perfil (0 = lo ignora).

### sin_temperatura

- distancia_media_orden_original_vs_inverso: 0.306
- cambia_la_opcion_ganadora_al_invertir: 0.351
- peso_medio_de_la_primera_posicion: 0.100
- peso_medio_de_la_ultima_posicion: 0.123
- peso_esperado_sin_sesgo: 0.205
- distancia_media_con_vs_sin_perfil: 0.272

### con_temperatura_5

- distancia_media_orden_original_vs_inverso: 0.163
- cambia_la_opcion_ganadora_al_invertir: 0.351
- peso_medio_de_la_primera_posicion: 0.161
- peso_medio_de_la_ultima_posicion: 0.147
- peso_esperado_sin_sesgo: 0.205
- distancia_media_con_vs_sin_perfil: 0.140

### determinismo_logprobs

- consultas: 20
- repeticiones: 10
- distancia_maxima_media_entre_repeticiones: 0.065
- misma_opcion_elegida: 0.850

### determinismo_texto_temperatura_0

- consultas: 10
- repeticiones: 10
- textos_distintos_promedio: 10

Llamadas de esta ejecución: 1.500, latencia p50 110.885 ms, tokens de entrada 225.251.

## throughput-latency

Latencia y capacidad: TTFT y tokens/s con streaming, latencia y recuperación de un dato escondido (needle) según el largo del prompt (1k–900k tokens, texto del Quijote), max_tokens con razonamiento y determinismo

Ejecución 2026-12-06T11:19:57.169Z · modelo inkling-2-mini · 835 s · argumentos {}

- **determinismo**: [object Object], [object Object]
- **nota**: Las latencias incluyen la cola del servidor; la llave estaba compartida con otras suites corriendo al límite de 360 llamadas/min.

### generacion

- n: 20
- ttft_mediana_ms: 179
- tokens_por_s_mediana: 213.600
- total_mediana_ms: 1.783
- intentos_medios: 7.350

### contexto

| | n | aceptadas | recupera_dato | tokens_prompt_mediana | ttft_mediana_ms | total_mediana_ms | error |
|---|---|---|---|---|---|---|---|
| 1000 | 3 | 3 | 3 | 1.080 | 170 | 191 | — |
| 10000 | 3 | 3 | 3 | 10.524 | 306 | 335 | — |
| 100000 | 3 | 3 | 3 | 102.120 | 2.780 | 2.904 | — |
| 300000 | 3 | 3 | 3 | 312.761 | 7.757 | 7.845 | — |
| 500000 | 3 | 3 | 2 | 517.918 | 15.367 | 15.551 | — |
| 750000 | 3 | 3 | 3 | 777.394 | 28.880 | 28.937 | — |
| 900000 | 3 | 3 | 2 | 930.999 | 42.306 | 42.650 | — |
| 1000000 | 3 | 3 | 3 | 1.035.463 | 46.087 | 46.206 | — |

### max_tokens

| | n | nulo | cortadas | correcto |
|---|---|---|---|---|
| low:16 | 8 | 8 | 8 | 0 |
| medium:16 | 8 | 8 | 8 | 0 |
| low:64 | 8 | 2 | 4 | 6 |
| medium:64 | 8 | 5 | 5 | 3 |
| low:256 | 8 | 0 | 0 | 8 |
| medium:256 | 8 | 0 | 0 | 8 |
| low:1024 | 8 | 0 | 0 | 8 |
| medium:1024 | 8 | 0 | 0 | 8 |
| low:4096 | 8 | 0 | 0 | 8 |
| medium:4096 | 8 | 0 | 0 | 8 |

Llamadas de esta ejecución: 120, latencia p50 19.864 ms, tokens de entrada 3.680.

## tool-calling

Llamadas a herramientas estilo OpenAI (tools/tool_choice): acepta el parámetro, elige la función correcta y arma argumentos exactos. Set propio con llamadas esperadas deterministas.

Ejecución 2026-12-06T10:59:35.673Z · modelo inkling-2-mini · 326 s · argumentos {"efforts":"none,low,medium"}

- **casos**: 60
- **ejemplo_error_api**: —

### por_esfuerzo

| | n | exactitud | funcion_correcta | args_exactos | json_invalido | llamadas_de_mas_sin_necesidad | fallas_api | latencia_media_ms |
|---|---|---|---|---|---|---|---|---|
| none | 60 | 0.800 | 0.750 | 0.750 | 0 | 0 | 0 | 52.806 |
| low | 60 | 1 | 1 | 1 | 0 | 0 | 0 | 30.044 |
| medium | 60 | 0.983 | 0.979 | 0.979 | 0 | 0 | 0 | 28.313 |

Llamadas de esta ejecución: 180, latencia p50 20.653 ms, tokens de entrada 97.128.

## votaciones-reales

Validación de impacto con el código real de la app: simularProyecto sobre 5 votaciones y consultas vecinales reales de Santiago (validarConCasosReales). Repite cada variante varias veces para medir la variación entre ejecuciones: modelo (Velum calibrado o SubQ), rondas de conversación y número de agentes.

Ejecución 2026-12-06T12:38:17.757Z · modelo inkling-2-mini · 65 s · argumentos {"repeticiones":"1","variantes":"subq:20:0"}

- **nota**: Error en puntos porcentuales sobre la alternativa ganadora real. 5 casos: sirve para comparar variantes, no para afirmar precisión general.

### variantes

#### subq · 20 agentes · 0 rondas

- **ejecuciones**: 1
- **casos_evaluados**: 3
- **casos_con_error**: 2
- **aciertos_ganador**: 0.333
- **error_medio_puntos**: 30.900
- **error_por_corrida_puntos**: 30.9

##### por_caso

| | aciertos | error_medio_puntos |
|---|---|---|
| providencia-anfiteatro-parque-bustamante | 1/1 | 10.700 |
| providencia-barrio-el-aguilucho-altura | 0/1 | 27.700 |
| puente-alto-2026-comercio-ambulante-plaza | 0/1 | 54.200 |

Llamadas de esta ejecución: 0, latencia p50 — ms, tokens de entrada 0.
