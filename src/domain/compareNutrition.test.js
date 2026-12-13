import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getComparableAmounts, isPathUncertain, pairNutritionRows, parseComparableAmount } from './compareNutrition.js'

test('nutrition rows align by exact catalogue identity when labels differ', () => {
  const first = [{ kind: 'pair', nutrient: 'Energy (kcal)', amount: '100' }]
  const second = [{ kind: 'pair', nutrient: 'Energy', amount: '120' }]
  const firstGuidance = [{ path: 'nutrition.per_100g.0', status: 'known', canonical_name: 'Energy' }]
  const secondGuidance = [{ path: 'nutrition.per_100g.0', status: 'known', canonical_name: 'Energy' }]

  assert.deepEqual(pairNutritionRows(first, second, 'per_100g', firstGuidance, secondGuidance), [
    { first: first[0], second: second[0] },
  ])
})

test('nutrition rows with different exact labels remain unmatched', () => {
  const pairs = pairNutritionRows(
    [{ kind: 'pair', nutrient: 'Protein', amount: '4 g' }],
    [{ kind: 'pair', nutrient: 'Sodium', amount: '8 mg' }],
    'per_serving',
  )

  assert.equal(pairs.length, 2)
  assert.deepEqual(pairs[0], { first: { kind: 'pair', nutrient: 'Protein', amount: '4 g' }, second: null })
  assert.deepEqual(pairs[1], { first: null, second: { kind: 'pair', nutrient: 'Sodium', amount: '8 mg' } })
})

test('duplicate nutrient rows pair by occurrence without dropping values', () => {
  const first = [
    { kind: 'pair', nutrient: 'Sugar', amount: '1 g' },
    { kind: 'pair', nutrient: 'Sugar', amount: '2 g' },
  ]
  const second = [{ kind: 'pair', nutrient: 'Sugar', amount: '3 g' }]

  const pairs = pairNutritionRows(first, second, 'per_100g')
  assert.deepEqual(pairs, [
    { first: first[0], second: second[0] },
    { first: first[1], second: null },
  ])
})

test('uncertainty matches exact fields and nested rows without broad suffix collisions', () => {
  assert.equal(isPathUncertain('nutrition.per_100g', ['nutrition.per_100g.0.amount']), true)
  assert.equal(isPathUncertain('ingredients.raw_text', ['raw_text']), true)
  assert.equal(isPathUncertain('nutrition.per_100g', ['nutrition.per_serving.0.amount']), false)
})

test('comparison visuals accept explicit numeric amounts and normalize equivalent unit wording', () => {
  assert.deepEqual(parseComparableAmount('4.5 grams'), { amount: 4.5, unit: 'g' })
  assert.deepEqual(parseComparableAmount('8 MG'), { amount: 8, unit: 'mg' })
  assert.deepEqual(parseComparableAmount('3 percent'), { amount: 3, unit: '%' })
})

test('comparison visuals reject missing units, uncertain text, negative, and malformed amounts', () => {
  assert.equal(parseComparableAmount('12'), null)
  assert.equal(parseComparableAmount('about 12 g'), null)
  assert.equal(parseComparableAmount('-1 g'), null)
  assert.equal(parseComparableAmount({ value: '2 g' }), null)
})

test('comparison visuals require both rows to be extracted with the same explicit unit', () => {
  const row = { kind: 'pair', amount: '4 g', state: 'extracted' }
  assert.deepEqual(getComparableAmounts(row, { ...row, amount: '7 g' }), {
    first: { amount: 4, unit: 'g' },
    second: { amount: 7, unit: 'g' },
  })
  assert.equal(getComparableAmounts({ ...row, state: 'uncertain' }, row), null)
  assert.equal(getComparableAmounts(row, { ...row, amount: '7 mg' }), null)
  assert.equal(getComparableAmounts(row, { ...row, amount: '7 g', state: 'not_extracted' }), null)
})
