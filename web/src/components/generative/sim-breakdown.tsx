import { type Tema, TEMA_LABEL, temasOf } from '#/lib/themes'
import { colorFor, paint, type Simulation } from '../tools/views'

type Explained = Simulation['explicados'][number]

const stanceOf = (e: Explained) =>
  e.razonamiento.rechazo ? 'Sin respaldo' : e.razonamiento.postura

const AGE: [string, (n: number) => boolean][] = [
  ['18 a 29', (n) => n < 30],
  ['30 a 44', (n) => n >= 30 && n < 45],
  ['45 a 59', (n) => n >= 45 && n < 60],
  ['60 o más', (n) => n >= 60],
]

const TRANSPORT: Record<string, string> = {
  auto: 'En auto',
  publico: 'En micro o Metro',
  pie: 'A pie',
  bici: 'En bicicleta',
}

type Row = { label: string; members: Explained[] }

function profileRows(explicados: Explained[]) {
  // Simulations saved before traits were recorded have none.
  const rasgos = (e: Explained): Partial<Explained['rasgos']> | undefined => e.rasgos
  const by = (label: string, test: (e: Explained) => boolean): Row => ({
    label,
    members: explicados.filter(test),
  })
  const sections: { titulo: string; rows: Row[] }[] = [
    {
      titulo: 'Edad',
      rows: AGE.map(([label, test]) =>
        by(label, (e) => test(rasgos(e)?.edad ?? -1) && (rasgos(e)?.edad ?? -1) >= 0),
      ),
    },
    {
      titulo: 'Vivienda',
      rows: [
        by(
          'Casa propia',
          (e) => rasgos(e)?.vivienda === 'casa' && rasgos(e)?.tenencia === 'propia',
        ),
        by(
          'Depto propio',
          (e) => rasgos(e)?.vivienda === 'depto' && rasgos(e)?.tenencia === 'propia',
        ),
        by('Arrienda', (e) => rasgos(e)?.tenencia === 'arrienda'),
      ],
    },
    {
      titulo: 'Cómo se mueve',
      rows: Object.entries(TRANSPORT).map(([mode, label]) =>
        by(label, (e) => rasgos(e)?.transporte === mode),
      ),
    },
  ]
  return sections
    .map((s) => ({ ...s, rows: s.rows.filter((r) => r.members.length >= 3) }))
    .filter((s) => s.rows.length >= 2)
}

function Bar({ members, options }: { members: Explained[]; options: string[] }) {
  const counts = new Map<string, number>()
  for (const e of members) counts.set(stanceOf(e), (counts.get(stanceOf(e)) ?? 0) + 1)
  const order = [...options, 'Sin respaldo'].filter((o, i, all) => all.indexOf(o) === i)
  return (
    <div className="stack">
      {order.map((o) =>
        counts.get(o) ? (
          <i
            key={o}
            title={`${o}: ${counts.get(o)}`}
            style={{
              width: `${(counts.get(o)! / members.length) * 100}%`,
              background: paint(o, options),
            }}
          />
        ) : null,
      )}
    </div>
  )
}

export function SimBreakdown({ output }: { output: Simulation }) {
  const { explicados, opciones } = output
  const themes = new Map<Tema, Explained[]>()
  for (const e of explicados) {
    if (stanceOf(e) === 'Sin respaldo') continue
    for (const t of temasOf(e.razonamiento)) themes.set(t, [...(themes.get(t) ?? []), e])
  }
  const topThemes = [...themes]
    .reduce<[Tema, Explained[]][]>(
      (sorted, item) => [
        ...sorted.filter((s) => s[1].length >= item[1].length),
        item,
        ...sorted.filter((s) => s[1].length < item[1].length),
      ],
      [],
    )
    .slice(0, 6)
  const sections = profileRows(explicados)
  if (topThemes.length < 2 && !sections.length) return null
  const widest = Math.max(1, ...topThemes.map(([, m]) => m.length))
  return (
    <div className="breakdown">
      {topThemes.length >= 2 && (
        <section className="breakdown-card">
          <h4 className="section-label">Lo que más pesa en sus razones</h4>
          <ul className="theme-bars">
            {topThemes.map(([tema, members]) => (
              <li key={tema}>
                <span className="tema">{TEMA_LABEL[tema]}</span>
                <span
                  className="theme-track"
                  style={{ width: `${(members.length / widest) * 100}%` }}
                >
                  <Bar members={members} options={opciones} />
                </span>
                <span className="figure small">{members.length}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Temas que cada agente marcó en sus razones (simulado), coloreados por su postura.
          </p>
        </section>
      )}
      {sections.length > 0 && (
        <section className="breakdown-card">
          <h4 className="section-label">Quién apoya y quién rechaza</h4>
          {sections.map((s) => (
            <div key={s.titulo} className="profile-block">
              <span className="muted small">{s.titulo}</span>
              {s.rows.map((r) => (
                <div key={r.label} className="profile-row small">
                  <span>{r.label}</span>
                  <Bar members={r.members} options={opciones} />
                  <span className="muted">{r.members.length}</span>
                </div>
              ))}
            </div>
          ))}
          <p className="muted small">
            Agentes simulados según su perfil del censo y la CASEN.{' '}
            <b style={{ color: colorFor('Sin respaldo', opciones) }}>Gris</b>: sin respaldo.
          </p>
        </section>
      )}
    </div>
  )
}
