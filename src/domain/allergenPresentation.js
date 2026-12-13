function evidenceExists(evidence) {
  const value = evidence?.value
  return Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? value.trim().length > 0 : value !== null && value !== undefined
}

export function getAllergenNotice(allergens = {}) {
  const fields = [
    ['declared allergens', allergens.declaredContains],
    ['cross-contact statements', allergens.mayContain],
    ['allergen wording', allergens.rawText],
  ]
  const uncertain = fields.filter(([, evidence]) => evidence?.state === 'uncertain').map(([label]) => label)
  if (uncertain.length) {
    return {
      tone: 'warning',
      title: 'Allergen text needs review',
      message: `${uncertain.join(' and ')} could not be read reliably. Check that wording on the package.`,
    }
  }
  if (!fields.some(([, evidence]) => evidenceExists(evidence))) {
    return {
      tone: 'info',
      title: 'No allergen wording identified',
      message: 'No allergen declaration or cross-contact statement was identified in the extracted text. Check the package for this information.',
    }
  }
  return null
}
