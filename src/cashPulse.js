import { formatUsd } from './currency.js'

const starterCommitments = [
  ['parents', 'Parents'],
  ['wife-allowance', 'Wife allowance'],
  ['nursery', 'Nursery'],
  ['qatar-rent', 'Qatar rent'],
  ['car-loan', 'Car loan'],
]

export const DEFAULT_CASH_PULSE = {
  currency: 'USD',
  currentCash: 0,
  cashAsOf: null,
  commitments: starterCommitments.map(([id, name]) => ({
    id,
    name,
    amount: 0,
    dueDay: 1,
    active: true,
    startMonth: null,
    endMonth: null,
  })),
  oneOffs: [],
  coverage: {},
}

const asAmount = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0
const asDueDay = value => Math.max(1, Math.min(31, Math.round(Number(value) || 1)))
const validMonth = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function addMonths(date, count) {
  return new Date(date.getFullYear(), date.getMonth() + count, 1)
}

export function monthLabel(key) {
  return new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  })
}

export function formatCash(value) {
  return formatUsd(Number(value) || 0)
}

export function reconcileCashPulse(value, now = new Date()) {
  const source = value && typeof value === 'object' ? value : {}
  const commitments = Array.isArray(source.commitments)
    ? source.commitments.filter(item => item && item.id).map(item => ({
        id: String(item.id),
        name: String(item.name || 'Commitment'),
        ...(item.category && { category: item.category }),
        ...(Array.isArray(item.versions) && { versions: item.versions }),
        amount: asAmount(item.amount),
        dueDay: asDueDay(item.dueDay),
        active: item.active !== false,
        startMonth: validMonth(item.startMonth) ? item.startMonth : monthKey(now),
        endMonth: validMonth(item.endMonth) ? item.endMonth : null,
        pausedPeriods: Array.isArray(item.pausedPeriods)
          ? item.pausedPeriods.filter(period => validMonth(period?.startMonth)).map(period => ({ startMonth: period.startMonth, endMonth: validMonth(period.endMonth) ? period.endMonth : null }))
          : item.active === false ? [{ startMonth: validMonth(item.startMonth) ? item.startMonth : monthKey(now), endMonth: null }] : [],
      }))
    : DEFAULT_CASH_PULSE.commitments

  const oneOffs = Array.isArray(source.oneOffs)
    ? source.oneOffs.filter(item => item && item.id && item.dueDate).map(item => ({
        id: String(item.id),
        name: String(item.name || 'Planned payment'),
        ...(item.category && { category: item.category }),
        amount: asAmount(item.amount),
        dueDate: String(item.dueDate),
        coveredAt: item.coveredAt || null,
      }))
    : []

  const normalized = {
    currency: DEFAULT_CASH_PULSE.currency,
    currentCash: asAmount(source.currentCash),
    cashAsOf: source.cashAsOf || null,
    commitments,
    oneOffs,
    coverage: source.coverage && typeof source.coverage === 'object' ? source.coverage : {},
    ...(Array.isArray(source.journal) && { journal: source.journal }),
    ...(Array.isArray(source.income) && { income: source.income }),
    ...(source.allowance != null && { allowance: asAmount(source.allowance) }),
    ...(source.scope === 'outside' && { scope: 'outside' }),
  }
  return JSON.stringify(source) === JSON.stringify(normalized) ? source : normalized
}

export function isCommitmentCovered(coverage, commitmentId, month) {
  return Boolean(coverage?.[commitmentId]?.[month])
}

export function setCommitmentCoverage(state, commitmentId, month, covered) {
  const commitmentCoverage = { ...(state.coverage?.[commitmentId] || {}) }
  if (covered) commitmentCoverage[month] = new Date().toISOString()
  else delete commitmentCoverage[month]

  const coverage = { ...state.coverage }
  if (Object.keys(commitmentCoverage).length) coverage[commitmentId] = commitmentCoverage
  else delete coverage[commitmentId]
  return { ...state, coverage }
}

export function setPaymentCoverage(value, item, covered) {
  const state = reconcileCashPulse(value)
  if (item.type === 'recurring') return setCommitmentCoverage(state, item.id, item.month, covered)
  return {
    ...state,
    oneOffs: state.oneOffs.map(oneOff => oneOff.id === item.id
      ? { ...oneOff, coveredAt: covered ? oneOff.coveredAt || new Date().toISOString() : null }
      : oneOff),
  }
}

export const activeInMonth = (commitment, month) => (!commitment.startMonth || commitment.startMonth <= month)
  && (!commitment.endMonth || commitment.endMonth >= month)
  && !(commitment.pausedPeriods || []).some(period => month >= period.startMonth && (!period.endMonth || month <= period.endMonth))

// Earlier due months keep the terms that were in force at the time.
export function termsForMonth(rule, month) {
  const terms = rule.versions?.find(version => month < version.until)
  return terms ? { ...rule, ...terms } : rule
}

export function setCommitmentActive(commitment, active, now = new Date()) {
  if ((commitment.active !== false) === active) return { ...commitment, active }
  const periods = commitment.pausedPeriods || (commitment.active === false ? [{ startMonth: commitment.startMonth || monthKey(now), endMonth: null }] : [])
  const pausedPeriods = active
    ? periods.map(period => period.endMonth ? period : { ...period, endMonth: monthKey(addMonths(now, -1)) }).filter(period => period.endMonth >= period.startMonth)
    : [...periods, { startMonth: commitment.id ? monthKey(addMonths(now, 1)) : monthKey(now), endMonth: null }]
  return { ...commitment, active, pausedPeriods }
}

