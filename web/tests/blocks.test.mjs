import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evidenceOf, groundBlocks, numbersIn } from '../src/lib/blocks.ts'

const evidence = evidenceOf([
  { role: 'user', content: [{ type: 'text', text: '¿Qué pasa si el pasaje sube 200 pesos?' }] },
  {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        output: {
          type: 'json',
          value: {
            agentes: 200,
            inicio: { Rechaza: 0.4213, Apoya: 0.05 },
            perfil: 'Mujer, 34 años, Puente Alto',
            razones: ['Tomo dos micros al día y el alza me suma casi diez mil pesos al mes.'],
            grupos: [{ nombre: 'Al frente (0–300 m)', agentes: 1234 }],
          },
        },
      },
    ],
  },
  { role: 'assistant', content: [{ type: 'text', text: 'Rechaza el 77%.' }] },
])

test('Spanish and JSON numbers are both read', () => {
  assert.deepEqual(numbersIn('42,1% de 1.234 personas, $200'), [42.1, 1234, 200])
  assert.deepEqual(numbersIn('0.4213'), [0.4213])
})

test('a percentage matches the fraction a tool returned', () => {
  const [block] = groundBlocks(
    [
      {
        tipo: 'cifras',
        simulado: true,
        fuente: 'Simulación',
        items: [
          { valor: '42%', etiqueta: 'Rechaza' },
          { valor: '77%', etiqueta: 'Rechaza (inventado)' },
          { valor: '$200', etiqueta: 'Alza', detalle: 'según la pregunta' },
        ],
      },
    ],
    evidence,
  ).bloques
  assert.deepEqual(
    block.items.map((i) => i.valor),
    ['42%', '$200'],
  )
})

test('the assistant text is not evidence', () => {
  const { bloques, descartadas } = groundBlocks(
    [
      {
        tipo: 'barras',
        titulo: 'Rechazo',
        unidad: '%',
        simulado: true,
        fuente: 'Simulación',
        items: [
          { etiqueta: 'A', valor: 77 },
          { etiqueta: 'B', valor: 78 },
        ],
      },
    ],
    evidence,
  )
  assert.equal(bloques.length, 0)
  assert.equal(descartadas.length, 2)
})

test('quotes must be copied from a tool result', () => {
  const { bloques } = groundBlocks(
    [
      {
        tipo: 'citas',
        items: [
          {
            texto: 'tomo dos micros al día y el alza me suma casi diez mil pesos al mes',
            quien: 'Mujer, 34, Puente Alto',
            postura: 'Rechaza',
          },
          { texto: 'Me encanta pagar más', quien: 'Inventado', postura: 'Apoya' },
        ],
      },
    ],
    evidence,
  )
  assert.deepEqual(
    bloques[0].items.map((i) => i.quien),
    ['Mujer, 34, Puente Alto'],
  )
})

test('small counts in prose pass, large unseen ones do not', () => {
  const { bloques } = groundBlocks(
    [
      {
        tipo: 'pasos',
        titulo: 'Qué revisar',
        items: [
          { titulo: 'Mira los 3 anillos', detalle: 'Compara cerca y lejos' },
          { titulo: 'Revisa 1.234 vecinos', detalle: 'Al frente' },
          { titulo: 'Revisa 9.999 vecinos', detalle: 'Inventado' },
        ],
      },
    ],
    evidence,
  )
  assert.deepEqual(
    bloques[0].items.map((i) => i.titulo),
    ['Mira los 3 anillos', 'Revisa 1.234 vecinos'],
  )
})

const matrix = (cell) => ({
  tipo: 'matriz',
  titulo: 'Postura por anillo',
  unidad: '%',
  filas: ['Al frente', 'El barrio'],
  columnas: ['Rechaza', 'Apoya'],
  valores: [
    [42, 5],
    [1234, cell],
  ],
  fuente: 'Simulación',
  simulado: true,
})

test('a matrix with one invented cell is dropped whole', () => {
  assert.equal(groundBlocks([matrix(0)], evidence).bloques.length, 1)
  assert.equal(groundBlocks([matrix(66)], evidence).bloques.length, 0)
})

test('line points the tools never returned are dropped', () => {
  const [block] = groundBlocks(
    [
      {
        tipo: 'linea',
        titulo: 'Rechazo por ronda',
        unidad: '%',
        series: [
          {
            nombre: 'Rechaza',
            puntos: [
              { x: 'Inicio', y: 42 },
              { x: 'Ronda 1', y: 5 },
              { x: 'Ronda 2', y: 91 },
            ],
          },
        ],
        fuente: 'Simulación',
        simulado: true,
      },
    ],
    evidence,
  ).bloques
  assert.deepEqual(
    block.series[0].puntos.map((p) => p.x),
    ['Inicio', 'Ronda 1'],
  )
})
