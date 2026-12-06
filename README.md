# Metrics
Team24 · Hack Infra Futuro 2026

Metrics is a citizen participation simulator for Santiago, Chile. Given a proposed project in a municipality (*comuna*) or neighborhood, the engine will run a public consultation survey with AI agents that act as synthetic residents of the affected area. The goal is to explore possible responses before consulting real residents.

## Planned workflow

1. **Collect data (`datos/`).** This directory will hold scripts to find and download historical public consultation records, project records, census data, and related surveys. The pipeline will load these datasets into the `data` schema in Supabase.
2. **Build the resident panel (`agent-citizen/`).** This directory will hold the scripts and instructions for creating AI agents. The panel will be sampled to match the distributions observed in the source data for the selected area. Census data will inform the panel's demographic makeup, while surveys and historical participation records will help calibrate how agents respond.
3. **Run a simulated consultation.** Provide a project description, the affected area, and a questionnaire. The agents answer the survey, and the engine summarizes their responses in aggregate so users can explore potential concerns and trade-offs.

For example, to explore a proposal for a new public park, a project team could survey a synthetic panel for the affected neighborhood about access, safety, and which amenities residents might prioritize.

## Repository status

- [`datos/RESUMEN_DATOS.md`](datos/RESUMEN_DATOS.md) lists the datasets surveyed so far, including Chile's 2024 census, ELSOC, and CASEN, and notes which sources are still pending.
- [`scripts/`](scripts/) holds the loaders and [`sql/`](sql/) holds copies of the migrations applied in Supabase. See [Data in Supabase](#data-in-supabase) for the `public` tables and [Santiago pilot data](#santiago-pilot-data-supabase-croma) for the private `croma` schema.
- The [aquifer loader](scripts/cargar_dga_acuiferos.mjs) and its [SQL migration](sql/001_dga_acuiferos.sql) populate `public.dga_acuiferos`, separate from the planned `data` schema.
- The standalone Providencia survey prototype is not included in this branch. It uses 20 fictional profiles, not a census-calibrated panel, and can run with or without a local language model.
- The general data pipeline, the census-calibrated `agent-citizen/` stage, and their integration into the end-to-end survey workflow are still planned.

## Data in Supabase

Supabase project `participacion-ciudadana` (Postgres 17 + PostGIS, free plan, 500 MB). All tables below are in the `public` schema, are readable with the publishable key (row-level security allows `select` only), and are written only with the secret key. Each one stores the URL it was downloaded from (`fuente_url`) and is listed in `registro_cargas`. Coverage is the Región Metropolitana (RM) unless noted.

### Before loading anything: `registro_cargas`

`registro_cargas` is the team's catalog of loads: one row per table with the source, its URL, row count, who loaded it and when. **Check it before loading a source** so two people do not load the same thing. The loaders in `scripts/` do this automatically through `revisarFuente()` (stops if someone else already loaded that table or URL; `--forzar` overrides) and `registrarCarga()` (records the load). Set `CARGADO_POR=Your Name` in `.env`. For manual loads, use the queries in [`sql/003_registro_cargas.sql`](sql/003_registro_cargas.sql).

```bash
node scripts/cargar_<fuente>.mjs   # re-running a loader updates rows; it never duplicates them
```

### 1. Surveys: what real people think

Individual, anonymous answers from official surveys. These are the inputs for the synthetic residents. Answers are stored **as codes** in a `respuestas` jsonb column; each survey has a `*_variables` table with the question text and the label of every code, and a view that returns the answers as text. **Use the `ponderador` column (survey weight) for any percentage.**

| Table | Survey (publisher) | Year | People | Commune? | What it adds | Read as text with |
|---|---|---|---|---|---|---|
| `casen_personas` | CASEN (Ministerio de Desarrollo Social y Familia) | 2024 | 32,165 adults (18+), RM | Yes, 52 | Socioeconomic profile (income decile, poverty, education, work, health insurance, nationality) and **neighborhood conditions**: distance to transit, schools, health centers and shops; drugs, fights, shootings, noise, garbage and pollution seen near home; participation in organizations; discrimination for where they live | `casen_personas_texto` |
| `enusc_respuestas` | ENUSC, national urban public-safety survey (INE) | 2024 and 2025 | 2024: 5,431 · **2025: 15,685 in 42 communes**, RM. Filter by `anio` | 2025 only (`comuna`, `ponderador_comunal`) | How safe people feel in 16 places, including **"plazas o parques de su barrio"** and **"centros comerciales o malls"**; whether crime rose in their country, commune and neighborhood; where they get that opinion; neighborhood disorder (garbage, street drinking, gangs) | `enusc_respuestas_etiquetadas` |
| `ebs_personas` | Encuesta de Bienestar Social (Ministerio de Desarrollo Social y Familia) | 2023 | 1,633 adults, RM | No | **How often they visit plazas and parks** and how safe they feel there; satisfaction with life, housing, the environment and safety of their commune; trust in the municipality, police, government; membership in neighborhood councils; protests and political posts online | `ebs_personas_texto` |
| `injuv_respuestas` | Encuesta Nacional de Juventudes (INJUV) | 2025 | 2,364 (2,142 aged 15–29, 222 aged 30–59), RM | Yes, 41 | Happiness and satisfaction, outlook for themselves and the country, trust, membership in organizations, and **whether they took part in a citizen consultation** in the last year | `injuv_respuestas_etiquetadas` |
| `cep_respuestas` | Encuesta CEP de opinión pública (Centro de Estudios Públicos), waves 93, 94, 95 and 96 | 2025–2026 | 5,683 nationwide, **2,299 in the RM** | No (region, GSE) | National priorities, trust in institutions, evaluation of the government, political identity; four waves show how opinion moves over a year. Filter by the `encuesta` column | `cep_respuestas_etiquetadas` |
| `enma_respuestas` | Encuesta Nacional de Medio Ambiente (Ministerio del Medio Ambiente, DESUC-UC) | 2018 | 7,601 nationwide, **1,941 in 50 RM communes** | Yes | Main environmental problem in the person's **own words** (open answers), optimism about the environment, green habits, climate change. Phone survey | `enma_respuestas_etiquetadas` |

Dictionaries: `casen_variables`, `enusc_variables`, `ebs_variables`, `injuv_variables`, `cep_variables` (one set per wave), `enma_variables`. The view `preguntas_encuestas` lists every question of every survey together, including ELSOC (`elsoc_variables`).

Caveats:
- CASEN is not representative at commune level (the ministry warns about it); use communes to build profiles, not to claim "X % of a commune thinks…".
- CEP and EBS only identify the region. ENUSC has the commune from 2025 on (the 2024 public file has none).
- INJUV question texts are cut at about 80 characters because Stata files store no more; answer labels are complete.
- Cite the publisher when showing results (CEP: *Estudio Nacional de Opinión Pública N°…*; ENUSC: INE, CC BY-SA 4.0).

### 2. Citizen participation and real reactions (to validate the simulator)

| Table | Content | Source |
|---|---|---|
| `consultas_ciudadanas` + `consultas_ciudadanas_resultados` | 5 real municipal consultations in Santiago: **Puente Alto, Jan 2026** (street vendors in the Plaza de Puente Alto: Retirarlo 59.2 %, Regularlo 37.1 %, Mantenerlo 3.7 %, 10,887 votes, plus participants by gender, age, education and sector); **La Reina, Aug 2024** (design of a new park on an abandoned lot: Propuesta B 38.4 % of 8,746 votes); **Providencia**, Parque Bustamante amphitheater (keep 124 vs. remove 85, plus preferred new uses) and Barrio El Aguilucho height limit (keep 3 floors 165 vs. raise to 5 floors 62), both without a year in the source; **Renca, Jan 2025** (3,165 residents choosing priority projects, votes by theme: lighting in plazas, video surveillance, solar panels, *plazas a 15 minutos*…). No municipality publishes votes by group | Puente Alto open data portal (PDDL); official pages of La Reina, Providencia and Corporación Ciudades/Renca (URL in each row) |
| `casos_conflicto_urbano` | 5 documented cases of residents reacting to malls or commerce in parks in Santiago, with votes, arguments for and against, outcome and source URLs: Jardines de Colón 2010 (65.7 % rejection), Parque Los Dominicos 2011 (81 % rejection), Mall Plaza Egaña 2011, Parque Araucano 2012, Mall Vivo Ñuñoa 2017 | Press and universities, curated by hand (`scripts/cargar_casos_conflicto.mjs`) |

Use these to check whether simulated residents react in proportions and with arguments similar to real ones.

### 3. Territory and services around a project (points and areas with PostGIS)

Every table has a `geom` column in WGS84 (EPSG:4326) with a spatial index, so you can ask what is near a point or which area contains it.

| Table | Rows | Content | Source |
|---|---|---|---|
| `mineduc_colegios` | 2,813 | Schools operating in 2026 with enrollment, type (municipal, subsidized, private) and location | MINEDUC via Geoportal de Chile |
| `minsal_establecimientos` | 1,099 | Health facilities in operation (CESFAM, SAPU, hospitals, clinics), public or private | MINSAL / DEIS |
| `dtpm_paraderos` | 12,623 | Bus stops, metro/train platforms and stations of Santiago's public transport | DTPM, current GTFS |
| `prms_zonas` | 1,750 | Zoning of the Santiago metropolitan plan (PRMS, March 2026): **982 green areas**, housing, productive activity, facilities; allowed and forbidden uses. Simplified to ~10 m, reference only | MINVU |
| `prms_riesgo` | 278 | Risk areas of the PRMS (flooding, landslides, etc.) | MINVU |
| `seia_proyectos` | 2,129 | Projects with an environmental approval (RCA): name, sector, company, investment, date, location. Only approved projects; rejected ones and public comments are missing | Superintendencia del Medio Ambiente (SMA) |
| `energia_subestaciones` | 142 | Electrical substations with voltage and owner | Ministerio de Energía (IDE Energía) |
| `dga_acuiferos` | 46 | Aquifers and their legal status: open, restricted, or prohibited (e.g. Santiago Central) | Dirección General de Aguas |

Example: what is within 1 km of a point (longitude, latitude):

```sql
with p as (select extensions.st_setsrid(extensions.st_point(-70.6506, -33.4378), 4326)::extensions.geography g)
select count(*) from public.mineduc_colegios c, p
where extensions.st_dwithin(c.geom::extensions.geography, p.g, 1000);
```

### 4. Environmental conflict and complaints

| Table | Rows | Content | Source |
|---|---|---|---|
| `sma_sancionatorios` | 854 | Environmental sanction cases in the RM, with status and a link to the case file | SMA |
| `sma_denuncias_ruido` | 345 communes (all Chile) | Noise complaints filed and closed per commune. The layer has no region: filter the RM by commune name | SMA |

### How the data was loaded

- Only the RM and the useful variables are uploaded; large files (CASEN is 1.6 GB, ENUSC 276 MB) are read locally and never stored whole. The database used about 155 MB of 500 MB on 2026-12-06 (all tables, including teammates' census and croma tables).
- `scripts/lib/comun.mjs` (batch upserts, ArcGIS paging, CSV/XLSX/ZIP readers, `registro_cargas` checks), `scripts/lib/stata.mjs` (Stata `.dta` reader that can read selected columns and filter rows) and `scripts/lib/rds.mjs` (R `.rds` reader with lazy columns and haven labels) have no dependencies; Node 20 or later is enough.
- Not loaded: the Encuesta de Calidad de Vida Urbana 2015/2018 (MINVU). The only server that hosted its files (calidaddevida.colabora.minvu.cl) no longer exists and no mirror was found.
- `scripts/lib/spss.mjs` reads SPSS `.sav` files (bytecode compression, variable and value labels, long names, UTF-8), also without dependencies.

## Data in the local PostgreSQL (Joaquín's notebook, via Tailscale)

Supabase reached 488 of 500 MB on 2026-12-06 (the free plan turns read-only above 500 MB), so **new data is loaded into a PostgreSQL 17 running on Joaquín's notebook** and shared with the team over Tailscale with a **read-only** user. It holds a full copy of the Supabase `public`, `croma` and `mejorada` schemas (database `metrics_mejorada`) plus the Census person microdata (database `censo_santiago_personas`, schema `censo`, 7.4 M people). It only works while the notebook is on.

- Connection: ask Joaquín for the Tailscale invite and the connection details (host, port, read-only user and password). Never put them in the repo, which is public.
- It is plain Postgres: there is **no REST API**, so use a Postgres client (`psql`, `pg`, `psycopg`, DBeaver), not `supabase-js`.
- Tables that exist **only here** (not in Supabase) are listed in this section and in the local `registro_cargas`.
- To load into it: run a loader with `--local` (or `DESTINO=local` in `.env`) and set the `LOCAL_*` variables shown in `scripts/lib/comun.mjs`. Only Joaquín's admin user can write.

| Table | Survey (publisher) | Year | People | Commune? | What it adds | Read as text with |
|---|---|---|---|---|---|---|
| `minvu_espacio_publico_respuestas` | Encuesta de uso y percepción de los espacios públicos en áreas metropolitanas (MINVU, Centro de Estudios de Ciudad y Territorio; fieldwork DESUC-PUC) | Dec 2025 - Jan 2026 | 4,543 by phone: **2,301 Gran Santiago**, 1,127 Gran Valparaíso, 1,115 Gran Concepción (column `ciudad`) | No (city only) | **Whether a mall, supermarket or big store in the neighborhood is positive or negative** (P9_3), same for 10+ storey buildings, social housing and street markets (P9_1-P9_4); satisfaction with the neighborhood (security, cleanliness, connectivity…), quality and sufficiency of sidewalks, plazas, cycle lanes, lighting, trees; neighborhood problems; safety by day and night in plazas, streets and bus stops; how often they use plazas and transit; housing type, tenure and defects; sex, age, education, GSE, income bracket | `minvu_espacio_publico_texto` |
| `encavi_personas` | Encuesta Nacional de Calidad de Vida y Salud, ENCAVI (MINSAL) | Oct 2023 - Feb 2024 | 3,571 people aged 15+, RM | Yes, 40 (column `comuna`, names in capitals) | **How they rate their neighborhood as a place to live** (p8_8), sense of community and belonging, wish to move out (p8_9_*); **infrastructure missing in the neighborhood**: plazas and green areas, cycle lanes, community centers, lighting, transit (p8_10_*); **pollution and deterioration**: noise, air, smells, garbage dumps, stray dogs, safety (p8_11_*); exposure to noise; quality of life (WHOQOL-BREF, including an environment domain), health, participation in organizations; income quintile and work | `encavi_personas_texto` |
| `udp_respuestas` | Encuesta ICSO-UDP «Clima Social» (Universidad Diego Portales), 10 chapters | May 2025 - Aug 2026 | 11,800 nationwide (column `encuesta` = chapter), **5,706 in the RM** (`region_cod = 13`) | No (region, GSE) | One topic per chapter: anger and fears; care work; masculinity; **social coexistence, including in the neighborhood**; privilege and impunity; politics before the election; expectations; social guarantees; **technology and AI**. **Online, non-probability panel** (weighted by zone, sex and age): good for the range of opinions, not for exact percentages | `udp_respuestas_etiquetadas` |

**CEP waves 89 to 92 are only here.** In the local copy, `cep_respuestas` has 8 waves (89 to 96, June 2023 to May 2026): 11,588 people, 4,703 in the RM. Supabase still has only 93 to 96. Filter by the `encuesta` column, as before.

Examples (weighted): in ENCAVI, 61.7% of RM residents rate their neighborhood as good or very good and 56.0% say it lacks plazas or green areas. In the MINVU survey, in Gran Santiago 65.6% say a mall would be positive for their neighborhood and 29.7% negative; 75.7% say a building of more than 10 storeys would be negative. Query in [`sql/016_minvu_espacio_publico.sql`](sql/016_minvu_espacio_publico.sql).

## Synthetic population (local PostgreSQL: `censo_santiago_personas`, schema `sintetico`)

Every adult (18+) of the 2024 Census in the RM (5.84 M people) has one **donor respondent per survey**: a real respondent with the same commune, sex, age band, education and work status when possible, drawn using the survey weight. The person inherits all of the donor's answers, so the correlation between answers is kept. Eight surveys are matched: CASEN 2024, ENUSC 2025, ENCAVI 2023-2024, EBS 2023, MINVU public space 2025-2026, CEP 96, ENMA 2018 and INJUV 2025 (ages 18-59 only).

- **For agent prompts use `sintetico.perfiles`** (census data only). **`sintetico.respuestas_heredadas` is the reference to score the agent, never prompt input**: putting answers in the prompt makes agents repeat them.
- `sintetico.preguntas` is the question bank without answers; `sintetico.donantes` maps census person → donor with the match level; `sintetico.validacion`, `sintetico.cobertura` and `sintetico.resumen_validacion` show quality. In the RM the synthetic population reproduces each survey's percentages within 0.1 to 2.9 points on average.
- Method, results and caveats: [`docs/plan-poblacion-sintetica.md`](docs/plan-poblacion-sintetica.md). Rebuild with `node scripts/poblacion_sintetica.mjs --local`.

## Santiago pilot data (Supabase: `croma`)

These tables contain public-source data selected for the Providencia pilot. `croma` is a private PostgreSQL schema, not exposed through the project's public API. The sources were downloaded directly from their publishers, not through the Croma API, because `CROMA_API_KEY` was unavailable during the import.

| Table | Contents |
| --- | --- |
| `croma.fuentes` | Eight source files with publisher, title, original URL and SHA-256 checksum. |
| `croma.evidencia` | Summaries of issues raised in Providencia's Plan Regulador consultation (Modification 8), citizen appeals about Metro Line 7 and the committee's decision, and CEDEUS survey findings on mobility and public space. Each entry points to the source page; no personal identifiers or raw submissions are stored. |
| `croma.indicadores` | Published consultation and appeal counts, CEDEUS Santiago 2024 modal split and selected opinion data, and CASEN 2024 regional averages for monthly household income, subsidies and poverty rates. Includes territory, year, unit and source page. |
| `croma.pobreza_comunal` | 2024 estimates of income poverty and multidimensional poverty for all 52 municipalities in the Metropolitan Region, with uncertainty bounds and estimation method. The rates are proportions from 0 to 1, not household income estimates. |
| `croma.red_paradas`, `croma.red_recorridos` | Bus stops within 500 m straight-line distance of stop `PC463` (Rancagua / Avenida Salvador) and routes that serve them; includes coordinates and GTFS accessibility codes. No Metro station appears within this cut. |
| `croma.red_servicios`, `croma.red_horarios` | Service calendars, exceptions and scheduled trip templates with frequencies. DTPM snapshot `V168.20261003`, valid October 3–December 31, 2026; not live arrivals. |

The consultation and appeal counts are not representative samples of residents. The CEDEUS survey and regional CASEN figures should not be treated as estimates for individual neighborhoods. No CASEN or CEDEUS microdata is included.

To reproduce the import, run `python3 scripts/cargar_croma.py` from the repository root with Python 3.10+, `psql`, `pdftotext` and the PostgreSQL settings in `.env` used by `connect-db.sh`. The script applies [`sql/002_croma.sql`](sql/002_croma.sql), upserts the data, and reads it back for verification. Use `--dry-run` to download and parse without writing to Supabase, and `--download-dir /path/to/files` to retain the source files locally.

## Team 14 urban data (Supabase: `santiago`)

The private `santiago` schema contains a pinned snapshot of the public [Santiaguito data pack](https://github.com/platanus-hack/platanus-hack-26-cl-team-14/tree/1b9ac4ba86a21897cc65db4edc89295924fc99da). It does not replace the existing public zoning, school, health or transit tables.

The snapshot preserves 233 files. The 28 SQL layers contain 160,269 rows, including 158,429 geometries. They cover census blocks and communes, built floor area and building permits, Tobalaba footprints, points of interest and services, parks, streets, cycling, and current or planned metro infrastructure. The remaining 205 files are archived without a second queryable copy.

- `santiago.fuentes` lists each source file, its fixed URL, documentation, evidence type, SHA-256 and SQL row count.
- `santiago.registros` exposes selected urban datasets through SQL. Source attributes stay in `atributos` (CSV values remain text); geometries are in `geom` (EPSG:4326, GiST index). Filter by `archivo` before comparing or aggregating.
- `santiago.archivos` preserves every imported file byte for byte, including the larger building mesh and road surfaces, transport observations, model inputs and simulated replays. Join chunks by `archivo` and concatenate `contenido` in `parte` order. Decompress the result only if `fuentes.compresion = 'gzip'` to recover the original file. Files already compressed upstream retain their original compression.

Use `data/mvp/land_use.csv` for built floor area by use, not for permitted land use. Filter by year and area type: the 2021 municipal blocks cover only the commune of Santiago (CUT 13101); other rows cover different geographies and years. `land_use_blocks.csv` is an estimated spatial crosswalk, not a new cadastral survey. The indexed building layer covers Tobalaba and its surroundings. Its Overture footprints include heights from several sources, including a 6 m fallback. The archived metropolitan render mesh contains 279,385 mapped and 459,845 generated footprint records. Keep planned metro infrastructure and simulated scenarios separate from observations. Preserve source attribution and license notices when reusing data.

```sql
select archivo, tipo, filas from santiago.fuentes order by archivo;

select atributos, geom from santiago.registros
where archivo = 'data/mvp/activity_points.csv' and atributos->>'cut' = '13123';
```

Run `uv run --script scripts/cargar_santiago.py ../platanus-hack-26-cl-team-14` with the PostgreSQL settings in the root `.env`. Add `--dry-run` to inventory and parse the pinned files without connecting to Supabase. An unchanged rerun verifies the existing data instead of rewriting it. The import reads the checked-in data and selected source notes, not upstream downloads mentioned in those notes, untracked files, or application code and media.

### Querying the Team24 PostgreSQL deployment

The `santiago` schema in `metrics_mejorada` is a separate deployment from the Supabase snapshot above. It has 32 layer views exposing 160,720 rows with named columns, source references, and geometry where available. These are ordinary views over `santiago.registros`, not duplicate tables. Agents should start with the views and use `santiago.fuentes` to check provenance. For example:

```sql
-- Discover layers without inspecting the raw archive or JSON.
select table_name from information_schema.views
where table_schema = 'santiago' order by table_name;

-- Find named places, then check for exact OpenStreetMap matches.
select place_id, name, comuna, latitude, longitude
from santiago.named_places where place_id in ('mut', 'costanera_center');

select place_id, activity_osm_id, match_status
from santiago.named_place_activity_matches
where place_id in ('mut', 'costanera_center');

-- Browse activity points in Providencia.
select name, kind, latitude, longitude, source_file
from santiago.activity_points where cut = '13123'
order by source_row limit 20;
```

MUT matches an activity point by its exact OSM ID and has a separate `santiago.mut_parts` view for the podium and four towers. Costanera Center is in `santiago.named_places`, but has no exact OSM match in `santiago.activity_points`; similarly named records are not automatically linked. These layers describe places and their surroundings, not public opinion about them.

The deployment catalogs 237 files, 205 of which are archive-only. `santiago.archivos` stores the payloads in 810 ordered chunks, without gzip; `santiago.fuentes` holds the checksums and sizes of the stored payloads. Join both by `archivo`, and concatenate `contenido` in `parte` order to reconstruct a file. The historical Supabase import verifier expects the original compressed snapshot and does not verify this deployment's archive layout or views.

## Interpreting results

Simulated responses are model outputs, not evidence of what residents think or how they would vote. Matching a demographic distribution does not establish that the panel's opinions are representative. Use the results to refine survey questions and identify topics to raise in a real consultation, not as a substitute for one.
