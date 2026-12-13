import { useState } from 'react'
import { Badge, Card, EmptyState, EvidenceBadge, Icon, PageHeading } from '../components/DesignSystem.jsx'
import { displayRawValue } from '../domain/normalizeExtraction.js'
import { getComparableAmounts, pairNutritionRows } from '../domain/compareNutrition.js'
import { useScanSession } from '../state/useScanSession.js'
import { demoProducts } from '../data/demoProducts.js'

function ScanOption({ scan }) {
  return scan.productName.value || 'Product name not extracted'
}

function ComparisonVisual({ firstRow, secondRow, label }) {
  if (!firstRow || !secondRow) return null
  const comparable = getComparableAmounts(
    { ...firstRow, amount: displayRawValue(firstRow.amount) },
    { ...secondRow, amount: displayRawValue(secondRow.amount) },
  )
  if (!comparable) return null
  const { first: left, second: right } = comparable

  const maximum = Math.max(left.amount, right.amount)
  const leftWidth = maximum ? left.amount / maximum * 100 : 0
  const rightWidth = maximum ? right.amount / maximum * 100 : 0
  const nutrient = displayRawValue(firstRow.nutrient) || 'matching nutrient'

  return (
    <div aria-label={`Relative comparison of ${nutrient}: Product A ${displayRawValue(firstRow.amount)}, Product B ${displayRawValue(secondRow.amount)}, both ${label}. Visual scale only; not a health rating.`} className="comparison-visual" role="img">
      <span className="comparison-visual-title">Relative scale ({left.unit})</span>
      <div className="comparison-visual-bars">
        <span><small>A</small><i><b style={{ width: `${leftWidth}%` }} /></i></span>
        <span><small>B</small><i><b style={{ width: `${rightWidth}%` }} /></i></span>
      </div>
      <small className="comparison-visual-note">Visual scale only · not a health rating</small>
    </div>
  )
}

function NutritionCompare({ first, second, section, field, label }) {
  const firstRows = first.nutrition[section].value || []
  const secondRows = second.nutrition[section].value || []
  const firstGuidance = first.nutritionUnderstanding?.nutrition_explanations || []
  const secondGuidance = second.nutritionUnderstanding?.nutrition_explanations || []
  const pairs = pairNutritionRows(firstRows, secondRows, field, firstGuidance, secondGuidance)

  function formatRow(row) {
    if (!row) return null
    if (row.kind === 'pair') return { label: displayRawValue(row.nutrient) || 'Unlabelled value', value: displayRawValue(row.amount) || 'Amount not extracted', state: row.state }
    if (row.kind === 'text') return { label: row.text, value: row.text, state: row.state }
    return { label: 'Unrecognized nutrition row', value: displayRawValue(row.raw) || 'Raw value retained', state: row.state }
  }

  return (
    <Card className="comparison-section">
      <div className="comparison-section-title"><span className="eyebrow">{label}</span><h2>{label}</h2></div>
      {pairs.length ? pairs.map(({ first: leftRow, second: rightRow }, index) => {
        const left = formatRow(leftRow)
        const right = formatRow(rightRow)
        return (
          <div className="comparison-data-row" key={index}>
            <div>{left?.label || 'No matching row extracted'}<strong>{left?.value || '—'}</strong>{left?.state === 'uncertain' && <EvidenceBadge state="uncertain" />}</div>
            <div>{right?.label || 'No matching row extracted'}<strong>{right?.value || '—'}</strong>{right?.state === 'uncertain' && <EvidenceBadge state="uncertain" />}</div>
            <ComparisonVisual firstRow={leftRow} label={label} secondRow={rightRow} />
          </div>
        )
      }) : <p className="muted-copy">No {label.toLowerCase()} rows are available in these scans.</p>}
      <p className="evidence-note">Rows are paired only by exact label wording or an exact catalogue identity. Unmatched rows stay separate; values are not ranked.</p>
    </Card>
  )
}

