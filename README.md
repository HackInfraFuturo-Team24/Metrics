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
- [`scripts/cargar_dga_acuiferos.mjs`](scripts/cargar_dga_acuiferos.mjs) and its [SQL migration](sql/001_dga_acuiferos.sql) are an existing geospatial import for regional aquifer data. This import targets `public.dga_acuiferos`, separate from the planned `data` schema.
- The civic data pipeline, the `agent-citizen/` stage, and the end-to-end survey workflow are planned, not yet implemented in this repository.

## Interpreting results

Simulated responses are model outputs, not evidence of what residents think or how they would vote. Matching a demographic distribution does not establish that the panel's opinions are representative. Use the results to refine survey questions and identify topics to raise in a real consultation, not as a substitute for one.
