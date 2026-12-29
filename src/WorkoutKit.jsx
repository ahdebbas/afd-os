import { ChevronLeft, ChevronRight } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Sheet } from './ui'

export function Line({ icon: Icon, title, sub, value, onClick, disabled }) {
  const Tag = onClick ? 'button' : 'div'
  return <Tag className="ft-line" onClick={onClick} disabled={disabled}>
    {Icon && <Icon size={19} aria-hidden="true"/>}
    <span><b>{title}</b>{sub && <small>{sub}</small>}</span>
    {value != null && <strong>{value}</strong>}
    {onClick && <ChevronRight size={16} aria-hidden="true"/>}
  </Tag>
}

export function Popup({ title, close, children }) {
  return createPortal(<Sheet open title={title} onClose={close}>
    <div className="ft-form">{children}</div>
  </Sheet>, document.body)
}

export function Back({ children, onClick }) {
  return <div className="ft-back"><button aria-label="Back" onClick={onClick}><ChevronLeft size={21}/></button><h2>{children}</h2></div>
}

export function Switch({ label, value, onChange }) {
  return <button type="button" className="ft-switch" role="switch" aria-checked={!!value} onClick={() => onChange(!value)}>
    {label}<i/>
  </button>
}
