export function createIngredientUnderstandingLoader(load, save) {
  const requests = new Map()

  return function ensureIngredientUnderstanding(scanId, ingredientNames, existingUnderstanding) {
    if (existingUnderstanding || !Array.isArray(ingredientNames) || ingredientNames.length === 0) {
      return Promise.resolve(existingUnderstanding || null)
    }

    const pending = requests.get(scanId)
    if (pending) return pending

    const request = Promise.resolve()
      .then(() => load(ingredientNames))
      .then(result => {
        save(scanId, result)
        return result
      })
      .catch(error => {
        const unavailable = {
          status: 'unavailable',
          message: error?.message || 'Ingredient explanations are unavailable.'
        }
        save(scanId, unavailable)
        return unavailable
      })
      .finally(() => requests.delete(scanId))

    requests.set(scanId, request)
    return request
  }
}
