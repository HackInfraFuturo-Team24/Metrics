import assert from 'node:assert/strict'
import { test } from 'node:test'
import { highlightFigures } from '../src/lib/figures.ts'

const figures = (text) => {
  const tree = {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', value: text }] }],
  }
  highlightFigures()(tree)
  return tree.children[0].children
    .filter((n) => n.type === 'figure')
    .map((n) => n.children[0].value)
}

test('money, percentages, thousands and counts are highlighted', () => {
  assert.deepEqual(figures('El alza de $200 suma $8.800 al mes; rechaza 37,1% (74 de 200).'), [
    '$200',
    '$8.800',
    '37,1%',
    '74 de 200',
  ])
  assert.deepEqual(figures('Viven 1.234 personas'), ['1.234'])
  assert.deepEqual(figures('un alza de 200 pesos'), ['200 pesos'])
})

test('plain years and small numbers are not highlighted', () => {
  assert.deepEqual(figures('ENMA 2018, pregunta 7'), [])
})

test('link text is left alone', () => {
  const tree = {
    type: 'root',
    children: [{ type: 'link', children: [{ type: 'text', value: '50%' }] }],
  }
  highlightFigures()(tree)
  assert.equal(tree.children[0].children[0].type, 'text')
})
