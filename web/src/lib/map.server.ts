import { readOnly } from './db.server'

// Up to 1150 m every block is drawn; past that only the project's own comuna, simplified more the wider the view
// so a whole comuna stays a few hundred KB.
export async function blockShapes(lat: number, lon: number, radio: number) {
  const r = Math.round(Math.min(Math.max(radio, 1150), 9000))
  const tolerance = r <= 1150 ? 4 : Math.round(r / 250)
  const degrees = (r / 111_000) * 1.4
  const rows = await readOnly(
    (sql) => sql<{ d: string }[]>`
      with c as (
        select extensions.st_setsrid(extensions.st_makepoint(${lon}, ${lat}), 4326) as g
      ),
      u as (select extensions.st_transform(c.g, 32719) as p, c.g from c),
      aqui as (
        select m.comuna from public.censo_manzanas m, c
        order by m.geom operator(extensions.<->) c.g limit 1
      )
      select extensions.st_assvg(
               extensions.st_translate(
                 extensions.st_simplifypreservetopology(extensions.st_transform(m.geom, 32719), ${tolerance}),
                 -extensions.st_x(u.p), -extensions.st_y(u.p)),
               0, 0) as d
      from public.censo_manzanas m, u
      where extensions.st_dwithin(m.geom, u.g, ${degrees})
        and extensions.st_dwithin(m.geom::extensions.geography, u.g::extensions.geography, ${r})
        and (${r} <= 1150
             or m.comuna = (select comuna from aqui)
             or extensions.st_dwithin(m.geom::extensions.geography, u.g::extensions.geography, 1150))`,
    20,
  )
  return rows.map((row) => row.d).filter(Boolean)
}
