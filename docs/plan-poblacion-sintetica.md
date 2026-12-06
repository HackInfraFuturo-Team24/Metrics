# Plan: población sintética sin fuga de respuestas

Estado: **implementado** el 2026-12-06 en la base local (PostgreSQL de Joaquín, vía Tailscale), base `censo_santiago_personas`, esquema `sintetico`. Cómo se hizo, resultados y cómo usarlo: sección 6.

## 1. El problema

Al probar los agentes vemos que tienden a repetir lo que la persona real ya respondió. En la base, preguntas y respuestas **ya están separadas**: las preguntas en `*_variables` y las respuestas en la columna `respuestas` de cada encuesta. Se juntan en el **prompt del agente**:

- `web/src/lib/simulation.server.ts`: cada agente es una persona real de la CASEN y su perfil incluye «Respondió en la CASEN: pregunta → respuesta» con 10 de sus respuestas.
- Simulaciones de la CEP (tabla `simulaciones`): el perfil B incluye `iden_pol_2` y `elec_pres_155`, que son respuestas de la misma encuesta que después se evalúa.

```mermaid
flowchart LR
    A[Persona real<br/>CASEN o CEP] --> B[Perfil del agente<br/>sexo, edad, educación<br/>+ SUS respuestas]
    B --> C[LLM]
    Q[Pregunta] --> C
    C --> R[Respuesta parecida<br/>a la que ya tenía]
    style B fill:#fdd
```

## 2. La propuesta

Separar en dos bancos y asignar donantes de encuesta a cada adulto del Censo (técnica de imputación por donante, *hot-deck*).

```mermaid
flowchart TD
    E[Encuestas<br/>CASEN · ENUSC · CEP · EBS · ENMA · INJUV · MINVU] --> P[Banco de preguntas<br/>pregunta + alternativas<br/>SIN respuestas]
    E --> R[Banco de respuestas<br/>id del encuestado + sus respuestas<br/>+ perfil + ponderador]
    C[Censo: 7,4 M personas<br/>≈5,7 M adultos 18+] --> M{Emparejamiento<br/>por perfil}
    R --> M
    M --> D[Tabla de donantes<br/>persona del censo → encuestado elegido<br/>uno por encuesta]
    D --> V[Validación<br/>¿la población sintética reproduce<br/>los % de la encuesta por comuna?]
```

### Cómo se elige el donante

```mermaid
flowchart LR
    P["Persona del censo<br/>Mujer · 35-39 · Puente Alto<br/>media completa · trabaja"] --> G["Grupo de encuestados con el mismo perfil<br/>(sexo, tramo de edad, comuna,<br/>educación, trabajo, área)"]
    G -->|sorteo con probabilidad<br/>según el ponderador| D["Donante elegido:<br/>encuestada CASEN #18273"]
    D --> H["La persona del censo hereda<br/>TODAS las respuestas de esa donante"]
    G -.->|si el grupo está vacío| X["Se relaja el criterio:<br/>comuna → región,<br/>edad → tramo más ancho"]
```

- **Variables en común entre censo y encuestas:** sexo, edad, comuna, área urbana o rural, nivel educativo y situación laboral. El censo no trae ingreso ni GSE; educación y trabajo hacen de aproximación.
- **Se conserva la correlación entre respuestas:** la persona hereda el set completo de un mismo donante, no cada pregunta sorteada por separado.
- **Se respetan los ponderadores:** dentro de cada grupo, la probabilidad de ser elegido es proporcional al `ponderador`.
- **Orden de trabajo:** primero la CASEN (32 mil adultos en la RM, con comuna); después ENUSC, CEP, EBS, ENMA, INJUV y MINVU.

### Dónde queda

En la base `censo_santiago_personas` del Postgres local, en un esquema nuevo `sintetico`:

| Objeto | Contenido |
|---|---|
| `sintetico.preguntas` | Encuesta, variable, texto de la pregunta, alternativas. Sin respuestas. |
| `sintetico.encuestados` | Cada encuestado: encuesta, id, perfil armonizado (sexo, tramo de edad, comuna, educación, trabajo, área), ponderador y sus respuestas en código. |
| `sintetico.donantes` | Persona del censo → encuestado donante, por encuesta, con el nivel de coincidencia logrado (exacto, sin comuna, tramo ancho…). |
| `sintetico.validacion` | Por encuesta, pregunta y comuna: % de la encuesta vs % de la población sintética. |

