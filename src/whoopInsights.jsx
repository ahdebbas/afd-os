import { Activity, Clock, Flame } from 'lucide-react'
import { Label } from './ui'
import { useClock, usePersistentState } from './hooks'
import { connectWhoop } from './whoop'
import { isFreshCycle } from './whoopEnergy'
import { isNativeApp } from './platform'

const nativeApp = isNativeApp()
const kcal = n => Math.round(n).toLocaleString('en-US')
const stamp = value => Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  : 'unknown'
const ready = whoop => whoop?.connected && Number.isFinite(whoop.kcal)

function EmptyWhoop({ whoop, compact = false }) {
  const state = !whoop ? 'loading' : whoop.error ? 'error' : whoop.connected ? 'empty' : 'disconnected'
  const message = state === 'loading'
    ? 'Loading WHOOP energy...'
    : state === 'empty'
      ? 'Waiting for WHOOP to report the current cycle.'
      : state === 'error'
        ? nativeApp ? 'WHOOP did not respond.' : 'WHOOP did not respond. Try again after reconnecting.'
        : nativeApp ? 'Connect WHOOP from the afd-os website to add energy guidance.' : 'Connect WHOOP for cycle energy and strain.'

  return (
    <section className={`panel ${compact ? 'p-5' : 'p-6'}`} style={{ '--acc': 'var(--acc-fit)' }}>
      <Label className="mb-3"><Flame size={12} className="inline-block mr-0.5 -mt-0.5" /> Energy · WHOOP</Label>
      {state === 'loading' ? (
        <div className="whoop-skeleton" aria-label={message} role="status">
          <span className="whoop-skeleton-main" />
          <span className="whoop-skeleton-line" />
          <span className="whoop-skeleton-grid">
            <span />
            <span />
          </span>
        </div>
      ) : (
        <p className="mono text-[10px] t3 leading-relaxed">{message}</p>
      )}
      {!nativeApp && (state === 'disconnected' || state === 'error') && (
        <button onClick={connectWhoop}
          className="press mt-4 w-full flex items-center justify-center gap-2 mono text-[10px] font-semibold acc-chip rounded-xl py-3">
          <Activity size={13} strokeWidth={2.5} /> Connect WHOOP
        </button>
      )}
    </section>
  )
}

function CycleDetails({ whoop, collapsible }) {
  const [compare] = usePersistentState('afd-whoop-adaptive', true, v => typeof v === 'boolean')
  const now = useClock()
  const fresh = isFreshCycle(whoop,now)
  const sampleAge = now - Date.parse(whoop.lastSampleAt)
  const showPace = compare && fresh && sampleAge >= 0 && sampleAge <= 3 * 3600000
  const details = (
    <div className="mt-3 space-y-2 text-xs t2 leading-relaxed">
      <p>Cycle started {stamp(whoop.start)}{whoop.end ? ' · Ended ' + stamp(whoop.end) : ''}. Food is logged by calendar day, so these totals stay separate.</p>
      {showPace && <div className="panel-2 rounded-2xl px-3.5 py-3 space-y-2.5">
        <p className="mono text-[10px] t3">Cycle burn at this local hour</p>
        <div className="flex justify-between gap-3"><span>Yesterday</span><b>{whoop.yesterday == null ? 'No sample' : kcal(whoop.yesterday) + ' kcal'}</b></div>
        <div className="flex justify-between gap-3"><span>Average · {whoop.days || 0} of 7 days</span><b>{whoop.weeklyAvg == null ? 'Need 3 days' : kcal(whoop.weeklyAvg) + ' kcal'}</b></div>
        <p className="t3">Cycle start times vary.</p>
      </div>}
      {compare && fresh && !showPace && <p>Waiting for a recent hourly sample to compare cycles.</p>}
    </div>
  )
  return (
    <>
      <p className={`mt-3 text-xs ${fresh ? 't2' : 'down'}`}>
        <Clock size={12} className="inline-block mr-1 -mt-0.5" />
        {fresh ? 'Updated' : whoop.stale || whoop.error ? 'Cached · last update' : whoop.end ? 'Closed cycle · updated' : 'Stale · last update'} {stamp(whoop.measuredAt)}
      </p>
      {collapsible ? <details className="whoop-details"><summary>Cycle details</summary>{details}</details> : details}
    </>
  )
}

export function WhoopEnergyPanel({ whoop, compact = false, collapsible = false }) {
  if (!ready(whoop)) return <EmptyWhoop whoop={whoop} compact={compact} />
  return (
    <section className={`panel ${compact ? 'p-5' : 'p-6'}`} style={{ '--acc': 'var(--acc-fit)' }}>
      <div className="flex items-center justify-between mb-3">
        <Label><Flame size={12} className="inline-block mr-0.5 -mt-0.5" /> Energy · WHOOP</Label>
        <span className="mono text-[11px] t2">strain {Number.isFinite(whoop.strain) ? whoop.strain.toFixed(1) : '—'}</span>
      </div>
      <div className="flex items-end gap-2">
        <span className="display text-[38px] font-bold t1 leading-none">{kcal(whoop.kcal)}</span>
        <span className="mono text-[11px] t2 mb-1">kcal this cycle</span>
      </div>
      <CycleDetails whoop={whoop} collapsible={collapsible} />
    </section>
  )
}

export function WhoopBudgetFooter({ whoop, collapsible = false }) {
  if (!whoop || (!whoop.connected && nativeApp)) return null
  if (!whoop.connected && !whoop.error) return (
    <button onClick={connectWhoop} className="press mt-5 py-3 hairline-t w-full flex items-center justify-center gap-2 mono text-[11px] font-semibold acc">
      <Activity size={13} /> Connect WHOOP
    </button>
  )
  if (!ready(whoop)) return <p className="mt-4 text-xs t2">{whoop.error ? 'WHOOP unavailable' : 'WHOOP connected · burn pending'}</p>
  const summary = 'WHOOP cycle · ' + kcal(whoop.kcal) + ' kcal' + (isFreshCycle(whoop) ? '' : ' · Previous reading')
  return collapsible
    ? <details className="food-energy-details"><summary>{summary}</summary><CycleDetails whoop={whoop} /></details>
    : <div className="mt-5 pt-4 hairline-t">{summary}<CycleDetails whoop={whoop} /></div>
}
