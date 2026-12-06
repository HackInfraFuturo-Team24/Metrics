import type { Suggestion } from './suggestions'

// Each id is a conversation saved with «Compartir» (R2, compartidos/<id>.json) after running the case once; the prompt
// is what runs live if that conversation cannot be loaded.
export const DEMOS: Suggestion[] = [
  {
    category: 'listos',
    label: 'Arrendar en Eco Egaña, Av. Irarrázaval 5631',
    hint: 'Etapa del edificio animada, su historia con fechas y qué opinan los vecinos · al instante',
    prompt:
      'Me interesa arrendar en el edificio de Av. Irarrázaval 5631, Ñuñoa (Eco Egaña, de Fundamenta). ¿En qué etapa está, qué le ha pasado y qué opinan los vecinos? Simula con 150 agentes y 2 rondas.',
    demo: '248eb939-9d44-42c5-9c7c-dd1ef9af66ca',
  },
  {
    category: 'listos',
    label: 'Renovación del Barrio El Aguilucho, Providencia',
    hint: 'Mantener 3 pisos o subir a 5: vecinos cerca contra el resto de la comuna · al instante',
    prompt:
      '¿Qué pasa con la renovación del Barrio El Aguilucho en Providencia (lat -33.4429, lon -70.5966)? Ficha del plano (Imagen Objetivo, Modificación N°7 al Plan Regulador): hoy el barrio tiene casas de 1 y 2 pisos y una altura máxima de 3 pisos en edificación continua. La alternativa de cambio sube la altura a 5 pisos en casi todo el barrio, con densidad de 195 a 260 viviendas por hectárea, lo que exige fusionar 3 o más predios por edificio. Simula con 150 agentes y 2 rondas cómo reaccionan los vecinos con estas alternativas exactas: Mantener la altura máxima permitida de 3 pisos, Aumentar la altura máxima permitida de 3 a 5 pisos. No busques ni uses resultados de votaciones o consultas reales sobre este barrio. Compara los que viven cerca con el resto de la comuna.',
    demo: '66dc4810-9fc4-47cd-83e9-919c76aed3e4',
  },
  {
    category: 'listos',
    label: 'Tres plazas para un sitio eriazo en Macul',
    hint: 'Ilustración de cada alternativa y cuál prefieren 150 vecinos · al instante',
    prompt:
      'En el sitio eriazo de Avenida Macul con Rodrigo de Araya, en Macul, se puede hacer una de tres plazas: A) juegos infantiles con toldo y bancas; B) cancha de fútbol y máquinas de ejercicio; C) parque con árboles, pileta y luminarias. Ilustra cada alternativa y simula con 150 agentes y 2 rondas cuál prefieren los vecinos.',
    demo: '1453c301-0fb1-4c58-9b56-1fa7c45b9d2f',
  },
  {
    category: 'listos',
    label: '¿Y si el pasaje sube $200 en Puente Alto?',
    hint: 'Quién lo paga y quién cambia de opinión al conversar · al instante',
    prompt:
      'Simula con 150 agentes y 2 rondas: ¿qué pasa si el pasaje de micro y Metro sube $200 para los vecinos de la Plaza de Puente Alto? Quiero ver quién lo paga y quién cambia de opinión al conversar.',
    demo: '8bebfd6c-4350-429b-9d21-533ee429f4be',
  },
  {
    category: 'listos',
    label: '¿Y si cierran la Línea 1 un día?',
    hint: 'Quién se queda sin cómo moverse en Las Rejas y qué opina · al instante',
    prompt:
      'Simula con 150 agentes y 2 rondas: ¿qué pasa si cierran la Línea 1 del Metro un día hábil completo, para los vecinos de la estación Las Rejas en Estación Central? Quiero ver quién se queda sin cómo moverse y qué opinan.',
    demo: '10245bd4-98de-4f2e-b2b0-e9e9fe64cdc9',
  },
]
