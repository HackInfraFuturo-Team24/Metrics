// Carga permisos de edificación, anteproyectos y recepciones finales por dirección.
// Destino: tabla public.permisos_edificacion (migración sql/019_permisos_edificacion.sql). Uso: node scripts/cargar_permisos_edificacion.mjs --local
import { readFileSync } from 'node:fs';
import { LOCAL, sqlLocal, upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { cargarLasCondes } from './permisos/lascondes.mjs';
import { cargarProvidencia } from './permisos/providencia.mjs';
import { cargarIne } from './permisos/ine.mjs';

if (!LOCAL) throw new Error('Esta carga es solo para el PostgreSQL local: corre con --local.');
const FUENTE = 'https://transparencia.lascondes.cl/transparencia/actos_permisos_edificacion.html';
const TABLA = 'permisos_edificacion';

sqlLocal(readFileSync(new URL('../sql/019_permisos_edificacion.sql', import.meta.url), 'utf8'));
await revisarFuente({ tabla: TABLA, fuente_url: FUENTE });

const filas = [...(await cargarLasCondes()), ...(await cargarProvidencia()), ...(await cargarIne())];
if (!filas.length) throw new Error('Ninguna fuente devolvió permisos.');

const porClave = new Map(filas.map((f) => [f.clave, f]));
const unicas = [...porClave.values()];
console.log(`${filas.length} filas leídas, ${unicas.length} únicas.`);
sqlLocal(`truncate public.${TABLA} restart identity;`);
await upsert(TABLA, unicas, 'clave', 500);

sqlLocal(`update public.${TABLA} set geom = extensions.st_setsrid(extensions.st_point(lon, lat), 4326) where geom is null and lat is not null and lon is not null;`);
sqlLocal(`update public.${TABLA} set titular_norm = public.normalizar_nombre(titular_nombre) where titular_nombre is not null and titular_norm is null;`);
const [total, comunas] = sqlLocal(`select count(*), count(distinct comuna) from public.${TABLA}`).split('|');
await registrarCarga({
  tabla: TABLA, fuente: 'Transparencia activa municipal: permisos, anteproyectos y recepciones finales', organismo: 'Municipalidades de Las Condes y Providencia (DOM); INE (réplica Observatorio de Ciudades UC) para otras comunas',
  fuente_url: FUENTE, cobertura: 'Las Condes 2019-2026 (sin titular ni superficie; pisos y viviendas del texto); Providencia 2012-2026 (propietario, superficie y pisos solo hasta 2023); INE 2010-2018 georreferenciado (solo año, sin dirección) para Ñuñoa, Santiago, Estación Central, San Miguel, La Florida, Macul, Independencia, Recoleta, Vitacura, Lo Barnechea y Maipú',
  filas: Number(total), script: 'scripts/cargar_permisos_edificacion.mjs',
  notas: `${comunas} comunas. Las Condes y Providencia: sin coordenadas, solo dirección en texto. Filas INE: con coordenadas, sin dirección. Personas naturales sin nombre.`,
});
