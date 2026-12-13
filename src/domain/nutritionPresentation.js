import { displayRawValue } from './normalizeExtraction.js'

export function nutritionRowCells(row) {
  if (row?.kind === 'pair') {
    return {
      kind: 'pair',
      label: displayRawValue(row.nutrient) || 'Unlabelled value',
      amount: displayRawValue(row.amount) || 'Amount not extracted',
      state: row.state,
      nested: /^(?:saturated|trans)\s+fat\b/i.test(String(row.nutrient || '').trim()),
    }
  }
  if (row?.kind === 'text') return { kind: 'text', text: displayRawValue(row.text), state: row.state }
  return { kind: 'unparsed', text: `Unrecognized row: ${displayRawValue(row?.raw) || 'raw value retained'}`, state: row?.state }
}

export function nutritionSummaryCells(row) {
  return {
    label: row?.nutrient || 'Nutrient not identified',
    basis: row?.basis || '',
    amount: displayRawValue(row?.amount) || 'Amount not extracted',
    state: row?.state || 'not_extracted',
  }
}
