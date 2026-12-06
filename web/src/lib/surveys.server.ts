import type postgres from 'postgres'
import { listTables } from './catalog.server'

export const SURVEY_NAMES = [
  'CEP',
  'ELSOC',
  'ENMA',
  'ENUSC',
  'INJUV',
  'CASEN',
  'EBS',
  'ENCAVI',
  'MINVU_EP',
  'UDP',
] as const
export type SurveyName = (typeof SURVEY_NAMES)[number]

type Survey = {
  variables: string
  edition: 'encuesta' | 'anio' | null
  editionPrefix?: string
  responses: string | null
  hasComuna: boolean
}

export const SURVEYS: Record<SurveyName, Survey> = {
  CEP: {
    variables: 'cep_variables',
    edition: 'encuesta',
    editionPrefix: 'N°',
    responses: 'cep_respuestas',
    hasComuna: false,
  },
  ELSOC: { variables: 'elsoc_variables', edition: null, responses: null, hasComuna: false },
  ENMA: {
    variables: 'enma_variables',
    edition: 'anio',
    responses: 'enma_respuestas',
    hasComuna: true,
  },
  ENUSC: {
    variables: 'enusc_variables',
    edition: 'anio',
    responses: 'enusc_respuestas',
    hasComuna: true,
  },
  INJUV: {
    variables: 'injuv_variables',
    edition: 'anio',
    responses: 'injuv_respuestas',
    hasComuna: true,
  },
  CASEN: {
    variables: 'casen_variables',
    edition: 'anio',
    responses: 'casen_personas',
    hasComuna: true,
  },
  EBS: { variables: 'ebs_variables', edition: 'anio', responses: 'ebs_personas', hasComuna: false },
  ENCAVI: {
    variables: 'encavi_variables',
    edition: 'anio',
    responses: 'encavi_personas',
    hasComuna: true,
  },
  MINVU_EP: {
    variables: 'minvu_espacio_publico_variables',
    edition: null,
    responses: 'minvu_espacio_publico_respuestas',
    hasComuna: false,
  },
  UDP: {
    variables: 'udp_variables',
    edition: 'encuesta',
    responses: 'udp_respuestas',
    hasComuna: false,
  },
}

export async function availableSurveys(): Promise<SurveyName[]> {
  const names = new Set(
    (await listTables()).filter((t) => t.schema === 'public').map((t) => t.name),
  )
  return SURVEY_NAMES.filter((name) => names.has(SURVEYS[name].variables))
}

export function questionsUnion(sql: postgres.TransactionSql, surveys: SurveyName[]) {
  const parts = surveys.map((name) => {
    const s = SURVEYS[name]
    if (name === 'ELSOC') {
      return sql`
        select 'ELSOC'::text as encuesta, array_to_string(olas, ', ') as edicion, variable,
               concat_ws(' — ', pregunta, item) as pregunta, etiquetas, null::text as tabla_respuestas, fuente_url
        from public.elsoc_variables`
    }
    const edition = s.edition
      ? sql`${s.editionPrefix ?? ''} || ${sql(s.edition)}::text`
      : sql`null::text`
    return sql`
      select ${name}::text as encuesta, ${edition} as edicion, variable, pregunta, etiquetas,
             ${s.responses}::text as tabla_respuestas, fuente_url
      from public.${sql(s.variables)}`
  })
  return parts.reduce((all, part) => sql`${all} union all ${part}`)
}
