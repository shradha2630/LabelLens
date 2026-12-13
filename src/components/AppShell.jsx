import { Link, NavLink, Outlet } from 'react-router-dom'
import { Icon } from './DesignSystem.jsx'
import { useScanSession } from '../state/useScanSession.js'

const desktopLinks = [
  { to: '/analysis', label: 'Understand' },
  { to: '/verify', label: 'Verify' },
  { to: '/compare', label: 'Compare' },
  { to: '/ask', label: 'Discover' },
  { to: '/history', label: 'Track' }
]

const mobileLinks = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/analysis', label: 'Analysis', icon: 'biotech' },
  { to: '/scan', label: 'Scan', icon: 'photo_camera' },
  { to: '/ask', label: 'Ask', icon: 'forum' },
  { to: '/history', label: 'Track', icon: 'history' }
]

function BrandHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link aria-label="LabelLens home" className="brand-lockup" to="/">
          <span className="brand-mark"><Icon>center_focus_strong</Icon></span>
          <span className="brand-type"><strong>LabelLens</strong><small>Read beyond the label</small></span>
        </Link>
        <nav aria-label="Primary navigation" className="desktop-nav">
          {desktopLinks.map(link => (
            <NavLink className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'} key={link.to} to={link.to}>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="header-actions">
          <NavLink aria-label="Preferences" className={({ isActive }) => `preferences-link ${isActive ? 'active' : ''}`} to="/preferences">
            <Icon>tune</Icon><span>Preferences</span>
          </NavLink>
          <Link className="button button-primary header-scan" to="/scan"><Icon>photo_camera</Icon>Scan a product</Link>
        </div>
      </div>
    </header>
  )
}

function MobileNavigation() {
  return (
    <nav aria-label="Mobile navigation" className="mobile-nav">
      {mobileLinks.map(link => (
        <NavLink className={({ isActive }) => isActive ? 'mobile-nav-link active' : 'mobile-nav-link'} end={link.end} key={link.to} to={link.to}>
          <Icon>{link.icon}</Icon><span>{link.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export default function AppShell() {
  const { preferences } = useScanSession()
  const classes = [
    'app-frame',
    preferences.largerText && 'large-text',
    preferences.reduceMotion && 'reduce-motion'
  ].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <a className="skip-link" href="#route-content">Skip to main content</a>
      <BrandHeader />
      <div className="route-content" id="route-content" tabIndex={-1}><Outlet /></div>
      <footer className="site-footer">
        <span>LabelLens <span aria-hidden="true">·</span> Look closer. Choose with context.</span>
        <span>Label information is extracted, not independently verified.</span>
      </footer>
      <MobileNavigation />
    </div>
  )
}
