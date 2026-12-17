import { Check, Info } from 'lucide-react'

export default function OsNotice({ toast, className = '' }) {
  return <div className={`os-notice ${className}`} role="status" aria-live="polite">
    {toast && <div>
      <div className="os-notice-copy">
        <span key={toast.key} className="os-notice-mark" data-receipt={toast.detail ? '' : undefined} aria-hidden="true" style={{ color: toast.acc }}>
          {toast.detail ? <Check size={15} strokeWidth={2.5} /> : <Info size={15} />}
        </span>
        <span>{toast.text}{toast.detail && <small>{toast.detail}</small>}</span>
      </div>
      {toast.action && <button type="button" className="os-notice-action press" onClick={toast.action.onClick}>{toast.action.label}</button>}
    </div>}
  </div>
}
