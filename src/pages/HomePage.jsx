import { Link } from 'react-router-dom'
import { Badge, Button, Card, Icon, SectionTitle } from '../components/DesignSystem.jsx'
import { useScanSession } from '../state/useScanSession.js'
import { useScrollReveal } from '../hooks/useScrollReveal.js'
import { demoProducts } from '../data/demoProducts.js'

const heroImages = [
  { id: 'aisle', alt: 'A shopper scans a packaged food item in a grocery aisle.', caption: 'A closer look, in the aisle' },
  { id: 'counter', alt: 'A person scans a jar label at a kitchen counter.', caption: 'Everyday pantry choices' },
  { id: 'kitchen', alt: 'A person checks a cereal package with a phone in a bright kitchen.', caption: 'Details worth finding' },
  { id: 'home', alt: 'A person compares a snack package and phone at home.', caption: 'Context for your next choice' }
]

const modules = [
  { icon: 'center_focus_strong', title: 'Scan the label', text: 'Capture the package and read what is actually printed.', to: '/scan' },
  { icon: 'science', title: 'Understand ingredients', text: 'See general explanations from the curated knowledge base.', to: '/analysis' },
  { icon: 'compare_arrows', title: 'Compare products', text: 'Compare saved scan records without ranking healthiness.', to: '/compare' },
  { icon: 'history', title: 'Keep a local history', text: 'Return to scans saved in this browser.', to: '/history' }
]

export default function HomePage() {
  const { scans, preferences } = useScanSession()
  const modulesRef = useScrollReveal(!preferences.reduceMotion)
  const historyRef = useScrollReveal(!preferences.reduceMotion)
  const latest = scans[0]

  return (
    <main className="page home-page">
      <section className="home-hero">
        <div className="home-copy">
          <Badge tone="olive" icon="menu_book">A clearer read of your food</Badge>
          <h1 className="hero-title">There’s more to your food <em>than meets the eye.</em></h1>
          <p>Bring the back of the packet into focus. LabelLens extracts the label, keeps uncertainty visible, and helps you explore what is known.</p>
          <div className="hero-actions">
            <Button to="/scan" icon="photo_camera">Scan a product</Button>
            <Button to="/history" variant="secondary" icon="history">Open scan history</Button>
          </div>
          <p className="hero-note"><Icon>verified_user</Icon>Label information is extracted from images, not independently verified.</p>
        </div>
        <div aria-label="Everyday food label scanning scenes" className="hero-composition" role="group">
          {heroImages.map((image, index) => (
            <figure className={`hero-image-card hero-image-card-${image.id}`} key={image.id}>
              <img
                alt={image.alt}
                decoding="async"
                fetchPriority={index === 0 ? 'high' : 'low'}
                height="567"
                loading="eager"
                onError={event => event.currentTarget.closest('.hero-image-card')?.classList.add('image-unavailable')}
                src={`/images/hero${index + 1}.webp`}
                width="1008"
              />
              <div aria-hidden="true" className="hero-image-fallback"><Icon>photo_camera</Icon><span>Photo unavailable</span></div>
              <figcaption><span>0{index + 1}</span>{image.caption}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="module-section" ref={modulesRef}>
        <SectionTitle eyebrow="A useful place to begin" title="Read every packet with more context" />
        <div className="module-grid">
          {modules.map((module, index) => (
            <Link className={`module-card ${index === 0 ? 'module-card-primary' : ''}`} key={module.title} to={module.to}>
              <span className="module-icon"><Icon>{module.icon}</Icon></span>
              <span className="module-index">0{index + 1}</span>
              <h3>{module.title}</h3>
              <p>{module.text}</p>
              <span className="module-arrow"><Icon>arrow_forward</Icon></span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Explore prepared sample reports" className="demo-section">
        <SectionTitle eyebrow="Prepared samples" title="Explore LabelLens" />
        <div className="demo-card-grid">
          {demoProducts.map((product, index) => (
            <Link className="demo-product-card" key={product.id} to={`/demo/${product.id}`}>
              <span className="demo-card-index">SAMPLE 0{index + 1}</span>
              <h3>{product.demoTitle}</h3>
              <p>{product.demoDescription}</p>
              <span className="demo-card-action">Explore sample report <Icon>arrow_forward</Icon></span>
            </Link>
          ))}
        </div>
        <p className="evidence-note">Prepared examples for exploring the report. These are not live scans and will not be saved to your history.</p>
      </section>

      <section className="home-history" ref={historyRef}>
        <SectionTitle
          eyebrow="Your pantry library"
          title="Recent scans"
          action={<Link className="text-link" to="/history">View history <Icon>arrow_forward</Icon></Link>}
        />
        {latest ? (
          <Card className="recent-scan-card">
            <div className="recent-scan-icon"><Icon>receipt_long</Icon></div>
            <div className="recent-scan-copy">
              <h3>{latest.productName.value || 'Product name not extracted'}</h3>
              <p>{new Date(latest.scannedAt).toLocaleString()} · {latest.imageCount ?? '—'} images</p>
            </div>
            <Button to={`/products/${latest.id}`} variant="quiet" icon="arrow_forward">Open analysis</Button>
          </Card>
        ) : (
          <Card className="home-empty">
            <div><h3>Your scans will live here</h3><p>Start with a clear photo of the package. We’ll show only information returned by the scan.</p></div>
            <Button to="/scan" icon="photo_camera">Start a scan</Button>
          </Card>
        )}
      </section>
    </main>
  )
}
