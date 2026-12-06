import { readOnly } from './db.server'

export type TableInfo = {
  schema: string
  name: string
  kind: 'tabla' | 'vista'
  rows: number | null
  description: string | null
}

export const SCHEMAS = ['public', 'data', 'croma', 'santiago']

export function listTables() {
  return readOnly(
    (sql) => sql<TableInfo[]>`
      select n.nspname as schema, c.relname as name,
             case when c.relkind in ('v', 'm') then 'vista' else 'tabla' end as kind,
             case when c.relkind in ('r', 'p') and c.reltuples >= 0 then c.reltuples::bigint::int end as rows,
             obj_description(c.oid, 'pg_class') as description
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v', 'm')
        and n.nspname in ${sql(SCHEMAS)}
        and c.relname <> 'spatial_ref_sys'
      order by n.nspname, c.relname`,
  )
}
