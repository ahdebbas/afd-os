import { dateKey, isDateKey } from './dates.js'
import { shiftDay } from './mobile/trends.js'
import { addMonths, buildCashProjection, monthKey, reconcileCashPulse, setPaymentCoverage, termsForMonth } from './cashPulse.js'

export const cents = amount => Math.round(amount * 100) / 100
export const entryKey = item => [item.type, item.id, item.month].join('/')
export const parseAmount = input => {
  const string = String(input ?? '').trim().replace(',', '.')
  return /^\d+([.]\d{1,2})?$/.test(string) && Number(string) <= 1e12 ? Number(string) : null
}

export function reviseTerms(rule, changes, effective) {
  const versions = (rule.versions || []).filter(v => v.until < effective)
  if (effective > rule.startMonth) {
    const { name, category, amount, dueDay } = termsForMonth(rule, versions.at(-1)?.until || rule.startMonth)
    versions.push({ name, category, amount, dueDay, until: effective })
  }
  return { ...rule, ...changes, versions }
}

function scheduledIncome(income, end, settled) {
  const instances = []
  for (const rule of income) {
    if (!isDateKey(rule.dueDate)) continue
    const anchor = new Date(rule.dueDate + 'T12:00:00')
    for (let index = 0; ; index++) {
      const month = addMonths(anchor, index)
      month.setDate(Math.min(anchor.getDate(), new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()))
      const dueDate = dateKey(month)
      if (dueDate > end || (rule.endDate && dueDate > rule.endDate)) break
      const item = { ...rule, type: 'income', dueDate, month: monthKey(month) }
      if (!settled.has(entryKey(item))) instances.push(item)
      if (!rule.repeat) break
    }
  }
  return instances
}

export function dailyForecast(cash, buffer, now = new Date()) {
  const start = dateKey(now)
  const end = shiftDay(start, 90)
  // 90 days from a month end can enter a fifth calendar month.
  const plan = buildCashProjection(cash, now, 5)
  const { state } = plan
  const items = [...plan.carryover, ...plan.months.flatMap(m => m.items)]
  const journal = state.journal || []
  const settled = new Map(journal.filter(row => row.key && !row.reversedAt).map(row => [row.key, row]))
  const scheduled = items.filter(item => item.dueDate <= end)
  const pending = scheduled.filter(item => !item.covered)
  const income = scheduledIncome(state.income || [], end, settled)
  const balance = plan.hasSnapshot ? state.currentCash : null
  const stale = plan.snapshotStale
  const allowance = state.allowance || 0
  const changes = new Map()
  for (const payment of pending) {
    const date = payment.dueDate < start ? start : payment.dueDate
    changes.set(date, (changes.get(date) || 0) + payment.amount)
  }
  let running = balance
  const days = balance == null ? [] : Array.from({ length: 91 }, (_, i) => {
    const date = shiftDay(start, i)
    running = cents(running - (changes.get(date) || 0) - (i ? allowance : 0))
    return { date, value: running }
  })
  const low = days.reduce((a, b) => !a || b.value < a.value ? b : a, null)
  const margin = stale || buffer == null ? null : cents(low.value - buffer)
  return {
    state, start, end, balance, stale, days, margin, low, buffer, allowance, income, scheduled, settled,
    firstBreach: margin == null ? null : days.find(point => point.value < buffer)?.date,
    next: pending[0], pending,
    due: cents(pending.reduce((sum, item) => sum + item.amount, 0)),
  }
}

// Events occur in order: committed debits, hypothetical credit, then the proposed purchase.
export function purchaseScenario(plan, spend, credit = 0, arrival = null) {
  if (plan.margin == null || spend == null || spend < 0) return null
  const days = plan.days.map(p => ({
    date: p.date, value: cents(p.value - spend + (arrival && p.date >= arrival ? credit : 0)),
  }))
  // A later purchase cannot repair a reserve shortfall before that date.
  const shortfall = days.findIndex(point=>cents(point.value + spend)<plan.buffer)
  let feasible = null
  let after = Infinity
  for (let i = days.length - 1; i >= 0; i--) {
    after = Math.min(after, days[i].value)
    if (after >= plan.buffer && (shortfall<0 || i<=shortfall)) feasible = days[i].date
  }
  return {
    days, feasible, margin: cents(after - plan.buffer),
    breach: days.find(point => point.value < plan.buffer)?.date,
  }
}

