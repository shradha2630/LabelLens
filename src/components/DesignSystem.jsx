import { useState } from 'react'
import { Link } from 'react-router-dom'
import { displayRawValue } from '../domain/normalizeExtraction.js'
import { nutritionRowCells } from '../domain/nutritionPresentation.js'

export function Icon({ children, className = '' }) {
  return <span aria-hidden="true" className={`material-symbols-outlined ${className}`}>{children}</span>
}

export function Button({ children, to, onClick, variant = 'primary', icon, disabled = false, type = 'button', className = '' }) {
  const classes = `button button-${variant} ${className}`.trim()
  const content = <>{icon && <Icon>{icon}</Icon>}{children}</>
  if (to) return <Link className={classes} to={to}>{content}</Link>
  return <button className={classes} type={type} onClick={onClick} disabled={disabled}>{content}</button>
}

export function IconButton({ label, children, onClick, type = 'button', disabled = false }) {
  return (
    <button className="icon-button" type={type} aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <Icon>{children}</Icon>
    </button>
  )
}

export function Card({ children, className = '', as: Element = 'section', ...props }) {
  return <Element className={`surface-card ${className}`.trim()} {...props}>{children}</Element>
}

export function Badge({ children, tone = 'neutral', icon }) {
  return <span className={`badge badge-${tone}`}>{icon && <Icon>{icon}</Icon>}{children}</span>
}

export function EvidenceBadge({ state }) {
  const details = {
    extracted: ['extracted', 'Extracted'],
    uncertain: ['uncertain', 'Uncertain'],
    not_extracted: ['missing', 'Not extracted'],
    invalid: ['missing', 'Unrecognized']
  }
  const [tone, label] = details[state] || details.not_extracted
  return <Badge tone={tone}>{label}</Badge>
}

export function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1 className="display-heading">{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-heading-actions">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon = 'inventory_2', title, children, action, className = '' }) {
  return (
    <div className={`empty-state ${className}`.trim()}>
      <span className="empty-icon"><Icon>{icon}</Icon></span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function Notice({ tone = 'info', title, children }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <strong>{title}</strong>}
      <div>{children}</div>
    </div>
  )
}

export function Tabs({ items, value, onChange, label }) {
  const [internalValue, setInternalValue] = useState(items[0]?.id)
  const controlled = value !== undefined
  const active = controlled ? value : internalValue
  const select = id => {
    if (!controlled) setInternalValue(id)
    onChange?.(id)
  }

  function handleTabKeyDown(event, index) {
    let nextIndex
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % items.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = items.length - 1
    else return

    event.preventDefault()
    const nextId = items[nextIndex]?.id
    if (nextId) {
      select(nextId)
      document.getElementById(`tab-${nextId}`)?.focus()
    }
  }

  return (
    <div className="tabs-wrap">
      <div className="tabs" role="tablist" aria-label={label}>
        {items.map((item, index) => (
          <button
            aria-selected={active === item.id}
            aria-controls={`panel-${item.id}`}
            className={`tab ${active === item.id ? 'is-active' : ''}`}
            id={`tab-${item.id}`}
            key={item.id}
            onClick={() => select(item.id)}
            role="tab"
            tabIndex={active === item.id ? 0 : -1}
            onKeyDown={event => handleTabKeyDown(event, index)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map(item => active === item.id && item.content !== null && item.content !== undefined && (
        <div aria-labelledby={`tab-${item.id}`} className="tab-panel" id={`panel-${item.id}`} key={item.id} role="tabpanel" tabIndex={0}>
          {item.content}
        </div>
      ))}
    </div>
  )
}

export function EvidenceValue({ evidence, emptyLabel = 'Not extracted' }) {
  const value = evidence?.value
  const text = displayRawValue(value)
  return (
    <div className="evidence-value">
      <span>{text || emptyLabel}</span>
      <EvidenceBadge state={evidence?.state || 'not_extracted'} />
    </div>
  )
}

function NutritionRow({ row, index }) {
  const cells = nutritionRowCells(row)
  return (
    <div className={`nutrition-row nutrition-row-${cells.kind}`} key={`${cells.kind}-${index}`}>
      {cells.kind === 'pair' ? (
        <>
          <span className={`nutrition-label${cells.nested ? ' nutrition-label-nested' : ''}`}>{cells.label}</span>
          <strong className="nutrition-amount">{cells.amount}</strong>
          {cells.state === 'uncertain' && <EvidenceBadge state="uncertain" />}
        </>
      ) : cells.kind === 'text' ? (
        <span className="nutrition-row-text">{cells.text}</span>
      ) : (
        <span className="nutrition-row-unrecognized muted-copy">{cells.text}</span>
      )}
      {cells.state === 'uncertain' && cells.kind !== 'pair' && <EvidenceBadge state="uncertain" />}
    </div>
  )
}

export function NutritionRows({ evidence, title }) {
  const rows = evidence?.value
  return (
    <div className="nutrition-block">
      {title && <h3>{title}</h3>}
      {!Array.isArray(rows) || rows.length === 0 ? (
        <p className="muted-copy">{evidence?.state === 'uncertain' ? 'This section could not be read reliably.' : 'No readable values were identified in this section.'}</p>
      ) : (
        <div className="nutrition-list">
          {rows.map((row, index) => <NutritionRow index={index} key={`${row.kind}-${index}`} row={row} />)}
        </div>
      )}
    </div>
  )
}

export function SectionTitle({ eyebrow, title, action }) {
  return (
    <div className="section-title">
      <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>
      {action}
    </div>
  )
}
