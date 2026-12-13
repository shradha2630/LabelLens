import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Card, Icon, Notice, PageHeading } from '../components/DesignSystem.jsx'
import { askLabelLens } from '../api/labelLensApi.js'
import { GroundingAttributions, SearchSuggestions } from '../components/GroundedGuidance.jsx'
import { useScanSession } from '../state/useScanSession.js'
import { demoProducts, resolveProductScan } from '../data/demoProducts.js'

function AnswerMessage({ message }) {
  return (
    <article className="ask-message ask-message-answer">
      <span className="eyebrow">LABEL LENS ANSWER</span>
      <p>{message.answer}</p>
      {message.grounding_status && !['grounded', 'not_needed'].includes(message.grounding_status) && <p aria-live="polite" className="evidence-note" role="status">No supported external sources were available for this answer. It is limited to the selected scan and registered catalogue evidence.</p>}
      {message.grounding_status === 'grounded' && <SearchSuggestions html={message.search_suggestions} />}
      <GroundingAttributions metadata={message.grounding_metadata} sources={message.grounded_source_references || []} />
      {message.evidence_paths?.length > 0 && (
        <div className="ask-evidence-paths">
          <strong>From the selected package</strong>
          <ul>{message.evidence_paths.map(path => <li key={path}>{path.replaceAll('_', ' ')}</li>)}</ul>
        </div>
      )}
      {message.source_references?.length > 0 && (
        <div className="ask-citations">
          <strong>Registered reference guidance</strong>
          <ul className="plain-list">
            {message.source_references.map(source => (
              <li key={source.id}>
                {source.official_url
                  ? <a href={source.official_url} rel="noreferrer" target="_blank">{source.title || source.id}<Icon>open_in_new</Icon></a>
                  : <span>{source.title || source.id}</span>}
                {source.scope && <small>{source.scope}</small>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {message.grounded_source_references?.length > 0 && (
        <div className="ask-citations ask-grounded-sources">
          <strong>Google Search sources for this answer</strong>
          <ul className="plain-list">
            {message.grounded_source_references.map(source => (
              <li key={source.id}>
                <a href={source.official_url} rel="noreferrer" target="_blank">{source.title}<Icon>open_in_new</Icon></a>
                <small>{source.verification_status === 'returned_by_google_search_not_independently_reviewed' ? 'Returned by Google Search; not independently reviewed by LabelLens.' : source.scope}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  )
}

export default function AskPage() {
  const { scans, preferences } = useScanSession()
  const availableScans = [...demoProducts, ...scans]
  const [searchParams] = useSearchParams()
  const requestedScanId = searchParams.get('scanId')
  const [scanId, setScanId] = useState('')
  const selectedScanId = availableScans.some(item => item.id === scanId)
    ? scanId
    : availableScans.some(item => item.id === requestedScanId)
      ? requestedScanId
      : scans[0]?.id || ''
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const scan = resolveProductScan(scans, selectedScanId)
  const visibleMessages = messages.filter(message => message.scanId === selectedScanId)
  const ingredientCount = scan?.ingredients.items.value?.length || 0

  async function submitQuestion(event) {
    event.preventDefault()
    const text = question.trim()
    if (!scan || !text || sending) return

    const activeScan = scan
    const submittedAt = Date.now()
    setMessages(previous => [...previous, {
      id: `question-${submittedAt}`,
      scanId: activeScan.id,
      role: 'user',
      answer: text
    }])
    setQuestion('')
    setError('')
    setSending(true)

    try {
      const response = await askLabelLens(
        text,
        activeScan.rawExtraction || {},
        preferences.responseLanguage,
      )
      setMessages(previous => [...previous, {
        id: `answer-${submittedAt}`,
        scanId: activeScan.id,
        role: 'assistant',
        ...response
      }])
    } catch (requestError) {
      setError(requestError.message || 'LabelLens could not answer that question.')
    } finally {
      setSending(false)
    }
  }

  return (
    <main className="page ask-page">
      <PageHeading
        eyebrow="Grounded product questions"
        title={<>Ask <em>LabelLens</em></>}
        description="Answers use the selected scan and curated catalogue entries. They do not verify the package or provide personal medical advice."
      />
      <div className="ask-layout">
        <aside className="ask-context">
          <Card>
            <span className="eyebrow">ACTIVE PRODUCT CONTEXT</span>
            {availableScans.length ? (
              <label className="field-label">Choose a product context
                <select onChange={event => setScanId(event.target.value)} value={selectedScanId}>
                  <option value="">Select a scan or sample</option>
                  {availableScans.map(item => <option key={item.id} value={item.id}>{item.isDemo ? `${item.demoTitle} (sample)` : item.productName.value || 'Product name not extracted'}</option>)}
                </select>
              </label>
            ) : <p className="muted-copy">No saved scan is available.</p>}
            {scan && <>
              <h2>{scan.productName.value || 'Product name not extracted'}</h2>
              <p>{ingredientCount} ingredient entries · {scan.imageCount ?? '—'} images</p>
              <Badge tone="olive" icon="database">Current scan data only</Badge>
            </>}
          </Card>
          <Notice tone="info" title="Evidence limits">If the label and catalogue do not support an answer, LabelLens should say that the information is unavailable. Extracted text can contain OCR errors.</Notice>
        </aside>

        <Card aria-busy={sending} className="conversation-panel">
          <div className="conversation-heading">
            <div><span className="eyebrow">LABEL EVIDENCE</span><h2>Ask about this package</h2></div>
            <Badge tone={scan ? 'olive' : 'missing'}>{scan ? 'Scan selected' : 'No scan selected'}</Badge>
          </div>
          {scan ? (
            <div className="source-evidence">
              <h3>Available source material</h3>
              <div><strong>Ingredients</strong><p>{scan.ingredients.rawText.value || 'Not extracted'}</p></div>
              <div><strong>Nutrition rows returned</strong><p>{scan.nutrition.per100g.value?.length || 0} per 100 g · {scan.nutrition.perServing.value?.length || 0} per serving · {scan.nutrition.percentRda.value?.length || 0} RDA rows</p></div>
            </div>
          ) : <p className="muted-copy">Scan a product first to use its extracted label as context.</p>}

          <div aria-label="Conversation for the selected scan" aria-live="polite" className="ask-conversation" role="log">
            {visibleMessages.map(message => message.role === 'user'
              ? <div className="ask-message ask-message-user" key={message.id}><span className="eyebrow">YOUR QUESTION</span><p>{message.answer}</p></div>
              : <AnswerMessage key={message.id} message={message} />)}
            {sending && <p className="muted-copy" role="status">Checking the selected label and catalogue references…</p>}
          </div>
          {error && <Notice tone="error" title="Answer unavailable">{error}</Notice>}

          <form className="ask-composer" onSubmit={submitQuestion}>
            <label className="visually-hidden" htmlFor="ask-question">Your question about this package</label>
            <textarea
              id="ask-question"
              maxLength={1000}
              onChange={event => setQuestion(event.target.value)}
              placeholder={scan ? 'Ask about a value or ingredient on this label' : 'Select a saved scan to ask a question'}
              value={question}
              disabled={!scan || sending}
            />
            <button className="button button-primary" disabled={!scan || !question.trim() || sending} type="submit">
              <Icon>send</Icon>{sending ? 'Checking…' : 'Send'}
            </button>
          </form>
          <p className="evidence-note"><Icon>info</Icon>Questions, selected extracted label text, and relevant catalogue guidance are sent to Gemini. Original scan photos are not included. When Search grounding is used, Google states it retains the prompt, context, and output for 30 days; see <a href="https://ai.google.dev/gemini-api/docs/terms#grounding-with-google-search" rel="noreferrer" target="_blank">Google's Search grounding terms</a>.</p>
        </Card>
      </div>
    </main>
  )
}
