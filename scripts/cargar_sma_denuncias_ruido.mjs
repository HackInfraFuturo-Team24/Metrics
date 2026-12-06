// Denuncias de ruido ante la SMA por comuna (todo Chile; la capa no trae región).
// Fuente: Superintendencia del Medio Ambiente, IDE, servicio "Denuncias_de_ruido_publicas".
// Uso: node scripts/cargar_sma_denuncias_ruido.mjs
import { upsert, arcgisTodo, num, txt, revisarFuente, registrarCarga } from './lib/comun.mjs';

const CAPA = 'https://ideserver.sma.gob.cl/arcgis/rest/services/IDE/Denuncias_de_ruido_publicas/MapServer/0';
await revisarFuente({ tabla: 'sma_denuncias_ruido', fuente_url: CAPA });

const attrs = await arcgisTodo(CAPA, '1=1');
const filas = [...new Map(
  attrs
    .filter((a) => txt(a.Comuna))
    .map((a) => [txt(a.Comuna), {
      comuna: txt(a.Comuna),
      ingresadas: num(a.DenunciasRuidoIngresadas),
      terminadas: num(a.DenunciasRuidoTerminadas),
      fuente_url: CAPA,
    }]),
).values()];

await upsert('sma_denuncias_ruido', filas, 'comuna');
await registrarCarga({
  tabla: 'sma_denuncias_ruido', fuente: 'Denuncias de ruido ingresadas y terminadas, por comuna', organismo: 'SMA',
  fuente_url: CAPA, cobertura: 'Chile (por comuna)', filas: filas.length, script: 'scripts/cargar_sma_denuncias_ruido.mjs',
  notas: 'La capa no trae región: filtrar la RM por nombre de comuna.',
});
const top = [...filas].sort((a, b) => (b.ingresadas ?? 0) - (a.ingresadas ?? 0)).slice(0, 5).map((f) => `${f.comuna}: ${f.ingresadas}`);
console.log(`Cargadas ${filas.length} comunas. Más denuncias: ${top.join(', ')}`);
