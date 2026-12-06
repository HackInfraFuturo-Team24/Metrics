import postgres from 'postgres'

let client: postgres.Sql | undefined

export function hasDatabase() {
  return Boolean(process.env.PGHOST && process.env.PGUSER && process.env.PGPASSWORD)
}

function database() {
  client ??= postgres({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT ?? 5432),
    database: process.env.PGDATABASE ?? 'postgres',
    username: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: 'require',
    max: 3,
    idle_timeout: 20,
    connect_timeout: 8,
  })
  return client
}

// The model picks tool arguments, so every query runs read-only with a timeout.
export async function readOnly<T>(run: (sql: postgres.TransactionSql) => Promise<T>): Promise<T> {
  const result = await database().begin('read only', async (sql) => {
    await sql`set local statement_timeout = '8s'`
    return run(sql)
  })
  return result as T
}
