import { useState } from 'react'
import { Badge, Button, Card, Icon, Notice, PageHeading } from '../components/DesignSystem.jsx'
import { useScanSession } from '../state/useScanSession.js'

const languages = ['English (India)', 'हिन्दी (Hindi)', 'ಕನ್ನಡ (Kannada)', 'తెలుగు (Telugu)', 'தமிழ் (Tamil)']

function PreferenceToggle({ checked, description, label, onChange }) {
  return (
    <label className="preference-toggle"><span><strong>{label}</strong><small>{description}</small></span><input checked={checked} onChange={event => onChange(event.target.checked)} type="checkbox" /></label>
  )
}

export default function PreferencesPage() {
  const { preferences, updatePreference, clearHistory, scans } = useScanSession()
  const [notice, setNotice] = useState('')

  function clearSavedHistory() {
    if (window.confirm(`Clear ${scans.length} locally saved scan${scans.length === 1 ? '' : 's'} from this browser?`)) {
      clearHistory()
      setNotice('Local scan history cleared.')
    }
  }

  function savePreference(key, value, label) {
    updatePreference(key, value)
    setNotice(`${label} preference updated.`)
  }

  return (
    <main className="page narrow-page">
      <PageHeading eyebrow="Preferences & language" title={<>Tailor LabelLens <em>to your pantry</em></>} description="Preferences are stored in this browser. Changing language selection does not translate the interface or OCR output yet." />
      {notice && <Notice tone="success">{notice}</Notice>}

      <Card className="settings-section">
        <div><span className="eyebrow">LANGUAGE & REGIONAL SCRIPTS</span><h2>Language preferences</h2><p>Original label text, ingredient names, INS codes, and units remain unchanged.</p></div>
        <div className="settings-grid">
          <label className="field-label">Preferred interface language<select onChange={event => savePreference('interfaceLanguage', event.target.value, 'Interface language')} value={preferences.interfaceLanguage}>{languages.map(language => <option key={language}>{language}</option>)}</select></label>
          <label className="field-label">Ask LabelLens response language<select onChange={event => savePreference('responseLanguage', event.target.value, 'Ask response language')} value={preferences.responseLanguage}><option>Auto-detect (Match my input)</option>{languages.map(language => <option key={language}>{language}</option>)}</select></label>
        </div>
        <p className="evidence-note">These choices are saved for this browser. Localized UI and multilingual Q&A are not connected in the current services.</p>
      </Card>

      <Card className="settings-section">
        <span className="eyebrow">ACCESSIBILITY & MOTION</span><h2>Reading comfort</h2>
        <PreferenceToggle checked={preferences.largerText} description="Enlarge body text throughout LabelLens." label="Larger ingredient and nutrition text" onChange={value => savePreference('largerText', value, 'Text size')} />
        <PreferenceToggle checked={preferences.reduceMotion} description="Disable nonessential interface motion and smooth scrolling." label="Reduce motion" onChange={value => savePreference('reduceMotion', value, 'Reduced motion')} />
      </Card>

      <Card className="settings-section">
        <span className="eyebrow">SAVED PRODUCTS & PRIVACY</span><h2>Local scan history</h2>
        <PreferenceToggle checked={preferences.saveHistory} description="Stores extracted scan data in this browser. Uploaded photos are not saved to history." label="Save scan history locally" onChange={value => savePreference('saveHistory', value, 'Local scan history')} />
        <div className="clear-history-row"><div><strong>Clear scan history</strong><p>{scans.length} scan records currently in this session.</p></div><Button onClick={clearSavedHistory} variant="danger" icon="delete">Clear local history</Button></div>
      </Card>
      <div className="settings-footnote"><Icon>lock</Icon><p>Scan images are sent to the existing analysis API when you submit them. This interface does not persist the original image files.</p><Badge tone="olive">Browser-local records</Badge></div>
    </main>
  )
}
