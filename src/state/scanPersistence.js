/** Keep Google Search grounded output out of durable scan history. */
export function scansForLocalHistory(scans) {
  return scans.filter(scan => !scan.isDemo).map(scan => ({
    ...scan,
    ingredientUnderstanding: stripGroundedOutput(scan.ingredientUnderstanding),
    nutritionUnderstanding: stripGroundedOutput(scan.nutritionUnderstanding),
  }))
}

function stripGroundedOutput(value) {
  if (!value || typeof value !== 'object') return value
  const catalogueOnly = { ...value }
  delete catalogueOnly.grounded_guidance
  delete catalogueOnly.grounding_skipped_terms
  return catalogueOnly
}