export default function ComparePage() {
  const { scans } = useScanSession()
  const availableScans = [...demoProducts, ...scans]
  const [firstId, setFirstId] = useState(demoProducts[0]?.id || '')
  const [secondId, setSecondId] = useState(demoProducts[1]?.id || '')
  const first = availableScans.find(scan => scan.id === firstId)
  const second = availableScans.find(scan => scan.id === secondId)

  return (
    <main className="page">
      <PageHeading eyebrow="Side-by-side comparison" title={<>Compare labels <em>without bias</em></>} description="Prepared samples and your saved scans can be compared by the fields printed on their labels. LabelLens does not rank products as healthier." />
      {availableScans.length < 2 ? (
        <EmptyState icon="compare_arrows" title="Two products are needed to compare">Explore the prepared samples or scan another product. Values are compared only when both labels provide compatible data.</EmptyState>
      ) : (
        <>
          <div className="compare-selectors">
            <label className="field-label">Product A<select value={firstId} onChange={event => setFirstId(event.target.value)}>{availableScans.map(scan => <option key={scan.id} value={scan.id}>{scan.isDemo ? `${ScanOption({ scan })} · sample` : ScanOption({ scan })}</option>)}</select></label>
            <span className="compare-mark"><Icon>compare_arrows</Icon></span>
            <label className="field-label">Product B<select value={secondId} onChange={event => setSecondId(event.target.value)}>{availableScans.map(scan => <option key={scan.id} value={scan.id}>{scan.isDemo ? `${ScanOption({ scan })} · sample` : ScanOption({ scan })}</option>)}</select></label>
          </div>
          {first && second && first.id !== second.id ? (
            <>
              <div className="comparison-result-content" key={`${first.id}-${second.id}`}>
              <div className="comparison-products">
                {[first, second].map((scan, index) => <Card className="comparison-product" key={scan.id}><span className="eyebrow">{scan.isDemo ? 'PREPARED SAMPLE' : `PRODUCT ${index === 0 ? 'A' : 'B'}`}</span><h2>{scan.productName.value || 'Product name not extracted'}</h2>{scan.isDemo && scan.demoImages?.front && <img alt={`${scan.demoTitle} package front`} loading="lazy" src={scan.demoImages.front} />}<p>{scan.isDemo ? 'Prepared package transcription' : `${new Date(scan.scannedAt).toLocaleDateString()} · ${scan.imageCount ?? '—'} images`}</p><EvidenceBadge state={scan.productName.state} /></Card>)}
              </div>
              <NutritionCompare first={first} second={second} field="per_100g" label="Per 100 g" section="per100g" />
              <NutritionCompare first={first} second={second} field="per_serving" label="Per serving" section="perServing" />
              <NutritionCompare first={first} second={second} field="percent_rda" label="Percent RDA" section="percentRda" />
              <Card className="comparison-section"><h2>Ingredient and allergen declarations</h2><div className="comparison-data-row"><div><span className="eyebrow">PRODUCT A · INGREDIENTS</span><p>{first.ingredients.rawText.value || 'Not extracted'}</p><p><strong>Contains:</strong> {displayRawValue(first.allergens.declaredContains.value) || 'No declaration extracted'}</p><p><strong>May contain:</strong> {displayRawValue(first.allergens.mayContain.value) || 'No warning extracted'}</p></div><div><span className="eyebrow">PRODUCT B · INGREDIENTS</span><p>{second.ingredients.rawText.value || 'Not extracted'}</p><p><strong>Contains:</strong> {displayRawValue(second.allergens.declaredContains.value) || 'No declaration extracted'}</p><p><strong>May contain:</strong> {displayRawValue(second.allergens.mayContain.value) || 'No warning extracted'}</p></div></div><Badge tone="uncertain">An empty extracted list does not prove absence</Badge></Card>
              </div>
            </>
          ) : <p className="muted-copy">Choose two different saved scans.</p>}
        </>
      )}
    </main>
  )
}
