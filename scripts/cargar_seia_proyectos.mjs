// Proyectos con RCA (Resolución de Calificación Ambiental) en la Región Metropolitana.
// Fuente: Superintendencia del Medio Ambiente, IDE, servicio "RCA" (una capa por sector productivo).
// Uso: node scripts/cargar_seia_proyectos.mjs
import { upsert, arcgisTodo, num, txt, fechaDMY, enRM, revisarFuente, registrarCarga } from './lib/comun.mjs';

const SERVICIO = 'https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/RCA/MapServer';
await revisarFuente({ tabla: 'seia_proyectos', fuente_url: SERVICIO });
const meta = await (await fetch(`${SERVICIO}?f=json`)).json();
const capas = meta.layers.filter((l) => !l.subLayerIds);

const filas = [];
let descartadas = 0;
for (const capa of capas) {
  const attrs = await arcgisTodo(`${SERVICIO}/${capa.id}`, "RegionEvaluacionProyectoSEA like '%Metropolitana%'");
  for (const a of attrs) {
    const lat = num(a.Latitud), lon = num(a.Longitud);
    if (lat === null || lon === null || !enRM(lat, lon) || !txt(a.DescripcionCorta)) { descartadas++; continue; }
    filas.push({
      rca: txt(a.DescripcionCorta),
      numero_rca: txt(a.NumeroRCA),
      nombre: txt(a.NombreProyecto) ?? '(sin nombre)',
      comunas: txt(a.ComunasProyecto),
      tipo: txt(a.TipoDIA_EIA),
      tipologia: txt(a.TipologiaProyecto),
      subtipologia: txt(a.SubtipologiaProyecto),
      sector: txt(a.SectorProductivoSEA) ?? capa.name,
      empresa: txt(a.NombreEmpresaSEA),
      anio_cierre: num(a['AñoCierreEvaluacion']),
      estado_rca: txt(a.EstadoRCA),
      fecha_rca: fechaDMY(a.FechaRCA),
      inversion_usd: num(a.ExpInversion),
      unidad_fiscalizable_id: a.UnidadFiscalizableId ?? null,
      unidad_fiscalizable: txt(a.NombreUnidadFiscalizable),
      estado_uf: txt(a.UnidadFiscalizableEstado),
      categoria: txt(a.CategoriaEconomicaNombre),
      subcategoria: txt(a.SubCategoriaEconomicaNombre),
      titular: txt(a.TitularUF),
      lat, lon,
      fuente_url: `${SERVICIO}/${capa.id}`,
    });
  }
}

// Una misma RCA + unidad fiscalizable puede venir repetida entre capas: deja una.
const unicas = [...new Map(filas.map((f) => [`${f.rca}|${f.unidad_fiscalizable_id}`, f])).values()];
await upsert('seia_proyectos', unicas, 'rca,unidad_fiscalizable_id');
const porSector = unicas.reduce((c, f) => ((c[f.sector] = (c[f.sector] || 0) + 1), c), {});
await registrarCarga({
  tabla: 'seia_proyectos', fuente: 'Proyectos con RCA (IDE SMA, capa RCA por sector)', organismo: 'SMA',
  fuente_url: SERVICIO, cobertura: 'Región Metropolitana', filas: unicas.length, script: 'scripts/cargar_seia_proyectos.mjs',
  notas: 'Solo proyectos con RCA. Faltan rechazados, desistidos y observaciones ciudadanas (e-SEIA).',
});
console.log(`Cargados ${unicas.length} proyectos con RCA en la RM (descartados sin coordenadas válidas: ${descartadas}).`, porSector);
