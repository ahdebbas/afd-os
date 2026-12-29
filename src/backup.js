import { validCashExtras } from './cashForecast.js'
import { validFinanceExtras } from './financeLedger.js'
import { isDateKey, todayKey } from './dates.js'
import { CLOUD_STATE_KEYS, CLOUD_OWNER, CLOUD_DIRTY_KEYS, journalKey, notifyRecord, queueCloudState, saveSnapshot, stageEntries, writeBatch } from './cloudSync.js'
import { sameRecord } from './cloudRecords.js'
import { validDraft, validSet } from './workoutSession.js'
import { validHomeState } from './homeGoals.js'

// Restores reject unknown keys, so retired keys stay listed for older backup files.
const BACKUP_KEYS = [...CLOUD_STATE_KEYS, 'afd-fit-day', 'afd-food-day', 'afd-tab', 'afd-whoop-adaptive']
const checkpoint = () => 'afd-checkpoint:' + (localStorage.getItem(CLOUD_OWNER) || 'local')
const recovery = 'afd-restore-in-progress'
const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
const text = x => typeof x === 'string' && x.trim().length > 0
const amount = x => Number.isFinite(x) && x >= 0
const optional = (x, predicate) => x == null || predicate(x)
const every = (values, check) => Array.isArray(values) && values.every(check)
const dated = x => isDateKey(x?.date)
const metric = x => amount(x) && x > 0
const named = item => text(item?.name)
const meal = item => named(item) && amount(item.kcal) && ['protein','fat','carbs'].every(key => optional(item[key], amount))
const exercise = item => named(item) && optional(item.sets, text)
const weights = value => object(value) && Object.values(value).every(amount)
const unique = (rows, key) => {
  const ids = rows.map(row => row?.[key]).filter(id => id != null)
  return new Set(ids).size === ids.length
}
const session = item => dated(item) && (named(item) || Number.isInteger(item.idx)) &&
  optional(item.weights, weights) && optional(item.exercises, moves => every(moves, exercise)) &&
  optional(item.sets, sets => every(sets, validSet) && unique(sets, 'id'))
const holding = h => text(h?.ticker) && optional(h.units, amount) && optional(h.value, amount) && optional(h.price, amount)
const finance = x => object(x) && object(x.msft) && amount(x.msft.shares) && optional(x.msft.price, amount) &&
  every(x.sarwa?.holdings, holding) && (x.version !== 4 && x.sarwaTrade == null || every(x.sarwaTrade?.holdings, holding)) &&
  (x.version !== 4 && x.properties == null || every(x.properties, p => named(p) && amount(p.currentValue))) &&
  optional(x.property, p => amount(p.value))
const cash = x => object(x) && amount(x.currentCash) && (!x.currency || x.currency === 'USD') &&
  optional(x.cashAsOf, d => !!d && Number.isFinite(Date.parse(d))) &&
  every(x.commitments, c => named(c) && c.id && amount(c.amount) && Number.isInteger(c.dueDay) && c.dueDay >= 1 && c.dueDay <= 31) &&
  every(x.oneOffs, c => named(c) && c.id && amount(c.amount) && isDateKey(c.dueDate)) &&
  unique(x.oneOffs,'id') && unique(x.commitments,'id') && optional(x.coverage, value => object(value) && Object.values(value).every(object))

function safeShape(item, depth = 0) {
  if (depth > 30 || typeof item === 'number' && !Number.isFinite(item)) return false
  if (item == null || typeof item !== 'object') return true
  return Object.entries(item).every(([key, value]) => !['__proto__', 'constructor', 'prototype'].includes(key) && safeShape(value, depth + 1))
}

// Accept legacy, additive fields without mutating or normalizing historic rows.
export function validDataset(key, data) {
  switch (key) {
    case 'afd-food-log': return object(data) && Object.entries(data).every(([date, rows]) =>
      isDateKey(date) && every(rows, meal) && unique(rows, 'uid'))
    case 'afd-food-coverage': return object(data) && Object.entries(data).every(([date, entry]) =>
      isDateKey(date) && object(entry) && typeof entry.signature === 'string' && object(entry.targets))
    case 'afd-presets': return every(data, meal) && unique(data, 'id')
    case 'afd-inbody': return every(data, r => dated(r) && metric(r.weight) && optional(r.smm, amount) && optional(r.fatMass, amount) && optional(r.fatPct, v => amount(v) && v < 100))
    case 'afd-weigh-ins': return every(data, r => dated(r) && metric(r.weight)) && unique(data, 'date')
    case 'afd-sessions': return every(data, session) && unique(data, 'id')
    case 'afd-live-workout': return data === null || validDraft(data)
    case 'afd-weights':
    case 'afd-weights-beirut': return weights(data)
    case 'afd-active-workout-program': return ['current','beirut'].includes(data)
    case 'afd-home-v1': return validHomeState(data)
    case 'afd-finance': return finance(data) && validFinanceExtras(data)
    case 'afd-finance-snapshots': return every(data, item => dated(item) && amount(item.marketTotal))
    case 'afd-cash-pulse': return cash(data) && validCashExtras(data)
    case 'afd-fit-day':
    case 'afd-food-day': return isDateKey(data)
    case 'afd-tab': return ['today','finance','cash','food','fitness'].includes(data)
    case 'afd-theme-dark':
    case 'afd-whoop-adaptive': return typeof data === 'boolean'
    case 'afd-shell-mode': return ['auto','mobile','desktop'].includes(data)
    case 'afd-reminders': return object(data) && /^([01]\d|2[0-3]):[0-5]\d$/.test(data.quiet) &&
      ['bills','weekly','evening'].every(k=>typeof data[k]==='boolean')
    case 'afd-training-preferences': return object(data) && Object.values(data).every(pref=>object(pref) &&
      optional(pref.excluded, names=>every(names,text)) && optional(pref.stations, stations=>object(stations) && Object.values(stations).every(object)))
    case 'afd-food-sync-seen': return object(data) || Array.isArray(data)
    case 'afd-workout-swaps': return object(data) && Object.values(data).every(row => object(row) && Object.values(row).every(text))
    case 'afd-fit-exercise-progress': return object(data) && Object.values(data).every(list => every(list, text))
    default:
      if (/-v[45]$/.test(key) && key.startsWith('afd-program-')) return data === null ||
        (every(data, day => named(day) && every(day.exercises, exercise)) && data.length === 4)
      if (key.startsWith('afd-program-')) return (key === 'afd-program-beirut-v2' && data === null) ||
        (every(data, day => named(day) && every(day.exercises, exercise)) && data.length > 0)
      return BACKUP_KEYS.includes(key) && object(data)
  }
}

