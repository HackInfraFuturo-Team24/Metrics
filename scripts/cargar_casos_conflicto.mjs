// Casos reales de reacción vecinal a malls y proyectos en plazas/parques de Santiago.
// Curado a mano desde prensa y universidades (cada caso guarda sus fuentes). Sirve para VALIDAR el simulador:
// ¿el simulador predice un rechazo parecido al que hubo en la realidad?
// Uso: node scripts/cargar_casos_conflicto.mjs
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';

const ID_FUENTE = 'curado:casos_conflicto_urbano';
await revisarFuente({ tabla: 'casos_conflicto_urbano', fuente_url: ID_FUENTE });

const casos = [
  {
    id: 'jardines-de-colon-2010',
    caso: 'Centro comercial "Jardines de Colón" (Martín de Zamora con Cristóbal Colón)',
    comuna: 'Las Condes', anio: 2010, tipo_proyecto: 'mall', que_afecta: 'barrio residencial; terreno del ex colegio Nuestra Señora del Pilar (uso de suelo educacional/cultural)',
    promotor: 'Cencosud', mecanismo: 'consulta ciudadana municipal no vinculante (vecinos del entorno)',
    votantes: 1579, padron: 4000, pct_rechazo: 65.67, pct_apoyo: 34.33,
    argumentos_contra: ['escala del proyecto ("monstruosa") en barrio residencial', 'congestión en vías colectoras ya saturadas (Colón, Martín de Zamora)', 'pérdida de vida de barrio', 'uso de suelo del terreno no permitía comercio'],
    argumentos_favor: ['lugar de encuentro y comodidad para compras y trámites (mayoritariamente adultos mayores)', 'áreas verdes incluidas en el proyecto'],
    resultado: 'Rechazado; la municipalidad acató y el proyecto no se construyó durante esa administración. Los vecinos proponían un strip center a escala vecinal.',
    fuentes: [
      'https://www.biobiochile.cl/noticias/2010/06/06/gana-el-no-en-plebiscito-que-definia-la-construccion-de-un-mall-en-las-condes.shtml',
      'https://radio.uchile.cl/2010/06/07/amplio-rechazo-de-la-comunidad-a-la-construccion-de-centro-comercial-en-las-condes/',
      'https://latinno.net/es/case/4098/',
      'https://www.latercera.com/diario-impreso/vecinos-de-martin-de-zamora-que-rechazaron-mall-ahora-se-oponen-a-antenas-de-celulares/',
    ],
    notas: 'Padrón aproximado (~4.000). Las fuentes reportan entre 1.579 y "más de 1.600" votantes.',
  },
  {
    id: 'parque-los-dominicos-2011',
    caso: 'Plan Maestro Parque Los Dominicos (mercado gourmet, locales comerciales, estacionamientos subterráneos y enrejado)',
    comuna: 'Las Condes', anio: 2011, tipo_proyecto: 'comercio en parque', que_afecta: 'parque y espacio público frente a la Iglesia Los Dominicos (Monumento Nacional)',
    promotor: 'Municipalidad de Las Condes', mecanismo: 'votación vecinal convocada por la municipalidad',
    votantes: 5000, padron: null, pct_rechazo: 81, pct_apoyo: 19,
    argumentos_contra: ['"No al cemento": más superficie pavimentada en el parque', '"No al comercio": mercado y locales dentro del parque', '"No a las rejas": enrejar el parque', 'proyecto hecho sin participación previa de los vecinos'],
    argumentos_favor: [],
    resultado: 'Rechazado por amplia mayoría.',
    fuentes: ['https://uchile.cl/noticias/74024/una-vez-mas-ciudadania-dice-no-a-plan-maestro-parque-los-dominicos'],
    notas: 'La fuente dice "más de 5.000" votantes; pct_apoyo se infiere como el complemento del 81% de rechazo.',
  },
  {
    id: 'mall-vivo-nunoa-2017',
    caso: 'Mall Vivo Santiago (Vicuña Mackenna con Carlos Dittborn): mall de 6 pisos, 2 torres de 22 pisos y oficinas',
    comuna: 'Ñuñoa', anio: 2017, tipo_proyecto: 'mall', que_afecta: 'Villa La Portada y barrios del sur poniente de Ñuñoa, Matta Sur y San Joaquín',
    promotor: 'Vivo Corp. / Inmobiliaria Puente', mecanismo: 'encuesta de la junta de vecinos de Villa La Portada (68% de participación) y declaración de organizaciones de 3 comunas',
    votantes: null, padron: 220, pct_rechazo: null, pct_apoyo: null,
    argumentos_contra: ['pérdida de calidad de vida de barrio', 'aumento de la delincuencia por población flotante', 'presión sobre agua potable y alcantarillado', 'autos estacionados en las calles de la villa', 'daño al comercio local', 'sombra: pérdida de horas de sol', 'congestión y contaminación acústica y visual', 'evaluación ambiental fraccionada (DIA en vez de EIA)'],
    argumentos_favor: [],
    resultado: 'Fuerte rechazo vecinal; se rechazó la solicitud de participación ciudadana ante el SEA.',
    fuentes: [
      'https://revistaentorno.cl/no-al-mall-vivo/',
      'https://www.biobiochile.cl/noticias/nacional/region-metropolitana/2017/10/24/mall-vivo-santiago-vecinos-de-nunoa-santiago-y-san-joaquin-rechazan-el-mega-proyecto.shtml',
      'https://archivo.elclarin.cl/2017/10/23/organizaciones-de-nunoa-santiago-y-san-joaquin-rechazan-la-construccion-de-mall-vivo-santiago/',
    ],
    notas: 'La villa tiene 220 casas; participó el 68% y "la mayoría" votó NO (la fuente no da el porcentaje exacto).',
  },
  {
    id: 'mall-plaza-egana-2011',
    caso: 'Mall Plaza Egaña (Ossa con Larraín): 120.000 m2, 13 pisos, 3.000 estacionamientos',
    comuna: 'La Reina', anio: 2011, tipo_proyecto: 'mall', que_afecta: 'acceso principal a una comuna residencial ("pulmón verde")',
    promotor: 'Grupo Plaza', mecanismo: 'oposición de la Coordinadora Vecinal de La Reina y reclamos ante la autoridad ambiental',
    votantes: null, padron: null, pct_rechazo: null, pct_apoyo: null,
    argumentos_contra: ['pasa de mall comunal a hipermall para 500-600 mil personas', 'congestión en Ossa y Larraín', 'muerte del comercio detallista y pérdida de empleos locales', 'pérdida de la identidad residencial de la comuna', 'baja del valor de las propiedades cercanas', 'evaluación con DIA y no con EIA'],
    argumentos_favor: ['el proyecto incluía áreas verdes, biblioteca y centro médico'],
    resultado: 'Oposición vecinal documentada en 2011.',
    fuentes: ['https://www.defendamoslaciudad.cl/noticias/item/1663-mall-en-plaza-egana-vecinos-se-oponen-a-su-construccion'],
    notas: null,
  },
  {
    id: 'parque-araucano-2012',
    caso: 'Centro comercial subterráneo en el Parque Araucano (aprobado como parque acuático)',
    comuna: 'Las Condes', anio: 2012, tipo_proyecto: 'centro comercial en parque', que_afecta: 'Parque Araucano (circuito de trote dividido en dos)',
    promotor: 'Municipalidad de Las Condes (concesión)', mecanismo: 'protesta de seis juntas de vecinos y presentación a Contraloría',
    votantes: null, padron: null, pct_rechazo: null, pct_apoyo: null,
    argumentos_contra: ['construcción comercial en un parque (los parques son para deporte y esparcimiento)', 'el proyecto creció de 1.500 a más de 40.000 m2 sin aprobación del Concejo', 'el parque quedó "cortado por la mitad"'],
    argumentos_favor: [],
    resultado: 'Protesta vecinal documentada a días de su inauguración (abril 2012).',
    fuentes: ['https://defendamoslaciudad.cl/noticias/item/1916-vecinos-de-las-condes-protestan-contra-centro-comercial-que-se-construye-en-parque-araucano--'],
    notas: null,
  },
].map((c) => ({ lat: null, lon: null, ...c }));

await upsert('casos_conflicto_urbano', casos, 'id');
await registrarCarga({
  tabla: 'casos_conflicto_urbano', fuente: 'Casos de reacción vecinal a malls y comercio en parques de Santiago (curado a mano)',
  organismo: 'Prensa y universidades (ver columna fuentes)', fuente_url: ID_FUENTE, cobertura: 'Región Metropolitana',
  filas: casos.length, script: 'scripts/cargar_casos_conflicto.mjs',
  notas: 'Cada fila trae sus URLs de origen. Agregar casos nuevos en el script para no duplicar.',
});
console.log(`Cargados ${casos.length} casos de conflicto urbano.`);
