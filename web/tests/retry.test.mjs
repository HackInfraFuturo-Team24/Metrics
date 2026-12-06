import assert from 'node:assert/strict'
import { test } from 'node:test'
import { retryConnection } from '../src/lib/retry.ts'

const failing = (errors, value = 'ok') => {
  let calls = 0
  const run = async () => {
    const error = errors[calls++]
    if (error) throw error
    return value
  }
  return { run, calls: () => calls }
}

const coded = (code) => Object.assign(new Error(`write ${code} host:5432`), { code })

test('a cold link is retried until it answers', async () => {
  const db = failing([coded('CONNECT_TIMEOUT'), coded('ECONNRESET')])
  assert.equal(await retryConnection(db.run, { waits: [0, 0, 0] }), 'ok')
  assert.equal(db.calls(), 3)
})

test('query errors are not retried', async () => {
  const db = failing([Object.assign(new Error('syntax error'), { code: '42601' })])
  await assert.rejects(retryConnection(db.run, { waits: [0, 0] }), /syntax error/)
  assert.equal(db.calls(), 1)
})

test('after the last retry the connection error surfaces', async () => {
  const db = failing([coded('CONNECT_TIMEOUT'), coded('CONNECT_TIMEOUT'), coded('CONNECT_TIMEOUT')])
  await assert.rejects(retryConnection(db.run, { waits: [0, 0] }), /CONNECT_TIMEOUT/)
  assert.equal(db.calls(), 3)
})
