import { dateKey, isDateKey } from './dates.js'
import { ETF_SYMBOL, FINANCE, holdingSymbol, holdingValue, propertyTotal, reconcileFinance } from './data.js'
import { tradingHoldings, addTradingStock, removeTradingStock } from './tradingHoldings.js'
import { buildFinanceSnapshot, toMarketSnapshot } from './financePerformance.js'
import { shiftDay } from './mobile/trends.js'
import { validQuote, QUOTE_REFRESH_MS } from './quoteCache.js'

const money = n => Math.round(n * 100) / 100
const accountKey = account => account==='trading' ? 'sarwaTrade' : 'sarwa'
export const accountNames = {trading:'Trading',sarwa:'Sarwa Invest'}
export const flowNames = {
  deposit:'Contribution', withdrawal:'Withdrawal', transfer:'Transfer to other broker',
  dividend:'Dividend retained', payout:'Dividend paid out', fee:'Fee',
}
export const changeNames = {correction:'Correction',buy:'Purchase',sell:'Sale',split:'Split',transferIn:'Shares transferred in',transferOut:'Shares transferred out'}

export function brokerCash(finance = FINANCE, account) {
  const funds = account ? [account] : Object.keys(accountNames)
  return money(funds.reduce((sum,key)=>sum+(finance[accountKey(key)]?.holdings || [])
    .filter(h=>h.ticker==='USD').reduce((a,h)=>a+holdingValue(h),0),0))
}

function adjustCash(finance, account, delta) {
  if (!delta) return finance
  const key = accountKey(account)
  const next = money(brokerCash(finance,account) + delta)
  if (!Number.isFinite(next) || next < 0) throw new Error('Insufficient recorded broker cash. Reconcile the balance or record a deposit first.')
  const accountData = finance[key]
  const usd = accountData.holdings.find(h=>h.ticker==='USD')
  const changed = { ...usd, ticker:'USD', name:usd?.name || 'Broker cash', value:next, price:1, units:account==='trading'?next:null }
  if (changed.recordedUnits!=null) changed.recordedUnits=next
  return { ...finance, [key]: { ...accountData, holdings: usd ? accountData.holdings.map(h=>h===usd ? changed : h) : [...accountData.holdings,changed] } }
}

export function allPositions(finance) {
  return [...tradingHoldings(finance).map(h=>({...h,account:'trading'})),
    ...finance.sarwa.holdings.map(h=>({...h,account:'sarwa'}))]
    .filter(h=>h.ticker!=='USD')
}

export function investmentSummary(finance, quotes, status, now=new Date()) {
  const positions = allPositions(finance).map(h=>{
    const quote = quotes?.[holdingSymbol(h)]
    const priced = validQuote(quote) && h.units!=null && !h.pendingSplit
    const value = holdingValue(h, priced ? quotes : null)
    const missing = !Number.isFinite(value) || value<0 || (h.units>0 && value===0)
    const age = now - Date.parse(quote?.fetchedAt)
    const current = priced && age>=0 && age<QUOTE_REFRESH_MS && status==='live' && !h.pendingSplit
    return { ...h, value:missing?null:value, missing, current, quote:priced?quote:null }
  })
  const missing = positions.some(p=>p.missing)
  const ready = !missing && positions.every(p=>p.units===0 || p.current)
  const accounts = Object.fromEntries(Object.keys(accountNames).map(id=>{
    const rows = positions.filter(p=>p.account===id)
    return [id,rows.some(p=>p.missing) ? null : money(rows.reduce((s,p)=>s+p.value,brokerCash(finance,id)))]
  }))
  const total = missing ? null : money(accounts.trading + accounts.sarwa)
  return { positions, ready, missing, accounts, total }
}

// Group already-valued positions. Broker cash is included in account totals
// but belongs outside both groups, and a benchmark quote isn't a position.
export function holdingGroups(positions) {
  const stocks = [], funds = []
  for (const p of positions) {
    if (p.units === 0 || (p.units == null && p.value === 0)) continue
    const fund = Object.hasOwn(ETF_SYMBOL,p.ticker) || ['QQQ','SPTE'].includes(p.ticker)
      || p.quote?.instrumentType === 'ETF' || p.instrumentType === 'ETF'
      || (p.account === 'sarwa' && !p.quote?.instrumentType && !p.instrumentType)
    if (fund) funds.push(p)
    else stocks.push(p)
  }
  return [{name:'Stocks', rows:stocks}, {name:'ETFs', rows:funds}]
    .filter(group => group.rows.length)
    .map(group => ({
      ...group,
      total:group.rows.every(p => Number.isFinite(p.value))
        ? money(group.rows.reduce((sum,p) => sum+p.value,0)) : null,
    }))
}

