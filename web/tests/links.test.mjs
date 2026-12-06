import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitLinks } from '../src/lib/links.ts'

test('a pasted ad link shows as its site, without the tracking parameters', () => {
  const pieces = splitLinks(
    'Vale la pena? https://www.edificioparqueletelier.cl/?gad_source=1&gbraid=0AAAABFAGTfjoXep',
  )
  assert.deepEqual(pieces, [
    { text: 'Vale la pena? ' },
    {
      url: 'https://www.edificioparqueletelier.cl/?gad_source=1&gbraid=0AAAABFAGTfjoXep',
      label: 'edificioparqueletelier.cl',
    },
  ])
})

test('the period that ends the sentence is not part of the link', () => {
  const [, link, rest] = splitLinks('Mira https://sea.gob.cl/proyecto/123. Gracias')
  assert.equal(link.url, 'https://sea.gob.cl/proyecto/123')
  assert.equal(link.label, 'sea.gob.cl/proyecto/123')
  assert.equal(rest.text, '. Gracias')
})
