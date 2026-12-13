async function readResponse(response) {
  const text = await response.text()
  let payload = {}

  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = { detail: text }
    }
  }

  if (!response.ok) {
    const detail = payload.detail
    const message = typeof detail === 'string'
      ? detail
      : detail?.message || `Request failed (${response.status}).`
    throw new Error(message)
  }

  return payload
}

export async function analyseLabel(captures) {
  const formData = new FormData()

  for (const stage of ['front', 'back', 'ingredients', 'nutrition']) {
    if (captures[stage]?.file) {
      formData.append(stage, captures[stage].file)
    }
  }

  return readResponse(await fetch('/api/analyse', {
    method: 'POST',
    body: formData
  }))
}

export async function understandIngredients(ingredients) {
  return readResponse(await fetch('/api/understand', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ingredients })
  }))
}

export async function understandNutrition(nutrition) {
  return readResponse(await fetch('/api/nutrition/understand', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nutrition })
  }))
}

export async function askLabelLens(question, label, responseLanguage) {
  return readResponse(await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, label, response_language: responseLanguage })
  }))
}

export async function getClaimReferences() {
  return readResponse(await fetch('/api/claims/references'))
}

export async function researchClaims(claims) {
  return readResponse(await fetch('/api/claims/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ claims })
  }))
}
