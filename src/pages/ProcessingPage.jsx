import { Link } from 'react-router-dom'
import { Button, Card, EmptyState, Icon } from '../components/DesignSystem.jsx'
import { useScanSession } from '../state/useScanSession.js'

const phases = [
  { id: 'sending', title: 'Sending captured views', icon: 'upload' },
  { id: 'understanding', title: 'Reading the label and ingredient names', icon: 'document_scanner' },
  { id: 'complete', title: 'Preparing your analysis', icon: 'fact_check' }
]

export default function ProcessingPage() {
  const { analysisPhase, captures, analysisError } = useScanSession()
  const running = ['sending', 'understanding'].includes(analysisPhase)

  if (!running && analysisPhase !== 'complete') {
    return (
      <main className="page narrow-page">
        <EmptyState icon="hourglass_disabled" title="No scan is in progress">
          Start a scan to see its real processing status here.
        </EmptyState>
        {analysisError && <p className="error-copy">{analysisError}</p>}
        <Button to="/scan" icon="photo_camera">Return to scanning</Button>
      </main>
    )
  }

  const currentIndex = analysisPhase === 'sending' ? 0 : analysisPhase === 'understanding' ? 1 : 2
  const currentStatus = analysisPhase === 'sending'
    ? 'Sending captured images to the analysis service.'
    : analysisPhase === 'understanding'
      ? 'The analysis service returned. Preparing ingredient and nutrition guidance.'
      : 'Scan analysis is complete.'
  return (
    <main className="page narrow-page processing-page">
      <div className="processing-intro"><span className="eyebrow">PACKAGING INTELLIGENCE</span><h1 className="display-heading">Reading <em>every line</em> carefully</h1><p>The page advances when the existing service returns. No estimated completion percentage is shown.</p></div>
      <Card className="processing-card">
        <p aria-atomic="true" aria-live="polite" className="visually-hidden" role="status">{currentStatus}</p>
        <div className="processing-art"><span className="processing-scan-line" /><Icon>document_scanner</Icon><span>{Object.keys(captures).length} {Object.keys(captures).length === 1 ? 'image' : 'images'} submitted</span></div>
        <div className="processing-stages">
          {phases.map((phase, index) => (
            <div className={`processing-stage ${index < currentIndex ? 'done' : ''} ${index === currentIndex ? 'current' : ''}`} key={phase.id}>
              <span className="processing-stage-icon"><Icon>{index < currentIndex ? 'check' : phase.icon}</Icon></span>
              <span><strong>{phase.title}</strong><small>{index < currentIndex ? 'Complete' : index === currentIndex ? 'In progress' : 'Waiting'}</small></span>
            </div>
          ))}
        </div>
        <p className="evidence-note">OCR uncertainty and missing fields will remain visible in the results.</p>
      </Card>
      {analysisError && <p className="error-copy" role="alert">{analysisError}</p>}
      <Link className="text-link" to="/scan"><Icon>arrow_back</Icon>Back to scan</Link>
    </main>
  )
}
