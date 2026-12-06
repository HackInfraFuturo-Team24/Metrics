import { env } from 'cloudflare:workers'
import postgres from 'postgres'
import { retryConnection } from './retry'

export function hasDatabase() {
  return Boolean(env.HYPERDRIVE?.connectionString)
}

function connect() {
  return postgres(env.HYPERDRIVE.connectionString, { max: 1, fetch_types: false })
}

// The model picks tool arguments, so every query runs read-only with a timeout.
// Workers cannot reuse a socket across requests; Hyperdrive keeps the pool, so a connection per call is cheap.
export function readOnly<T>(
  run: (sql: postgres.TransactionSql) => Promise<T>,
  timeoutSec = 8,
): Promise<T> {
  const clamped = Math.min(Math.max(Math.round(timeoutSec), 2), 25)
  return retryConnection(async () => {
    const sql = connect()
    try {
      const result = await sql.begin('read only', async (tx) => {
        await tx`select set_config('statement_timeout', ${`${clamped}s`}, true)`
        return run(tx)
      })
      return result as T
    } finally {
      await sql.end({ timeout: 2 })
    }
  })
}
