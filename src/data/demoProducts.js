import { normalizeExtractionResponse } from '../domain/normalizeExtraction.js'
import additiveCatalogue from '../../knowledge/data/additives.json' with { type: 'json' }
import ingredientCatalogue from '../../knowledge/data/ingredients.json' with { type: 'json' }
import nutritionCatalogue from '../../knowledge/data/nutrition_guidance.json' with { type: 'json' }
import registeredSources from '../../knowledge/data/sources.json' with { type: 'json' }

const soyaIngredients = ['Defatted Soya (100%)']
const pieIngredients = [
  'Refined wheat flour (maida)',
  'Milk choco covering (22.9%) (sugar, interesterified vegetable fat, milk solids (2.75%), cocoa solids (1.37%), hydrogenated vegetable oils, artificial flavouring substances (vanilla))',
  'Sugar', 'Liquid glucose', 'Refined palmolein', 'Humectant (INS 422)', 'Invert syrup',
  'Cake gel (emulsifiers [mono- and di-glycerides of fatty acids (from palm oil), salts of myristic, palmitic and stearic acids with ammonia, calcium, potassium and sodium (from palm oil), propylene glycol esters of fatty acids (from palm oil)], humectant (INS 422))',
  'Milk solids (1.61%)', 'Raising agents [INS 500(ii), INS 450(i), INS 450(vii), INS 503(ii)]',
  'Emulsifiers [polyglycerol esters of fatty acids (from palm oil), lecithin (from soyabean)]',
  'Stabilizers (INS 407, INS 415)', 'Acidity regulator (INS 330)', 'Preservative (INS 202)',
  'Hydrolysed vegetable protein', 'Nature identical flavouring substances', 'Iodized salt',
  'Flour treatment agent (INS 223)', 'Colour (INS 102)'
]

const sourceIndex = Object.fromEntries(registeredSources.map(source => [source.id, source]))

function resolveDemoAdditive(additive, input, matchedTerm, matchedBy) {
    const source_references = (additive.source_references || []).flatMap(reference => {
      const source = sourceIndex[reference.source_id]
      if (!source) return []
      return [{ ...source, ...(reference.record_url ? { record_url: reference.record_url, official_url: reference.record_url } : {}), scope: reference.scope || '' }]
    })
    return {
      input,
      status: 'known',
      matched_term: matchedTerm,
      matched_by: matchedBy,
      ins_extracted: matchedBy === 'ins_number',
      canonical_name: additive.canonical_name,
      ins_number: additive.ins_number,
      functional_categories: additive.functional_categories,
      what_it_does: additive.what_it_does,
      why_manufacturers_use_it: additive.why_manufacturers_use_it,
      label_interpretation: additive.label_interpretation,
      considerations: additive.considerations,
      source_references,
      verification_status: additive.verification_status,
      verified_on: additive.verified_on,
      indian_permission_status: 'not_assessed',
      scope: 'General additive information; not a product-specific regulatory, safety, or use assessment.',
    }
}

function resolveDemoAdditives(ingredientItems) {
  const resolved = new Map()
  for (const input of ingredientItems) {
    for (const token of input.matchAll(/\bINS\s+([0-9]+(?:[a-z])?(?:\([ivx]+\))?)/gi)) {
      const additive = additiveCatalogue.find(item => item.ins_number.toLocaleLowerCase() === token[1].toLocaleLowerCase())
      if (additive && !resolved.has(additive.id)) resolved.set(additive.id, resolveDemoAdditive(additive, input, token[0], 'ins_number'))
    }
  }

  // Some ingredient text spells out additive identities without printing their
  // INS number. Keep that distinction explicit in the explanation card.
  for (const additive of additiveCatalogue) {
    if (resolved.has(additive.id)) continue
    const codePrinted = ingredientItems.some(input => [...input.matchAll(/\bINS\s+([0-9]+(?:[a-z])?(?:\([ivx]+\))?)/gi)]
      .some(token => token[1].toLocaleLowerCase() === additive.ins_number.toLocaleLowerCase()))
    if (additive.ins_number.includes('(') && !codePrinted) continue
    const phrase = [additive.canonical_name, ...(additive.aliases || [])]
      .find(value => value.length > 5 && ingredientItems.some(input => input.toLocaleLowerCase().includes(value.toLocaleLowerCase())))
    if (phrase) {
      const labelLine = ingredientItems.find(input => input.toLocaleLowerCase().includes(phrase.toLocaleLowerCase()))
      resolved.set(additive.id, resolveDemoAdditive(additive, labelLine || phrase, phrase, 'label_name'))
    }
  }
  return [...resolved.values()]
}

