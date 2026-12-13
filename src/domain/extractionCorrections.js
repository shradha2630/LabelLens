function lines(value) {
  return String(value ?? '').split(/\r?\n/).map(item => item.trim()).filter(Boolean)
}

function nutritionLines(value) {
  return lines(value).map(line => {
    const separator = line.indexOf('|')
    if (separator < 0) return line
    const nutrient = line.slice(0, separator).trim()
    const amount = line.slice(separator + 1).trim()
    if (!nutrient || !amount) throw new Error('Nutrition rows must use “nutrient | amount” or retain their original text.')
    return { nutrient, amount }
  })
}

function asText(value) {
  return typeof value === 'string' ? value : Array.isArray(value) ? value.join('\n') : ''
}

function nutritionDraft(value) {
  if (!Array.isArray(value)) return typeof value === 'string' ? value : ''
  return asText(value.map(row => typeof row === 'string' ? row : `${row?.nutrient || ''} | ${row?.amount || ''}`))
}

export function makeCorrectionDraft(scan) {
  const extraction = scan.rawExtraction || {}
  const nutrition = extraction.nutrition || {}
  return {
    productName: typeof extraction.product_name === 'string' ? extraction.product_name : '',
    ingredientText: extraction.ingredients?.raw_text || '',
    ingredientItems: asText(extraction.ingredients?.items),
    declaredAllergens: asText(extraction.allergens?.declared_contains),
    mayContain: asText(extraction.allergens?.may_contain),
    allergenText: extraction.allergens?.raw_text || '',
    per100g: nutritionDraft(nutrition.per_100g),
    perServing: nutritionDraft(nutrition.per_serving),
    percentRda: nutritionDraft(nutrition.percent_rda),
    servingSize: nutrition.serving_size || '',
    servingsPerPack: nutrition.servings_per_pack || '',
    frontClaims: asText(extraction.front_of_pack_claims),
    otherInformation: JSON.stringify(extraction.other_label_information || {}, null, 2),
  }
}

export function applyExtractionCorrections(scan, draft, reviewedAt = new Date().toISOString()) {
  const previous = scan.rawExtraction || {}
  const next = structuredClone(previous)
  const oldNutrition = previous.nutrition || {}
  next.product_name = draft.productName.trim() || null
  next.ingredients = {
    ...(previous.ingredients || {}),
    raw_text: draft.ingredientText.trim() || null,
    items: lines(draft.ingredientItems),
  }
  next.allergens = {
    ...(previous.allergens || {}),
    declared_contains: lines(draft.declaredAllergens),
    may_contain: lines(draft.mayContain),
    raw_text: draft.allergenText.trim() || null,
  }
  next.nutrition = {
    ...oldNutrition,
    serving_size: draft.servingSize.trim() || null,
    servings_per_pack: draft.servingsPerPack.trim() || null,
    per_100g: nutritionLines(draft.per100g),
    per_serving: nutritionLines(draft.perServing),
    percent_rda: nutritionLines(draft.percentRda),
  }
  next.front_of_pack_claims = lines(draft.frontClaims)

  let editedOtherInformation
  try {
    editedOtherInformation = JSON.parse(draft.otherInformation || '{}')
  } catch {
    throw new Error('Other package details must be valid JSON before saving.')
  }
  if (!editedOtherInformation || typeof editedOtherInformation !== 'object' || Array.isArray(editedOtherInformation)) {
    throw new Error('Other package details must be a JSON object.')
  }
  next.other_label_information = editedOtherInformation

  const correctedPaths = []
  const compare = (path, before, after) => {
    if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) correctedPaths.push(path)
  }
  compare('product_name', previous.product_name, next.product_name)
  compare('ingredients.raw_text', previous.ingredients?.raw_text, next.ingredients.raw_text)
  compare('ingredients.items', previous.ingredients?.items, next.ingredients.items)
  compare('allergens.declared_contains', previous.allergens?.declared_contains, next.allergens.declared_contains)
  compare('allergens.may_contain', previous.allergens?.may_contain, next.allergens.may_contain)
  compare('allergens.raw_text', previous.allergens?.raw_text, next.allergens.raw_text)
  compare('nutrition.per_100g', oldNutrition.per_100g, next.nutrition.per_100g)
  compare('nutrition.per_serving', oldNutrition.per_serving, next.nutrition.per_serving)
  compare('nutrition.percent_rda', oldNutrition.percent_rda, next.nutrition.percent_rda)
  compare('nutrition.serving_size', oldNutrition.serving_size, next.nutrition.serving_size)
  compare('nutrition.servings_per_pack', oldNutrition.servings_per_pack, next.nutrition.servings_per_pack)
  compare('front_of_pack_claims', previous.front_of_pack_claims, next.front_of_pack_claims)
  compare('other_label_information', previous.other_label_information, next.other_label_information)

  next.uncertain_fields = (Array.isArray(previous.uncertain_fields) ? previous.uncertain_fields : []).filter(path =>
    !correctedPaths.some(corrected => path === corrected || path.startsWith(`${corrected}.`) || corrected.startsWith(`${path}.`))
  )
  next.user_reviewed_fields = [...new Set([...(previous.user_reviewed_fields || []), ...correctedPaths])]
  next.last_user_reviewed_at = reviewedAt
  return { extraction: next, correctedPaths }
}
