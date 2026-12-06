import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check, sourceOf } from '../src/lib/grounding.ts'

const facts = [
  { texto: 'Mujer, 41 años', propio: true },
  { texto: 'Para ir al trabajo o estudio se mueve sobre todo en transporte público', propio: true },
  { texto: 'ENMA 2018: medio de transporte más usado → Metro-Metrotren', propio: false },
]
const base = {
  postura: 'Le es indiferente',
  motivo: 'Tomo el Metro todos los días para ir al trabajo',
  efecto: 'no afecta',
  razones: ['Uso el Metro a diario.'],
  hechos: [1],
  respaldo: [],
  cambiaria_si: '',
}

test('the case the user found: indifference because she can afford it', () => {
  const draft = {
    ...base,
    razones: [
      'Un alza de $200 en el pasaje pesa poco en mi presupuesto, ya que estoy ocupada y mi hogar está fuera de la pobreza.',
    ],
  }
  assert.notEqual(check(draft, facts), null)
})

test('survey jargon is rejected even with a plausible stance', () => {
  const draft = { ...base, postura: 'Rechaza', efecto: 'perjudica', razones: ['Soy del decil 2.'] }
  assert.match(check(draft, facts), /categorías de encuesta/)
  const quintile = { ...draft, razones: ['Mi hogar tiene ingresos altos y quintil IV.'] }
  assert.match(check(quintile, facts), /categorías de encuesta/)
})

test('affordability never justifies indifference or support', () => {
  for (const postura of ['Le es indiferente', 'Apoya']) {
    const draft = { ...base, postura, efecto: 'mixto', razones: ['No es mucho, lo puedo pagar.'] }
    assert.match(check(draft, facts), /poder pagarlo/)
  }
})

test('supporting a cost with no gain is rejected', () => {
  const draft = { ...base, postura: 'Apoya', efecto: 'perjudica' }
  assert.match(check(draft, facts), /no le trae nada/)
})

test('indifference while it costs you is rejected', () => {
  const draft = { ...base, efecto: 'perjudica' }
  assert.match(check(draft, facts), /indiferente a algo que le afecta/)
})

test('a motive must rest on an own fact, not on the similar person', () => {
  assert.match(check({ ...base, hechos: [2] }, facts), /hecho propio/)
  assert.match(check({ ...base, hechos: [] }, facts), /hecho propio/)
})

test('a grounded rejection passes', () => {
  const draft = {
    ...base,
    postura: 'Rechaza',
    efecto: 'perjudica',
    motivo: 'Hago dos viajes en Metro al día',
    razones: ['Son $8.800 más al mes con mis dos viajes diarios.'],
  }
  assert.equal(check(draft, facts), null)
})

test('a non-user can be indifferent', () => {
  const draft = {
    ...base,
    motivo: 'Me muevo en auto',
    razones: ['No uso el Metro, voy en auto al trabajo.'],
    hechos: [0],
  }
  assert.equal(check(draft, facts), null)
})

test('without a survey answer on the topic, the stance rests on the person and says so', () => {
  const rejection = {
    ...base,
    postura: 'Rechaza',
    efecto: 'perjudica',
    motivo: 'Hago dos viajes en Metro al día',
    razones: ['Son $8.800 más al mes con mis dos viajes diarios.'],
  }
  assert.equal(check(rejection, facts), null)
  assert.equal(sourceOf(rejection, facts), 'situacion')
  assert.equal(sourceOf({ ...rejection, respaldo: [1] }, facts), 'situacion')
  assert.equal(sourceOf({ ...rejection, respaldo: [2] }, facts), 'encuesta')
})