export function coveredThrough(state, commitmentId, now = new Date()) {
  let last = null
  for (let offset = 0; offset < 120; offset++) {
    const month = monthKey(addMonths(now, offset))
    if (!isCommitmentCovered(state.coverage, commitmentId, month)) break
    last = month
  }
  return last
}

export function setCoverageMonths(state, commitmentId, months, covered) {
  return months.reduce((current, month) => setCommitmentCoverage(current, commitmentId, month, covered), state)
}

export function buildCashProjection(input, now = new Date(), monthCount = 3) {
  const state = reconcileCashPulse(input, now)
  const months = Array.from({ length: monthCount }, (_, index) => monthKey(addMonths(now, index)))
  const monthSet = new Set(months)
  const currentMonth = monthKey(now)
  const today = `${currentMonth}-${String(now.getDate()).padStart(2, '0')}`

  const buildMonth = month => {
    const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
    const recurring = state.commitments
      .map(rule => termsForMonth(rule, month))
      .filter(commitment => activeInMonth(commitment, month) && commitment.amount > 0)
      .map(commitment => ({
        type: 'recurring',
        id: commitment.id,
        name: commitment.name,
        category: commitment.category || 'Other',
        amount: commitment.amount,
        month,
        dueDay: Math.min(commitment.dueDay, lastDay),
        dueDate: `${month}-${String(Math.min(commitment.dueDay, lastDay)).padStart(2, '0')}`,
        covered: isCommitmentCovered(state.coverage, commitment.id, month),
      }))
    const oneOffs = state.oneOffs
      .filter(item => item.amount > 0 && item.dueDate.slice(0, 7) === month)
      .map(item => ({
        type: 'one-off',
        id: item.id,
        name: item.name,
        category: item.category || 'Other',
        amount: item.amount,
        month,
        dueDate: item.dueDate,
        dueDay: Number(item.dueDate.slice(8, 10)),
        covered: Boolean(item.coveredAt),
      }))
    const items = [...recurring, ...oneOffs].sort((a, b) => a.dueDay - b.dueDay || a.name.localeCompare(b.name))
    return {
      key: month,
      label: monthLabel(month),
      items,
      total: items.reduce((sum, item) => sum + item.amount, 0),
      needed: items.filter(item => !item.covered).reduce((sum, item) => sum + item.amount, 0),
    }
  }
  const calendar = months.map(buildMonth)
  const firstMonth = state.commitments.filter(item => item.amount > 0)
    .map(item => item.startMonth).filter(Boolean).sort()[0] || currentMonth
  const priorRecurring = []
  for (let date = new Date(`${firstMonth}-01T12:00:00`); monthKey(date) < currentMonth; date = addMonths(date, 1)) {
    priorRecurring.push(...buildMonth(monthKey(date)).items.filter(item => item.type === 'recurring' && !item.covered))
  }
  const priorOneOffs = state.oneOffs.filter(item => !item.coveredAt && item.amount > 0 && item.dueDate.slice(0, 7) < currentMonth)
    .map(item => ({ ...item, type: 'one-off', month: item.dueDate.slice(0, 7), covered: false }))
  const carryover = [...priorRecurring, ...priorOneOffs].sort((first, second) => first.dueDate.localeCompare(second.dueDate))
  const carryoverNeed = carryover.reduce((sum, item) => sum + item.amount, 0)
  const uncovered = [...carryover, ...calendar.flatMap(month => month.items.filter(item => !item.covered))]
    .sort((first, second) => first.dueDate.localeCompare(second.dueDate))

  const recurringMonthly = state.commitments
    .map(rule => termsForMonth(rule, currentMonth))
    .filter(commitment => activeInMonth(commitment, currentMonth))
    .reduce((sum, commitment) => sum + commitment.amount, 0)
  const nextMonthsNeed = calendar.reduce((sum, month) => sum + month.needed, 0)
  const projectedCash = state.currentCash - nextMonthsNeed - carryoverNeed
  const timestamp = state.cashAsOf ? new Date(state.cashAsOf).getTime() : NaN
  const hasSnapshot = Number.isFinite(timestamp) && timestamp <= now.getTime()
  const snapshotAgeDays = hasSnapshot ? Math.floor((now - timestamp) / 86400000) : null

  return {
    state,
    carryover,
    carryoverNeed,
    nextPayment: uncovered[0] || null,
    overdue: uncovered.filter(item => item.dueDate < today),
    hasSnapshot,
    snapshotAgeDays,
    snapshotStale: snapshotAgeDays == null || !Number.isFinite(snapshotAgeDays) || snapshotAgeDays >= 7,
    months: calendar,
    recurringMonthly,
    nextMonthsNeed,
    projectedCash,
    shortfall: Math.max(0, -projectedCash),
    runwayMonths: recurringMonthly > 0 ? state.currentCash / recurringMonthly : null,
    scheduledOneOffsOutsideView: state.oneOffs.filter(item => !item.coveredAt && !monthSet.has(item.dueDate.slice(0, 7))).length,
  }
}
