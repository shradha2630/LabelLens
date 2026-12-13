import { Card, Icon } from './DesignSystem.jsx'

/** Search suggestions are Google's supplied widget markup and must be shown unchanged. */
export function SearchSuggestions({ html }) {
  if (typeof html !== 'string' || !html) return null
  return <div aria-label="Google Search suggestions" className="google-search-suggestions" dangerouslySetInnerHTML={{ __html: html }} />
}

export function GroundingAttemptStatus({ attempts = [] }) {
  const failed = attempts.filter(item => item?.status && item.status !== 'grounded')
  if (!failed.length) return null
  return <p aria-live="polite" className="evidence-note" role="status">External source lookup did not return supported citations for {failed.flatMap(item => item.terms || []).join(', ')}. The original catalogue result remains unchanged.</p>
}

export function GroundingAttributions({ metadata, sources = [] }) {
  const supports = metadata?.grounding_supports || []
  if (!supports.length) return null
  const byId = new Map(sources.map(source => [source.id, source]))
  return <div className="grounded-attributions">
    <strong>Google's answer citations</strong>
    <ul className="plain-list">{supports.map((support, index) => {
      const cited = (support.source_ids || []).map(id => byId.get(id)).filter(Boolean)
      if (!cited.length) return null
      return <li key={`${support.text}-${index}`}>
        <blockquote>{support.text}</blockquote>
        <span>{cited.map((source, sourceIndex) => <span key={source.id}>{sourceIndex ? ', ' : ''}<a href={source.official_url} rel="noreferrer" target="_blank">{source.title}<Icon>open_in_new</Icon></a></span>)}</span>
      </li>
    })}</ul>
  </div>
}

export default function GroundedGuidance({ items = [], title = 'Additional reference context', className = '' }) {
  const grounded = items.filter(item => item?.status === 'grounded' && item.answer)
  if (!grounded.length) return null

  return grounded.map((item, index) => (
    <Card className={`grounded-guidance-card ${className}`} key={`${item.terms?.join('|') || title}-${index}`}>
      <span className="eyebrow">EXTERNAL REFERENCE CONTEXT</span>
      <h3>{title}</h3>
      {item.terms?.length > 0 && <p className="grounded-guidance-terms">For: {item.terms.join(', ')}</p>}
      <p className="grounded-guidance-answer">{item.answer}</p>
      <SearchSuggestions html={item.search_suggestions} />
      <GroundingAttributions metadata={item.grounding_metadata} sources={item.sources} />
      {item.sources?.length > 0 && <div className="grounded-guidance-sources">
        <strong>Sources returned for this response</strong>
        <ul className="plain-list">{item.sources.map(source => <li key={source.id}>
          <a href={source.official_url} rel="noreferrer" target="_blank">{source.title}<Icon>open_in_new</Icon></a>
          <small>{source.source_quality === 'official_regulatory_or_public_authority' ? 'Official public-authority domain; returned by Google Search and not individually reviewed by LabelLens.' : 'Scientific or intergovernmental reference domain; returned by Google Search and not individually reviewed by LabelLens.'}</small>
        </li>)}</ul>
      </div>}
    </Card>
  ))
}
