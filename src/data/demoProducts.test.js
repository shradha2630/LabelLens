import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { assessExtractedClaims } from '../domain/claimAssessment.js'
import { getFssaiLicenceEvidence } from '../domain/fssaiVerification.js'
import { demoProducts, getDemoProduct, resolveProductScan, shouldShowExtractionEvidence } from './demoProducts.js'

const bambino = getDemoProduct('demo-bambino-soya')
const pie = getDemoProduct('demo-dark-fantasy-pie')

test('prepared products resolve by their report route identifiers without entering session scans', () => {
  assert.equal(resolveProductScan([], 'demo-bambino-soya'), bambino)
  assert.equal(resolveProductScan([], 'demo-dark-fantasy-pie'), pie)
  assert.equal(demoProducts.length, 2)
  assert.equal(bambino.isDemo, true)
  assert.equal(pie.isDemo, true)
})

test('nutrition values retain units, serving sizes, per-serving and per-100-g bases', () => {
  assert.equal(bambino.nutrition.servingSize.value, '25 g')
  assert.equal(bambino.nutrition.per100g.value.find(row => row.nutrient.startsWith('Protein')).amount, '53 g')
  assert.equal(bambino.nutrition.perServing.value.find(row => row.nutrient.startsWith('Protein')).amount, '13.25 g')
  assert.equal(bambino.nutrition.perServing.value.find(row => row.nutrient.startsWith('Added Sugars')).amount, '0.00 g')
  assert.equal(bambino.nutrition.percentRda.value.find(row => row.nutrient === 'Energy').amount, '3.90%')
  assert.equal(pie.nutrition.servingSize.value, '22 g')
  assert.equal(pie.nutrition.per100g.value.find(row => row.nutrient.startsWith('Added Sugars')).amount, '26.3 g')
  assert.equal(pie.nutrition.perServing.value.find(row => row.nutrient.startsWith('Added Sugars')).amount, '5.8 g')
  assert.equal(pie.nutrition.percentRda.value.find(row => row.nutrient === 'Added Sugars').amount, '11.6%')
})

test('both prepared products point at the actual checked front and back package photos', () => {
  for (const product of demoProducts) {
    assert.ok(product.demoImages.front.startsWith('/demo-products/'))
    assert.ok(product.demoImages.back.startsWith('/demo-products/'))
    assert.ok(existsSync(`public${product.demoImages.front}`))
    assert.ok(existsSync(`public${product.demoImages.back}`))
  }
  assert.equal(bambino.productName.value, 'Bambino Soya Chunks')
  assert.equal(pie.productName.value, 'Sunfeast Dark Fantasy Yumfills Pie')
})

test('Bambino 53 percent protein claim corresponds to its per-100-g declaration only', () => {
  const result = assessExtractedClaims(bambino).find(item => item.claim === 'With 53% Protein')
  assert.equal(result.status, 'supported_by_label')
  assert.deepEqual(result.evidence.map(item => item.value.amount), ['53 g'])
  assert.match(result.reason, /not independent|equivalent mass fractions/i)
  for (const claim of ['No Added Preservatives', 'No Artificial Colours', 'Premium Product', 'Protein Rich', 'Heart Friendly', '100% Vegetarian', 'Use for Good Health']) {
    const assessment = assessExtractedClaims(bambino).find(item => item.claim === claim)
    assert.notEqual(assessment.status, 'supported_by_label', claim)
  }
  for (const claim of ['No Added Preservatives', 'No Artificial Colours', '100% Vegetarian']) {
    const assessment = assessExtractedClaims(bambino).find(item => item.claim === claim)
    assert.equal(assessment.status, 'consistent_with_label', claim)
    assert.ok(assessment.evidence.length, claim)
    assert.match(assessment.reason, /not independent|not independent recipe/i)
  }
})

