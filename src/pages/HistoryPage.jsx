import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, EmptyState, Icon, PageHeading } from '../components/DesignSystem.jsx'
import { useScanSession } from '../state/useScanSession.js'

function ScanHistoryCard({ scan, onToggleSaved, onAddCollection, onRemoveCollection }) {
  const [collection, setCollection] = useState('')
  const [feedback, setFeedback] = useState('')
  const existingCollections = scan.collections || []

  function submitCollection(event) {
    event.preventDefault()
    const name = collection.trim()
    if (!name) return
    const alreadyAdded = existingCollections.includes(name)
    onAddCollection(scan.id, name)
    setFeedback(alreadyAdded ? `${name} is already in this collection list.` : `${name} added to this scan.`)
    setCollection('')
  }

  function removeNamedCollection(name) {
    onRemoveCollection(scan.id, name)
    setFeedback(`${name} removed from this scan.`)
  }

  return (
    <Card className="history-card">
      <div className="history-card-top"><span className="history-date">{new Date(scan.scannedAt).toLocaleDateString()}</span><button aria-label={scan.saved ? 'Remove from saved scans' : 'Save scan'} aria-pressed={Boolean(scan.saved)} className={`save-scan ${scan.saved ? 'is-saved' : ''}`} onClick={() => onToggleSaved(scan.id)} type="button"><Icon>{scan.saved ? 'bookmark_added' : 'bookmark_add'}</Icon></button></div>
      <h2>{scan.productName.value || 'Product name not extracted'}</h2>
      <p>{scan.imageCount ?? '—'} images · {scan.ingredients.items.value?.length || 0} ingredient entries</p>
      <p className="history-snippet">{scan.ingredients.rawText.value || 'Ingredient text not extracted.'}</p>
      <div className="collection-chips">{existingCollections.map(name => <button aria-label={`Remove ${name} collection from this scan`} className="collection-chip" key={name} onClick={() => removeNamedCollection(name)} title={`Remove ${name}`} type="button">{name}<span aria-hidden="true"> ×</span></button>)}</div>
      <form className="collection-form" onSubmit={submitCollection}><input aria-label="Add a collection" onChange={event => setCollection(event.target.value)} placeholder="Add to a collection" value={collection} /><button aria-label="Add collection" disabled={!collection.trim()} type="submit"><Icon>add</Icon></button></form>
      <p aria-live="polite" className="collection-feedback" role="status">{feedback}</p>
      <div className="history-card-actions"><Link className="text-link" to={`/products/${scan.id}`}>Open analysis <Icon>arrow_forward</Icon></Link><Link className="quiet-link" to={`/products/${scan.id}/details`}>Compare scan history</Link></div>
    </Card>
  )
}

export default function HistoryPage() {
  const { scans, toggleSaved, addCollection, removeCollection, preferences } = useScanSession()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [collectionFilter, setCollectionFilter] = useState('all')
  const collections = [...new Set(scans.flatMap(scan => scan.collections || []))]
  const visibleScans = useMemo(() => scans.filter(scan => {
    const text = [scan.productName.value, scan.ingredients.rawText.value, ...(scan.ingredients.items.value || []).map(item => item.text)].join(' ').toLowerCase()
    const queryMatches = text.includes(query.toLowerCase())
    const savedMatches = filter !== 'saved' || scan.saved
    const collectionMatches = collectionFilter === 'all' || scan.collections?.includes(collectionFilter)
    return queryMatches && savedMatches && collectionMatches
  }), [scans, query, filter, collectionFilter])

  return (
    <main className="page">
      <PageHeading eyebrow="Your pantry library" title={<>Scan history <em>& collections</em></>} description="Saved label extractions stay in this browser. Original camera photos are not persisted." />
      {!preferences.saveHistory && <p className="evidence-note">Local history saving is off. Scans are available only until this session ends.</p>}
      <div className="history-toolbar">
        <label className="search-field"><Icon>search</Icon><input aria-label="Search scans by product name or ingredient" onChange={event => setQuery(event.target.value)} placeholder="Search product names or extracted ingredients" type="search" value={query} /></label>
        <div className="filter-tabs" aria-label="History filters" role="group">
          <button aria-pressed={filter === 'all'} className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')} type="button">All scans ({scans.length})</button>
          <button aria-pressed={filter === 'saved'} className={filter === 'saved' ? 'selected' : ''} onClick={() => setFilter('saved')} type="button">Saved ({scans.filter(scan => scan.saved).length})</button>
        </div>
        {collections.length > 0 && <label className="collection-select"><span>Collection</span><select onChange={event => setCollectionFilter(event.target.value)} value={collectionFilter}><option value="all">All collections</option>{collections.map(name => <option key={name}>{name}</option>)}</select></label>}
      </div>
      <p aria-atomic="true" aria-live="polite" className="visually-hidden" role="status">{visibleScans.length} {visibleScans.length === 1 ? 'scan' : 'scans'} shown.</p>
      {visibleScans.length ? (
        <div className="history-grid">{visibleScans.map(scan => <ScanHistoryCard key={scan.id} scan={scan} onAddCollection={addCollection} onRemoveCollection={removeCollection} onToggleSaved={toggleSaved} />)}</div>
      ) : scans.length ? (
        <EmptyState action={<Button className="history-empty-action" onClick={() => { setQuery(''); setFilter('all'); setCollectionFilter('all') }} variant="secondary">Clear search and filters</Button>} icon="search_off" title="No scans match these filters">Try a different search or show all scans.</EmptyState>
      ) : (
        <EmptyState icon="inventory_2" title="No saved scans yet">When you analyze a package, its extracted label will appear here. No sample products are shown.</EmptyState>
      )}
    </main>
  )
}
