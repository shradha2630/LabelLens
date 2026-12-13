import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getAllergenNotice } from './allergenPresentation.js'

const evidence = (value, state = value?.length ? 'extracted' : 'not_extracted') => ({ value, state })

test('complete declared and precautionary allergen text does not add a generic warning', () => {
  const notice = getAllergenNotice({
    declaredContains: evidence(['Wheat']),
    mayContain: evidence(['Milk']),
    rawText: evidence('Contains wheat; may contain milk'),
  })
  assert.equal(notice, null)
})

test('empty extraction gives a brief neutral notice without implying allergen-free status', () => {
  const notice = getAllergenNotice({
    declaredContains: evidence([]), mayContain: evidence([]), rawText: evidence(''),
  })
  assert.match(notice.message, /No allergen declaration or cross-contact statement was identified/)
  assert.match(notice.message, /Check the package/)
  assert.doesNotMatch(notice.message, /allergen.free/i)
})

test('partial OCR identifies the specific allergen field needing review', () => {
  const notice = getAllergenNotice({
    declaredContains: evidence(['Wheat']),
    mayContain: { value: [], state: 'uncertain' },
    rawText: evidence('Contains wheat'),
  })
  assert.equal(notice.tone, 'warning')
  assert.match(notice.message, /cross-contact statements could not be read reliably/)
})

test('precautionary allergen wording remains part of the extracted evidence', () => {
  const mayContain = ['May contain traces of peanuts']
  const notice = getAllergenNotice({ mayContain: evidence(mayContain) })
  assert.equal(notice, null)
  assert.deepEqual(mayContain, ['May contain traces of peanuts'])
})
