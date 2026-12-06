export type Effect = 'beneficia' | 'perjudica' | 'no afecta' | 'mixto'

export type Draft = {
  postura: string
  motivo: string
  efecto: Effect | null
  razones: string[]
  hechos: number[]
  respaldo: number[]
  cambiaria_si: string
}

export type Fact = { texto: string; propio: boolean }

export const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export const side = (stance: string | null | undefined) => {
  if (!stance) return null
  const t = fold(stance)
  if (/lo mismo|indiferente|ni de acuerdo|ni a favor/.test(t)) return 'neutral'
  if (/rechaz|desacuerdo|en contra/.test(t)) return 'rechaza'
  if (/apoy|de acuerdo|a favor/.test(t)) return 'apoya'
  return stance
}

export const effectOf = (raw: string | undefined): Effect | null => {
  const text = fold(raw ?? '')
  if (/mixt|ambos|las dos/.test(text)) return 'mixto'
  if (/no me afecta|no afecta|nada|indiferente/.test(text)) return 'no afecta'
  if (/perjud|dana|empeora|afecta mal|costo/.test(text)) return 'perjudica'
  if (/benefic|ayuda|mejora|gano/.test(text)) return 'beneficia'
  return null
}

const JARGON =
  /\bdecil|\bquintil|pobreza|no pobre|\bocupad[oa]s?\b|\burban[oa]\b|casen|enma|enusc|injuv|\bcep\b|\bebs\b|encuesta|persona parecida|mi perfil/

const AFFORD =
  /puedo pagar|lo puedo pagar|me alcanza|pesa poco|no me pesa|no es tanto|no es mucho|puedo costear|me lo puedo permitir|tengo trabajo estable|no me complica pagar/

export const NO_BACKING =
  'una respuesta de su persona parecida sobre el mismo tema va en contra de su postura'

export type Source = 'encuesta' | 'situacion'

// A survey answer of the similar person is the strongest backing. When none touches the question (no survey asks
// about a 5-storey building), the person's own census facts are what is left, and the stance is labeled that way.
export const sourceOf = (draft: Draft, facts: Fact[]): Source =>
  draft.respaldo.some((i) => facts[i] && !facts[i].propio) ? 'encuesta' : 'situacion'

// A stance must match how the change touches the person: support needs a gain, rejection a loss, indifference neither.
export function consistent(stance: string, efecto: Effect | null) {
  const s = side(stance)
  if (!efecto) return 'no dice cómo le afecta'
  if (s === 'apoya' && efecto !== 'beneficia' && efecto !== 'mixto')
    return 'apoya algo que no le trae nada'
  if (s === 'rechaza' && efecto !== 'perjudica' && efecto !== 'mixto')
    return 'rechaza algo que no le quita nada'
  if (s === 'neutral' && efecto !== 'no afecta' && efecto !== 'mixto')
    return 'se dice indiferente a algo que le afecta'
  return null
}

// Rules a person's stance must meet regardless of what the model says about itself. Returns the first broken rule.
export function check(draft: Draft, facts: Fact[]): string | null {
  const said = fold([draft.motivo, ...draft.razones, draft.cambiaria_si].join(' '))
  const stance = side(draft.postura)
  if (!draft.motivo.trim()) return 'sin motivo concreto'
  if (JARGON.test(said)) return 'habla con categorías de encuesta, no como persona'
  const own = draft.hechos.filter((i) => facts[i]?.propio)
  if (!own.length) return 'no se apoya en ningún hecho propio'
  if ((stance === 'neutral' || stance === 'apoya') && AFFORD.test(said))
    return 'confunde poder pagarlo con que no le afecte'
  return consistent(draft.postura, draft.efecto)
}
