import { subqChoice } from './agents.server'
import { readOnly } from './db.server'

export const STANCES = [
  'Apoya mucho',
  'Apoya',
  'Le da lo mismo',
  'Rechaza',
  'Rechaza mucho',
] as const

type Agent = {
  id: number
  perfil: string
  corto: string
  vecinos: number[]
  historia: string[]
}

function barabasiAlbert(n: number, m: number) {
  const links: number[][] = Array.from({ length: n }, () => [])
  const ends: number[] = []
  const link = (a: number, b: number) => {
    links[a].push(b)
    links[b].push(a)
    ends.push(a, b)
  }
  for (let a = 0; a <= Math.min(m, n - 1); a++) for (let b = 0; b < a; b++) link(a, b)
  for (let node = m + 1; node < n; node++) {
    const targets = new Set<number>()
    while (targets.size < m) targets.add(ends[Math.floor(Math.random() * ends.length)])
    for (const target of targets) link(node, target)
  }
  return links
}

// Taking SubQ's top choice collapses every agent onto the mode; drawing from its probabilities keeps the spread.
function draw(probabilities: Record<string, number>) {
  let roll = Math.random()
  for (const stance of STANCES) {
    roll -= probabilities[stance] ?? 0
    if (roll <= 0) return stance
  }
  return null
}

function sample<T>(items: T[], k: number): T[] {
  const pool = [...items]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, k)
}

async function panel(comuna: string, size: number) {
  return readOnly(
    (sql) => sql<
      {
        sexo: string | null
        edad: number | null
        nivel_educacional: string | null
        actividad: string | null
        decil_autonomo: number | null
        pobreza: string | null
        area: string | null
        opiniones: Record<string, string> | null
      }[]
    >`
      with elegidos as (
        select p.* from public.casen_personas p
        where p.comuna ilike ${comuna} and p.ponderador > 0
        order by -ln(random()) / p.ponderador
        limit ${size}
      )
      select e.sexo, e.edad, e.nivel_educacional, e.actividad, e.decil_autonomo, e.pobreza, e.area,
             (select jsonb_object_agg(left(v.pregunta, 80), coalesce(v.etiquetas ->> (r.value #>> '{}'), r.value #>> '{}'))
              from jsonb_each(e.respuestas) r
              join public.casen_variables v on v.variable = r.key and v.anio = e.anio) as opiniones
      from elegidos e`,
  )
}

export async function simulateProject(input: {
  proyecto: string
  comuna: string
  contexto: string
  agentes: number
  rondas: number
  vecinos: number
}) {
  const rows = await panel(input.comuna, input.agentes)
  if (!rows.length) return { error: `No hay personas de la CASEN en ${input.comuna}.` }
  const network = barabasiAlbert(rows.length, 2)
  const agents: Agent[] = rows.map((row, id) => {
    const datos = [
      row.sexo,
      row.edad ? `${row.edad} años` : null,
      row.nivel_educacional,
      row.actividad,
      row.decil_autonomo ? `decil de ingreso ${row.decil_autonomo}` : null,
      row.pobreza,
      row.area,
    ].filter(Boolean)
    const opiniones = Object.entries(row.opiniones ?? {})
      .slice(0, 10)
      .map(([pregunta, respuesta]) => `${pregunta} → ${respuesta}`)
    return {
      id,
      perfil: `${datos.join(', ')}.${opiniones.length ? ` Respondió en la CASEN: ${opiniones.join('; ')}.` : ''}`,
      corto: [row.sexo, row.edad ? `${row.edad} años` : null].filter(Boolean).join(', '),
      vecinos: network[id],
      historia: [],
    }
  })

  const question = `¿Apoya o rechaza este proyecto en su comuna? Proyecto: ${input.proyecto}`
  const base = (agent: Agent) =>
    `Vecina o vecino de ${input.comuna}, Santiago de Chile. Perfil: ${agent.perfil} Contexto del proyecto, con datos reales: ${input.contexto}`

  const distribution = (round: number) =>
    Object.fromEntries(
      STANCES.map((s) => [s, agents.filter((a) => a.historia[round] === s).length / agents.length]),
    ) as Record<(typeof STANCES)[number], number>

  let failures = 0
  const rounds = []
  for (let round = 0; round <= input.rondas; round++) {
    const answers = await Promise.all(
      agents.map((agent) => {
        let state = base(agent)
        if (round > 0) {
          const heard = sample(agent.vecinos, input.vecinos)
            .map(
              (n) => `una persona (${agents[n].corto}) dice que «${agents[n].historia[round - 1]}»`,
            )
            .join('; ')
          state += ` Antes opinabas «${agent.historia[round - 1]}». Conversando en el barrio, escuchaste que ${heard}.`
        }
        return subqChoice(state, question, [...STANCES]).catch(() => {
          failures++
          return null
        })
      }),
    )
    answers.forEach((answer, i) => {
      agents[i].historia[round] =
        (answer && draw(answer.probabilities)) ?? agents[i].historia[round - 1] ?? 'Le da lo mismo'
    })
    rounds.push({ ronda: round, distribucion: distribution(round) })
  }

  const references = await readOnly(
    (sql) => sql<
      {
        caso: string
        comuna: string | null
        anio: number | null
        tipo_proyecto: string | null
        pct_rechazo: number | null
      }[]
    >`
      select caso, comuna, anio, tipo_proyecto, pct_rechazo::float8 as pct_rechazo
      from public.casos_conflicto_urbano
      where pct_rechazo is not null
      order by anio desc nulls last
      limit 8`,
  )

  const last = input.rondas
  return {
    error: null,
    proyecto: input.proyecto,
    comuna: input.comuna,
    contexto: input.contexto,
    agentes: agents.length,
    rondas: rounds,
    cambiaron: agents.filter((a) => a.historia[0] !== a.historia[last]).length,
    fallas: failures,
    trayectorias: sample(agents, 5).map((a) => ({ perfil: a.corto, historia: a.historia })),
    referencias: references,
  }
}
