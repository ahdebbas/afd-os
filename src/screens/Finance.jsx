import { useEffect, useMemo, useState } from 'react'
import { TrendingUp, TrendingDown, RefreshCw, Settings2, Check } from 'lucide-react'
import { FINANCE as DEFAULT_FINANCE, ETF_SYMBOL, holdingValue, holdingPerf, propertyTotal, reconcileFinance, sarwaTotal, usd } from '../data'
import { Label } from '../ui'
import { useQuotes, useQuotesMeta } from '../quotes'
import { usePersistentState } from '../hooks'
import MarketChange from '../MarketChange'
import Trading from '../Trading'
import RealEstate from '../RealEstate'

const COLORS = ['var(--acc-fin)', 'var(--acc-food)', 'var(--acc-fit)', 'var(--warn)', 'var(--ink-3)', 'var(--track)']

const SYNC = {
  loading: { text: 'Syncing…', color: 'var(--ink-3)' },
  live: { text: 'Live', color: 'var(--up)' },
  stale: { text: 'Stale', color: 'var(--warn)' },
  error: { text: 'Offline', color: 'var(--down)' },
  idle: { text: 'Offline', color: 'var(--ink-3)' },
}

export default function Finance() {
  const [savedFinance, setFinance] = usePersistentState('afd-finance', DEFAULT_FINANCE, v => v && typeof v === 'object')
  const FINANCE = useMemo(() => reconcileFinance(savedFinance), [savedFinance])
  const [editMode, setEditMode] = useState(false)
  const { msft, sarwa } = FINANCE
  const q = useQuotes()
  const { status, syncedAt, refresh } = useQuotesMeta()
  const sync = SYNC[status] ?? SYNC.idle
  const live = q?.MSFT
  const price = live?.price ?? msft.price
  const msftValue = msft.shares * price
  // Any live ETF quote drives the Sarwa valuation; otherwise the recorded total.
  const etfQuoted = sarwa.holdings.some(h => q?.[ETF_SYMBOL[h.ticker]])
  const sarwaValue = sarwaTotal(sarwa, q)
  const tradeValue = sarwaTotal(FINANCE.sarwaTrade, q)
  const tradingValue = msftValue + tradeValue
  const propertyValue = propertyTotal(FINANCE)
  const total = msftValue + sarwaValue + tradeValue + propertyValue
  const assets = [
    { id: 'trading', name: 'Trading', value: tradingValue, color: 'var(--cp-accent)' },
    { id: 'funds', name: 'Sarwa Invest', value: sarwaValue, color: 'var(--cp-funds)' },
    { id: 'property', name: 'Property', value: propertyValue, color: 'var(--cp-property)' },
  ].map(asset => ({ ...asset, amount: usd(asset.value).replace(/^USD\s*/, '') }))
  const formattedTotal = usd(total).replace(/^USD\s*/, '')

  useEffect(() => {
    setFinance(reconcileFinance)
  }, [setFinance])

  // Update a Sarwa holding's unit count (edit mode); value re-derives from live quotes.
  const setUnits = (ticker, val) => setFinance({
    ...FINANCE,
    sarwa: { ...sarwa, holdings: sarwa.holdings.map(h => h.ticker === ticker ? { ...h, units: val } : h) },
  })

  return (
    <div className="module-layout finance-layout space-y-4" style={{ '--acc': 'var(--acc-fin)' }}>
      <section className="panel p-6 finance-overview" aria-label="Portfolio overview">
        <div className="finance-overview-heading">
        <h2>Tracked assets</h2>
        <button onClick={refresh} disabled={status === 'loading'}
          className="finance-sync press inline-flex items-center gap-2 disabled:opacity-60"
          aria-label="Refresh market data">
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: sync.color }} aria-hidden="true" />
          <span style={{ color: sync.color }}>{sync.text}</span>
          {syncedAt && status !== 'loading' && (
            <span className="finance-sync-time">{new Date(syncedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
          )}
          <RefreshCw size={11} strokeWidth={2.5} className={`t3 ${status === 'loading' ? 'animate-spin' : ''}`} />
        </button>
        </div>
        <div className="finance-overview-body">
          <div className="finance-balance-stack">
            <span className="finance-currency">USD</span>
            <span className="finance-total display font-bold tracking-tight t1" role="text" aria-label={usd(total)}
              style={{ '--value-chars': formattedTotal.length }}>{formattedTotal}</span>
            <p className="module-description">Stocks, funds and property. Cash is tracked separately.</p>
          </div>
          <div className="finance-allocation">
            <h3>Asset mix</h3>
            <div className="finance-allocation-bar" role="img" aria-label={total > 0
              ? assets.map(asset => `${asset.name} ${(asset.value / total * 100).toFixed(1)}%`).join(', ')
              : 'No assets recorded'}>
              {assets.filter(asset => asset.value > 0).map(asset => (
                <span key={asset.id} data-asset={asset.id} style={{ flexGrow: asset.value, background: asset.color }} />
              ))}
            </div>
            <dl className="finance-allocation-list" aria-label="Asset allocation in USD">
              {assets.map(asset => (
                <div key={asset.id} style={{ '--asset-color': asset.color, '--asset-chars': asset.amount.length }}>
                  <dt>{asset.name}</dt>
                  <dd>{asset.amount}<small>{total > 0 ? (asset.value / total * 100).toFixed(1) : '0.0'}%</small></dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <div className="finance-workspace">
      <div className="finance-main">
        <Trading finance={FINANCE} setFinance={setFinance} quotes={q} status={status} syncedAt={syncedAt} />
        <RealEstate finance={FINANCE} setFinance={setFinance} netWorth={total} />
      </div>
      <div className="finance-support">
      <MarketChange finance={FINANCE} quotes={q} status={status} syncedAt={syncedAt} />

      {/* Sarwa */}
      <section className="panel p-6 finance-funds" aria-label="Sarwa Invest">
        <div className="finance-funds-heading flex items-center justify-between mb-3">
          <Label>Sarwa Invest · halal</Label>
          <div className="flex items-center gap-2">
            <span className={`mono text-[10px] ${etfQuoted && status === 'live' ? 'acc' : 't3'}`}>{etfQuoted ? status === 'live' ? 'Synced prices' : 'Cached prices' : sarwa.lastUpdated ? `as of ${sarwa.lastUpdated}` : 'Recorded values'}</span>
            <button onClick={() => setEditMode(!editMode)} className="press chip rounded-md w-6 h-6 flex items-center justify-center" aria-label={editMode ? 'Done editing units' : 'Edit units'}>
              {editMode ? <Check size={12} strokeWidth={2.5}/> : <Settings2 size={12} />}
            </button>
          </div>
        </div>
        <p className="display text-[36px] leading-none font-bold t1">{usd(sarwaValue)}</p>

        <div className="mt-4 flex h-[6px] rounded-full overflow-hidden gap-[3px]" aria-hidden="true">
          {sarwa.holdings.map((h, i) => (
            <div key={h.ticker} className="rounded-[2px]" style={{ width: `${sarwaValue > 0 ? (holdingValue(h, q) / sarwaValue) * 100 : 0}%`, background: COLORS[i], boxShadow: `0 0 5px ${COLORS[i]}` }} />
          ))}
        </div>

        <div className="mt-3">
          {sarwa.holdings.length === 0 && <p className="finance-funds-empty">No Sarwa Invest holdings recorded.</p>}
          {sarwa.holdings.map((h, i) => {
            const hv = holdingValue(h, q)
            const alloc = sarwaValue > 0 ? (hv / sarwaValue) * 100 : 0
            return (
            <div key={h.ticker} className={`flex items-center justify-between py-3.5 ${i > 0 ? 'hairline-t' : ''}`}>
              <div className="flex items-center gap-3">
                <span className="w-2 h-2 rounded-[2px] flex-shrink-0" style={{ background: COLORS[i] }} />
                <div>
                  <span className="mono text-[12px] font-semibold t1">{h.ticker}</span>
                  <span className="mono text-[10px] t3 ml-2">{alloc.toFixed(1)}%</span>
                  {q?.[ETF_SYMBOL[h.ticker]] && (
                    <span className={`mono text-[10px] ml-2 ${q[ETF_SYMBOL[h.ticker]].changePct >= 0 ? 'up' : 'down'}`}>
                      {usd(q[ETF_SYMBOL[h.ticker]].price, 2)} {q[ETF_SYMBOL[h.ticker]].changePct >= 0 ? '+' : ''}{q[ETF_SYMBOL[h.ticker]].changePct.toFixed(1)}%
                    </span>
                  )}
                  <p className="text-[11px] t3 mt-0.5">{h.name}</p>
                </div>
              </div>
              <div className="text-right">
                {editMode && h.units != null ? (
                  <input value={h.units} type="number" inputMode="decimal" min="0" step="any"
                    onChange={e => setUnits(h.ticker, e.target.value === '' ? 0 : +e.target.value)}
                    aria-label={`${h.ticker} units`}
                    className="field w-24 px-1.5 py-1 rounded text-sm text-right mono" />
                ) : (
                  <>
                    <div className="text-sm font-bold t1">{usd(hv)}</div>
                    {h.units != null && (() => {
                      const perf = holdingPerf(h, q)
                      return (
                      <div className={`mono text-[10px] inline-flex items-center gap-1 ${perf >= 0 ? 'up' : 'down'}`}>
                        {perf >= 0 ? <TrendingUp size={10} strokeWidth={2.5} /> : <TrendingDown size={10} strokeWidth={2.5} />}
                        {perf >= 0 ? '+' : ''}{perf.toFixed(2)}%
                      </div>
                    )})()}
                  </>
                )}
              </div>
            </div>
          )})}
        </div>
      </section>

      </div>
      </div>
    </div>
  )
}
