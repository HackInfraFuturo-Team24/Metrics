import { env } from 'cloudflare:workers'

const PREFIX = 'compartidos/'
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export type SharedChat = { guardado: string; messages: Record<string, unknown>[] }

export async function saveChat(messages: Record<string, unknown>[]) {
  const id = crypto.randomUUID()
  const body: SharedChat = { guardado: new Date().toISOString(), messages }
  await env.ARCHIVOS.put(`${PREFIX}${id}.json`, JSON.stringify(body), {
    httpMetadata: { contentType: 'application/json' },
  })
  return id
}

export async function loadChat(id: string): Promise<string | null> {
  if (!ID.test(id)) return null
  const object = await env.ARCHIVOS.get(`${PREFIX}${id}.json`)
  return object ? object.text() : null
}
