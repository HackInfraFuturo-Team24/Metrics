export const TEMAS = [
  'trabajo',
  'bolsillo',
  'transporte',
  'tiempo',
  'seguridad',
  'areas_verdes',
  'ruido',
  'familia',
  'salud',
  'vivienda',
  'barrio',
  'ambiente',
] as const

export type Tema = (typeof TEMAS)[number]

export const TEMA_LABEL: Record<Tema, string> = {
  trabajo: 'Más trabajo',
  bolsillo: 'Cuidar el bolsillo',
  transporte: 'Mejor transporte',
  tiempo: 'Menos tiempo de viaje',
  seguridad: 'Más seguridad',
  areas_verdes: 'Más áreas verdes',
  ruido: 'Menos ruido y tacos',
  familia: 'Familia y niños',
  salud: 'Salud',
  vivienda: 'Vivienda',
  barrio: 'Vida de barrio',
  ambiente: 'Medio ambiente',
}

export const TEMA_HINT = TEMAS.map((t) => `${t} (${TEMA_LABEL[t].toLowerCase()})`).join(', ')

// Fallback for simulations saved before Haiku tagged its own themes: plain words a person would use. JS \b only
// knows ASCII, so «árbol» or «niños» need letter lookarounds instead.
const WORDS: [Tema, string][] = [
  ['trabajo', 'pegas?|trabaj\\p{L}*|emple\\p{L}*|cesante|sueldo|negocio|clientes|ventas?'],
  [
    'bolsillo',
    'plata|lucas?|pesos|pasajes?|gastos?|gastar|caro|cara|cobr\\p{L}*|cuentas?|presupuesto|precio|arriendo',
  ],
  [
    'transporte',
    'micros?|metro|buses|bus|transporte|recorridos?|paradero|estaci[oó]n|locomoci[oó]n',
  ],
  ['tiempo', 'minutos|horas?|demor\\p{L}*|trayecto|viajes?'],
  [
    'seguridad',
    'segur\\p{L}*|delincuen\\p{L}*|robos?|asalt\\p{L}*|portonazos?|ilumin\\p{L}*|oscur\\p{L}*|miedo',
  ],
  ['areas_verdes', 'plazas?|parques?|[aá]rbol\\p{L}*|pasto|verdes?|juegos'],
  ['ruido', 'ruidos?|bulla|tacos?|tr[aá]fico|congesti[oó]n|polvo|obras?'],
  [
    'familia',
    'hij[oa]s?|niñ[oa]s?|nietos?|guaguas?|colegio|familia|mam[aá]|pap[aá]|pareja|señora|marido',
  ],
  ['salud', 'salud|consultorio|cesfam|hospital|m[eé]dic\\p{L}*|enferm\\p{L}*|remedios'],
  ['vivienda', 'casa|depa|departamento|vivienda|edificios?|torres?|pisos|propiedad|plusval\\p{L}*'],
  ['barrio', 'barrio|vecin\\p{L}*|cuadra|villa|poblaci[oó]n|junta'],
  ['ambiente', 'agua|contamina\\p{L}*|aire|smog|basura|calor|sombra|ambiente'],
]
const PATTERNS = WORDS.map(
  ([tema, words]) => [tema, new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'giu')] as const,
)

export function guessTemas(text: string, max = 2): Tema[] {
  return PATTERNS.map(([tema, re]) => [tema, text.match(re)?.length ?? 0] as const)
    .filter(([, hits]) => hits > 0)
    .reduce<(readonly [Tema, number])[]>(
      (sorted, item) => [
        ...sorted.filter((s) => s[1] >= item[1]),
        item,
        ...sorted.filter((s) => s[1] < item[1]),
      ],
      [],
    )
    .slice(0, max)
    .map(([tema]) => tema)
}

export const temasOf = (r: { temas?: string[]; motivo: string; razones: string[] }): Tema[] => {
  const own = (r.temas ?? []).filter((t): t is Tema => (TEMAS as readonly string[]).includes(t))
  return own.length ? own.slice(0, 2) : guessTemas(`${r.motivo} ${r.razones.join(' ')}`)
}
