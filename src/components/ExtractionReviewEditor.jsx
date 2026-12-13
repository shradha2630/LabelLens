import { useState } from 'react'
import { Button, Card, Icon, Notice } from './DesignSystem.jsx'
import { applyExtractionCorrections, makeCorrectionDraft } from '../domain/extractionCorrections.js'

function ReviewField({ label, hint, name, onChange, value, rows = 3 }) {
  return <label className="field-label extraction-review-field">{label}{hint && <small>{hint}</small>}<textarea name={name} onChange={onChange} rows={rows} value={value} /></label>
}

export default function ExtractionReviewEditor({ scan, onCancel, onSave }) {
  const [draft, setDraft] = useState(() => makeCorrectionDraft(scan))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function updateField(event) {
    setDraft(previous => ({ ...previous, [event.target.name]: event.target.value }))
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const { extraction } = applyExtractionCorrections(scan, draft)
      await onSave(extraction)
      onCancel()
    } catch (saveError) {
      setError(saveError.message || 'The reviewed label could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="extraction-review-editor">
      <div className="extraction-review-heading"><div><span className="eyebrow">MANUAL LABEL REVIEW</span><h2>Correct the extracted fields</h2><p>Compare with your package image. Values you enter are saved as your reviewed label record.</p></div><Icon>edit_note</Icon></div>
      <Notice tone="info" title="Review one field at a time">Ingredient entries use one line per top-level item. Nutrition rows use “nutrient | amount”. Keep compound ingredients together and retain units and serving bases from the package.</Notice>
      <form onSubmit={submit}>
        <div className="extraction-review-grid">
          <ReviewField label="Product name" name="productName" onChange={updateField} rows={1} value={draft.productName} />
          <ReviewField hint="Keep the package's full wording, including brackets and percentages." label="Ingredient text as printed" name="ingredientText" onChange={updateField} value={draft.ingredientText} />
          <ReviewField hint="One top-level item per line; do not split compound ingredients at internal commas." label="Ingredient entries" name="ingredientItems" onChange={updateField} value={draft.ingredientItems} />
          <ReviewField label="Declared allergens (one per line)" name="declaredAllergens" onChange={updateField} value={draft.declaredAllergens} rows={2} />
          <ReviewField label="May-contain statements (one per line)" name="mayContain" onChange={updateField} value={draft.mayContain} rows={2} />
          <ReviewField label="Allergen wording as printed" name="allergenText" onChange={updateField} value={draft.allergenText} rows={2} />
          <ReviewField hint="Each row: nutrient | amount" label="Nutrition per 100 g" name="per100g" onChange={updateField} value={draft.per100g} />
          <ReviewField hint="Each row: nutrient | amount" label="Nutrition per serving" name="perServing" onChange={updateField} value={draft.perServing} />
          <ReviewField hint="Each row: nutrient | amount, including %" label="Percent RDA" name="percentRda" onChange={updateField} value={draft.percentRda} />
          <ReviewField label="Serving size" name="servingSize" onChange={updateField} rows={1} value={draft.servingSize} />
          <ReviewField label="Servings per pack" name="servingsPerPack" onChange={updateField} rows={1} value={draft.servingsPerPack} />
          <ReviewField hint="One front-of-pack phrase per line." label="Front claims and phrases" name="frontClaims" onChange={updateField} value={draft.frontClaims} rows={2} />
          <div className="extraction-review-full"><ReviewField hint="Edit the JSON object to correct batch, manufacturer, licence and other package fields. Existing keys are retained unless you change them." label="Other package details (JSON)" name="otherInformation" onChange={updateField} value={draft.otherInformation} rows={8} /></div>
        </div>
        {error && <Notice tone="error" title="Review not saved">{error}</Notice>}
        <div className="extraction-review-actions"><Button disabled={saving} onClick={onCancel} variant="secondary" type="button">Cancel</Button><Button disabled={saving} icon={saving ? 'hourglass_top' : 'save'} type="submit">{saving ? 'Saving reviewed label…' : 'Save reviewed label'}</Button></div>
      </form>
    </Card>
  )
}