function resolveDemoIngredient(input, productId) {
  const normalizedInput = input.toLocaleLowerCase().replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
  const leadingTerm = input.toLocaleLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const match = Object.entries(ingredientCatalogue).find(([canonical, entry]) =>
    canonical === leadingTerm
      || (normalizedInput === canonical || normalizedInput.startsWith(`${canonical} `))
      || (entry.aliases || []).some(alias => normalizedInput === alias.toLocaleLowerCase() || leadingTerm === alias.toLocaleLowerCase())
  )
  if (match) {
    const [canonical, entry] = match
    const source_references = (entry.source_refs || []).flatMap(reference => {
      const source = sourceIndex[reference.source_id]
      return source ? [{ ...source, scope: reference.scope || '' }] : []
    })
    return { input, status: 'known', canonical_name: canonical, ...entry, source_references, prepared_record: true }
  }

  const additiveMatches = additiveCatalogue.filter(additive => {
    const coded = [...input.matchAll(/\bINS\s+([0-9]+(?:[a-z])?(?:\([ivx]+\))?)/gi)]
      .some(token => token[1].toLocaleLowerCase() === additive.ins_number.toLocaleLowerCase())
    if (coded) return true
    if (additive.ins_number.includes('(')) return false
    return [additive.canonical_name, ...(additive.aliases || [])].some(term => term.length > 8 && input.toLocaleLowerCase().includes(term.toLocaleLowerCase()))
  })
  if (additiveMatches.length) {
    const identities = additiveMatches.map(item => item.canonical_name).join('; ')
    const classes = [...new Set(additiveMatches.flatMap(item => item.functional_categories || []))].join(', ')
    const declaredClass = input.match(/\b(humectant|raising agents?|emulsifiers?|stabilizers?|acidity regulator|preservative|flour treatment agent|colour)\b/i)?.[1]
    return {
      input,
      status: 'known',
      canonical_name: declaredClass ? `${declaredClass[0].toLocaleUpperCase()}${declaredClass.slice(1)} · ${identities}` : identities,
      category: declaredClass || 'Declared additive group',
      description: `The photographed label groups this wording as “${declaredClass || 'an additive group'}” and identifies: ${identities}. These identities and general functions come from the registered additive catalogue; the package does not state the amount or which function applies to each one.`,
      common_role: classes ? `Registered general functional classes: ${classes}. These classes do not establish the exact role of each additive in this product.` : 'No product-specific function is inferred beyond the label wording.',
      label_interpretation: 'The package wording is preserved. Catalogue identities are distinguished from the exact label text and from any INS code not printed on the package.',
      considerations: ['General additive identity and function do not establish amount, product safety, or Indian regulatory permission for this product category.'],
      source_references: [],
      prepared_record: true,
    }
  }

  const curatedIngredients = productId === 'demo-bambino-soya' ? {
    'defatted soya (100%)': {
      category: 'Soy ingredient',
      description: 'The back label lists “Defatted Soya (100%)” as the ingredient. The front calls the product soya chunks, and its nutrition panel declares 53 g protein per 100 g. The record does not infer an extraction process or a health effect.',
      common_role: 'This is the product’s sole declared ingredient in the supplied package record. The printed 100% describes the ingredient declaration; the separate nutrition panel gives the protein amount.',
    },
  } : {
    'milk choco covering (22.9%)': {
      category: 'Compound ingredient',
      description: 'The package lists milk choco covering at 22.9% and names its components: sugar, interesterified vegetable fat, milk solids (2.75%), cocoa solids (1.37%), hydrogenated vegetable oils, and artificial vanilla flavouring substances.',
      common_role: 'The label identifies this as the pie’s milk-chocolate covering. The 22.9% applies to the covering; the printed 2.75% and 1.37% apply to its milk solids and cocoa solids.',
    },
    'liquid glucose': { category: 'Syrup ingredient', description: 'The package separately lists liquid glucose. It is preserved as a syrup ingredient; the label gives no amount or ingredient source.', common_role: 'The label does not state a specific product function or quantity for this ingredient.' },
    'refined palmolein': { category: 'Vegetable oil', description: 'The package lists refined palmolein as an ingredient. No amount is stated for it.', common_role: 'The label does not state a specific product function or quantity for this ingredient.' },
    'invert syrup': { category: 'Syrup ingredient', description: 'The package separately lists invert syrup. The label does not provide its amount or detailed composition.', common_role: 'The label does not state a specific product function or quantity for this ingredient.' },
    'cake gel (emulsifiers': { category: 'Compound ingredient', description: 'The package identifies cake gel and lists the emulsifier components inside it: mono- and di-glycerides of fatty acids from palm oil; salts of myristic, palmitic and stearic acids with ammonia, calcium, potassium and sodium from palm oil; propylene glycol esters of fatty acids from palm oil; and humectant INS 422.', common_role: 'The label names the compound as cake gel and places the listed components in the emulsifier/humectant group. It gives no amounts for these components.' },
    'milk solids (1.61%)': { category: 'Milk ingredient', description: 'The package lists milk solids at 1.61% as a separate ingredient. It also lists milk solids within the milk choco covering at 2.75%; these are separate label entries.', common_role: 'This percentage applies to the separately listed milk solids entry, not to the total milk content of the product.' },
    'hydrolysed vegetable protein': { category: 'Vegetable protein ingredient', description: 'The package lists hydrolysed vegetable protein. The label does not identify the vegetable source or state an amount.', common_role: 'No specific product function or source is inferred from this wording.' },
    'nature identical flavouring substances': { category: 'Flavouring', description: 'The package lists nature identical flavouring substances but does not identify their flavour in this entry.', common_role: 'The specific flavour and amount are not stated in this ingredient phrase.' },
    'iodized salt': { category: 'Salt ingredient', description: 'The package lists iodized salt. The label does not identify the iodine compound or state an amount.', common_role: 'No specific product function or amount is inferred beyond the package wording.' },
  }
  const detailKey = Object.keys(curatedIngredients).find(key => input.toLocaleLowerCase().startsWith(key))
  const curated = detailKey ? curatedIngredients[detailKey] : null
  if (curated) {
    return {
      input, status: 'known', canonical_name: input, ...curated,
      label_interpretation: 'Prepared from the photographed package. Exact label wording and quantities are retained; this is not a finding about another batch or formulation.',
      considerations: ['The package does not state a separate amount or further composition unless shown in the label text above.'],
      source_references: [], prepared_record: true,
    }
  }

  return {
    input,
    status: 'not_in_catalogue',
    canonical_name: input,
    message: 'The package wording is retained, but the current reviewed demo notes do not support a separate explanation for this item.',
    source_references: [],
    prepared_record: true,
  }
}

