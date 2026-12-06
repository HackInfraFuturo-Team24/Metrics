import type { Suggestion } from './suggestions'

// Each id is a conversation saved with «Compartir» (R2, compartidos/<id>.json) after running the case once; the prompt
// is what runs live if that conversation cannot be loaded.
export const DEMOS: Suggestion[] = [
  {
    category: 'listos',
    label: 'Evaluador ambiental: 2 torres de 20 pisos en Irarrázaval 5380',
    hint: 'Factibilidad según la norma, los proyectos parecidos que fracasaron cerca y los vecinos · al instante',
    prompt:
      'Soy evaluador ambiental y me encargaron registrar en el SEIA este proyecto: 2 torres de 20 pisos de uso mixto, unos 800 departamentos, oficinas y comercio en el primer piso y 3 subterráneos de estacionamientos; ingresaría por DIA, sin estudio de sombras. ¿Cuál es la factibilidad de que se apruebe y se construya en Av. Irarrázaval 5380, Ñuñoa? Cruza la norma del terreno, lo que les pasó a proyectos parecidos cerca y qué opinarían los vecinos. Simula con 150 agentes y 2 rondas.',
    demo: '01ccf583-3a13-406a-a6c2-01852b7d108b',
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