const envelope = data => ({ app: 'afd-os', version: 1, exportedAt: new Date().toISOString(), data })
export function exportData() {
  const data = {}
  for (const key of BACKUP_KEYS) {
    const raw = localStorage.getItem(key)
    if (raw != null && raw !== 'null') data[key] = JSON.parse(raw)
  }
  const blob = new Blob([JSON.stringify(envelope(data), null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `afd-os-backup-${todayKey()}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const plans = new WeakMap()
function count(key, value) {
  if (value == null) return 0
  if (key === 'afd-food-log') return Object.values(value).reduce((n, rows) => n + rows.length, 0)
  return Array.isArray(value) ? value.length : 1
}

function preview(payload, internal = false) {
  if (payload?.app !== 'afd-os' || (payload.version != null && payload.version !== 1) || !object(payload.data) ||
      !Object.keys(payload.data).length || !safeShape(payload.data)) throw new Error('Unsupported or damaged afd-os backup.')
  const records = new Map()
  const baseline = new Map()
  const changes = Object.entries(payload.data).map(([key, value]) => {
    const removed = internal && value === null
    if (!BACKUP_KEYS.includes(key) || (!removed && !validDataset(key, value))) throw new Error('Invalid record in ' + key + '. Nothing was changed.')
    const raw = localStorage.getItem(key)
    const previous = raw == null ? undefined : JSON.parse(raw)
    const status = sameRecord(previous, value) ? 'same' : raw == null ? 'new' : 'changed'
    if (status !== 'same') records.set(key, value)
    baseline.set(key, raw)
    return { key, status, before: count(key, previous), after: count(key, value) }
  })
  const plan = { changes, count: records.size, exportedAt: payload.exportedAt ?? null }
  plans.set(plan, { records, baseline, owner: localStorage.getItem(CLOUD_OWNER) })
  return plan
}

export async function previewBackup(file) {
  try { return preview(JSON.parse(await file.text())) }
  catch (error) {
    if (error instanceof SyntaxError) throw new Error('Backup is unreadable. Nothing was changed.', {cause:error})
    throw error
  }
}

export function hasCheckpoint() {
  try { return !!localStorage.getItem(checkpoint()) } catch { return false }
}
export function clearCheckpoint() { localStorage.removeItem(checkpoint()) }
export async function previewCheckpoint() {
  return preview(JSON.parse(localStorage.getItem(checkpoint())), true)
}

// Crash recovery is separate from the persistent, reviewable last checkpoint.
// Only keys controlled by this module can be written by a recovery operation.
export function recoverRestore() {
  const raw = localStorage.getItem(recovery)
  if (!raw) return
  const entries = JSON.parse(raw)
  const allowed = new Set([...BACKUP_KEYS, ...CLOUD_STATE_KEYS.map(journalKey), CLOUD_DIRTY_KEYS, checkpoint()])
  if (!every(entries, row => Array.isArray(row) && allowed.has(row[0]) && (row[1] === null || typeof row[1] === 'string'))) throw new Error('Restore checkpoint needs review.')
  writeBatch(entries)
  localStorage.removeItem(recovery)
}

export async function commitBackup(plan) {
  const staged = plans.get(plan)
  if (!staged || staged.owner !== localStorage.getItem(CLOUD_OWNER)) throw new Error('Open this backup again to review changes.')
  if (saveSnapshot().failed.length || saveSnapshot().conflicts.length) throw new Error('Retry pending saves and review conflicts before restoring.')
  if ([...staged.baseline].some(([key, raw]) => localStorage.getItem(key) !== raw)) throw new Error('Data changed during review. Preview the backup again.')
  const { records, baseline } = staged
  if (!records.size) return 0
  const before = Object.fromEntries([...records.keys()].map(key => [key, JSON.parse(baseline.get(key))]))
  const changes = stageEntries(records)
  changes.set(checkpoint(), JSON.stringify(envelope(before)))
  const rollback = [...changes.keys()].map(key => [key, localStorage.getItem(key)])
  try {
    localStorage.setItem(recovery, JSON.stringify(rollback))
    writeBatch(changes)
    localStorage.removeItem(recovery)
  } catch (error) {
    recoverRestore()
    throw error
  }
  plans.delete(plan)
  for (const [key, value] of records) {
    notifyRecord(key, value ?? undefined)
    queueCloudState(key, value)
  }
  return records.size
}

export async function importData(file) {
  return commitBackup(await previewBackup(file))
}
