import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, Icon, Notice, PageHeading } from '../components/DesignSystem.jsx'
import { useScanSession } from '../state/useScanSession.js'

const stages = [
  { id: 'front', title: 'Front of packet', description: 'Capture the product name and front claims.' },
  { id: 'back', title: 'Back of packet', description: 'Capture ingredients, nutrition, allergens and package details together.' }
]

const supplementalStages = [
  { id: 'ingredients', title: 'Ingredient close-up', description: 'Optional detail image when ingredient text on the back is too small.' },
  { id: 'nutrition', title: 'Nutrition close-up', description: 'Optional detail image when nutrition values on the back are hard to read.' }
]

export default function ScanPage() {
  const navigate = useNavigate()
  const {
    captures, saveCapture, removeCapture, analyseCaptures, analysisError,
    analysisPhase, resetScanSession
  } = useScanSession()
  const [activeStage, setActiveStage] = useState(0)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [captureAnnouncement, setCaptureAnnouncement] = useState('')
  const videoRef = useRef(null)
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const cameraTriggerRef = useRef(null)
  const streamRef = useRef(null)
  const stage = stages[activeStage]
  const capturedCount = stages.filter(item => captures[item.id]).length
  const isAnalyzing = ['sending', 'understanding'].includes(analysisPhase)

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      closeButtonRef.current?.focus()
    }
  }, [cameraOpen])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
  }, [])

  async function openCamera() {
    if (cameraStarting) return
    setCameraError('')
    setCameraStarting(true)
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported by this browser.')
      }
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      })
      setCameraOpen(true)
    } catch {
      setCameraError('Camera unavailable. Allow camera access or upload an image instead.')
    } finally {
      setCameraStarting(false)
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    setCameraOpen(false)
    setCameraReady(false)
    requestAnimationFrame(() => cameraTriggerRef.current?.focus())
  }

  function keepCameraDialogKeyboardFocus(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeCamera()
      return
    }
    if (event.key !== 'Tab' || !dialogRef.current) return

    const controls = [...dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
    if (!controls.length) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  async function capturePhoto() {
    const video = videoRef.current
    if (!video?.videoWidth) {
      setCameraError('Camera is not ready yet. Please try again.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('Could not access the camera image. Please try again.')
      return
    }
    context.drawImage(video, 0, 0)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) {
      setCameraError('Could not capture the image. Please try again.')
      return
    }
    saveCapture(stage.id, new File([blob], `${stage.id}.jpg`, { type: 'image/jpeg' }))
    setCaptureAnnouncement(`${stage.title} image captured${captures[stage.id] ? ' and replaced' : ''}.`)
    closeCamera()
  }

  function handleUpload(event) {
    const file = event.target.files?.[0]
    if (file && file.type.startsWith('image/')) {
      const replacing = Boolean(captures[stage.id])
      saveCapture(stage.id, file)
      setCameraError('')
      setCaptureAnnouncement(`${stage.title} image uploaded${replacing ? ' and replaced' : ''}.`)
    } else if (file) {
      setCameraError('Choose a valid image file.')
    }
    event.target.value = ''
  }

  function handleSupplementalUpload(event, supplementalStage) {
    const file = event.target.files?.[0]
    if (file && file.type.startsWith('image/')) {
      saveCapture(supplementalStage.id, file)
      setCameraError('')
      setCaptureAnnouncement(`${supplementalStage.title} uploaded.`)
    } else if (file) {
      setCameraError('Choose a valid image file.')
    }
    event.target.value = ''
  }

  async function submitScan() {
    if (!capturedCount || isAnalyzing) return
    navigate('/scan/processing')
    try {
      const scan = await analyseCaptures()
      navigate(`/products/${scan.id}`)
    } catch {
      navigate('/scan')
    }
  }

  function startFreshScan() {
    closeCamera()
    resetScanSession()
    setActiveStage(0)
    setCameraError('')
  }

  return (
    <main className="page scan-page">
      <PageHeading
        eyebrow="Camera & label upload"
        title={<>Capture <em>every side</em> of the packet</>}
        description="Add the front, back, or both sides of the packet. Optional close-ups can help when small text is hard to read; the original images remain the source for analysis."
        actions={<Button to="/history" variant="secondary" icon="history">Your scans</Button>}
      />

      <div className="capture-progress" aria-label={`${capturedCount} of 2 packet views captured`} role="group">
        {stages.map((item, index) => (
          <button aria-current={activeStage === index ? 'step' : undefined} className={`capture-step ${activeStage === index ? 'active' : ''} ${captures[item.id] ? 'complete' : ''}`} key={item.id} onClick={() => setActiveStage(index)} type="button">
            <span className="step-number">{captures[item.id] ? <Icon>check</Icon> : `0${index + 1}`}</span>
            <span><strong>{item.title}</strong><small>{captures[item.id] ? 'Image ready' : item.description}</small></span>
          </button>
        ))}
      </div>

      <div className="scan-layout">
        <section className="scan-capture-column">
          <Card className="camera-card">
            <div className="camera-frame">
              {cameraOpen ? (
                <video autoPlay playsInline ref={videoRef} />
              ) : captures[stage.id] ? (
                <img alt={`${stage.title} capture`} src={captures[stage.id].preview} />
              ) : (
                <div className="camera-placeholder">
                  <span className="camera-placeholder-icon"><Icon>photo_camera</Icon></span>
                  <strong>{stage.title}</strong>
                  <p>{stage.description}</p>
                </div>
              )}
              <div aria-hidden="true" className="viewfinder"><i /><i /><i /><i /></div>
              <span className="camera-frame-label"><Icon>center_focus_strong</Icon>LabelLens capture</span>
            </div>
            <div className="capture-toolbar">
              <div className="capture-caption"><span className="eyebrow">CURRENT VIEW</span><strong>{stage.title}</strong></div>
              <div className="capture-actions">
                <Button onClick={event => { cameraTriggerRef.current = event.currentTarget; openCamera() }} variant="secondary" icon={cameraStarting ? 'hourglass_top' : 'photo_camera'} disabled={isAnalyzing || cameraStarting}>{cameraStarting ? 'Opening camera…' : 'Open camera'}</Button>
                <label className={`button button-quiet upload-trigger ${isAnalyzing ? 'disabled' : ''}`} htmlFor="stage-upload"><input accept="image/*" capture="environment" className="upload-input" disabled={isAnalyzing} id="stage-upload" onChange={handleUpload} type="file" /><Icon>upload</Icon>Upload photo</label>
              </div>
            </div>
            {captureAnnouncement && <p aria-live="polite" className="capture-feedback" role="status">{captureAnnouncement}</p>}
            {captures[stage.id] && <button className="remove-image" onClick={() => { removeCapture(stage.id); setCaptureAnnouncement(`${stage.title} image removed.`) }} type="button"><Icon>delete</Icon>Remove this image</button>}
          </Card>
          {(cameraError || analysisError) && <Notice tone="error" title="Scan issue">{cameraError || analysisError}</Notice>}
        </section>

        <aside className="scan-guidance">
          <Card>
            <span className="eyebrow">A clearer capture</span>
            <h2>Keep the label legible</h2>
            <ul className="guidance-list">
              <li><Icon>crop_free</Icon><span>Fit the full text block inside the frame.</span></li>
              <li><Icon>wb_sunny</Icon><span>Use even light and avoid glare or folds.</span></li>
              <li><Icon>zoom_in</Icon><span>Move closer if the smallest text is hard to read.</span></li>
            </ul>
            <p className="evidence-note">Camera access requires browser permission. Upload works as an alternative.</p>
          </Card>
          <Card className="capture-summary">
            <div className="summary-row"><span>Packet sides captured</span><strong>{capturedCount} / 2</strong></div>
            <div aria-valuemax="2" aria-valuemin="0" aria-valuenow={capturedCount} className="progress-track" role="progressbar"><span style={{ width: `${(capturedCount / 2) * 100}%` }} /></div>
            <p>{capturedCount ? 'You can analyse the captured side or add the other side for more label evidence.' : 'Add at least one packet side to start analysis.'}</p>
            <Button onClick={submitScan} icon="arrow_forward" disabled={!capturedCount || isAnalyzing}>
              {isAnalyzing ? 'Analysis in progress' : 'Analyse label'}
            </Button>
            {capturedCount > 0 && <Button onClick={startFreshScan} variant="quiet" icon="refresh">Clear and start over</Button>}
          </Card>
        </aside>
      </div>

      <details className="supplemental-capture-panel">
        <summary>Need a closer label image? <span>Optional · front and back images are enough to start</span></summary>
        <div className="supplemental-capture-grid">
          {supplementalStages.map(item => (
            <Card className="supplemental-capture-card" key={item.id}>
              <div>
                <span className="eyebrow">OPTIONAL DETAIL VIEW</span>
                <h2>{item.title}</h2>
                <p>{item.description}</p>
              </div>
              {captures[item.id] && <img alt={`${item.title} preview`} loading="lazy" src={captures[item.id].preview} />}
              <label className={`button button-quiet upload-trigger ${isAnalyzing ? 'disabled' : ''}`} htmlFor={`${item.id}-upload`}>
                <input accept="image/*" className="upload-input" disabled={isAnalyzing} id={`${item.id}-upload`} onChange={event => handleSupplementalUpload(event, item)} type="file" />
                <Icon>upload</Icon>{captures[item.id] ? 'Replace close-up' : 'Add close-up'}
              </label>
              {captures[item.id] && <button className="remove-image" onClick={() => removeCapture(item.id)} type="button"><Icon>delete</Icon>Remove close-up</button>}
            </Card>
          ))}
        </div>
      </details>

      {cameraOpen && (
        <div className="modal-backdrop" role="presentation">
          <section aria-labelledby="camera-dialog-title" aria-modal="true" className="camera-dialog" onKeyDown={keepCameraDialogKeyboardFocus} ref={dialogRef} role="dialog">
            <div className="dialog-heading"><div><span className="eyebrow">LIVE CAMERA</span><h2 id="camera-dialog-title">{stage.title}</h2></div><button aria-label="Close camera" className="icon-button" onClick={closeCamera} ref={closeButtonRef} type="button"><Icon>close</Icon></button></div>
            <video autoPlay onLoadedMetadata={() => setCameraReady(true)} playsInline ref={videoRef} />
            <p aria-live="polite" className="camera-ready-status" role="status">{cameraReady ? `Camera ready for ${stage.title}.` : 'Starting camera preview…'}</p>
            <div className="dialog-actions"><Button onClick={closeCamera} variant="secondary">Cancel</Button><Button onClick={capturePhoto} icon="photo_camera" disabled={!cameraReady}>Capture photo</Button></div>
          </section>
        </div>
      )}
    </main>
  )
}
