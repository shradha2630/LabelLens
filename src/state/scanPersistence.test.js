import assert from 'node:assert/strict'
import { scansForLocalHistory } from './scanPersistence.js'

const input = [{
  id: 'scan-1',
  ingredientUnderstanding: {
    status: 'success',
    ingredient_explanations: [{ input: 'salt', status: 'known' }],
    grounded_guidance: [{ answer: 'grounded response', search_suggestions: '<div>search</div>' }],
  },
  nutritionUnderstanding: {
    status: 'success',
    grounded_guidance: [{ answer: 'grounded nutrition response' }],
  },
}]

const stored = scansForLocalHistory(input)
assert.equal(stored[0].ingredientUnderstanding.ingredient_explanations[0].input, 'salt')
assert.equal('grounded_guidance' in stored[0].ingredientUnderstanding, false)
assert.equal('grounded_guidance' in stored[0].nutritionUnderstanding, false)
assert.equal(input[0].ingredientUnderstanding.grounded_guidance[0].answer, 'grounded response')

const withDemo = scansForLocalHistory([...input, { id: 'demo-bambino-soya', isDemo: true }])
assert.deepEqual(withDemo.map(scan => scan.id), ['scan-1'])
