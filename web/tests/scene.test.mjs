import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawOrder, placed } from '../src/lib/scene.ts'

test('a piece that runs past the plot is clipped to it', () => {
  const p = placed({ tipo: 'cancha', x: 7, y: 8, ancho: 6, largo: 4 })
  assert.equal(p.w, 3)
  assert.equal(p.d, 2)
})

test('ground goes under everything and the rest is drawn back to front', () => {
  const order = drawOrder([
    { tipo: 'arbol', x: 8, y: 8 },
    { tipo: 'pasto', x: 0, y: 0, ancho: 10, largo: 10 },
    { tipo: 'arbol', x: 1, y: 1 },
    { tipo: 'banca', x: 4, y: 4 },
  ])
  assert.deepEqual(
    order.map((e) => `${e.tipo}@${e.x},${e.y}`),
    ['pasto@0,0', 'arbol@1,1', 'banca@4,4', 'arbol@8,8'],
  )
})

test('a court or a fountain on the lawn is drawn over the lawn', () => {
  const order = drawOrder([
    { tipo: 'cancha', x: 2, y: 2, ancho: 4, largo: 3 },
    { tipo: 'pasto', x: 0, y: 0, ancho: 10, largo: 10 },
    { tipo: 'pileta', x: 7, y: 7 },
  ])
  assert.equal(order[0].tipo, 'pasto')
})
