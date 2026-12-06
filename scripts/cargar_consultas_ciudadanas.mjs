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

// Consultas cuyos resultados se transcriben desde la publicación oficial (sin archivo descargable).
// resultados: [dimension, categoria, cantidad]; los porcentajes se calculan sobre el total de cada dimensión.
const TRANSCRITAS = [
  {
    id: 'la-reina-2024-nuevo-parque',
    comuna: 'La Reina', organismo: 'Municipalidad de La Reina',
    pregunta: 'Gran Consulta Comunal: Un Nuevo Parque para La Reina (concurso de ideas: elegir entre tres propuestas de diseño)',
    alternativas: ['Propuesta A', 'Propuesta B', 'Propuesta C'],
    fecha_inicio: null, fecha_termino: '2024-08-26',
    mecanismo: 'Votación online en participalareina.cl (padrón comunal)',
    fuente_url: 'https://participalareina.cl/polls/4',
    notas: 'Terreno abandonado (foco de delincuencia y consumo) comprado por el municipio para un parque. Participó el 8,99% del padrón. Un año antes (sept. 2023) una consulta digital previa con 8.233 personas priorizó conceptos como "seguridad" y "naturaleza" (fuente: evoting.com, sin cifras por concepto).',
    resultados: [['respuesta', 'Propuesta A', 2558], ['respuesta', 'Propuesta B', 3355], ['respuesta', 'Propuesta C', 2833]],
  },
  {
    id: 'providencia-anfiteatro-parque-bustamante',
    comuna: 'Providencia', organismo: 'Municipalidad de Providencia',
    pregunta: 'Considerando que el sector del Parque Bustamante entre Bilbao, Ramón Carnicer y General Bustamante será remodelado, ¿preferiría que el anfiteatro (escenario, concha acústica) se mantenga o sea retirado?',
    alternativas: ['Se mantenga', 'Sea retirado'],
    fecha_inicio: null, fecha_termino: null,
    mecanismo: 'Votación presencial no vinculante (insumo para el Concejo Municipal)',
    fuente_url: 'https://www.providencia.cl/provi/explora/noticias/municipalidad/informamos-los-resultados-de-la-consulta-ciudadana-por-el-anfiteatro-del',
    participantes: 215,
    notas: 'La fuente dice "sábado 28 de mayo" sin indicar el año. Las dos alternativas suman 209 votos aunque la fuente informa 213 válidos. Motivo: externalidades negativas por uso irregular del anfiteatro. 215 votos totales (213 válidos, 2 blancos). Segunda pregunta (máx. 2 usos) en la dimensión usos_deseados.',
    resultados: [
      ['respuesta', 'Se mantenga', 124], ['respuesta', 'Sea retirado', 85],
      ['usos_deseados', 'Zona de exposiciones y ferias', 110], ['usos_deseados', 'Espacios para estar y compartir', 59],
      ['usos_deseados', 'Zona de juegos para niños', 57], ['usos_deseados', 'Zona de mascotas', 49],
      ['usos_deseados', 'Otra', 32], ['usos_deseados', 'Zona de ejercicios', 24],
    ],
  },
  {
    id: 'providencia-barrio-el-aguilucho-altura',
    comuna: 'Providencia', organismo: 'Municipalidad de Providencia',
    pregunta: '¿Qué opción es la que mejor representa su visión para una renovación del Barrio El Aguilucho? (Modificación N°7 al Plan Regulador Comunal)',
    alternativas: ['Mantener la altura máxima permitida de 3 pisos', 'Aumentar la altura máxima permitida de 3 a 5 pisos'],
    fecha_inicio: null, fecha_termino: null,
    mecanismo: 'Votación presencial no vinculante en cinco puntos, acta validada por notario',
    fuente_url: 'https://providencia.cl/provi/explora/noticias/municipalidad/soyparte-resultados-consulta-ciudadana-barrio-el-aguilucho',
    participantes: 228,
    notas: 'La fuente dice "sábado 25" sin mes ni año. 228 votos totales (227 válidos, 1 nulo). Caso de densificación: los vecinos prefirieron no aumentar la altura.',
    resultados: [['respuesta', 'Mantener la altura máxima permitida de 3 pisos', 165], ['respuesta', 'Aumentar la altura máxima permitida de 3 a 5 pisos', 62]],
  },
  {
    id: 'renca-2025-proyectos-renca-ciudad',
    comuna: 'Renca', organismo: 'Municipalidad de Renca (con Corporación Ciudades)',
    pregunta: 'Consulta Renca Ciudad: de estos proyectos, ¿cuáles considera más importantes para el futuro de Renca? (elegir entre 3 y 5)',
    alternativas: null,
    fecha_inicio: '2025-01-07', fecha_termino: '2025-01-19',
    mecanismo: 'Online y presencial (CESFAM, CESCOF, salas de bienestar comunitario), selección múltiple',
    fuente_url: 'https://corporacionciudades.cl/wp-content/uploads/2025/07/CC_InformeRenca-03.pdf',
    notas: '3.165 respuestas. Votos agrupados por temática (cada dimensión es una temática; el % es sobre los votos de esa temática). Destacan luminarias en plazas, ejes y paraderos, y televigilancia en seguridad.',
    participantes: 3165,
    resultados: [
      ['medio_ambiente', 'Paneles solares en viviendas', 2290], ['medio_ambiente', 'Solución permanente ante perros callejeros', 1941],
      ['medio_ambiente', 'Plan Maestro del Agua', 1310], ['medio_ambiente', 'Riego con aguas grises', 1169],
      ['medio_ambiente', 'Recuperación humedal urbano Río Mapocho', 1108],
      ['equipamiento_urbano', 'Centro de diálisis', 1655], ['equipamiento_urbano', 'Mejoramiento calle Balmaceda', 1336],
      ['equipamiento_urbano', 'Boulevard acceso Cerros de Renca', 1083], ['equipamiento_urbano', 'Piscina municipal temperada', 1044],
      ['equipamiento_urbano', 'Nuevos centros urbanos', 881], ['equipamiento_urbano', 'Plazas a 15 minutos', 831],
      ['bienestar_inclusion', 'Vivienda para adultos mayores', 1891], ['bienestar_inclusion', 'Accesibilidad universal en veredas y calles', 1700],
      ['bienestar_inclusion', 'Centro de encuentro para adultos mayores', 1111],
      ['seguridad', 'Luminarias en plazas, ejes y paraderos', 2228], ['seguridad', 'Sistema interconectado de televigilancia', 2118],
      ['cultura_innovacion', 'Campus de innovación y emprendimiento', 895], ['cultura_innovacion', 'Centro cultural', 893],
      ['cultura_innovacion', 'Rutas patrimoniales', 564], ['cultura_innovacion', 'Librería móvil', 396],
    ],
  },
];

