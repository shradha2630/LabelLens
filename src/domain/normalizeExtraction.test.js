import assert from 'node:assert/strict'
import { test } from 'node:test'
import { displayRawValue, normalizeExtractionResponse } from './normalizeExtraction.js'

test('normalization preserves raw label data and marks nested uncertainty', () => {
  const extraction = {
    product_name: 'Example product',
    ingredients: { raw_text: 'Flour, salt', items: ['Flour', 'Salt'] },
    allergens: { declared_contains: [], may_contain: ['Milk'], raw_text: 'May contain milk' },
    nutrition: {
      serving_size: '25 g',
      servings_per_pack: '2',
      per_100g: [
        { nutrient: 'Energy (kcal)', amount: '400' },
        { nutrient: 'Protein (g)', amount: '8' },
      ],
      per_serving: [],
      percent_rda: [],
    },
    other_label_information: { net_weight: '50 g', other_text: [] },
    uncertain_fields: ['product_name', 'nutrition.per_100g.0'],
  }
  const response = { status: 'success', images_received: 2, data: extraction, validation_warnings: [] }
  const record = normalizeExtractionResponse(response, { id: 'scan-1', scannedAt: '2026-01-01T00:00:00Z' })

  assert.equal(record.productName.state, 'uncertain')
  assert.equal(record.ingredients.items.value[0].text, 'Flour')
  assert.equal(record.ingredients.items.value[0].state, 'extracted')
  assert.equal(record.nutrition.per100g.value[0].state, 'uncertain')
  assert.equal(record.nutrition.per100g.value[1].state, 'extracted')
  assert.equal(record.nutrition.per100g.value[0].amount, '400')
  assert.deepEqual(record.rawExtraction, extraction)
  assert.equal(record.imageCount, 2)
})

test('normalization tolerates missing optional fields without inventing values', () => {
  const record = normalizeExtractionResponse({ data: { product_name: null } })

  assert.equal(record.productName.state, 'not_extracted')
  assert.equal(record.productName.value, null)
  assert.equal(record.nutrition.perServing.state, 'not_extracted')
  assert.deepEqual(record.uncertainFields, [])
})

test('raw value display retains nested label values', () => {
  const shown = displayRawValue({ nutrient: 'Sodium', amount: '80 mg' })
  assert.match(shown, /Sodium/)
  assert.match(shown, /80 mg/)
})
