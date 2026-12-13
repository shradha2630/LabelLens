function isUncertain(path, uncertainFields = []) {
  return uncertainFields.some(field => typeof field === 'string'
    && (field === path || path.startsWith(`${field}.`) || field.startsWith(`${path}.`)))
}

function ingredientName(item) {
  return typeof item === 'string' ? item : typeof item?.text === 'string' ? item.text : ''
}

function normalizeTerm(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function canonicalNutrient(value) {
  const term = normalizeTerm(value).replace(/\b(?:g|gram|grams|mg|milligram|milligrams|per|100)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (/^(?:crude )?proteins?(?: content)?$/.test(term)) return 'protein'
  if (/^total sugars?$/.test(term)) return 'sugar'
  if (/^added sugars?$/.test(term)) return 'added sugar'
  if (/^(?:saturated|saturates) fat$/.test(term)) return 'saturated fat'
  if (/^trans fat$/.test(term)) return 'trans fat'
  if (/^(?:sodium|salt)$/.test(term)) return 'sodium'
  if (/^cholesterol$/.test(term)) return 'cholesterol'
  return term
}

function parseQuantity(value, fallbackUnit = '') {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const match = String(value).trim().match(/^([+-]?\d+(?:[.,]\d+)?)\s*(mg|g|grams?|kg|%)?$/i)
  if (!match) return null
  const amount = Number(match[1].replace(',', '.'))
  const unit = (match[2] || fallbackUnit).toLocaleLowerCase()
  if (!Number.isFinite(amount) || amount < 0) return null
  let grams
  if (unit === 'mg') grams = amount / 1000
  else if (['g', 'gram', 'grams'].includes(unit)) grams = amount
  else if (unit === 'kg') grams = amount * 1000
  return { amount, unit, grams, precision: (match[1].split(/[.,]/)[1] || '').length }
}

function quantitiesOverlap(first, second) {
  if (!first || !second) return false
  const firstHalfStep = 0.5 * (10 ** -first.precision)
  const secondHalfStep = 0.5 * (10 ** -second.precision)
  return Math.abs(first.amount - second.amount) < firstHalfStep + secondHalfStep
}

function nutritionRows(extraction, nutrient, sections = ['per_100g', 'per_serving']) {
  return sections.flatMap(section => {
    const rows = extraction.nutrition?.[section]
    if (!Array.isArray(rows)) return []
    return rows.flatMap((row, index) => {
      if (!row || typeof row !== 'object' || canonicalNutrient(row.nutrient) !== nutrient) return []
      const nutrientUnit = /\bmg\b/i.test(row.nutrient) ? 'mg' : /\b(?:g|grams?)\b/i.test(row.nutrient) ? 'g' : ''
      return [{
        path: `nutrition.${section}.${index}`,
        value: row,
        section,
        quantity: parseQuantity(row.amount, nutrientUnit),
      }]
    })
  })
}

function evidenceForIngredientRows(ingredients, predicate) {
  return ingredients.flatMap((item, index) => {
    const name = ingredientName(item)
    return name && predicate(name)
      ? [{ path: `ingredients.items.${index}`, value: item }]
      : []
  })
}

function amountClaim(claim, nutrient) {
  const escaped = nutrient === 'protein' ? 'proteins?' : nutrient
  const percent = claim.match(new RegExp(`(?:(${escaped})\\s*)?(\\d+(?:[.,]\\d+)?)\\s*%\\s*(?:of\\s*)?(?:${escaped})?`, 'i'))
  if (percent && /%/.test(percent[0]) && /protein/i.test(claim)) {
    return { kind: 'percent', quantity: parseQuantity(`${percent[2].replace(',', '.')}%`) }
  }
  const direct = claim.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(mg|g|grams?)\\s*(?:of\\s*)?${escaped}`, 'i'))
  if (direct) return { kind: 'mass', quantity: parseQuantity(`${direct[1]} ${direct[2]}`) }
  return null
}

function compareProteinClaim(claim, extraction, uncertainFields, claimIndex) {
  const parsedClaim = amountClaim(claim, 'protein')
  if (!parsedClaim) return null
  const basisSpecified = /per\s*100\s*g/i.test(claim)
  let candidateRows = nutritionRows(extraction, 'protein', parsedClaim.kind === 'percent' || basisSpecified
    ? ['per_100g']
    : ['per_100g', 'per_serving'])
  let servingSizeEvidence = null

  if (parsedClaim.kind === 'percent' && !candidateRows.some(row => row.quantity?.grams !== undefined)) {
    const servingRows = nutritionRows(extraction, 'protein', ['per_serving'])
    const servingSize = extraction.nutrition?.serving_size
    const servingMass = parseQuantity(servingSize, /\bmg\b/i.test(String(servingSize)) ? 'mg' : /\b(?:g|grams?)\b/i.test(String(servingSize)) ? 'g' : '')
    if (servingRows.length) candidateRows = servingRows
    if (servingRows.length && servingMass?.grams > 0) {
      candidateRows = servingRows.map(row => ({
        ...row,
        quantity: row.quantity?.grams === undefined ? null : {
          amount: (row.quantity.grams / servingMass.grams) * 100,
          unit: '%',
          grams: undefined,
          precision: Math.max(row.quantity.precision, servingMass.precision),
        },
      }))
      servingSizeEvidence = { path: 'nutrition.serving_size', value: servingSize }
    }
  }

  const usable = candidateRows.filter(row => {
    if (!row.quantity) return false
    if (parsedClaim.kind !== 'percent') return row.quantity.grams !== undefined
    return row.section === 'per_100g'
      ? row.quantity.grams !== undefined
      : Boolean(servingSizeEvidence && row.quantity.unit === '%')
  })
  const evidence = candidateRows.map(({ path, value }) => ({ path, value }))
  if (servingSizeEvidence) evidence.push(servingSizeEvidence)
  const uncertain = isUncertain(`front_of_pack_claims.${claimIndex}`, uncertainFields)
    || evidence.some(item => isUncertain(item.path, uncertainFields))
  if (uncertain) {
    return { outcome: 'needs_more_evidence', reason: 'The protein claim or the selected nutrition value is marked OCR-uncertain.', evidence, uncertainty_present: true }
  }
  if (!usable.length) {
    return { outcome: 'needs_more_evidence', reason: 'A readable protein amount with a comparable per-100g or serving basis was not extracted.', evidence, uncertainty_present: false }
  }

  const claimValue = parsedClaim.kind === 'percent'
    ? { amount: parsedClaim.quantity.amount, precision: parsedClaim.quantity.precision }
    : parsedClaim.quantity
  const matches = usable.some(row => {
    const labelAmount = parsedClaim.kind === 'percent'
      ? row.section === 'per_100g' ? row.quantity.grams : row.quantity.amount
      : row.quantity.grams
    if (labelAmount === undefined) return false
    const labelQuantity = { amount: labelAmount, precision: row.quantity.precision }
    return quantitiesOverlap(claimValue, labelQuantity)
  })

  if (matches && parsedClaim.kind === 'percent') {
    return { outcome: 'supported_by_label', reason: 'The front percentage matches the extracted protein grams per 100 g; these are equivalent mass fractions for the same basis.', evidence, uncertainty_present: false }
  }
  if (matches && parsedClaim.kind === 'mass' && basisSpecified) {
    return { outcome: 'supported_by_label', reason: 'The front protein amount matches the extracted per-100g protein value.', evidence, uncertainty_present: false }
  }
  if (matches) {
    return { outcome: 'consistent_with_label', reason: 'The stated protein amount matches a readable nutrition value, but the front claim does not specify the same serving basis.', evidence, uncertainty_present: false }
  }
  if (parsedClaim.kind === 'mass' && !basisSpecified) {
    return { outcome: 'needs_more_evidence', reason: 'The amount could not be compared because the front claim does not specify a serving basis.', evidence, uncertainty_present: false }
  }
  return { outcome: 'contradicted_by_label', reason: 'The readable protein amount on the package does not match the numeric front claim on a comparable basis.', evidence, uncertainty_present: false }
}

function comparePackCountClaim(claim, extraction, uncertainFields, claimIndex) {
  const match = claim.match(/\b(\d+)\s+(?:individual\s+)?packs?\s+inside\b/i)
  if (!match) return null
  const claimCount = Number(match[1])
  const rawPackCount = extraction.other_label_information?.pack_count
  const packTextCount = typeof rawPackCount === 'string' ? rawPackCount.match(/\b(\d+)\s+(?:individual\s+)?packs?\b/i) : null
  const servingsCount = Number(extraction.nutrition?.servings_per_pack)
  const evidence = []
  if (packTextCount) evidence.push({ path: 'other_label_information.pack_count', value: rawPackCount })
  if (Number.isFinite(servingsCount) && servingsCount > 0) evidence.push({ path: 'nutrition.servings_per_pack', value: extraction.nutrition.servings_per_pack })
  const countMatches = evidence.some(item => Number(String(item.value).match(/\d+/)?.[0]) === claimCount)
  const uncertain = isUncertain(`front_of_pack_claims.${claimIndex}`, uncertainFields)
    || evidence.some(item => isUncertain(item.path, uncertainFields))
  if (!evidence.length) return {
    outcome: 'needs_more_evidence', reason: 'A matching pack count was not extracted from the back label.', evidence, uncertainty_present: uncertain,
  }
  if (uncertain) return {
    outcome: 'needs_more_evidence', reason: 'The package count or front wording is marked OCR-uncertain.', evidence, uncertainty_present: true,
  }
  return {
    outcome: countMatches ? 'supported_by_label' : 'contradicted_by_label',
    reason: countMatches
      ? 'The front pack-count statement matches the extracted package count. This checks label consistency only.'
      : 'The extracted back-label count conflicts with the front pack-count statement. This is a label-text comparison only.',
    evidence,
    uncertainty_present: false,
  }
}

function classifyClaim(claim, extraction, scan, claimIndex) {
  const uncertainFields = Array.isArray(scan?.uncertainFields) ? scan.uncertainFields : []
  const ingredients = Array.isArray(extraction.ingredients?.items) ? extraction.ingredients.items : []
  const additiveExplanations = scan?.ingredientUnderstanding?.additive_explanations || []
  const claimPath = `front_of_pack_claims.${claimIndex}`
  const claimUncertain = isUncertain(claimPath, uncertainFields)

  if (/\bheart\s*[- ]?friendly\b/i.test(claim)) {
    const cardiovascular = nutritionRows(extraction, 'sodium')
      .concat(nutritionRows(extraction, 'saturated fat'))
      .concat(nutritionRows(extraction, 'trans fat'))
      .concat(nutritionRows(extraction, 'cholesterol'))
    return {
      outcome: 'needs_more_evidence',
      reason: cardiovascular.length
        ? 'Some relevant nutrition values are listed, but this claim needs its applicable regulatory criteria and broader evidence; nutrition values alone do not establish it.'
        : 'Protein content does not establish a heart-health claim; relevant nutrition values and applicable regulatory criteria are not available for this assessment.',
      evidence: cardiovascular.map(({ path, value }) => ({ path, value })),
      uncertainty_present: claimUncertain || cardiovascular.some(row => isUncertain(row.path, uncertainFields)),
    }
  }

  const protein = compareProteinClaim(claim, extraction, uncertainFields, claimIndex)
  if (protein) return protein

  const packCount = comparePackCountClaim(claim, extraction, uncertainFields, claimIndex)
  if (packCount) return packCount

  if (/\bno\s+(?:added\s+)?preservatives?\b|\bwithout\s+(?:added\s+)?preservatives?\b/i.test(claim)) {
    const evidence = []
    for (const additive of additiveExplanations) {
      if (additive.status !== 'known' || !additive.functional_categories?.some(category => /preservative/i.test(category))) continue
      const terms = [additive.input, additive.matched_term, additive.canonical_name].filter(Boolean).map(normalizeTerm)
      evidence.push(...evidenceForIngredientRows(ingredients, item => terms.includes(normalizeTerm(ingredientName(item)))
        || Boolean(additive.input && ingredientName(item).includes(additive.input))))
    }
    const uniqueEvidence = [...new Map(evidence.map(item => [item.path, item])).values()]
    if (uniqueEvidence.length) {
      const uncertain = claimUncertain || uniqueEvidence.some(item => isUncertain(item.path, uncertainFields))
      return {
        outcome: uncertain ? 'needs_more_evidence' : 'contradicted_by_label',
        reason: uncertain
          ? 'The extracted ingredient wording is OCR-uncertain, so the apparent preservative conflict needs a visual check.'
          : 'The ingredient list includes a catalogue-identified preservative. Its use in this product is not independently established, but the declaration conflicts with the front wording.',
        evidence: uniqueEvidence,
        uncertainty_present: uncertain,
      }
    }
    const rawText = extraction.ingredients?.raw_text
    if (scan?.demoReview?.ingredientListComplete === true) {
      const uncertain = claimUncertain || uncertainFields.some(field => typeof field === 'string' && /^ingredients(?:[._]|$)/i.test(field))
      return {
        outcome: uncertain ? 'needs_more_evidence' : 'consistent_with_label',
        reason: uncertain
          ? 'The prepared ingredient panel is marked uncertain, so this claim needs a visual review.'
          : 'No catalogue-identified preservative appears in the complete photographed ingredient panel. This is consistent with the wording, not independent verification of the formulation.',
        evidence: [{ path: 'ingredients.raw_text', value: rawText }],
        uncertainty_present: uncertain,
      }
    }
    const ingredientUncertain = uncertainFields.some(field => typeof field === 'string' && /^ingredients(?:[._]|$)/i.test(field))
    return {
      outcome: 'needs_more_evidence',
      reason: ingredientUncertain
        ? 'The ingredient text is marked OCR-uncertain, so preservative absence cannot be checked reliably.'
        : !rawText
          ? 'Ingredient text was not extracted, so this claim cannot be checked.'
          : 'No catalogue-identified preservative was found among the extracted ingredients; this does not establish its absence.',
      evidence: [],
      uncertainty_present: claimUncertain || ingredientUncertain,
    }
  }

  if (/\bno\s+added\s+sugars?\b|\bwithout\s+added\s+sugars?\b/i.test(claim)) {
    const evidence = []
    const ingredientExplanations = scan?.ingredientUnderstanding?.ingredient_explanations || []
    const knownSugarTerms = ingredientExplanations
      .filter(item => item.status === 'known' && item.canonical_name === 'sugar')
      .map(item => normalizeTerm(item.input))
    evidence.push(...evidenceForIngredientRows(ingredients, item => knownSugarTerms.includes(normalizeTerm(ingredientName(item)))))
    for (const section of ['per_serving', 'per_100g']) {
      const rows = extraction.nutrition?.[section]
      if (!Array.isArray(rows)) continue
      rows.forEach((row, index) => {
        if (/\badded\s+sugars?\b/i.test(row?.nutrient || '') && parseQuantity(row.amount)?.amount > 0) {
          evidence.push({ path: `nutrition.${section}.${index}`, value: row })
        }
      })
    }
    if (evidence.length) {
      const uncertain = claimUncertain || evidence.some(item => isUncertain(item.path, uncertainFields))
      return {
        outcome: uncertain ? 'needs_more_evidence' : 'contradicted_by_label',
        reason: uncertain ? 'Potentially conflicting sugar evidence is marked OCR-uncertain.' : 'The extracted label includes a sugar ingredient or a positive added-sugars declaration.',
        evidence,
        uncertainty_present: uncertain,
      }
    }
    return {
      outcome: 'needs_more_evidence',
      reason: 'No direct contradiction was identified in the extracted ingredients or added-sugars rows; missing evidence does not confirm the claim.',
      evidence: [],
      uncertainty_present: claimUncertain || uncertainFields.some(field => typeof field === 'string' && /^(ingredients|nutrition)(?:[._]|$)/i.test(field)),
    }
  }

  if (/\bno\s+artificial\s+colou?rs?\b/i.test(claim)) {
    const explicitArtificial = evidenceForIngredientRows(ingredients, item => /\b(?:artificial|synthetic)\s+(?:food\s+)?colou?rs?\b/i.test(ingredientName(item)))
    if (explicitArtificial.length) {
      const uncertain = claimUncertain || explicitArtificial.some(item => isUncertain(item.path, uncertainFields))
      return {
        outcome: uncertain ? 'needs_more_evidence' : 'contradicted_by_label',
        reason: uncertain ? 'The extracted colour declaration is OCR-uncertain.' : 'The ingredient text explicitly identifies an artificial or synthetic colour.',
        evidence: explicitArtificial,
        uncertainty_present: uncertain,
      }
    }
    const syntheticCatalogueColours = additiveExplanations.filter(item => item.status === 'known'
      && (item.canonical_name === 'Tartrazine' || /synthetic food colou?r/i.test(item.what_it_does || '')))
    const syntheticEvidence = syntheticCatalogueColours.flatMap(additive => evidenceForIngredientRows(ingredients, item => {
      const label = ingredientName(item)
      return /\bINS\s*102\b/i.test(label)
        || normalizeTerm(label).includes(normalizeTerm(additive.canonical_name))
    }))
    if (syntheticEvidence.length) {
      const uncertain = claimUncertain || syntheticEvidence.some(item => isUncertain(item.path, uncertainFields))
      return {
        outcome: uncertain ? 'needs_more_evidence' : 'contradicted_by_label',
        reason: uncertain
          ? 'The package lists a colour matched to the catalogue as synthetic Tartrazine, but the relevant label text is uncertain.'
          : 'The package lists Tartrazine (INS 102), which the registered additive catalogue identifies as a synthetic food colour. This is a label-text conflict, not independent product testing or a regulatory verdict.',
        evidence: syntheticEvidence,
        uncertainty_present: uncertain,
      }
    }
    const colour = additiveExplanations.filter(item => item.status === 'known'
      && item.functional_categories?.some(category => /colou?r/i.test(category)))
    const evidence = colour.flatMap(additive => evidenceForIngredientRows(ingredients, item =>
      [additive.input, additive.matched_term, additive.canonical_name].filter(Boolean).some(term => normalizeTerm(term) === normalizeTerm(ingredientName(item)))))
    if (evidence.length) {
      return {
        outcome: 'consistent_with_label',
        reason: 'A colour additive is listed, but the extracted evidence does not establish whether it is artificial or natural.',
        evidence,
        uncertainty_present: claimUncertain || evidence.some(item => isUncertain(item.path, uncertainFields)),
      }
    }
    if (scan?.demoReview?.ingredientListComplete === true) {
      const uncertain = claimUncertain || uncertainFields.some(field => typeof field === 'string' && /^ingredients(?:[._]|$)/i.test(field))
      return {
        outcome: uncertain ? 'needs_more_evidence' : 'consistent_with_label',
        reason: uncertain
          ? 'The photographed ingredient panel is marked uncertain, so the colour claim needs review.'
          : 'No colour is declared in the complete photographed ingredient panel. This is consistent with the wording, not independent verification of the formulation.',
        evidence: [{ path: 'ingredients.raw_text', value: extraction.ingredients?.raw_text }],
        uncertainty_present: uncertain,
      }
    }
    return {
      outcome: 'needs_more_evidence',
      reason: 'No colour source with readable evidence about whether it is artificial was identified.',
      evidence: [],
      uncertainty_present: claimUncertain || uncertainFields.some(field => typeof field === 'string' && /^ingredients(?:[._]|$)/i.test(field)),
    }
  }

  if (/\b100\s*%\s*real\s+vegetables?\b/i.test(claim)) {
    const evidence = evidenceForIngredientRows(ingredients, item => /\bvegetables?\b/i.test(ingredientName(item)))
    return {
      outcome: evidence.length ? 'consistent_with_label' : 'needs_more_evidence',
      reason: evidence.length
        ? 'Vegetable wording appears in the ingredient list, but that list alone does not establish the complete “100% real vegetable” claim.'
        : 'The extracted ingredients do not provide enough evidence to establish what “100% real vegetable” means for this product.',
      evidence,
      uncertainty_present: claimUncertain || evidence.some(item => isUncertain(item.path, uncertainFields)),
    }
  }

  if (/\b100\s*%\s*vegetarian\b/i.test(claim) && scan?.demoReview?.ingredientListComplete === true) {
    const evidence = []
    const mark = extraction.other_label_information?.vegetarian_mark
    if (mark) evidence.push({ path: 'other_label_information.vegetarian_mark', value: mark })
    if (extraction.ingredients?.raw_text) evidence.push({ path: 'ingredients.raw_text', value: extraction.ingredients.raw_text })
    const uncertain = claimUncertain || evidence.some(item => isUncertain(item.path, uncertainFields))
    return {
      outcome: uncertain ? 'needs_more_evidence' : 'consistent_with_label',
      reason: uncertain
        ? 'The vegetarian mark or ingredient wording is uncertain.'
        : 'The photographed package shows a vegetarian symbol and a complete ingredient transcription with no conflicting ingredient identified. This is package consistency only, not independent recipe or regulatory verification.',
      evidence,
      uncertainty_present: uncertain,
    }
  }

  if (/\bhigh\s+protein\b/i.test(claim)) {
    const rows = nutritionRows(extraction, 'protein')
    return {
      outcome: 'needs_more_evidence',
      reason: rows.length
        ? 'Protein is declared on the label, but the applicable verified criterion for “high protein” is not configured.'
        : 'A readable protein value and the applicable verified criterion for “high protein” are not available.',
      evidence: rows.map(({ path, value }) => ({ path, value })),
      uncertainty_present: claimUncertain || rows.some(row => isUncertain(row.path, uncertainFields)),
    }
  }

  return {
    outcome: 'needs_more_evidence',
    reason: 'The available extracted fields do not establish this claim. No conclusion has been inferred.',
    evidence: [],
    uncertainty_present: claimUncertain,
  }
}

export function assessExtractedClaims(scan) {
  const extraction = scan?.rawExtraction || {}
  const claims = Array.isArray(extraction.front_of_pack_claims) ? extraction.front_of_pack_claims : []
  return claims
    .filter(claim => typeof claim === 'string' && claim.trim())
    .map((claim, claimIndex) => {
      const assessment = classifyClaim(claim, extraction, scan, claimIndex)
      if (assessment.uncertainty_present && assessment.outcome !== 'needs_more_evidence') {
        assessment.outcome = 'needs_more_evidence'
        assessment.reason = 'Relevant front-claim or back-label evidence is marked OCR-uncertain.'
      } else if (assessment.uncertainty_present && !/uncertain/i.test(assessment.reason)) {
        assessment.reason += ' Relevant extracted text is also marked OCR-uncertain.'
      }
      return {
        claim,
        claim_path: `front_of_pack_claims.${claimIndex}`,
        status: assessment.outcome,
        outcome: assessment.outcome,
        reason: assessment.reason,
        evidence: assessment.evidence,
        uncertainty_present: assessment.uncertainty_present,
        assessment_scope: 'Extracted-text evidence comparison only; not legal compliance or product-safety verification.',
      }
    })
}
