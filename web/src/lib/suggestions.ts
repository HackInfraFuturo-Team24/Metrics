import { createServerFn } from '@tanstack/react-start'
import { listTables } from './catalog.server'
import { hasDatabase, readOnly } from './db.server'
import { availableSurveys } from './surveys.server'

export type Suggestion = { label: string; prompt: string }

const SURVEY_TOPICS: Record<string, [string, string]> = {
  CEP: [
    'Confianza en instituciones (CEP)',
    '¿Qué preguntó la CEP sobre confianza en instituciones y cómo respondieron?',
  ],
  ELSOC: [
    'Conflicto y cohesión (ELSOC)',
    '¿Qué preguntas de ELSOC hay sobre conflicto social y participación?',
  ],
  ENMA: ['Medio ambiente (ENMA)', '¿Qué preguntó la ENMA sobre el agua y cómo respondieron?'],
  ENUSC: [
    'Seguridad en el barrio (ENUSC)',
    '¿Qué tan seguros se sienten caminando solos por su barrio de noche según la ENUSC?',
  ],
  INJUV: [
    'Jóvenes y política (INJUV)',
    '¿Qué preguntó la INJUV a los jóvenes sobre política y qué respondieron?',
  ],
  CASEN: [
    'Ruido y contaminación en Quilicura (CASEN)',
    '¿Cuántas personas en Quilicura dicen presenciar ruido o contaminación del aire en su barrio según la CASEN, comparado con la RM?',
  ],
  EBS: [
    'Seguridad en plazas (EBS)',
    '¿Qué tan seguras se sienten las personas en plazas y parques según la Encuesta de Bienestar Social?',
  ],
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
      use: 'Comparación en corridas chicas, una llamada a la vez',
      status: key('VELUM_API_KEY') ? 'Conectado · simularPanel' : 'Falta VELUM_API_KEY',
      active: key('VELUM_API_KEY'),
    },
  ]
}

export const getHome = createServerFn({ method: 'GET' }).handler(async () => {
  const always: Suggestion = {
    label: 'Qué datos hay cargados',
    prompt: '¿Qué datos hay cargados ahora?',
  }
  if (!hasDatabase())
    return {
      connected: false,
      source: null,
      tables: 0,
      surveys: [],
      suggestions: [always],
      models: models(),
    }
  try {
    const [tables, surveys, [db]] = await Promise.all([
      listTables(),
      availableSurveys(),
      readOnly((sql) => sql<{ name: string }[]>`select current_database() as name`),
    ])
    const source =
      db?.name === 'postgres' ? 'Supabase' : `Postgres del equipo (${db?.name ?? 'sin nombre'})`
    const names = new Set(tables.map((t) => t.name))
    const suggestions: Suggestion[] = [always]
    if (names.has('seia_proyectos') && names.has('mineduc_colegios')) {
      suggestions.push({
        label: 'Data centers en Quilicura',
        prompt:
          'Busca los data centers con RCA en Quilicura y muéstrame qué hay a 2 km del más reciente: colegios, salud, subestaciones y zonificación.',
      })
    }
    if (names.has('casen_personas') && names.has('seia_proyectos')) {
      suggestions.unshift({
        label: '¿Qué pasa si se amplía el data center de Quilicura?',
        prompt:
          '¿Qué pasa si se amplía el data center PARAM de Quilicura? Simula cómo reaccionan los vecinos de Quilicura y cómo cambia su opinión al conversar entre ellos.',
      })
    }
    if (names.has('cep_respuestas')) {
      suggestions.push({
        label: 'Agentes sintéticos: SubQ vs Velum',
        prompt:
          'Simula con agentes sintéticos la confianza en Carabineros de la CEP (confianza_6_h): 20 agentes con SubQ y 5 con Velum, y compáralos con lo que respondieron esas personas.',
      })
    }
    if (names.has('dga_acuiferos')) {
      suggestions.push({
        label: 'Acuífero bajo Quilicura',
        prompt: '¿En qué acuífero cae el data center de Quilicura y en qué estado legal está?',
      })
    }
    if (names.has('consultas_ciudadanas')) {
      suggestions.push({
        label: 'Consultas ciudadanas reales',
        prompt: '¿Qué consultas ciudadanas municipales reales hay cargadas y cómo terminaron?',
      })
    }
    if (names.has('casos_conflicto_urbano')) {
      suggestions.push({
        label: 'Conflictos vecinales documentados',
        prompt: 'Muéstrame los casos documentados de conflicto vecinal por proyectos urbanos.',
      })
    }
    for (const survey of surveys) {
      const topic = SURVEY_TOPICS[survey]
      if (topic) suggestions.push({ label: topic[0], prompt: topic[1] })
    }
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
    return {
      connected: false,
      source: null,
      tables: 0,
      surveys: [],
      suggestions: [always],
      models: models(),
    }
  }
})
