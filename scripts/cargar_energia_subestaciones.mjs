// Subestaciones eléctricas de la RM.
// Fuente: Ministerio de Energía, IDE Energía (capa Subestaciones, datos del Coordinador Eléctrico Nacional y SEC).
// Uso: node scripts/cargar_energia_subestaciones.mjs
import { upsert, arcgisTodo, txt, enRM, revisarFuente, registrarCarga } from './lib/comun.mjs';

const CAPA = 'https://ide-energia.minenergia.cl/server/rest/services/IDE_Energia/Visor_IDE_Energ%C3%ADa/MapServer/8';
await revisarFuente({ tabla: 'energia_subestaciones', fuente_url: CAPA });

const feats = await arcgisTodo(CAPA, "REGION='13'", { geometria: true });
const filas = feats
  .map(({ attributes: a, geometry: g }) => ({
    id_subestacion: a.ID_SUBEST ?? a.OBJECTID,
    nombre: txt(a.NOMBRE),
    propietario: txt(a.PROPIEDAD),
    tension_kv: txt(a.TENSION_KV),
    estado: txt(a.ESTADO),
    sistema: txt(a.SIST_ELECT),
    comuna_cod: txt(a.COMUNA),
    lat: g?.y ?? null,
    lon: g?.x ?? null,
    fuente_url: CAPA,
  }))
  .filter((f) => f.lat !== null && enRM(f.lat, f.lon));

const unicas = [...new Map(filas.map((f) => [f.id_subestacion, f])).values()];
await upsert('energia_subestaciones', unicas, 'id_subestacion');
await registrarCarga({
  tabla: 'energia_subestaciones', fuente: 'Subestaciones eléctricas (IDE Energía)', organismo: 'Ministerio de Energía',
  fuente_url: CAPA, cobertura: 'Región Metropolitana', filas: unicas.length, script: 'scripts/cargar_energia_subestaciones.mjs',
});
console.log(`Cargadas ${unicas.length} subestaciones de la RM (de ${feats.length}).`);
