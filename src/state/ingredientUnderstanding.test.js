import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createIngredientUnderstandingLoader } from './ingredientUnderstanding.js'

test('saved scan without cached explanations is reloaded once and the result is persisted', async () => {
  const saved = []
  const calls = []
  const response = {
    status: 'success',
    ingredient_explanations: [{ input: 'Salt', status: 'known', canonical_name: 'salt' }],
  }
  const ensure = createIngredientUnderstandingLoader(
    async names => { calls.push(names); return response },
    (scanId, value) => saved.push({ scanId, value }),
  )
  const originalNames = ['Salt', 'maida']

  const [first, second] = await Promise.all([
    ensure('saved-scan', originalNames, null),
    ensure('saved-scan', originalNames, null),
  ])

  assert.equal(calls.length, 1)
  assert.equal(calls[0], originalNames)
  assert.equal(first, response)
  assert.equal(second, response)
  assert.deepEqual(saved, [{ scanId: 'saved-scan', value: response }])
})

test('cached understanding is not fetched again', async () => {
  const cached = { status: 'success', ingredient_explanations: [] }
  let called = false
  const ensure = createIngredientUnderstandingLoader(
    async () => { called = true },
    () => assert.fail('cached results should not be rewritten'),
  )

  assert.equal(await ensure('saved-scan', ['salt'], cached), cached)
  assert.equal(called, false)
})

test('unavailable lookup is persisted as an explicit state', async () => {
  const saved = []
  const ensure = createIngredientUnderstandingLoader(
    async () => { throw new Error('backend unavailable') },
    (scanId, value) => saved.push({ scanId, value }),
  )

  const result = await ensure('saved-scan', ['salt'], null)

  assert.deepEqual(result, { status: 'unavailable', message: 'backend unavailable' })
  assert.deepEqual(saved, [{ scanId: 'saved-scan', value: result }])
})
