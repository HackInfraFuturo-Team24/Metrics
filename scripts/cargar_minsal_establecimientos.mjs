// Establecimientos de salud vigentes en la RM.
// Fuente: MINSAL / DEIS, portal datos.gob.cl (CSV mensual).
// Uso: node scripts/cargar_minsal_establecimientos.mjs
import { upsert, parseCSV, num, txt, enRM, revisarFuente, registrarCarga } from './lib/comun.mjs';

const CSV =
  'https://datos.gob.cl/dataset/3bf4cf7c-f638-4735-9a01-f65faae4beca/resource/2c44d782-3365-44e3-aefb-2c8b8363a1bc/download/establecimientossaludvigentes.csv';
await revisarFuente({ tabla: 'minsal_establecimientos', fuente_url: CSV });
const res = await fetch(CSV);
if (!res.ok) throw new Error(`datos.gob.cl HTTP ${res.status}`);
const registros = parseCSV(await res.text(), ';');

const filas = registros
  .filter((r) => r.RegionCodigo === '13')
  .map((r) => ({
    codigo: txt(r.EstablecimientoCodigo) ?? txt(r.EstablecimientoCodigoAntiguo),
    nombre: txt(r.EstablecimientoGlosa) ?? '(sin nombre)',
    tipo: txt(r.TipoEstablecimientoGlosa),
    nivel_atencion: txt(r.NivelAtencionEstabglosa),
    complejidad: txt(r.NivelComplejidadEstabGlosa),
    dependencia: txt(r.DependenciaAdministrativa),
    sistema: txt(r.TipoSistemaSaludGlosa),
    urgencia: r.TieneServicioUrgencia === 'SI',
    comuna_cod: txt(r.ComunaCodigo),
    comuna: txt(r.ComunaGlosa),
    direccion: [txt(r.NombreVia), txt(r.Numero)].filter(Boolean).join(' ') || null,
    estado: txt(r.EstadoFuncionamiento),
    lat: num(r.Latitud),
    lon: num(r.Longitud),
    fuente_url: CSV,
  }))
  .filter((f) => f.codigo && f.lat !== null && f.lon !== null && enRM(f.lat, f.lon));

const unicas = [...new Map(filas.map((f) => [f.codigo, f])).values()];
await upsert('minsal_establecimientos', unicas, 'codigo');
const porSistema = unicas.reduce((c, f) => ((c[f.sistema] = (c[f.sistema] || 0) + 1), c), {});
await registrarCarga({
  tabla: 'minsal_establecimientos', fuente: 'Establecimientos de salud vigentes', organismo: 'MINSAL / DEIS',
  fuente_url: CSV, cobertura: 'Región Metropolitana', filas: unicas.length, script: 'scripts/cargar_minsal_establecimientos.mjs',
});
console.log(`Cargados ${unicas.length} establecimientos de salud de la RM.`, porSistema);
