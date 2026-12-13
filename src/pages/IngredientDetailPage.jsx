import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, Icon, Notice, PageHeading } from '../components/DesignSystem.jsx'
import { displayRawValue } from '../domain/normalizeExtraction.js'
import { useScanSession } from '../state/useScanSession.js'
import GroundedGuidance from '../components/GroundedGuidance.jsx'
import { productPath, resolveProductScan } from '../data/demoProducts.js'

export default function IngredientDetailPage() {
  const { scanId, ingredientIndex } = useParams()
  const { scans, ensureIngredientUnderstanding } = useScanSession()
  const scan = resolveProductScan(scans, scanId)
  const ingredient = scan?.ingredients.items.value?.[Number(ingredientIndex)]
  const explanation = scan?.ingredientUnderstanding?.ingredient_explanations?.find(item => item.input === ingredient?.text)

  useEffect(() => {
    if (!scan || scan.isDemo || scan.ingredientUnderstanding || !ingredient?.text) return
    ensureIngredientUnderstanding(scan.id, scan.ingredients.items.value.map(item => item.text).filter(Boolean))
  }, [scan, ingredient, ensureIngredientUnderstanding])

  if (!scan || !ingredient) {
    return <main className="page"><EmptyState icon="science" title="Ingredient detail unavailable">Open an ingredient from an existing scan to see its matched knowledge entry.</EmptyState><Button to="/history">Open scan history</Button></main>
  }

  const name = ingredient.text || displayRawValue(ingredient.raw) || 'Unrecognized ingredient'
  const known = explanation?.status === 'known'
  const groundedGuidance = (scan.ingredientUnderstanding?.grounded_guidance || []).filter(item =>
    item.terms?.some(term => term.toLocaleLowerCase() === name.toLocaleLowerCase())
  )

  return (
    <main className="page narrow-page">
      <Link className="text-link" to={productPath(scan)}><Icon>arrow_back</Icon>Back to product analysis</Link>
      <PageHeading eyebrow="Ingredient detail" title={explanation?.canonical_name || name} description="Ingredient identity and label wording are kept separate from general knowledge. A database match is not product-specific verification." />
      <div className="detail-meta"><Badge tone="neutral">From scanned label</Badge><Badge tone={ingredient.state === 'uncertain' ? 'uncertain' : 'neutral'}>{ingredient.state === 'uncertain' ? 'OCR uncertain' : name}</Badge>{explanation?.recognition_state && <Badge tone={explanation.status === 'known' ? 'olive' : 'neutral'}>{explanation.recognition_state === 'recognized' ? 'Recognised' : explanation.recognition_state === 'ambiguous' ? 'Possible match — not confirmed' : 'Not yet covered'}</Badge>}</div>
      <GroundedGuidance items={groundedGuidance} title="Additional source context" />
      {known ? (
        <div className="two-column">
          <Card><span className="eyebrow">CATEGORY</span><h2>{explanation.category}</h2><p>{explanation.description}</p></Card>
          <Card><span className="eyebrow">COMMON ROLE</span><h2>Why it is used</h2><p>{explanation.common_role}</p></Card>
          <Card className="span-all"><span className="eyebrow">LABEL INTERPRETATION</span><p>{explanation.label_interpretation}</p></Card>
          {explanation.considerations?.length > 0 && <Card className="span-all"><span className="eyebrow">CONSIDERATIONS</span><ul className="plain-list">{explanation.considerations.map((item, index) => <li key={index}><Icon>info</Icon>{item}</li>)}</ul></Card>}
          <Card className="span-all ingredient-source-card">
            <details>
              <summary>References and verification limits</summary>
              {explanation.source_references?.length ? <ul className="plain-list">{explanation.source_references.map((source, index) => <li key={`${source.id}-${index}`}>
                {source.official_url ? <a href={source.official_url} rel="noreferrer" target="_blank">{source.title || source.id}<Icon>open_in_new</Icon></a> : <span>{source.title || source.id}</span>}
                {source.scope && <small>{source.scope}</small>}
                {source.verification_status && <small>Source status: {source.verification_status}</small>}
                {source.limitations?.length > 0 && <ul>{source.limitations.map((limit, limitIndex) => <li key={limitIndex}>{limit}</li>)}</ul>}
              </li>)}</ul> : <p className="muted-copy">No registered source references were returned for this entry.</p>}
            </details>
          </Card>
          <Notice tone="info" title="General ingredient information">This explanation comes from the curated knowledge base. It does not verify the composition, quantity, or safety of this particular product.</Notice>
        </div>
      ) : (
        <Card className="unavailable-panel"><Icon>{scan.ingredientUnderstanding ? 'help' : 'hourglass_top'}</Icon><h2>{!scan.ingredientUnderstanding ? 'Loading ingredient guidance' : scan.ingredientUnderstanding.status === 'unavailable' ? 'Ingredient guidance unavailable' : explanation?.status === 'ambiguous' ? 'Ingredient wording needs review' : 'Ingredient not yet covered'}</h2><p>{scan.ingredientUnderstanding?.message || explanation?.message || 'Checking the saved label wording against the registered ingredient catalogue.'}</p>{explanation?.suggestions?.length > 0 && <p className="muted-copy">Possible spelling matches, not confirmed identities: {explanation.suggestions.join(', ')}.</p>}<p className="muted-copy">The original package wording is preserved. LabelLens does not substitute an uncertain match.</p></Card>
      )}
      <Button to={productPath(scan)} variant="secondary">Return to this scan</Button>
    </main>
  )
}
