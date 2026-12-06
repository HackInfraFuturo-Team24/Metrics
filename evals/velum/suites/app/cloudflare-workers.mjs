import { readFileSync } from 'node:fs'

function localUrl() {
  const { LOCAL_PGHOST, LOCAL_PGPORT = '5432', LOCAL_PGUSER, LOCAL_PGDATABASE = 'metrics_mejorada' } =
    process.env
  // psql reads the password from a passfile; postgres.js does not, so it is looked up here.
  const line = readFileSync(process.env.LOCAL_PGPASSFILE, 'utf8')
    .split('\n')
    .find((l) => l.split(':')[3] === LOCAL_PGUSER)
  const password = line?.split(':').slice(4).join(':') ?? ''
  return new URL(
    `postgresql://${encodeURIComponent(LOCAL_PGUSER)}:${encodeURIComponent(password)}@${LOCAL_PGHOST}:${LOCAL_PGPORT}/${LOCAL_PGDATABASE}`,
  )
}

// The app's backtest opens two cases at once; Supabase's session pooler (5432) allows one client per user,
// so evals go through the transaction pooler (6543), which needs prepare=false.
function supabaseUrl() {
  const { PGHOST, PGDATABASE = 'postgres', PGUSER, PGPASSWORD } = process.env
  const port = process.env.EVAL_PGPORT ?? '6543'
  const url = new URL(
    `postgresql://${encodeURIComponent(PGUSER)}:${encodeURIComponent(PGPASSWORD)}@${PGHOST}:${port}/${PGDATABASE}`,
  )
  url.searchParams.set('sslmode', 'require')
  url.searchParams.set('prepare', 'false')
  return url
}

const url = process.env.EVAL_DB === 'local' ? localUrl() : supabaseUrl()
export const env = { HYPERDRIVE: { connectionString: url.toString() } }
