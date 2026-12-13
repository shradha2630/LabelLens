import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { analyseLabel, askLabelLens, getClaimReferences, researchClaims, understandIngredients, understandNutrition } from './labelLensApi.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('existing ingredient helper keeps its request contract', async () => {
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({ status: 'success', ingredient_explanations: [] }), { status: 200 })
  }

  await understandIngredients(['salt'])

  assert.equal(request.url, '/api/understand')
  assert.equal(request.options.method, 'POST')
  assert.deepEqual(JSON.parse(request.options.body), { ingredients: ['salt'] })
})

test('analysis upload sends front, combined back, and optional legacy close-up images', async () => {
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({ status: 'success', images_received: 2 }), { status: 200 })
  }
  const frontFile = new Blob(['front'], { type: 'image/jpeg' })
  const backFile = new Blob(['back'], { type: 'image/jpeg' })
  const obsoleteIngredientsFile = new Blob(['old ingredients'], { type: 'image/jpeg' })
  const obsoleteNutritionFile = new Blob(['old nutrition'], { type: 'image/jpeg' })

  await analyseLabel({
    front: { file: frontFile },
    back: { file: backFile },
    ingredients: { file: obsoleteIngredientsFile },
    nutrition: { file: obsoleteNutritionFile },
  })

  assert.equal(request.url, '/api/analyse')
  assert.deepEqual([...request.options.body.keys()], ['front', 'back', 'ingredients', 'nutrition'])
  assert.equal(await request.options.body.get('front').text(), 'front')
  assert.equal(await request.options.body.get('back').text(), 'back')
  assert.equal(await request.options.body.get('ingredients').text(), 'old ingredients')
  assert.equal(await request.options.body.get('nutrition').text(), 'old nutrition')
})

test('analysis upload omits absent optional close-up images', async () => {
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({ status: 'success', images_received: 1 }), { status: 200 })
  }
  await analyseLabel({ front: { file: new Blob(['front'], { type: 'image/jpeg' }) } })
  assert.deepEqual([...request.options.body.keys()], ['front'])
})

test('nutrition helper posts extracted nutrition and returns resolved guidance', async () => {
  let request
  const expected = { status: 'success', nutrition_explanations: [] }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify(expected), { status: 200 })
  }

  const result = await understandNutrition({ per_100g: [] })

  assert.equal(request.url, '/api/nutrition/understand')
  assert.equal(request.options.method, 'POST')
  assert.deepEqual(JSON.parse(request.options.body), { nutrition: { per_100g: [] } })
  assert.deepEqual(result, expected)
})

test('nutrition helper surfaces API errors consistently', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Nutrition unavailable.' }), { status: 503 })
  await assert.rejects(understandNutrition({}), /Nutrition unavailable/)
})

test('Ask helper sends only the selected scan context and response language', async () => {
  let request
  const expected = { status: 'success', answer: 'The label lists 2 g.' }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify(expected), { status: 200 })
  }

  const label = { product_name: 'Example', nutrition: { per_100g: [] } }
  const result = await askLabelLens('What is the product name?', label, 'English (India)')

  assert.equal(request.url, '/api/ask')
  assert.deepEqual(JSON.parse(request.options.body), {
    question: 'What is the product name?',
    label,
    response_language: 'English (India)'
  })
  assert.deepEqual(result, expected)
})

test('claim reference helper calls the reference-only endpoint', async () => {
  let request
  const expected = { status: 'reference_only', assessment_status: 'not_assessed', references: [] }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify(expected), { status: 200 })
  }

  assert.deepEqual(await getClaimReferences(), expected)
  assert.equal(request.url, '/api/claims/references')
  assert.equal(request.options, undefined)
})

test('claim research sends extracted claim phrases to the grounded source endpoint', async () => {
  let request
  const expected = { status: 'grounded', assessment_status: 'not_assessed', source_references: [] }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify(expected), { status: 200 })
  }

  assert.deepEqual(await researchClaims(['No added sugar']), expected)
  assert.equal(request.url, '/api/claims/research')
  assert.equal(request.options.method, 'POST')
  assert.deepEqual(JSON.parse(request.options.body), { claims: ['No added sugar'] })
})