const keyOf = finance => buildFinanceSnapshot({finance}).positionsKey

// A single journal record contains both sides of an internal transfer. Cash
// outside the broker is independent, so only external flows use this entry path.
export function postActivity(saved, entry) {
  const finance = reconcileFinance(saved)
  const activity = finance.activity || []
  if (activity.some(item=>item.id===entry.id)) return saved
  const {account,kind,amount,id,date} = entry
  if (!id || !isDateKey(date) || !Object.hasOwn(accountNames, account)) throw new Error('Select an account and date.')
  let next
  let external = 0
  let reset = false
  let cashChange = 0
  if (Object.hasOwn(flowNames,kind)) {
    if (!Number.isFinite(amount) || amount<=0) throw new Error('Enter a positive amount.')
    cashChange = kind==='payout'?0:['fee','withdrawal','transfer'].includes(kind)?-amount:amount
    if (kind==='deposit'||kind==='withdrawal') external = cashChange
    if (kind==='payout') external = -amount
    next = adjustCash(finance, account, cashChange)
    if (kind==='transfer') next = adjustCash(next,account==='trading'?'sarwa':'trading',amount)
  } else if (kind==='add') {
    if (entry.units<=0) throw new Error('Enter a positive share count.')
    next = addTradingStock(saved,entry.ticker,entry.units,entry.quote)
    if (entry.ticker==='MSFT') next.msft={...next.msft,cost:null,perf:null,pendingSplit:false}
    reset = true
  } else if (kind==='remove') {
    const removed=allPositions(finance).find(p=>p.account==='trading' && p.ticker===entry.ticker)
    if (!removed) throw new Error('This stock is no longer in Trading.')
    entry={...entry,priorHolding:removed}
    next = removeTradingStock(saved,entry.ticker)
    reset = true
  } else if (Object.hasOwn(changeNames,kind)) {
    const before = allPositions(finance).find(row=>row.account===account && row.ticker===entry.ticker)
    if (!before || before.units==null || !Number.isFinite(entry.units) || entry.units<0) throw new Error('Check the current position and share count.')
    if (before.units!==entry.previous) throw new Error('The quantity changed. Review the position again.')
    if (before.cost!=null) entry={...entry,priorBasis:before.cost}
    const difference = entry.units-before.units
    if ((['buy','transferIn'].includes(kind) && difference<=0) || (['sell','transferOut'].includes(kind) && difference>=0) ||
      (kind==='split' && (!difference || !entry.units || !before.units))) throw new Error('The quantity does not match the selected reason.')
    if (kind!=='split' && kind!=='correction' && (!Number.isFinite(amount) || amount<=0)) throw new Error('Enter the total transaction value.')
    const known = Number.isFinite(before.cost) && before.cost>0
    let cost = null
    if (kind==='buy') {
      cashChange = -amount
      if (!before.units || known) cost=money((before.cost || 0)+amount)
    }
    if (kind==='sell') cashChange=amount
    if (kind==='transferIn' || kind==='transferOut') external=kind==='transferIn'?amount:-amount
    if (kind==='split' && known) cost=before.cost
    if (kind==='correction' || kind==='split') reset=true
    if (kind!=='split' && kind!=='buy' && Number.isFinite(entry.basis) && entry.basis>0) cost=entry.basis
    if (before.pendingSplit) throw new Error('Confirm the split-adjusted price before editing this holding.')
    const change = {units:entry.units, cost, perf:null, pendingSplit:false}
    if (kind==='split') {
      change.pendingSplit = true
      // Preserve the pre-split fallback amount until a fresh price arrives.
      change.price = holdingValue(before)/entry.units
      change.splitAt = entry.stamp
      change.value = holdingValue(before)
      change.recordedUnits = entry.units
    }
    if (entry.ticker==='MSFT' && account==='trading') next={...finance,msft:{...finance.msft,...change,shares:entry.units}}
    else {
      const key = accountKey(account)
      next={...finance,[key]:{...finance[key],holdings:finance[key].holdings.map(h=>h.ticker===entry.ticker ? {...h,...change} : h)}}
    }
    next = adjustCash(next, account, cashChange)
  } else throw new Error('Unknown event.')
  const event = { ...entry, before:keyOf(finance), after:keyOf(next), external, cashChange, reset }
  return { ...next, activity:[...activity,event] }
}

export function valuation(finance, quotes, status, now=new Date()) {
  const summary = investmentSummary(finance,quotes,status,now)
  const snap = toMarketSnapshot(buildFinanceSnapshot({finance,quotes,quoteStatus:status,syncedAt:now.toISOString()}))
  return {
    ...snap, date:dateKey(now), marketTotal:summary.total, verified:summary.ready,
    ledgerId:finance.activity?.at(-1)?.id || null,
  }
}