function resolveDemoNutrition(extraction) {
  const explanations = []
  const rowFields = ['per_100g', 'per_serving', 'percent_rda']
  for (const field of rowFields) {
    const rows = extraction.nutrition?.[field]
    if (!Array.isArray(rows)) continue
    rows.forEach((row, index) => {
      const label = typeof row === 'string' ? row : row?.nutrient
      const entry = nutritionCatalogue.find(item => [item.canonical_name, ...(item.aliases || []), ...(item.recognized_label_names || [])]
        .some(term => term.toLocaleLowerCase() === String(label || '').toLocaleLowerCase()))
      const path = `nutrition.${field}.${index}`
      const value = typeof row === 'string' ? row : row
      if (!entry) {
        explanations.push({ path, input: label || '', label_value: value, status: 'not_in_catalogue', canonical_name: null, message: 'No exact nutrition guidance entry is available; the package row remains unchanged.', source_references: [] })
        return
      }
      const source_references = (entry.source_references || []).flatMap(reference => {
        const source = sourceIndex[reference.source_id]
        return source ? [{ ...source, ...(reference.section_or_page ? { section_or_page: reference.section_or_page } : {}), scope: reference.scope || '' }] : []
      })
      explanations.push({
        path, input: label, label_value: value, status: 'known', catalogue_id: entry.id,
        canonical_name: entry.canonical_name, explanation: entry.explanation,
        what_label_value_tells: entry.what_label_value_tells,
        interpretation_limits: entry.interpretation_limits || [], source_references,
        verification_status: entry.verification_status, reviewed_on: entry.reviewed_on,
      })
    })
  }
  return { status: 'success', nutrition_explanations: explanations, grounded_guidance: [], grounding_attempts: [] }
}

