import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Badge, Card, EmptyState, EvidenceBadge, Icon, Notice, PageHeading } from '../components/DesignSystem.jsx'
import { getClaimReferences } from '../api/labelLensApi.js'
import { researchClaims } from '../api/labelLensApi.js'
import GroundedGuidance from '../components/GroundedGuidance.jsx'
import { displayRawValue } from '../domain/normalizeExtraction.js'
import { assessExtractedClaims } from '../domain/claimAssessment.js'
import { isPathUncertain } from '../domain/compareNutrition.js'
import { useScanSession } from '../state/useScanSession.js'
import { resolveProductScan } from '../data/demoProducts.js'

function ClaimReferencePanel() {
  const [references, setReferences] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    getClaimReferences()
      .then(result => { if (active) setReferences(result.references || []) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [])

  return (
    <Card className="claim-reference-card">
      <span className="eyebrow">REGISTERED REFERENCE</span>
      <h2>Manual review source</h2>
      {error ? <p aria-live="polite" className="muted-copy" role="status">The registered source is unavailable right now.</p> : references === null ? <p aria-live="polite" className="muted-copy" role="status">Loading registered source…</p> : references.length ? references.map(source => (
        <div className="claim-reference" key={source.id}>
          <a href={source.official_url} rel="noreferrer" target="_blank">{source.title}<span aria-hidden="true"> ↗</span></a>
          <p>{source.verification_status}</p>
          <ul className="plain-list">{(source.limitations || []).map((limitation, index) => <li key={index}>{limitation}</li>)}</ul>
        </div>
      )) : <p className="muted-copy">No registered claim-review references are currently available.</p>}
      <p className="evidence-note">A reference link supports manual review only. It is not an automated finding about this package.</p>
    </Card>
  )
}

export default function TransparencyPage() {
  const [research, setResearch] = useState(null)
  const [researchError, setResearchError] = useState('')
  const [researching, setResearching] = useState(false)
  const { scanId } = useParams()
  const { scans, currentScanId } = useScanSession()
  const resolvedScan = resolveProductScan(scans, scanId || currentScanId)
  const scan = resolvedScan || (!scanId ? scans[0] : null)
  const claims = scan?.rawExtraction?.front_of_pack_claims
  const extractedClaims = Array.isArray(claims) ? claims.filter(item => typeof item === 'string' && item.trim()).slice(0, 10) : []
  if (!scan) {
    return <main className="page"><EmptyState icon="fact_check" title="No label to review">Scan a product before opening its transparency view.</EmptyState></main>
  }

  const otherText = scan.rawExtraction?.other_label_information?.other_text
  const extractedText = Array.isArray(otherText) ? otherText : typeof otherText === 'string' ? [otherText] : []
  const claimAssessments = assessExtractedClaims(scan)

  async function searchOfficialClaimReferences() {
    if (!extractedClaims.length || researching) return
    setResearching(true)
    setResearchError('')
    try {
      setResearch(await researchClaims(extractedClaims))
    } catch (requestError) {
      setResearchError(requestError.message || 'Official references could not be searched.')
    } finally {
      setResearching(false)
    }
  }

  return (
    <main className="page">
      <PageHeading eyebrow="Label transparency" title={scan.productName.value || 'Product name not extracted'} description="Compare each extracted front claim with relevant nutrition or ingredient evidence from the package." />
      <div className="transparency-score-row">
        <Card className="claim-status-card"><span className="eyebrow">CLAIM EVIDENCE</span><h2>{claimAssessments.length ? `${claimAssessments.length} claim${claimAssessments.length === 1 ? '' : 's'} compared` : 'No separated front claims'}</h2><p>Each outcome reflects the relevant extracted package evidence.</p><Badge tone={claimAssessments.length ? 'olive' : 'missing'}>{claimAssessments.length ? 'Evidence compared' : 'Not assessed'}</Badge></Card>
        <Card><span className="eyebrow">OCR CERTAINTY</span><h2>{scan.uncertainFields.length ? 'Review needed' : 'No uncertainty list returned'}</h2><p>{scan.uncertainFields.length} fields were marked uncertain by the extraction service.</p><Badge tone={scan.uncertainFields.length ? 'uncertain' : 'neutral'}>{scan.uncertainFields.length ? 'Uncertain fields present' : 'Not independently verified'}</Badge></Card>
      </div>
      <Notice tone="info" title="Assessment scope">These outcomes compare extracted package text only. They do not establish full claim meaning, legal compliance, or product safety.</Notice>
      <section className="claim-assessments" aria-label="Claim evidence checks">
        {claimAssessments.length ? claimAssessments.map((assessment, index) => (
          <Card className="claim-assessment-card" key={`${assessment.claim_path}-${index}`}>
            <span className="eyebrow">EXTRACTED FRONT-OF-PACK WORDING</span>
            <h2>{assessment.claim}</h2>
            <Badge tone={assessment.status === 'contradicted_by_label' ? 'uncertain' : assessment.status === 'supported_by_label' ? 'olive' : assessment.status === 'consistent_with_label' ? 'neutral' : 'missing'}>{assessment.status === 'supported_by_label' ? 'Supported by label' : assessment.status === 'consistent_with_label' ? 'Consistent with label' : assessment.status === 'contradicted_by_label' ? 'Contradicted by label' : 'Needs more evidence'}</Badge>
            <p>{assessment.reason}</p>
            {assessment.evidence.length > 0 && <><strong>Relevant package evidence</strong><ul className="claim-evidence-list">{assessment.evidence.map((item, evidenceIndex) => <li key={`${item.path}-${evidenceIndex}`}><code>{item.path.replaceAll('_', ' ')}</code><span>{displayRawValue(item.value)}</span><EvidenceBadge state={isPathUncertain(item.path, scan.uncertainFields) ? 'uncertain' : 'extracted'} /></li>)}</ul></>}
          </Card>
        )) : <Card className="claim-assessment-card"><span className="eyebrow">FRONT-OF-PACK CLAIMS</span><h2>Not assessed</h2><p>No separated front-claim wording is available in this scan. Older saved scans remain valid and show this neutral state.</p></Card>}
      </section>
      <Card className="claim-evidence-card">
        <span className="eyebrow">SOURCE TEXT</span><h2>Additional text extracted from the package</h2>
        {extractedText.length ? <ul className="evidence-text-list">{extractedText.map((item, index) => <li key={index}>{displayRawValue(item)}</li>)}</ul> : <p className="muted-copy">The extraction returned no additional package text.</p>}
      </Card>
      <ClaimReferencePanel />
      <Card className="claim-grounding-panel">
        <span className="eyebrow">OPTIONAL OFFICIAL SOURCE SEARCH</span>
        <h2>Find current FSSAI reference material</h2>
        <p>Searches the extracted front claim wording against official FSSAI sources. This provides context only and does not assess the package or determine compliance.</p>
        <button className="button button-secondary" disabled={!extractedClaims.length || researching} onClick={searchOfficialClaimReferences} type="button"><Icon>travel_explore</Icon>{researching ? 'Searching official sources…' : 'Search official references'}</button>
        {!extractedClaims.length && <p className="muted-copy">No extracted front-of-pack claim phrases are available to search.</p>}
        {researchError && <Notice tone="error" title="Reference search unavailable">{researchError}</Notice>}
      </Card>
      {research?.status === 'grounded' ? <GroundedGuidance items={[{ ...research, sources: research.source_references }]} title="Official reference context" className="claim-grounding-panel" /> : research && <p aria-live="polite" className="muted-copy" role="status">No sufficiently supported official reference summary was returned. Claim status remains Not assessed.</p>}
      {scan.validationWarnings.length > 0 && <Card><span className="eyebrow">SERVICE WARNINGS</span><ul className="plain-list">{scan.validationWarnings.map((warning, index) => <li key={index}>{displayRawValue(warning)}</li>)}</ul></Card>}
    </main>
  )
}
