import { Link, useNavigate, useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Card, EmptyState, EvidenceBadge, EvidenceValue, Icon, Notice, NutritionRows, PageHeading, SectionTitle } from '../components/DesignSystem.jsx'
import { understandNutrition } from '../api/labelLensApi.js'
import { displayRawValue } from '../domain/normalizeExtraction.js'
import { getFssaiLicenceEvidence } from '../domain/fssaiVerification.js'
import { summarizeNutrition } from '../domain/nutritionSummary.js'
import { isPathUncertain } from '../domain/compareNutrition.js'
import { getAllergenNotice } from '../domain/allergenPresentation.js'
import { nutritionSummaryCells } from '../domain/nutritionPresentation.js'
import { assessExtractedClaims } from '../domain/claimAssessment.js'
import { useScanSession } from '../state/useScanSession.js'
import GroundedGuidance, { GroundingAttemptStatus } from '../components/GroundedGuidance.jsx'
import ExtractionReviewEditor from '../components/ExtractionReviewEditor.jsx'
import { productPath, resolveProductScan, shouldShowExtractionEvidence } from '../data/demoProducts.js'

function LabelDetails({ scan }) {
  const entries = Object.entries(scan.otherLabelInformation || {})
  return entries.length ? (
    <div className="detail-list">
      {entries.map(([key, evidence]) => (
        <div className="detail-item" key={key}>
          <strong>{key.replaceAll('_', ' ')}</strong>
          <EvidenceValue evidence={evidence} />
        </div>
      ))}
    </div>
  ) : <p className="muted-copy">No additional product details were extracted.</p>
}

function DemoPackageGallery({ scan }) {
  const [side, setSide] = useState('front')
  const [failedSides, setFailedSides] = useState([])
  const image = scan.demoImages?.[side]
  if (!image) return null

  return (
    <section aria-label="Photographed product packaging" className="demo-package-gallery">
      <div className="demo-package-gallery-heading">
        <div><span className="eyebrow">PHOTOGRAPHED PACKAGE</span><h2>See the label for yourself</h2></div>
        <div aria-label="Choose package side" className="demo-package-side-toggle" role="group">
          {['front', 'back'].map(item => <button aria-pressed={side === item} key={item} onClick={() => setSide(item)} type="button">{item === 'front' ? 'Front of pack' : 'Back of pack'}</button>)}
        </div>
      </div>
      {failedSides.includes(side)
        ? <Notice tone="warning" title="Package photo unavailable">The prepared transcription remains visible below, but this local image could not be loaded.</Notice>
        : <figure className="demo-package-image-frame" key={image}>
          <img alt={`${scan.demoTitle} ${side} of package`} decoding="async" fetchPriority="high" onError={() => setFailedSides(previous => [...previous, side])} src={image} />
          <figcaption>{side === 'front' ? 'Front of the photographed package' : 'Back label, including ingredients and nutrition'}</figcaption>
        </figure>}
      <p className="evidence-note">Prepared transcription is tied to these local package photographs. It may not represent every production batch.</p>
    </section>
  )
}

function ScanCaptureGallery({ scan, captures, currentScanId }) {
  const labels = { front: 'Front of packet', back: 'Back of packet', ingredients: 'Ingredient close-up', nutrition: 'Nutrition close-up' }
  const images = Object.entries(labels).filter(([key]) => captures[key])
  if (currentScanId !== scan.id || !images.length) {
    return <Notice tone="info" title="Original scan photos are not saved in history">The OCR text remains available. Keep the physical package nearby when reviewing older saved scans.</Notice>
  }
  return <details className="scan-capture-gallery">
    <summary>Review the photos used for this scan</summary>
    <div>{images.map(([key, label]) => <figure key={key}><img alt={`${label} used in ${scan.productName.value || 'this scan'}`} loading="lazy" src={captures[key].preview} /><figcaption>{label}</figcaption></figure>)}</div>
  </details>
}

