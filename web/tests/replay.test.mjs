import assert from 'node:assert/strict'
import { test } from 'node:test'
import { replayFrames, simulationSteps } from '../src/lib/replay.ts'

const agent = (id, orden, pasos) => ({ id, orden, pasos: pasos.map((postura) => ({ postura })) })
const final = {
  error: null,
  fase: 'lista',
  ronda: 2,
  explicando: false,
  razonados: 4,
  rondas: [{ ronda: 0 }, { ronda: 1 }, { ronda: 2 }],
  grupos: [{ id: 'frente', rondas: [{ ronda: 0 }, { ronda: 1 }, { ronda: 2 }], cambiaron: 1 }],
  explicados: [
    agent(0, 3, ['Apoya', 'Apoya', 'Apoya']),
    agent(1, 1, ['Rechaza', 'Rechaza', 'Apoya']),
    agent(2, 4, ['Apoya', 'Apoya', 'Apoya']),
    agent(3, 2, ['Rechaza', 'Rechaza', 'Rechaza']),
  ],
  puntos: [0, 1, 2, 3].map((id) => ({ id, x: 0, y: 0, postura: 'final', explicado: true })),
}

test('agents appear in the order they decided, then the rounds advance', () => {
  const steps = simulationSteps(final)
  const half = steps.find((s) => s.explicando && s.razonados === 2)
  assert.deepEqual(
    half.explicados.map((e) => e.id),
    [1, 3],
  )
  assert.deepEqual(
    half.puntos.map((p) => p.postura),
    [null, 'Rechaza', null, 'Rechaza'],
  )
  const rounds = steps.filter((s) => !s.explicando)
  assert.deepEqual(
    rounds.map((s) => s.ronda),
    [0, 1],
  )
  assert.equal(rounds[1].puntos[1].postura, 'Rechaza')
})

test('a saved answer ends exactly as it was saved', () => {
  const messages = [
    { id: 'u', role: 'user', parts: [{ type: 'text', text: 'hola' }] },
    {
      id: 'a',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Una respuesta con varias palabras para cortar en pedazos.' },
        {
          type: 'tool-mostrar',
          toolCallId: 't',
          state: 'output-available',
          input: {},
          output: { bloques: [] },
        },
      ],
    },
  ]
  const frames = replayFrames(messages)
  assert.deepEqual(frames.at(-1).messages, messages)
  assert.equal(frames[1].messages[1].parts[0].text.length < messages[1].parts[0].text.length, true)
})