const consultas = [], resultados = [];
for (const c of TRANSCRITAS) {
  const { resultados: res, participantes, ...meta } = c;
  const totales = {};
  for (const [d, , n] of res) totales[d] = (totales[d] ?? 0) + n;
  for (const [dimension, categoria, cantidad] of res) {
    resultados.push({
      consulta_id: c.id, dimension, categoria, cantidad,
      porcentaje: Math.round((cantidad / totales[dimension]) * 1000) / 10, fuente_url: c.fuente_url,
    });
  }
  const resp = res.filter(([d]) => d === 'respuesta');
  const top = resp.sort((a, b) => b[2] - a[2])[0];
  consultas.push({
    ...meta,
    participantes: participantes ?? totales.respuesta ?? null,
    resultado: top ? `Ganó "${top[1]}" con ${Math.round((top[2] / totales.respuesta) * 1000) / 10}% (${top[2]} de ${totales.respuesta} votos entre las alternativas)` : 'Selección múltiple: ver resultados por temática',
  });
}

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
  tabla: 'consultas_ciudadanas', fuente: 'Consultas ciudadanas municipales', organismo: 'Municipalidades (Puente Alto, La Reina, Providencia, Renca)',
  fuente_url: PORTAL, cobertura: 'Región Metropolitana', filas: consultas.length, script: 'scripts/cargar_consultas_ciudadanas.mjs',
  notas: 'Puente Alto desde su portal de datos abiertos; La Reina, Providencia y Renca transcritas de la publicación oficial (URL en cada fila). Resultados en consultas_ciudadanas_resultados. Agregar nuevas consultas en el script.',
});
console.log(`Cargadas ${consultas.length} consultas y ${resultados.length} filas de resultados.`, consultas.map((c) => c.resultado));
