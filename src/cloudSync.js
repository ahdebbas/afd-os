import { sameRecord, mergeRecords } from './cloudRecords.js'

export const CLOUD_STATE_KEYS = [
  'afd-presets',
  'afd-food-log',
  'afd-food-coverage',
  'afd-reminders',
  'afd-sessions',
  'afd-live-workout',
  'afd-training-preferences',
  'afd-weights',
  'afd-inbody',
  'afd-weigh-ins',
  'afd-program-v2',
  'afd-program-v3',
  'afd-program-doha-v4',
  'afd-program-doha-v5', 'afd-program-beirut-v5',
  'afd-program-beirut-v4',
  'afd-program-beirut-v1',
  'afd-program-beirut-v2',
  'afd-workout-swaps',
  'afd-weights-beirut',
  'afd-active-workout-program',
  'afd-home-v1',
  'afd-fit-exercise-progress',
  'afd-food-sync-seen',
  'afd-finance',
  'afd-finance-snapshots',
  'afd-cash-pulse',
  'afd-theme-dark',
  // Retired with the desktop layout. Kept so older cloud rows and backups still restore.
  'afd-shell-mode',
]

export const CLOUD_STATE_EVENT = 'afd-cloud-state'
export const CLOUD_DIRTY_KEYS = 'afd-cloud-dirty-keys'

let syncSink = null
let debounceTimer = null
let flushing = false
let backoff = 5000
let generation = 0
const pending = new Map()

const canSyncKey = key => CLOUD_STATE_KEYS.includes(key)

const readDirtyKeys = () => {
  try {
    const keys = JSON.parse(localStorage.getItem(CLOUD_DIRTY_KEYS) || '[]')
    return new Set(Array.isArray(keys) ? keys.filter(canSyncKey) : [])
  } catch {
    return new Set()
  }
}

const writeDirtyKeys = keys => {
  try {
    if (keys.size) localStorage.setItem(CLOUD_DIRTY_KEYS, JSON.stringify([...keys]))
    else localStorage.removeItem(CLOUD_DIRTY_KEYS)
  } catch { /* best-effort metadata; app state remains available locally */ }
}

const markCloudStateDirty = key => {
  const keys = readDirtyKeys()
  keys.add(key)
  writeDirtyKeys(keys)
}

export const isCloudStateDirty = key => readDirtyKeys().has(key)
export const hasUnsyncedCloudState = () => readDirtyKeys().size > 0 || drafts.size > 0

export const shouldPreserveHydrationChange = (hydrationUserId, userId, localChanged, unsynced = false) =>
  (localChanged || unsynced) && (!hydrationUserId || hydrationUserId === userId)

export function discardCloudStateDirty(key) {
  const keys = readDirtyKeys()
  keys.delete(key)
  localStorage.removeItem(journalKey(key))
  pending.delete(key)
  conflicts.delete(key)
  writeDirtyKeys(keys)
  publish()
}

// Restoring a checkpoint may remove a previously absent key. Send a null
// marker to the server but keep absent keys absent on disk and in exports.
export const storedRecord = value => value == null ? null : JSON.stringify(value)
export function matchesStored(key, value) {
  const raw = localStorage.getItem(key)
  return raw === storedRecord(value) || (value === null && raw === 'null')
}

export function confirmCloudStateSynced(key, value) {
  if (matchesStored(key, value)) discardCloudStateDirty(key)
  else if (isCloudStateDirty(key)) rebase(key, value)
}

export function applyCloudState(key, value, present = true) {
  if (!canSyncKey(key)) return
  present = present && value != null
  if (present) localStorage.setItem(key, JSON.stringify(value))
  else localStorage.removeItem(key)
  window.dispatchEvent(new CustomEvent(CLOUD_STATE_EVENT, { detail: { key, value, present } }))
}

export function setCloudSyncSink(sink) {
  syncSink = sink
  flushCloudSyncSoon()
}

export function clearCloudSyncSink() {
  generation++
  backoff = 5000
  syncSink = null
  pending.clear()
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = null
}

export function queueCloudState(key, value) {
  if (!canSyncKey(key)) return
  markCloudStateDirty(key)
  pending.set(key, value)
  publish()
  flushCloudSyncSoon()
}

function flushCloudSyncSoon() {
  if (!syncSink || pending.size === 0 || flushing) return
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(flushCloudSync, 350)
}

async function flushCloudSync() {
  if (!syncSink || pending.size === 0 || flushing) return
  const sink = syncSink
  const currentGeneration = generation
  flushing = true
  const batch = Array.from(pending.entries()).filter(([key]) => !conflicts.has(key)).map(([key, value]) => ({ key, value }))
  // Upload a completion before clearing its resumable draft, even after an offline reload.
  const clearedDraft = batch.findIndex(item => item.key === 'afd-live-workout' && item.value === null)
  if (clearedDraft >= 0) batch.push(...batch.splice(clearedDraft, 1))
  pending.clear()
  debounceTimer = null
  let failed
  try {
    failed = await sink(batch) === false
  } catch {
    failed = true
  } finally {
    flushing = false
  }
  if (currentGeneration !== generation) {
    flushCloudSyncSoon()
    return
  }
  if (failed) {
    for (const item of batch) if (!pending.has(item.key)) pending.set(item.key, item.value)
    debounceTimer = setTimeout(flushCloudSync, backoff)
    backoff = Math.min(backoff * 2, 60000)
  } else {
    backoff = 5000
    flushCloudSyncSoon()
  }
}

