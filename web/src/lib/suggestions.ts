import { createServerFn } from '@tanstack/react-start'
import { listTables } from './catalog.server'
import { hasDatabase, readOnly } from './db.server'
import { availableSurveys } from './surveys.server'

export type Category = 'listos' | 'simular' | 'gente' | 'territorio' | 'confianza'

export type Suggestion = {
  category: Category
  label: string
  hint: string
  prompt: string
  // A conversation already run and saved in R2, so the case opens at once instead of simulating again.
  demo?: string
}

const SURVEY_TOPICS: Record<string, Omit<Suggestion, 'category'>> = {
  CEP: {
    label: '¿En quién confía la gente?',
    hint: 'Respuestas reales ponderadas · CEP',
    prompt: '¿Qué preguntó la CEP sobre confianza en instituciones y cómo respondieron?',
  },
  ELSOC: {
    label: '¿Cómo se vive el conflicto social?',
    hint: 'Preguntas sobre cohesión y participación · ELSOC',
    prompt: '¿Qué preguntas de ELSOC hay sobre conflicto social y participación?',
  },
  ENMA: {
    label: '¿Cuánto preocupa el agua?',
    hint: 'Respuestas reales ponderadas · ENMA',
    prompt: '¿Qué preguntó la ENMA sobre el agua y cómo respondieron?',
  },
  ENUSC: {
    label: '¿Da miedo caminar de noche?',
    hint: 'Percepción de seguridad en el barrio · ENUSC',
    prompt: '¿Qué tan seguros se sienten caminando solos por su barrio de noche según la ENUSC?',
  },
  INJUV: {
    label: '¿Qué piensan los jóvenes de la política?',
    hint: 'Respuestas de jóvenes · INJUV',
    prompt: '¿Qué preguntó la INJUV a los jóvenes sobre política y qué respondieron?',
  },
  CASEN: {
    label: '¿Hay más ruido en Quilicura que en la RM?',
    hint: 'Quilicura comparada con la RM · CASEN',
    prompt:
      '¿Cuántas personas en Quilicura dicen presenciar ruido o contaminación del aire en su barrio según la CASEN, comparado con la RM?',
  },
  EBS: {
    label: '¿Son seguras las plazas?',
    hint: 'Percepción en plazas y parques · EBS',
    prompt:
      '¿Qué tan seguras se sienten las personas en plazas y parques según la Encuesta de Bienestar Social?',
  },
}

export type ModelInfo = {
  id: 'haiku' | 'subq' | 'velum'
  name: string
  use: string
  status: string
  active: boolean
}

const key = (name: string) => Boolean(process.env[name])

function models(): ModelInfo[] {
  return [
    {
      id: 'haiku',
      name: 'Claude Haiku 5.5',
      use: 'Chat: responde y llama a las herramientas en vivo',
      status: key('ANTHROPIC_API_KEY') ? 'En uso' : 'Falta ANTHROPIC_API_KEY',
      active: key('ANTHROPIC_API_KEY'),
    },
    {
      id: 'subq',
      name: 'SubQ Snap',
      use: 'Agentes: eligen alternativa en encuestas y validación',
      status: key('SUBQ_API_KEY') ? 'Conectado · simularPanel' : 'Falta SUBQ_API_KEY',
      active: key('SUBQ_API_KEY'),
    },
    {
      id: 'velum',
      name: 'Velum',
      use: 'Agentes sin costo, con probabilidades: simularPanel, simularProyecto y validación',
      status: key('VELUM_API_KEY') ? 'Conectado · 360 llamadas/min' : 'Falta VELUM_API_KEY',
      active: key('VELUM_API_KEY'),
    },
  ]
}

