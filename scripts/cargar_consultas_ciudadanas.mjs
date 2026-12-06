// Consultas ciudadanas municipales reales (2022 en adelante).
// Puente Alto 2026: "¿Qué se debería hacer con el comercio ambulante en la Plaza de Puente Alto?"
// Fuente: Portal de Datos Abiertos de la Municipalidad de Puente Alto (licencia PDDL).
// Para agregar otra consulta: sumar un objeto a CONSULTAS con sus archivos.
// Uso: node scripts/cargar_consultas_ciudadanas.mjs
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';

const PORTAL = 'https://datos.mpuentealto.cl/datasets/';
const CONSULTAS = [
  {
    id: 'puente-alto-2026-comercio-ambulante-plaza',
    comuna: 'Puente Alto',
    organismo: 'Municipalidad de Puente Alto',
    pregunta: '¿Qué se debería hacer con el comercio ambulante en la Plaza de Puente Alto?',
    alternativas: ['Mantenerlo', 'Regularlo', 'Retirarlo'],
    fecha_inicio: '2026-01-19',
    fecha_termino: '2026-01-31',
    mecanismo: 'Online con ClaveÚnica en mpuentealto.cl o presencial en centros municipales (Plan de Recuperación de Espacios Públicos)',
    fuente_url: 'https://www.mpuentealto.cl/consulta-ciudadana-2026/',
    notas: 'Resultados por perfil de participantes (no hay cruce de respuesta por segmento). Sectores = 6 sectores antiguos de la comuna.',
    archivos: {
      respuesta: '200718-que-se-deberia-hacer-con-el-comercio-ambulante-en-la-plaza-de-puente-alto',
      genero: '200721-consulta-seguridad-genero',
      rango_etario: '200723-consulta-seguridad-rango-etario',
      nivel_educacional: '200734-consulta-seguridad-nivel-educacional',
      sector: '200766-consulta-seguridad-sector-comunal',
    },
  },
];

await revisarFuente({ tabla: 'consultas_ciudadanas', fuente_url: PORTAL });

// Los archivos vienen en UTF-8 o Latin-1 según el caso.
const texto = (buf) => {
  const utf8 = new TextDecoder('utf-8').decode(buf);
  return utf8.includes('�') ? new TextDecoder('latin1').decode(buf) : utf8;
};

const consultas = [], resultados = [];
for (const c of CONSULTAS) {
  let total = null, ganadora = null;
  for (const [dimension, archivo] of Object.entries(c.archivos)) {
    const url = `${PORTAL}${archivo}.download/`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
    const filas = texto(new Uint8Array(await res.arrayBuffer()))
      .split(/\r?\n/).slice(1).map((l) => l.split(';')).filter((f) => f[0]?.trim() && f[1]?.trim());
    const tot = Number(filas.find((f) => /total/i.test(f[0]))?.[1]);
    for (const [cat, n] of filas.filter((f) => !/total/i.test(f[0]))) {
      const cantidad = Number(n);
      resultados.push({
        consulta_id: c.id, dimension, categoria: cat.trim(), cantidad,
        porcentaje: tot ? Math.round((cantidad / tot) * 1000) / 10 : null, fuente_url: url,
      });
      if (dimension === 'respuesta' && (!ganadora || cantidad > ganadora.cantidad)) ganadora = { cat: cat.trim(), cantidad };
    }
    if (dimension === 'respuesta') total = tot;
  }
  const { archivos, ...meta } = c;
  consultas.push({
    ...meta, participantes: total,
    resultado: ganadora && total ? `Ganó "${ganadora.cat}" con ${Math.round((ganadora.cantidad / total) * 1000) / 10}% (${ganadora.cantidad} de ${total})` : null,
  });
}

await upsert('consultas_ciudadanas', consultas, 'id');
await upsert('consultas_ciudadanas_resultados', resultados, 'consulta_id,dimension,categoria');
await registrarCarga({
  tabla: 'consultas_ciudadanas', fuente: 'Consultas ciudadanas municipales (2022+)', organismo: 'Municipalidades (Puente Alto)',
  fuente_url: PORTAL, cobertura: 'Región Metropolitana', filas: consultas.length, script: 'scripts/cargar_consultas_ciudadanas.mjs',
  notas: 'Resultados agregados en consultas_ciudadanas_resultados. Agregar nuevas consultas en el script.',
});
console.log(`Cargadas ${consultas.length} consultas y ${resultados.length} filas de resultados.`, consultas.map((c) => c.resultado));
