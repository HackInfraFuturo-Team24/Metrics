import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guessTemas, temasOf } from '../src/lib/themes.ts'

test('looking for a job reads as «Más trabajo»', () => {
  assert.deepEqual(guessTemas('Estoy buscando pega hace tres meses'), ['trabajo'])
})

test('accented and ñ words are found', () => {
  assert.deepEqual(guessTemas('Los niños no tienen dónde jugar y no hay árboles').toSorted(), [
    'areas_verdes',
    'familia',
  ])
})

test('the themes Haiku chose win over the guess', () => {
  assert.deepEqual(temasOf({ temas: ['seguridad'], motivo: 'pega', razones: [] }), ['seguridad'])
  assert.deepEqual(temasOf({ temas: ['inventado'], motivo: 'el pasaje me sube', razones: [] }), [
    'bolsillo',
  ])
})
