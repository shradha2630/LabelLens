import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nutritionRowCells, nutritionSummaryCells } from './nutritionPresentation.js'

test('full nutrition rows expose separate nutrient and value cells without changing label data', () => {
  const row = { kind: 'pair', nutrient: 'Protein (g)', amount: '53 g', state: 'extracted' }
  const cells = nutritionRowCells(row)
  assert.equal(cells.label, 'Protein (g)')
  assert.equal(cells.amount, '53 g')
  assert.equal(cells.state, 'extracted')
  assert.equal(row.nutrient, 'Protein (g)')
  assert.equal(row.amount, '53 g')
})

test('nested fat values retain their extracted order and hierarchy marker', () => {
  const total = nutritionRowCells({ kind: 'pair', nutrient: 'Total fat', amount: '10 g' })
  const saturated = nutritionRowCells({ kind: 'pair', nutrient: 'Saturated fat', amount: '3 g' })
  assert.equal(total.nested, false)
  assert.equal(saturated.nested, true)
  assert.equal(saturated.label, 'Saturated fat')
})

test('summary cells retain value units and serving basis in separate fields', () => {
  const cells = nutritionSummaryCells({ nutrient: 'Protein (g)', amount: '5 g', basis: 'Per serving', state: 'uncertain' })
  assert.deepEqual(cells, {
    label: 'Protein (g)', basis: 'Per serving', amount: '5 g', state: 'uncertain',
  })
})