// Include observations at or inside the selected period. Verify the event
// chain connecting each pair. A gap in ownership data ends comparability.
export function investmentPeriod(history, current, activity, range) {
  const since = shiftDay(current.date,-range)
  const values = history.filter(s=>s?.date>=since && s.date<current.date && isDateKey(s.date) && Number.isFinite(s.marketTotal))
    .sort((a,b)=>a.date.localeCompare(b.date))
  const points=[current]
  let flows=0
  let reason = ''
  for (let i=values.length-1;i>=0;i--) {
    const start = values[i]
    const end = points[0]
    const events = activity.filter(e=>e.date>start.date && e.date<=end.date)
    let key = start.positionsKey
    if (events.some(e=>e.date===end.date && end.ledgerId!==events.at(-1).id)) {
      reason='Activity and observations do not align.'
      break
    }
    for (const e of events) {
      if (e.reset || e.before!==key) {key=null;break}
      key=e.after
    }
    if (!key || key!==end.positionsKey || start.verified===false || (start.sarwaTrade==null)!==(end.sarwaTrade==null)) {
      reason='Earlier quantities or cash flows need reconciliation.'
      break
    }
    flows+=events.reduce((sum,e)=>sum+e.external,0)
    points.unshift(start)
  }
  const opening = points.length>1 ? points[0] : null
  const gain = !opening || !current.verified ? null : money(current.marketTotal-opening.marketTotal-flows)
  return {
    opening, gain, flows:opening ? money(flows) : null,
    points:points.filter(p=>Number.isFinite(p.marketTotal)).map(p=>({date:p.date,value:p.marketTotal})),
    reason:!current.verified ? 'Performance paused until all positions have fresh USD prices.' : reason,
  }
}

export function balanceSheet(finance, total, cash) {
  const debt = money((finance.debts || []).reduce((s,d)=>s+d.principal,0))
  const property = propertyTotal(finance)
  const outside = cash?.scope==='outside' && cash.cashAsOf && Number.isFinite(cash.currentCash) ? cash.currentCash : null
  const liquid = total==null || outside==null ? null : money(total+outside)
  const gross = total==null ? null : money(total+(outside??0)+property)
  const confirmed = finance.scopeConfirmed && liquid!=null && finance.properties.every(item=>isDateKey(item.date))
  return { debt, property, liquid, outside, gross, worth:confirmed ? money(gross-debt) : null }
}

export function futureValue(initial, monthly, annual, months=36) {
  if (![initial,monthly,annual,months].every(Number.isFinite) || monthly<0 || annual < -100 || annual>100 || months<1 || months>600) return null
  let total = initial
  for (let i=0;i<months;i++) total = total * (1+annual/1200)+monthly
  return money(total)
}

export function validFinanceExtras(value) {
  const id = v => typeof v==='string' && !!v
  const list = (rows, check) => rows===undefined || (Array.isArray(rows) && rows.every(row=>row && check(row)))
  const record = x=>id(x.id) && isDateKey(x.date)
  return list(value.activity,row=>record(row) && Object.hasOwn(accountNames,row.account) &&
    id(row.kind) && id(row.before) && id(row.after) && Number.isFinite(row.external) && Number.isFinite(row.cashChange)) &&
    list(value.debts,row=>record(row) && id(row.name) && Number.isFinite(row.principal) && row.principal>=0) &&
    list(value.valuations,row=>record(row) && id(row.name) && Number.isFinite(row.value) && row.value>=0) &&
    (value.milestone===undefined || (Number.isFinite(value.milestone) && value.milestone>0)) &&
    (value.scopeConfirmed===undefined || typeof value.scopeConfirmed==='boolean')
}

export function acceptSplit(finance, position, quote, now=new Date()) {
  const age = now - Date.parse(quote?.fetchedAt)
  if (!position.pendingSplit || !validQuote(quote) || !quote.marketAt ||
      !(age>=0 && age<QUOTE_REFRESH_MS && Date.parse(quote.fetchedAt)>=Date.parse(position.splitAt))) return null
  const update = {pendingSplit:false, price:quote.price, priceDate:quote.marketAt,
    value:position.units*quote.price, recordedUnits:position.units}
  if (position.account==='trading' && position.ticker==='MSFT') {
    return {...finance,msft:{...finance.msft,...update}}
  }
  const key=accountKey(position.account)
  const holdings=finance[key].holdings.map(h=>h.ticker===position.ticker ? {...h,...update} : h)
  return {...finance,[key]:{...finance[key],holdings}}
}
