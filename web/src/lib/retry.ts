const CONNECTION =
  /^(CONNECT_TIMEOUT|CONNECTION_CLOSED|CONNECTION_ENDED|CONNECTION_DESTROYED|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE)$/

const isConnectionError = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  CONNECTION.test(String((error as { code: unknown }).code))

// The team's Postgres sits behind Tailscale on a notebook: after a while idle the first connect takes ~30 s
// and times out, while the next one answers in milliseconds. Queries are read-only, so repeating is safe.
export async function retryConnection<T>(
  run: () => Promise<T>,
  { waits = [500, 2000] }: { waits?: number[] } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      if (attempt >= waits.length || !isConnectionError(error)) throw error
      await new Promise((resolve) => setTimeout(resolve, waits[attempt]))
    }
  }
}
