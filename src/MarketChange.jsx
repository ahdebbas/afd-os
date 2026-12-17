import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Activity } from 'lucide-react'
import { usd } from './data'
import { buildCapitalPulse, buildFinanceSnapshot, toMarketSnapshot } from './financePerformance'
import { usePersistentState } from './hooks'

const EMPTY_HISTORY = []
const signedUsd = value => `${value > 0 ? '+' : value < 0 ? '-' : ''}${usd(Math.abs(value))}`
const changeClass = value => value > 0 ? 'up' : value < 0 ? 'down' : 't1'
const periodDate = value => new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export default function MarketChange({ finance, quotes, status, syncedAt, desktop = false }) {
  const [history, setHistory] = usePersistentState('afd-finance-snapshots', EMPTY_HISTORY, Array.isArray)
  const [period, setPeriod] = useState(null)
  const resultRef = useRef(null)
  const previous = useRef(null)
  const snapshot = useMemo(() => toMarketSnapshot(buildFinanceSnapshot({
    finance, quotes, quoteStatus: status, syncedAt,
  })), [finance, quotes, status, syncedAt])
  const pulse = useMemo(() => buildCapitalPulse(history, snapshot), [history, snapshot])
  const periods = pulse.comparisons.filter((value, index, list) => list.findIndex(item => item.baselineDate === value.baselineDate) === index)
  const comparison = periods.find(value => value.label === period) ?? pulse.primary
  const { baselineDate, totalChange, msftChange, sarwaTradeChange, sarwaChange } = comparison ?? {}
  const tradingChange = comparison ? msftChange + sarwaTradeChange : null
  const extent = comparison ? Math.max(Math.abs(tradingChange), Math.abs(sarwaChange), 1) : 1

  useEffect(() => {
    if (status !== 'live' || !syncedAt) return
    const timer = window.setTimeout(() => {
      setHistory(values => [...values.filter(item => item.date !== snapshot.date), snapshot]
        .sort((a, b) => a.date.localeCompare(b.date)).slice(-400))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [setHistory, snapshot, status, syncedAt])

  useLayoutEffect(() => {
    if (status !== 'live' || !syncedAt || !baselineDate) return
    const now = { syncedAt, positions: snapshot.positionsKey, baselineDate, totalChange, tradingChange, sarwaChange }
    const before = previous.current
    previous.current = now
    const changed = before && before.syncedAt !== syncedAt && before.positions === now.positions && before.baselineDate === baselineDate &&
      (totalChange !== before.totalChange || tradingChange !== before.tradingChange || sarwaChange !== before.sarwaChange)
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const result = resultRef.current
    if (!changed || motion.matches || !result?.animate || result.closest('[inert]')) return
    const animation = result.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
    const cancel = () => animation.cancel()
    motion.addEventListener('change', cancel)
    return () => { motion.removeEventListener('change', cancel); cancel() }
  }, [baselineDate, sarwaChange, snapshot.positionsKey, status, syncedAt, totalChange, tradingChange])

  return <section className={`${desktop ? 'd-card' : 'panel'} capital-pulse`} aria-label="Market value change">
    <div className="capital-pulse-head">
      <h2><Activity size={16} aria-hidden="true" /> Market change</h2>
      <span className="capital-pulse-source">{status === 'live' ? 'Synced prices' : 'Last known prices'}</span>
    </div>
    {comparison ? <>
      <div className="capital-pulse-result" ref={resultRef}>
        <strong className={changeClass(totalChange)}>{signedUsd(totalChange)}</strong>
        <span>{periodDate(baselineDate)} to {periodDate(snapshot.date)}</span>
        <dl className="market-contributors" aria-label="Contributions to market change">
          {[['Trading', tradingChange], ['Sarwa Invest', sarwaChange]].map(([label, amount]) => (
            <div key={label}>
              <dt>{label}</dt><dd className={changeClass(amount)}>{signedUsd(amount)}</dd>
              <span className="market-contribution-track" aria-hidden="true">
                <i data-moving={amount < 0 ? 'down' : amount > 0 ? 'up' : 'flat'} style={{ '--share': Math.abs(amount) / extent }} />
              </span>
            </div>
          ))}
        </dl>
      </div>
      {periods.length > 1 && <table className="capital-pulse-periods">
        <caption className="sr-only">Market value changes over recorded periods. Select a period to see its contributors.</caption>
        <thead><tr><th scope="col">Period</th><th scope="col">Value change</th><th scope="col">%</th></tr></thead>
        <tbody>{periods.map(value => <tr key={value.baselineDate} data-selected={baselineDate === value.baselineDate}>
          <th scope="row"><button type="button" aria-pressed={baselineDate === value.baselineDate} onClick={() => setPeriod(value.label)}>
            {value.days} {value.days === 1 ? 'day' : 'days'}
          </button></th>
          <td className={changeClass(value.totalChange)}>{signedUsd(value.totalChange)}</td>
          <td>{value.changePct == null ? '\u2014' : `${value.changePct > 0 ? '+' : ''}${value.changePct.toFixed(1)}%`}</td>
        </tr>)}</tbody>
      </table>}
      <p className="capital-pulse-note">Trading + Sarwa Invest. Purchases, sales, and property excluded.{pulse.baselineReset && ' Baseline restarted after holdings changed.'}</p>
    </> : <p className="capital-pulse-empty">{pulse.baselineReset ? pulse.summary : 'No earlier snapshot to compare.'}</p>}
  </section>
}
