import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getFssaiLicenceEvidence } from './fssaiVerification.js'

test('missing licence text remains neutral and unverified', () => {
  const result = getFssaiLicenceEvidence({ other_label_information: { other_text: [] } })

  assert.equal(result.status, 'unverified')
  assert.equal(result.number, null)
  assert.equal(result.verificationSource, null)
  assert.equal(result.checkedAt, null)
})

test('printed licence number is extracted as evidence but never marked verified', () => {
  const result = getFssaiLicenceEvidence({
    other_label_information: { other_text: ['FSSAI Lic. No. 12345678901234'] },
  })

  assert.equal(result.status, 'unverified')
  assert.equal(result.number, '12345678901234')
  assert.equal(result.evidenceState, 'extracted')
  assert.match(result.extractedText, /FSSAI Lic\. No\. 12345678901234/)
})

test('uncertain OCR evidence remains unverified and keeps its uncertainty state', () => {
  const result = getFssaiLicenceEvidence({
    other_label_information: { other_text: ['FSSAI 12345678901234'] },
  }, ['other_label_information.other_text.0'])

  assert.equal(result.status, 'unverified')
  assert.equal(result.number, '12345678901234')
  assert.equal(result.evidenceState, 'uncertain')
})

test('dedicated extracted licence field is still unverified and can report unreadable OCR', () => {
  const extracted = getFssaiLicenceEvidence({
    other_label_information: { fssai_license_number: '12345678901234' },
  })
  const unreadable = getFssaiLicenceEvidence({
    other_label_information: { fssai_license_number: null },
  }, ['other_label_information.fssai_license_number'])

  assert.equal(extracted.status, 'unverified')
  assert.equal(extracted.number, '12345678901234')
  assert.equal(unreadable.status, 'unverified')
  assert.equal(unreadable.evidenceState, 'uncertain')
})

test('multiple extracted licence numbers remain unverified until an official check exists', () => {
  const result = getFssaiLicenceEvidence({
    other_label_information: {
      fssai_license_number: '12345678901234',
      fssai_license_numbers: ['12345678901234', '98765432109876'],
    },
  })

  assert.equal(result.status, 'unverified')
  assert.deepEqual(result.numbers, ['12345678901234', '98765432109876'])
  assert.equal(result.verificationSource, null)
  assert.equal(result.checkedAt, null)
})