test('pie compound ingredient wording and every declared additive identity are explained locally', () => {
  const additives = pie.ingredientUnderstanding.additive_explanations
  const byCode = new Map(additives.filter(item => item.ins_extracted).map(item => [item.ins_number, item]))
  for (const [code, name] of [
    ['422', 'Glycerol'], ['500(ii)', 'Sodium hydrogen carbonate'], ['450(i)', 'Disodium diphosphate'],
    ['450(vii)', 'Calcium dihydrogen diphosphate'], ['503(ii)', 'Ammonium hydrogen carbonate'],
    ['407', 'Carrageenan'], ['415', 'Xanthan gum'], ['330', 'Citric acid'], ['202', 'Potassium sorbate'],
    ['223', 'Sodium metabisulphite'], ['102', 'Tartrazine'],
  ]) assert.equal(byCode.get(code)?.canonical_name, name, code)
  for (const name of ['Mono- and di-glycerides of fatty acids', 'Polyglycerol esters of fatty acids', 'Lecithin', 'Propylene glycol esters of fatty acids']) {
    assert.ok(additives.some(item => item.canonical_name === name && item.matched_by === 'label_name'), name)
  }
  const glycerol = byCode.get('422')
  const sulphite = byCode.get('223')
  const tartrazine = byCode.get('102')
  assert.match(glycerol.what_it_does, /retain moisture.*maintain softness/i)
  assert.match(sulphite.considerations.join(' '), /sulphite-sensitive.*asthma/i)
  assert.match(tartrazine.what_it_does, /synthetic food colour/i)
  assert.ok(additives.every(item => item.source_references.length && item.what_it_does))
  assert.equal(pie.ingredientUnderstanding.ingredient_explanations.length, pie.ingredients.items.value.length)
  assert.ok(pie.ingredientUnderstanding.ingredient_explanations.every(item => item.status === 'known'))
  assert.match(pie.ingredients.items.value[1].text, /milk choco covering \(22\.9%\).*cocoa solids \(1\.37%\)/i)
  assert.match(pie.ingredients.rawText.value, /Raising agents \[INS 500\(ii\), INS 450\(i\), INS 450\(vii\), INS 503\(ii\)\]/i)
  assert.equal(pie.ingredients.items.value.length, 19)
})

test('demo nutrition guidance resolves local entries without triggering a request', () => {
  assert.ok(bambino.nutritionUnderstanding.nutrition_explanations.some(item => item.canonical_name === 'Protein' && item.status === 'known'))
  assert.ok(bambino.nutritionUnderstanding.nutrition_explanations.some(item => item.canonical_name === 'Carbohydrate' && item.status === 'known'))
  assert.ok(pie.nutritionUnderstanding.nutrition_explanations.some(item => item.canonical_name === 'Added Sugars' && item.status === 'known'))
  assert.ok(pie.nutritionUnderstanding.nutrition_explanations.some(item => item.status === 'not_in_catalogue'))
})

test('demo claims use matching package evidence and leave unsupported wording unassessed', () => {
  const packCount = assessExtractedClaims(pie).find(item => item.claim === '11 individual packs inside')
  assert.equal(packCount.status, 'supported_by_label')
  assert.deepEqual(packCount.evidence.map(item => item.path), ['other_label_information.pack_count', 'nutrition.servings_per_pack'])
  const slogan = assessExtractedClaims(pie).find(item => item.claim === 'Deliciously soft milk-choco treat')
  assert.equal(slogan.status, 'needs_more_evidence')
})

test('extraction evidence section is omitted for both prepared demos and retained for regular scans', () => {
  assert.equal(shouldShowExtractionEvidence(bambino), false)
  assert.equal(shouldShowExtractionEvidence(pie), false)
  assert.equal(shouldShowExtractionEvidence({ isDemo: false }), true)
})

test('declared allergens and precautionary statements remain separate', () => {
  assert.deepEqual(bambino.allergens.declaredContains.value, ['Soy'])
  assert.deepEqual(bambino.allergens.mayContain.value, ['Nut'])
  assert.deepEqual(pie.allergens.declaredContains.value, ['Wheat', 'Milk', 'Soy', 'Sulphite'])
  assert.deepEqual(pie.allergens.mayContain.value, ['Nut'])
})

test('all sample FSSAI licence numbers remain unverified', () => {
  for (const [index, scan] of demoProducts.entries()) {
    const evidence = getFssaiLicenceEvidence(scan.rawExtraction, scan.uncertainFields)
    assert.equal(evidence.status, 'unverified')
    assert.equal(evidence.evidenceState, 'extracted')
    assert.ok(evidence.numbers.length)
    assert.deepEqual(evidence.numbers, index === 0
      ? ['10019047001381', '10019047001427', '10012026000192', '10014064000463', '10014064000410', '10014047000094']
      : ['10012031000312', '10012012000154'])
  }
})
