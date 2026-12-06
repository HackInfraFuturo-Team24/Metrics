# Resumen de datos descargados — simulador de población (ABM)

Datos base para el simulador de reacción ciudadana: agentes sintéticos de la Región Metropolitana
construidos con el **censo**, con actitudes estimadas desde **encuestas** (ELSOC) y validados contra datos reales.

> Los datos crudos **no se suben al repositorio**: varios archivos superan el límite de 100 MB de GitHub
> y algunas fuentes (ELSOC) tienen condiciones de uso propias. Aquí va el inventario; los datos se
> obtienen con el script de descarga (`descargar_abm.ps1`).

Tamaño total descargado: **~1,5 GB**. Fecha de descarga: 05-12-2026.

---

## 1. Censo de Población y Vivienda 2024 (INE) — ✅ completo

| Archivo | Tamaño | Qué es | Uso en el modelo |
|---|---|---|---|
| `personas_censo2024.parquet` | 297 MB | Microdatos de todas las personas censadas (nivel comuna-área) | Población sintética: agentes con edad, sexo, educación, trabajo, migración por comuna |
| `hogares_censo2024.parquet` | 39 MB | Microdatos de hogares | Composición del hogar de cada agente |
| `viviendas_censo2024.parquet` | 61 MB | Microdatos de viviendas | Tipo y tenencia de vivienda |
| `Base_manzana_entidad_CPV24.csv` | 111 MB | 189 variables agregadas por manzana / entidad | Ubicar a los agentes en manzanas |
| `Cartografia_censo2024_R13.gpkg` | 128 MB | Manzanas, zonas y límites de la RM (GeoPackage) | Mapa base y visualización |
| Diccionarios y manuales (4) | 6 MB | Variables, glosas, uso de microdatos y cartografía | Documentación |

Fuente: https://censo2024.ine.gob.cl/resultados/ · Licencia de datos abiertos del INE (citar la fuente).

## 2. CASEN 2022 (Ministerio de Desarrollo Social y Familia) — ⚠️ parcial

| Archivo | Estado | Uso en el modelo |
|---|---|---|
| Base principal (`casen_2022.dta`) | ❌ **pendiente** (falló la descarga) | Agregar ingreso, salud y pobreza a los agentes |
| Base complementaria provincia-comuna | ✅ 2,5 MB | Unir la comuna a la base principal (trae advertencias de uso) |
| Libros de códigos, manual, nota de uso, registro de actualizaciones | ✅ | Documentación |

Fuente: https://observatorio.ministeriodesarrollosocial.gob.cl/encuesta-casen-2022
Nota: el censo cubre lo esencial de la población sintética; la CASEN solo suma ingreso y salud.

## 3. ELSOC — Estudio Longitudinal Social de Chile (COES) — ✅ completo

Panel que entrevista a las **mismas personas** año a año (confianza, cohesión, conflicto, participación, territorio).

| Dataset | Tamaño | Uso en el modelo |
|---|---|---|
| ELSOC 2016–2021 (formato largo y ancho; R, SPSS, Stata) | ~430 MB | Estimar rasgos/actitudes de los agentes |
| **ELSOC 2016–2023** (largo y ancho; SPSS, Stata) | ~590 MB | Suma olas 2022–2023 → validación temporal (calibrar con olas antiguas y predecir una no vista) |
| Datos territoriales ELSOC 2016–2019 (4 bases + libros de códigos) | ~6 MB | Contexto barrial de los encuestados: une actitudes con territorio |
| Observatorio de Conflictos (protestas 2005–2024) | ❌ **pendiente** (descarga bloqueada; probablemente requiere aceptar términos) | Validar dónde hay conflicto real |

Fuente: Harvard Dataverse, colección COES (2016–2021: `doi:10.7910/DVN/LQMURF`; 2016–2023: `doi:10.7910/DVN/LD4BPH`).
Citar a COES/ELSOC al usar los datos.

---

## Qué podemos construir con lo que ya está

1. **Población sintética de la RM**: muestreo directo de los microdatos del censo por comuna (agentes reales y anónimos).
2. **Agentes en el mapa**: asignación a manzanas con la base por manzana y la cartografía.
3. **Actitudes**: modelos estadísticos sobre ELSOC (edad, sexo, educación y región son comunes con el censo) para asignar rasgos a cada agente.
4. **Validación temporal**: calibrar con olas 2016–2021 y predecir 2022–2023.

## Pendientes

- [ ] Base principal CASEN 2022 (reintentar con otro enlace).
- [ ] Observatorio de Conflictos (revisar términos de acceso en Dataverse).
- [ ] Observaciones ciudadanas SEIA de un proyecto ya evaluado (validación del caso urbano).
- [ ] Servel, solo si se decide validar con plebiscito.

## Fuentes y cómo citarlas

- Instituto Nacional de Estadísticas (INE). (2025). *Censo de Población y Vivienda 2024: bases de microdatos, base a nivel de manzana-entidad y cartografía censal*. Santiago, Chile. https://censo2024.ine.gob.cl/resultados/
- Ministerio de Desarrollo Social y Familia. (2024). *Encuesta de Caracterización Socioeconómica Nacional (CASEN) 2022* [base de datos, versión 18-03-2024]. Observatorio Social. https://observatorio.ministeriodesarrollosocial.gob.cl/encuesta-casen-2022
- Centro de Estudios de Conflicto y Cohesión Social (COES). (2022). *Estudio Longitudinal Social de Chile (ELSOC) 2016–2021* [dataset]. Harvard Dataverse. https://doi.org/10.7910/DVN/LQMURF
- Centro de Estudios de Conflicto y Cohesión Social (COES). (2024). *Estudio Longitudinal Social de Chile (ELSOC) 2016–2023* [dataset]. Harvard Dataverse. https://doi.org/10.7910/DVN/LD4BPH
- Centro de Estudios de Conflicto y Cohesión Social (COES). (2021). *Datos territoriales ELSOC 2016, 2017, 2018 y 2019* [datasets]. Harvard Dataverse. https://doi.org/10.7910/DVN/H3LLXI · https://doi.org/10.7910/DVN/7VZJ5V · https://doi.org/10.7910/DVN/CMVQCN · https://doi.org/10.7910/DVN/QHLYPC
- Observatorio de Conflictos (COES). *Base acumulada de conflictos* [dataset, pendiente de descarga]. Harvard Dataverse. https://doi.org/10.7910/DVN/GKQXBR

## Privacidad

Todos los microdatos son anónimos y publicados por sus fuentes con control de divulgación.
El modelo solo entrega resultados **agregados**; no se intenta reidentificar personas.