Las respuestas no se copian 5,7 millones de veces: se obtienen cruzando `donantes` con `encuestados`.

## 3. Cómo deben usarlo los agentes

Para que la prueba sea honesta:

```mermaid
flowchart LR
    C[Persona del censo] --> PF[Perfil del prompt<br/>SOLO datos del censo:<br/>sexo, edad, comuna, educación, trabajo]
    PF --> L[LLM]
    Q[Pregunta del banco] --> L
    L --> A[Respuesta del agente]
    D[Respuesta heredada<br/>del donante] --> E{Comparar}
    A --> E
    E --> M[Acierto]
    style D fill:#dfd
```

- El **perfil del prompt** lleva solo datos del censo, sin respuestas.
- Las respuestas heredadas son **la referencia para medir el acierto**, nunca entrada del prompt.
- Si se quieren dar opiniones como contexto, que sean de **otro tema** que lo que se pregunta, y separar encuestados en dos grupos: unos para construir agentes y otros para evaluarlos.
- Este cambio va en `web/` (por ejemplo, quitar «Respondió en la CASEN…» del perfil en `simulation.server.ts`). Queda a cargo de quien mantiene la app.

## 4. Límites que hay que conocer

1. **Cada donante se repite mucho:** un encuestado CASEN queda como donante de unas 180 personas del censo; uno de la CEP (2.299 en la RM), de unas 2.500. Copiar no agrega información: reparte la que existe según el perfil.
2. **Cada encuesta se empareja por separado:** el donante CASEN y el donante CEP de una misma persona del censo son personas distintas. Entre encuestas, la correlación solo viene del perfil compartido (supuesto de independencia condicional).
3. **Categorías distintas:** cada encuesta codifica educación, trabajo y edad a su manera. Hay que armonizarlas con el censo antes de emparejar; ese mapeo quedará documentado en el script.
4. **Comunas con poca muestra:** donde la encuesta no tiene casos (o no trae comuna, como la CEP y la MINVU), el donante sale de la región o la ciudad, y `donantes` lo deja marcado.

## 5. Para aprobar

- [ ] De acuerdo con quitar las respuestas del prompt de los agentes (`web/`).
- [ ] De acuerdo con las variables de emparejamiento (sexo, edad, comuna, área, educación, trabajo).
- [ ] De acuerdo con empezar por la CASEN.

## 6. Implementación (2026-12-06)

Script: `scripts/poblacion_sintetica.mjs` (corre con `--local`; reproducible, semilla fija; se puede repetir por encuesta: `node scripts/poblacion_sintetica.mjs --local casen_2024`). Antes de crearlo se respaldaron las dos bases locales con `pg_dump`.

### Qué quedó en `censo_santiago_personas`, esquema `sintetico`

| Objeto | Contenido |
|---|---|
| `encuestas` | Las 8 encuestas emparejadas y su esquema de tramos de edad. |
| `encuestados` | 59.760 encuestados de la RM con su perfil armonizado (comuna, sexo, tramo, educación E1-E3, trabajo), ponderador y respuestas en código. |
| `preguntas` | Banco de preguntas por encuesta: texto y alternativas, **sin respuestas**. |
| `donantes` | Persona del censo → donante, por encuesta, con el nivel de coincidencia. 45,3 M filas. |
| `niveles` | Los 8 niveles de la cascada. |
| `validacion` | % de cada alternativa en la encuesta (ponderado) vs en la población sintética, en la RM y por comuna. |
| Vista `perfiles` | **Perfil para el prompt del agente: solo datos del censo.** |
| Vista `respuestas_heredadas` | Respuestas del donante en texto: **referencia para medir el acierto, no va en el prompt.** |
| Vistas `cobertura` y `resumen_validacion` | Calidad del emparejamiento. |

El usuario de solo lectura `equipo` puede leer todo el esquema.

### Cascada de emparejamiento

Siempre se mantiene el tramo de edad; si no hay donantes en ese tramo, la persona queda sin donante (por eso la INJUV, que llega hasta los 59 años, cubre 4,4 M de los 5,8 M adultos).

