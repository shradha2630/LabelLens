import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyExtractionCorrections, makeCorrectionDraft } from './extractionCorrections.js'

const scan = {
  rawExtraction: {
    product_name: 'Snack',
    ingredients: { raw_text: 'Wheat, sugar', items: ['Wheat', 'sugar'] },
    allergens: { declared_contains: ['Wheat'], may_contain: ['Nut'], raw_text: 'Contains wheat. May contain nut.' },
    nutrition: { serving_size: '20 g', per_100g: [{ nutrient: 'Protein (g)', amount: '10 g' }], per_serving: [], percent_rda: [] },
    front_of_pack_claims: ['High protein'],
    other_label_information: { batch: 'B-01' },
    uncertain_fields: ['nutrition.per_100g.0', 'other_label_information.batch'],
  },
}

test('review corrections retain editable label fields and clear uncertainty only for changed evidence', () => {
  const draft = makeCorrectionDraft(scan)
  draft.productName = 'Snack variant'
  draft.per100g = 'Protein (g) | 11 g'
  draft.ingredientItems = 'Wheat\nSugar\nCocoa'
  const { extraction, correctedPaths } = applyExtractionCorrections(scan, draft, '2026-12-13T00:00:00.000Z')

  assert.deepEqual(extraction.ingredients.items, ['Wheat', 'Sugar', 'Cocoa'])
  assert.deepEqual(extraction.nutrition.per_100g, [{ nutrient: 'Protein (g)', amount: '11 g' }])
  assert.deepEqual(extraction.uncertain_fields, ['other_label_information.batch'])
  assert.ok(correctedPaths.includes('product_name'))
  assert.equal(extraction.last_user_reviewed_at, '2026-12-13T00:00:00.000Z')
  assert.equal(scan.rawExtraction.product_name, 'Snack')
})

test('review refuses malformed nutrition rows and malformed other package details', () => {
  const draft = makeCorrectionDraft(scan)
  draft.per100g = 'Protein |'
  assert.throws(() => applyExtractionCorrections(scan, draft), /Nutrition rows/)
  draft.per100g = 'Protein | 10 g'
  draft.otherInformation = '["not an object"]'
  assert.throws(() => applyExtractionCorrections(scan, draft), /JSON object/)
})
