const summaryTargets = [
  ['Energy', /^energy\b/i],
  ['Protein', /^protein\b/i],
  ['Total sugars', /^total\s+sugars?\b/i],
  ['Sodium', /^sodium\b/i],
]

export function summarizeNutrition(nutrition = {}) {
  const sections = [
    ['per_100g', 'Per 100 g'],
    ['per_serving', 'Per serving'],
  ]
  const summary = []

  for (const [section, basis] of sections) {
    const rows = Array.isArray(nutrition[section]) ? nutrition[section] : []
    for (const [canonicalLabel, matcher] of summaryTargets) {
      const rowIndex = rows.findIndex(row => (
        row?.kind === 'pair'
        && typeof row.nutrient === 'string'
        && matcher.test(row.nutrient.trim())
      ))
      if (rowIndex < 0) continue
      const row = rows[rowIndex]
      summary.push({
        canonical_label: canonicalLabel,
        nutrient: row.nutrient,
        amount: row.amount,
        state: row.state || 'not_extracted',
        basis,
        path: `nutrition.${section}.${rowIndex}`,
      })
    }
  }

  return summary
}