const pieAdditives = resolveDemoAdditives(pieIngredients)

function rows(entries, unit) {
  return entries.map(([nutrient, amount]) => ({ nutrient: `${nutrient} (${unit})`, amount: `${amount} ${unit}` }))
}

function pctRows(entries) {
  return entries.map(([nutrient, amount]) => ({ nutrient, amount: `${amount}%` }))
}

const soya = {
  product_name: 'Bambino Soya Chunks',
  ingredients: { raw_text: 'Defatted Soya (100%)', items: soyaIngredients },
  allergens: { declared_contains: ['Soy'], may_contain: ['Nut'], raw_text: 'Contains Soy. May contain traces of Nut.' },
  nutrition: {
    serving_size: '25 g', servings_per_pack: '8',
    per_100g: rows([
      ['Energy', '312'], ['Protein', '53'], ['Total Carbohydrates', '15'], ['Dietary Fibre', '15.5'],
      ['Total Sugars', '2.9'], ['Added Sugars', '0'], ['Total Fat', '1'], ['Saturated Fat', '0.3'],
      ['Trans Fat', '0'], ['Sodium', '441.1'], ['Cholesterol', '0'], ['Calcium', '405'], ['Iron', '22.4'],
    ].map(([name, value]) => [name, value]), 'g').map(row => {
      if (row.nutrient.startsWith('Energy')) return { nutrient: 'Energy (kcal)', amount: '312 kcal' }
      if (row.nutrient.startsWith('Sodium') || row.nutrient.startsWith('Cholesterol') || row.nutrient.startsWith('Calcium') || row.nutrient.startsWith('Iron')) {
        const nutrient = row.nutrient.split(' (')[0]
        return { nutrient: `${nutrient} (mg)`, amount: `${({ Sodium: '441.1', Cholesterol: '0', Calcium: '405', Iron: '22.4' })[nutrient]} mg` }
      }
      return row
    }),
    per_serving: [
      ['Energy', '78 kcal'], ['Protein', '13.25 g'], ['Total Carbohydrates', '3.75 g'], ['Dietary Fibre', '3.88 g'],
      ['Total Sugars', '0.73 g'], ['Added Sugars', '0.00 g'], ['Total Fat', '0.25 g'], ['Saturated Fat', '0.08 g'], ['Trans Fat', '0 g'],
      ['Sodium', '110.28 mg'], ['Calcium', '101.25 mg'], ['Iron', '5.60 mg'],
    ].map(([nutrient, amount]) => ({ nutrient, amount })),
    percent_rda: pctRows([['Energy', '3.90'], ['Total Fat', '0.37'], ['Sodium', '5.51']]),
  },
  front_of_pack_claims: ['With 53% Protein', 'No Added Preservatives', 'No Artificial Colours', 'Premium Product', 'Protein Rich', 'Heart Friendly', '100% Vegetarian', 'Use for Good Health'],
  other_label_information: {
    brand: 'Bambino',
    vegetarian_mark: 'Green vegetarian symbol is visible on the front of the photographed package.',
    net_weight: '200 g',
    marketed_by: 'Bambino Agro Industries Ltd. (registered office listed on pack)',
    fssai_license_numbers: ['10019047001381', '10019047001427', '10012026000192', '10014064000463', '10014064000410', '10014047000094'],
    fssai_license_roles: 'The package lists Bambino Agro Industries Ltd. and Ghanta Foods Pvt. Ltd. as registered office/marketed-by details; it also lists licence numbers for possible manufacturing and packing sites. The pack directs readers to identify the selected unit from the first batch-code character, which is not legible in the supplied photograph. None of these numbers has been checked against an official live record.',
    manufacturer_and_packers: 'Manufacturing and packing site details are printed as several alternatives on the back. The supplied batch code is not clear enough to assign one site to this pack.',
  },
  uncertain_fields: [],
}

