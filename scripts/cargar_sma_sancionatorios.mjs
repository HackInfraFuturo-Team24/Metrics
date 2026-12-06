// Procedimientos sancionatorios ambientales de la SMA en la RM.
// Fuente: Superintendencia del Medio Ambiente, IDE, servicio "Procedimientos_sancionatorios".
// Uso: node scripts/cargar_sma_sancionatorios.mjs
import { upsert, arcgisTodo, num, txt, fechaMs, enRM, revisarFuente, registrarCarga } from './lib/comun.mjs';

const CAPA = 'https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/Procedimientos_sancionatorios/MapServer/0';
await revisarFuente({ tabla: 'sma_sancionatorios', fuente_url: CAPA });

const attrs = await arcgisTodo(CAPA, "RegionNombre like '%Metropolitana%'");
const filas = attrs
  .map((a) => ({
    expediente: txt(a.Expediente),
    unidad_fiscalizable_id: a.UnidadFiscalizableId ?? null,
    nombre: txt(a.Nombre),
    categoria: txt(a.CategoriaEconomicaNombre),
    comuna: txt(a.ComunaNombre),
    fecha_inicio: fechaMs(a.FechaInicio),
    fecha_termino: fechaMs(a.FechaTermino),
    estado: txt(a.Estado),
    url_snifa: txt(a.UrlSnifa),
    lat: num(a.Latitud),
    lon: num(a.Longitud),
    fuente_url: CAPA,
  }))
  .filter((f) => f.expediente && f.lat !== null && f.lon !== null && enRM(f.lat, f.lon));

const unicas = [...new Map(filas.map((f) => [f.expediente, f])).values()];
await upsert('sma_sancionatorios', unicas, 'expediente');
await registrarCarga({
  tabla: 'sma_sancionatorios', fuente: 'Procedimientos sancionatorios ambientales', organismo: 'SMA',
  fuente_url: CAPA, cobertura: 'Región Metropolitana', filas: unicas.length, script: 'scripts/cargar_sma_sancionatorios.mjs',
});
const porCat = unicas.reduce((c, f) => ((c[f.categoria] = (c[f.categoria] || 0) + 1), c), {});
console.log(`Cargados ${unicas.length} procedimientos sancionatorios de la RM (de ${attrs.length}).`, porCat);