// The data key is the payload. The account-bound journal records its original
// base and a stable operation ID until that exact revision is acknowledged.
export const CLOUD_OWNER = 'afd-cloud-user-id'
export const journalKey = key => 'afd-edit-v1:' + key
const drafts = new Map()
const conflicts = new Map()
const listeners = new Set()
let snapshot = { pending: 0, failed: [], conflicts: [] }
export const saveSnapshot = () => snapshot
export function subscribeSaveState(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
function publish() {
  snapshot = { pending: readDirtyKeys().size, failed: [...drafts.keys()], conflicts: [...conflicts.values()] }
  listeners.forEach(listener => listener())
}

export function cachedValue(key, fallback, validate) {
  try {
    const item = localStorage.getItem(key)
    const value = drafts.has(key) ? drafts.get(key) : item === null || item === 'null' ? fallback : JSON.parse(item)
    return !validate || validate(value) ? value : fallback
  } catch { return drafts.has(key) ? drafts.get(key) : fallback }
}

function journal(key) {
  const edit = JSON.parse(localStorage.getItem(journalKey(key)) ?? 'null')
  return edit?.owner === localStorage.getItem(CLOUD_OWNER) ? edit : null
}

function rebase(key, base) {
  const edit = journal(key)
  localStorage.setItem(journalKey(key), JSON.stringify({
    owner: localStorage.getItem(CLOUD_OWNER), id: edit?.id ?? crypto.randomUUID(), base,
    createdAt: edit?.createdAt ?? new Date().toISOString(),
  }))
}

// Synchronous transaction with reverse-order rollback on storage quota errors.
// Backup imports additionally keep a recovery marker across interrupted launches.
export function writeBatch(entries) {
  const previous = new Map()
  try {
    for (const [key, raw] of entries) {
      const old = localStorage.getItem(key)
      if (old === raw) continue
      previous.set(key, old)
      if (raw === null) localStorage.removeItem(key)
      else localStorage.setItem(key, raw)
    }
  } catch (error) {
    for (const [key, raw] of [...previous].reverse()) {
      if (raw === null) localStorage.removeItem(key)
      else localStorage.setItem(key, raw)
    }
    throw error
  }
}

export function stageEntries(records) {
  const changes = new Map()
  const dirty = readDirtyKeys()
  const owner = localStorage.getItem(CLOUD_OWNER)
  for (const [key, value] of records) {
    if (canSyncKey(key)) {
      if (!dirty.has(key) || !journal(key)) {
        const old = localStorage.getItem(key)
        const edit = { owner, id: crypto.randomUUID(), base: old == null ? undefined : JSON.parse(old), createdAt: new Date().toISOString() }
        changes.set(journalKey(key), JSON.stringify(edit))
      }
      dirty.add(key)
    }
    changes.set(key, storedRecord(value))
  }
  if (dirty.size) changes.set(CLOUD_DIRTY_KEYS, JSON.stringify([...dirty]))
  return changes
}

export function notifyRecord(key, value) {
  window.dispatchEvent(new CustomEvent(CLOUD_STATE_EVENT, { detail: { key, value, present: value !== undefined } }))
}

export function persistRecord(key, value) {
  try {
    writeBatch(stageEntries([[key, value]]))
  } catch {
    drafts.set(key, value)
    notifyRecord(key, value)
    publish()
    return false
  }
  const wasDraft = drafts.delete(key)
  notifyRecord(key, value)
  if (conflicts.has(key)) reconcileRemote(key, conflicts.get(key).server)
  else if (canSyncKey(key)) queueCloudState(key, value)
  else if (wasDraft) publish()
  return true
}

export function retryDrafts() {
  for (const [key, value] of drafts) persistRecord(key, value)
  flushCloudSyncSoon()
  return !drafts.size
}

export function isBlocked(key) {
  return conflicts.has(key) || drafts.has(key)
}

// Called during hydration or after a compare-and-set collision. Never publish
// either side of a divergent edit until the owner has made an explicit choice.
export function reconcileRemote(key, server) {
  const raw = localStorage.getItem(key)
  const local = raw == null ? (isCloudStateDirty(key) ? null : undefined) : JSON.parse(raw)
  const edit = journal(key)
  const merged = !edit && server !== undefined && !sameRecord(local, server)
    ? { local, remote: server, conflicts: [{ path: key, local, remote: server }], paths: [key] }
    : mergeRecords(key, edit?.base, local, server)
  if (merged.paths.length) {
    conflicts.set(key, { ...merged, key, server })
    pending.delete(key)
    publish()
    return
  }
  if (sameRecord(server, merged.local)) {
    if (!sameRecord(local, server)) applyCloudState(key, server, server !== undefined)
    discardCloudStateDirty(key)
  } else {
    rebase(key, server)
    if (!sameRecord(local, merged.local)) applyCloudState(key, merged.local)
    queueCloudState(key, merged.local)
  }
}

export function resolveConflict(key, choice) {
  const conflict = conflicts.get(key)
  if (!conflict || !['local','remote'].includes(choice)) return
  const selected = conflict[choice]
  try {
    if (sameRecord(selected, conflict.server)) {
      applyCloudState(key, selected, selected !== undefined)
      discardCloudStateDirty(key)
    } else {
      rebase(key, conflict.server)
      applyCloudState(key, selected)
      conflicts.delete(key)
      queueCloudState(key, selected)
    }
    publish()
    return true
  } catch {
    return false
  }
}

export function resetSaveState() {
  drafts.clear()
  conflicts.clear()
  publish()
}