export function settleCash(source, item, kind, id, now = new Date()) {
  const state = reconcileCashPulse(source, now)
  const key = entryKey(item)
  const journal = state.journal || []
  const income = item.type === 'income'
  if (!['paid', 'included', 'cancelled'].includes(kind) || journal.some(row => row.id === id)) return source
  const plan = dailyForecast(state, null, now)
  const due = (income ? plan.income : plan.pending).find(row => entryKey(row) === key)
  if (!due || due.amount !== item.amount || due.dueDate !== item.dueDate || due.name !== item.name) return source
  if (kind !== 'cancelled' && plan.balance == null) return source
  const delta = kind === 'paid' ? item.amount * (income ? 1 : -1) : 0
  if (state.currentCash + delta < 0) return source
  const covered = income ? state : setPaymentCoverage(state, item, true)
  return {
    ...covered, currentCash: cents(state.currentCash + delta),
    journal: [...journal, {
      id, key, kind, date: dateKey(now), item, delta, stamp: now.toISOString(),
      snapshot: state.cashAsOf,
    }],
  }
}

export function undoSettlement(source, id, now = new Date()) {
  const row = source.journal?.find(event => event.id === id && !event.reversedAt)
  if (!row?.item || row.snapshot !== source.cashAsOf || source.currentCash < row.delta) return source
  const state = row.item.type === 'income' ? source : setPaymentCoverage(source, row.item, false)
  return {
    ...state, currentCash: cents(source.currentCash - row.delta),
    journal: state.journal.map(event => event.id === id ? { ...event, reversedAt: now.toISOString() } : event),
  }
}

export function reconcileBalance(source, value, id, now = new Date()) {
  const balance = parseAmount(value)
  if (balance == null || source.journal?.some(entry => entry.id === id)) return source
  const state = reconcileCashPulse(source, now)
  const gap = state.cashAsOf ? cents(balance - state.currentCash) : null
  const stamp = now.toISOString()
  const row = { id, kind: 'balance', date: dateKey(now), stamp, gap, expected: state.cashAsOf ? state.currentCash : null, balance }
  return { ...state, cashAsOf: stamp, currentCash: balance, scope: 'outside', journal: [...(state.journal || []), row] }
}

export function cashMonth(journal, month) {
  const entries = journal.filter(row => row.date.slice(0,7) === month && !row.reversedAt)
  let income = 0, expenses = 0
  const categories = new Map()
  for (const row of entries) {
    if (!row.item || row.kind !== 'paid') continue
    if (row.item.type === 'income') income += row.item.amount
    else {
      expenses += row.item.amount
      const category = row.item.category || 'Other'
      categories.set(category, cents((categories.get(category) || 0) + row.item.amount))
    }
  }
  const gaps = entries.filter(row => row.gap)
  const reviewed = entries.at(-1)?.kind === 'review'
  const closing = entries.findLast(row => row.kind !== 'review')
  const canReview = closing?.kind === 'balance' && closing.gap === 0 && !gaps.length &&
    !entries.some(row => row.kind === 'included') && income > 0
  const reconciled = canReview && reviewed
  return {
    reviewed, canReview, income: cents(income), expenses: cents(expenses), entries, categories: [...categories], gaps,
    rate: reconciled && income > 0 ? (income - expenses) / income * 100 : null,
  }
}

export function validCashExtras(value) {
  const id = v => typeof v==='string' && !!v
  const list = (rows, check) => rows===undefined || (Array.isArray(rows) && rows.every(row=>row && check(row)))
  const validEntry = item=>id(item.id) && id(item.name) && isDateKey(item.dueDate) && Number.isFinite(item.amount) && item.amount>0
  return list(value.journal,row=>id(row.id) && isDateKey(row.date) && id(row.kind) && Number.isFinite(Date.parse(row.stamp)) &&
    (row.gap==null || Number.isFinite(row.gap)) && (row.delta==null || Number.isFinite(row.delta)) &&
    (!row.item || validEntry(row.item))) &&
    list(value.income,validEntry) &&
    (value.allowance===undefined || (Number.isFinite(value.allowance) && value.allowance>=0)) &&
    (value.scope===undefined || value.scope==='outside') &&
    list(value.commitments,rule=>list(rule.versions,v=>isDateKey(v.until+'-01') &&
      id(v.name) && Number.isFinite(v.amount) && v.amount>=0 && v.dueDay>=1 && v.dueDay<=31))
}
