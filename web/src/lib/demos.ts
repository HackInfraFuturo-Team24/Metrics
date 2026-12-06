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
