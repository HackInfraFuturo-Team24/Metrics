import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type SurveyMeta = {
  code: string
  name: string
  org: string
  coverage: string
  focus: string
}

const SURVEY_META: Record<string, SurveyMeta> = {
  CEP: {
    code: 'CEP',
    name: 'Estudio Nacional de Opinión Pública',
    org: 'Centro de Estudios Públicos',
    coverage: 'Olas 93–96 (2025–2026) · RM',
    focus: 'Confianza en instituciones, prioridades país, evaluación pública e identidad política.',
  },
  ELSOC: {
    code: 'ELSOC',
    name: 'Estudio Longitudinal Social de Chile',
    org: 'COES',
    coverage: 'Panel 2016–2023 · Chile',
    focus: 'Cohesión barrial, conflicto social, confianza y participación ciudadana.',
  },
  ENMA: {
    code: 'ENMA',
    name: 'Encuesta Nacional de Medio Ambiente',
    org: 'Ministerio del Medio Ambiente · DESUC-UC',
    coverage: '2018 · 50 comunas RM',
    focus: 'Problemas ambientales, agua, contaminación, transporte habitual y cambio climático.',
  },
  ENUSC: {
    code: 'ENUSC',
    name: 'Encuesta Nacional Urbana de Seguridad Ciudadana',
    org: 'INE',
    coverage: '2024–2025 · 42 comunas RM',
    focus: 'Percepción de seguridad en plazas, barrios y comercio; desórdenes en el entorno.',
  },
  INJUV: {
    code: 'INJUV',
    name: 'Encuesta Nacional de Juventudes',
    org: 'INJUV',
    coverage: '2025 · 41 comunas RM',
    focus: 'Jóvenes 15–29 y adultos 30–59: confianza, organizaciones y participación en consultas.',
  },
  CASEN: {
    code: 'CASEN',
    name: 'Encuesta de Caracterización Socioeconómica Nacional',
    org: 'Ministerio de Desarrollo Social y Familia',
    coverage: '2024 · 52 comunas RM',
    focus:
      'Ingresos, educación, trabajo, salud y problemas de entorno (ruido, basura, transporte).',
  },
  EBS: {
    code: 'EBS',
    name: 'Encuesta de Bienestar Social',
    org: 'Ministerio de Desarrollo Social y Familia',
    coverage: '2023 · RM',
    focus: 'Uso y seguridad de plazas, satisfacción con barrio y comuna, confianza y vida vecinal.',
  },
  ENCAVI: {
    code: 'ENCAVI',
    name: 'Encuesta Nacional de Calidad de Vida y Salud',
    org: 'MINSAL',
    coverage: '2023–2024 · 40 comunas RM',
    focus: 'Evaluación del barrio, pertenencia comunitaria, infraestructura faltante y salud.',
  },
  MINVU_EP: {
    code: 'MINVU',
    name: 'Uso y percepción de espacios públicos',
    org: 'MINVU CECT · DESUC-PUC',
    coverage: '2025–2026 · Gran Santiago',
    focus: 'Opinión directa sobre malls, edificios de >10 pisos, vivienda social, plazas y ferias.',
  },
  UDP: {
    code: 'UDP',
    name: 'Encuesta Clima Social',
    org: 'ICSO · Universidad Diego Portales',
    coverage: '2025–2026 · RM (panel online)',
    focus: 'Opinión pública y contingencia en 10 capítulos (muestra online no probabilística).',
  },
}

export function resolveSurveyMeta(raw: string): SurveyMeta | null {
  const clean = raw.trim().toUpperCase()
  if (SURVEY_META[clean]) return SURVEY_META[clean]
  if (clean.startsWith('MINVU')) return SURVEY_META.MINVU_EP
  const prefix = clean.split(/[\s\-_/]/)[0]
  return SURVEY_META[prefix] ?? null
}

const CARD_W = 288
const CARD_H = 148
const OFFSET_X = 14
const OFFSET_Y = 16

function clampPos(clientX: number, clientY: number) {
  const vw = typeof window === 'undefined' ? 1280 : window.innerWidth
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight
  const x =
    clientX + OFFSET_X + CARD_W > vw - 12
      ? Math.max(12, clientX - CARD_W - OFFSET_X)
      : Math.max(12, clientX + OFFSET_X)
  const y =
    clientY + OFFSET_Y + CARD_H > vh - 12
      ? Math.max(12, clientY - CARD_H - 10)
      : Math.max(12, clientY + OFFSET_Y)
  return { x, y }
}

export function SurveyBadge({ label, code }: { label: string; code?: string }) {
  const meta = resolveSurveyMeta(code ?? label)
  const [open, setOpen] = useState(false)
  const [initialPos, setInitialPos] = useState({ x: 0, y: 0 })
  const cardRef = useRef<HTMLDivElement>(null)

  if (!meta) return <span>{label}</span>

  const place = (clientX: number, clientY: number) => {
    const pos = clampPos(clientX, clientY)
    if (cardRef.current) {
      cardRef.current.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`
    }
    return pos
  }

  return (
    <>
      <span
        className="survey-abbr"
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse') return
          setInitialPos(place(e.clientX, e.clientY))
          setOpen(true)
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse' || !open) return
          place(e.clientX, e.clientY)
        }}
        onPointerLeave={() => setOpen(false)}
      >
        {label}
      </span>
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={cardRef}
              className="survey-hovercard"
              style={{ transform: `translate3d(${initialPos.x}px, ${initialPos.y}px, 0)` }}
              aria-hidden="true"
            >
              <div className="survey-hovercard-head">
                <span className="survey-hovercard-code">{meta.code}</span>
                <span className="survey-hovercard-cov">{meta.coverage}</span>
              </div>
              <b className="survey-hovercard-name">{meta.name}</b>
              <span className="survey-hovercard-org">{meta.org}</span>
              <p className="survey-hovercard-focus">{meta.focus}</p>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
