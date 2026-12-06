# Plan: población sintética sin fuga de respuestas

Estado: **propuesta para revisar**. Nada de esto está implementado todavía. Si el equipo aprueba el PR, se implementa en la base local (PostgreSQL de Joaquín, vía Tailscale).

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
