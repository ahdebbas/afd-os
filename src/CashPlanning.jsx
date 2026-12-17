import { useState } from 'react'
import { CalendarCheck, CalendarClock, Check, CheckCircle2, ChevronDown, Circle, Clock, Trash2, X } from 'lucide-react'
import { useClock } from './hooks'
import { activeInMonth, addMonths, cashDueLabel, coveredThrough, formatCash, monthKey, monthLabel, setCommitmentCoverage } from './cashPulse'

export function CoverageControl({ item, state, setCash }) {
  const [open, setOpen] = useState(false)
  const [changes, setChanges] = useState({})
  const now = useClock()
  const months = [...new Set([
    ...Array.from({ length: 6 }, (_, index) => monthKey(addMonths(now, index))).filter(month => activeInMonth(item, month)),
    ...Object.keys(state.coverage[item.id] || {}),
  ])].sort()
  const through = coveredThrough(state, item.id, now)
  const changed = Object.entries(changes).filter(([month, covered]) => covered !== Boolean(state.coverage[item.id]?.[month]))
  const coverAmount = changed.filter(([, covered]) => covered).length * item.amount
  const reopenAmount = changed.filter(([, covered]) => !covered).length * item.amount
  return (
    <div className="cash-coverage-control">
      <div className="cash-coverage-heading">
        <span className="cash-coverage-status" data-covered={Boolean(through)}>{through ? `Covered through ${monthLabel(through)}` : activeInMonth(item, monthKey(now)) ? 'Not covered this month' : item.active ? 'Not scheduled this month' : 'Paused'}</span>
        <button type="button" disabled={!item.amount || !months.length} title={`Manage coverage for ${item.name}`} aria-label={`Cover months for ${item.name}`}
          onClick={() => { setChanges({}); setOpen(!open) }} className="cash-tool" aria-expanded={open}>
          <CalendarCheck size={17} />
        </button>
      </div>
      {open && (
        <div className="cash-coverage-picker" role="group" aria-label={`${item.name} advance coverage`}>
          <div className="cash-month-options">
            {months.map(month => {
              const covered = Boolean(state.coverage[item.id]?.[month])
              return <label key={month}>
                <input type="checkbox" checked={changes[month] ?? covered}
                  onChange={event => setChanges(previous => ({ ...previous, [month]: event.target.checked }))} />
                {monthLabel(month)}
              </label>
            })}
          </div>
          <div className="cash-coverage-totals" aria-live="polite">
            {coverAmount > 0 && <span>Cover {formatCash(coverAmount, state.currency)}</span>}
            {reopenAmount > 0 && <span>Reopen {formatCash(reopenAmount, state.currency)}</span>}
            {changed.length > 0 && <small>Cash balance unchanged</small>}
          </div>
          <div className="cash-coverage-heading">
            <button type="button" className="cash-action" disabled={!changed.length} onClick={() => {
              setCash(current => changed.reduce((next, [month, covered]) => setCommitmentCoverage(next, item.id, month, covered), current))
              setOpen(false)
            }}><Check size={15} /> Save coverage</button>
            <button type="button" className="cash-tool" title="Cancel coverage" aria-label="Cancel coverage" onClick={() => setOpen(false)}><X size={16} /></button>
          </div>
        </div>
      )}
    </div>
  )
}

export function DeletePayment({ name, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) return <button type="button" className="cash-action down" aria-label={`Delete ${name}`} onClick={() => setConfirming(true)}><Trash2 size={16} /> Delete</button>
  return <div className="cash-delete-confirm" role="group" aria-label={`Confirm deletion of ${name}`}>
    <p>Delete {name} and remove its unpaid obligations?</p>
    <div><button type="button" className="cash-action down" onClick={onDelete}><Trash2 size={15} /> Confirm delete</button><button type="button" className="cash-action" onClick={() => setConfirming(false)}>Cancel</button></div>
  </div>
}

export function CashForecast({ projection }) {
  const { state, nextPayment, hasSnapshot } = projection
  const now = useClock()
  const money = value => formatCash(value, state.currency)
  const obligations = projection.nextMonthsNeed + projection.carryoverNeed
  const reservedShare = state.currentCash > 0 ? Math.min(1, obligations / state.currentCash) : 0
  return <div className="cash-forecast">
    <div className="cash-forecast-result">
      <span>Cash after planned payments</span>
      <strong className={hasSnapshot && projection.shortfall > 0 ? 'down' : ''}>{hasSnapshot ? money(projection.projectedCash) : '—'}</strong>
      <small>Next 3 months, including overdue obligations</small>
    </div>
    {hasSnapshot && state.currentCash > 0 && <div className="cash-balance-usage">
      <div className="cash-balance-meter" role="img" aria-label={`${Math.round(reservedShare * 100)}% of saved cash needed for planned payments`}>
        <i style={{ transform: `scaleX(${reservedShare})` }} />
      </div>
      <span>{money(obligations)} in planned payments</span>
    </div>}
    {hasSnapshot && projection.shortfall > 0 && <p className="cash-shortfall">Short by {money(projection.shortfall)}</p>}
    {nextPayment && <div className="cash-next-payment"><CalendarClock size={18} /><div><span>Next payment · {cashDueLabel(nextPayment, now)}</span><strong>{nextPayment.name}</strong></div><strong>{money(nextPayment.amount)}</strong></div>}
    <details className="cash-forecast-breakdown">
      <summary>Forecast details <ChevronDown size={16} aria-hidden="true" /></summary>
      <dl className="cash-forecast-details">
        <div><dt>Obligations</dt><dd>{money(obligations)}</dd></div>
        <div><dt>Runway</dt><dd>{!hasSnapshot || projection.runwayMonths == null ? '—' : `${projection.runwayMonths.toFixed(1)} months`}</dd></div>
      </dl>
      <p className="cash-forecast-note">Manual balance. No income or everyday spending assumed.</p>
    </details>
  </div>
}