const pie = {
  product_name: 'Sunfeast Dark Fantasy Yumfills Pie',
  ingredients: { raw_text: pieIngredients.join(', '), items: pieIngredients },
  allergens: { declared_contains: ['Wheat', 'Milk', 'Soy', 'Sulphite'], may_contain: ['Nut'], raw_text: 'Contains Wheat, Milk, Soy, Sulphite. May contain Nut.' },
  nutrition: {
    serving_size: '22 g', servings_per_pack: '11',
    per_100g: [
      ['Energy', '425 kcal'], ['Protein', '5.4 g'], ['Carbohydrate', '63.9 g'], ['Total Sugars', '33.1 g'],
      ['Added Sugars', '26.3 g'], ['Total Fat', '16.4 g'], ['Saturated Fat', '10.7 g'], ['Trans Fat', '0.05 g'],
      ['Cholesterol', '2.4 mg'], ['Sodium', '146.8 mg'],
    ].map(([nutrient, amount]) => ({ nutrient, amount })),
    per_serving: [
      ['Energy', '94 kcal'], ['Protein', '1.2 g'], ['Carbohydrate', '14.1 g'], ['Total Sugars', '7.3 g'],
      ['Added Sugars', '5.8 g'], ['Total Fat', '3.6 g'], ['Saturated Fat', '2.4 g'], ['Trans Fat', '0.01 g'],
      ['Cholesterol', '0.5 mg'], ['Sodium', '32.3 mg'],
    ].map(([nutrient, amount]) => ({ nutrient, amount })),
    percent_rda: pctRows([['Energy', '4.7'], ['Added Sugars', '11.6'], ['Total Fat', '5.4'], ['Saturated Fat', '10.9'], ['Trans Fat', '0.5'], ['Sodium', '1.6']]),
  },
  front_of_pack_claims: ['Deliciously soft milk-choco treat', '11 individual packs inside'],
  other_label_information: {
    brand: 'Sunfeast Dark Fantasy', category: 'Proprietary Food - Pie Cake (7.2.1)',
    net_weight: '242 g', pack_count: '11 individual packs × 22 g', mrp: '₹180',
    marketed_by: 'ITC Limited, 37 J. L. Nehru Road, Kolkata 700071', fssai_license_number: '10012031000312',
    manufacturer: 'ITC Ltd, Foods Division, Plot No. 1, Sector 11, IIE, BHEL, Haridwar (UK) - 249403', manufacturer_fssai_license_number: '10012012000154',
    batch_code: '04B06', packed_date: '23 SEP 2026', use_by_date: '19 JUN 2027',
    fssai_license_numbers: ['10012031000312', '10012012000154'],
  },
  uncertain_fields: [],
}

function makeDemo(id, title, description, extraction, images, additiveExplanations = [], demoRdaBasis = '') {
  const scan = normalizeExtractionResponse({ data: extraction, images_received: 0 }, { id, scannedAt: null, imageCount: null })
  return {
    ...scan,
    isDemo: true,
    demoTitle: title,
    demoDescription: description,
    demoSource: 'Prepared product-specific transcription from the package photographs; not generated by live OCR.',
    demoReview: { ingredientListComplete: true, basis: 'Visible full ingredient panel in the local package photograph; not independent recipe verification.' },
    demoImages: images,
    demoRdaBasis,
    ingredientUnderstanding: {
      status: 'success', ingredient_explanations: (extraction.ingredients?.items || []).map(input => resolveDemoIngredient(input, id)), additive_explanations: additiveExplanations,
      grounded_guidance: [], grounding_attempts: [],
    },
    nutritionUnderstanding: resolveDemoNutrition(extraction),
  }
}

export const demoProducts = [
  makeDemo('demo-bambino-soya', 'Bambino Soya Chunks', 'A guided sample with a short ingredient list and a protein claim.', soya, { front: '/demo-products/bambino-soya/front.jpeg', back: '/demo-products/bambino-soya/back.jpeg' }, [], 'Per 25 g serving'),
  makeDemo('demo-dark-fantasy-pie', 'Sunfeast Dark Fantasy Yumfills Pie', 'Explore a more complex packaged-food label and its declared additives.', pie, { front: '/demo-products/dark-fantasy-yumfills/front.png', back: '/demo-products/dark-fantasy-yumfills/back.jpeg' }, pieAdditives, 'Per 22 g serving'),
]

export function getDemoProduct(id) {
  return demoProducts.find(product => product.id === id) || null
}

export function resolveProductScan(scans, id) {
  return getDemoProduct(id) || scans.find(scan => scan.id === id) || null
}

export function productPath(scan) {
  return scan?.isDemo ? `/demo/${scan.id}` : `/products/${scan?.id}`
}

export function shouldShowExtractionEvidence(scan) {
  return !scan?.isDemo
}