function NutritionSummary({ scan }) {
  const rows = summarizeNutrition(scan.nutrition)
  return (
    <Card className="nutrition-summary-card">
      <SectionTitle eyebrow="Nutrition at a glance" title="Key extracted values" />
      {rows.length ? (
        <div className="nutrition-summary-list">
          {rows.map((row, index) => {
            const cells = nutritionSummaryCells(row)
            return <div className="nutrition-summary-row" key={`${row.path}-${index}`}>
              <span className="nutrition-summary-label"><strong>{cells.label}</strong><small>{cells.basis}</small></span>
              <strong className="nutrition-summary-amount">{cells.amount}</strong>
              {cells.state === 'uncertain' ? <EvidenceBadge state="uncertain" /> : <span aria-hidden="true" className="nutrition-summary-status-space" />}
            </div>
          })}
        </div>
      ) : (
        <p className="muted-copy">Energy, protein, total sugars, and sodium were not extracted as readable nutrition rows.</p>
      )}
      <p className="evidence-note">Values and serving bases are shown as extracted. Review the full table for other nutrients and %RDA.</p>
    </Card>
  )
}

function AdditiveExplanationCard({ explanation, isDemo = false }) {
  const isKnown = explanation.status === 'known'
  const sourceReferences = Array.isArray(explanation.source_references)
    ? explanation.source_references
    : []

  return (
    <Card className={`additive-explanation-card ${isKnown ? '' : 'additive-unmatched-card'}`}>
      <div className="additive-card-header">
        <div className="additive-label-evidence">
          <span className="eyebrow">EXTRACTED LABEL TEXT</span>
          <p>{explanation.input}</p>
          {explanation.matched_term && explanation.matched_term !== explanation.input && (
            <small>Exact match: {explanation.matched_term}</small>
          )}
        </div>
          <Badge tone={isKnown ? 'olive' : 'neutral'}>{isKnown ? explanation.matched_by === 'label_name' ? 'Label-name match' : 'Catalogue match' : 'Not identified'}</Badge>
      </div>

      {isKnown ? (
        <>
          <div className="additive-identity">
            <div>
              <span className="eyebrow">CANONICAL ADDITIVE IDENTITY</span>
              <h3>{explanation.canonical_name}</h3>
            </div>
            <div><Badge tone="neutral">INS {explanation.ins_number}</Badge>{explanation.ins_extracted === false && <small className="muted-copy">Catalogue identity; this INS number is not printed on the package wording.</small>}</div>
          </div>

          <div className="additive-categories">
            <span className="eyebrow">FUNCTIONAL CATEGORY</span>
            <div className="knowledge-strip">
              {(explanation.functional_categories || []).map(category => (
                <Badge key={category} tone="neutral">{category}</Badge>
              ))}
            </div>
          </div>

          <details className="additive-details" open={isDemo || undefined}>
            <summary>Explanation, considerations, and sources</summary>
            <div className="additive-detail-content">
              <div>
                <span className="eyebrow">WHAT IT DOES</span>
                <p>{explanation.what_it_does || 'No explanation is available in the catalogue.'}</p>
              </div>
              <div>
                <span className="eyebrow">WHY IT MAY BE USED</span>
                <p>{explanation.why_manufacturers_use_it || 'No information is available in the catalogue.'}</p>
              </div>
              <div>
                <span className="eyebrow">WHAT THE LABEL TELLS YOU</span>
                <p>{explanation.label_interpretation || 'No label interpretation is available in the catalogue.'}</p>
              </div>

              {explanation.considerations?.length > 0 && (
                <div>
                  <span className="eyebrow">CONSIDERATIONS</span>
                  <ul className="plain-list">
                    {explanation.considerations.map((consideration, index) => (
                      <li key={`${explanation.canonical_name}-${index}`}>{consideration}</li>
                    ))}
                  </ul>
                </div>
              )}

              {explanation.indian_permission_status === 'not_assessed' && (
                <p className="additive-permission-note">Indian regulatory status not assessed.</p>
              )}

              <div className="additive-sources">
                <span className="eyebrow">SOURCES PROVIDED BY THE KNOWLEDGE SERVICE</span>
                {sourceReferences.length ? (
                  <ul className="plain-list">
                    {sourceReferences.map((source, index) => (
                      <li key={`${source.id}-${index}`}>
                        {source.official_url ? (
                          <a href={source.official_url} rel="noreferrer" target="_blank">
                            {source.title || source.id}
                            <Icon>open_in_new</Icon>
                          </a>
                        ) : (
                          <span>{source.title || source.id}</span>
                        )}
                        {source.scope && <small>{source.scope}</small>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted-copy">No registered source references were returned.</p>
                )}
              </div>
            </div>
          </details>
        </>
      ) : (
        <Notice tone="info">
          {explanation.status === 'not_in_catalogue'
            ? 'Not yet in our catalogue. No additive identity or explanation has been assigned.'
            : explanation.message || 'This label text was not matched to a single additive.'}
        </Notice>
      )}
    </Card>
  )
}

function NutritionGuidance({ scan }) {
  const requests = useRef(new Map())
  const [resolved, setResolved] = useState(null)
  const result = scan.nutritionUnderstanding
    || (resolved?.scanId === scan.id ? resolved.value : null)

  useEffect(() => {
    let active = true
    if (scan.nutritionUnderstanding) {
      return () => { active = false }
    }
    let request = requests.current.get(scan.id)
    if (!request) {
      request = understandNutrition(scan.rawExtraction?.nutrition ?? {})
      requests.current.set(scan.id, request)
    }

    request
      .then(response => {
        if (active) setResolved({ scanId: scan.id, value: response })
      })
      .catch(error => {
        if (active) {
          setResolved({
            scanId: scan.id,
            value: {
              status: 'unavailable',
              message: error.message || 'Nutrition explanations are unavailable.'
            }
          })
        }
      })

    return () => { active = false }
  }, [scan.id, scan.nutritionUnderstanding, scan.rawExtraction])

  if (result?.status === 'unavailable') {
    return <Notice tone="info" title="Nutrition guidance unavailable">{result.message}</Notice>
  }

  if (result?.status === 'loading') {
    return <Card className="span-all nutrition-guidance-card"><SectionTitle eyebrow="Curated catalogue context" title="What these nutrition rows describe" /><p aria-live="polite" className="muted-copy" role="status">{result.message}</p></Card>
  }

  const explanations = result?.nutrition_explanations || []
  const known = explanations.filter(item => item.status === 'known')
  const unmatchedCount = explanations.length - known.length

  return (
    <>
    <Card className="span-all nutrition-guidance-card">
      <SectionTitle eyebrow="Curated catalogue context" title="What these nutrition rows describe" />
      <p className="evidence-note">Guidance explains the label field only. It does not rate the product or give personal dietary advice.</p>
      {known.length ? (
        <div className="nutrition-guidance-list">
          {known.map((item, index) => (
            <details className="nutrition-guidance-item" key={`${item.path}-${item.catalogue_id}-${index}`}>
              <summary>{item.canonical_name}<span>{item.path.replace('nutrition.', '').replaceAll('_', ' ')}</span></summary>
              <div className="nutrition-guidance-content">
                <p className="nutrition-label-evidence"><strong>From the package:</strong> {displayRawValue(item.label_value) || 'No value extracted'} <EvidenceBadge state={isPathUncertain(item.path, scan.uncertainFields) ? 'uncertain' : displayRawValue(item.label_value) ? 'extracted' : 'not_extracted'} /></p>
                <p><strong>General catalogue guidance:</strong> {item.explanation}</p>
                <p><strong>What the label value tells you:</strong> {item.what_label_value_tells}</p>
                {item.interpretation_limits?.length > 0 && (
                  <ul className="plain-list">{item.interpretation_limits.map((limit, limitIndex) => <li key={limitIndex}>{limit}</li>)}</ul>
                )}
                <p className="nutrition-verification-status"><strong>Catalogue verification:</strong> {item.verification_status || 'Not independently verified'}{item.reviewed_on ? ` · Reviewed ${item.reviewed_on}` : ''}</p>
                {item.source_references?.length > 0 && (
                  <ul className="nutrition-source-list">
                    {item.source_references.map((source, sourceIndex) => (
                      <li key={`${source.id}-${sourceIndex}`}>
                        {source.official_url
                          ? <a href={source.official_url} rel="noreferrer" target="_blank">{source.title || source.id}<Icon>open_in_new</Icon></a>
                          : <span>{source.title || source.id}</span>}
                        {source.section_or_page && <small>{source.section_or_page}</small>}
                        {source.scope && <small>{source.scope}</small>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          ))}
        </div>
      ) : result ? (
        <p className="muted-copy">No exact catalogue match was found for these extracted nutrition fields. The label values remain unchanged.</p>
      ) : (
        <p className="muted-copy">Loading catalogue explanations for this saved scan…</p>
      )}
      {unmatchedCount > 0 && <p className="evidence-note">{unmatchedCount} extracted field{unmatchedCount === 1 ? '' : 's'} did not have a single exact catalogue match. No explanation was guessed.</p>}
    </Card>
    <GroundedGuidance items={result?.grounded_guidance || []} title="Nutrition terms not yet in the local catalogue" className="span-all" />
    <div className="span-all"><GroundingAttemptStatus attempts={result?.grounding_attempts || []} /></div>
    {result?.grounding_skipped_terms > 0 && <p className="evidence-note span-all">Some unresolved nutrition terms could not be checked against external references. Existing catalogue explanations are unchanged.</p>}
    </>
  )
}

export default function ProductDashboardPage() {
  const { scanId } = useParams()
  const navigate = useNavigate()
  const { scans, captures, currentScanId, resetScanSession, ensureIngredientUnderstanding, saveScanCorrections } = useScanSession()
  const [editingExtraction, setEditingExtraction] = useState(false)
  const resolvedScan = resolveProductScan(scans, scanId || currentScanId)
  const scan = resolvedScan || (!scanId ? scans[0] : null)

  useEffect(() => {
    if (!scan || scan.isDemo || scan.ingredientUnderstanding) return
    const names = (scan.ingredients.items.value || []).map(item => item.text).filter(Boolean)
    if (names.length) ensureIngredientUnderstanding(scan.id, names)
  }, [scan, ensureIngredientUnderstanding])

  if (!scan) {
    return <main className="page"><EmptyState icon="fact_check" title="No product analysis yet">Scan a package to see its extracted label, ingredient explanations, allergens, and nutrition.</EmptyState><Button className="understand-scan-cta" to="/scan" icon="photo_camera">Scan a product</Button></main>
  }

  const ingredients = scan.ingredients.items.value || []
  const explanations = scan.ingredientUnderstanding?.ingredient_explanations || []
  const additiveExplanations = scan.ingredientUnderstanding?.additive_explanations || []
  const licenceEvidence = getFssaiLicenceEvidence(scan.rawExtraction, scan.uncertainFields)
  const allergenNotice = getAllergenNotice(scan.allergens)
  const claimAssessments = assessExtractedClaims(scan)
  const claimOutcomeCounts = claimAssessments.reduce((counts, item) => {
    counts[item.status] = (counts[item.status] || 0) + 1
    return counts
  }, {})
  const claimOutcomeSummary = [
    ['supported_by_label', 'supported'],
    ['consistent_with_label', 'consistent'],
    ['contradicted_by_label', 'conflicting'],
    ['needs_more_evidence', 'need more evidence'],
  ].filter(([status]) => claimOutcomeCounts[status])
    .map(([status, label]) => `${claimOutcomeCounts[status]} ${label}`)
    .join(' · ')
  return (
    <main className="page product-page">
      {scan.isDemo && <div className="demo-sample-notice"><Notice tone="info" title="Prepared sample report">{scan.demoSource} <Link to="/">Return to LabelLens</Link></Notice></div>}
      <PageHeading
        eyebrow="Product analysis"
        title={scan.productName.value || 'Product name not extracted'}
        description={scan.isDemo ? 'Explore the supplied package transcription and prepared sample data. No live OCR was used.' : 'Information below comes from the images you submitted. Unclear fields are marked rather than filled in.'}
        actions={<><Button to="/compare" variant="secondary" icon="compare_arrows">Compare products</Button><Button onClick={() => { if (!scan.isDemo) resetScanSession(); navigate('/scan') }} icon="add_a_photo">Scan another</Button></>}
      />
      <div className="product-meta-row">
        <Badge icon={scan.isDemo ? 'science' : 'photo_library'}>{scan.isDemo ? 'Prepared sample' : `${scan.imageCount ?? '—'} images analyzed`}</Badge>
        {!scan.isDemo && <span className="muted-copy">Scanned {new Date(scan.scannedAt).toLocaleString()}</span>}
        <EvidenceBadge state={scan.productName.state} />
        {scan.rawExtraction.user_reviewed_fields?.length > 0 && <Badge tone="olive">{scan.rawExtraction.user_reviewed_fields.length} fields corrected by you</Badge>}
      </div>

      {scan.isDemo && <DemoPackageGallery scan={scan} />}

      {!scan.isDemo && <Card className="extraction-review-entry">
        <div><span className="eyebrow">YOUR LABEL DATA</span><h2>Review or correct extracted text</h2><p>Compare the report with your package image. Saving a correction updates this scan and its local history.</p></div>
        <Button onClick={() => setEditingExtraction(value => !value)} variant="secondary" icon={editingExtraction ? 'close' : 'edit_note'}>{editingExtraction ? 'Close review' : 'Review extracted fields'}</Button>
      </Card>}

      {!scan.isDemo && <ScanCaptureGallery captures={captures} currentScanId={currentScanId} scan={scan} />}

      {editingExtraction && !scan.isDemo && <ExtractionReviewEditor scan={scan} onCancel={() => setEditingExtraction(false)} onSave={extraction => saveScanCorrections(scan.id, extraction)} />}

      {scan.validationWarnings.length > 0 && (
        <Notice tone="warning" title="Validation warnings">
          <ul className="plain-list">{scan.validationWarnings.map((warning, index) => <li key={index}>{displayRawValue(warning) || `Warning ${index + 1}`}</li>)}</ul>
        </Notice>
      )}

      <div className="analysis-report">
      {(
        <div className="dashboard-grid" id="report-overview">
          <Card className="dashboard-summary">
            <SectionTitle eyebrow={scan.isDemo ? 'Prepared sample data' : 'From your images'} title="Extracted label summary" />
            <div className="summary-field"><span>Ingredients text</span><EvidenceValue evidence={scan.ingredients.rawText} /></div>
            <div className="summary-field"><span>Serving size</span><EvidenceValue evidence={scan.nutrition.servingSize} /></div>
            <div className="summary-field"><span>Servings per pack</span><EvidenceValue evidence={scan.nutrition.servingsPerPack} /></div>
            <div className="summary-field"><span>Fields flagged for review</span><strong>{scan.uncertainFields.length}</strong></div>
          </Card>
          <Card className="fssai-verification-card">
            <SectionTitle eyebrow="Package identity" title="FSSAI licence verification" />
            <div aria-label="FSSAI licence status: unverified" className="verification-status verification-status-unverified" role="status"><span className="verification-status-icon"><Icon>help</Icon></span><strong>UNVERIFIED</strong></div>
            {licenceEvidence.numbers?.length ? <p>{scan.isDemo ? 'Detected on packaging — not officially verified:' : `Extracted licence number${licenceEvidence.numbers.length === 1 ? '' : 's'}:`} <strong>{licenceEvidence.numbers.join(', ')}</strong>{licenceEvidence.evidenceState === 'uncertain' && <EvidenceBadge state="uncertain" />}</p> : licenceEvidence.evidenceState === 'uncertain' ? <p className="muted-copy"><EvidenceBadge state="uncertain" /> The licence number was not readable in the submitted image.</p> : <p className="muted-copy">No clearly labelled licence number was extracted.</p>}
            <p className="evidence-note">LabelLens has not checked an official record; extraction alone does not verify a licence.</p>
            <a className="text-link" href="https://fssai.gov.in/citizen/about-license-verification" rel="noreferrer" target="_blank">Open FSSAI licence verification <Icon>open_in_new</Icon></a>
          </Card>
          <NutritionSummary scan={scan} />
          <Card className="dashboard-wide">
            <SectionTitle eyebrow="Ingredient knowledge" title="Matched explanations" />
            {scan.ingredientUnderstanding?.status === 'unavailable' ? (
              <p className="muted-copy">{scan.ingredientUnderstanding.message}</p>
            ) : scan.ingredientUnderstanding?.status === 'loading' ? (
              <p aria-live="polite" className="muted-copy" role="status">{scan.ingredientUnderstanding.message}</p>
            ) : explanations.length ? (
              <div className="knowledge-strip">{explanations.slice(0, 4).map((item, index) => <Badge key={`${item.input}-${index}`} tone={item.status === 'known' ? 'olive' : 'neutral'}>{item.canonical_name || item.input}</Badge>)}</div>
            ) : <p className="muted-copy">No ingredient explanations are available for this scan.</p>}
          </Card>
          <GroundedGuidance items={scan.ingredientUnderstanding?.grounded_guidance || []} title="Context for terms not yet in the local catalogues" className="dashboard-wide" />
          <div className="dashboard-wide"><GroundingAttemptStatus attempts={scan.ingredientUnderstanding?.grounding_attempts || []} /></div>
          {scan.ingredientUnderstanding?.grounding_skipped_terms > 0 && <p className="evidence-note dashboard-wide">Some unresolved ingredient terms could not be checked against external references. Existing catalogue explanations are unchanged.</p>}
          <section className="dashboard-wide additive-explanations-section">
            <SectionTitle eyebrow="Separate additive catalogue" title="Additives explained" />
            {scan.ingredientUnderstanding?.status === 'unavailable' ? (
              <p className="muted-copy">Additive catalogue lookup is unavailable for this scan. The extracted label text remains unchanged.</p>
            ) : additiveExplanations.length ? (
              <div className="additive-explanations-list">
                {additiveExplanations.map((explanation, index) => (
                  <AdditiveExplanationCard
                    explanation={explanation}
                    isDemo={scan.isDemo}
                    key={`${explanation.input}-${explanation.matched_term || explanation.canonical_name || index}-${index}`}
                  />
                ))}
              </div>
            ) : scan.ingredientUnderstanding ? (
              <p className="muted-copy">No exact additive name or INS code matched the current catalogue. This does not confirm that the label contains no additives.</p>
            ) : (
              <p className="muted-copy">Additive matching was not run for this saved scan. The extracted label text remains available above.</p>
            )}
          </section>
          <Card className="dashboard-wide review-points-card">
            <SectionTitle eyebrow="Review points" title="Things to pay attention to" />
            {scan.uncertainFields.length === 0 && !scan.allergens.declaredContains.value?.length && !scan.allergens.mayContain.value?.length && explanations.every(item => item.status === 'known') ? (
              <p className="muted-copy">No specific review points were identified in the extracted fields.</p>
            ) : (
              <ul className="plain-list">
                {scan.uncertainFields.length > 0 && <li>{scan.uncertainFields.length} extracted field{scan.uncertainFields.length === 1 ? '' : 's'} need a visual check against the package.</li>}
                {scan.allergens.declaredContains.value?.length > 0 && <li>Declared allergens: {displayRawValue(scan.allergens.declaredContains.value)}.</li>}
                {scan.allergens.mayContain.value?.length > 0 && <li>Precautionary cross-contact statement: {displayRawValue(scan.allergens.mayContain.value)}.</li>}
                {explanations.filter(item => item.status !== 'known').map((item, index) => <li key={`${item.input}-${index}`}>{item.input} has no confirmed ingredient identity in the current catalogue.</li>)}
                {!scan.ingredientUnderstanding && ingredients.length > 0 && <li>Ingredient catalogue matching is still being retrieved for this saved scan.</li>}
              </ul>
            )}
          </Card>
          <Card className="dashboard-wide claim-review-summary">
            <div><SectionTitle eyebrow="Front claim vs back label" title={claimAssessments.length ? 'Extracted claim evidence' : 'Claim assessment: Not assessed'} /><p>{claimAssessments.length ? claimOutcomeSummary : 'No separated front-claim wording is available in this scan.'}</p></div>
            <Button to={`${productPath(scan)}/transparency`} variant="secondary" icon="fact_check">Review extracted text and sources</Button>
          </Card>
          <Card className="dashboard-wide report-actions">
            <SectionTitle eyebrow="From this report" title="Ask or follow up" />
            <div className="knowledge-strip"><Button to={`/ask?scanId=${encodeURIComponent(scan.id)}`} icon="chat">Ask LabelLens</Button><Button to="/compare" variant="secondary" icon="compare_arrows">Compare products</Button><Button to={scan.isDemo ? `/demo/${scan.id}/details` : `/products/${scan.id}/details`} variant="secondary" icon="timeline">{scan.isDemo ? 'View tracking record' : 'Track label changes'}</Button></div>
          </Card>
        </div>
      )}

      {(
        <section className="report-section" id="report-ingredients">
        <Card>
          <SectionTitle eyebrow="Original order retained" title="Ingredients" />
          <p className="raw-extraction">{scan.ingredients.rawText.value || 'Ingredient text was not extracted.'}</p>
          {ingredients.length ? <div className="ingredient-list">{ingredients.map((item, index) => (
            <Link className="ingredient-item" key={`${item.text || index}-${index}`} to={`/ingredients/${scan.id}/${index}`}>
              <span>{item.text || displayRawValue(item.raw) || 'Unrecognized ingredient entry'}</span><EvidenceBadge state={item.state} /><Icon>arrow_outward</Icon>
            </Link>
          ))}</div> : <p className="muted-copy">No ingredient entries were extracted.</p>}
        </Card>
        </section>
      )}

      {allergenNotice && <Notice tone={allergenNotice.tone} title={allergenNotice.title}>{allergenNotice.message}</Notice>}

      {(
        <details className="report-accordion" id="report-allergens">
          <summary>Allergens and cross-contact statements</summary>
        <div className="two-column">
          <Card><SectionTitle eyebrow="As declared on pack" title="Contains" /><EvidenceValue evidence={scan.allergens.declaredContains} emptyLabel="No declaration extracted" /></Card>
          <Card><SectionTitle eyebrow="Cross-contact wording" title="May contain" /><EvidenceValue evidence={scan.allergens.mayContain} emptyLabel="No warning extracted" /></Card>
          <Card className="span-all"><SectionTitle eyebrow="Original wording" title="Allergen text" /><EvidenceValue evidence={scan.allergens.rawText} /></Card>
        </div>
        </details>
      )}

      {(
        scan.uncertainFields.some(field => typeof field === 'string' && /^nutrition(?:[._]|$)/i.test(field)) && (
          <Notice tone="warning" title="Nutrition text needs review">At least one nutrition value was marked OCR-uncertain. Its uncertainty remains visible in the summary or full nutrition table.</Notice>
        )
      )}

      {(
        <details aria-label="Full extracted nutrition facts" className="report-accordion nutrition-report-accordion" id="report-nutrition">
          <summary>View full nutrition facts <Icon className="report-accordion-chevron">expand_more</Icon></summary>
          <div className="nutrition-grid">
          <Card><NutritionRows evidence={scan.nutrition.per100g} title="Per 100 g" /></Card>
          <Card><NutritionRows evidence={scan.nutrition.perServing} title="Per serving" /></Card>
          <Card className="span-all"><NutritionRows evidence={scan.nutrition.percentRda} title={`Percent RDA${scan.demoRdaBasis ? ` (${scan.demoRdaBasis})` : ''}`} /></Card>
          <Card className="span-all"><div className="detail-list"><div className="detail-item"><strong>Serving size</strong><EvidenceValue evidence={scan.nutrition.servingSize} /></div><div className="detail-item"><strong>Servings per pack</strong><EvidenceValue evidence={scan.nutrition.servingsPerPack} /></div></div></Card>
          <NutritionGuidance scan={scan} />
          </div>
        </details>
      )}

      {shouldShowExtractionEvidence(scan) && (
        <details className="report-accordion" id="report-evidence">
          <summary>Extraction evidence and uncertainty</summary>
        <div className="two-column">
          <Card><SectionTitle eyebrow="OCR review" title="Uncertain fields" />{scan.uncertainFields.length ? <ul className="plain-list">{scan.uncertainFields.map((field, index) => <li key={`${field}-${index}`}><EvidenceBadge state="uncertain" />{displayRawValue(field)}</li>)}</ul> : <p className="muted-copy">The service returned no uncertain fields. This is not independent verification.</p>}</Card>
          <Card><SectionTitle eyebrow="Validation" title="Warnings" />{scan.validationWarnings.length ? <ul className="plain-list">{scan.validationWarnings.map((warning, index) => <li key={index}>{displayRawValue(warning)}</li>)}</ul> : <p className="muted-copy">No validation warnings were returned by the current API.</p>}</Card>
          <Notice tone="info" title="Claims are not evaluated here">The existing API extracts label content but does not verify front-of-pack claims against a reference standard.</Notice>
        </div>
        </details>
      )}

      {(
        <details className="report-accordion" id="report-packaging">
          <summary>Packaging details</summary>
          <Card><SectionTitle eyebrow="Package text" title="Other label information" /><LabelDetails scan={scan} /></Card>
        </details>
      )}
      </div>

      <p className="disclaimer">Extracted values can contain OCR errors. Verify critical allergen and nutrition details against the physical package. Ingredient explanations are general information, not medical advice.</p>
    </main>
  )
}
