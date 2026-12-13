function isUncertain(path, uncertainFields) {
  const normalizedPath = path.toLowerCase().replaceAll('_', '.').replaceAll('..', '.')

  return uncertainFields.some(field => {
    if (typeof field !== 'string') return false
    const normalizedField = field.toLowerCase().replaceAll('_', '.').replaceAll('..', '.')
    return normalizedField === normalizedPath
      || normalizedPath.endsWith(`.${normalizedField}`)
      || normalizedField.endsWith(`.${normalizedPath}`)
  })
}

function hasValue(value) {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  return true
}

function makeEvidence(value, path, uncertainFields) {
  const uncertain = isUncertain(path, uncertainFields)
  return {
    value: value ?? null,
    state: uncertain ? 'uncertain' : hasValue(value) ? 'extracted' : 'not_extracted',
    sourcePath: path
  }
}

function normalizeNutritionRows(value, path, uncertainFields) {
  if (!Array.isArray(value)) return value

  return value.map((row, index) => {
    const rowPath = `${path}.${index}`
    const state = isUncertain(rowPath, uncertainFields)
      ? 'uncertain'
      : hasValue(row) ? 'extracted' : 'not_extracted'

    if (typeof row === 'string') {
      return { kind: 'text', text: row, raw: row, state }
    }

    if (row && typeof row === 'object' && !Array.isArray(row)) {
      return {
        kind: 'pair',
        nutrient: row.nutrient ?? null,
        amount: row.amount ?? null,
        raw: row,
        state
      }
    }

    return { kind: 'unparsed', raw: row, state }
  })
}

function normalizeIngredientItems(value, path, uncertainFields) {
  if (!Array.isArray(value)) return value

  return value.map((item, index) => ({
    text: typeof item === 'string' ? item : null,
    raw: item,
    index,
    state: isUncertain(`${path}.${index}`, uncertainFields)
      ? 'uncertain'
      : hasValue(item) ? 'extracted' : 'not_extracted'
  }))
}

export function normalizeExtractionResponse(response, metadata = {}) {
  const extraction = response?.data ?? response ?? {}
  const uncertainFields = Array.isArray(extraction.uncertain_fields)
    ? extraction.uncertain_fields
    : []
  const warnings = Array.isArray(response?.validation_warnings)
    ? response.validation_warnings
    : []
  const ingredients = extraction.ingredients && typeof extraction.ingredients === 'object'
    ? extraction.ingredients
    : {}
  const allergens = extraction.allergens && typeof extraction.allergens === 'object'
    ? extraction.allergens
    : {}
  const nutrition = extraction.nutrition && typeof extraction.nutrition === 'object'
    ? extraction.nutrition
    : {}
  const rawOtherInformation = extraction.other_label_information
    && typeof extraction.other_label_information === 'object'
    ? extraction.other_label_information
    : {}

  const otherLabelInformation = Object.fromEntries(
    Object.entries(rawOtherInformation).map(([key, value]) => [
      key,
      makeEvidence(value, `other_label_information.${key}`, uncertainFields)
    ])
  )

  return {
    id: metadata.id,
    scannedAt: metadata.scannedAt,
    imageCount: response?.images_received ?? metadata.imageCount ?? null,
    productName: makeEvidence(extraction.product_name, 'product_name', uncertainFields),
    ingredients: {
      rawText: makeEvidence(ingredients.raw_text, 'ingredients.raw_text', uncertainFields),
      items: makeEvidence(
        normalizeIngredientItems(ingredients.items, 'ingredients.items', uncertainFields),
        'ingredients.items',
        uncertainFields
      )
    },
    allergens: {
      declaredContains: makeEvidence(allergens.declared_contains, 'allergens.declared_contains', uncertainFields),
      mayContain: makeEvidence(allergens.may_contain, 'allergens.may_contain', uncertainFields),
      rawText: makeEvidence(allergens.raw_text, 'allergens.raw_text', uncertainFields)
    },
    nutrition: {
      servingSize: makeEvidence(nutrition.serving_size, 'nutrition.serving_size', uncertainFields),
      servingsPerPack: makeEvidence(nutrition.servings_per_pack, 'nutrition.servings_per_pack', uncertainFields),
      per100g: makeEvidence(
        normalizeNutritionRows(nutrition.per_100g, 'nutrition.per_100g', uncertainFields),
        'nutrition.per_100g',
        uncertainFields
      ),
      perServing: makeEvidence(
        normalizeNutritionRows(nutrition.per_serving, 'nutrition.per_serving', uncertainFields),
        'nutrition.per_serving',
        uncertainFields
      ),
      percentRda: makeEvidence(
        normalizeNutritionRows(nutrition.percent_rda, 'nutrition.percent_rda', uncertainFields),
        'nutrition.percent_rda',
        uncertainFields
      )
    },
    otherLabelInformation,
    uncertainFields,
    validationWarnings: warnings,
    ingredientUnderstanding: null,
    nutritionUnderstanding: null,
    rawExtraction: extraction
  }
}

export function evidenceText(evidence, fallback = 'Not extracted') {
  const value = evidence?.value
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  return fallback
}

export function displayRawValue(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) {
    return value.map(displayRawValue).filter(Boolean).join(', ')
  }
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => `${key}: ${displayRawValue(item)}`)
      .join(' · ')
  }
  return ''
}
