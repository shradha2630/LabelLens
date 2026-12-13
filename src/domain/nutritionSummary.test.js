import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarizeNutrition } from './nutritionSummary.js'

test('summary selects only energy, protein, total sugars, and sodium for both label bases', () => {
  const summary = summarizeNutrition({
    per_100g: [
      { kind: 'pair', nutrient: 'Energy (kcal)', amount: '520 kcal', state: 'extracted' },
      { kind: 'pair', nutrient: 'Protein (g)', amount: '8 g', state: 'extracted' },
      { kind: 'pair', nutrient: 'Total Sugars (g)', amount: '12 g', state: 'extracted' },
      { kind: 'pair', nutrient: 'Added Sugars (g)', amount: '4 g', state: 'extracted' },
      { kind: 'pair', nutrient: 'Sodium (mg)', amount: '240 mg', state: 'extracted' },
    ],
    per_serving: [
      { kind: 'pair', nutrient: 'Energy (kcal)', amount: '130 kcal', state: 'extracted' },
      { kind: 'pair', nutrient: 'Sodium (mg)', amount: '60 mg', state: 'uncertain' },
    ],
  })

  assert.deepEqual(summary.map(row => row.canonical_label), [
    'Energy', 'Protein', 'Total sugars', 'Sodium', 'Energy', 'Sodium',
  ])
  assert.equal(summary[0].amount, '520 kcal')
  assert.equal(summary[4].basis, 'Per serving')
  assert.equal(summary[5].state, 'uncertain')
  assert.equal(summary.some(row => /Added Sugar/i.test(row.nutrient)), false)
})

test('summary leaves absent or partial nutrition values absent without filling them in', () => {
  const summary = summarizeNutrition({
    per_100g: [{ kind: 'pair', nutrient: 'Protein (g)', amount: null, state: 'uncertain' }],
    per_serving: [],
  })

  assert.equal(summary.length, 1)
  assert.equal(summary[0].amount, null)
  assert.equal(summary[0].state, 'uncertain')
  assert.equal(summarizeNutrition({}).length, 0)
})