export const getHome = createServerFn({ method: 'GET' }).handler(async () => {
  const empty = {
    connected: false,
    source: null,
    tables: 0,
    surveys: [] as string[],
    suggestions: [] as Suggestion[],
    models: models(),
  }
  if (!hasDatabase()) return empty
  try {
    const [tables, surveys, [db]] = await Promise.all([
      listTables(),
      availableSurveys(),
      readOnly((sql) => sql<{ name: string }[]>`select current_database() as name`),
    ])
    const source =
      db?.name === 'postgres' ? 'Supabase' : `Postgres del equipo (${db?.name ?? 'sin nombre'})`
    const names = new Set(tables.map((t) => t.name))
    const suggestions: Suggestion[] = []
    const add = (when: boolean, s: Suggestion) => when && suggestions.push(s)
    const people = names.has('casen_personas') && names.has('censo_manzanas')
    add(people, {
      category: 'simular',
      label: '¿Y si el MUT suma 20 pisos?',
      hint: 'Mapa por distancia y razones de cada vecino',
      prompt:
        '¿Qué pasa si agrego 20 pisos al MUT? Simula a quienes viven al frente, en el barrio, en el resto de la comuna y en Puente Alto.',
    })
    add(people, {
      category: 'simular',
      label: '¿Y si el pasaje del Metro sube $200?',
      hint: 'Quién lo paga y quién cambia de medio, con respaldo de encuesta',
      prompt: '¿Qué pasa si sube 200 pesos el pasaje del Metro?',
    })
    add(people && names.has('seia_proyectos'), {
      category: 'simular',
      label: '¿Y si se amplía el data center de Quilicura?',
      hint: 'Postura por anillo: agua, ruido y confianza en empresas',
      prompt:
        '¿Qué pasa si se amplía el data center PARAM de Quilicura? Simula cómo reaccionan los vecinos de Quilicura y cómo cambia su opinión al conversar entre ellos.',
    })
    for (const survey of surveys) {
      const topic = SURVEY_TOPICS[survey]
      if (topic) suggestions.push({ category: 'gente', ...topic })
    }
    add(names.has('seia_proyectos') && names.has('mineduc_colegios'), {
      category: 'territorio',
      label: '¿Qué rodea al data center más nuevo?',
      hint: 'Colegios, salud y subestaciones a 2 km, con zonificación',
      prompt:
        'Busca los data centers con RCA en Quilicura y muéstrame qué hay a 2 km del más reciente: colegios, salud, subestaciones y zonificación.',
    })
    add(names.has('dga_acuiferos'), {
      category: 'territorio',
      label: '¿De qué acuífero sale el agua de Quilicura?',
      hint: 'Acuífero y su estado legal · DGA',
      prompt: '¿En qué acuífero cae el data center de Quilicura y en qué estado legal está?',
    })
    add(names.has('casos_conflicto_urbano'), {
      category: 'territorio',
      label: '¿Cuándo un proyecto terminó en conflicto?',
      hint: 'Casos reales con resultado y fuente',
      prompt: 'Muéstrame los casos documentados de conflicto vecinal por proyectos urbanos.',
    })
    add(names.has('consultas_ciudadanas'), {
      category: 'confianza',
      label: '¿Acierta el simulador con votaciones reales?',
      hint: 'Aciertos en cinco votaciones vecinales de Santiago',
      prompt:
        '¿Qué tan bien predice el simulador? Valídalo con las consultas y votaciones vecinales reales.',
    })
    add(names.has('consultas_ciudadanas'), {
      category: 'confianza',
      label: '¿Cómo terminaron las consultas municipales?',
      hint: 'Votos reales por comuna',
      prompt: '¿Qué consultas ciudadanas municipales reales hay cargadas y cómo terminaron?',
    })
    add(names.has('cep_respuestas'), {
      category: 'confianza',
      label: '¿Qué modelo imita mejor a la gente?',
      hint: 'SubQ y Velum contra respuestas reales de la CEP',
      prompt:
        'Simula con agentes sintéticos la confianza en Carabineros de la CEP (confianza_6_h): 20 agentes con SubQ y 20 con Velum, y compáralos con lo que respondieron esas personas.',
    })
    return {
      connected: true,
      source,
      tables: tables.length,
      surveys,
      suggestions,
      models: models(),
    }
  } catch (error) {
    console.error('getHome', error)
    return empty
  }
})