export function CashMonths({ projection, onToggle }) {
  const [selection, setSelection] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const now = useClock()
  const selected = projection.months.find(month => month.key === selection) || projection.months[0]
  const coveredCount = selected.items.filter(item => item.covered).length
  const money = value => formatCash(value, projection.state.currency)
  const selectMonth = key => { setSelection(key); setReceipt(null) }
  return <section className="cash-calendar" aria-label="Month coverage">
    <div className="cash-calendar-head"><h2>Payment schedule</h2><span>3-month view</span></div>
    <div className="cash-month-tabs" role="tablist" aria-label="Payment months">
      {projection.months.map((month, index) => <button key={month.key} type="button" role="tab" id={`cash-tab-${month.key}`} aria-controls={`cash-month-${month.key}`} aria-selected={selected.key === month.key} tabIndex={selected.key === month.key ? 0 : -1}
        onClick={() => selectMonth(month.key)} onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % projection.months.length : event.key === 'ArrowLeft' ? (index + projection.months.length - 1) % projection.months.length : event.key === 'Home' ? 0 : event.key === 'End' ? projection.months.length - 1 : null
          if (next == null) return
          event.preventDefault()
          event.stopPropagation()
          selectMonth(projection.months[next].key)
          event.currentTarget.parentElement.children[next].focus()
        }}><span>{month.label}</span><strong>{money(month.needed)}</strong><small>still needed</small></button>)}
    </div>
    <div key={selected.key} className="cash-month-panel" role="tabpanel" id={`cash-month-${selected.key}`} aria-labelledby={`cash-tab-${selected.key}`}>
      <div className="cash-month-heading"><h2>{selected.label}</h2><span>{coveredCount} / {selected.items.length} covered</span></div>
      {selected.items.length > 0 && <div className="cash-month-progress" role="progressbar" aria-label={`${selected.label} payments covered`}
        aria-valuemin={0} aria-valuemax={selected.items.length} aria-valuenow={coveredCount}>
        <span style={{ transform: `scaleX(${coveredCount / selected.items.length})` }} />
      </div>}
      {!selected.items.length && <p className="cash-empty">No payments scheduled.</p>}
      {selected.items.map(item => {
        const due = cashDueLabel(item, now)
        const overdue = due.startsWith('Overdue')
        const key = `${item.type}-${item.id}`
        return <button type="button" key={key} aria-pressed={item.covered} aria-label={`${item.covered ? 'Uncover' : 'Cover'} ${item.name}, ${selected.label}`} onClick={() => {
          onToggle(item)
          setReceipt({ key, month: selected.key, covered: !item.covered, name: item.name })
        }} className={`cash-payment-row ${item.covered ? 'is-covered' : overdue ? 'is-overdue' : ''}`}>
          <span className="cash-row-date" aria-hidden="true">{item.dueDay}</span>
          <span><strong>{item.name}</strong><small>{due}</small></span><strong>{money(item.amount)}</strong>
          <span key={String(item.covered)} className="cash-row-check" data-confirmed={receipt?.key === key && receipt.month === selected.key && item.covered ? '' : undefined} aria-hidden="true">
            {item.covered ? <CheckCircle2 size={20} /> : <Circle size={20} />}
          </span>
        </button>
      })}
      {selected.items.length > 0 && <p className="cash-month-note">Coverage changes the plan, not your saved balance.</p>}
      <span className="sr-only" role="status">{receipt?.month === selected.key ? `${receipt.name} ${receipt.covered ? 'marked covered' : 'reopened'}. Saved cash unchanged.` : ''}</span>
    </div>
  </section>
}

export function CashAlerts({ projection, onCover, onEditBalance }) {
  return (
    <div className="cash-alerts">
      {projection.snapshotStale && <div className="cash-notice">
        <Clock size={17} />
        <span>{projection.snapshotAgeDays == null ? 'No cash snapshot yet' : `Cash snapshot is ${projection.snapshotAgeDays} days old`}</span>
        <button className="cash-action" onClick={onEditBalance}>Update cash</button>
      </div>}
      {projection.carryover.length > 0 && <section className="cash-overdue" aria-label="Unpaid earlier months">
        <h2>Unpaid earlier months <strong>{formatCash(projection.carryoverNeed, projection.state.currency)}</strong></h2>
        {projection.carryover.map(item => <div className="cash-overdue-row" key={`${item.type}-${item.id}-${item.month}`}>
          <div><strong>{item.name}</strong><span>{cashDueLabel(item)}</span></div>
          <span>{formatCash(item.amount, projection.state.currency)}</span>
          <button className="cash-tool" title={`Cover ${item.name}, ${item.month}`} aria-label={`Cover ${item.name}, ${item.month}`} onClick={() => onCover(item)}><Check size={18} /></button>
        </div>)}
      </section>}
    </div>
  )
}