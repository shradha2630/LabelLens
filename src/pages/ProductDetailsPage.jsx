import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, EvidenceBadge, Icon, Notice, PageHeading } from '../components/DesignSystem.jsx'
import { displayRawValue } from '../domain/normalizeExtraction.js'
import { isPathUncertain } from '../domain/compareNutrition.js'
import { useScanSession } from '../state/useScanSession.js'
import { resolveProductScan } from '../data/demoProducts.js'

const comparedPaths = [
  ['product_name', 'Product name'],
  ['ingredients.raw_text', 'Ingredient wording'],
  ['allergens.raw_text', 'Allergen wording'],
  ['nutrition.per_100g', 'Per 100 g nutrition'],
  ['nutrition.per_serving', 'Per-serving nutrition'],
  ['nutrition.percent_rda', 'Percent RDA'],
  ['other_label_information.net_weight', 'Net weight'],
  ['other_label_information.mrp', 'MRP']
]

function valueAtPath(object, path) {
  return path.split('.').reduce((value, key) => value?.[key], object)
}

function sameValue(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
}

export default function ProductDetailsPage() {
  const { scanId } = useParams()
  const { scans } = useScanSession()
  const current = resolveProductScan(scans, scanId)
  const productName = current?.productName.value
  const candidates = useMemo(() => scans.filter(scan => scan.id !== current?.id
    && typeof productName === 'string'
    && scan.productName.value?.trim().toLowerCase() === productName.trim().toLowerCase()), [scans, current, productName])
  const [baselineId, setBaselineId] = useState('')
  const baseline = candidates.find(scan => scan.id === baselineId) || candidates[0]

  if (!current) {
    return <main className="page"><EmptyState icon="timeline" title="Scan history unavailable">Open this page from a product analysis record.</EmptyState></main>
  }

  if (current.isDemo) {
    return <main className="page">
      <PageHeading eyebrow="Prepared sample · tracking" title={productName || current.demoTitle} description="This is a prepared package record, not a dated scan history." />
      <Notice tone="info" title="No sample history is fabricated">Demo products stay outside real-user history. There is no earlier photographed batch to compare, so this view shows the reviewed sample record without inventing label changes.</Notice>
      <Card><span className="eyebrow">CURRENT SAMPLE RECORD</span><h2>{current.demoTitle}</h2><p>{current.demoSource}</p><p>Prepared from the package photographs shown in the product report. The record does not update automatically when the manufacturer changes a package.</p></Card>
      <div className="knowledge-strip"><Button to={`/demo/${current.id}`} icon="arrow_back">Return to product report</Button><Button to="/compare" variant="secondary" icon="compare_arrows">Compare sample products</Button></div>
      <Card><span className="eyebrow">PACKAGE INFORMATION</span><h2>Available printed details</h2><div className="detail-list">{Object.entries(current.otherLabelInformation).map(([key, evidence]) => <div className="detail-item" key={key}><strong>{key.replaceAll('_', ' ')}</strong><span>{displayRawValue(evidence.value) || 'Not extracted'} <EvidenceBadge state={evidence.state} /></span></div>)}</div></Card>
    </main>
  }

  const differences = baseline ? comparedPaths.map(([path, label]) => ({
    path,
    label,
    before: valueAtPath(baseline.rawExtraction, path),
    after: valueAtPath(current.rawExtraction, path),
    uncertain: isPathUncertain(path, [...baseline.uncertainFields, ...current.uncertainFields])
  })).filter(item => !sameValue(item.before, item.after)) : []

  return (
    <main className="page">
      <PageHeading eyebrow="Product details & scan history" title={productName || 'Product name not extracted'} description="Differences between OCR extractions are not automatically confirmed packaging changes." />
      <Card className="scan-version-card">
        <div><span className="eyebrow">CURRENT SCAN</span><h2>{new Date(current.scannedAt).toLocaleString()}</h2><p>{current.imageCount ?? '—'} images · {current.uncertainFields.length} uncertain fields</p></div>
        {candidates.length > 0 ? <label className="field-label">Compare against<select onChange={event => setBaselineId(event.target.value)} value={baseline?.id || ''}>{candidates.map(scan => <option key={scan.id} value={scan.id}>{new Date(scan.scannedAt).toLocaleString()}</option>)}</select></label> : <p className="muted-copy">A prior scan with the same exact extracted product name is needed for comparison.</p>}
      </Card>

      {baseline ? (
        <>
          <Notice tone="warning" title="Observed extraction differences only">The current backend does not provide stable product identity or OCR confidence scores. Review both package photos before treating a difference as a label change.</Notice>
          <div aria-label="Scans selected for comparison" className="tracking-timeline" role="group">
            <div className="tracking-timeline-item"><strong>Selected baseline</strong><small>{new Date(baseline.scannedAt).toLocaleString()} · {baseline.imageCount ?? '—'} images</small></div>
            <Icon className="tracking-timeline-mark">arrow_forward</Icon>
            <div className="tracking-timeline-item"><strong>Current scan</strong><small>{new Date(current.scannedAt).toLocaleString()} · {current.imageCount ?? '—'} images</small></div>
          </div>
          {differences.length ? <div className="difference-list">{differences.map(item => <Card className="difference-card" key={item.path}><div className="difference-heading"><div><span className="eyebrow">{item.path}</span><h2>{item.label}</h2></div><Badge tone={item.uncertain ? 'uncertain' : 'neutral'}>{item.uncertain ? 'OCR uncertainty present' : 'Extraction differs'}</Badge></div><div className="difference-values"><div><span>Selected baseline</span><p>{displayRawValue(item.before) || 'Not extracted'}</p></div><div><span>Current scan</span><p>{displayRawValue(item.after) || 'Not extracted'}</p></div></div></Card>)}</div> : <EmptyState icon="difference" title="No differences in compared fields">The selected extraction fields match. This does not confirm the package is unchanged.</EmptyState>}
        </>
      ) : <EmptyState icon="history" title="A baseline scan is not available">Label change comparison requires another scan with the same exact extracted product name.</EmptyState>}

      <Card><span className="eyebrow">CURRENT LABEL DETAILS</span><h2>Extracted packaging information</h2><div className="detail-list">{Object.entries(current.otherLabelInformation).map(([key, evidence]) => <div className="detail-item" key={key}><strong>{key.replaceAll('_', ' ')}</strong><span>{displayRawValue(evidence.value) || 'Not extracted'} <EvidenceBadge state={evidence.state} /></span></div>)}</div></Card>
    </main>
  )
}
