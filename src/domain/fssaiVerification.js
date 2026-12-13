function collectLabelText(value, path = '', output = []) {
  if (typeof value === 'string') {
    output.push({ text: value, path })
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => collectLabelText(item, `${path}.${index}`, output))
  } else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => collectLabelText(item, path ? `${path}.${key}` : key, output))
  }
  return output
}

export function getFssaiLicenceEvidence(extraction = {}, uncertainFields = []) {
  const otherInformation = extraction.other_label_information || {}
  const records = collectLabelText(otherInformation)
  const hasLegacyField = Object.prototype.hasOwnProperty.call(otherInformation, 'fssai_license_number')
  const hasListField = Object.prototype.hasOwnProperty.call(otherInformation, 'fssai_license_numbers')
  const directValue = typeof otherInformation.fssai_license_number === 'string'
    ? otherInformation.fssai_license_number.trim()
    : ''
  const listedNumbers = Array.isArray(otherInformation.fssai_license_numbers)
    ? otherInformation.fssai_license_numbers.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim())
    : []
  const fssaiField = records.find(record => /fssai.*(?:licen[cs]e|registration)/i.test(record.path))
  const labeledNumber = records
    .map(record => ({ ...record, match: record.text.match(/FSSAI\s*(?:(?:lic(?:en[cs]e)?\.?|registration)(?:\s*(?:no\.?|number))?\s*)?[:#-]?\s*(\d{14})/i) }))
    .find(record => record.match)
  const record = fssaiField || labeledNumber
  const numbers = [...new Set([...listedNumbers, directValue, fssaiField?.text.match(/\b\d{14}\b/)?.[0], labeledNumber?.match?.[1]].filter(Boolean))]
  const number = numbers[0] || null
  const evidencePaths = [
    ...(hasLegacyField ? ['other_label_information.fssai_license_number'] : []),
    ...(hasListField ? ['other_label_information.fssai_license_numbers'] : []),
    ...(record?.path ? [`other_label_information.${record.path}`] : []),
  ]
  const evidencePath = evidencePaths[0] || null
  const uncertain = evidencePaths.some(evidencePath => uncertainFields.some(path => (
    typeof path === 'string' && (
      path.toLowerCase() === evidencePath.toLowerCase()
      || evidencePath.toLowerCase().endsWith(`.${path.toLowerCase()}`)
    )
  )))

  return {
    status: 'unverified',
    number,
    numbers,
    extractedText: listedNumbers.length ? listedNumbers.join(', ') : directValue || labeledNumber?.match?.[0] || (fssaiField ? fssaiField.text : null),
    evidencePath,
    evidenceState: uncertain ? 'uncertain' : number ? 'extracted' : 'not_extracted',
    verificationSource: null,
    checkedAt: null,
  }
}
