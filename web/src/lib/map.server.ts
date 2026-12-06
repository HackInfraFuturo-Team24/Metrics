import { readOnly } from './db.server'

// Every block inside the visible rectangle is drawn, whatever its comuna, so the frame never shows empty ground;
// the wider the view, the more each block is simplified.
export async function blockShapes(lat: number, lon: number, ancho: number, alto: number) {
  const w = Math.round(Math.min(Math.max(ancho, 300), 9000))
  const h = Math.round(Math.min(Math.max(alto, 300), 9000))
  const tolerance = Math.max(4, Math.round(Math.max(w, h) / 300))
  const rows = await readOnly(
    (sql) => sql<{ d: string }[]>`
      with u as (
        select extensions.st_transform(
                 extensions.st_setsrid(extensions.st_makepoint(${lon}, ${lat}), 4326), 32719) as p
      ),
      e as (
        select u.p,
               extensions.st_makeenvelope(extensions.st_x(u.p) - ${w}, extensions.st_y(u.p) - ${h},
                                          extensions.st_x(u.p) + ${w}, extensions.st_y(u.p) + ${h}, 32719) as box
        from u
      )
      select extensions.st_assvg(
               extensions.st_translate(
                 extensions.st_simplifypreservetopology(extensions.st_transform(m.geom, 32719), ${tolerance}),
                 -extensions.st_x(e.p), -extensions.st_y(e.p)),
               0, 0) as d
      from public.censo_manzanas m, e
      where m.geom operator(extensions.&&) extensions.st_transform(e.box, 4326)
        and extensions.st_intersects(extensions.st_transform(m.geom, 32719), e.box)`,
    20,
  )
  return rows.map((row) => row.d).filter(Boolean)
}
