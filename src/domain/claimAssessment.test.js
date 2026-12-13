import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assessExtractedClaims } from './claimAssessment.js'

function assess(claim, { ingredients = [], per100g = [], perServing = [], servingSize = null, servingsPerPack = null, otherInformation = {}, uncertain = [], additiveExplanations = [], rawText = 'Readable ingredient text' } = {}) {
  return assessExtractedClaims({
    rawExtraction: {
      front_of_pack_claims: [claim],
      ingredients: { raw_text: rawText, items: ingredients },
      nutrition: { serving_size: servingSize, servings_per_pack: servingsPerPack, per_100g: per100g, per_serving: perServing },
      other_label_information: otherInformation,
    },
    ingredientUnderstanding: {
      ingredient_explanations: ingredients.map(input => ({ input, status: 'known', canonical_name: input.toLowerCase() === 'sugar' ? 'sugar' : input })),
      additive_explanations: additiveExplanations,
    },
    uncertainFields: uncertain,
  })[0]
}

test('53% protein is supported by 53 g per 100 g for a matching protein row', () => {
  const result = assess('With 53% Protein', { per100g: [{ nutrient: 'Protein (g)', amount: '53 g' }] })
  assert.equal(result.status, 'supported_by_label')
  assert.deepEqual(result.evidence.map(item => item.path), ['nutrition.per_100g.0'])
  assert.match(result.reason, /equivalent mass fractions/)
})

test('a protein amount that conflicts on the same per-100g basis is identified', () => {
  const result = assess('53% Protein', { per100g: [{ nutrient: 'Proteins', amount: '42 g' }] })
  assert.equal(result.status, 'contradicted_by_label')
  assert.match(result.reason, /does not match/)
})

test('protein aliases and mass unit conversions are normalized without altering evidence', () => {
  const original = { nutrient: 'Protein content (mg)', amount: '53000 mg' }
  const result = assess('53% Protein', { per100g: [original] })
  assert.equal(result.status, 'supported_by_label')
  assert.deepEqual(result.evidence[0].value, original)
})

test('a per-serving protein value is compared only when serving mass permits conversion', () => {
  const result = assess('53% Protein', {
    perServing: [{ nutrient: 'Protein', amount: '13.25 g' }],
  })
  assert.equal(result.status, 'needs_more_evidence')

  const converted = assess('53% Protein', {
    perServing: [{ nutrient: 'Protein (g)', amount: '13.25 g' }],
    servingSize: '25 g',
  })
  assert.equal(converted.status, 'supported_by_label')
  assert.deepEqual(converted.evidence.map(item => item.path), ['nutrition.per_serving.0', 'nutrition.serving_size'])
})

test('missing nutrition evidence needs more evidence for a numeric protein claim', () => {
  const result = assess('With 53% Protein')
  assert.equal(result.status, 'needs_more_evidence')
  assert.deepEqual(result.evidence, [])
})

test('uncertain protein OCR never produces unsupported positive support', () => {
  const result = assess('53% Protein', {
    per100g: [{ nutrient: 'Protein (g)', amount: '53 g' }],
    uncertain: ['nutrition.per_100g.0.amount'],
  })
  assert.equal(result.status, 'needs_more_evidence')
  assert.equal(result.uncertainty_present, true)
})

test('heart-friendly wording is not inferred from protein content', () => {
  const result = assess('Heart Friendly', { per100g: [{ nutrient: 'Protein (g)', amount: '53 g' }] })
  assert.equal(result.status, 'needs_more_evidence')
  assert.deepEqual(result.evidence, [])
  assert.match(result.reason, /Protein content does not establish/)
})

test('a declared catalogue preservative conflicts with a no-added-preservatives claim', () => {
  const result = assess('No Added Preservatives', {
    ingredients: ['INS 202'],
    additiveExplanations: [{ input: 'INS 202', matched_term: 'INS 202', status: 'known', functional_categories: ['preservative'] }],
  })
  assert.equal(result.status, 'contradicted_by_label')
  assert.deepEqual(result.evidence.map(item => item.path), ['ingredients.items.0'])
  assert.match(result.reason, /use in this product is not independently established/)
})

test('missing or incomplete ingredients do not establish no-added-preservatives', () => {
  const missing = assess('No Added Preservatives', { ingredients: [], rawText: null })
  assert.equal(missing.status, 'needs_more_evidence')
  assert.match(missing.reason, /Ingredient text was not extracted/)
  const partial = assess('No Added Preservatives', { ingredients: ['salt'], uncertain: ['ingredients.raw_text'] })
  assert.equal(partial.status, 'needs_more_evidence')
  assert.match(partial.reason, /marked OCR-uncertain/)
})

test('a listed colour additive does not establish whether it is artificial', () => {
  const result = assess('No Artificial Colours', {
    ingredients: ['Colour additive X'],
    additiveExplanations: [{ input: 'Colour additive X', status: 'known', functional_categories: ['colour'] }],
  })
  assert.equal(result.status, 'consistent_with_label')
  assert.match(result.reason, /does not establish whether it is artificial or natural/)
})

test('a registered synthetic colour identity conflicts with a no-artificial-colours claim', () => {
  const result = assess('No Artificial Colours', {
    ingredients: ['Colour (INS 102)'],
    additiveExplanations: [{ input: 'Colour (INS 102)', canonical_name: 'Tartrazine', what_it_does: 'Tartrazine is a synthetic food colour.', status: 'known', functional_categories: ['colour'] }],
  })
  assert.equal(result.status, 'contradicted_by_label')
  assert.deepEqual(result.evidence.map(item => item.path), ['ingredients.items.0'])
  assert.match(result.reason, /not independent product testing/)
})

test('printed pack-count claims are compared with extracted back-label quantity', () => {
  const result = assess('11 individual packs inside', {
    servingsPerPack: '11',
    otherInformation: { pack_count: '11 individual packs × 22 g' },
  })
  assert.equal(result.status, 'supported_by_label')
  assert.deepEqual(result.evidence.map(item => item.path), ['other_label_information.pack_count', 'nutrition.servings_per_pack'])
})

test('a vegetable ingredient does not establish the complete 100% real vegetable claim', () => {
  const result = assess('100% Real Vegetable', { ingredients: ['vegetable pieces'] })
  assert.equal(result.status, 'consistent_with_label')
  assert.match(result.reason, /does not establish the complete/)
})

test('no-added-sugar contradictions retain relevant package evidence', () => {
  const result = assess('No Added Sugar', {
    ingredients: ['Sugar', 'wheat flour'],
    perServing: [{ nutrient: 'Added Sugars', amount: '4 g' }],
  })
  assert.equal(result.status, 'contradicted_by_label')
  assert.deepEqual(result.evidence.map(item => item.path), ['ingredients.items.0', 'nutrition.per_serving.0'])
})

test('unsupported claim wording asks for more evidence and keeps exact wording', () => {
  const original = 'Naturally wonderful!'
  const result = assess(original)
  assert.equal(result.claim, original)
  assert.equal(result.status, 'needs_more_evidence')
  assert.deepEqual(result.evidence, [])
})
