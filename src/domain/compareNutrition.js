function normalizePath(value) {
  return value.toLowerCase().replaceAll('_', '.')
}

const amountPattern = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(g|grams?|mg|milligrams?|kg|kilograms?|mcg|µg|μg|ml|milliliters?|l|liters?|kcal|kilocalories?|kj|kilojoules?|%|percent)\s*$/i

/** Parse only explicit, nonnegative amounts with a recognized unit. */
export function parseComparableAmount(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const match = String(value).match(amountPattern)
  if (!match) return null

  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount < 0) return null

  const rawUnit = match[2].toLowerCase()
  const unit = /^(g|gram|grams)$/.test(rawUnit) ? 'g'
    : /^(mg|milligram|milligrams)$/.test(rawUnit) ? 'mg'
      : /^(kg|kilogram|kilograms)$/.test(rawUnit) ? 'kg'
        : /^(mcg|µg|μg)$/.test(rawUnit) ? 'µg'
          : /^(ml|milliliter|milliliters)$/.test(rawUnit) ? 'ml'
            : /^(l|liter|liters)$/.test(rawUnit) ? 'l'
              : /^(kcal|kilocalorie|kilocalories)$/.test(rawUnit) ? 'kcal'
                : /^(kj|kilojoule|kilojoules)$/.test(rawUnit) ? 'kJ' : '%'

  return { amount, unit }
}

export function getComparableAmounts(firstRow, secondRow) {
  if (firstRow?.kind !== 'pair' || secondRow?.kind !== 'pair'
    || firstRow.state !== 'extracted' || secondRow.state !== 'extracted') return null

  const first = parseComparableAmount(firstRow.amount)
  const second = parseComparableAmount(secondRow.amount)
  if (!first || !second || first.unit !== second.unit) return null
  return { first, second }
}

function rowLabel(row) {
  if (row?.kind === 'pair' && typeof row.nutrient === 'string') return row.nutrient
  if (row?.kind === 'text' && typeof row.text === 'string') return row.text
  return null
}

function rowKey(row, index, field, explanations) {
  const path = `nutrition.${field}.${index}`
  const guidance = explanations.find(item => item.path === path && item.status === 'known')
  const canonical = guidance?.canonical_name
  const label = rowLabel(row)
  const key = canonical || label
  return key ? normalizePath(key.trim()) : `unmatched-row-${index}`
}

function groupRows(rows, field, explanations) {
  const grouped = new Map()
  rows.forEach((row, index) => {
    const key = rowKey(row, index, field, explanations)
    const group = grouped.get(key) || []
    group.push(row)
    grouped.set(key, group)
  })
  return grouped
}

/** Pair by exact catalogue identity where available, otherwise exact label text.
 * Duplicate rows pair by occurrence; unmatched rows remain in the result.
 */
export function pairNutritionRows(
  firstRows = [],
  secondRows = [],
  field,
  firstExplanations = [],
  secondExplanations = [],
) {
  const first = groupRows(firstRows, field, firstExplanations)
  const second = groupRows(secondRows, field, secondExplanations)
  const keys = [...first.keys(), ...[...second.keys()].filter(key => !first.has(key))]
  const pairs = []

  for (const key of keys) {
    const left = first.get(key) || []
    const right = second.get(key) || []
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      pairs.push({ first: left[index] ?? null, second: right[index] ?? null })
    }
  }

  return pairs
}

export function isPathUncertain(path, uncertainFields = []) {
  const normalizedPath = normalizePath(path)
  return uncertainFields.some(field => {
    if (typeof field !== 'string') return false
    const normalizedField = normalizePath(field)
    return normalizedPath === normalizedField
      || normalizedPath.endsWith(`.${normalizedField}`)
      || normalizedField.startsWith(`${normalizedPath}.`)
  })
}