| Nivel | Criterio |
|---|---|
| 1 | Comuna, sexo, tramo de edad, educación y trabajo |
| 2 | Comuna, sexo, tramo y educación |
| 3 | Comuna, sexo y tramo |
| 4 | Comuna y tramo |
| 5 | RM: sexo, tramo, educación y trabajo |
| 6 | RM: sexo, tramo y educación |
| 7 | RM: sexo y tramo |
| 8 | RM: tramo |

### Resultados

| Encuesta | Adultos con donante | Nivel logrado (% de personas) | Diferencia media encuesta vs sintética, RM (puntos %) |
|---|---|---|---|
| CASEN 2024 | 5.839.785 | 1: 95,6 · 2: 3,2 · 3: 1,2 | 0,27 |
| ENUSC 2025 | 5.839.785 | 2: 92,7 · 3: 4,2 · 6: 3,1 | 0,61 |
| ENCAVI 2023-2024 | 5.839.785 | 1: 61,6 · 2: 10,9 · 3: 13,9 · 4: 2,0 · 5: 11,5 | 0,54 |
| EBS 2023 | 5.839.785 | 6: 87,6 · 7: 12,4 (sin comuna) | 1,88 |
| MINVU espacio público 2025-2026 | 5.839.785 | 7: 100 (sin comuna ni educación) | 1,98 |
| CEP 96 | 5.839.785 | 7: 100 (sin comuna ni educación) | 0,35 |
| ENMA 2018 | 5.839.785 | 4: 97,2 · 8: 2,8 (sin sexo) | 0,10 |
| INJUV 2025 | 4.447.028 (18-59) | 3: 69,1 · 4: 16,7 · 7: 14,3 | 2,90 |

Cómo leerlo:
- En la RM la población sintética reproduce los % de cada encuesta con diferencias de 0,1 a 2,9 puntos. La mayor diferencia de la CASEN es la situación laboral (inactivos 29,0% en la encuesta vs 32,3% en la sintética): la sintética sigue al Censo 2024, no a los ponderadores de la encuesta.
- Por comuna las diferencias son mayores en las encuestas con pocos casos por comuna (INJUV 11,3; ENCAVI 6,8; ENUSC 4,3 puntos de media): ahí el % de la propia encuesta por comuna es ruidoso.
- MINVU y CEP no traen comuna: sus donantes salen de toda la RM (o del Gran Santiago, en la MINVU) según sexo y tramo.

### Armonización usada

- **Educación (E1-E3):** E1 = sin educación, básica o media incompleta; E2 = media completa (también superior incompleta en la CASEN); E3 = superior completa. Censo: códigos 1-5 y 12 → E1; 6-7 → E2; 8-11 → E3. En la ENUSC «secundaria» incluye media incompleta y en la ENCAVI «superior incompleta o completa» va a E3: son aproximaciones.
- **Trabajo:** CASEN ocupado/desocupado/inactivo; ENCAVI trabajó o no en los últimos 12 meses (censo: ocupado vs no ocupado).
- **Tramos de edad:** cada encuesta con los suyos (la ENUSC agrupa 15-19, la EBS 18-29/30-44/…, la ENMA 18-30/31-45/…); el censo se agrupa igual.
- **Comuna:** por código (CASEN, ENMA) o por nombre sin tildes (ENUSC, ENCAVI, INJUV).

### Ejemplos

```sql
-- Perfil de un agente (lo único que va en el prompt)
select * from sintetico.perfiles where persona_id = 123456;

-- Lo que «respondería» según su donante CASEN (para medir el acierto, no para el prompt)
select variable, pregunta, respuesta from sintetico.respuestas_heredadas
where persona_id = 123456 and encuesta = 'casen_2024';

-- Muestra de 100 agentes de Puente Alto con su donante ENUSC
select p.*, d.donante, d.nivel from sintetico.perfiles p
join sintetico.donantes d on d.persona_id = p.persona_id and d.encuesta = 2
where p.comuna = 'Puente Alto' order by random() limit 100;
```

Pendiente (no es de la base): sacar las respuestas del prompt de los agentes en `web/` y usar `sintetico.perfiles` como perfil.
